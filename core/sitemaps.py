from django.contrib.sitemaps import Sitemap
from django.urls import reverse

from budget.models import Chapter

from .models import DocumentCategory, NewsItem, Page


class StaticSitemap(Sitemap):
    i18n = True
    priority = 0.9

    def items(self):
        return ["core:home", "core:news", "core:library", "core:faq", "core:contact", "budget:hub",
                "budget:overview", "budget:revenue", "budget:expenditure", "budget:entities",
                "budget:governorates", "budget:compare", "budget:ask", "budget:citizen", "budget:open_data"]

    def location(self, item):
        return reverse(item)


class PageSitemap(Sitemap):
    i18n = True

    def items(self):
        return Page.objects.filter(is_published=True)


class CategorySitemap(Sitemap):
    i18n = True

    def items(self):
        return DocumentCategory.objects.all()


class NewsSitemap(Sitemap):
    i18n = True

    def items(self):
        return NewsItem.objects.filter(is_published=True)[:500]

    def lastmod(self, obj):
        return obj.date


class ChapterSitemap(Sitemap):
    i18n = True

    def items(self):
        return Chapter.objects.all()


SITEMAPS = {"static": StaticSitemap, "pages": PageSitemap, "library": CategorySitemap,
            "news": NewsSitemap, "entities": ChapterSitemap}
