from . import prose
from django.contrib import messages
from django.core.paginator import Paginator
from django.db.models import F, Q
from django.http import Http404, HttpResponseRedirect
from django.utils.http import url_has_allowed_host_and_scheme

from .security import rate_limited
from django.shortcuts import get_object_or_404, redirect, render
from django.urls import translate_url
from django.utils.translation import check_for_language, get_language
from django.utils.translation import gettext as _
from django.views.decorators.http import require_POST

from budget import services
from budget.models import Chapter

from .forms import ContactForm
from .models import FAQ, Document, DocumentCategory, NewsItem, Page, TimelineStep

SECTION_TITLES = {
    "about": ("عن الدائرة", "About the Department"),
    "dg": ("المدير العام", "Director General"),
    "strategy": ("إستراتيجية الدائرة", "Strategy"),
    "general": ("عام", "General"),
    "services": ("الخدمات", "Services"),
    "legal": ("استخدام الموقع", "Site Use"),
    "activities": ("الأنشطة", "Activities"),
}
GROUP_TITLES = {
    "publications": ("إصدارات وأدلة الدائرة", "Publications & Guides"),
    "documents": ("وثائق الموازنة", "Budget Documents"),
    "legislation": ("التشريعات", "Legislation"),
    "forms": ("نماذج إعداد وتنفيذ الموازنة", "Budget Forms"),
    "procurement": ("المشتريات والإعلانات", "Procurement & Announcements"),
    "general": ("وثائق عامة", "General Documents"),
}


def _t(pair):
    return pair[1] if (get_language() or "ar")[:2] == "en" else pair[0]


def home(request):
    year = services.latest_budget_year()
    k = services.kpis(year)
    sec = services.sectors_snapshot(year)
    ctx = {
        "year": year,
        "kpi": k,
        "sectors": sec[:10],
        "featured_docs": Document.objects.filter(is_featured=True).order_by("order")[:8],
        "latest_releases": _release_highlights(year),
        "news": NewsItem.objects.filter(is_published=True)[:6],
        "timeline": TimelineStep.objects.all(),
        "top_entities": services.chapters_snapshot(year)[:12],
        "ask_suggestions": __import__("budget.ask", fromlist=["suggestions"]).suggestions()[:4],
        "years": services.years_available(),
    }
    gy, grows = services.governorates_snapshot(year)
    ctx["gov_year"] = gy
    ctx["gov_map"] = [{"key": r["key"], "geo": r["geo"], "name": r["name"], "value": r["value"]} for r in grows]
    return render(request, "core/home.html", ctx)


def _release_highlights(year):
    from budget.models import ReleaseDocument

    out = []
    for kind in ("draft-min", "law-min"):
        qs = ReleaseDocument.objects.filter(kind=kind, is_main=True).order_by("-year", "order")
        if qs.exists():
            y = qs.first().year
            out.append({"kind": kind, "year": y, "docs": list(qs.filter(year=y)[:4])})
    return out


def section_index(request, section):
    pages = Page.objects.filter(is_published=True, section__in=["about", "dg", "strategy"])
    cats = DocumentCategory.objects.filter(slug__in=["strategic-plan", "directorates-plan", "risk", "gbd-budget",
                                                     "tasks-directorates", "operations-directorates", "social-plan"])
    groups = []
    for key in ("about", "dg", "strategy"):
        groups.append({"title": _t(SECTION_TITLES[key]), "pages": [p for p in pages if p.section == key]})
    return render(request, "core/section_index.html", {"groups": groups, "cats": cats,
                                                       "title": _t(SECTION_TITLES["about"])})


def page_or_category(request, slug):
    page = Page.objects.filter(slug__iexact=slug, is_published=True).first()
    if page:
        siblings = Page.objects.filter(section=page.section, is_published=True).exclude(pk=page.pk)
        body, toc = prose.enhance(page.tr("body"))
        return render(request, "core/page.html", {"page": page, "siblings": siblings, "body": body, "toc": toc,
                                                  "section_title": _t(SECTION_TITLES.get(page.section, ("", "")))})
    cat = DocumentCategory.objects.filter(slug__iexact=slug).first()
    if cat:
        return library_category(request, cat.slug)
    raise Http404


def library(request):
    q = request.GET.get("q", "").strip()
    groups = []
    for key, pair in GROUP_TITLES.items():
        cats = DocumentCategory.objects.filter(group=key)
        if cats:
            groups.append({"key": key, "title": _t(pair), "cats": cats})
    docs = None
    if q:
        docs = Document.objects.filter(Q(title_ar__icontains=q) | Q(title_en__icontains=q)).select_related("category")[:100]
    return render(request, "core/library.html", {"groups": groups, "q": q, "docs": docs,
                                                 "featured": Document.objects.filter(is_featured=True).order_by("order")})


def library_category(request, slug):
    cat = get_object_or_404(DocumentCategory, slug__iexact=slug)
    docs = cat.documents.all().order_by("-year", "order")
    years = sorted({d.year for d in docs if d.year}, reverse=True)
    year = request.GET.get("year")
    q = request.GET.get("q", "").strip()
    if year and year.isdigit():
        docs = docs.filter(year=int(year))
    if q:
        docs = docs.filter(Q(title_ar__icontains=q) | Q(title_en__icontains=q))
    has_covers = any(d.cover_src() for d in docs[:50])
    related = DocumentCategory.objects.filter(group=cat.group).exclude(pk=cat.pk)
    return render(request, "core/library_category.html", {
        "cat": cat, "docs": docs, "years": years, "year": year, "q": q, "has_covers": has_covers,
        "related": related, "group_title": _t(GROUP_TITLES.get(cat.group, ("", ""))),
    })


def document_go(request, pk):
    d = get_object_or_404(Document, pk=pk)
    Document.objects.filter(pk=pk).update(downloads=F("downloads") + 1)
    url = d.url()
    if not url or not (url.startswith("/") and not url.startswith("//") or url.lower().startswith(("https://", "http://"))):
        raise Http404
    return HttpResponseRedirect(url)


def news_list(request):
    qs = NewsItem.objects.filter(is_published=True)
    q = request.GET.get("q", "").strip()
    year = request.GET.get("year", "")
    if q:
        qs = qs.filter(Q(title_ar__icontains=q) | Q(title_en__icontains=q) | Q(body_ar__icontains=q))
    if year.isdigit():
        qs = qs.filter(date__year=int(year))
    years = sorted({d.year for d in NewsItem.objects.dates("date", "year")}, reverse=True)
    page = Paginator(qs, 12).get_page(request.GET.get("page"))
    return render(request, "core/news_list.html", {"page_obj": page, "q": q, "year": year, "years": years})


def news_detail(request, pk):
    n = get_object_or_404(NewsItem, pk=pk, is_published=True)
    related = NewsItem.objects.filter(is_published=True).exclude(pk=pk)[:4]
    return render(request, "core/news_detail.html", {"n": n, "related": related})


def faq(request):
    return render(request, "core/faq.html", {"faqs": FAQ.objects.all()})


def contact(request):
    form = ContactForm(request.POST or None)
    if request.method == "POST" and rate_limited(request, "contact", limit=5, seconds=3600):
        form.add_error(None, _("أُرسلت رسائل كثيرة من هذا الجهاز خلال ساعة. يرجى المحاولة لاحقاً."))
    elif request.method == "POST" and form.is_valid():
        form.save()
        messages.success(request, _("تم استلام رسالتك بنجاح، وسنتواصل معك في أقرب وقت."))
        return redirect("core:contact")
    return render(request, "core/contact.html", {"form": form})


def search(request):
    q = request.GET.get("q", "").strip()
    res = {"pages": [], "docs": [], "news": [], "entities": [], "releases": []}
    if len(q) >= 2:
        res["pages"] = Page.objects.filter(Q(title_ar__icontains=q) | Q(title_en__icontains=q) |
                                           Q(body_ar__icontains=q) | Q(body_en__icontains=q), is_published=True)[:20]
        res["docs"] = Document.objects.filter(Q(title_ar__icontains=q) | Q(title_en__icontains=q)).select_related("category")[:30]
        res["news"] = NewsItem.objects.filter(Q(title_ar__icontains=q) | Q(title_en__icontains=q) |
                                              Q(body_ar__icontains=q), is_published=True)[:20]
        res["entities"] = Chapter.objects.filter(Q(name_ar__icontains=q) | Q(name_en__icontains=q) | Q(code=q))[:20]
    total = sum(len(v) for v in res.values())
    return render(request, "core/search.html", {"q": q, "res": res, "total": total})


def sitemap_page(request):
    from .models import MenuItem

    return render(request, "core/sitemap.html", {"menu": MenuItem.objects.filter(parent=None, is_active=True)
                                                 .prefetch_related("children")})


def accessibility(request):
    return render(request, "core/accessibility.html")


@require_POST
def set_language(request):
    lang = request.POST.get("language", "ar")
    nxt = request.POST.get("next") or "/"
    if not url_has_allowed_host_and_scheme(nxt, allowed_hosts={request.get_host()}, require_https=request.is_secure()) \
            or not nxt.startswith("/") or nxt.startswith("//") or "\\" in nxt:
        nxt = "/"
    if check_for_language(lang):
        nxt = translate_url(nxt, lang)
        if not nxt.startswith(f"/{lang}/"):
            parts = nxt.split("/", 2)
            nxt = f"/{lang}/" + (parts[2] if len(parts) > 2 and parts[1] in ("ar", "en") else nxt.lstrip("/"))
    resp = HttpResponseRedirect(nxt)
    resp.set_cookie("django_language", lang, max_age=365 * 24 * 3600, samesite="Lax")
    return resp


def not_found(request, exception=None):
    return render(request, "404.html", status=404)


def server_error(request):
    return render(request, "500.html", status=500)
