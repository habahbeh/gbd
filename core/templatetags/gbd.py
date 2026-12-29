import json

from django import template
from django.utils.safestring import mark_safe
from django.utils.translation import get_language

register = template.Library()


def _en():
    return (get_language() or "ar")[:2] == "en"


@register.filter
def tr(obj, field):
    """{{ obj|tr:"title" }} → title_en / title_ar depending on the language."""
    if obj is None:
        return ""
    if hasattr(obj, "tr"):
        return obj.tr(field)
    return getattr(obj, f"{field}_{'en' if _en() else 'ar'}", "") or getattr(obj, f"{field}_ar", "")


@register.filter
def money(v, digits=None):
    """1.23 مليار / 456.7 مليون."""
    if v is None or v == "":
        return "—"
    v = float(v)
    a = abs(v)
    if a >= 1e9:
        d = 2 if digits in (None, "") else int(digits)
        return f"{v / 1e9:,.{d}f}"
    if a >= 1e6:
        d = 1 if digits in (None, "") else int(digits)
        return f"{v / 1e6:,.{d}f}"
    return f"{v:,.0f}"


@register.filter
def unit(v):
    if v is None or v == "":
        return ""
    a = abs(float(v))
    if a >= 1e9:
        return "billion JOD" if _en() else "مليار دينار"
    if a >= 1e6:
        return "million JOD" if _en() else "مليون دينار"
    return "JOD" if _en() else "دينار"


@register.filter
def money_full(v):
    if v is None or v == "":
        return "—"
    return f"{float(v):,.0f}"


@register.filter
def absval(v):
    try:
        return abs(float(v))
    except (TypeError, ValueError):
        return v


@register.filter
def pct(v, d=1):
    if v is None or v == "":
        return "—"
    return f"{float(v):.{int(d)}f}%"


@register.filter
def chg_class(v):
    if v is None:
        return "neutral"
    return "up" if v >= 0 else "down"


@register.filter
def vtype(t):
    from budget.services import value_types

    return value_types().get(t, t or "")


@register.filter
def to_json(v):
    s = json.dumps(v, ensure_ascii=False, default=str)
    return mark_safe(s.replace("<", "\\u003c").replace(">", "\\u003e").replace("&", "\\u0026").replace("\u2028", "\\u2028").replace("\u2029", "\\u2029"))


@register.filter
def fileicon(ext):
    return {"pdf": "bi-file-earmark-pdf", "xlsx": "bi-file-earmark-excel", "xls": "bi-file-earmark-excel",
            "docx": "bi-file-earmark-word", "doc": "bi-file-earmark-word", "zip": "bi-file-earmark-zip",
            "pptx": "bi-file-earmark-ppt"}.get(ext, "bi-link-45deg")


@register.filter
def fileext(url):
    u = (url or "").split("?")[0].lower()
    for e in ("pdf", "xlsx", "xls", "docx", "doc", "zip", "pptx"):
        if u.endswith("." + e):
            return e
    return "link"


@register.filter
def get(d, k):
    try:
        return d.get(k)
    except AttributeError:
        return None


@register.filter
def lpath(url):
    """Prefix an internal path with the active language: '/budget/' → '/ar/budget/'."""
    if not url or url.startswith(("http", "mailto:", "#", "/ar/", "/en/")):
        return url
    return f"/{'en' if _en() else 'ar'}{url if url.startswith('/') else '/' + url}"


@register.simple_tag
def t(ar, en):
    """Inline bilingual text: {% t "نص" "text" %}."""
    return en if _en() else ar


@register.filter
def topic_icon(text):
    """Bootstrap icon that matches the subject of a title (news cards, placeholders)."""
    from core.prose import icon_for
    t = str(text or "")
    extra = [(r"إرادة ملكية|الملكية السامية|royal", "bi-award"), (r"تعميم|circular", "bi-megaphone"),
             (r"بلاغ|أمر مالي|order", "bi-file-earmark-ruled"), (r"دليل المواطن|citizen", "bi-people"),
             (r"مسح|OBS|شفافية|survey", "bi-search-heart"), (r"ورشة|workshop|تدريب", "bi-easel")]
    import re
    for pat, ic in extra:
        if re.search(pat, t, re.I):
            return ic
    return icon_for(t)


@register.simple_tag
def vstatic(path):
    """Static URL with a version stamp (file modification time) so browsers fetch the new
    CSS/JS right after an update instead of showing a cached copy."""
    import os
    from django.contrib.staticfiles import finders
    from django.templatetags.static import static as _static
    url = _static(path)
    try:
        found = finders.find(path)
        if found:
            return f"{url}?v={int(os.path.getmtime(found))}"
    except Exception:
        pass
    return url
