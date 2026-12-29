"""
تجهيز البوابة بالكامل من الصفر:
  python manage.py setup_portal            # sectors, chapters, budget data, legacy content, menu, settings
  python manage.py setup_portal --skip-budget
Every step can be re-run safely.
"""
import json
import re
from pathlib import Path

from django.conf import settings
from django.core.management import call_command
from django.core.management.base import BaseCommand

from budget import labels
from budget.models import Chapter, Sector
from budget.pdfparse import norm
from core.models import Document, MenuItem, QuickLink, SiteSettings, TimelineStep

L = "https://www.gbd.gov.jo"

MENU = [
    # (title_ar, title_en, url, icon, desc_ar, desc_en, children)
    ("الرئيسية", "Home", "/", "bi-house", "", "", []),
    ("عن الدائرة", "About", "/about/", "bi-building", "تعرّف على دائرة الموازنة العامة: نشأتها، مهامها، رؤيتها، هيكلها التنظيمي وإستراتيجيتها.", "Get to know the General Budget Department: history, mandate, vision, structure and strategy.", [
        ("نشأة الدائرة وتطورها", "Establishment & Development", "/establishment-dept", "bi-hourglass-split", "تاريخ الدائرة منذ التأسيس", "Our history"),
        ("مهام وواجبات الدائرة", "Tasks & Duties", "/tasks-duties", "bi-list-check", "الدور القانوني للدائرة", "Our legal mandate"),
        ("الرؤية والرسالة", "Vision & Mission", "/vision-mission", "bi-eye", "ما نسعى لتحقيقه", "What we aim for"),
        ("القيم الجوهرية", "Core Values", "/core-values", "bi-gem", "", ""),
        ("الهيكل التنظيمي", "Organizational Structure", "/organizational-structure", "bi-diagram-3", "", ""),
        ("مهام المديريات", "Directorates' Tasks", "/tasks-directorates", "bi-diagram-2", "", ""),
        ("دليل عمليات المديريات", "Directorates' Operations Manual", "/operations-directorates", "bi-gear-wide-connected", "", ""),
        ("الكادر الوظيفي", "Staff", "/staff", "bi-people", "", ""),
        ("إنجازات الدائرة وأنشطتها", "Achievements & Activities", "/achievments-activities", "bi-trophy", "", ""),
        ("كلمة المدير العام", "Director General's Message", "/dg-message", "bi-chat-quote", "", ""),
        ("السيرة الذاتية للمدير العام", "Director General's CV", "/dg-cv", "bi-person-vcard", "", ""),
        ("المدراء العامون السابقون", "Former Directors General", "/general-directors", "bi-person-badge", "", ""),
        ("الأهداف الوطنية", "National Goals", "/national-goals", "bi-flag", "", ""),
        ("الأهداف الإستراتيجية", "Strategic Objectives", "/strategic-objectives", "bi-bullseye", "", ""),
        ("الخطة الإستراتيجية", "Strategic Plan", "/strategic-plan", "bi-signpost-2", "", ""),
        ("السياسات والإجراءات التنفيذية", "Executive Policies", "/policies-executive", "bi-journal-check", "", ""),
        ("خطط عمل المديريات", "Directorates' Action Plans", "/directorates-plan", "bi-calendar3", "", ""),
        ("خطة إدارة المخاطر", "Risk Management Plan", "/risk", "bi-exclamation-triangle", "", ""),
        ("موازنة الدائرة", "Department's Budget", "/gbd-budget", "bi-wallet2", "", ""),
        ("المسؤولية المجتمعية", "Social Responsibility", "/social-plan", "bi-heart", "", ""),
    ]),
    ("الموازنة العامة", "General Budget", "/releases/law-min", "bi-journal-text", "قوانين الموازنة العامة ومشاريعها منذ 2009، مع ملفات كل وزارة ودائرة ووحدة حكومية.", "Budget laws and drafts since 2009, with files for every ministry, department and unit.", [
        ("قانون الموازنة العامة", "General Budget Law", "/releases/law-min", "bi-bank", "القانون النافذ لكل سنة مالية", "The law in force for each fiscal year"),
        ("مشروع قانون الموازنة العامة", "Draft General Budget Law", "/releases/draft-min", "bi-file-earmark-text", "المشروع المقدم لمجلس الأمة", "As submitted to Parliament"),
        ("قانون موازنات الوحدات الحكومية", "Government Units Budget Law", "/releases/law-gu", "bi-buildings", "", ""),
        ("مشروع قانون موازنات الوحدات الحكومية", "Draft Government Units Budget Law", "/releases/draft-gu", "bi-file-earmark-richtext", "", ""),
        ("نظام التشكيلات (وزارات ودوائر)", "Job Formations (Ministries)", "/releases/manpower-min", "bi-person-lines-fill", "", ""),
        ("نظام التشكيلات (وحدات حكومية)", "Job Formations (Units)", "/releases/manpower-gu", "bi-people-fill", "", ""),
        ("خطابات الموازنة العامة", "Budget Speeches", "/budget-speech", "bi-mic", "", ""),
        ("بلاغات الموازنة العامة", "Budget Circulars", "/circulars", "bi-megaphone", "", ""),
        ("تعاميم إعداد الموازنة", "Budget Preparation Memos", "/budget_initial_circulars", "bi-envelope-paper", "", ""),
        ("ملاحق الموازنة", "Supplementary Budget Laws", "/supplementary-laws", "bi-journal-plus", "", ""),
        ("الجدول الزمني لإعداد الموازنة", "Budget Preparation Timetable", "/timetable_preparation", "bi-calendar-range", "", ""),
    ]),
    ("البيانات والتحليلات", "Data & Analytics", "/budget/", "bi-bar-chart-line", "لوحات معلومات تفاعلية تجيب عن أسئلتك: من أين تأتي الأموال؟ وأين تُنفق؟", "Interactive dashboards: where does the money come from, and where does it go?", [
        ("نظرة عامة على الموازنة", "Budget Overview", "/budget/overview", "bi-speedometer2", "المؤشرات الرئيسية والعجز والتمويل", "Key indicators, deficit & financing"),
        ("الإيرادات العامة", "Public Revenues", "/budget/revenue", "bi-cash-stack", "من أين تأتي الأموال؟", "Where does the money come from?"),
        ("النفقات العامة", "Public Expenditures", "/budget/expenditure", "bi-pie-chart", "أين تُنفق الأموال؟", "Where does the money go?"),
        ("الوزارات والدوائر", "Ministries & Departments", "/budget/entities", "bi-buildings", "ملف تفصيلي لكل جهة", "A profile for every entity"),
        ("المحافظات", "Governorates", "/budget/governorates", "bi-geo-alt", "خريطة المخصصات الرأسمالية", "Capital allocations map"),
        ("المقارنة", "Compare", "/budget/compare", "bi-arrow-left-right", "قارن بين الجهات والسنوات", "Compare entities & years"),
        ("اسأل الموازنة", "Ask the Budget", "/budget/ask", "bi-chat-dots", "اطرح سؤالك واحصل على الإجابة", "Ask and get an answer"),
        ("موازنة المواطن", "Citizen Budget", "/budget/citizen", "bi-person-heart", "الموازنة ببساطة", "The budget made simple"),
        ("البيانات المفتوحة", "Open Data", "/budget/open-data", "bi-database-down", "تحميل البيانات بصيغ مفتوحة", "Download open datasets"),
        ("اللوحة التفاعلية", "Interactive Dashboard", "/budget/explorer", "bi-grid-1x2", "كل الأرقام في لوحة واحدة مترابطة", "Every figure in one linked dashboard"),
        ("التحليل المتعمق", "In-depth Analysis", "/budget/analytics", "bi-graph-up-arrow", "مؤشرات الاستدامة ومحركات التغير", "Sustainability ratios and drivers of change"),
        ("منشئ التقارير", "Report Builder", "/budget/builder", "bi-sliders", "ابنِ تقريرك ورسمك الخاص", "Build your own report and chart"),
        ("وازِن الموازنة بنفسك", "Balance the Budget", "/budget/simulator", "bi-sliders2-vertical", "جرّب تغيير الإيرادات والنفقات وشاهد أثرها على العجز", "Change revenue and spending, see the deficit move"),
        ("أين تذهب ضرائبي", "Where My Taxes Go", "/budget/tax-calculator", "bi-calculator", "قدّر ضرائبك وكيف تُنفق", "Estimate your taxes and how they are spent"),
        ("خريطة الإنفاق الرأسمالي", "Capital Spending Map", "/budget/capital-map", "bi-pin-map", "المخصصات الرأسمالية في كل محافظة", "Capital allocations in every governorate"),
    ]),
    ("الإصدارات", "Publications", "/library/", "bi-collection", "مكتبة الدائرة: الأدلة والتقارير والتشريعات والنماذج في مكان واحد.", "Our library: guides, reports, legislation and forms in one place.", [
        ("دليل المواطن", "Citizen's Guide", "/citizen-guid", "bi-person-heart", "", ""),
        ("التقرير السنوي", "Annual Report", "/annual-report", "bi-journal-richtext", "", ""),
        ("ملخص الموازنة", "Budget Brief", "/budget-brief", "bi-file-earmark-bar-graph", "", ""),
        ("دليل إجراءات إعداد موازنات المحافظات", "Governorates Budget Guide", "/provinces-budget-guid", "bi-geo-alt", "", ""),
        ("أدلة الموازنة وخدماتها", "Budget Manuals & Services", "/manuals-services", "bi-book", "", ""),
        ("دليل تقارير المتابعة والتقييم الربعي", "Quarterly M&E Reports Guide", "/monitor-evaluation-quarter", "bi-speedometer", "", ""),
        ("تقرير مستوى الإنجاز للمحافظات", "Governorates Progress Report", "/progress-report", "bi-graph-up", "", ""),
        ("دليل الحوكمة", "Governance Guide", "/governanceGuide", "bi-shield-check", "", ""),
        ("القوانين", "Laws", "/laws", "bi-bank", "", ""),
        ("الأنظمة", "Bylaws", "/bylaws", "bi-journal-bookmark", "", ""),
        ("التعليمات والأسس", "Instructions", "/instructions", "bi-card-checklist", "", ""),
        ("نماذج إعداد الموازنة", "Budget Preparation Forms", "/budget-preparation-forms", "bi-ui-checks", "", ""),
        ("نماذج تنفيذ الموازنة", "Budget Execution Forms", "/budget-execution-forms", "bi-clipboard-data", "", ""),
        ("نماذج بلاغ تنفيذ الموازنة", "Execution Circular Forms", "/budget-circulars-forms", "bi-file-earmark-ruled", "", ""),
        ("نموذج خلاصة التشكيلات", "Formations Summary Form", "/manpower-summary-form", "bi-people", "", ""),
    ]),
    ("المركز الإعلامي", "Media Center", "/news/", "bi-newspaper", "آخر أخبار الدائرة والعطاءات والإعلانات وفرص التوظيف.", "Latest news, tenders, announcements and job opportunities.", [
        ("الأخبار", "News", "/news/", "bi-newspaper", "", ""),
        ("العطاءات المطروحة", "Open Tenders", "/tender-offer", "bi-briefcase-fill", "", ""),
        ("العطاءات المنفذة", "Awarded Tenders", "/tenders", "bi-briefcase", "", ""),
        ("خطط المشتريات", "Procurement Plans", "/purchase-plan", "bi-cart3", "", ""),
        ("التوظيف", "Employment", "/employment", "bi-person-plus", "", ""),
        ("الموظف المتميز", "Distinguished Employee", "/distinguished-employee", "bi-award", "", ""),
        ("تقارير واستبانات", "Reports & Surveys", "/questionnaires", "bi-clipboard2-pulse", "", ""),
        ("التعاون مع مشروع الإصلاح المالي", "Fiscal Reform Project", "/cooperation-USAID-project", "bi-globe2", "", ""),
        ("مدونة السلوك الوظيفي", "Code of Conduct", "/code-ethics-professional-conduct-public-service", "bi-patch-check", "", ""),
        ("ميثاق تقديم الخدمة", "Service Charter", "/general-framework-customer-service-charter", "bi-hand-thumbs-up", "", ""),
    ]),
    ("تواصل معنا", "Contact", "/ContactUs", "bi-envelope", "نسعد بتواصلكم واستفساراتكم ومقترحاتكم.", "We welcome your inquiries and suggestions.", [
        ("اتصل بنا", "Contact Us", "/ContactUs", "bi-envelope", "", ""),
        ("أسئلة وأجوبة", "FAQ", "/faq", "bi-question-circle", "", ""),
        ("خدمات الدائرة", "Our Services", "/gbd-services", "bi-person-check", "", ""),
        ("التواصل مع المدير العام", "Contact the Director General", "/dg-contact", "bi-telephone", "", ""),
        ("خارطة الموقع", "Sitemap", "/sitemap", "bi-diagram-3", "", ""),
    ]),
]

TIMELINE = [
    ("تعميم رئيس الوزراء", "Prime Minister's Memo", "حزيران", "June", "bi-envelope-paper",
     "يصدر تعميم دولة رئيس الوزراء للبدء بإعداد مشروع قانون الموازنة العامة وتحديد الأولويات الوطنية.",
     "The Prime Minister's memo launches preparation of the draft budget and sets national priorities."),
    ("البلاغ الرسمي والسقوف", "Budget Circular & Ceilings", "تموز – آب", "July – August", "bi-megaphone",
     "إصدار بلاغ إعداد الموازنة وتبليغ الوزارات والدوائر بالسقوف المالية الأولية.",
     "The budget circular is issued and ministries receive their initial expenditure ceilings."),
    ("إعداد ومناقشة الموازنات", "Preparing & Discussing Budgets", "آب – تشرين الأول", "August – October", "bi-people",
     "تعد الجهات مشاريع موازناتها الموجهة بالنتائج وتناقشها مع دائرة الموازنة العامة.",
     "Entities prepare results-oriented budgets and discuss them with the GBD."),
    ("إقرار مجلس الوزراء", "Cabinet Approval", "تشرين الثاني", "November", "bi-check2-square",
     "يقر مجلس الوزراء مشروع القانون ويحيله إلى مجلس الأمة مع خطاب الموازنة.",
     "Cabinet approves the draft law and submits it to Parliament with the budget speech."),
    ("مناقشة مجلس الأمة", "Parliamentary Debate", "كانون الأول", "December", "bi-bank2",
     "تناقش اللجنة المالية ومجلسا النواب والأعيان مشروع القانون وتقرّه.",
     "The Finance Committee, the House and the Senate debate and pass the draft law."),
    ("الإرادة الملكية والنشر", "Royal Decree & Publication", "كانون الأول – كانون الثاني", "December – January", "bi-award",
     "تصدر الإرادة الملكية السامية بالقانون وينشر في الجريدة الرسمية.",
     "The Royal Decree is issued and the law is published in the Official Gazette."),
    ("التنفيذ والمتابعة", "Execution & Monitoring", "طوال السنة", "All year", "bi-graph-up-arrow",
     "يصدر بلاغ تنفيذ الموازنة وتتابع الدائرة الأداء من خلال تقارير المتابعة والتقييم الربعية.",
     "The execution circular is issued and performance is tracked through quarterly M&E reports."),
]

LINKS = [
    ("بوابة الحكومة الإلكترونية", "Jordan e-Government Portal", "https://jordan.gov.jo", "", "bi-globe"),
    ("رؤية التحديث الاقتصادي", "Economic Modernisation Vision", "https://www.jordanvision.jo", f"{L}/uploads/images/Economic-Modernisation-Vision.jpg", "bi-graph-up-arrow"),
    ("خارطة تحديث القطاع العام", "Public Sector Modernisation", "https://govreform.jo", f"{L}/Uploads/images/Public-Sector-Modernization.png", "bi-arrow-repeat"),
    ("منصة تواصل", "Tawasal Platform", "https://www.tawasal.gov.jo", f"{L}/uploads/images/tawasal.png", "bi-chat-square-text"),
    ("جائزة الملك عبدالله الثاني للتميز", "King Abdullah II Award for Excellence", "https://www.kace.jo", f"{L}/uploads/images/kace.jpg", "bi-award"),
    ("رسالة عمّان", "Amman Message", "http://ammanmessage.com", f"{L}/Uploads/Images/amman-message-ar.jpg", "bi-book"),
    ("الأمان على الإنترنت", "Safe Online", "https://safeonline.jo", f"{L}/uploads/images/saveonline.jpg", "bi-shield-lock"),
    ("البريد الحكومي", "Government Webmail", "https://webmail.gov.jo", "", "bi-envelope-at"),
]

FEATURED = ["citizen-guide-2027", "annual-report-2025", "GuidMonitoringEvaluation2024", "procedures-guid-2023", "budget-brief-2015"]


class Command(BaseCommand):
    help = "Build the whole portal: data, content, menu and settings"

    def add_arguments(self, parser):
        parser.add_argument("--skip-budget", action="store_true")
        parser.add_argument("--skip-legacy", action="store_true")

    def handle(self, *args, **o):
        self.sectors_and_chapters()
        if not o["skip_budget"]:
            call_command("import_budget", all=True)
            self.sectors_and_chapters()  # attach chapters created by the import to their sectors
        if not o["skip_legacy"]:
            call_command("import_legacy")
        call_command("seed_explainers")
        self.menu()
        self.site_settings()
        self.timeline()
        self.links()
        self.featured()
        self.stdout.write(self.style.SUCCESS("Portal ready."))

    def sectors_and_chapters(self):
        base = Path(settings.BASE_DIR) / "data"
        names_en = json.load(open(base / "names_en.json", encoding="utf-8"))["names"]
        for i, (code, ar, en, icon, color) in enumerate(labels.SECTORS):
            Sector.objects.update_or_create(code=code, defaults=dict(name_ar=ar, name_en=en, icon=icon, color=color, order=i))
        sec_by_norm = {norm(s.name_ar): s for s in Sector.objects.all()}
        rel = json.load(open(base / "releases_ar.json", encoding="utf-8"))
        # newest year first so current names and sectors win
        keys = sorted([k for k in rel if k.startswith(("draft-min", "law-min", "draft-gu", "law-gu"))],
                      key=lambda k: (int(k.split("/")[1]), k.startswith("draft")), reverse=True)
        done = set()
        for k in keys:
            kind, year = k.split("/")
            v = rel[k]
            if not any(f"/{year}/" in h for _, _, h in v["chapters"]):
                continue
            for sec, name, _ in v["chapters"]:
                m = re.match(r"-?\s*(\d{4})\s*-\s*(.+)", name)
                if not m or m.group(1) in done:
                    continue
                code, nm = m.group(1), re.sub(r"(?<=\s)ا ل", "ال", " " + m.group(2).strip()).strip()
                s = sec_by_norm.get(norm(sec)) or next((x for n, x in sec_by_norm.items() if n[:10] == norm(sec)[:10]), None)
                Chapter.objects.update_or_create(
                    code=code,
                    defaults=dict(name_ar=nm, name_en=names_en.get(code, ""), sector=s,
                                  kind="unit" if kind.endswith("gu") else "ministry",
                                  is_active=int(year) >= 2026),
                )
                done.add(code)
        for c in Chapter.objects.filter(name_en=""):
            if c.code in names_en:
                c.name_en = names_en[c.code]
                c.save(update_fields=["name_en"])
        self.stdout.write(f"sectors={Sector.objects.count()} chapters={Chapter.objects.count()}")

    def menu(self):
        MenuItem.objects.all().delete()
        for i, (ar, en, url, icon, dar, den, children) in enumerate(MENU):
            parent = MenuItem.objects.create(title_ar=ar, title_en=en, url=url, icon=icon, order=i,
                                             description_ar=dar, description_en=den)
            for j, (car, cen, curl, cicon, cdar, cden) in enumerate(children):
                MenuItem.objects.create(parent=parent, title_ar=car, title_en=cen, url=curl, icon=cicon, order=j,
                                        description_ar=cdar, description_en=cden)

    def site_settings(self):
        s = SiteSettings.load()
        s.tagline_ar = "موازنة عامة شفافة تدعم الاستقرار المالي وتعزز التنمية المستدامة والنمو الاقتصادي"
        s.tagline_en = "A transparent public budget that supports financial stability and promotes sustainable development and economic growth"
        s.address_ar = "عمّان – الشميساني – شارع الشيخ حسين الجسر"
        s.address_en = "Amman – Shmeisani – Sheikh Hussein Al-Jisr Street"
        s.phone = "+962 6 5666065"
        s.fax = "+962 6 5666063"
        s.po_box_ar = "ص.ب 1860 عمّان 11118 الأردن"
        s.po_box_en = "P.O. Box 1860 Amman 11118 Jordan"
        s.email = "gbd@gbd.gov.jo"
        s.email2 = "info@gbd.gov.jo"
        s.facebook = "https://www.facebook.com/www.gbd.gov.jo/"
        s.working_hours_ar = "الأحد – الخميس: 8:00 صباحاً – 3:00 مساءً"
        s.working_hours_en = "Sunday – Thursday: 8:00 AM – 3:00 PM"
        s.dg_name_ar = "أيمن عبد الرحمن أبو الرُّب"
        s.dg_name_en = "Ayman Abdel Rahman Abu Al-Rub"
        s.dg_message_ar = ("باستشرافٍ واعٍ للمستقبل، تواصل دائرة الموازنة العامة العمل على تطوير أدائها وتعزيز دورها "
                           "الاستراتيجي في خدمة الوطن والمواطن وترسيخ مبادئ الإصلاح المالي والإداري انسجاماً مع رؤية "
                           "جلالة الملك عبد الله الثاني ابن الحسين المعظم حفظه الله ورعاه.")
        s.dg_message_en = ("With a conscious foresight of the future, the General Budget Department continues to develop its "
                           "performance and strengthen its strategic role in serving the nation and its citizens, and in "
                           "consolidating the principles of fiscal and administrative reform, in line with the vision of "
                           "His Majesty King Abdullah II Ibn Al Hussein.")
        s.announcement_ar = "صدور مشروع قانون الموازنة العامة للسنة المالية 2027 ودليل المواطن"
        s.announcement_en = "The Draft General Budget Law for FY 2027 and the Citizen's Guide are now available"
        s.announcement_url = "/releases/draft-min/2027"
        s.save()

    def timeline(self):
        TimelineStep.objects.all().delete()
        for i, (ar, en, par, pen, icon, dar, den) in enumerate(TIMELINE):
            TimelineStep.objects.create(title_ar=ar, title_en=en, period_ar=par, period_en=pen, icon=icon,
                                        description_ar=dar, description_en=den, order=i)

    def links(self):
        QuickLink.objects.all().delete()
        for i, (ar, en, url, img, icon) in enumerate(LINKS):
            QuickLink.objects.create(title_ar=ar, title_en=en, url=url, image_url=img, icon=icon, order=i)

    def featured(self):
        Document.objects.update(is_featured=False)
        for i, key in enumerate(FEATURED):
            d = Document.objects.filter(external_url__icontains=key).order_by("-year").first()
            if d:
                d.is_featured = True
                d.order = i
                d.save(update_fields=["is_featured", "order"])
