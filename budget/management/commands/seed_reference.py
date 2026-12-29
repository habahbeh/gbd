"""يُحمّل المؤشرات المرجعية (السكان، مؤشر الأسعار) وإعدادات حاسبة الضريبة.

كل رقم هنا منقول من مصدره الرسمي كما هو، مع رابط المصدر. لتحديثها لاحقاً: من لوحة الإدارة
(المؤشرات المرجعية / إعدادات حاسبة الضريبة) أو بتعديل هذا الملف وإعادة تشغيله.

    python manage.py seed_reference
"""
from decimal import Decimal

from django.core.management.base import BaseCommand

from budget.models import ReferenceValue, TaxBracket, TaxSetting
from budget.services import clear_cache

DOS_POP_URL = "https://dosweb.dos.gov.jo/population/population-2/"
DOS_AR = "دائرة الإحصاءات العامة — تقديرات السكان في نهاية العام (جدول 2.1)"
DOS_EN = "Department of Statistics — population estimates at end of year (Table 2.1)"
# Table 2.1 "Population of the Kingdom by Sex for Some Selected Years" (PopulationEstimates.xlsx, January 2026).
# 2015 uses the "Population End Of 2015" row (note 7), not the census-day figure.
POPULATION = {2014: 8804000, 2015: 9559000, 2016: 9798000, 2017: 10053000, 2018: 10309000, 2019: 10554000,
              2020: 10806000, 2021: 11057000, 2022: 11302000, 2023: 11516000, 2024: 11734000, 2025: 11937000}

# Table 2.2 "Estimated Population of the Kingdom by Governorate and Sex, at the End of year 2025".
GOV_AR = "دائرة الإحصاءات العامة — تقديرات السكان حسب المحافظة في نهاية 2025 (جدول 2.2)"
GOV_EN = "Department of Statistics — population by governorate, end of 2025 (Table 2.2)"
GOV_POP_2025 = {"amman": 5004600, "balqa": 614000, "zarqa": 1704500, "madaba": 236200, "irbid": 2210500, "mafraq": 686800,
                "jerash": 296000, "ajloun": 219900, "karak": 395400, "tafilah": 120300, "maan": 197900, "aqaba": 250900}

CPI_URL = "https://data.worldbank.org/indicator/FP.CPI.TOTL?locations=JO"
CPI_AR = "البنك الدولي — مؤشر أسعار المستهلك للأردن (2010 = 100)"
CPI_EN = "World Bank — Jordan consumer price index (2010 = 100)"
CPI = {2014: "117.4268", 2015: "116.3971", 2016: "115.4911", 2017: "119.3299", 2018: "124.6547", 2019: "125.6040",
       2020: "126.0226", 2021: "127.7190", 2022: "133.1205", 2023: "135.8958", 2024: "138.0112", 2025: "140.4491"}


class Command(BaseCommand):
    help = "تحميل السكان ومؤشر الأسعار وإعدادات حاسبة الضريبة"

    def handle(self, *args, **opts):
        n = 0
        for y, v in POPULATION.items():
            ReferenceValue.objects.update_or_create(series="population", key="", year=y, defaults=dict(
                value=Decimal(v), source_ar=DOS_AR, source_en=DOS_EN, source_url=DOS_POP_URL)); n += 1
        for k, v in GOV_POP_2025.items():
            ReferenceValue.objects.update_or_create(series="gov_population", key=k, year=2025, defaults=dict(
                value=Decimal(v), source_ar=GOV_AR, source_en=GOV_EN, source_url=DOS_POP_URL)); n += 1
        for y, v in CPI.items():
            ReferenceValue.objects.update_or_create(series="cpi", key="", year=y, defaults=dict(
                value=Decimal(v), source_ar=CPI_AR, source_en=CPI_EN, source_url=CPI_URL)); n += 1

        # Income tax for individuals — Law No. 34 of 2014 as amended by Law No. 38 of 2018 (tax periods 2019 onward).
        # Brackets/exemptions as summarised by PwC Worldwide Tax Summaries (reviewed July 2026); NOT yet verified
        # against the official text, so `verified` stays False until a department officer reviews it in the admin.
        if not TaxSetting.objects.exists():
            s = TaxSetting.objects.create(
                law_ref_ar="قانون ضريبة الدخل رقم 34 لسنة 2014 وتعديلاته بالقانون رقم 38 لسنة 2018 (الفترات الضريبية من 2019)",
                law_ref_en="Income Tax Law No. 34 of 2014 as amended by Law No. 38 of 2018 (tax periods from 2019)",
                personal_exemption=9000, dependants_exemption=9000, extra_exemption_per_person=1000,
                extra_exemption_children_cap=3000, family_exemption_cap=23000,
                national_contribution_threshold=200000, national_contribution_rate=1, sales_tax_rate=16,
                source_url="https://taxsummaries.pwc.com/jordan/individual/taxes-on-personal-income", verified=False)
            for i, (upper, rate) in enumerate([(5000, 5), (10000, 10), (15000, 15), (20000, 20), (1000000, 25), (None, 30)]):
                TaxBracket.objects.create(setting=s, upper=upper, rate=rate, order=i)
            n += 1
        clear_cache()
        self.stdout.write(self.style.SUCCESS(f"reference values loaded: {n}"))
