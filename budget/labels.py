"""Fixed labels (Arabic / English) for budget items that have no code of their own."""

SUMMARY = {
    "domestic_revenue": ("الإيرادات المحلية", "Domestic revenues"),
    "tax_revenue": ("الإيرادات الضريبية", "Tax revenues"),
    "nontax_revenue": ("الإيرادات غير الضريبية", "Non-tax revenues"),
    "grants": ("المنح الخارجية", "Foreign grants"),
    "total_revenue": ("الإيرادات العامة", "Total public revenues"),
    "current_exp": ("النفقات الجارية", "Current expenditures"),
    "civil": ("الجهاز المدني", "Civil apparatus"),
    "military": ("الجهاز العسكري", "Military apparatus"),
    "security": ("جهاز الأمن والسلامة العامة", "Security & public safety"),
    "other_exp": ("النفقات الأخرى", "Other expenditures"),
    "pensions": ("التقاعد والتعويضات", "Pensions & compensations"),
    "interest": ("فوائد الدين العام", "Public debt interest"),
    "subsidies": ("دعم السلع", "Commodity subsidies"),
    "gu_support": ("دعم الوحدات الحكومية", "Support to government units"),
    "medical": ("المعالجات والإعفاءات الطبية", "Medical treatment & exemptions"),
    "cancer": ("تأمين معالجة مرضى السرطان", "Cancer patients treatment insurance"),
    "universities": ("دعم الجامعات الأردنية الحكومية", "Support to public universities"),
    "cash_aid": ("المعونة النقدية المتكررة", "Recurring cash assistance"),
    "arrears": ("تسديد التزامات سابقة", "Settlement of previous obligations"),
    "capital_exp": ("النفقات الرأسمالية", "Capital expenditures"),
    "total_exp": ("النفقات العامة", "Total public expenditures"),
    "deficit_after": ("العجز/الوفر بعد المنح", "Deficit/surplus after grants"),
    "deficit_after_gdp": ("نسبة العجز بعد المنح للناتج المحلي", "Deficit after grants (% of GDP)"),
    "deficit_before": ("العجز/الوفر قبل المنح", "Deficit/surplus before grants"),
    "deficit_before_gdp": ("نسبة العجز قبل المنح للناتج المحلي", "Deficit before grants (% of GDP)"),
    "fin_src_total": ("مجموع مصادر التمويل", "Total financing sources"),
    "fin_use_total": ("مجموع استخدامات التمويل", "Total financing uses"),
}

FINANCING_EN = {
    "القروض الخارجية لتمويل مشاريع رأسمالية": "External loans for capital projects",
    "قروض مؤسسات دولية لدعم الموازنة": "International institutions' budget-support loans",
    "قروض وسندات اخرى بعملات اجنبية": "Other loans & bonds in foreign currencies",
    "إصدار سندات محلية بالدولار": "Domestic USD bond issuance",
    "القروض الداخلية": "Domestic borrowing",
    "تسديد عجز الموازنة": "Financing the budget deficit",
    "اطفاءات الدين الداخلي": "Domestic debt amortization",
    "تسديد أقساط القروض الخارجية المستحقة": "External loan installments due",
    "تسديد مستحقات شركة الصكوك الاسلامية": "Islamic Sukuk company dues",
    "سلف وزارة المالية لسلطة المياه": "MoF advances to the Water Authority",
    "اطفاء سندات محلية بالدولار": "Domestic USD bond redemption",
    "اطفاء قروض وسندات اخرى بعملات اجنبية": "Redemption of other foreign-currency loans & bonds",
}

REVENUE_EN = {
    "111": "Taxes on income & profits",
    "113": "Taxes on property",
    "114": "Taxes on goods & services",
    "115": "Taxes on international trade & transactions",
    "116": "Other taxes",
    "117": "Taxes on grants",
    "121": "Pension contributions",
    "131": "Foreign grants",
    "141": "Property income",
    "142": "Sales of goods & services",
    "143": "Fines, penalties & forfeits",
    "145": "Miscellaneous revenues",
}

ECON_EN = {
    "211": "Wages, salaries & allowances",
    "212": "Social security contributions",
    "221": "Use of goods & services",
    "241": "External interest",
    "242": "Domestic interest",
    "251": "Subsidies to non-financial public corporations",
    "253": "Commodity subsidies",
    "254": "Governorate councils operations",
    "263": "Grants to government units",
    "271": "Pensions & compensations",
    "272": "Social assistance",
    "282": "Miscellaneous other expenses",
    "311": "Fixed assets",
}

FUNCTION_SECTIONS = {
    "701": ("الخدمات العمومية العامة", "General public services", "bi-bank"),
    "702": ("الدفاع", "Defense", "bi-shield-shaded"),
    "703": ("النظام العام وشؤون السلامة العامة", "Public order & safety", "bi-shield-check"),
    "704": ("الشؤون الاقتصادية", "Economic affairs", "bi-graph-up-arrow"),
    "705": ("حماية البيئة", "Environmental protection", "bi-tree"),
    "706": ("الإسكان ومرافق المجتمع", "Housing & community amenities", "bi-house-door"),
    "707": ("الصحة", "Health", "bi-heart-pulse"),
    "708": ("الشؤون الدينية والثقافية والترفيهية", "Recreation, culture & religion", "bi-book"),
    "709": ("التعليم", "Education", "bi-mortarboard"),
    "710": ("الحماية الاجتماعية", "Social protection", "bi-people"),
}

GOVERNORATES = {
    # key: (arabic, english, name in the geojson map)
    "amman": ("العاصمة", "Amman", "Amman"),
    "irbid": ("إربد", "Irbid", "Irbid"),
    "zarqa": ("الزرقاء", "Zarqa", "Zarqa"),
    "balqa": ("البلقاء", "Balqa", "Balqa"),
    "mafraq": ("المفرق", "Mafraq", "Mafraq"),
    "jerash": ("جرش", "Jerash", "Jerash"),
    "ajloun": ("عجلون", "Ajloun", "Ajloun"),
    "madaba": ("مادبا", "Madaba", "Madaba"),
    "karak": ("الكرك", "Karak", "Karak"),
    "tafilah": ("الطفيلة", "Tafilah", "Tafilah"),
    "maan": ("معان", "Ma'an", "Ma'an"),
    "aqaba": ("العقبة", "Aqaba", "Aqaba"),
}

SECTORS = [
    # code, arabic, english, icon, color
    ("01", "قطاع الإدارة العامة", "Public Administration", "bi-building", "#1b2a4a"),
    ("02", "قطاع الدفاع والأمن", "Defense & Security", "bi-shield-shaded", "#3d4f7a"),
    ("03", "قطاع القضاء والشؤون الدينية", "Judiciary & Religious Affairs", "bi-bank2", "#6b5b95"),
    ("04", "قطاع الإدارة المالية والتخطيط", "Financial Administration & Planning", "bi-cash-coin", "#0f7c7a"),
    ("05", "قطاع السياحة وتعزيز البيئة الاستثمارية والتنمية الصناعية", "Tourism, Investment & Industry", "bi-briefcase", "#c9a13b"),
    ("06", "قطاع البنية التحتية والتنمية المحلية", "Infrastructure & Local Development", "bi-signpost-split", "#d0763a"),
    ("07", "قطاع التنمية الزراعية والثروة الطبيعية", "Agriculture, Water & Energy", "bi-droplet-half", "#3c8d5a"),
    ("08", "قطاع الصحة والتنمية الاجتماعية", "Health & Social Development", "bi-heart-pulse", "#b5443d"),
    ("09", "قطاع التعليم وتنمية الموارد البشرية", "Education & Human Resources", "bi-mortarboard", "#2f7fb5"),
    ("10", "قطاع الثقافة والشباب والإعلام والإقتصاد الرقمي", "Culture, Youth, Media & Digital Economy", "bi-broadcast", "#8a5a9e"),
]

VALUE_TYPE_EN = {"actual": "Actual", "estimate": "Estimated", "reestimate": "Re-estimated", "indicative": "Indicative"}
VALUE_TYPE_AR = {"actual": "فعلي", "estimate": "مقدر", "reestimate": "إعادة تقدير", "indicative": "تأشيري"}
