from django.urls import path, re_path

from budget import views as bviews

from . import views

app_name = "core"

urlpatterns = [
    path("", views.home, name="home"),
    path("home/", views.home),
    path("about/", views.section_index, {"section": "about"}, name="about"),
    path("news/", views.news_list, name="news"),
    path("news/<int:pk>/", views.news_detail, name="news_detail"),
    path("library/", views.library, name="library"),
    path("library/<str:slug>/", views.library_category, name="library_category"),
    path("faq", views.faq, name="faq"),
    path("ContactUs", views.contact, name="contact"),
    path("contact/", views.contact),
    path("search/", views.search, name="search"),
    path("sitemap", views.sitemap_page, name="sitemap"),
    path("accessibility/", views.accessibility, name="accessibility"),
    # legacy budget-law pages keep their old addresses
    path("releases/<str:kind>", bviews.releases, name="releases"),
    path("releases/<str:kind>/<int:year>", bviews.releases, name="releases_year"),
    path("doc/<int:pk>/", views.document_go, name="document_go"),
    # any other slug: a content page, or a library category with the old slug
    re_path(r"^(?P<slug>[\w\-]+)/?$", views.page_or_category, name="page"),
]
