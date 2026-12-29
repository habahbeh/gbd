from django.urls import path

from . import views

app_name = "budget"

urlpatterns = [
    path("", views.hub, name="hub"),
    path("overview", views.overview, name="overview"),
    path("revenue", views.revenue, name="revenue"),
    path("expenditure", views.expenditure, name="expenditure"),
    path("entities", views.entities, name="entities"),
    path("entity/<str:code>", views.chapter, name="chapter"),
    path("governorates", views.governorates, name="governorates"),
    path("compare", views.compare, name="compare"),
    path("analytics", views.analytics, name="analytics"),
    path("explorer", views.explorer, name="explorer"),
    path("builder", views.builder, name="builder"),
    path("simulator", views.simulator, name="simulator"),
    path("tax-calculator", views.tax_calculator, name="tax_calculator"),
    path("capital-map", views.capital_map, name="capital_map"),
    path("ask", views.ask, name="ask"),
    path("citizen", views.citizen, name="citizen"),
    path("glossary", views.glossary, name="glossary"),
    path("open-data", views.open_data, name="open_data"),
]
