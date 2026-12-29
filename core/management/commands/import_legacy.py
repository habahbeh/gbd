"""
استيراد محتوى الموقع القديم (الصفحات، الأخبار، المكتبة، ملفات قوانين الموازنة).
Loads data/legacy.json (made by tools/extract_legacy.py) into the database.
Safe to run again: records are matched by slug / URL and updated in place.
"""
import json
import re
from datetime import date
from pathlib import Path

from django.conf import settings
from django.core.management.base import BaseCommand
from django.db import transaction

from budget.models import Chapter, ReleaseDocument, Sector
from core.models import FAQ, Document, DocumentCategory, NewsItem, Page

# slug -> (kind, section/group, icon). kind: page | library
MAP = {
    "establishment-dept": ("page", "about", "bi-hourglass-split"),
    "tasks-duties": ("page", "about", "bi-list-check"),
    "achievments-activities": ("page", "about", "bi-trophy"),
    "gbd-services": ("library", "general", "bi-person-check"),
    "gbd-budget": ("library", "documents", "bi-wallet2"),
    "organizational-structure": ("page", "about", "bi-diagram-3"),
    "tasks-directorates": ("library", "general", "bi-diagram-2"),
    "operations-directorates": ("library", "general", "bi-gear-wide-connected"),
    "staff": ("page", "about", "bi-people"),
    "general-directors": ("page", "about", "bi-person-badge"),
    "dg-message": ("page", "dg", "bi-chat-quote"),
    "dg-cv": ("page", "dg", "bi-person-vcard"),
    "dg-contact": ("page", "dg", "bi-telephone"),
    "vision-mission": ("page", "strategy", "bi-eye"),
    "core-values": ("page", "strategy", "bi-gem"),
    "strategic-plan": ("library", "general", "bi-signpost-2"),
    "national-goals": ("page", "strategy", "bi-flag"),
    "strategic-objectives": ("page", "strategy", "bi-bullseye"),
    "policies-executive": ("page", "strategy", "bi-journal-check"),
    "directorates-plan": ("library", "general", "bi-calendar3"),
    "risk": ("library", "general", "bi-exclamation-triangle"),
    "social-plan": ("library", "general", "bi-heart"),
    "budget-speech": ("library", "documents", "bi-mic"),
    "circulars": ("library", "documents", "bi-megaphone"),
    "budget_initial_circulars": ("library", "documents", "bi-envelope-paper"),
    "timetable_preparation": ("page", "services", "bi-calendar-range"),
    "supplementary-laws": ("library", "documents", "bi-journal-plus"),
    "budget-preparation-forms": ("library", "forms", "bi-ui-checks"),
    "budget-execution-forms": ("library", "forms", "bi-clipboard-data"),
    "manpower-summary-form": ("library", "forms", "bi-people-fill"),
    "budget-circulars-forms": ("library", "forms", "bi-file-earmark-ruled"),
    "provinces-budget-guid": ("library", "publications", "bi-geo-alt"),
    "manuals-services": ("library", "publications", "bi-book"),
    "monitor-evaluation-quarter": ("library", "publications", "bi-speedometer2"),
    "budget-brief": ("library", "publications", "bi-file-earmark-bar-graph"),
    "citizen-guid": ("library", "publications", "bi-person-heart"),
    "annual-report": ("library", "publications", "bi-journal-richtext"),
    "progress-report": ("library", "publications", "bi-graph-up"),
    "governanceguide": ("library", "publications", "bi-shield-check"),
    "laws": ("library", "legislation", "bi-bank"),
    "bylaws": ("library", "legislation", "bi-journal-bookmark"),
    "instructions": ("library", "legislation", "bi-card-checklist"),
    "questionnaires": ("library", "general", "bi-clipboard2-pulse"),
    "distinguished-employee": ("page", "general", "bi-award"),
    "cooperation-usaid-project": ("page", "general", "bi-globe2"),
    "code-ethics-professional-conduct-public-service": ("library", "general", "bi-patch-check"),
    "general-framework-customer-service-charter": ("library", "general", "bi-hand-thumbs-up"),
    "purchase-plan": ("library", "procurement", "bi-cart3"),
    "tenders": ("library", "procurement", "bi-briefcase"),
    "tender-offer": ("library", "procurement", "bi-briefcase-fill"),
    "employment": ("page", "general", "bi-person-plus"),
    "terms-conditions": ("page", "legal", "bi-shield-lock"),
}

# Titles that are missing or weak on the old site
TITLE_FIX = {
    "dg-message": ("كلمة المدير العام", "Director General's Message"),
    "tender-offer": ("العطاءات المطروحة", "Open Tenders"),
    "tenders": ("العطاءات المنفذة", "Awarded Tenders"),
    "organizational-structure": ("الهيكل التنظيمي", "Organizational Structure"),
}


def _year_from(s):
    m = re.findall(r"(?<!\d)(19[89]\d|20[0-4]\d)(?!\d)", s or "")
    return int(m[0]) if m else None


class Command(BaseCommand):
    help = "Import pages, news, library and budget-law files from data/legacy.json"

    def add_arguments(self, parser):
        parser.add_argument("--file", default=str(Path(settings.BASE_DIR) / "data" / "legacy.json"))

    @transaction.atomic
    def handle(self, *args, **opts):
        data = json.load(open(opts["file"], encoding="utf-8"))
        self.pages(data["pages"])
        self.news(data["news"])
        self.releases(data["releases"])
        self.stdout.write(self.style.SUCCESS(
            f"pages={Page.objects.count()} categories={DocumentCategory.objects.count()} "
            f"documents={Document.objects.count()} news={NewsItem.objects.count()} "
            f"faq={FAQ.objects.count()} releases={ReleaseDocument.objects.count()}"))

    # ------------------------------------------------------------------ pages
    def pages(self, pages):
        for order, (slug, p) in enumerate(sorted(pages.items())):
            if slug not in MAP and slug != "faq":
                continue
            ar, en = p.get("ar", {}), p.get("en", {})
            if slug == "faq":
                self.faq(ar.get("html", ""), en.get("html", ""))
                continue
            kind, group, icon = MAP[slug]
            t_ar, t_en = TITLE_FIX.get(slug, (ar.get("title") or en.get("title", ""), en.get("title", "")))
            order_i = list(MAP).index(slug)
            if kind == "page":
                Page.objects.update_or_create(
                    slug=p["slug"],
                    defaults=dict(section=group, title_ar=t_ar, title_en=t_en,
                                  body_ar=ar.get("html", ""), body_en=en.get("html", ""),
                                  icon=icon, order=order_i, legacy_url=f"/ar/{p['slug']}"),
                )
            else:
                self.library(p["slug"], group, icon, order_i, t_ar, t_en, ar, en)

    def library(self, slug, group, icon, order, t_ar, t_en, ar, en):
        intro_ar = ar.get("html", "") if ar.get("text_len", 0) > 400 and len(ar.get("files", [])) < 3 else ""
        intro_en = en.get("html", "") if en.get("text_len", 0) > 400 and len(en.get("files", [])) < 3 else ""
        cat, _ = DocumentCategory.objects.update_or_create(
            slug=slug,
            defaults=dict(group=group, title_ar=t_ar, title_en=t_en, icon=icon, order=order,
                          intro_ar=intro_ar, intro_en=intro_en, legacy_url=f"/ar/{slug}"),
        )
        en_files = en.get("files", [])
        en_by_name = {f["file"].lower().replace("-en", "").replace("_en", ""): f for f in en_files}
        used_en = set()
        for i, f in enumerate(ar.get("files", []) or en_files):
            key = f["file"].lower().replace("-ar", "").replace("_ar", "")
            match = en_by_name.get(key)
            if not match and i < len(en_files) and len(en_files) == len(ar.get("files", [])):
                match = en_files[i]
            if match:
                used_en.add(match["url"])
            title_ar = f["text"] or f["group"] or cat.title_ar
            if f["text"] and f["group"] and f["group"] not in f["text"] and len(f["text"]) < 40 and f["group"] != cat.title_ar:
                title_ar = f"{f['group']} — {f['text']}"
            year = f["year"] or _year_from(title_ar)
            if not f["text"] and year:
                title_ar = f"{cat.title_ar} {year}"
            title_en = (match["text"] if match and match["text"] else "") or ""
            if match and not match["text"] and year:
                title_en = f"{cat.title_en} {year}"
            Document.objects.update_or_create(
                category=cat, external_url=f["url"],
                defaults=dict(title_ar=title_ar[:400], title_en=title_en[:400], year=year,
                              url_en=match["url"] if match and match["url"] != f["url"] else "",
                              cover_url=f["cover"] or (match["cover"] if match else ""), order=i,
                              language="ar"),
            )

    def faq(self, html_ar, html_en):
        FAQ.objects.all().delete()

        def split(html):
            parts = re.split(r"<strong>\s*(?:<span>)?\s*(?:س|Q)\s*\d+\s*[:：\-]?\s*", html)
            out = []
            for part in parts[1:]:
                m = re.match(r"(.*?)(?:</span>)?\s*</strong>(.*)", part, re.S)
                if not m:
                    continue
                q = re.sub(r"<[^>]+>", "", m.group(1)).strip(" :")
                a = re.sub(r"^(\s*<br/?>)+|(<br/?>\s*)+$", "", m.group(2).strip())
                out.append((q, a))
            return out

        qa_ar, qa_en = split(html_ar), split(html_en)
        for i, (q, a) in enumerate(qa_ar):
            qe, ae = qa_en[i] if i < len(qa_en) else ("", "")
            FAQ.objects.create(question_ar=q[:400], answer_ar=a, question_en=qe[:400], answer_en=ae, order=i)

    # ------------------------------------------------------------------ news
    def news(self, news):
        for slug, n in news.items():
            ar, en = n.get("ar"), n.get("en")
            base = ar or en
            if not base or not (base.get("title") or base.get("body")):
                continue
            d = (ar or {}).get("date") or (en or {}).get("date")
            imgs = base.get("images") or []
            NewsItem.objects.update_or_create(
                legacy_url=f"/news/{slug}",
                defaults=dict(
                    title_ar=((ar or {}).get("title") or (en or {}).get("title", ""))[:300],
                    title_en=((en or {}).get("title") or "")[:300],
                    summary_ar=(ar or {}).get("kicker", "")[:500],
                    summary_en=(en or {}).get("kicker", "")[:500],
                    body_ar=(ar or {}).get("body", ""), body_en=(en or {}).get("body", ""),
                    image_url=imgs[0] if imgs else "",
                    date=date.fromisoformat(d) if d else date(2015, 1, 1),
                ),
            )

    # ------------------------------------------------------------------ budget-law files
    def releases(self, releases):
        sectors = {s.name_ar: s for s in Sector.objects.all()}
        chapters = {c.code: c for c in Chapter.objects.all()}
        extra = Path(settings.BASE_DIR) / "data" / "releases_ar.json"
        merged = dict(releases)
        if extra.exists():  # direct fetch of every year (more complete than the crawl)
            for k, v in json.load(open(extra, encoding="utf-8")).items():
                kind, year = k.split("/")
                urls = [h for _, h in v["main"]] + [c[2] for c in v["chapters"]]
                if not any(f"/{year}/" in u for u in urls):
                    continue
                merged.setdefault(k, {})
                if "ar" not in merged[k] or len(merged[k]["ar"]["chapters"]) < len(v["chapters"]):
                    merged[k]["ar"] = {
                        "main": [{"text": t, "url": "https://www.gbd.gov.jo" + h if h.startswith("/") else h}
                                 for t, h in v["main"] if t],
                        "chapters": [{"sector": s, "code": (re.match(r"-?\s*(\d{4})", n) or [None, ""])[1],
                                      "name": re.sub(r"^-?\s*\d{4}\s*-\s*", "", n).lstrip("- ").strip(),
                                      "summary": not re.match(r"-?\s*\d{4}", n),
                                      "url": "https://www.gbd.gov.jo" + h if h.startswith("/") else h}
                                     for s, n, h in v["chapters"]],
                        "law_title": merged[k].get("ar", {}).get("law_title", ""),
                    }
        ReleaseDocument.objects.all().delete()
        objs = []
        for key, langs in merged.items():
            kind, year = key.split("/")
            year = int(year)
            ar, en = langs.get("ar") or langs.get("en"), langs.get("en") or {}
            en_main = en.get("main", [])
            for i, m in enumerate(ar.get("main", [])):
                if not m["text"]:
                    continue
                e = en_main[i] if i < len(en_main) else {}
                objs.append(ReleaseDocument(kind=kind, year=year, title_ar=m["text"][:400],
                                            title_en=e.get("text", "")[:400], url=m["url"],
                                            url_en=e.get("url", ""), is_main=True, order=i))
            en_ch = {c["code"]: c for c in en.get("chapters", []) if c["code"]}
            for i, c in enumerate(ar.get("chapters", [])):
                e = en_ch.get(c["code"], {})
                title = c["name"] if c["code"] else f"{c['name']} — {c['sector']}"
                objs.append(ReleaseDocument(kind=kind, year=year, title_ar=title[:400],
                                            title_en=e.get("name", "")[:400], url=c["url"], url_en=e.get("url", ""),
                                            chapter=chapters.get(c["code"]), sector_name=(c["sector"] if str(c["sector"]).strip().startswith("قطاع") else "")[:200],
                                            is_main=False, order=100 + i))
        ReleaseDocument.objects.bulk_create(objs, batch_size=2000)
