from django.core.cache import cache
from django.utils.translation import get_language

from .models import MenuItem, QuickLink, SiteSettings


def site_context(request):
    lang = (get_language() or "ar")[:2]
    key = f"site_ctx:{lang}"
    data = cache.get(key)
    if data is None:
        menu = list(MenuItem.objects.filter(parent=None, is_active=True).prefetch_related("children"))
        for m in menu:
            m.active_children = [c for c in m.children.all() if c.is_active]
        data = {"menu": menu, "quick_links": list(QuickLink.objects.filter(is_active=True))}
        cache.set(key, data, 300)
    path = request.path
    rest = (path[3:] if path[:4] in ("/ar/", "/en/") else path) or "/"

    # exactly one highlighted top menu: the one with the longest matching link
    def norm(u):
        return "/" + (u or "").strip("/").split("?")[0] if u else ""
    best, best_len = None, 0
    here = norm(rest)
    for m in data["menu"]:
        for u in [m.url] + [c.url for c in getattr(m, "active_children", [])]:
            n = norm(u)
            if n and n != "/" and (here == n or here.startswith(n + "/")) and len(n) > best_len:
                best, best_len = m.pk, len(n)
    return {
        "active_menu": best,
        "site": SiteSettings.load(),
        "menu": data["menu"],
        "quick_links": data["quick_links"],
        "LANG": lang,
        "IS_RTL": lang == "ar",
        "OTHER_LANG": "en" if lang == "ar" else "ar",
        "path_rest": rest,
    }
