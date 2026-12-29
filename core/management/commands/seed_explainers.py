"""
محتوى موازنة المواطن التثقيفي (قابل للتعديل لاحقاً من لوحة الإدارة).
يُكتب النص هنا فقط؛ أما الأرقام فتُحسب من بيانات الموازنة مباشرة عبر رمز التصنيف الوظيفي.

python manage.py seed_explainers          # يضيف ما لم يكن موجوداً
python manage.py seed_explainers --reset  # يحذف المحتوى الحالي ويعيد إنشاءه
"""
from django.core.management.base import BaseCommand

from core.models import Explainer

GBD = "https://www.gbd.gov.jo"

DAILY = [
    ("bi-mortarboard", "709", "التعليم", "Education",
     "ماذا يتطلّب افتتاح غرفة صفية جديدة؟", "What does a new classroom require?",
     "بناء غرفة صفية إضافية أو مدرسة جديدة نفقةٌ رأسمالية، أما رواتب المعلمين وفواتير الكهرباء والمياه وتشغيل المدرسة فنفقاتٌ جارية. ويُحتسب النوعان معاً ضمن قطاع التعليم في التصنيف الوظيفي.",
     "Building an extra classroom or a new school is capital spending; teachers' salaries, utilities and running the school are current spending. Both are counted under education in the functional classification."),
    ("bi-heart-pulse", "707", "الصحة", "Health",
     "كيف يُموَّل تشغيل المركز الصحي؟", "How is a health centre funded?",
     "رواتب الكوادر الطبية والأدوية وتشغيل المراكز الصحية والمستشفيات نفقاتٌ جارية، أما إنشاء مستشفى أو توسعة جناح وتجهيزه فمشروعٌ رأسمالي. وتقدّم الخدمات الصحية أكثرُ من جهة حكومية، لذا يجمعها التصنيف الوظيفي تحت قطاع واحد.",
     "Medical staff, medicines and running clinics and hospitals are current spending; building or equipping a hospital wing is a capital project. Several government bodies provide health services, so the functional classification groups them in one sector."),
    ("bi-signpost-split", "7045", "النقل", "Transport",
     "أين تظهر كلفة الطرق والنقل العام؟", "Where do roads and public transport appear?",
     "توسعة الطرق وإنشاء الجسور مشاريع رأسمالية، والصيانة الدورية وتشغيل خدمات النقل نفقاتٌ جارية. ويظهر بند النقل ضمن قطاع الشؤون الاقتصادية.",
     "Widening roads and building bridges are capital projects; routine maintenance and operating transport services are current costs. Transport sits within economic affairs."),
    ("bi-droplet", "7063", "المياه", "Water",
     "كيف تصل المياه إلى المنازل؟", "How does water reach homes?",
     "تشغيل محطات الضخ وصيانة الشبكات نفقاتٌ جارية، ومدّ خطوط ناقلة جديدة أو مشاريع تقليل الفاقد نفقاتٌ رأسمالية. وتظهر إمدادات المياه ضمن قطاع الإسكان ومرافق المجتمع.",
     "Running pumping stations and maintaining networks are current costs; new pipelines and loss-reduction projects are capital spending. Water supply appears under housing and community amenities."),
    ("bi-people", "710", "الحماية الاجتماعية", "Social protection",
     "ما الذي يشمله الإنفاق على الحماية الاجتماعية؟", "What does social protection cover?",
     "يشمل رواتب التقاعد والمعونات النقدية للأسر المستحقة وبرامج رعاية الأسرة والطفل وكبار السن وذوي الإعاقة، ومعظمه نفقات جارية تذهب مباشرة إلى المستفيدين.",
     "It covers pensions, cash assistance for eligible families and programmes for families, children, the elderly and persons with disabilities — mostly current spending paid directly to beneficiaries."),
    ("bi-bank2", "7017", "فوائد الدين العام", "Public debt interest",
     "لماذا تظهر الفوائد ضمن النفقات؟", "Why is interest part of spending?",
     "الفوائد هي كلفة الاقتراض، وتُدرج ضمن النفقات الجارية في قطاع الخدمات العمومية العامة. أما سداد أصل القروض فلا يُعدّ نفقة، بل يظهر في موازنة التمويل.",
     "Interest is the cost of borrowing and is recorded as current spending under general public services. Repaying loan principal is not spending; it appears in the financing budget."),
]

STAGES = [
    ("bi-clipboard-check", "تحديد الاحتياجات", "Identifying needs",
     "يصدر بلاغ إعداد الموازنة عن رئيس الوزراء، فتحدّد كل وزارة ودائرة أولوياتها ضمن السقوف المالية المتاحة لها، وترسل تقديراتها إلى دائرة الموازنة العامة.",
     "The Prime Minister issues the budget circular; each ministry sets priorities within its ceiling and sends its estimates to the General Budget Department.",
     "مثال: مدرسة مكتظة بالطلبة تحتاج غرفة صفية إضافية؛ تقدّر الوزارة كلفة البناء والتجهيز وتوازنها مع احتياجات المدارس الأخرى.",
     "Example: a crowded school needs an extra classroom; the ministry estimates the building and equipment cost and weighs it against other schools' needs."),
    ("bi-file-earmark-text", "إعداد مشروع القانون", "Preparing the draft law",
     "تناقش الدائرة الطلبات مع الجهات الحكومية في ضوء الإيرادات المتوقعة، ثم يُقرّ مجلس الوزراء مشروع قانون الموازنة العامة ويقدّمه إلى مجلس الأمة قبل بدء السنة المالية بشهر على الأقل.",
     "The department reviews requests against expected revenue; Cabinet approves the draft budget law and submits it to Parliament at least one month before the fiscal year begins.",
     "إدراج كلفة الغرفة الصفية في المشروع لا يعني إمكانية الصرف؛ فهي ما تزال مخصصات مقترحة.",
     "Including the classroom in the draft does not yet allow spending; the allocation is still a proposal."),
    ("bi-bank", "مناقشة مجلس الأمة", "Parliamentary review",
     "تناقش اللجنة المالية في مجلس النواب المشروع مع الحكومة وترفع توصياتها، ويصوّت المجلس على الموازنة فصلاً فصلاً، ثم يدرسها مجلس الأعيان ويصوّت عليها.",
     "The House Finance Committee reviews the draft with the government; the House votes chapter by chapter, then the Senate reviews and votes.",
     "يُقصد بالفصل موازنة جهة حكومية بعينها؛ فيصوّت المجلس على مخصصات الوزارة كاملة بما فيها كلفة الغرفة الصفية.",
     "A chapter is one government body's budget; Parliament votes on the ministry's whole allocation, including the classroom."),
    ("bi-patch-check", "التصديق والنشر", "Ratification and publication",
     "بعد إقرار المجلسين يُرفع القانون إلى جلالة الملك للتصديق، ثم يُنشر في الجريدة الرسمية ويصبح نافذاً.",
     "Once both houses approve, the law is submitted to His Majesty the King for ratification and published in the Official Gazette.",
     "عند النشر تصبح مخصصات الغرفة الصفية معتمدة قانونياً.",
     "On publication the classroom allocation becomes legally authorised."),
    ("bi-gear", "التنفيذ", "Execution",
     "تصدر الأوامر المالية والحوالات، وتنفّذ الجهات الحكومية مشاريعها وتصرف نفقاتها ضمن المخصصات المعتمدة ووفق التشريعات المالية.",
     "Financial orders are issued and entities carry out projects and spend within the approved allocations and financial regulations.",
     "تُطرح عطاءات البناء ويبدأ التنفيذ، وتُصرف الدفعات وفق مراحل الإنجاز.",
     "Construction is tendered and payments are made as work progresses."),
    ("bi-graph-up-arrow", "المتابعة والرقابة", "Monitoring and oversight",
     "تتابع الدائرة الأداء وتقيس المؤشرات خلال السنة، وتُعدّ الحسابات الختامية بعد انتهائها لتبيّن الأرقام الفعلية لما حُصّل وأُنفق، وتخضع للرقابة البرلمانية وديوان المحاسبة.",
     "Performance and indicators are monitored during the year; final accounts show actual receipts and spending and are subject to parliamentary and Audit Bureau oversight.",
     "تقيس المتابعة ما إذا افتُتحت الغرفة الصفية في موعدها وانخفض الاكتظاظ.",
     "Monitoring checks whether the classroom opened on time and crowding fell."),
]

GLOSSARY = [
    ("bi-journal-text", "الموازنة العامة", "General Budget", "خطة مالية لسنة واحدة تتضمن تقديرات إيرادات الدولة ونفقاتها، وتصدر بقانون.", "A one-year financial plan of state revenues and expenditures, enacted by law."),
    ("bi-arrow-repeat", "النفقات الجارية", "Current expenditure", "نفقات متكررة لتسيير عمل الحكومة، كالرواتب والتقاعد والفوائد والدعم وشراء السلع والخدمات.", "Recurring costs of running government: salaries, pensions, interest, subsidies, goods and services."),
    ("bi-building-up", "النفقات الرأسمالية", "Capital expenditure", "إنفاق على مشاريع وأصول طويلة الأجل كالطرق والمدارس والمستشفيات والأجهزة.", "Spending on long-lived projects and assets such as roads, schools, hospitals and equipment."),
    ("bi-receipt", "الإيرادات الضريبية", "Tax revenue", "ما تحصّله الخزينة من ضرائب الدخل والمبيعات والرسوم الجمركية وغيرها.", "Income tax, sales tax, customs duties and other taxes collected by the Treasury."),
    ("bi-coin", "الإيرادات غير الضريبية", "Non-tax revenue", "إيرادات مقابل خدمات أو من أملاك الدولة، مثل الرسوم والأرباح المحوّلة والغرامات.", "Revenue from services or state property, such as fees, transferred profits and fines."),
    ("bi-globe2", "المنح الخارجية", "Foreign grants", "مساعدات لا تُردّ تقدّمها دول أو مؤسسات دولية. أما القروض فتُسجّل ضمن التمويل لا الإيرادات.", "Non-repayable aid from countries or institutions. Loans are recorded as financing, not revenue."),
    ("bi-graph-down-arrow", "العجز المالي", "Fiscal deficit", "الفرق بين النفقات العامة والإيرادات العامة في سنة واحدة، ويُعرض قبل المنح وبعدها.", "The gap between public spending and revenue in one year, shown before and after grants."),
    ("bi-credit-card", "الدين العام وخدمته", "Public debt and debt service", "الدين العام هو رصيد ما على الحكومة من قروض في تاريخ محدد. وخدمة الدين هي أقساط الأصل مضافاً إليها الفوائد خلال فترة معينة؛ فلو سدّدت 105 دنانير منها 100 أصل و5 فوائد، ينخفض الدين بمقدار 100 فقط، والفوائد هي كلفة الاقتراض.", "Public debt is the outstanding balance at a given date. Debt service is principal plus interest due in a period: paying 105 JOD with 100 principal and 5 interest reduces the debt by only 100; the interest is the cost of borrowing."),
    ("bi-diagram-3", "التصنيف الوظيفي", "Functional classification", "تبويب النفقات حسب الغرض منها (تعليم، صحة، دفاع…) وفق المعايير الدولية COFOG، بغض النظر عن الجهة المنفِّذة.", "Spending grouped by purpose (education, health, defence…) under the international COFOG standard, regardless of the spending body."),
    ("bi-calendar-range", "فعلي ومعاد تقديره ومقدّر وتأشيري", "Actual, re-estimated, estimated, indicative", "الفعلي: ما حُصّل وأُنفق فعلاً. المعاد تقديره: توقع محدّث للسنة الجارية. المقدّر: أرقام سنة الموازنة المعتمدة. التأشيري: توقعات السنتين التاليتين.", "Actual: what was collected and spent. Re-estimated: updated forecast for the current year. Estimated: the budget year's figures. Indicative: projections for the next two years."),
]

METHOD = [
    ("bi-rulers", "كيف نقرأ الأرقام؟", "How to read the figures",
     "السنة المالية من 1 كانون الثاني إلى 31 كانون الأول، والمبالغ بالدينار الأردني وبالأسعار الجارية. تغطي اللوحات الوزارات والدوائر الحكومية (الباب الأول)، وتُعرض موازنات الوحدات الحكومية بشكل منفصل. تُحسب النسب من القيم الكاملة قبل التقريب، لذا قد لا يساوي مجموعها 100% تماماً.",
     "The fiscal year runs from 1 January to 31 December; amounts are in nominal Jordanian dinars. Dashboards cover ministries and departments (Part One); government units are shown separately. Shares use unrounded values, so totals may not add exactly to 100%."),
    ("bi-layers", "المشروع والقانون والفعلي", "Draft, law and actual",
     "مشروع القانون هو ما تقترحه الحكومة، والقانون هو المخصصات المعتمدة بعد إقرار مجلس الأمة. وخلال السنة تُنشر أرقام معاد تقديرها، وبعد انتهائها تُنشر الأرقام الفعلية. تعرض المنصة لكل سنة أحدث رقم متاح وفق الترتيب: فعلي ثم معاد تقديره ثم مقدّر ثم تأشيري، مع بيان نوع كل رقم.",
     "The draft is the government's proposal; the law holds the allocations approved by Parliament. Re-estimates appear during the year and actuals after it ends. The platform shows the latest available figure for each year — actual, then re-estimated, estimated, indicative — and labels its type."),
    ("bi-shield-check", "مصدر البيانات والتحقق", "Data source and verification",
     "تُستخرج الأرقام آلياً من الجداول الرئيسية لقوانين ومشاريع قوانين الموازنة العامة المنشورة على موقع الدائرة، ويُتحقق من اتساقها (مجموع الفصول يساوي إجمالي النفقات، والإيرادات تساوي المحلية مضافاً إليها المنح). لا يُدخل أي رقم يدوياً.",
     "Figures are extracted automatically from the main tables of the published budget laws and drafts, and checked for consistency (chapters sum to total spending; revenue equals domestic revenue plus grants). No figure is typed in by hand."),
]

REFERENCES = [
    ("bi-file-earmark-pdf", "مواد مشروع قانون الموازنة العامة 2027", "2027 draft budget law — articles", f"{GBD}/Uploads/Files/gbd/draft-min/2027/ar/1.pdf"),
    ("bi-table", "الجداول الرئيسية لمشروع قانون الموازنة 2027", "2027 draft — main tables", f"{GBD}/Uploads/Files/gbd/draft-min/2027/ar/2.pdf?v=2"),
    ("bi-person-heart", "دليل المواطن لمشروع قانون الموازنة 2027", "Citizen's guide to the 2027 draft", f"{GBD}/Uploads/Files/issues/citizen-guide/ar/citizen-guide-2027.pdf?v=2"),
    ("bi-arrow-repeat", "دليل دورة الموازنة العامة", "Budget cycle guide", "https://gbd.gov.jo/Uploads/Files/manuals/budget-cycle-guide-2025.pdf?v=1"),
    ("bi-journal-bookmark", "قانون تنظيم الموازنة العامة", "Organic Budget Law", f"{GBD}/uploads/files/legislation/ar/organic-budget-law-2023-13-2021.pdf"),
    ("bi-bank", "الدستور الأردني — المادتان 112 و113", "Constitution of Jordan — articles 112–113", "https://senate.jo/EBV4.0/Root_Storage/AR/EB_Info_Page/%D8%A7%D9%84%D8%AF%D8%B3%D8%AA%D9%88%D8%B1_%D8%A7%D9%84%D8%A7%D8%B1%D8%AF%D9%86%D9%8A.pdf#page=73"),
    ("bi-cash-coin", "وزارة المالية — نشرة الدين العام", "Ministry of Finance — public debt bulletin", "https://mof.gov.jo/ebv4.0/root_storage/ar/eb_list_page/arabic_aug__compressed.pdf#page=26"),
]


# additional dictionary terms (formal definitions drawn from the budget-law structure and GBD publications)
GLOSSARY_MORE = [
    ("process", "bi-bank2", "قانون الموازنة العامة", "General Budget Law",
     "القانون الذي يقرّه مجلس الأمة ويصدر بإرادة ملكية، ويجيز للحكومة تحصيل الإيرادات وإنفاق المخصصات خلال السنة المالية.",
     "The law passed by Parliament and endorsed by Royal Decree that authorises the government to collect revenue and spend appropriations during the fiscal year."),
    ("process", "bi-diagram-2", "قانون موازنات الوحدات الحكومية", "Government Units Budget Law",
     "قانون مستقل يضم موازنات المؤسسات والهيئات المستقلة مالياً وإدارياً، ويُعدّ بالتوازي مع قانون الموازنة العامة.",
     "A separate law covering the budgets of financially and administratively independent institutions, prepared in parallel with the General Budget Law."),
    ("basics", "bi-calendar3", "السنة المالية", "Fiscal year",
     "الفترة التي تُنفّذ خلالها الموازنة، وتبدأ في الأردن في الأول من كانون الثاني وتنتهي في الحادي والثلاثين من كانون الأول.",
     "The period in which the budget is executed; in Jordan it runs from 1 January to 31 December."),
    ("process", "bi-folder2-open", "الفصل", "Chapter",
     "الوحدة الأساسية في قانون الموازنة، ويمثّل وزارة أو دائرة حكومية برقم خاص تُدرج تحته مخصصاتها.",
     "The basic unit of the budget law: a ministry or department with its own number, under which its appropriations are listed."),
    ("process", "bi-kanban", "البرنامج", "Programme",
     "مجموعة من الأنشطة والمشاريع داخل الفصل تخدم هدفاً محدداً، ويُربط بها مؤشرات أداء قابلة للقياس.",
     "A group of activities and projects within a chapter that serves a defined objective and is linked to measurable performance indicators."),
    ("process", "bi-bullseye", "الموازنة الموجهة بالنتائج", "Results-oriented budgeting",
     "منهجية تربط المخصصات بالأهداف والنتائج المتوقعة ومؤشرات الأداء، بدلاً من الاكتفاء ببنود الإنفاق.",
     "An approach that links appropriations to objectives, expected results and performance indicators rather than to spending lines alone."),
    ("process", "bi-speedometer2", "مؤشرات الأداء", "Performance indicators",
     "مقاييس كمية تُظهر مدى تحقيق البرنامج لأهدافه، مثل نسبة الالتحاق بالتعليم أو عدد المستفيدين من خدمة ما.",
     "Quantitative measures showing how far a programme meets its objectives, such as an enrolment rate or the number of beneficiaries of a service."),
    ("process", "bi-diagram-3-fill", "التصنيف الاقتصادي", "Economic classification",
     "تبويب النفقات حسب طبيعتها الاقتصادية: تعويضات العاملين، والسلع والخدمات، والفوائد، والإعانات، والمنافع الاجتماعية، والأصول غير المالية.",
     "Grouping expenditure by economic nature: compensation of employees, goods and services, interest, subsidies, social benefits and non-financial assets."),
    ("process", "bi-envelope-paper", "بلاغ إعداد الموازنة", "Budget call circular",
     "تعميم يصدره رئيس الوزراء في بداية دورة الإعداد، يحدد أولويات الحكومة وسقوف الإنفاق والتعليمات التي تلتزم بها الجهات في إعداد موازناتها.",
     "A circular issued by the Prime Minister at the start of the preparation cycle setting government priorities, spending ceilings and the instructions agencies follow."),
    ("process", "bi-bar-chart-steps", "سقوف الإنفاق", "Expenditure ceilings",
     "الحد الأعلى للمخصصات المسموح بها لكل جهة حكومية، ويُحدَّد وفق الإطار المالي متوسط المدى.",
     "The maximum appropriation allowed for each government agency, set according to the medium-term fiscal framework."),
    ("basics", "bi-calendar2-range", "الإطار المالي متوسط المدى", "Medium-term fiscal framework",
     "تقديرات للإيرادات والنفقات والعجز لثلاث سنوات قادمة، تُبنى عليها السقوف وتضمن استدامة المالية العامة.",
     "Revenue, expenditure and deficit projections for the next three years, used to set ceilings and keep public finances sustainable."),
    ("revenue", "bi-house-check", "الإيرادات المحلية", "Domestic revenue",
     "مجموع الإيرادات الضريبية وغير الضريبية التي تُحصَّل داخل المملكة، دون المنح الخارجية.",
     "Total tax and non-tax revenue collected inside the Kingdom, excluding foreign grants."),
    ("revenue", "bi-percent", "ضريبة المبيعات العامة", "General sales tax",
     "ضريبة تُفرض على السلع والخدمات عند بيعها، وهي من أكبر مصادر الإيرادات الضريبية في الأردن.",
     "A tax levied on goods and services when sold, and one of the largest sources of tax revenue in Jordan."),
    ("deficit", "bi-dash-circle", "العجز قبل المنح وبعدها", "Deficit before and after grants",
     "العجز قبل المنح يقيس الفجوة اعتماداً على الإيرادات المحلية وحدها، والعجز بعد المنح يأخذ المنح الخارجية في الحسبان.",
     "The deficit before grants measures the gap using domestic revenue only; the deficit after grants takes foreign grants into account."),
    ("deficit", "bi-pie-chart", "الناتج المحلي الإجمالي", "Gross domestic product (GDP)",
     "القيمة السوقية للسلع والخدمات المنتجة في المملكة خلال سنة، ويُستخدم مرجعاً لقياس العجز والدين كنسبة مئوية.",
     "The market value of goods and services produced in the Kingdom in a year; used as the reference for expressing deficit and debt as a percentage."),
    ("deficit", "bi-arrow-left-right", "التمويل", "Financing",
     "الطريقة التي يُغطّى بها العجز وتُسدَّد بها أقساط الدين، من قروض داخلية وخارجية وإصدار سندات.",
     "How the deficit is covered and debt instalments are repaid: domestic and external loans and bond issues."),
    ("expenditure", "bi-hand-thumbs-up", "الدعم والإعانات", "Subsidies and transfers",
     "مبالغ تقدّمها الحكومة لدعم سلع أو خدمات أو فئات معيّنة، كدعم الخبز والمعونة الوطنية.",
     "Amounts the government provides to support particular goods, services or groups, such as bread support and the National Aid Fund."),
    ("expenditure", "bi-people", "تعويضات العاملين", "Compensation of employees",
     "الرواتب والأجور والعلاوات والمساهمات الاجتماعية المدفوعة لموظفي القطاع العام.",
     "Salaries, wages, allowances and social contributions paid to public-sector employees."),
]


class Command(BaseCommand):
    help = "إنشاء المحتوى التثقيفي لموازنة المواطن"

    def add_arguments(self, parser):
        parser.add_argument("--reset", action="store_true")

    def handle(self, *a, **o):
        if o["reset"]:
            Explainer.objects.all().delete()
        n = 0

        def mk(**kw):
            nonlocal n
            _, created = Explainer.objects.get_or_create(kind=kw["kind"], title_ar=kw["title_ar"], defaults=kw)
            n += created

        for i, (ic, code, ar, en, qa, qe, ba, be) in enumerate(DAILY):
            mk(kind="daily", icon=ic, func_code=code, title_ar=ar, title_en=en, question_ar=qa, question_en=qe,
               body_ar=ba, body_en=be, order=i)
        for i, (ic, ar, en, ba, be, xa, xe) in enumerate(STAGES):
            mk(kind="stage", icon=ic, title_ar=ar, title_en=en, body_ar=ba, body_en=be, example_ar=xa, example_en=xe,
               order=i, url="https://gbd.gov.jo/Uploads/Files/manuals/budget-cycle-guide-2025.pdf?v=1")
        TOPIC = {"الموازنة العامة": "basics", "النفقات الجارية": "expenditure", "النفقات الرأسمالية": "expenditure",
                 "الإيرادات الضريبية": "revenue", "الإيرادات غير الضريبية": "revenue", "المنح الخارجية": "revenue",
                 "العجز المالي": "deficit", "الدين العام وخدمته": "deficit", "التصنيف الوظيفي": "process",
                 "فعلي ومعاد تقديره ومقدّر وتأشيري": "basics"}
        for i, (ic, ar, en, ba, be) in enumerate(GLOSSARY):
            mk(kind="glossary", icon=ic, title_ar=ar, title_en=en, body_ar=ba, body_en=be, order=i, topic=TOPIC.get(ar, ""))
        for i, (tp, ic, ar, en, ba, be) in enumerate(GLOSSARY_MORE):
            mk(kind="glossary", icon=ic, title_ar=ar, title_en=en, body_ar=ba, body_en=be, order=len(GLOSSARY) + i, topic=tp)
        for ar, tp in TOPIC.items():  # topic for rows created before the field existed
            Explainer.objects.filter(kind="glossary", title_ar=ar, topic="").update(topic=tp)
        for i, (ic, ar, en, ba, be) in enumerate(METHOD):
            mk(kind="method", icon=ic, title_ar=ar, title_en=en, body_ar=ba, body_en=be, order=i)
        for i, (ic, ar, en, u) in enumerate(REFERENCES):
            mk(kind="reference", icon=ic, title_ar=ar, title_en=en, url=u, order=i)
        self.stdout.write(self.style.SUCCESS(f"explainers created: {n}"))
