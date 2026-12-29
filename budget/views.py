from django.db.models import Q
from django.http import Http404
from django.shortcuts import get_object_or_404, render
from django.utils.translation import get_language

from . import ask as ask_engine
from . import services
from .models import Chapter, ReleaseDocument, Sector

RELEASE_TITLES = {
    "law-min": ("قانون الموازنة العامة", "General Budget Law"),
    "draft-min": ("مشروع قانون الموازنة العامة", "Draft General Budget Law"),
    "law-gu": ("قانون موازنات الوحدات الحكومية", "Government Units Budget Law"),
    "draft-gu": ("مشروع قانون موازنات الوحدات الحكومية", "Draft Government Units Budget Law"),
    "manpower-min": ("نظام تشكيلات الوزارات والدوائر الحكومية", "Job Formations Bylaw — Ministries & Departments"),
    "manpower-gu": ("نظام تشكيلات الوحدات الحكومية", "Job Formations Bylaw — Government Units"),
}


def _en():
    return (get_language() or "ar")[:2] == "en"


def _year(request, default=None):
    y = request.GET.get("year", "")
    years = services.years_available()
    d = default or services.latest_budget_year()
    if y.isdigit() and int(y) in years:
        return int(y)
    return d if d in years or not years else years[-1]


def _ctx(request, **kw):
    years = services.years_available()
    kw.setdefault("years", years)
    kw.setdefault("budget_year", services.latest_budget_year())
    kw.setdefault("vtypes", services.value_types())
    return kw


def hub(request):
    year = services.latest_budget_year()
    return render(request, "budget/hub.html", _ctx(request, year=year, kpi=services.kpis(year),
                                                   suggestions=ask_engine.suggestions()[:4]))


def overview(request):
    year = _year(request)
    return render(request, "budget/overview.html", _ctx(request, year=year, kpi=services.kpis(year)))


def revenue(request):
    year = _year(request)
    return render(request, "budget/revenue.html", _ctx(request, year=year, kpi=services.kpis(year)))


def expenditure(request):
    year = _year(request)
    return render(request, "budget/expenditure.html", _ctx(request, year=year, kpi=services.kpis(year),
                                                           sectors=Sector.objects.all()))


def entities(request):
    year = _year(request)
    rows = services.chapters_snapshot(year)
    by_code = {r["key"]: r for r in rows}
    q = request.GET.get("q", "").strip()
    sector = request.GET.get("sector", "")
    kind = request.GET.get("kind", "ministry")
    qs = Chapter.objects.select_related("sector").filter(kind=kind)
    if q:
        qs = qs.filter(Q(name_ar__icontains=q) | Q(name_en__icontains=q) | Q(code__startswith=q))
    if sector:
        qs = qs.filter(sector__code=sector)
    items = []
    total = sum(r["value"] for r in rows) or 1
    prev_year = year - 1
    prev = {r["key"]: r["value"] for r in services.chapters_snapshot(prev_year)}
    for c in qs.prefetch_related(None):
        r = by_code.get(c.code)
        if kind == "ministry" and not (r and r["value"]) and not q:
            continue
        v = r["value"] if r else None
        pv = prev.get(c.code)
        chg = ((v - pv) / pv * 100) if (v is not None and pv) else None
        items.append({"c": c, "value": v, "share": (v / total * 100) if v is not None else None, "prev": pv, "chg": chg})
    items.sort(key=lambda x: -(x["value"] or 0))
    top = items[0]["value"] if items and items[0]["value"] else 1
    for i, it in enumerate(items, 1):
        it["rank"] = i
        it["w"] = round((it["value"] or 0) / top * 100, 1)
    shown = sum(it["value"] or 0 for it in items)
    top5 = sum(it["value"] or 0 for it in items[:5])
    stats = {"total": shown, "count": len(items), "top5": (top5 / shown * 100) if shown else 0,
             "up": sum(1 for it in items if it["chg"] is not None and it["chg"] > 0),
             "down": sum(1 for it in items if it["chg"] is not None and it["chg"] < 0),
             "sectors": len({it["c"].sector_id for it in items if it["c"].sector_id})}
    return render(request, "budget/entities.html", _ctx(request, year=year, items=items, q=q, sector=sector,
                                                        kind=kind, sectors=Sector.objects.all(), stats=stats,
                                                        prev_year=prev_year))


def chapter(request, code):
    c = get_object_or_404(Chapter.objects.select_related("sector"), code=code)
    prof = services.chapter_profile(code)
    if not any(v for k, v in prof.items() if k != "note"):
        prof = None
    year = _year(request)
    docs = ReleaseDocument.objects.filter(chapter=c).order_by("-year", "kind")
    latest = {}
    for d in docs:
        latest.setdefault(d.kind, d)
    peers = Chapter.objects.filter(sector=c.sector).exclude(pk=c.pk)[:12] if c.sector else []
    rank = None
    rows = services.chapters_snapshot(year)
    for i, r in enumerate(rows, 1):
        if r["key"] == code:
            rank = {"pos": i, "of": len(rows), "value": r["value"], "share": r["value"] / sum(x["value"] for x in rows) * 100}
    return render(request, "budget/entity.html", _ctx(request, c=c, prof=prof, year=year, docs=docs[:60],
                                                      latest_docs=latest.values(), peers=peers, rank=rank))


def governorates(request):
    year = _year(request)
    gy, rows = services.governorates_snapshot(year)
    return render(request, "budget/governorates.html", _ctx(request, year=year, gyear=gy, rows=rows))


def compare(request):
    year = _year(request)
    chapters = Chapter.objects.filter(kind="ministry").order_by("code")
    return render(request, "budget/compare.html", _ctx(request, year=year, chapters=chapters))


def ask(request):
    q = request.GET.get("q", "")
    result = ask_engine.answer(q) if q else None
    return render(request, "budget/ask.html", _ctx(request, q=q, result=result,
                                                   suggestions=ask_engine.suggestions()))


def citizen(request):
    year = _year(request)
    from core.models import Document

    fy, funcs = services.functional_snapshot(year)
    k = services.kpis(year)
    from core.models import Explainer

    guides = Document.objects.filter(category__slug="citizen-guid").order_by("-year", "order")[:8]
    ex = {kind: [] for kind, _ in Explainer.KINDS}
    total_exp = k["total_exp"]["value"] or 0
    for e in Explainer.objects.filter(is_active=True):
        if e.kind == "daily" and e.func_code:
            e.amount = services.functional_amount(e.func_code, year)
            if e.amount and total_exp:
                e.amount["share"] = e.amount["total"] / total_exp * 100
        ex[e.kind].append(e)
    indicators = [(key, services.item_name("summary", key)) for key in
                  ("total_exp", "total_revenue", "deficit_after", "current_exp", "capital_exp",
                   "tax_revenue", "nontax_revenue", "grants")]
    return render(request, "budget/citizen.html", _ctx(request, year=year, kpi=k, funcs=funcs, fyear=fy,
                                                       guides=guides, ex=ex, indicators=indicators))


def analytics(request):
    """التحليل المتعمق: ratios, change drivers, structure, ministries growth map and ranks."""
    year = _year(request)
    return render(request, "budget/analytics.html", _ctx(request, year=year, data=services.analytics()))


def explorer(request):
    """لوحة الموازنة التفاعلية الشاملة: every figure is cross-filtered from one data cube."""
    return render(request, "budget/explorer.html", _ctx(request, year=_year(request)))


def builder(request):
    """منشئ التقارير والأشكال: pick data, items, years, measure and chart type; export anything."""
    return render(request, "budget/builder.html", _ctx(request, year=_year(request), no_year=True))


def simulator(request):
    """وازِن الموازنة بنفسك: change revenues and sector spending, see the deficit move."""
    return render(request, "budget/simulator.html", _ctx(request, year=_year(request), no_year=True))


def tax_calculator(request):
    """أين تذهب ضرائبي: estimate a household's taxes and how the budget spends them."""
    return render(request, "budget/tax.html", _ctx(request, year=_year(request), no_year=True))


def capital_map(request):
    """خريطة الإنفاق الرأسمالي في المحافظات (and entered capital projects)."""
    return render(request, "budget/capital_map.html", _ctx(request, year=_year(request), no_year=True))


def glossary(request):
    """قاموس الموازنة: all terms, grouped by first letter (ignoring the article) and by topic."""
    from core.models import Explainer
    en = _en()
    norm = str.maketrans("أإآ", "ااا")

    def key(e):
        t = (e.title_en or e.title_ar) if en else e.title_ar
        t = t.strip()
        if not en and t.startswith("ال"):
            t = t[2:]
        return t.translate(norm).upper()

    topics = dict(Explainer.TOPICS)
    terms = list(Explainer.objects.filter(kind="glossary", is_active=True))
    for e in terms:
        e.sort = key(e)
        e.letter = e.sort[:1]
        e.topic_label = topics.get(e.topic, "")
    terms.sort(key=lambda e: e.sort)
    letters = []
    for e in terms:
        if not letters or letters[-1]["l"] != e.letter:
            letters.append({"l": e.letter, "terms": []})
        letters[-1]["terms"].append(e)
    counts = {k: sum(1 for e in terms if e.topic == k) for k, _ in Explainer.TOPICS}
    topic_list = [{"k": k, "label": v, "n": counts[k]} for k, v in Explainer.TOPICS if counts[k]]
    return render(request, "budget/glossary.html", _ctx(request, letters=letters, terms=terms, topics=topic_list))


def open_data(request):
    from .models import BudgetSource

    return render(request, "budget/open_data.html", _ctx(request, sources=BudgetSource.objects.filter(is_active=True),
                                                         tables=__import__("budget.models", fromlist=["BudgetFact"]).BudgetFact.TABLES))


def releases(request, kind, year=None):
    kind = kind.lower()
    if kind not in RELEASE_TITLES:
        raise Http404
    qs = ReleaseDocument.objects.filter(kind=kind)
    years = sorted(set(qs.values_list("year", flat=True)), reverse=True)
    if not years:
        raise Http404
    year = year if year in years else years[0]
    docs = qs.filter(year=year).select_related("chapter__sector")
    main = [d for d in docs if d.is_main]
    groups = {}
    for d in docs:
        if d.is_main:
            continue
        sec = (d.sector_name or "").strip()
        if not sec.startswith("قطاع"):
            # government units are not grouped by sector on the old site: use the linked
            # chapter's sector, else one "government units" group
            sec = d.chapter.sector.name_ar if getattr(d, "chapter", None) and d.chapter.sector else (
                "الوحدات الحكومية" if kind.endswith("-gu") else "أخرى")
        groups.setdefault(sec, []).append(d)
    sec_en = {x.name_ar: x.name_en for x in Sector.objects.all()} if _en() else {}
    sec_en.update({"الوحدات الحكومية": "Government units", "أخرى": "Other"} if _en() else {})
    groups = [{"name": sec_en.get(k) or k, "docs": v} for k, v in groups.items()]
    title = RELEASE_TITLES[kind][1 if _en() else 0]
    related = [(k, v[1 if _en() else 0]) for k, v in RELEASE_TITLES.items() if k != kind]
    has_data = kind.endswith("-min") and year in services.years_available()
    return render(request, "budget/releases.html", _ctx(request, kind=kind, year=year, years_list=years, main=main,
                                                        groups=groups, title=title, related=related,
                                                        has_data=has_data))
