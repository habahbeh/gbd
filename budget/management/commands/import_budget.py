"""
استيراد ملف «الجداول الرئيسية» لقانون/مشروع قانون الموازنة.

  python manage.py import_budget data/budget_pdfs/draft-min-2027.pdf --year 2027 --kind draft
  python manage.py import_budget --all        # every file in data/budget_pdfs (name: law-min-2026.pdf)
"""
import json
import re
from pathlib import Path

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError

from budget.importer import import_pdf
from budget.models import BudgetSource


def names_en():
    p = Path(settings.BASE_DIR) / "data" / "names_en.json"
    return json.load(open(p, encoding="utf-8"))["names"] if p.exists() else {}


class Command(BaseCommand):
    help = "Import budget main-tables PDF(s) into BudgetFact"

    def add_arguments(self, parser):
        parser.add_argument("pdf", nargs="?")
        parser.add_argument("--year", type=int)
        parser.add_argument("--kind", choices=["law", "draft"], default="law")
        parser.add_argument("--all", action="store_true")

    def handle(self, *args, **o):
        en = names_en()
        files = []
        if o["all"]:
            for p in sorted((Path(settings.BASE_DIR) / "data" / "budget_pdfs").glob("*.pdf")):
                m = re.match(r"(law|draft)-min-(\d{4})", p.stem)
                if m:
                    files.append((p, m.group(1), int(m.group(2))))
        elif o["pdf"]:
            if not o["year"]:
                raise CommandError("--year is required")
            files.append((Path(o["pdf"]), o["kind"], o["year"]))
        else:
            raise CommandError("give a PDF path or --all")
        for path, kind, year in files:
            title = (f"الجداول الرئيسية — {'مشروع قانون' if kind == 'draft' else 'قانون'} الموازنة العامة {year}")
            src, _ = BudgetSource.objects.update_or_create(
                budget_year=year, kind=kind,
                defaults={"title": title,
                          "source_url": f"https://www.gbd.gov.jo/Uploads/Files/gbd/{kind}-min/{year}/ar/2.pdf"},
            )
            try:
                counts = import_pdf(src, path, en)
            except Exception as e:  # keep going with the other years
                self.stderr.write(self.style.WARNING(f"{path.name}: {e}"))
                src.import_log = f"ERROR: {e}"
                src.is_active = False
                src.save()
                continue
            self.stdout.write(self.style.SUCCESS(f"{path.name}: {sum(counts.values())} values {counts}"))
