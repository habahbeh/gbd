"""تنظيف النصوص المنسقة المخزنة — clean every stored rich-text field with the site's HTML allowlist.

    python manage.py sanitize_content            # report only
    python manage.py sanitize_content --apply    # save the cleaned text
"""
from django.apps import apps
from django.core.management.base import BaseCommand

from core.security import RICH_TEXT, clean_html


class Command(BaseCommand):
    help = "Remove scripts and unsafe markup from stored rich text (pages, news, FAQ, category intros)."

    def add_arguments(self, parser):
        parser.add_argument("--apply", action="store_true", help="save the cleaned text (default: report only)")

    def handle(self, *args, apply=False, **kw):
        changed = 0
        for label, fields in RICH_TEXT.items():
            model = apps.get_model(label)
            for obj in model.objects.all():
                upd = {}
                for f in fields:
                    v = getattr(obj, f, "") or ""
                    c = clean_html(v)
                    if c != v:
                        upd[f] = c
                if upd:
                    changed += 1
                    self.stdout.write(f"{label} #{obj.pk}: {', '.join(upd)}")
                    if apply:
                        model.objects.filter(pk=obj.pk).update(**upd)
        self.stdout.write(self.style.SUCCESS(f"{changed} records {'cleaned' if apply else 'would change'}"))
