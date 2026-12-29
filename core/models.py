"""
محتوى الموقع: الصفحات، القوائم، الأخبار، الوثائق والإصدارات، الأسئلة الشائعة...
Site content models. Every text field has an Arabic and an English version;
``tr()`` returns the one for the active language and falls back to Arabic.
"""
from django.db import models

from core.security import validate_document, validate_image
from django.urls import reverse
from django.utils import timezone
from django.utils.translation import get_language
from django.utils.translation import gettext_lazy as _


class Bilingual(models.Model):
    class Meta:
        abstract = True

    def tr(self, field):
        lang = (get_language() or "ar")[:2]
        primary = getattr(self, f"{field}_{lang}", "") or ""
        if primary:
            return primary
        return getattr(self, f"{field}_ar", "") or getattr(self, f"{field}_en", "") or ""

    @property
    def title(self):
        return self.tr("title")


class SiteSettings(Bilingual):
    """إعدادات عامة للموقع (سجل واحد فقط)."""

    name_ar = models.CharField(_("اسم الدائرة (عربي)"), max_length=200, default="دائرة الموازنة العامة")
    name_en = models.CharField(_("اسم الدائرة (إنجليزي)"), max_length=200, default="General Budget Department")
    tagline_ar = models.CharField(_("الشعار (عربي)"), max_length=300, blank=True,
                                  default="موازنة شفافة… لتنمية مستدامة")
    tagline_en = models.CharField(_("الشعار (إنجليزي)"), max_length=300, blank=True,
                                  default="A transparent budget for sustainable development")
    address_ar = models.CharField(_("العنوان (عربي)"), max_length=300, blank=True)
    address_en = models.CharField(_("العنوان (إنجليزي)"), max_length=300, blank=True)
    phone = models.CharField(_("الهاتف"), max_length=100, blank=True)
    fax = models.CharField(_("الفاكس"), max_length=100, blank=True)
    po_box_ar = models.CharField(_("صندوق البريد (عربي)"), max_length=200, blank=True)
    po_box_en = models.CharField(_("صندوق البريد (إنجليزي)"), max_length=200, blank=True)
    email = models.EmailField(_("البريد الإلكتروني"), blank=True)
    email2 = models.EmailField(_("بريد إلكتروني إضافي"), blank=True)
    facebook = models.URLField(blank=True)
    x_twitter = models.URLField(_("X / Twitter"), blank=True)
    youtube = models.URLField(blank=True)
    linkedin = models.URLField(blank=True)
    map_embed = models.URLField(_("رابط الخريطة"), blank=True)
    working_hours_ar = models.CharField(_("ساعات الدوام (عربي)"), max_length=200, blank=True)
    working_hours_en = models.CharField(_("ساعات الدوام (إنجليزي)"), max_length=200, blank=True)
    dg_name_ar = models.CharField(_("اسم المدير العام (عربي)"), max_length=200, blank=True)
    dg_name_en = models.CharField(_("اسم المدير العام (إنجليزي)"), max_length=200, blank=True)
    dg_photo = models.ImageField(_("صورة المدير العام"), upload_to="site/", blank=True, validators=[validate_image])
    dg_message_ar = models.TextField(_("مقتطف كلمة المدير العام (عربي)"), blank=True)
    dg_message_en = models.TextField(_("مقتطف كلمة المدير العام (إنجليزي)"), blank=True)
    featured_year = models.PositiveIntegerField(
        _("سنة الموازنة المعروضة في الرئيسية"), null=True, blank=True,
        help_text=_("اتركه فارغاً لعرض أحدث سنة متاحة تلقائياً"),
    )
    announcement_ar = models.CharField(_("شريط تنبيه (عربي)"), max_length=300, blank=True)
    announcement_en = models.CharField(_("شريط تنبيه (إنجليزي)"), max_length=300, blank=True)
    announcement_url = models.CharField(_("رابط شريط التنبيه"), max_length=300, blank=True)

    class Meta:
        verbose_name = _("إعدادات الموقع")
        verbose_name_plural = _("إعدادات الموقع")

    def __str__(self):
        return self.name_ar

    @classmethod
    def load(cls):
        obj = cls.objects.first()
        return obj or cls.objects.create()


class MenuItem(Bilingual):
    """عناصر القائمة الرئيسية (مستويان)."""

    parent = models.ForeignKey("self", null=True, blank=True, related_name="children",
                               on_delete=models.CASCADE, verbose_name=_("القائمة الأم"))
    title_ar = models.CharField(_("العنوان (عربي)"), max_length=150)
    title_en = models.CharField(_("العنوان (إنجليزي)"), max_length=150, blank=True)
    description_ar = models.CharField(_("وصف قصير (عربي)"), max_length=250, blank=True)
    description_en = models.CharField(_("وصف قصير (إنجليزي)"), max_length=250, blank=True)
    url = models.CharField(_("الرابط"), max_length=400, blank=True,
                           help_text=_("رابط داخلي مثل /vision-mission أو رابط خارجي كامل"))
    icon = models.CharField(_("أيقونة"), max_length=60, blank=True, help_text="Bootstrap Icons, e.g. bi-bank")
    order = models.PositiveIntegerField(_("الترتيب"), default=0)
    is_active = models.BooleanField(_("فعّال"), default=True)
    new_tab = models.BooleanField(_("فتح في نافذة جديدة"), default=False)

    class Meta:
        ordering = ["order", "id"]
        verbose_name = _("عنصر قائمة")
        verbose_name_plural = _("القائمة الرئيسية")

    def __str__(self):
        return f"{self.parent.title_ar} › {self.title_ar}" if self.parent_id else self.title_ar

    def href(self):
        u = self.url or "#"
        if u.startswith(("http://", "https://", "mailto:", "#")):
            return u
        lang = (get_language() or "ar")[:2]
        return f"/{lang}{u if u.startswith('/') else '/' + u}"

    def is_external(self):
        return (self.url or "").startswith(("http://", "https://"))


class Page(Bilingual):
    """صفحة محتوى ثابتة (عن الدائرة، الرؤية، المهام...)."""

    SECTIONS = [
        ("about", _("عن الدائرة")),
        ("dg", _("المدير العام")),
        ("strategy", _("الإستراتيجية")),
        ("activities", _("الأنشطة")),
        ("services", _("الخدمات")),
        ("general", _("عام")),
        ("legal", _("الاستخدام والخصوصية")),
    ]
    slug = models.SlugField(_("المعرّف في الرابط"), max_length=120, unique=True, allow_unicode=True)
    section = models.CharField(_("القسم"), max_length=30, choices=SECTIONS, default="about")
    title_ar = models.CharField(_("العنوان (عربي)"), max_length=250)
    title_en = models.CharField(_("العنوان (إنجليزي)"), max_length=250, blank=True)
    summary_ar = models.TextField(_("ملخص (عربي)"), blank=True)
    summary_en = models.TextField(_("ملخص (إنجليزي)"), blank=True)
    body_ar = models.TextField(_("المحتوى (عربي)"), blank=True)
    body_en = models.TextField(_("المحتوى (إنجليزي)"), blank=True)
    icon = models.CharField(_("أيقونة"), max_length=60, blank=True, default="bi-file-text")
    cover = models.ImageField(_("صورة الغلاف"), upload_to="pages/", blank=True, validators=[validate_image])
    order = models.PositiveIntegerField(_("الترتيب"), default=0)
    is_published = models.BooleanField(_("منشور"), default=True)
    legacy_url = models.CharField(_("الرابط في الموقع القديم"), max_length=300, blank=True)
    updated = models.DateTimeField(_("آخر تحديث"), auto_now=True)

    class Meta:
        ordering = ["section", "order", "id"]
        verbose_name = _("صفحة")
        verbose_name_plural = _("الصفحات")

    def __str__(self):
        return self.title_ar

    def get_absolute_url(self):
        return reverse("core:page", args=[self.slug])


class NewsItem(Bilingual):
    title_ar = models.CharField(_("العنوان (عربي)"), max_length=300)
    title_en = models.CharField(_("العنوان (إنجليزي)"), max_length=300, blank=True)
    summary_ar = models.TextField(_("ملخص (عربي)"), blank=True)
    summary_en = models.TextField(_("ملخص (إنجليزي)"), blank=True)
    body_ar = models.TextField(_("الخبر (عربي)"), blank=True)
    body_en = models.TextField(_("الخبر (إنجليزي)"), blank=True)
    image = models.ImageField(_("الصورة"), upload_to="news/", blank=True, validators=[validate_image])
    image_url = models.CharField(_("رابط صورة خارجي"), max_length=400, blank=True)
    date = models.DateField(_("التاريخ"), default=timezone.now)
    is_published = models.BooleanField(_("منشور"), default=True)
    is_featured = models.BooleanField(_("مميز"), default=False)
    legacy_url = models.CharField(_("الرابط في الموقع القديم"), max_length=300, blank=True)

    class Meta:
        ordering = ["-date", "-id"]
        verbose_name = _("خبر")
        verbose_name_plural = _("الأخبار")

    def __str__(self):
        return self.title_ar

    def get_absolute_url(self):
        return reverse("core:news_detail", args=[self.pk])

    def picture(self):
        if self.image:
            return self.image.url
        return self.image_url


class DocumentCategory(Bilingual):
    """تصنيفات المكتبة: تشريعات، نماذج، إصدارات، تعاميم، مشتريات..."""

    GROUPS = [
        ("publications", _("إصدارات وأدلة")),
        ("documents", _("وثائق الموازنة")),
        ("legislation", _("التشريعات")),
        ("forms", _("النماذج")),
        ("procurement", _("المشتريات والإعلانات")),
        ("general", _("عام")),
    ]
    slug = models.SlugField(_("المعرّف"), max_length=120, unique=True, allow_unicode=True)
    group = models.CharField(_("المجموعة"), max_length=30, choices=GROUPS, default="publications")
    title_ar = models.CharField(_("العنوان (عربي)"), max_length=200)
    title_en = models.CharField(_("العنوان (إنجليزي)"), max_length=200, blank=True)
    description_ar = models.TextField(_("وصف (عربي)"), blank=True)
    description_en = models.TextField(_("وصف (إنجليزي)"), blank=True)
    intro_ar = models.TextField(_("نص تمهيدي (عربي)"), blank=True)
    intro_en = models.TextField(_("نص تمهيدي (إنجليزي)"), blank=True)
    icon = models.CharField(_("أيقونة"), max_length=60, blank=True, default="bi-folder2-open")
    order = models.PositiveIntegerField(_("الترتيب"), default=0)
    legacy_url = models.CharField(_("الرابط في الموقع القديم"), max_length=300, blank=True)

    class Meta:
        ordering = ["group", "order", "id"]
        verbose_name = _("تصنيف وثائق")
        verbose_name_plural = _("تصنيفات الوثائق")

    def __str__(self):
        return self.title_ar

    def get_absolute_url(self):
        return reverse("core:library_category", args=[self.slug])


class Document(Bilingual):
    """وثيقة/ملف قابل للتحميل."""

    LANGS = [("ar", "العربية"), ("en", "English"), ("both", _("العربية والإنجليزية"))]
    category = models.ForeignKey(DocumentCategory, on_delete=models.CASCADE, related_name="documents",
                                 verbose_name=_("التصنيف"))
    title_ar = models.CharField(_("العنوان (عربي)"), max_length=400)
    title_en = models.CharField(_("العنوان (إنجليزي)"), max_length=400, blank=True)
    description_ar = models.TextField(_("وصف (عربي)"), blank=True)
    description_en = models.TextField(_("وصف (إنجليزي)"), blank=True)
    year = models.PositiveIntegerField(_("السنة"), null=True, blank=True)
    file = models.FileField(_("الملف"), upload_to="documents/%Y/", blank=True, validators=[validate_document])
    external_url = models.CharField(_("رابط الملف"), max_length=500, blank=True,
                                    help_text=_("يُستخدم عند عدم رفع ملف"))
    url_en = models.CharField(_("رابط النسخة الإنجليزية"), max_length=500, blank=True)
    cover = models.ImageField(_("صورة الغلاف"), upload_to="covers/", blank=True, validators=[validate_image])
    cover_url = models.CharField(_("رابط صورة الغلاف"), max_length=500, blank=True)
    language = models.CharField(_("اللغة"), max_length=5, choices=LANGS, default="ar")
    date = models.DateField(_("تاريخ النشر"), null=True, blank=True)
    is_featured = models.BooleanField(_("يظهر في الرئيسية"), default=False)
    order = models.PositiveIntegerField(_("الترتيب"), default=0)
    downloads = models.PositiveIntegerField(_("مرات التحميل"), default=0, editable=False)

    class Meta:
        ordering = ["category", "order", "-year", "id"]
        verbose_name = _("وثيقة")
        verbose_name_plural = _("الوثائق والملفات")

    def __str__(self):
        return self.title_ar

    def url(self):
        lang = (get_language() or "ar")[:2]
        if lang == "en" and self.url_en:
            return self.url_en
        if self.file:
            return self.file.url
        return self.external_url

    def cover_src(self):
        if self.cover:
            return self.cover.url
        return self.cover_url

    def ext(self):
        u = (self.url() or "").split("?")[0].lower()
        for e in ("pdf", "xlsx", "xls", "docx", "doc", "zip", "pptx"):
            if u.endswith("." + e):
                return e
        return "link"


class FAQ(Bilingual):
    question_ar = models.CharField(_("السؤال (عربي)"), max_length=400)
    question_en = models.CharField(_("السؤال (إنجليزي)"), max_length=400, blank=True)
    answer_ar = models.TextField(_("الإجابة (عربي)"))
    answer_en = models.TextField(_("الإجابة (إنجليزي)"), blank=True)
    order = models.PositiveIntegerField(_("الترتيب"), default=0)

    class Meta:
        ordering = ["order", "id"]
        verbose_name = _("سؤال شائع")
        verbose_name_plural = _("الأسئلة الشائعة")

    def __str__(self):
        return self.question_ar


class QuickLink(Bilingual):
    """روابط الجهات الشريكة والمبادرات الوطنية."""

    title_ar = models.CharField(_("العنوان (عربي)"), max_length=200)
    title_en = models.CharField(_("العنوان (إنجليزي)"), max_length=200, blank=True)
    url = models.URLField(_("الرابط"))
    image = models.ImageField(_("الشعار"), upload_to="links/", blank=True, validators=[validate_image])
    image_url = models.CharField(_("رابط الشعار"), max_length=400, blank=True)
    icon = models.CharField(_("أيقونة"), max_length=60, blank=True, default="bi-link-45deg")
    order = models.PositiveIntegerField(_("الترتيب"), default=0)
    is_active = models.BooleanField(_("فعّال"), default=True)

    class Meta:
        ordering = ["order", "id"]
        verbose_name = _("رابط سريع")
        verbose_name_plural = _("روابط الجهات الشريكة")

    def __str__(self):
        return self.title_ar

    def logo(self):
        return self.image.url if self.image else self.image_url


class TimelineStep(Bilingual):
    """مراحل إعداد الموازنة (تظهر كخط زمني تفاعلي)."""

    title_ar = models.CharField(_("المرحلة (عربي)"), max_length=200)
    title_en = models.CharField(_("المرحلة (إنجليزي)"), max_length=200, blank=True)
    period_ar = models.CharField(_("الفترة (عربي)"), max_length=100, blank=True)
    period_en = models.CharField(_("الفترة (إنجليزي)"), max_length=100, blank=True)
    description_ar = models.TextField(_("الوصف (عربي)"), blank=True)
    description_en = models.TextField(_("الوصف (إنجليزي)"), blank=True)
    icon = models.CharField(_("أيقونة"), max_length=60, default="bi-circle")
    order = models.PositiveIntegerField(_("الترتيب"), default=0)

    class Meta:
        ordering = ["order"]
        verbose_name = _("مرحلة إعداد الموازنة")
        verbose_name_plural = _("مراحل إعداد الموازنة")

    def __str__(self):
        return self.title_ar


class Explainer(Bilingual):
    """محتوى تثقيفي مبسّط (موازنة المواطن): الموازنة في الحياة اليومية، رحلة إقرار الموازنة،
    المصطلحات، وملاحظات المنهجية والمراجع. الأرقام لا تُكتب هنا بل تُسحب من قاعدة البيانات."""

    KINDS = [
        ("daily", _("الموازنة في الحياة اليومية")),
        ("stage", _("مراحل رحلة الموازنة")),
        ("glossary", _("مصطلح")),
        ("method", _("ملاحظة منهجية")),
        ("reference", _("مرجع رسمي")),
    ]
    kind = models.CharField(_("النوع"), max_length=20, choices=KINDS, db_index=True)
    title_ar = models.CharField(_("العنوان (عربي)"), max_length=250)
    title_en = models.CharField(_("العنوان (إنجليزي)"), max_length=250, blank=True)
    question_ar = models.CharField(_("سؤال/عنوان فرعي (عربي)"), max_length=250, blank=True)
    question_en = models.CharField(_("سؤال/عنوان فرعي (إنجليزي)"), max_length=250, blank=True)
    body_ar = models.TextField(_("النص (عربي)"), blank=True)
    body_en = models.TextField(_("النص (إنجليزي)"), blank=True)
    example_ar = models.TextField(_("مثال توضيحي (عربي)"), blank=True)
    example_en = models.TextField(_("مثال توضيحي (إنجليزي)"), blank=True)
    icon = models.CharField(_("أيقونة"), max_length=60, default="bi-lightbulb")
    TOPICS = [
        ("basics", _("مفاهيم أساسية")),
        ("revenue", _("الإيرادات")),
        ("expenditure", _("النفقات")),
        ("deficit", _("العجز والدين والتمويل")),
        ("process", _("الإعداد والتصنيف والأداء")),
    ]
    topic = models.CharField(_("محور المصطلح"), max_length=20, choices=TOPICS, blank=True,
                             help_text=_("للمصطلحات فقط: يحدد مجموعة المصطلح في صفحة قاموس الموازنة"))
    func_code = models.CharField(_("رمز التصنيف الوظيفي"), max_length=6, blank=True,
                                 help_text=_("مثال: 709 للتعليم أو 7045 للنقل — يُعرض مبلغه تلقائياً من بيانات الموازنة"))
    url = models.URLField(_("رابط المصدر"), blank=True, max_length=500)
    order = models.PositiveIntegerField(_("الترتيب"), default=0)
    is_active = models.BooleanField(_("ظاهر"), default=True)

    class Meta:
        ordering = ["kind", "order", "id"]
        verbose_name = _("محتوى تثقيفي")
        verbose_name_plural = _("محتوى موازنة المواطن التثقيفي")

    def __str__(self):
        return f"{self.get_kind_display()} · {self.title_ar}"


class ContactMessage(models.Model):
    TOPICS = [
        ("inquiry", _("استفسار")),
        ("suggestion", _("اقتراح")),
        ("complaint", _("شكوى")),
        ("data", _("طلب بيانات")),
    ]
    name = models.CharField(_("الاسم"), max_length=150)
    email = models.EmailField(_("البريد الإلكتروني"))
    phone = models.CharField(_("الهاتف"), max_length=40, blank=True)
    topic = models.CharField(_("نوع الرسالة"), max_length=20, choices=TOPICS, default="inquiry")
    subject = models.CharField(_("الموضوع"), max_length=250)
    message = models.TextField(_("الرسالة"))
    created = models.DateTimeField(_("تاريخ الإرسال"), auto_now_add=True)
    is_handled = models.BooleanField(_("تمت المعالجة"), default=False)
    notes = models.TextField(_("ملاحظات داخلية"), blank=True)

    class Meta:
        ordering = ["-created"]
        verbose_name = _("رسالة تواصل")
        verbose_name_plural = _("رسائل التواصل")

    def __str__(self):
        return f"{self.name} — {self.subject}"
