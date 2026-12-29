"""
استيراد الجداول الرئيسية من ملف PDF إلى قاعدة البيانات.
Turns a parsed "Main Tables" PDF into BudgetFact rows for one BudgetSource.
Used both by the admin action and by ``manage.py import_budget``.
"""
from __future__ import annotations

from collections import defaultdict
from decimal import Decimal

from django.db import transaction
from django.utils import timezone

from . import labels
from .models import BudgetFact, BudgetSource, Chapter
from .pdfparse import parse_main_tables, to_records

CHAPTER_TABLES = {"exp_total", "exp_current", "exp_capital", "gu_revenue", "gu_exp_total"}


def _english(rec, names_en: dict) -> str:
    t, k, ar = rec["table"], rec["item_key"], rec["item_name_ar"]
    if t == "summary":
        if k in labels.SUMMARY:
            return labels.SUMMARY[k][1]
        for a, e in labels.FINANCING_EN.items():
            if a in ar or ar in a:
                return e
        return ""
    if t == "revenue":
        return labels.REVENUE_EN.get(k, "")
    if t in ("econ_current", "econ_capital"):
        return labels.ECON_EN.get(k, "")
    if t == "governorate":
        return labels.GOVERNORATES.get(k, ("", ""))[1]
    if t in CHAPTER_TABLES:
        return names_en.get(k, "")
    return ""


def _fix_deficits(recs: list[dict]) -> None:
    """Recompute deficits from revenue - expenditure; older PDFs print them unsigned."""
    idx = defaultdict(dict)
    for r in recs:
        if r["table"] == "summary":
            idx[(r["value_type"], r["fiscal_year"])][r["item_key"]] = r
    for _, items in idx.items():
        rev, dom, exp = items.get("total_revenue"), items.get("domestic_revenue"), items.get("total_exp")
        if not (rev and exp):
            continue
        pairs = [("deficit_after", rev), ("deficit_before", dom)]
        for key, base in pairs:
            d = items.get(key)
            if not (d and base):
                continue
            d["amount"] = base["amount"] - exp["amount"]
            g = items.get(key + "_gdp")
            if g:
                g["amount"] = abs(g["amount"]) * (-1 if d["amount"] < 0 else 1)


@transaction.atomic
def save_records(source: BudgetSource, recs: list[dict], names_en: dict | None = None) -> dict:
    names_en = names_en or {}
    _fix_deficits(recs)
    BudgetFact.objects.filter(source=source).delete()
    chapters = {c.code: c for c in Chapter.objects.all()}
    objs, created_ch = [], 0
    for r in recs:
        ch = None
        if r["table"] in CHAPTER_TABLES:
            code = r["item_key"]
            ch = chapters.get(code)
            if ch is None:
                ch = Chapter.objects.create(
                    code=code,
                    name_ar=r["item_name_ar"][:300],
                    name_en=names_en.get(code, ""),
                    kind="unit" if r["table"].startswith("gu_") or code.startswith("8") else "ministry",
                )
                chapters[code] = ch
                created_ch += 1
        objs.append(
            BudgetFact(
                source=source,
                table=r["table"],
                item_key=r["item_key"],
                item_name_ar=r["item_name_ar"][:300],
                item_name_en=_english(r, names_en)[:300],
                parent_key=r.get("parent_key", "")[:40],
                parent_name_ar=r.get("parent_name_ar", "")[:300],
                chapter=ch,
                fiscal_year=r["fiscal_year"],
                value_type=r["value_type"],
                measure=r.get("measure", "amount"),
                amount=Decimal(str(r["amount"])),
                order=r.get("order", 0),
            )
        )
    BudgetFact.objects.bulk_create(objs, batch_size=2000)
    counts = defaultdict(int)
    for o in objs:
        counts[o.table] += 1
    source.imported_at = timezone.now()
    source.import_log = "\n".join(f"{k}: {v}" for k, v in sorted(counts.items()))
    if created_ch:
        source.import_log += f"\nnew chapters: {created_ch}"
    source.save(update_fields=["imported_at", "import_log"])
    from .services import clear_cache

    clear_cache()
    return dict(counts)


def import_pdf(source: BudgetSource, path=None, names_en: dict | None = None) -> dict:
    path = path or source.pdf.path
    found = parse_main_tables(path, source.budget_year)
    if "summary" not in found:
        raise ValueError("لم يتم العثور على جدول «خلاصة الموازنة العامة للسنوات» في الملف.")
    recs = to_records(found)
    return save_records(source, recs, names_en)
