"""
اختيار الرقم المعتمد لكل سنة وتجهيز البيانات للوحات المعلومات.
Picks the authoritative figure for every (item, year) out of all imported
sources, and prepares chart-ready structures.

Rule for the headline figure of a year:
  actual (from the newest source that has it)
  → re-estimate (newest source)
  → estimate (the law of that year, else the newest draft)
  → indicative (newest source)
"""
from __future__ import annotations

from collections import defaultdict

from django.core.cache import cache
from django.db.models import Max
from django.utils.translation import get_language

from . import labels
from .models import BudgetFact, BudgetSource, Chapter, Sector

PRIORITY = ["actual", "reestimate", "estimate", "indicative"]
CACHE_KEY = "budget:v"


def clear_cache():
    cache.delete(CACHE_KEY)
    v = cache.get("budget:gen", 0) + 1
    cache.set("budget:gen", v, None)


def _gen():
    return cache.get("budget:gen", 0)


def lang():
    return (get_language() or "ar")[:2]


def _name(ar, en):
    return (en or ar) if lang() == "en" else (ar or en)


def _active_sources():
    return {s.id: s for s in BudgetSource.objects.filter(is_active=True)}


def _load(table: str, measure: str | None = None):
    """All facts of one table, grouped by item and year with source rank."""
    key = f"budget:t:{_gen()}:{table}:{measure}"
    data = cache.get(key)
    if data is not None:
        return data
    srcs = _active_sources()
    qs = BudgetFact.objects.filter(table=table, source_id__in=srcs.keys())
    if measure:
        qs = qs.filter(measure=measure)
    items: dict = {}
    for f in qs.values("item_key", "item_name_ar", "item_name_en", "parent_key", "parent_name_ar",
                       "fiscal_year", "value_type", "measure", "amount", "source_id", "order"):
        s = srcs[f["source_id"]]
        it = items.setdefault(f["item_key"], {"key": f["item_key"], "ar": "", "en": "", "parent": f["parent_key"],
                                              "parent_ar": f["parent_name_ar"], "rank": -1, "order": f["order"],
                                              "years": defaultdict(dict)})
        if s.rank > it["rank"]:
            it["rank"], it["order"] = s.rank, f["order"]
            it["ar"], it["en"] = f["item_name_ar"], f["item_name_en"] or it["en"]
            it["parent"], it["parent_ar"] = f["parent_key"] or it["parent"], f["parent_name_ar"] or it["parent_ar"]
        elif not it["en"] and f["item_name_en"]:
            it["en"] = f["item_name_en"]
        slot = it["years"][f["fiscal_year"]]
        # functional rows carry current/capital/total in "measure"; others carry the value type
        vt = f["value_type"] if f["measure"] in ("amount", "ratio") else f["measure"]
        prev = slot.get(vt)
        # estimate: prefer the source whose budget year is this year (the law itself)
        score = s.rank
        if f["value_type"] == "estimate" and s.budget_year == f["fiscal_year"]:
            score += 1000 + (2 if s.kind == "law" else 0)
        if prev is None or score > prev[1]:
            slot[vt] = (float(f["amount"]), score, s.id)
    for it in items.values():
        it["years"] = {y: {k: v[0] for k, v in d.items()} | {"_src": {k: v[2] for k, v in d.items()}}
                       for y, d in it["years"].items()}
    cache.set(key, items, 3600)
    return items


def headline(slot: dict):
    for t in PRIORITY:
        if t in slot:
            return slot[t], t
    return None, None


def years_available():
    return sorted({y for it in _load("summary").values() for y in it["years"]})


def latest_budget_year():
    from core.models import SiteSettings

    s = SiteSettings.objects.first()
    if s and s.featured_year:
        return s.featured_year
    y = BudgetSource.objects.filter(is_active=True).aggregate(m=Max("budget_year"))["m"]
    return y or 2027


# A chapter renamed/merged under a new code: years before the new code existed are
# taken from its predecessor, so a time series does not fall to zero. Shown in the UI.
SUCCESSION = {
    "2503": ("2501", "وزارة التربية والتعليم", "Ministry of Education"),
}
CHAPTER_TABLES = {"exp_total", "exp_current", "exp_capital", "gu_exp_total"}


def _raw_series(table, key):
    it = _load(table).get(key)
    if not it:
        return {}
    out = {}
    for y in sorted(it["years"]):
        v, t = headline(it["years"][y])
        if table in CHAPTER_TABLES and not v:
            v, t = None, None      # 0 in a chapter table means "did not exist under this code"
        out[y] = {"year": y, "value": v, "type": t, **{k: it["years"][y].get(k) for k in PRIORITY}}
    return out


def series(table: str, key: str):
    cur = _raw_series(table, key)
    if table in CHAPTER_TABLES and key in SUCCESSION:
        prev = _raw_series(table, SUCCESSION[key][0])
        for y, row in prev.items():
            if row["value"] is not None and (y not in cur or cur[y]["value"] is None):
                cur[y] = {**row, "via": SUCCESSION[key][0]}
    return [cur[y] for y in sorted(cur)]


def aggregate_series(table: str, key: str):
    """series() for adding chapters together: a predecessor drops the years its successor
    has taken over, so the same money is never counted twice in a sector or ranking."""
    rows = series(table, key)
    taken = set()
    for succ, (pred, *_x) in SUCCESSION.items():
        if pred == key:
            taken |= {r["year"] for r in series(table, succ) if r.get("via") == key and r["value"] is not None}
    return [r for r in rows if r["year"] not in taken]


def succession_note(key):
    s = SUCCESSION.get(str(key))
    if not s:
        return ""
    return _name(f"الأعوام السابقة لإنشاء الفصل تعرض أرقام {s[1]} (الفصل {s[0]}).",
                 f"Years before this chapter existed show the {s[2]} (chapter {s[0]}).")


def item_name(table, key):
    it = _load(table).get(key)
    if table == "summary" and key in labels.SUMMARY:
        a, e = labels.SUMMARY[key]
        return _name(a, e)
    if not it:
        return key
    return _name(it["ar"], it["en"])


def snapshot(table: str, year: int, value_type: str | None = None, measure: str | None = None):
    """List of {key, name, value, type} for one year."""
    rows = []
    for it in _load(table, measure).values():
        slot = it["years"].get(year)
        if not slot:
            continue
        if value_type:
            v, t = slot.get(value_type), value_type
        else:
            v, t = headline(slot)
        if v is None:
            continue
        rows.append({"key": it["key"], "name": _name(it["ar"], it["en"]), "value": v, "type": t,
                     "parent": it["parent"], "parent_name": it["parent_ar"], "order": it["order"]})
    return rows


# --------------------------------------------------------------------------- composed views
SUMMARY_KEYS_MAIN = ["total_revenue", "domestic_revenue", "tax_revenue", "nontax_revenue", "grants",
                     "total_exp", "current_exp", "capital_exp", "deficit_after", "deficit_before",
                     "deficit_after_gdp", "deficit_before_gdp", "interest", "pensions", "civil",
                     "military", "security", "subsidies", "cash_aid", "other_exp"]


def summary_table():
    data = {k: series("summary", k) for k in SUMMARY_KEYS_MAIN}
    years = years_available()
    return {"years": years, "series": data,
            "names": {k: item_name("summary", k) for k in SUMMARY_KEYS_MAIN}}


def kpis(year: int):
    s = {k: dict((r["year"], r) for r in series("summary", k)) for k in SUMMARY_KEYS_MAIN}

    def get(k, y=year):
        r = s.get(k, {}).get(y)
        return (r["value"], r["type"]) if r else (None, None)

    out = {}
    for k in SUMMARY_KEYS_MAIN:
        v, t = get(k)
        pv, _ = get(k, year - 1)
        out[k] = {"value": v, "type": t, "prev": pv,
                  "change": ((v - pv) / abs(pv) * 100) if (v is not None and pv) else None,
                  "name": item_name("summary", k)}
    return out


def chapters_snapshot(year: int, measure_table="exp_total", value_type=None):
    rows = snapshot(measure_table, year, value_type)
    ch = {c.code: c for c in Chapter.objects.select_related("sector")}
    for r in rows:
        c = ch.get(r["key"])
        r["sector"] = c.sector.code if c and c.sector else "00"
        r["sector_name"] = c.sector.name if c and c.sector else _name("أخرى", "Other")
        r["sector_color"] = c.sector.color if c and c.sector else "#8a94a6"
        if c:
            r["name"] = c.name or r["name"]
    return sorted(rows, key=lambda r: -r["value"])


def sectors_snapshot(year: int, value_type=None):
    agg = {}
    for r in chapters_snapshot(year, "exp_total", value_type):
        a = agg.setdefault(r["sector"], {"key": r["sector"], "name": r["sector_name"], "color": r["sector_color"],
                                         "value": 0, "children": []})
        a["value"] += r["value"]
        a["children"].append({"key": r["key"], "name": r["name"], "value": r["value"]})
    return sorted(agg.values(), key=lambda a: -a["value"])


def functional_snapshot(year: int):
    """Functional classification exists only for a law's own year; fall back to nearest."""
    items = _load("functional")
    avail = sorted({y for it in items.values() for y in it["years"]})
    if not avail:
        return year, []
    y = year if year in avail else min(avail, key=lambda a: (abs(a - year), -a))
    sections = {}
    for it in items.values():
        slot = it["years"].get(y)
        if not slot:
            continue
        sec = it["parent"]
        sa, se, icon = labels.FUNCTION_SECTIONS.get(sec, (it["parent_ar"], "", "bi-circle"))
        s = sections.setdefault(sec, {"key": sec, "name": _name(sa, se), "icon": icon,
                                      "current": 0, "capital": 0, "total": 0, "children": []})
        cur, cap, tot = slot.get("current", 0) or 0, slot.get("capital", 0) or 0, slot.get("total", 0) or 0
        s["current"] += cur
        s["capital"] += cap
        s["total"] += tot
        s["children"].append({"key": it["key"], "name": _name(it["ar"], it["en"]), "current": cur,
                              "capital": cap, "total": tot})
    return y, sorted(sections.values(), key=lambda s: -s["total"])


def governorates_snapshot(year: int):
    items = _load("governorate")
    avail = sorted({y for it in items.values() for y in it["years"]})
    if not avail:
        return year, []
    y = year if year in avail else max([a for a in avail if a <= year] or avail)
    rows = []
    for it in items.values():
        slot = it["years"].get(y)
        if not slot:
            continue
        v, t = headline(slot)
        ar, en, geo = labels.GOVERNORATES.get(it["key"], (it["ar"], it["en"], it["en"]))
        rows.append({"key": it["key"], "name": _name(ar, en), "geo": geo, "value": v, "type": t})
    return y, sorted(rows, key=lambda r: -r["value"])


def financing(year: int):
    """Financing sources and uses, taken from one source only (the newest that covers the year),
    because the list of financing items changes from one budget law to the next."""
    srcs = _active_sources()
    qs = BudgetFact.objects.filter(table="summary", fiscal_year=year, parent_key__in=["src", "use"],
                                   source_id__in=srcs.keys())
    best = max({f.source_id for f in qs}, key=lambda i: srcs[i].rank, default=None)
    out = {"sources": [], "uses": []}
    if best is None:
        return out
    rows = {}
    for f in qs.filter(source_id=best):
        if f.item_key.endswith("total"):
            continue
        prev = rows.get(f.item_key)
        if prev is None or PRIORITY.index(f.value_type) < PRIORITY.index(prev["type"]):
            name = f.item_name_ar
            if lang() == "en":
                name = next((e for a, e in labels.FINANCING_EN.items() if a in name or name in a), f.item_name_en or name)
            rows[f.item_key] = {"key": f.item_key, "name": name, "value": float(f.amount), "type": f.value_type,
                                "parent": f.parent_key, "order": f.order}
    for r in sorted(rows.values(), key=lambda r: r["order"]):
        (out["sources"] if r["parent"] == "src" else out["uses"]).append(r)
    return out


def chapter_profile(code: str):
    total, cur, cap = series("exp_total", code), series("exp_current", code), series("exp_capital", code)
    if not total:
        total = series("gu_exp_total", code)
    return {"total": total, "current": cur, "capital": cap, "revenue": series("gu_revenue", code),
            "note": succession_note(code)}


def value_types():
    return labels.VALUE_TYPE_EN if lang() == "en" else labels.VALUE_TYPE_AR


def sectors():
    return list(Sector.objects.all())


def approved_series(key: str, table: str = "summary"):
    """The figure each year's own budget law (or the latest draft) approved for that year,
    next to the latest actual/re-estimate — for comparing successive budget laws."""
    ck = f"budget:approved:{_gen()}:{table}:{key}"
    out = cache.get(ck)
    if out is not None:
        return out
    srcs = {s.budget_year: s for s in BudgetSource.objects.filter(is_active=True).order_by("kind")}
    by_year = {}
    for f in BudgetFact.objects.filter(table=table, item_key=key, value_type="estimate",
                                       source__in=list(srcs.values())).select_related("source"):
        if f.fiscal_year == f.source.budget_year:
            by_year[f.fiscal_year] = {"value": float(f.amount), "stage": f.source.kind}
    latest = {r["year"]: r for r in series(table, key)}
    out = []
    for y in sorted(by_year):
        r = latest.get(y, {})
        out.append({"year": y, "approved": by_year[y]["value"], "stage": by_year[y]["stage"],
                    "actual": r.get("actual"), "reestimate": r.get("reestimate")})
    cache.set(ck, out, 3600)
    return out


def functional_amount(code: str, year: int):
    """Current/capital/total for a COFOG section (3 digits) or group (4 digits) in the nearest year."""
    fy, secs = functional_snapshot(year)
    for s in secs:
        if s["key"] == code:
            return {"year": fy, "current": s["current"], "capital": s["capital"], "total": s["total"],
                    "name": s["name"], "section": s["name"]}
        for c in s["children"]:
            if c["key"] == code:
                return {"year": fy, "current": c["current"], "capital": c["capital"], "total": c["total"],
                        "name": c["name"], "section": s["name"]}
    return None


# --------------------------------------------------------------------------- in-depth analytics
ECON_GROUPS = [  # additive groups of the economic classification of current expenditure
    ("comp", ("211", "212"), "تعويضات العاملين", "Compensation of employees"),
    ("goods", ("221",), "السلع والخدمات", "Goods and services"),
    ("interest", ("241", "242"), "فوائد الدين", "Interest"),
    ("subs", ("251", "252", "253", "254", "256", "263"), "الإعانات والدعم", "Subsidies and support"),
    ("pens", ("271",), "التقاعد والتعويضات", "Pensions"),
    ("social", ("272",), "المساعدات الاجتماعية", "Social assistance"),
    ("other", (), "نفقات جارية أخرى", "Other current spending"),
]


def analytics():
    """Everything the analysis page needs, computed once: ratio series, additive spending and
    revenue components per year, and per-ministry size/growth/rank series."""
    years = years_available()
    S = {k: {r["year"]: r for r in series("summary", k)} for k in SUMMARY_KEYS_MAIN}

    def v(k, y):
        r = S.get(k, {}).get(y)
        return r["value"] if r else None

    def ratio(a, b):
        return [(round(v(a, y) / v(b, y) * 100, 2) if v(a, y) is not None and v(b, y) else None) for y in years]

    ratios = [
        {"key": "selfsuff", "name": _name("تغطية الإيرادات المحلية للنفقات الجارية", "Domestic revenue / current spending"),
         "data": ratio("domestic_revenue", "current_exp"), "ref": 100, "good": "up"},
        {"key": "taxshare", "name": _name("حصة الضرائب من الإيرادات العامة", "Tax share of total revenue"),
         "data": ratio("tax_revenue", "total_revenue"), "good": "up"},
        {"key": "capshare", "name": _name("حصة النفقات الرأسمالية من الإنفاق", "Capital share of spending"),
         "data": ratio("capital_exp", "total_exp"), "good": "up"},
        {"key": "interest", "name": _name("فوائد الدين إلى الإيرادات المحلية", "Interest / domestic revenue"),
         "data": ratio("interest", "domestic_revenue"), "good": "down"},
        {"key": "grants", "name": _name("اعتماد الإيرادات على المنح", "Grants share of revenue"),
         "data": ratio("grants", "total_revenue"), "good": "down"},
        {"key": "deficit_gdp", "name": _name("العجز بعد المنح إلى الناتج المحلي", "Deficit after grants / GDP"),
         "data": [(round(abs(v("deficit_after_gdp", y)), 2) if v("deficit_after_gdp", y) is not None else None) for y in years], "good": "down"},
    ]
    types = {y: (S["total_exp"].get(y) or {}).get("type") for y in years}

    # additive spending components (economic classification + capital)
    comp_years, spend = [], []
    for g, codes, ar, en in ECON_GROUPS:
        spend.append({"key": g, "name": _name(ar, en), "data": []})
    spend.append({"key": "capital", "name": _name("النفقات الرأسمالية", "Capital expenditure"), "data": []})
    for y in years:
        rows = snapshot("econ_current", y)
        if not rows or v("capital_exp", y) is None:
            continue
        comp_years.append(y)
        by = {r["key"]: r["value"] for r in rows}
        used = 0
        for i, (g, codes, ar, en) in enumerate(ECON_GROUPS):
            if codes:
                val = sum(by.get(c, 0) for c in codes)
                used += val
            else:
                val = sum(by.values()) - used
            spend[i]["data"].append(round(val, 2))
        spend[-1]["data"].append(v("capital_exp", y))
    revenue = [{"key": k, "name": item_name("summary", k), "data": [v(k, y) for y in years]}
               for k in ("tax_revenue", "nontax_revenue", "grants")]

    # ministries: size, growth and rank over the years
    ch = {c.code: c for c in Chapter.objects.select_related("sector")}
    ents = []
    for it in _load("exp_total").values():
        ser = {r["year"]: r["value"] for r in aggregate_series("exp_total", it["key"])}
        if not ser:
            continue
        c = ch.get(it["key"])
        nm = (c.name if c else None) or _name(it["ar"], it["en"])
        ents.append({"key": it["key"], "name": nm,
                     "sector": c.sector.name if c and c.sector else _name("أخرى", "Other"),
                     "color": c.sector.color if c and c.sector else "#8a94a6",
                     "data": [ser.get(y) for y in years]})
    return {"years": years, "types": types, "ratios": ratios, "comp_years": comp_years, "spend": spend,
            "revenue": revenue, "total_exp": [v("total_exp", y) for y in years],
            "total_rev": [v("total_revenue", y) for y in years], "deficit": [v("deficit_after", y) for y in years],
            "entities": ents}


# --------------------------------------------------------------------------- explorer cube
def _ser_map(table, key):
    """{year: [value, type]} for one item, chapter succession applied."""
    return {r["year"]: [r["value"], r["type"]] for r in aggregate_series(table, key) if r["value"] is not None}


def explorer_cube():
    """Everything the interactive dashboard needs, every year at once, so all cross-filtering
    happens in the browser from one consistent set of numbers."""
    ck = f"budget:cube:{_gen()}:{lang()}"
    out = cache.get(ck)
    if out is not None:
        return out
    years = years_available()
    summary = {k: _ser_map("summary", k) for k in SUMMARY_KEYS_MAIN}
    sec_meta = {s.code: {"name": s.name, "color": s.color, "icon": s.icon} for s in Sector.objects.all()}
    chs = {c.code: c for c in Chapter.objects.select_related("sector")}
    chapters = []
    for key, it in _load("exp_total").items():
        tot = _ser_map("exp_total", key)
        if not tot:
            continue
        c = chs.get(key)
        chapters.append({"key": key, "name": (c.name if c else None) or _name(it["ar"], it["en"]),
                         "sector": c.sector.code if c and c.sector else "00",
                         "kind": c.kind if c else "", "t": tot,
                         "cur": _ser_map("exp_current", key), "cap": _ser_map("exp_capital", key)})
    if any(ch["sector"] == "00" for ch in chapters):
        sec_meta.setdefault("00", {"name": _name("أخرى", "Other"), "color": "#8a94a6", "icon": "bi-three-dots"})

    def flat(table):
        rows = []
        for key, it in _load(table).items():
            s = _ser_map(table, key)
            if s:
                rows.append({"key": key, "name": _name(it["ar"], it["en"]), "parent": it["parent"],
                             "parent_name": it["parent_ar"], "order": it["order"], "s": s})
        return sorted(rows, key=lambda r: (r["order"] or 0, r["key"]))

    fitems = _load("functional")
    fyears = sorted({y for it in fitems.values() for y in it["years"]})
    functional = {y: functional_snapshot(y)[1] for y in fyears}
    gyears = sorted({y for it in _load("governorate").values() for y in it["years"]})
    govs = {}
    for y in gyears:
        for r in governorates_snapshot(y)[1]:
            g = govs.setdefault(r["key"], {"key": r["key"], "name": r["name"], "geo": r["geo"], "s": {}})
            g["s"][y] = [r["value"], r["type"]]
    out = {"years": years, "summary": summary,
           "summary_names": {k: item_name("summary", k) for k in SUMMARY_KEYS_MAIN},
           "sectors": sec_meta, "chapters": chapters,
           "revenue": flat("revenue"), "econ_current": flat("econ_current"), "econ_capital": flat("econ_capital"),
           "functional": functional, "governorates": list(govs.values()),
           "types": value_types()}
    cache.set(ck, out, 600)
    return out
