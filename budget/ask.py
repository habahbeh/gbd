"""
«اسأل الموازنة»: محرك أسئلة بالعربية والإنجليزية يعمل محلياً على بيانات الموازنة.
"Ask the budget": a local, rule-based question engine over the budget data.

It recognises the year, the subject (a ministry, a governorate, a function, or
a headline item such as revenue / deficit) and the kind of answer wanted
(value, trend, ranking, comparison, share), then returns text plus a chart spec.
No external service is called, so answers are always traceable to the data.
"""
from __future__ import annotations

import difflib
import re

from . import labels, services
from .models import Chapter


def _n(s: str) -> str:
    s = s.lower()
    s = re.sub(r"[ًٌٍَُِّْـ]", "", s)
    s = re.sub(r"[أإآ]", "ا", s).replace("ة", "ه").replace("ى", "ي").replace("ؤ", "و").replace("ئ", "ي")
    s = re.sub(r"\bال", "", s)
    s = re.sub(r"[^\w\s]", " ", s)
    return re.sub(r"\s+", " ", s).strip()


STOP = set(_n(w) for w in (
    "كم ما هي هو موازنة ميزانية مخصصات نفقات انفاق إنفاق في عام لعام سنة للسنة المالية مقدار قيمة حجم "
    "الحكومة الأردن الاردن على من الى إلى عن و او أو هل كيف تطور خلال السنوات اكبر أكبر اعلى أعلى "
    "وزارة دائرة الجارية الرأسمالية رأسمالية جارية the of in for what is how much budget year ministry "
    "department spending expenditure allocation allocations show me compare trend largest top"
).split())

HEADLINE = [
    (("عجز", "deficit", "وفر", "surplus"), "deficit_after"),
    (("ضريبي", "ضرائب", "tax revenue", "taxes", "tax"), "tax_revenue"),
    (("غير الضريبي", "non-tax", "nontax"), "nontax_revenue"),
    (("منح", "grants", "مساعدات خارجية"), "grants"),
    (("فوائد", "interest"), "interest"),
    (("تقاعد", "pension"), "pensions"),
    (("دعم السلع", "subsid"), "subsidies"),
    (("معونة", "cash aid", "cash assistance"), "cash_aid"),
    (("جهاز العسكري", "military"), "military"),
    (("رأسمالي", "راسمالي", "capital"), "capital_exp"),
    (("جاري", "current"), "current_exp"),
    (("إيراد", "ايراد", "revenue", "income"), "total_revenue"),
    (("نفقات", "إنفاق", "انفاق", "expenditure", "spending", "مصروفات"), "total_exp"),
]

GOV_WORDS = {}
for k, (ar, en, _) in labels.GOVERNORATES.items():
    GOV_WORDS[_n(ar)] = k
    GOV_WORDS[en.lower().replace("'", "")] = k
GOV_WORDS[_n("عمان")] = "amman"
GOV_WORDS[_n("اربد")] = "irbid"

FUNC_WORDS = {}
for code, (ar, en, _) in labels.FUNCTION_SECTIONS.items():
    FUNC_WORDS[_n(ar)] = code
FUNC_WORDS.update({_n("التعليم"): "709", _n("الصحة"): "707", "education": "709", "health": "707",
                   "defense": "702", "defence": "702", _n("الدفاع"): "702", _n("الحماية الاجتماعية"): "710",
                   "social protection": "710", _n("البيئة"): "705", "environment": "705",
                   _n("الإسكان"): "706", "housing": "706"})

SUGGEST_AR = [
    "كم موازنة وزارة التربية والتعليم 2027؟",
    "ما حجم العجز في موازنة 2027؟",
    "تطور الإيرادات الضريبية خلال السنوات",
    "أكبر 10 وزارات من حيث النفقات",
    "مخصصات محافظة إربد الرأسمالية",
    "قارن بين وزارة الصحة ووزارة التربية والتعليم",
    "كم فوائد الدين العام 2026؟",
    "ما نسبة النفقات الرأسمالية من إجمالي النفقات؟",
]
SUGGEST_EN = [
    "What is the Ministry of Health budget in 2027?",
    "What is the budget deficit in 2027?",
    "Tax revenue trend over the years",
    "Top 10 ministries by expenditure",
    "Capital allocations for Irbid governorate",
    "Compare Ministry of Health and Ministry of Education",
    "Public debt interest in 2026",
    "Share of capital expenditure in total expenditure",
]


def suggestions():
    return SUGGEST_EN if services.lang() == "en" else SUGGEST_AR


def _fmt(v):
    if v is None:
        return "—"
    a = abs(v)
    en = services.lang() == "en"
    if a >= 1e9:
        s = f"{v / 1e9:,.2f} " + ("billion JOD" if en else "مليار دينار")
    elif a >= 1e6:
        s = f"{v / 1e6:,.1f} " + ("million JOD" if en else "مليون دينار")
    else:
        s = f"{v:,.0f} " + ("JOD" if en else "دينار")
    return s


def _type_label(t):
    return services.value_types().get(t, t or "")


ENTITY_WORDS = ("وزار", "دائر", "هيئ", "مؤسس", "مجلس", "ديوان", "سلط", "صندوق", "مركز", "شرك", "محكم", "مستشفى",
                "ministry", "department", "authority", "council", "court", "fund", "centre", "center", "commission",
                "corporation", "company", "bureau", "agency", "الأمن العام", "الامن العام", "الدفاع المدني",
                "الخدمات الطبية", "الجمارك", "public security", "customs", "army", "الجيش")


def _match_chapters(q: str, limit=2, year=None):
    qn = _n(q)
    with_data = {r["key"]: r["value"] for r in services.chapters_snapshot(year or services.latest_budget_year())}
    words = [w for w in qn.split() if w not in STOP and len(w) > 1]
    if not words:
        return []
    scored = []
    for c in Chapter.objects.all():
        for name in filter(None, [c.name_ar, c.name_en]):
            nn = _n(name)
            toks = set(nn.split()) - STOP
            if not toks:
                continue
            hit = sum(1 for w in words if any(w == t or (len(w) > 3 and len(t) > 2 and (w in t or t in w)) for t in toks))
            if not hit:
                continue
            ratio = difflib.SequenceMatcher(None, " ".join(words), " ".join(sorted(toks))).ratio()
            score = hit / len(toks) + hit / len(words) + ratio * 0.5
            if "/" not in name:
                score += 0.15  # prefer the ministry itself over its sub-departments
            if with_data.get(c.code):
                score += 0.6  # prefer entities that exist in the requested year (codes change after mergers)
            scored.append((score, c))
    scored.sort(key=lambda x: -x[0])
    if any(with_data.get(c.code) for _, c in scored):
        scored = [(sc, c) for sc, c in scored if with_data.get(c.code)]  # entities that exist in that year
    out, seen = [], set()
    for s, c in scored:
        if c.code in seen or s < 1.3:
            continue
        seen.add(c.code)
        out.append(c)
        if len(out) >= limit:
            break
    return out


def _years(q):
    return [int(y) for y in re.findall(r"(20[0-4]\d)", q)]


def answer(q: str) -> dict:
    q = (q or "").strip()
    en = services.lang() == "en"
    if not q:
        return {"ok": False, "text": "", "suggestions": suggestions()}
    ql = q.lower()
    qn = _n(q)
    yrs = _years(q)
    default_year = services.latest_budget_year()
    year = yrs[0] if yrs else default_year
    wants_trend = any(w in ql for w in ("تطور", "خلال السنوات", "trend", "over the years", "history", "عبر السنوات"))
    wants_top = any(w in ql for w in ("أكبر", "اكبر", "أعلى", "اعلى", "top", "largest", "highest", "ترتيب"))
    wants_compare = any(w in ql for w in ("قارن", "مقارنة", "compare", "versus", " vs ", "بين"))
    wants_share = any(w in ql for w in ("نسبة", "share", "percent", "%", "حصة"))
    kind = "exp_capital" if any(w in ql for w in ("رأسمالي", "راسمالي", "capital")) else (
        "exp_current" if any(w in ql for w in ("جاري", "current")) else "exp_total")

    # 1) ranking of ministries
    if wants_top and not any(w in ql for w in ("محافظ", "governorate")):
        n = int((re.findall(r"\b(\d{1,2})\b", q) or [10])[0])
        n = max(3, min(n, 25))
        rows = services.chapters_snapshot(year, kind)[:n]
        if not rows:
            return _none(year)
        title = (f"Top {n} entities by {'capital' if kind == 'exp_capital' else 'current' if kind == 'exp_current' else 'total'} expenditure, {year}"
                 if en else f"أكبر {n} جهات من حيث {'النفقات الرأسمالية' if kind == 'exp_capital' else 'النفقات الجارية' if kind == 'exp_current' else 'إجمالي النفقات'} لعام {year}")
        text = title + (": " if en else ": ") + "، ".join(f"{r['name']} ({_fmt(r['value'])})" for r in rows[:3]) + "…"
        return _resp(text, title, chart={"type": "barh", "labels": [r["name"] for r in rows],
                                         "values": [r["value"] for r in rows]}, year=year,
                     links=[("/budget/expenditure", "لوحة النفقات" if not en else "Expenditure dashboard")])

    # 2) governorates
    gov = next((k for w, k in GOV_WORDS.items() if w and w in (qn if not w.isascii() else ql)), None)
    if gov or any(w in ql for w in ("محافظ", "governorate")):
        gy, rows = services.governorates_snapshot(year)
        if not rows:
            return _none(year)
        if gov:
            r = next((r for r in rows if r["key"] == gov), None)
            if r:
                total = sum(x["value"] for x in rows)
                text = (f"Capital (decentralisation) allocations for {r['name']} governorate in {gy}: {_fmt(r['value'])} "
                        f"({r['value'] / total * 100:.1f}% of the governorates' total), {_type_label(r['type'])}."
                        if en else
                        f"المخصصات الرأسمالية (اللامركزية) لمحافظة {r['name']} لعام {gy}: {_fmt(r['value'])} "
                        f"أي {r['value'] / total * 100:.1f}% من مجموع مخصصات المحافظات ({_type_label(r['type'])}).")
                return _resp(text, r["name"], value=r["value"], year=gy,
                             chart={"type": "barh", "labels": [x["name"] for x in rows], "values": [x["value"] for x in rows],
                                    "highlight": r["name"]},
                             links=[("/budget/governorates", "خريطة المحافظات" if not en else "Governorates map")])
        title = f"Governorates capital allocations {gy}" if en else f"المخصصات الرأسمالية للمحافظات {gy}"
        return _resp(title, title, year=gy, chart={"type": "barh", "labels": [x["name"] for x in rows],
                                                   "values": [x["value"] for x in rows]},
                     links=[("/budget/governorates", "خريطة المحافظات" if not en else "Governorates map")])

    # 3) ministries / departments (only when the question names an entity, or nothing else matches)
    names_entity = any(w in ql for w in ENTITY_WORDS)
    headline_hit = any(any(w in ql for w in words) for words, _ in HEADLINE) or any(
        w in ql for w in ("تمويل", "قروض", "اقتراض", "borrow", "financing", "loans"))
    func_hit = any(w and len(w) > 2 and w in (ql if w.isascii() else qn) for w in FUNC_WORDS)
    chs = _match_chapters(q, limit=2 if wants_compare else 1, year=year) if (names_entity or not (headline_hit or func_hit)) else []
    if chs:
        if wants_compare and len(chs) == 2:
            a, b = chs
            sa, sb = services.chapter_profile(a.code)["total"], services.chapter_profile(b.code)["total"]
            ys = sorted({r["year"] for r in sa} & {r["year"] for r in sb})
            da, db = {r["year"]: r["value"] for r in sa}, {r["year"]: r["value"] for r in sb}
            va, vb = da.get(year), db.get(year)
            text = (f"In {year}: {a.name} {_fmt(va)} vs {b.name} {_fmt(vb)}." if en else
                    f"في عام {year}: {a.name} {_fmt(va)} مقابل {b.name} {_fmt(vb)}.")
            return _resp(text, f"{a.name} × {b.name}", year=year,
                         chart={"type": "line", "labels": ys, "series": [
                             {"name": a.name, "values": [da.get(y) for y in ys]},
                             {"name": b.name, "values": [db.get(y) for y in ys]}]},
                         links=[(f"/budget/entity/{a.code}", a.name), (f"/budget/entity/{b.code}", b.name)])
        c = chs[0]
        prof = services.chapter_profile(c.code)
        key = {"exp_total": "total", "exp_current": "current", "exp_capital": "capital"}[kind]
        ser = prof[key] or prof["total"]
        d = {r["year"]: r for r in ser}
        r = d.get(year) or (ser[-1] if ser else None)
        if not r:
            return _none(year)
        prev = d.get(r["year"] - 1)
        ch = ((r["value"] - prev["value"]) / prev["value"] * 100) if prev and prev["value"] else None
        what = {"total": ("total budget", "إجمالي موازنة"), "current": ("current expenditure", "النفقات الجارية لـ"),
                "capital": ("capital expenditure", "النفقات الرأسمالية لـ")}[key]
        if en:
            text = f"The {what[0]} of {c.name} ({c.code}) in {r['year']} is {_fmt(r['value'])} ({_type_label(r['type'])})"
            if ch is not None:
                text += f", {'up' if ch >= 0 else 'down'} {abs(ch):.1f}% from {r['year'] - 1}"
        else:
            text = f"{what[1]} {c.name} (الفصل {c.code}) لعام {r['year']}: {_fmt(r['value'])} ({_type_label(r['type'])})"
            if ch is not None:
                text += f"، {'بارتفاع' if ch >= 0 else 'بانخفاض'} نسبته {abs(ch):.1f}% عن عام {r['year'] - 1}"
        text += "."
        if wants_share:
            tot = dict((x["year"], x["value"]) for x in services.series("summary", "total_exp")).get(r["year"])
            if tot:
                text += (f" That is {r['value'] / tot * 100:.2f}% of total public expenditure." if en else
                         f" وتشكّل {r['value'] / tot * 100:.2f}% من إجمالي النفقات العامة.")
        return _resp(text, c.name, value=r["value"], year=r["year"],
                     chart={"type": "bar", "labels": [x["year"] for x in ser], "values": [x["value"] for x in ser],
                            "types": [x["type"] for x in ser], "highlight": r["year"]},
                     links=[(f"/budget/entity/{c.code}", ("Full profile of " if en else "الملف الكامل لـ ") + c.name)])

    # 4) functions (education, health...)
    fn = next((code for w, code in FUNC_WORDS.items() if w and len(w) > 2 and w in (ql if w.isascii() else qn)), None)
    if fn:
        fy, secs = services.functional_snapshot(year)
        s = next((x for x in secs if x["key"] == fn), None)
        if s:
            tot = sum(x["total"] for x in secs)
            text = (f"Spending on the '{s['name']}' function in {fy}: {_fmt(s['total'])} ({s['total'] / tot * 100:.1f}% of total)."
                    if en else
                    f"الإنفاق على وظيفة «{s['name']}» لعام {fy}: {_fmt(s['total'])}، أي {s['total'] / tot * 100:.1f}% من إجمالي النفقات.")
            return _resp(text, s["name"], value=s["total"], year=fy,
                         chart={"type": "pie", "labels": [x["name"] for x in s["children"]],
                                "values": [x["total"] for x in s["children"]]},
                         links=[("/budget/expenditure#functional", "التصنيف الوظيفي" if not en else "Functional classification")])

    # 5) headline items
    key = None
    for words, k in HEADLINE:
        if any(w in ql for w in words):
            key = k
            break
    if any(w in ql for w in ("تمويل", "قروض", "اقتراض", "borrow", "financing", "loans")):
        fin = services.financing(year)
        if fin["sources"]:
            tot = sum(x["value"] for x in fin["sources"])
            text = (f"Total financing needs in {year}: {_fmt(tot)}." if en else f"إجمالي احتياجات التمويل لعام {year}: {_fmt(tot)}.")
            return _resp(text, "financing", year=year, value=tot,
                         chart={"type": "pie", "labels": [x["name"] for x in fin["sources"]],
                                "values": [x["value"] for x in fin["sources"]]},
                         links=[("/budget/overview#financing", "موازنة التمويل" if not en else "Financing")])
    if wants_share and key in ("capital_exp", "current_exp", "interest", "pensions", "tax_revenue", "grants"):
        base = "total_revenue" if key in ("tax_revenue", "grants") else "total_exp"
        v = dict((x["year"], x["value"]) for x in services.series("summary", key))
        b = dict((x["year"], x["value"]) for x in services.series("summary", base))
        ys = [y for y in sorted(v) if y in b and b[y]]
        if year in v and year in b:
            pct = v[year] / b[year] * 100
            text = (f"{services.item_name('summary', key)} is {pct:.1f}% of {services.item_name('summary', base)} in {year}."
                    if en else f"تشكّل {services.item_name('summary', key)} ما نسبته {pct:.1f}% من {services.item_name('summary', base)} لعام {year}.")
            return _resp(text, services.item_name("summary", key), year=year,
                         chart={"type": "line", "labels": ys, "series": [
                             {"name": "%", "values": [round(v[y] / b[y] * 100, 2) for y in ys]}], "percent": True},
                         links=[("/budget/overview", "نظرة عامة" if not en else "Overview")])
    if key:
        ser = services.series("summary", key)
        d = {r["year"]: r for r in ser}
        r = d.get(year)
        name = services.item_name("summary", key)
        if not r:
            return _none(year)
        if wants_trend or len(yrs) >= 2:
            ys = [x for x in ser if (not yrs or min(yrs) <= x["year"] <= max(yrs))] if len(yrs) >= 2 else ser
            first, last = ys[0], ys[-1]
            growth = ((last["value"] / first["value"]) ** (1 / max(1, last["year"] - first["year"])) - 1) * 100 if first["value"] and last["value"] and first["value"] > 0 and last["value"] > 0 else None
            text = (f"{name} went from {_fmt(first['value'])} in {first['year']} to {_fmt(last['value'])} in {last['year']}"
                    if en else f"تطورت {name} من {_fmt(first['value'])} عام {first['year']} إلى {_fmt(last['value'])} عام {last['year']}")
            if growth is not None:
                text += (f" (average annual growth {growth:.1f}%)." if en else f" (بمعدل نمو سنوي {growth:.1f}%).")
            else:
                text += "."
            return _resp(text, name, year=last["year"],
                         chart={"type": "bar", "labels": [x["year"] for x in ys], "values": [x["value"] for x in ys],
                                "types": [x["type"] for x in ys]},
                         links=[("/budget/overview", "نظرة عامة" if not en else "Overview")])
        if key.startswith("deficit") and r["value"] is not None:
            word = ("deficit" if r["value"] < 0 else "surplus") if en else ("عجز" if r["value"] < 0 else "وفر")
            text = (f"Budget {word} {'after' if key == 'deficit_after' else 'before'} grants in {year}: {_fmt(abs(r['value']))} ({_type_label(r['type'])})."
                    if en else f"{'العجز' if r['value'] < 0 else 'الوفر'} في الموازنة {'بعد' if key == 'deficit_after' else 'قبل'} المنح لعام {year}: {_fmt(abs(r['value']))} ({_type_label(r['type'])}).")
        else:
            text = (f"{name} in {year}: {_fmt(r['value'])} ({_type_label(r['type'])})." if en else
                    f"{name} لعام {year}: {_fmt(r['value'])} ({_type_label(r['type'])}).")
        if key.startswith("deficit"):
            g = dict((x["year"], x["value"]) for x in services.series("summary", key + "_gdp")).get(year)
            if g is not None:
                text += (f" That is {abs(g):.1f}% of GDP." if en else f" ويعادل {abs(g):.1f}% من الناتج المحلي الإجمالي.")
        return _resp(text, name, value=r["value"], year=year,
                     chart={"type": "bar", "labels": [x["year"] for x in ser], "values": [x["value"] for x in ser],
                            "types": [x["type"] for x in ser], "highlight": year},
                     links=[("/budget/overview", "نظرة عامة" if not en else "Overview")])

    # 6) general "budget of year" question
    if yrs or any(w in ql for w in ("موازنة", "budget")):
        k = services.kpis(year)
        text = (f"Budget {year}: revenues {_fmt(k['total_revenue']['value'])}, expenditures {_fmt(k['total_exp']['value'])}, "
                f"deficit after grants {_fmt(abs(k['deficit_after']['value'] or 0))}." if en else
                f"موازنة {year}: الإيرادات {_fmt(k['total_revenue']['value'])}، النفقات {_fmt(k['total_exp']['value'])}، "
                f"والعجز بعد المنح {_fmt(abs(k['deficit_after']['value'] or 0))}.")
        return _resp(text, str(year), year=year, chart={"type": "pie", "labels": [
            k["current_exp"]["name"], k["capital_exp"]["name"]],
            "values": [k["current_exp"]["value"], k["capital_exp"]["value"]]},
            links=[("/budget/overview", "نظرة عامة" if not en else "Overview")])

    return {"ok": False, "suggestions": suggestions(),
            "text": ("I couldn't understand the question. Try naming a ministry, a governorate, a year, or an item such as revenue or deficit."
                     if en else "لم أتمكن من فهم السؤال. جرّب ذكر اسم وزارة أو محافظة أو سنة، أو بنداً مثل الإيرادات أو العجز.")}


def _none(year):
    en = services.lang() == "en"
    return {"ok": False, "suggestions": suggestions(),
            "text": f"No data available for {year}." if en else f"لا تتوفر بيانات لعام {year}."}


def _resp(text, title, chart=None, value=None, year=None, links=None):
    lang = services.lang()
    return {"ok": True, "text": text, "title": title, "value": value, "year": year, "chart": chart,
            "links": [{"url": f"/{lang}{u}", "label": l} for u, l in (links or [])],
            "source": ("Source: General Budget Law main tables (GBD)" if lang == "en"
                       else "المصدر: الجداول الرئيسية لقوانين الموازنة العامة — دائرة الموازنة العامة"),
            "suggestions": suggestions()[:4]}
