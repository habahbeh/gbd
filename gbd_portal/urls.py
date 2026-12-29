from django.conf import settings
from django.conf.urls.i18n import i18n_patterns
from django.conf.urls.static import static
from django.contrib import admin
from django.contrib.sitemaps.views import sitemap
from django.urls import include, path
from django.views.generic import RedirectView

from core.sitemaps import SITEMAPS
from core.views import set_language

admin.site.site_header = "دائرة الموازنة العامة — لوحة إدارة المحتوى"
admin.site.site_title = "إدارة موقع دائرة الموازنة العامة"
admin.site.index_title = "إدارة المحتوى والبيانات"

urlpatterns = [
    path(settings.ADMIN_PATH, admin.site.urls),
    path("i18n/set/", set_language, name="set_language"),
    path("sitemap.xml", sitemap, {"sitemaps": SITEMAPS}, name="sitemap-xml"),
    path("api/", include("budget.api_urls")),
    path("", RedirectView.as_view(url="/ar/", permanent=False)),
]

urlpatterns += i18n_patterns(
    path("budget/", include("budget.urls")),
    path("", include("core.urls")),
    prefix_default_language=True,
)

if settings.DEBUG:
    urlpatterns += static(settings.MEDIA_URL, document_root=settings.MEDIA_ROOT)

handler404 = "core.views.not_found"
handler500 = "core.views.server_error"
