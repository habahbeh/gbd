"""English names for government bodies that were imported with Arabic names only."""
from django.db import migrations

EN = {
'0303': 'Government Procurement Department', '0350': 'Ombudsman Bureau', '0380': 'Ministry of Parliamentary Affairs',
'0501': 'Ministry of Public Sector Development', '0701': 'Ministry of Political Development',
'1004': 'Ministry of Interior / Civil Defence', '1005': 'Ministry of Interior / Gendarmerie Forces',
'1505': 'Ministry of Finance / General Supplies Department', '2002': 'Ministry of Energy and Mineral Resources / Natural Resources Authority',
'2103': 'Ministry of Public Works and Housing / Government Buildings Department', '2903': 'Employment, Vocational and Technical Education and Training Fund',
'3002': 'Prime Ministry / Press and Publications Department', '3004': 'Ministry of Culture / Jordan Media Centre',
'3102': 'Ministry of Transport / Civil Aviation Authority', '3103': 'Ministry of Transport / Meteorological Department',
'3202': 'National Information Technology Centre', '8103': 'Ports Corporation', '8104': 'Aqaba Railway Corporation',
'8106': 'Jordan Investment Corporation', '8107': 'Free Zones Company', '8110': 'Vocational Training Corporation',
'8111': 'Ministry of Awqaf, Islamic Affairs and Holy Places', '8116': 'Jordan Academy of Arabic', '8117': 'Institute of Public Administration',
'8118': 'Kidney Failure Fund', '8119': 'Ministry of Education / Education Tax', '8120': 'National Aid Fund',
'8121': 'Investment Promotion Corporation', '8124': 'Jordan Standards and Metrology Organization', '8126': 'Telecommunications Regulatory Commission',
'8128': 'Jordan Cooperative Corporation', '8131': 'Land Transport Regulatory Commission', '8132': 'Electricity Regulatory Commission',
'8133': 'Jordan Atomic Energy Commission', '8134': 'Higher Council for Youth', '8135': 'Awqaf Funds Development Corporation',
'8136': 'Jordan Maritime Commission', '8137': 'Higher Media Council', '8138': 'National Fund for Supporting Youth and Sports Movement',
'8139': 'Audio-Visual Media Commission', '8140': 'National Information Technology Centre', '8141': 'Jordan Food and Drug Administration',
'8142': 'Insurance Commission', '8143': 'Jordan Securities Commission', '8145': 'Jordan Investment Environment Development Commission',
'8146': 'Jordan Enterprise Development Corporation', '8147': 'Social Solidarity Coordination Commission', '8148': 'Jordan Nuclear Regulatory Commission',
'8150': 'Anti-Corruption Commission', '8151': 'Civil Aviation Regulatory Commission', '8152': 'Higher Health Council',
'8153': 'General Iftaa Department', '8163': 'Higher Education Accreditation and Quality Assurance Commission',
'8164': 'Development and Free Zones Commission', '8165': 'The Jordan Museum', '8167': 'Council for Regulating Dealings in Foreign Exchanges',
'8168': 'Economic and Social Council', '8170': 'Prince Hamzah Hospital', '8171': 'Jordan Development Zones Company',
'8174': 'Scientific Research Support Fund', '8175': 'Higher Council for the Rights of Persons with Disabilities',
'8177': 'Employment, Vocational and Technical Education and Training Fund', '8178': 'Jordan Medical Council', '8179': 'Jordan Investment Commission',
'8180': 'Energy and Minerals Regulatory Commission', '8181': 'Media Commission', '8182': 'Integrity and Anti-Corruption Commission',
}
EN["2503"] = "Ministry of Education and Human Resource Development"
EN["2804"] = "Royal Academy for Inclusive Education of Persons with Disabilities"
EN["3802"] = "Jordan Academy of Public Administration"
FIX = ("2503", "2804", "3802", "8148")  # imported with Arabic text in the English field


def fill(apps, schema_editor):
    Chapter = apps.get_model("budget", "Chapter")
    for code, en in EN.items():
        Chapter.objects.filter(code=code, name_en="").update(name_en=en)
    for code in FIX:
        Chapter.objects.filter(code=code).update(name_en=EN[code])


class Migration(migrations.Migration):
    dependencies = [("budget", "0001_initial")]
    operations = [migrations.RunPython(fill, migrations.RunPython.noop)]
