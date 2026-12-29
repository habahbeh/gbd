import bleach
from django import forms
from django.contrib import admin
from django.core.cache import cache
from django.utils.html import format_html
from django.utils.translation import gettext_lazy as _

from .models import (FAQ, ContactMessage, Document, DocumentCategory, MenuItem, NewsItem, Page, QuickLink,
                     SiteSettings, TimelineStep, Explainer)
from .widgets import RichTextWidget

ALLOWED_TAGS = list(bleach.sanitizer.ALLOWED_TAGS) + [
    "p", "br", "h2", "h3", "h4", "h5", "ul", "ol", "li", "table", "thead", "tbody", "tr", "td", "th",
    "img", "span", "div", "u", "s", "sub", "sup", "hr", "figure", "figcaption", "blockquote",
]
ALLOWED_ATTRS = {"a": ["href", "target", "rel", "title"], "img": ["src", "alt", "loading", "width", "height"],
                 "td": ["colspan", "rowspan"], "th": ["colspan", "rowspan"], "*": ["class"]}


def clean(html):
    return bleach.clean(html or "", tags=ALLOWED_TAGS, attributes=ALLOWED_ATTRS, strip=True)


def rich_form(model, fields):
    """ModelForm that edits ``fields`` with the rich-text editor and sanitises the HTML on save."""

    class F(forms.ModelForm):
        class Meta:
            exclude = []
            widgets = {f: RichTextWidget for f in fields}

        def clean(self):
            data = super().clean()
            for f in fields:
                if f in data:
                    data[f] = clean(data[f])
            return data

    F.Meta.model = model
    return F


class ClearCacheMixin:
    def save_model(self, request, obj, form, change):
        super().save_model(request, obj, form, change)
        cache.clear()

    def delete_model(self, request, obj):
        super().delete_model(request, obj)
        cache.clear()


@admin.register(SiteSettings)
class SiteSettingsAdmin(ClearCacheMixin, admin.ModelAdmin):
    fieldsets = [
        (_("الهوية"), {"fields": ["name_ar", "name_en", "tagline_ar", "tagline_en"]}),
        (_("شريط التنبيه في أعلى الموقع"), {"fields": ["announcement_ar", "announcement_en", "announcement_url"]}),
        (_("الموازنة في الصفحة الرئيسية"), {"fields": ["featured_year"]}),
        (_("المدير العام"), {"fields": ["dg_name_ar", "dg_name_en", "dg_photo", "dg_message_ar", "dg_message_en"]}),
        (_("معلومات الاتصال"), {"fields": ["address_ar", "address_en", "phone", "fax", "po_box_ar", "po_box_en",
                                           "email", "email2", "working_hours_ar", "working_hours_en", "map_embed"]}),
        (_("وسائل التواصل الاجتماعي"), {"fields": ["facebook", "x_twitter", "youtube", "linkedin"]}),
    ]

    def has_add_permission(self, request):
        return not SiteSettings.objects.exists()

    def has_delete_permission(self, request, obj=None):
        return False


class MenuChildInline(admin.TabularInline):
    model = MenuItem
    fk_name = "parent"
    extra = 1
    fields = ["order", "title_ar", "title_en", "url", "icon", "is_active", "new_tab"]


@admin.register(MenuItem)
class MenuItemAdmin(ClearCacheMixin, admin.ModelAdmin):
    list_display = ["title_ar", "title_en", "url", "order", "is_active", "children_count"]
    list_editable = ["order", "is_active"]
    list_filter = ["parent"]
    search_fields = ["title_ar", "title_en", "url"]
    inlines = [MenuChildInline]

    def get_queryset(self, request):
        return super().get_queryset(request).filter(parent=None)

    @admin.display(description=_("عدد العناصر الفرعية"))
    def children_count(self, obj):
        return obj.children.count()


@admin.register(Page)
class PageAdmin(ClearCacheMixin, admin.ModelAdmin):
    form = rich_form(Page, ["body_ar", "body_en"])
    list_display = ["title_ar", "title_en", "section", "slug", "is_published", "updated", "view_link"]
    list_filter = ["section", "is_published"]
    list_editable = ["is_published"]
    search_fields = ["title_ar", "title_en", "body_ar", "slug"]
    prepopulated_fields = {}
    fieldsets = [
        (None, {"fields": ["section", "slug", "icon", "order", "is_published", "cover"]}),
        (_("العربية"), {"fields": ["title_ar", "summary_ar", "body_ar"]}),
        (_("English"), {"fields": ["title_en", "summary_en", "body_en"], "classes": ["collapse"]}),
    ]

    @admin.display(description=_("عرض"))
    def view_link(self, obj):
        return format_html('<a href="/ar/{}" target="_blank">↗</a>', obj.slug)


@admin.register(NewsItem)
class NewsAdmin(ClearCacheMixin, admin.ModelAdmin):
    form = rich_form(NewsItem, ["body_ar", "body_en"])
    list_display = ["title_ar", "date", "is_published", "is_featured", "thumb"]
    list_filter = ["is_published", "is_featured", "date"]
    list_editable = ["is_published", "is_featured"]
    search_fields = ["title_ar", "title_en", "body_ar"]
    date_hierarchy = "date"
    fieldsets = [
        (None, {"fields": ["date", "is_published", "is_featured", "image", "image_url"]}),
        (_("العربية"), {"fields": ["title_ar", "summary_ar", "body_ar"]}),
        (_("English"), {"fields": ["title_en", "summary_en", "body_en"], "classes": ["collapse"]}),
    ]

    @admin.display(description=_("صورة"))
    def thumb(self, obj):
        u = obj.picture()
        return format_html('<img src="{}" style="height:36px;border-radius:6px">', u) if u else "—"


class DocumentInline(admin.TabularInline):
    model = Document
    extra = 1
    fields = ["order", "title_ar", "title_en", "year", "file", "external_url", "is_featured"]
    show_change_link = True


@admin.register(DocumentCategory)
class CategoryAdmin(ClearCacheMixin, admin.ModelAdmin):
    form = rich_form(DocumentCategory, ["intro_ar", "intro_en"])
    list_display = ["title_ar", "title_en", "group", "slug", "docs_count", "order"]
    list_filter = ["group"]
    list_editable = ["order"]
    search_fields = ["title_ar", "title_en", "slug"]
    inlines = [DocumentInline]

    @admin.display(description=_("عدد الملفات"))
    def docs_count(self, obj):
        return obj.documents.count()


@admin.register(Document)
class DocumentAdmin(ClearCacheMixin, admin.ModelAdmin):
    list_display = ["title_ar", "category", "year", "language", "is_featured", "downloads", "open_link"]
    list_filter = ["category__group", "category", "year", "is_featured", "language"]
    list_editable = ["is_featured"]
    search_fields = ["title_ar", "title_en", "external_url"]
    autocomplete_fields = ["category"]
    fieldsets = [
        (None, {"fields": ["category", "year", "date", "language", "is_featured", "order"]}),
        (_("العنوان والوصف"), {"fields": ["title_ar", "title_en", "description_ar", "description_en"]}),
        (_("الملف"), {"fields": ["file", "external_url", "url_en"],
                      "description": _("ارفع الملف مباشرة، أو ضع رابطه إن كان منشوراً في مكان آخر.")}),
        (_("الغلاف"), {"fields": ["cover", "cover_url"]}),
    ]

    @admin.display(description=_("فتح"))
    def open_link(self, obj):
        u = obj.url()
        return format_html('<a href="{}" target="_blank">↗</a>', u) if u else "—"


@admin.register(FAQ)
class FAQAdmin(ClearCacheMixin, admin.ModelAdmin):
    form = rich_form(FAQ, ["answer_ar", "answer_en"])
    list_display = ["question_ar", "order"]
    list_editable = ["order"]
    search_fields = ["question_ar", "question_en"]


@admin.register(QuickLink)
class QuickLinkAdmin(ClearCacheMixin, admin.ModelAdmin):
    list_display = ["title_ar", "url", "order", "is_active"]
    list_editable = ["order", "is_active"]


@admin.register(TimelineStep)
class TimelineAdmin(ClearCacheMixin, admin.ModelAdmin):
    list_display = ["title_ar", "period_ar", "order"]
    list_editable = ["order"]


@admin.register(Explainer)
class ExplainerAdmin(ClearCacheMixin, admin.ModelAdmin):
    list_display = ("title_ar", "kind", "func_code", "order", "is_active")
    list_filter = ("kind", "is_active")
    list_editable = ("order", "is_active")
    search_fields = ("title_ar", "title_en", "body_ar")
    fieldsets = (
        (None, {"fields": ("kind", "icon", "order", "is_active")}),
        ("العربية", {"fields": ("title_ar", "question_ar", "body_ar", "example_ar")}),
        ("English", {"fields": ("title_en", "question_en", "body_en", "example_en"), "classes": ("collapse",)}),
        ("الربط بالبيانات والمصدر", {"fields": ("func_code", "url")}),
    )


@admin.register(ContactMessage)
class ContactAdmin(admin.ModelAdmin):
    list_display = ["subject", "name", "email", "topic", "created", "is_handled"]
    list_filter = ["topic", "is_handled", "created"]
    list_editable = ["is_handled"]
    search_fields = ["name", "email", "subject", "message"]
    readonly_fields = ["name", "email", "phone", "topic", "subject", "message", "created"]

    def has_add_permission(self, request):
        return False
