"""Cross-check figures published on jordanbudget.com against the portal database
(which is parsed from the official GBD main-tables PDFs).
Usage: python manage.py shell < tools/crosscheck_jordanbudget.py"""
import json
from budget.models import BudgetFact, BudgetSource

B = json.load(open("data/jordanbudget_budgets.json", encoding="utf-8"))
A = json.load(open("data/jordanbudget_additional.json", encoding="utf-8"))
SUM = {"exp": "total_exp", "rev": "total_revenue", "gap": "deficit_after", "current": "current_exp",
       "capital": "capital_exp", "tax": "tax_revenue", "other": "nontax_revenue", "grants": "grants"}
INCOME = ["111", "113", "114", "115", "117", "121", "141", "142", "143", "145"]


def src(year):
    return BudgetSource.objects.filter(budget_year=year, is_active=True).order_by("-kind").first() if year != 2027 \
        else BudgetSource.objects.get(budget_year=2027, kind="draft")


def val(s, table, key, fy, vt, measure=None):
    q = BudgetFact.objects.filter(source=s, table=table, item_key=key, fiscal_year=fy, value_type=vt)
    if measure:
        q = q.filter(measure=measure)
    f = q.first()
    return float(f.amount) if f else None


rows, bad = 0, []


def chk(label, theirs, ours):
    global rows
    rows += 1
    if ours is None or abs(abs(theirs) - abs(ours)) > 1000.5:
        bad.append((label, theirs, ours))


for y, d in B.items():
    y = int(y)
    s = BudgetSource.objects.get(budget_year=y, kind="draft" if y == 2027 else "law")
    for k, key in SUM.items():
        chk(f"{y} {k}", d[k], val(s, "summary", key, y, "estimate"))
    for code, v in zip(INCOME, d["income"]):
        chk(f"{y} rev {code}", v, val(s, "revenue", code, y, "estimate"))
    for i, (cur, cap, tot) in enumerate(d["sectors"]):
        code = str(701 + i)
        for m, v in (("current", cur), ("capital", cap), ("total", tot)):
            q = BudgetFact.objects.filter(source=s, table="functional", parent_key=code, fiscal_year=y,
                                          value_type="estimate", measure=m)
            chk(f"{y} func {code} {m}", v, float(sum(f.amount for f in q)) if q.exists() else None)
    for code, cur, cap in d["groups"]:
        for m, v in (("current", cur), ("capital", cap)):
            if v:
                chk(f"{y} grp {code} {m}", v, val(s, "functional", str(code), y, "estimate", m))
s27 = BudgetSource.objects.get(budget_year=2027, kind="draft")
for stage, fy, vt in (("actual", 2025, "actual"), ("revised", 2026, "reestimate")):
    for k, key in SUM.items():
        chk(f"{fy} {vt} {k}", A[stage][k], val(s27, "summary", key, fy, vt))
print("checked", rows, "mismatches", len(bad))
for b in bad:
    print(b)
