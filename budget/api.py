"""
واجهة برمجية (JSON) تغذي الرسوم البيانية، ومتاحة للعموم كبيانات مفتوحة.
Public JSON API used by the charts and available as open data.
"""
import csv
import io

from django.http import HttpResponse, JsonResponse
from django.utils.translation import activate
from django.views.decorators.cache import cache_page
from django.views.decorators.http import require_GET

from . import ask as ask_engine
from . import services
from .models import BudgetFact, Chapter
from core.security import csv_safe


def _lang(request):
    lang = request.GET.get("lang", "ar")
    activate("en" if lang == "en" else "ar")


def _year(request):
    y = request.GET.get("year", "")
    return int(y) if y.isdigit() else services.latest_budget_year()


def _json(data):
    return JsonResponse(data, json_dumps_params={"ensure_ascii": False}, safe=False)


@require_GET
@cache_page(300)
def summary(request):
    _lang(request)
    return _json(services.summary_table())


@require_GET
def kpis(request):
    _lang(request)
    return _json(services.kpis(_year(request)))


@require_GET
@cache_page(300)
def revenue(request):
    _lang(request)
    y = _year(request)
    rows = sorted(services.snapshot("revenue", y), key=lambda r: r["key"])
    series = {r["key"]: services.series("revenue", r["key"]) for r in rows}
    return _json({"year": y, "items": rows, "series": series,
                  "names": {r["key"]: r["name"] for r in rows}})


@require_GET
@cache_page(300)
def expenditure(request):
    _lang(request)
    y = _year(request)
    table = {"current": "exp_current", "capital": "exp_capital"}.get(request.GET.get("type"), "exp_total")
    return _json({"year": y, "items": services.chapters_snapshot(y, table)})


@require_GET
@cache_page(300)
def sectors(request):
    _lang(request)
    y = _year(request)
    return _json({"year": y, "items": services.sectors_snapshot(y)})


@require_GET
@cache_page(300)
def functional(request):
    _lang(request)
    y, secs = services.functional_snapshot(_year(request))
    return _json({"year": y, "items": secs})


@require_GET
@cache_page(300)
def economic(request):
    _lang(request)
    y = _year(request)
    cur = services.snapshot("econ_current", y)
    cap = services.snapshot("econ_capital", y)
    return _json({"year": y, "current": cur, "capital": cap})


@require_GET
@cache_page(300)
def governorates(request):
    _lang(request)
    y, rows = services.governorates_snapshot(_year(request))
    return _json({"year": y, "items": rows})


@require_GET
@cache_page(300)
def financing(request):
    _lang(request)
    y = _year(request)
    return _json({"year": y, **services.financing(y)})


@require_GET
@cache_page(300)
def approved(request):
    """Each budget law's approved figure for its own year, with actual / re-estimate."""
    _lang(request)
    key = request.GET.get("key", "total_exp")
    return _json({"key": key, "name": services.item_name("summary", key), "items": services.approved_series(key)})


@require_GET
def entity(request, code):
    _lang(request)
    c = Chapter.objects.filter(code=code).first()
    if not c:
        return JsonResponse({"error": "not found"}, status=404)
    return _json({"code": c.code, "name": c.name, "sector": c.sector.name if c.sector else "",
                  **services.chapter_profile(code)})


@require_GET
@cache_page(300)
def entities(request):
    _lang(request)
    return _json([{"code": c.code, "name": c.name, "kind": c.kind, "sector": c.sector.code if c.sector else ""}
                  for c in Chapter.objects.select_related("sector")])


@require_GET
def ask(request):
    _lang(request)
    return _json(ask_engine.answer(request.GET.get("q", "")))


def _rows(request):
    table = request.GET.get("table")
    qs = BudgetFact.objects.filter(source__is_active=True).select_related("source")
    if table:
        qs = qs.filter(table=table)
    for f in qs.order_by("table", "item_key", "fiscal_year", "value_type").iterator():
        yield [f.source.budget_year, f.source.get_kind_display(), f.table, f.item_key, f.item_name_ar,
               f.item_name_en, f.parent_key, f.fiscal_year, f.value_type, f.measure, float(f.amount)]


HEAD = ["source_budget_year", "source", "table", "item_code", "item_ar", "item_en", "parent_code",
        "fiscal_year", "value_type", "measure", "amount_jod"]


@require_GET
def export_csv(request):
    buf = io.StringIO()
    buf.write("﻿")  # Excel opens UTF-8 Arabic correctly with a BOM
    w = csv.writer(buf)
    w.writerow(HEAD)
    for r in _rows(request):
        w.writerow([csv_safe(c) for c in r])
    resp = HttpResponse(buf.getvalue(), content_type="text/csv; charset=utf-8")
    resp["Content-Disposition"] = 'attachment; filename="gbd-budget-data.csv"'
    return resp


@require_GET
def export_xlsx(request):
    from openpyxl import Workbook
    from openpyxl.styles import Font, PatternFill

    wb = Workbook()
    ws = wb.active
    ws.title = "budget"
    ws.sheet_view.rightToLeft = True
    ws.append(HEAD)
    for c in ws[1]:
        c.font = Font(bold=True, color="FFFFFF")
        c.fill = PatternFill("solid", fgColor="1B2A4A")
    for r in _rows(request):
        ws.append([csv_safe(c) for c in r])
    ws.freeze_panes = "A2"
    out = io.BytesIO()
    wb.save(out)
    resp = HttpResponse(out.getvalue(), content_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
    resp["Content-Disposition"] = 'attachment; filename="gbd-budget-data.xlsx"'
    return resp


@require_GET
@cache_page(300)
def explorer(request):
    _lang(request)
    return _json(services.explorer_cube())


@require_GET
def reference(request):
    """السكان ومؤشر الأسعار وسكان المحافظات — لتحويل الأرقام إلى أسعار ثابتة أو لكل مواطن."""
    from .models import ReferenceValue
    en = request.GET.get("lang") == "en"
    out = {"population": {}, "cpi": {}, "gov_population": {}, "sources": {}}
    for r in ReferenceValue.objects.all():
        v = float(r.value)
        if r.series == "gov_population":
            out["gov_population"].setdefault(r.key, {})[r.year] = v
        else:
            out[r.series][r.year] = v
        out["sources"][r.series] = {"name": (r.source_en or r.source_ar) if en else r.source_ar, "url": r.source_url}
    for k in ("population", "cpi"):
        ys = sorted(out[k]); out[k + "_last"] = ys[-1] if ys else None
    gy = sorted({y for d in out["gov_population"].values() for y in d})
    out["gov_population_last"] = gy[-1] if gy else None
    return _json(out)


@require_GET
def tax(request):
    """قواعد حاسبة «أين تذهب ضرائبي» كما أدخلتها الدائرة."""
    from .models import TaxSetting
    en = request.GET.get("lang") == "en"
    s = TaxSetting.objects.prefetch_related("brackets").first()
    if not s:
        return _json({"available": False})
    f = lambda d: float(d) if d is not None else None
    return _json({"available": True, "verified": s.verified, "law": (s.law_ref_en or s.law_ref_ar) if en else s.law_ref_ar,
                  "source_url": s.source_url, "updated": s.updated.date().isoformat(),
                  "personal": f(s.personal_exemption), "dependants": f(s.dependants_exemption),
                  "extra_per_person": f(s.extra_exemption_per_person), "extra_children_cap": f(s.extra_exemption_children_cap),
                  "family_cap": f(s.family_exemption_cap), "nc_threshold": f(s.national_contribution_threshold),
                  "nc_rate": f(s.national_contribution_rate), "gst": f(s.sales_tax_rate),
                  "brackets": [{"upper": f(b.upper), "rate": f(b.rate)} for b in s.brackets.all()]})


@require_GET
def projects(request):
    """المشاريع الرأسمالية المُدخلة حسب المحافظة والسنة."""
    from .models import CapitalProject
    en = request.GET.get("lang") == "en"
    q = CapitalProject.objects.select_related("chapter")
    if request.GET.get("year", "").isdigit():
        q = q.filter(year=int(request.GET["year"]))
    return _json({"items": [{"gov": p.governorate, "year": p.year, "name": (p.name_en or p.name_ar) if en else p.name_ar,
                             "entity": (p.chapter.tr("name") if p.chapter else ""), "amount": float(p.amount), "status": p.status_ar}
                            for p in q], "years": sorted(set(CapitalProject.objects.values_list("year", flat=True)))})
