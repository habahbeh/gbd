from django.urls import path

from . import api

urlpatterns = [
    path("summary", api.summary, name="api_summary"),
    path("kpis", api.kpis, name="api_kpis"),
    path("revenue", api.revenue, name="api_revenue"),
    path("expenditure", api.expenditure, name="api_expenditure"),
    path("sectors", api.sectors, name="api_sectors"),
    path("functional", api.functional, name="api_functional"),
    path("economic", api.economic, name="api_economic"),
    path("governorates", api.governorates, name="api_governorates"),
    path("financing", api.financing, name="api_financing"),
    path("explorer", api.explorer, name="api_explorer"),
    path("reference", api.reference, name="api_reference"),
    path("tax", api.tax, name="api_tax"),
    path("projects", api.projects, name="api_projects"),
    path("approved", api.approved, name="api_approved"),
    path("entity/<str:code>", api.entity, name="api_entity"),
    path("entities", api.entities, name="api_entities"),
    path("ask", api.ask, name="api_ask"),
    path("export.csv", api.export_csv, name="api_export_csv"),
    path("export.xlsx", api.export_xlsx, name="api_export_xlsx"),
]
