"""
فحص شامل للموقع باستخدام Playwright — كل الصفحات دون استثناء، باللغتين، على الحاسوب والجوال،
مع مطابقة الأرقام المعروضة مع قاعدة البيانات.

Full Playwright end-to-end check. Every page, Arabic and English, desktop (1440px) and mobile (390px):
  * HTTP status, console/page errors, failed same-origin requests
  * lang/dir attributes, no template leaks ({{ … }}, None, nan), no horizontal overflow on mobile
  * every chart container rendered a canvas
  * displayed figures match the database (KPIs, tables, entity profiles, governorates, citizen budget …)
  * interactions: language switch, dark mode, mobile menu, search overlay, Ask-the-Budget, segmented controls

Usage (server must be running):
    python tests/e2e_playwright.py http://127.0.0.1:8811 [--quick] [--only=path1,path2]
Writes tests/e2e_report.json and prints a summary. Exit code 1 if any check fails.
"""
import asyncio
import json
import os
import re
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
os.chdir(ROOT)
os.environ.setdefault("DJANGO_SETTINGS_MODULE", "gbd_portal.settings")
os.environ["DJANGO_ALLOW_ASYNC_UNSAFE"] = "true"
import django  # noqa: E402

django.setup()
from django.conf import settings  # noqa: E402
from django.utils import translation  # noqa: E402
from playwright.async_api import async_playwright  # noqa: E402

from budget import services  # noqa: E402
from budget.models import Chapter, ReleaseDocument  # noqa: E402
from core.models import FAQ, DocumentCategory, Explainer, NewsItem, Page  # noqa: E402

BASE = sys.argv[1].rstrip("/") if len(sys.argv) > 1 else "http://127.0.0.1:8811"
QUICK = "--quick" in sys.argv
CONCURRENCY = 6
VIEWPORTS = {"desktop": {"width": 1440, "height": 900}, "laptop": {"width": 1280, "height": 720},
             "tablet": {"width": 820, "height": 1180}, "mobile": {"width": 390, "height": 844}}

results = {"pages": 0, "checks": 0, "failures": [], "warnings": [], "data_checks": 0}


def fail(where, msg):
    results["failures"].append(f"{where} :: {msg}")


def warn(where, msg):
    results["warnings"].append(f"{where} :: {msg}")


def check(cond, where, msg):
    results["checks"] += 1
    if not cond:
        fail(where, msg)
    return cond


def money(v, lang="ar"):
    """Python mirror of the template `money` filter (numeric part only)."""
    a = abs(v)
    if a >= 1e9:
        return f"{v / 1e9:,.2f}"
    if a >= 1e6:
        return f"{v / 1e6:,.1f}"
    return f"{v:,.0f}"


# ----------------------------------------------------------------------------- page inventory
def inventory():
    p = ["", "about/", "news/", "news/?page=2", "library/", "faq", "ContactUs", "search/?q=الموازنة",
         "search/?q=budget", "sitemap", "accessibility/", "budget/", "budget/overview", "budget/overview?year=2020",
         "budget/revenue", "budget/revenue?year=2016", "budget/expenditure", "budget/expenditure?year=2024",
         "budget/entities", "budget/entities?kind=unit", "budget/governorates", "budget/governorates?year=2019",
         "budget/compare", "budget/ask", "budget/ask?q=كم موازنة وزارة الصحة", "budget/citizen", "budget/analytics", "budget/glossary", "budget/explorer", "budget/builder",
         "budget/simulator", "budget/tax-calculator", "budget/capital-map",
         "budget/open-data", "no-such-page-xyz"]
    p += [x.slug for x in Page.objects.filter(is_published=True)]
    p += [f"library/{c.slug}/" for c in DocumentCategory.objects.all()]
    p += [f"news/{n.pk}/" for n in NewsItem.objects.filter(is_published=True)[: (5 if QUICK else 40)]]
    chapters = list(Chapter.objects.values_list("code", flat=True))
    p += [f"budget/entity/{c}" for c in (chapters[:10] if QUICK else chapters)]
    for kind in sorted(set(ReleaseDocument.objects.order_by().values_list("kind", flat=True))):
        years = sorted(set(ReleaseDocument.objects.filter(kind=kind).values_list("year", flat=True)))
        p.append(f"releases/{kind}")
        p += [f"releases/{kind}/{y}" for y in (years[-2:] if QUICK else years)]
    return p


# ----------------------------------------------------------------------------- expected data
def expected(lang):
    translation.activate(lang)
    year = services.latest_budget_year()
    k = services.kpis(year)
    chap = {r["key"]: r["value"] for r in services.chapters_snapshot(year)}
    gy, gov = services.governorates_snapshot(year)
    daily = {}
    for e in Explainer.objects.filter(kind="daily", is_active=True):
        a = services.functional_amount(e.func_code, year)
        if a:
            daily[e.func_code] = a["total"]
    return {"year": year, "kpi": {key: v["value"] for key, v in k.items()}, "chapters": chap,
            "gov": {r["geo"]: r["value"] for r in gov}, "gov_year": gy, "daily": daily,
            "faq": FAQ.objects.count(), "news": NewsItem.objects.filter(is_published=True).count(),
            "cats": {c.slug: c.documents.count() for c in DocumentCategory.objects.all()},
            "approved_exp": {r["year"]: r["approved"] for r in services.approved_series("total_exp")}}


LEAK = re.compile(r"\{\{|\{%|\bNone\b|\bnan\b|\bundefined\b|NaN")


# ----------------------------------------------------------------------------- per-page checks
async def check_page(ctx, lang, vp, path, exp):
    page = await ctx.new_page()
    url = f"{BASE}/{lang}/{path}"
    where = f"[{lang}/{vp}] /{lang}/{path}"
    errors, bad_req = [], []
    page.on("pageerror", lambda e: errors.append(f"pageerror: {e}"))
    page.on("console", lambda m: errors.append(f"console.{m.type}: {m.text}") if m.type == "error" else None)
    page.on("requestfailed", lambda r: bad_req.append(f"{r.url} {r.failure}") if r.url.startswith(BASE) else None)

    def on_resp(r):
        if r.url.startswith(BASE) and r.status >= 400 and "no-such-page" not in r.url:
            bad_req.append(f"{r.status} {r.url}")
    page.on("response", on_resp)
    try:
        resp = await page.goto(url, wait_until="networkidle", timeout=60000)
    except Exception as e:  # noqa: BLE001
        fail(where, f"navigation error {e}")
        await page.close()
        return
    results["pages"] += 1
    status = resp.status if resp else 0
    check(status == (404 if "no-such-page" in path else 200), where, f"status {status}")
    # scroll through so lazy/reveal content renders
    await page.evaluate("""async () => { for (let y = 0; y < document.body.scrollHeight; y += 700) { window.scrollTo(0, y); await new Promise(r => setTimeout(r, 40)); } window.scrollTo(0, 0); }""")
    await page.wait_for_timeout(500)
    info = await page.evaluate("""() => ({
        lang: document.documentElement.lang, dir: document.documentElement.dir, title: document.title,
        text: document.body.innerText, sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth,
        charts: [...document.querySelectorAll('.chart')].filter(e => e.offsetParent !== null && !e.querySelector('.empty')).map(e => ({id: e.id, canvas: !!e.querySelector('canvas')})),
        h1: (document.querySelector('h1') || {}).innerText || '',
        header: (() => { const n = document.querySelector('.main-nav'); if (!n || getComputedStyle(n).display === 'none') return null;
            const b = document.querySelector('.brand').getBoundingClientRect(), a = document.querySelector('.header-actions').getBoundingClientRect();
            return [...n.querySelectorAll(':scope > .nav-item')].map(i => i.getBoundingClientRect())
              .some(i => (i.right > b.left + 1 && i.left < b.right - 1) || (i.right > a.left + 1 && i.left < a.right - 1)); })(),
        offscreen: [...document.querySelectorAll('main h1, main h2, main h3, main p, main .btn, main .chart, main table')].filter(e => {
            const r = e.getBoundingClientRect(); if (!r.width) return false;
            let p = e.parentElement; while (p && p !== document.body) { const o = getComputedStyle(p).overflowX; if (o !== 'visible' && o !== 'clip') return false; p = p.parentElement; }
            return r.right > document.documentElement.clientWidth + 2 || r.left < -2; }).map(e => e.tagName + '.' + (e.className || '').toString().slice(0, 30)).slice(0, 5),
        imgs: [...document.images].filter(i => i.complete && i.naturalWidth === 0 && i.src.startsWith(location.origin)).map(i => i.src)
    })""")
    # with DEBUG=True Django serves its own technical 404 page (no site layout); production uses templates/404.html
    debug404 = "no-such-page" in path and settings.DEBUG
    if debug404:
        errors[:] = [x for x in errors if "404" not in x]
    else:
        check(info["lang"] == lang, where, f"html lang={info['lang']}")
        check(info["dir"] == ("rtl" if lang == "ar" else "ltr"), where, f"html dir={info['dir']}")
        check(bool(info["h1"].strip()), where, "missing h1")
    m = LEAK.search(info["text"])
    check(not m, where, f"template leak near: {info['text'][max(0, m.start() - 40):m.end() + 40]!r}" if m else "")
    for c in info["charts"]:
        check(c["canvas"], where, f"chart #{c['id']} did not render")
    check(info["sw"] <= info["cw"] + 2, where, f"horizontal overflow {info['sw']}>{info['cw']}")
    check(not info["header"], where, "header menu overlaps the brand or the action buttons")
    check(not info["offscreen"], where, f"content cut off the screen: {info['offscreen']}")
    for e in errors:
        fail(where, e)
    for b in bad_req:
        fail(where, f"request failed {b}")
    for i in info["imgs"]:
        warn(where, f"broken image {i}")
    try:
        await data_checks(page, lang, vp, path, exp, where)
    except Exception as ex:  # noqa: BLE001
        fail(where, f"DATA check crashed: {type(ex).__name__}: {ex}")
    await page.close()


def num(s):
    s = (s or "").replace(",", "").replace("%", "").strip()
    m = re.search(r"-?\d+(\.\d+)?", s)
    return float(m.group()) if m else None


async def data_checks(page, lang, vp, path, e, where):
    def dc(cond, msg):
        results["data_checks"] += 1
        check(cond, where, "DATA " + msg)

    k = e["kpi"]
    if path == "":
        await page.wait_for_timeout(2500)  # let the count-up animation finish
        vals = await page.eval_on_selector_all(".hero-kpi .v span[data-count]", "els => els.map(e => e.textContent)")
        for got, key in zip(vals, ["total_revenue", "total_exp", "deficit_after"]):
            dc(got == money(abs(k[key])), f"hero {key}: shown {got} expected {money(abs(k[key]))}")
        dc(await page.locator("#dinarGrid span").count() == 100, "100-dinar grid must have 100 squares")
        # revenue mix: the three shares add up to 100 % and match the KPIs
        mix = await page.eval_on_selector_all("#revMixBar span", "els => els.map(e => parseFloat(e.style.width))")
        dc(len(mix) == 3 and abs(sum(mix) - 100) < 0.2, f"revenue mix shares {mix}")
        tr = max(0, k["tax_revenue"] or 0) + max(0, k["nontax_revenue"] or 0) + max(0, k["grants"] or 0)
        if mix and tr:
            dc(abs(mix[0] - k["tax_revenue"] / tr * 100) < 0.1, "revenue mix tax share")
        # hero governorates map (desktop only): 12 governorates, labelled, spotlight running
        if vp == "desktop":
            await page.wait_for_selector("#heroMap .gm-p", timeout=8000)
            dc(await page.locator("#heroMap .gm-p").count() == 12, "hero map must draw 12 governorates")
            dc(await page.locator("#heroMap .gm-lab").count() == 12, "hero map must label 12 governorates")
            await page.wait_for_function("document.querySelector('#heroMap .gm-spot').textContent.length > 5", timeout=8000)
    if path.startswith("budget/") and "?year=" not in path and path.split("/")[1] in ("", "overview", "revenue", "expenditure", "citizen"):
        for key in ("total_revenue", "total_exp", "deficit_after", "tax_revenue", "grants", "interest", "current_exp", "capital_exp"):
            loc = page.locator(f'[data-testid="kpi-{key}"]')
            if await loc.count():
                dv = await loc.first.get_attribute("data-value")
                dc(dv and abs(float(dv) - k[key]) < 1, f"kpi {key} data-value {dv} != {k[key]}")
                txt = await loc.first.locator(".v").inner_text()
                dc(money(abs(k[key])) in txt, f"kpi {key} text {txt!r} lacks {money(abs(k[key]))}")
    if path == "budget/overview":
        rows = await page.locator('[data-testid="summary-table"] tbody tr').count()
        dc(rows >= 10, f"summary table rows {rows}")
        # deficit path card: headline equals the KPI, chart drawn
        dg = await page.locator('[data-testid="deficit-gdp"]').inner_text()
        dc(f"{abs(k['deficit_after_gdp']):.1f}" in dg, f"deficit/GDP headline {dg!r}")
        await page.wait_for_selector('[data-testid="deficit-path"] canvas', timeout=8000)
        # financing lists: each list's total equals the sum of its items
        await page.wait_for_selector('[data-testid="fin-sources"] li.tot', timeout=8000)
        for tid in ("fin-sources", "fin-uses"):
            shares = await page.eval_on_selector_all(f'[data-testid="{tid}"] li:not(.tot) em', "els => els.map(e => parseFloat(e.textContent))")
            dc(shares and abs(sum(shares) - 100) < 0.6, f"{tid} shares add to {sum(shares or [0]):.1f}")
    if path == "budget/revenue":
        await page.wait_for_selector("#revBody tr[data-key]")
        rows = await page.eval_on_selector_all("#revBody tr[data-key]", "t => t.map(r => [r.dataset.key, r.children[2].dataset.v || r.children[2].innerText])")
        total = sum(num(v) for _, v in rows)
        dc(abs(total - k["total_revenue"]) < 1000, f"revenue rows sum {total} != total revenue {k['total_revenue']}")
    if path == "budget/entities":
        rows = await page.eval_on_selector_all('[data-testid="entities-table"] tbody tr[data-code]',
                                               "t => t.map(r => [r.dataset.code, r.children[4].dataset.value])")
        ministries = set(Chapter.objects.filter(kind="ministry").values_list("code", flat=True))  # the page lists ministries by default
        expect = len([c for c, v in e["chapters"].items() if v and c in ministries])
        dc(len(rows) == expect, f"entities count {len(rows)} expected {expect}")
        for code, v in rows:
            if v:
                dc(abs(float(v) - e["chapters"].get(code, -1)) < 1, f"entity {code} value {v}")
    if path.startswith("budget/entity/"):
        code = path.rsplit("/", 1)[1]
        dv = await page.get_attribute('[data-testid="kpi-entity-total"]', "data-value")
        if code in e["chapters"]:
            dc(dv and abs(float(dv) - e["chapters"][code]) < 1, f"entity total {dv} != {e['chapters'][code]}")
    if path == "budget/governorates":
        rows = await page.eval_on_selector_all('[data-testid="gov-row"]', "t => t.map(r => [r.dataset.geo, r.dataset.value])")
        dc(len(rows) == len(e["gov"]) == 12, f"governorate rows {len(rows)}")
        for geo, v in rows:
            dc(abs(float(v) - e["gov"][geo]) < 1, f"gov {geo} {v}")
    if path == "budget/citizen":
        cards = await page.eval_on_selector_all('[data-testid="daily-card"]', "t => t.map(c => [c.dataset.code, c.dataset.total])")
        dc(len(cards) == len(e["daily"]), f"daily cards {len(cards)}")
        for code, v in cards:
            dc(abs(float(v) - e["daily"][code]) < 1, f"daily {code} {v}")
        await page.wait_for_function("document.querySelector('#lawFrom') && document.querySelector('#lawFrom').options.length > 0")
        yrs = sorted(e["approved_exp"])
        await page.select_option("#lawFrom", str(yrs[-4]))
        await page.select_option("#lawTo", str(yrs[-1]))
        d = e["approved_exp"][yrs[-1]] - e["approved_exp"][yrs[-4]]
        txt = await page.inner_text('[data-testid="law-delta"]')
        dc(f"{abs(d):,.0f}" in txt, f"law delta {txt!r} expected {abs(d):,.0f}")
        teaser = await page.locator('[data-testid="glossary"] .gl-mini').count()
        dc(teaser == min(6, Explainer.objects.filter(kind="glossary", is_active=True).count()), f"glossary teaser {teaser}")
        dc(await page.locator('[data-testid="glossary-link"]').count() == 1, "link to full glossary")
    if path == "budget/glossary":
        n = Explainer.objects.filter(kind="glossary", is_active=True).count()
        dc(await page.locator('[data-testid="glossary-term"]').count() == n, "glossary page shows every term")
        await page.fill('[data-testid="glossary-search"]', "zzzz-no-term")
        await page.wait_for_timeout(200)
        dc(await page.locator('[data-testid="glossary-term"]:visible').count() == 0, "glossary search filters")
        await page.fill('[data-testid="glossary-search"]', "")
        for v in ("dict", "table", "cards"):
            await page.click(f'[data-testid="glossary-views"] [data-view="{v}"]')
            dc(await page.locator(f'.doc-view[data-v="{v}"]').is_visible(), f"glossary view {v}")
    if path == "budget/analytics":
        from budget import services as S
        an = S.analytics()
        await page.wait_for_selector('[data-testid="ratio-selfsuff"]')
        y = int(await page.input_value('[data-testid="an-year"]'))
        i = an["years"].index(y)
        for r in an["ratios"]:
            v = r["data"][i]
            if v is None:
                continue
            txt = await page.inner_text(f'[data-testid="ratio-{r["key"]}"] .v')
            dc(f"{v:.1f}%" in txt, f"ratio {r['key']} shows {txt!r}, db {v:.1f}%")
        for sel in ("ratio-chart", "waterfall", "structure-chart", "gap-chart", "bubble-chart", "rank-chart", "radar-chart"):
            dc(await page.locator(f'[data-testid="{sel}"] canvas').count() > 0, f"analytics chart {sel} drawn")
        note = await page.inner_text('[data-testid="wf-note"]')
        ys = an["comp_years"]
        a_, z_ = ys.index(int(await page.input_value('[data-testid="wf-from"]'))), ys.index(int(await page.input_value('[data-testid="wf-to"]')))
        tot = lambda j: sum(c["data"][j] for c in an["spend"])
        dc(money(abs(tot(z_) - tot(a_))) in note, f"waterfall note {note!r} lacks change {money(abs(tot(z_) - tot(a_)))}")
        dc(abs(tot(z_) - (an["total_exp"][an["years"].index(ys[z_])] or 0)) < 1000, "spending components add up to total spending")
    if path == "budget/analytics":
        y0 = await page.text_content('[data-testid="bb-year"]')
        await page.click('[data-testid="bb-play"]')
        await page.wait_for_timeout(1600)
        y1 = await page.text_content('[data-testid="bb-year"]')
        dc(y0 != y1 and y1.strip().isdigit(), f"growth-map player moves the year ({y0} -> {y1})")
        await page.click('[data-testid="bb-play"]')  # pause
    if path == "budget/explorer":
        from budget import services as S
        cube = S.explorer_cube()
        await page.wait_for_selector('[data-testid="xp-kpis"] .xp-kpi, [data-testid="xp-kpis"] > *', timeout=15000)
        y = await page.input_value('[data-testid="xp-year"]')
        te = (cube["summary"]["total_exp"].get(int(y)) or cube["summary"]["total_exp"].get(str(y)) or [None])[0]
        kp = await page.inner_text('[data-testid="xp-kpis"]')
        dc(te is not None and money(te) in kp, f"explorer KPI shows total spending {money(te) if te else None} for {y}")
        for sel in ("xp-timeline", "xp-sectors", "xp-chapters", "xp-revenue", "xp-revmix", "xp-func", "xp-gov", "xp-econ", "xp-focus"):
            dc(await page.locator(f'[data-testid="{sel}"] canvas').count() > 0, f"explorer chart {sel} drawn")
        dc(await page.locator('[data-testid="xp-split"] .xp-split-bar').count() == 1 and await page.locator('#xpSplitYears canvas').count() > 0, "explorer current/capital split drawn")
        # time unit: quarterly view = annual figure / 4, with the averages note shown; back to yearly afterwards
        await page.click('#xpTimeline + [data-testid="drill-bar"] [data-lv="2"]'); await page.wait_for_timeout(600)
        dr = await page.evaluate("""() => { const el = document.querySelector('#xpTimeline'), o = echarts.getInstanceByDom(el).getOption(), d = el._drill;
            const c = d.cats(); return { n: o.xAxis[0].data.length, years: d.win(), v: o.series[0].data[0].value, y0: c[0].year, note: !el.parentElement.querySelector('.drill-note').hidden }; }""")
        rv = (cube["summary"]["total_revenue"].get(dr["y0"]) or cube["summary"]["total_revenue"].get(str(dr["y0"])) or [None])[0]
        dc(dr["n"] == 4 * len(dr["years"]) and dr["note"], f"explorer quarterly view shows {dr['n']} quarters with the averages note")
        dc(rv is not None and abs(dr["v"] - rv / 4) < 1, f"explorer quarterly average {dr['v']} = annual revenue {rv} / 4")
        await page.click('#xpTimeline + [data-testid="drill-bar"] [data-lv="0"]'); await page.wait_for_timeout(400)
        secs = {}
        for ch in cube["chapters"]:
            v = (ch["t"].get(int(y)) or ch["t"].get(str(y)) or [0])[0] or 0
            secs[ch["sector"]] = secs.get(ch["sector"], 0) + v
        dc(abs(sum(secs.values()) - te) < 1000, f"explorer sectors add up to total spending ({sum(secs.values())} vs {te})")
        top = max(secs, key=secs.get)
        await page.goto(page.url.split("#")[0] + f"#year={y}&sector={top}"); await page.reload(); await page.wait_for_timeout(1500)
        dc(await page.locator('[data-testid="xp-bar"] .xp-chip, [data-testid="xp-bar"] [data-k]').count() > 0, "explorer sector filter shows a selection chip")
        dc(cube["sectors"][top]["name"] in await page.inner_text('[data-testid="xp-table"]') or cube["sectors"][top]["name"] in await page.inner_text('[data-testid="xp-bar"]'), "explorer selection reflected")
    if path == "budget/builder":
        await page.wait_for_selector('[data-testid="bd-chart"] canvas', timeout=15000)
        dc(await page.locator('[data-testid="bd-table"] tbody tr').count() > 0, "builder data table has rows")
        tpls = page.locator('[data-testid="bd-templates"] button')
        n = await tpls.count()
        dc(n >= 8, f"builder has {n} templates")
        for i in range(n):
            await tpls.nth(i).click(); await page.wait_for_timeout(500)
            txt = await page.inner_text('[data-testid="bd-output"]')
            dc(await page.locator('[data-testid="bd-chart"] canvas').count() > 0 and not re.search(r"NaN|undefined|Infinity", txt), f"builder template {i} renders cleanly")
    if path == "budget/entities":
        dc(await page.locator('[data-testid="entity-stats"]').is_visible(), "entities stats visible")
        for v in ("cards", "sector", "table"):
            b = page.locator(f'[data-testid="entity-views"] [data-view="{v}"]')
            if await b.count():
                await b.click(); dc(await page.locator(f'.doc-view[data-v="{v}"]').is_visible(), f"entities view {v}")
    if path == "budget/governorates":
        await page.wait_for_selector('[data-testid="gov-profile"]')
        nm = await page.inner_text('[data-testid="gov-selected"]')
        dc(bool(nm.strip()), "governorate profile has a selection")
        for sel in ("gov-trend", "gov-share", "gov-rank", "gov-vs"):
            dc(await page.locator(f'[data-testid="{sel}"] canvas').count() > 0, f"governorate chart {sel} drawn")
    if path == "budget/simulator":
        await page.wait_for_selector('[data-testid="sim-balance"] canvas', timeout=15000)
        y = int(await page.get_attribute("#sm", "data-year") or 0)
        d = await page.evaluate("Object.assign({}, document.getElementById('sm').dataset)")
        if y == e["year"]:
            dc(abs(float(d["rev0"]) - e["kpi"]["total_revenue"]) < 1, f"simulator revenue {d['rev0']} = db {e['kpi']['total_revenue']}")
            dc(abs(float(d["exp0"]) - e["kpi"]["total_exp"]) < 1, f"simulator spending {d['exp0']} = db {e['kpi']['total_exp']}")
        await page.click('[data-all="-1"]'); await page.wait_for_timeout(400)
        d = await page.evaluate("Object.assign({}, document.getElementById('sm').dataset)")
        de, dd = float(d["exp1"]) - float(d["exp0"]), float(d["def1"]) - float(d["def0"])
        dc(de < 0 and abs(dd + de) < 1, f"simulator: spending cut {de:.0f} moves the deficit by {dd:.0f}")
        await page.click('[data-testid="sim-reset"]'); await page.wait_for_timeout(300)
        d = await page.evaluate("Object.assign({}, document.getElementById('sm').dataset)")
        dc(abs(float(d["def1"]) - float(d["def0"])) < 1, "simulator reset restores the law deficit")
    if path == "budget/tax-calculator":
        await page.wait_for_selector('[data-testid="tax-go"] canvas', timeout=15000)
        await page.fill('[data-testid="tax-income"]', "1000"); await page.dispatch_event('[data-testid="tax-income"]', "input")
        await page.click('[data-group="txFam"] [data-value="single"], #txFam [data-value="single"]')
        if await page.is_checked('[data-testid="tax-bills"]'):
            await page.uncheck('[data-testid="tax-bills"]')
        await page.wait_for_timeout(400)
        it = float(await page.get_attribute("#tx", "data-it") or -1)
        dc(abs(it - 150) < 0.01, f"tax: 1,000 JD a month, single → income tax {it} (expected 150)")
    if path == "budget/capital-map":
        await page.wait_for_selector('[data-testid="cp-map"] canvas', timeout=15000)
        dc(await page.locator('[data-testid="cp-row"]').count() == 12, "capital map ranks 12 governorates")
        tot, y = float(await page.get_attribute("#cp", "data-total") or 0), int(await page.get_attribute("#cp", "data-y") or 0)
        if y == e["gov_year"]:
            dc(abs(tot - sum(e["gov"].values())) < 1, f"capital map total {tot:.0f} = db {sum(e['gov'].values()):.0f}")
        for m in ("pc", "chg"):
            await page.click(f'#cpMetric [data-value="{m}"]'); await page.wait_for_timeout(500)
            txt = await page.inner_text('[data-testid="cp-rank"]')
            dc(not re.search(r"NaN|undefined|Infinity", txt), f"capital map metric {m} renders cleanly")
        await page.locator('[data-testid="cp-row"]').nth(3).click(); await page.wait_for_timeout(500)
        dc(await page.locator('[data-testid="cp-trend"] canvas').count() > 0, "capital map profile trend drawn")
    if path in ("budget/overview", "budget/capital-map") and vp == "desktop":
        b = page.locator('[data-testid="share-btn"]')
        dc(await b.count() > 0, "chart cards have a share button")
        if await b.count():
            await b.first.click(); await page.wait_for_selector('[data-testid="share-link"]', state="visible")
            code = await page.input_value('[data-testid="share-code"]')
            dc("embed=" in code and "<iframe" in code, "share dialog gives an iframe code")
            await page.keyboard.press("Escape")
    if path == "distinguished-employee":
        dc(await page.locator('.aw-grid .aw-card').count() >= 3, "honour board cards")
    if path == "faq":
        dc(await page.locator('[data-testid="faq-item"]').count() == e["faq"], "faq count")
    if path == "news/":
        dc(await page.locator('[data-testid="news-card"]').count() == min(12, e["news"]), "news page size")
    if path.startswith("library/") and path.count("/") == 2:
        slug = path.split("/")[1]
        shown = await page.locator('[data-testid="doc-row"]').count()
        dc(shown == e["cats"].get(slug), f"library {slug} shows {shown} docs, db {e['cats'].get(slug)}")
    if path.startswith("budget/ask?q="):
        await page.wait_for_selector('[data-testid="answer-text"]', timeout=15000)
        val = await page.inner_text('[data-testid="answer-value"]')
        dc(num(val) == round(e["chapters"]["2701"] / 1e6, 1), f"ask health answer {val}")


# ----------------------------------------------------------------------------- interaction checks
async def interactions(browser, e):
    ctx = await browser.new_context(viewport=VIEWPORTS["desktop"])
    page = await ctx.new_page()
    errs = []
    page.on("pageerror", lambda x: errs.append(str(x)))
    w = "[interaction]"
    await page.goto(f"{BASE}/ar/budget/overview", wait_until="networkidle")
    await page.click('[data-testid="lang-switch"]')
    await page.wait_for_load_state("networkidle")
    check(page.url.startswith(f"{BASE}/en/budget/overview"), w, f"language switch went to {page.url}")
    check(await page.get_attribute("html", "dir") == "ltr", w, "dir after switch")
    # dark mode
    await page.click('[data-pref="theme"] >> nth=0')
    check(await page.get_attribute("html", "data-theme") == "dark", w, "dark mode toggle")
    await page.wait_for_timeout(300)
    await page.click('[data-pref="theme"] >> nth=0')
    # segmented control redraw
    await page.click('#trendSeg button[data-value="deficit"]')
    await page.wait_for_timeout(400)
    check(await page.locator("#trendChart canvas").count() > 0, w, "trend redraw")
    # year selector
    async with page.expect_navigation(wait_until="networkidle"):
        await page.select_option('[data-testid="year-select"]', "2022")
    check("year=2022" in page.url, w, "year selector")
    check("2022" in await page.inner_text('[data-testid="page-year"]'), w, "page year label")
    # search overlay
    await page.goto(f"{BASE}/ar/", wait_until="networkidle")
    await page.keyboard.press("Control+k")
    await page.wait_for_timeout(300)
    check(await page.locator(".search-overlay.open, .search-overlay.show, .search-overlay[aria-hidden=false]").count() > 0, w, "Ctrl+K opens search")
    await page.keyboard.press("Escape")
    # ask: type and submit
    await page.goto(f"{BASE}/ar/budget/ask", wait_until="networkidle")
    await page.fill('[data-testid="ask-input"]', "ما هو العجز في عام 2025")
    await page.click('[data-testid="ask-submit"]')
    await page.wait_for_selector('[data-testid="answer-text"]', timeout=15000)
    t = await page.inner_text('[data-testid="answer-text"]')
    check("2025" in t and "عجز" in t, w, f"ask deficit answer: {t}")
    # compare: add entity
    await page.goto(f"{BASE}/ar/budget/compare", wait_until="networkidle")
    await page.select_option('[data-testid="compare-select"]', "1501")
    await page.wait_for_timeout(800)
    check(await page.locator('[data-testid="compare-table"] thead th').count() == 4, w, "compare adds 3rd entity (year + 3 columns)")
    # contact form validation (empty submit stays on page with errors)
    await page.goto(f"{BASE}/ar/ContactUs", wait_until="networkidle")
    await page.click('[data-testid="contact-form"] button')
    await page.wait_for_load_state("networkidle")
    check(await page.locator(".invalid-feedback").count() > 0, w, "contact form shows validation errors")
    # citizen journey + modal
    await page.goto(f"{BASE}/ar/budget/citizen", wait_until="networkidle")
    await page.click("#jNext")
    check(await page.locator('.j-pane[data-i="1"]:not(.d-none)').count() == 1, w, "journey next step")
    await page.click('[data-testid="daily-card"] >> nth=0')
    await page.wait_for_selector(".modal.show", timeout=5000)
    check(True, w, "daily modal")
    await ctx.close()
    # mobile: menu + bottom nav
    ctx = await browser.new_context(viewport=VIEWPORTS["mobile"], is_mobile=True, has_touch=True)
    page = await ctx.new_page()
    await page.goto(f"{BASE}/ar/", wait_until="networkidle")
    check(await page.locator(".bottom-nav").is_visible(), w, "mobile bottom nav visible")
    await page.click('[data-bs-target="#mobileNav"], [data-bs-toggle="offcanvas"] >> nth=0')
    await page.wait_for_selector(".offcanvas.show", timeout=5000)
    check(True, w, "mobile menu opens")
    await ctx.close()
    for x in errs:
        fail(w, x)


async def main():
    paths = inventory()
    only = [a.split("=", 1)[1] for a in sys.argv if a.startswith("--only=")]
    if only:   # e.g. --only=budget/simulator,budget/tax-calculator : check just these pages
        want = only[0].split(",")
        paths = [x for x in paths if x in want]
    t0 = time.time()
    async with async_playwright() as p:
        browser = await p.chromium.launch()
        for lang in ("ar", "en"):
            e = expected(lang)
            for vp, size in VIEWPORTS.items():
                ctx = await browser.new_context(viewport=size, is_mobile=vp in ("mobile", "tablet"), has_touch=vp in ("mobile", "tablet"),
                                                locale="ar-JO" if lang == "ar" else "en-US")
                sem = asyncio.Semaphore(CONCURRENCY)

                async def run(path, ctx=ctx, lang=lang, vp=vp, e=e):
                    async with sem:
                        await check_page(ctx, lang, vp, path, e)
                await asyncio.gather(*(run(x) for x in paths))
                await ctx.close()
                print(f"  {lang}/{vp}: done ({results['pages']} pages, {len(results['failures'])} failures so far)", flush=True)
        try:
            await interactions(browser, expected("ar"))
        except Exception as ex:  # noqa: BLE001
            fail("[interaction]", f"crashed: {type(ex).__name__}: {str(ex)[:300]}")
        await browser.close()
    results["seconds"] = round(time.time() - t0)
    results["unique_paths"] = len(paths)
    Path("tests/e2e_report.json").write_text(json.dumps(results, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"pages={results['pages']} checks={results['checks']} data_checks={results['data_checks']} "
          f"failures={len(results['failures'])} warnings={len(results['warnings'])} time={results['seconds']}s")
    for f in results["failures"][:80]:
        print("FAIL", f)
    sys.exit(1 if results["failures"] else 0)


if __name__ == "__main__":
    asyncio.run(main())
