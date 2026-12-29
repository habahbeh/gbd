import json
from pathlib import Path

from django.conf import settings
from django.contrib import admin, messages
from django.core.cache import cache
from django.utils.html import format_html
from django.utils.translation import gettext_lazy as _
from import_export import resources
from import_export.admin import ImportExportModelAdmin

from .importer import import_pdf
from .models import BudgetFact, BudgetSource, Chapter, ReleaseDocument, Sector
from .services import clear_cache


@admin.register(Sector)
class SectorAdmin(admin.ModelAdmin):
    list_display = ["code", "name_ar", "name_en", "swatch", "order"]
    list_editable = ["order"]

    @admin.display(description=_("اللون"))
    def swatch(self, obj):
        return format_html('<span style="display:inline-block;width:28px;height:16px;border-radius:4px;background:{}"></span>', obj.color)


@admin.register(Chapter)
class ChapterAdmin(admin.ModelAdmin):
    list_display = ["code", "name_ar", "name_en", "sector", "kind", "is_active"]
    list_filter = ["kind", "sector", "is_active"]
    list_editable = ["sector", "is_active"]
    search_fields = ["code", "name_ar", "name_en"]


class FactResource(resources.ModelResource):
    class Meta:
        model = BudgetFact
        fields = ["id", "source", "table", "item_key", "item_name_ar", "item_name_en", "parent_key",
                  "fiscal_year", "value_type", "measure", "amount", "order"]


@admin.register(BudgetFact)
class FactAdmin(ImportExportModelAdmin):
    resource_classes = [FactResource]
    list_display = ["item_name_ar", "table", "item_key", "fiscal_year", "value_type", "amount_fmt", "source"]
    list_filter = ["table", "value_type", "fiscal_year", "source"]
    search_fields = ["item_name_ar", "item_name_en", "item_key"]
    list_per_page = 50

    @admin.display(description=_("القيمة"), ordering="amount")
    def amount_fmt(self, obj):
        return f"{obj.amount:,.0f}" if obj.measure != "ratio" else f"{obj.amount}%"

    def save_model(self, request, obj, form, change):
        super().save_model(request, obj, form, change)
        clear_cache()
        cache.clear()


@admin.register(BudgetSource)
class SourceAdmin(admin.ModelAdmin):
    list_display = ["title", "budget_year", "kind", "is_active", "imported_at", "facts_count"]
    list_filter = ["kind", "is_active"]
    list_editable = ["is_active"]
    readonly_fields = ["imported_at", "import_log"]
    actions = ["run_import"]
    fieldsets = [
        (None, {"fields": ["title", "budget_year", "kind", "is_active"]}),
        (_("الملف"), {"fields": ["pdf", "source_url"],
                      "description": _("الخطوات: 1) ارفع ملف «الجداول الرئيسية» PDF  2) احفظ  3) من القائمة اختر "
                                       "«استيراد البيانات من الملف» ثم «تنفيذ». ستتحدث لوحات المعلومات تلقائياً.")}),
        (_("نتيجة آخر استيراد"), {"fields": ["imported_at", "import_log"]}),
    ]

    @admin.display(description=_("عدد القيم"))
    def facts_count(self, obj):
        return obj.facts.count()

    @admin.action(description=_("استيراد البيانات من الملف المرفوع"))
    def run_import(self, request, queryset):
        p = Path(settings.BASE_DIR) / "data" / "names_en.json"
        names = json.load(open(p, encoding="utf-8"))["names"] if p.exists() else {}
        for src in queryset:
            if not src.pdf:
                self.message_user(request, f"{src}: {_('لا يوجد ملف مرفوع')}", messages.WARNING)
                continue
            try:
                counts = import_pdf(src, names_en=names)
                self.message_user(request, f"{src}: {sum(counts.values()):,} ✓", messages.SUCCESS)
            except Exception as e:
                self.message_user(request, f"{src}: {e}", messages.ERROR)
        cache.clear()

    def save_model(self, request, obj, form, change):
        super().save_model(request, obj, form, change)
        clear_cache()
        cache.clear()


@admin.register(ReleaseDocument)
class ReleaseAdmin(admin.ModelAdmin):
    list_display = ["title_ar", "kind", "year", "is_main", "chapter", "open_link"]
    list_filter = ["kind", "year", "is_main"]
    search_fields = ["title_ar", "title_en", "url"]
    autocomplete_fields = ["chapter"]

    @admin.display(description=_("فتح"))
    def open_link(self, obj):
        return format_html('<a href="{}" target="_blank">↗</a>', obj.url)


from .models import CapitalProject, ReferenceValue, TaxBracket, TaxSetting  # noqa: E402


@admin.register(ReferenceValue)
class ReferenceValueAdmin(admin.ModelAdmin):
    list_display = ["series", "key", "year", "value", "source_ar"]
    list_filter = ["series", "year"]
    list_editable = ["value"]
    search_fields = ["key", "source_ar"]

    def save_model(self, request, obj, form, change):
        super().save_model(request, obj, form, change); clear_cache()


class TaxBracketInline(admin.TabularInline):
    model = TaxBracket
    extra = 0


@admin.register(TaxSetting)
class TaxSettingAdmin(admin.ModelAdmin):
    list_display = ["title_ar", "verified", "sales_tax_rate", "updated"]
    inlines = [TaxBracketInline]


class ProjectResource(resources.ModelResource):
    class Meta:
        model = CapitalProject
        fields = ["id", "governorate", "year", "name_ar", "name_en", "chapter", "amount", "status_ar", "order"]


@admin.register(CapitalProject)
class CapitalProjectAdmin(ImportExportModelAdmin):
    resource_classes = [ProjectResource]
    list_display = ["name_ar", "governorate", "year", "chapter", "amount", "status_ar"]
    list_filter = ["governorate", "year"]
    search_fields = ["name_ar", "name_en"]
