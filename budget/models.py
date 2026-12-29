"""
بيانات الموازنة: القطاعات، الفصول (الوزارات والدوائر)، مصادر البيانات، والقيم.
Budget data. Every number is a ``BudgetFact`` that remembers which published
document it came from, so each figure on the site can be traced to its source.
"""
from django.db import models

from core.security import validate_document, validate_image
from django.urls import reverse
from django.utils.translation import gettext_lazy as _

from core.models import Bilingual


class Sector(Bilingual):
    code = models.CharField(_("الرمز"), max_length=10, unique=True)
    name_ar = models.CharField(_("القطاع (عربي)"), max_length=200)
    name_en = models.CharField(_("القطاع (إنجليزي)"), max_length=200, blank=True)
    icon = models.CharField(_("أيقونة"), max_length=60, default="bi-diagram-3")
    color = models.CharField(_("اللون"), max_length=9, default="#0f7c7a")
    order = models.PositiveIntegerField(_("الترتيب"), default=0)

    class Meta:
        ordering = ["order", "code"]
        verbose_name = _("قطاع")
        verbose_name_plural = _("القطاعات")

    def __str__(self):
        return self.name_ar

    @property
    def name(self):
        return self.tr("name")


class Chapter(Bilingual):
    """فصل في الموازنة: وزارة أو دائرة أو وحدة حكومية."""

    KINDS = [("ministry", _("وزارة/دائرة")), ("unit", _("وحدة حكومية"))]
    code = models.CharField(_("رقم الفصل"), max_length=10, unique=True)
    name_ar = models.CharField(_("الاسم (عربي)"), max_length=300)
    name_en = models.CharField(_("الاسم (إنجليزي)"), max_length=300, blank=True)
    sector = models.ForeignKey(Sector, null=True, blank=True, on_delete=models.SET_NULL,
                               related_name="chapters", verbose_name=_("القطاع"))
    kind = models.CharField(_("النوع"), max_length=10, choices=KINDS, default="ministry")
    is_active = models.BooleanField(_("قائم حالياً"), default=True)

    class Meta:
        ordering = ["code"]
        verbose_name = _("فصل (وزارة/دائرة)")
        verbose_name_plural = _("الفصول (الوزارات والدوائر)")

    def __str__(self):
        return f"{self.code} — {self.name_ar}"

    @property
    def name(self):
        return self.tr("name")

    def get_absolute_url(self):
        return reverse("budget:chapter", args=[self.code])


class BudgetSource(models.Model):
    """وثيقة رسمية تُستخرج منها الأرقام (مثل: الجداول الرئيسية لقانون الموازنة 2026)."""

    KINDS = [("law", _("قانون الموازنة")), ("draft", _("مشروع قانون الموازنة")), ("manual", _("إدخال يدوي/Excel"))]
    title = models.CharField(_("العنوان"), max_length=300)
    budget_year = models.PositiveIntegerField(_("السنة المالية"))
    kind = models.CharField(_("النوع"), max_length=10, choices=KINDS, default="law")
    pdf = models.FileField(_("ملف PDF للجداول الرئيسية"), upload_to="budget_sources/", blank=True, validators=[validate_document],
                           help_text=_("ارفع ملف «الجداول الرئيسية» ثم اختر الإجراء «استيراد البيانات من الملف»"))
    source_url = models.CharField(_("رابط المصدر"), max_length=500, blank=True)
    imported_at = models.DateTimeField(_("تاريخ الاستيراد"), null=True, blank=True)
    import_log = models.TextField(_("سجل الاستيراد"), blank=True)
    is_active = models.BooleanField(_("معتمد للعرض"), default=True)

    class Meta:
        ordering = ["-budget_year", "kind"]
        unique_together = [("budget_year", "kind")]
        verbose_name = _("مصدر بيانات")
        verbose_name_plural = _("مصادر بيانات الموازنة")

    def __str__(self):
        return self.title

    @property
    def rank(self):
        """Higher = newer information. A draft for Y+1 is newer than the law for Y."""
        return self.budget_year * 10 + (5 if self.kind == "draft" else 3 if self.kind == "law" else 1)


class BudgetFact(models.Model):
    TABLES = [
        ("summary", _("خلاصة الموازنة")),
        ("revenue", _("الإيرادات")),
        ("exp_total", _("النفقات حسب الفصل")),
        ("exp_current", _("النفقات الجارية حسب الفصل")),
        ("exp_capital", _("النفقات الرأسمالية حسب الفصل")),
        ("econ_current", _("التصنيف الاقتصادي - جارية")),
        ("econ_capital", _("التصنيف الاقتصادي - رأسمالية")),
        ("functional", _("التصنيف الوظيفي")),
        ("governorate", _("النفقات الرأسمالية للمحافظات")),
        ("gu_revenue", _("إيرادات الوحدات الحكومية")),
        ("gu_exp_total", _("نفقات الوحدات الحكومية")),
    ]
    VALUE_TYPES = [
        ("actual", _("فعلي")),
        ("estimate", _("مقدر")),
        ("reestimate", _("إعادة تقدير")),
        ("indicative", _("تأشيري")),
    ]
    source = models.ForeignKey(BudgetSource, on_delete=models.CASCADE, related_name="facts",
                               verbose_name=_("المصدر"))
    table = models.CharField(_("الجدول"), max_length=20, choices=TABLES, db_index=True)
    item_key = models.CharField(_("رمز البند"), max_length=40, db_index=True)
    item_name_ar = models.CharField(_("البند (عربي)"), max_length=300)
    item_name_en = models.CharField(_("البند (إنجليزي)"), max_length=300, blank=True)
    parent_key = models.CharField(_("رمز البند الأعلى"), max_length=40, blank=True)
    parent_name_ar = models.CharField(_("البند الأعلى"), max_length=300, blank=True)
    chapter = models.ForeignKey(Chapter, null=True, blank=True, on_delete=models.SET_NULL,
                                related_name="facts", verbose_name=_("الفصل"))
    fiscal_year = models.PositiveIntegerField(_("السنة"), db_index=True)
    value_type = models.CharField(_("نوع القيمة"), max_length=12, choices=VALUE_TYPES)
    measure = models.CharField(_("المقياس"), max_length=12, default="amount",
                               help_text="amount | ratio | current | capital | total")
    amount = models.DecimalField(_("القيمة"), max_digits=20, decimal_places=3)
    order = models.PositiveIntegerField(default=0)

    class Meta:
        ordering = ["table", "order"]
        indexes = [models.Index(fields=["table", "item_key", "fiscal_year"])]
        verbose_name = _("قيمة")
        verbose_name_plural = _("قيم الموازنة")

    def __str__(self):
        return f"{self.item_name_ar} {self.fiscal_year} {self.get_value_type_display()}"


class ReleaseDocument(models.Model):
    """ملفات قانون/مشروع قانون الموازنة لكل سنة (الجداول، المواد، ملفات الفصول)."""

    KINDS = [
        ("law-min", _("قانون الموازنة العامة")),
        ("draft-min", _("مشروع قانون الموازنة العامة")),
        ("law-gu", _("قانون موازنات الوحدات الحكومية")),
        ("draft-gu", _("مشروع قانون موازنات الوحدات الحكومية")),
        ("manpower-min", _("نظام التشكيلات - وزارات ودوائر")),
        ("manpower-gu", _("نظام التشكيلات - وحدات حكومية")),
    ]
    kind = models.CharField(_("النوع"), max_length=20, choices=KINDS, db_index=True)
    year = models.PositiveIntegerField(_("السنة المالية"), db_index=True)
    title_ar = models.CharField(_("العنوان"), max_length=400)
    title_en = models.CharField(_("العنوان (إنجليزي)"), max_length=400, blank=True)
    url = models.CharField(_("الرابط"), max_length=500)
    url_en = models.CharField(_("رابط النسخة الإنجليزية"), max_length=500, blank=True)
    chapter = models.ForeignKey(Chapter, null=True, blank=True, on_delete=models.SET_NULL,
                                related_name="release_docs", verbose_name=_("الفصل"))
    sector_name = models.CharField(_("القطاع"), max_length=200, blank=True)
    is_main = models.BooleanField(_("وثيقة رئيسية"), default=False)
    order = models.PositiveIntegerField(default=0)

    class Meta:
        ordering = ["kind", "-year", "-is_main", "order"]
        verbose_name = _("ملف قانون موازنة")
        verbose_name_plural = _("ملفات قوانين الموازنة")

    def __str__(self):
        return f"{self.year} {self.title_ar}"


class ReferenceValue(models.Model):
    """مؤشرات مرجعية من جهات رسمية أخرى تُستخدم لتحويل الأرقام: السكان، مؤشر الأسعار، سكان المحافظات."""

    SERIES = [
        ("population", _("عدد السكان (المملكة)")),
        ("cpi", _("مؤشر أسعار المستهلك")),
        ("gov_population", _("عدد سكان المحافظة")),
    ]
    series = models.CharField(_("السلسلة"), max_length=20, choices=SERIES, db_index=True)
    key = models.CharField(_("الرمز"), max_length=40, blank=True, help_text=_("رمز المحافظة لسلسلة سكان المحافظات"))
    year = models.PositiveIntegerField(_("السنة"))
    value = models.DecimalField(_("القيمة"), max_digits=18, decimal_places=4)
    source_ar = models.CharField(_("المصدر"), max_length=300)
    source_en = models.CharField(_("المصدر (إنجليزي)"), max_length=300, blank=True)
    source_url = models.URLField(_("رابط المصدر"), max_length=500, blank=True)
    note = models.CharField(_("ملاحظة"), max_length=300, blank=True)

    class Meta:
        ordering = ["series", "key", "year"]
        unique_together = [("series", "key", "year")]
        verbose_name = _("مؤشر مرجعي")
        verbose_name_plural = _("المؤشرات المرجعية (السكان والأسعار)")

    def __str__(self):
        return f"{self.get_series_display()} {self.key} {self.year}"


class TaxSetting(models.Model):
    """إعدادات حاسبة «أين تذهب ضرائبي» — تُعتمد من الدائرة قبل النشر."""

    title_ar = models.CharField(_("العنوان"), max_length=200, default="قواعد ضريبة الدخل على الأفراد")
    law_ref_ar = models.CharField(_("المرجع القانوني"), max_length=300, blank=True)
    law_ref_en = models.CharField(_("المرجع القانوني (إنجليزي)"), max_length=300, blank=True)
    personal_exemption = models.DecimalField(_("إعفاء المكلف"), max_digits=12, decimal_places=2)
    dependants_exemption = models.DecimalField(_("إعفاء المعالين (مبلغ واحد للأسرة)"), max_digits=12, decimal_places=2)
    extra_exemption_per_person = models.DecimalField(_("إعفاء فواتير العلاج والتعليم والسكن لكل فرد"), max_digits=12, decimal_places=2, default=0)
    extra_exemption_children_cap = models.DecimalField(_("سقف إعفاء فواتير الأبناء"), max_digits=12, decimal_places=2, default=0)
    family_exemption_cap = models.DecimalField(_("سقف مجموع إعفاءات الأسرة"), max_digits=12, decimal_places=2, default=0)
    national_contribution_threshold = models.DecimalField(_("حد المساهمة الوطنية"), max_digits=14, decimal_places=2, default=0)
    national_contribution_rate = models.DecimalField(_("نسبة المساهمة الوطنية %"), max_digits=5, decimal_places=2, default=0)
    sales_tax_rate = models.DecimalField(_("نسبة الضريبة العامة على المبيعات %"), max_digits=5, decimal_places=2)
    source_url = models.URLField(_("رابط المصدر"), max_length=500, blank=True)
    verified = models.BooleanField(_("معتمدة من الدائرة"), default=False,
                                   help_text=_("تظهر الحاسبة ملاحظة «بانتظار الاعتماد» حتى يتم تفعيل هذا الخيار بعد المراجعة"))
    updated = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name = _("إعدادات حاسبة الضريبة")
        verbose_name_plural = _("إعدادات حاسبة الضريبة")

    def __str__(self):
        return self.title_ar


class TaxBracket(models.Model):
    setting = models.ForeignKey(TaxSetting, on_delete=models.CASCADE, related_name="brackets")
    upper = models.DecimalField(_("الحد الأعلى للشريحة (فارغ = ما يزيد)"), max_digits=14, decimal_places=2, null=True, blank=True)
    rate = models.DecimalField(_("النسبة %"), max_digits=5, decimal_places=2)
    order = models.PositiveIntegerField(default=0)

    class Meta:
        ordering = ["order"]
        verbose_name = _("شريحة ضريبية")
        verbose_name_plural = _("الشرائح الضريبية")


class CapitalProject(models.Model):
    """المشاريع الرأسمالية حسب المحافظة (من ملحق المشاريع في قانون الموازنة) — تظهر على خريطة الإنفاق الرأسمالي."""

    GOVS = [("amman", "العاصمة"), ("balqa", "البلقاء"), ("zarqa", "الزرقاء"), ("madaba", "مادبا"), ("irbid", "إربد"), ("mafraq", "المفرق"),
            ("jerash", "جرش"), ("ajloun", "عجلون"), ("karak", "الكرك"), ("tafilah", "الطفيلة"), ("maan", "معان"), ("aqaba", "العقبة")]
    governorate = models.CharField(_("المحافظة"), max_length=20, choices=GOVS, db_index=True)
    year = models.PositiveIntegerField(_("السنة المالية"), db_index=True)
    name_ar = models.CharField(_("اسم المشروع"), max_length=300)
    name_en = models.CharField(_("اسم المشروع (إنجليزي)"), max_length=300, blank=True)
    chapter = models.ForeignKey(Chapter, null=True, blank=True, on_delete=models.SET_NULL, verbose_name=_("الجهة"))
    amount = models.DecimalField(_("المخصص (دينار)"), max_digits=16, decimal_places=2)
    status_ar = models.CharField(_("الحالة"), max_length=60, blank=True, help_text=_("مثل: جديد، مستمر، قيد التنفيذ"))
    order = models.PositiveIntegerField(default=0)

    class Meta:
        ordering = ["governorate", "-year", "-amount"]
        verbose_name = _("مشروع رأسمالي")
        verbose_name_plural = _("المشاريع الرأسمالية حسب المحافظة")

    def __str__(self):
        return f"{self.name_ar} ({self.get_governorate_display()} {self.year})"
