"""
قارئ ملفات "الجداول الرئيسية" لقانون/مشروع قانون الموازنة العامة.
Parser for the "Main Tables" PDF published with each (draft) General Budget Law.

The PDFs store Arabic in visual order, so every extracted line is reversed and
then re-normalised. Tables are found by their titles (not their numbers, which
change from year to year) and each row's trailing numbers are mapped onto the
column header (actual / estimate / re-estimate / indicative + year).

Output: a list of dicts that ``budget.importer`` saves as ``BudgetFact`` rows.
"""
from __future__ import annotations

import re
import unicodedata
from dataclasses import dataclass, field

from pypdf import PdfReader

NUM_RE = re.compile(r"^-?\d{1,3}(?:,\d{3})+$|^-?\d+$")
YEAR_RE = re.compile(r"(20\d\d)")
CODE_RE = re.compile(r"^(\d{3,4})(?:\s+(.*))?$")

ACTUAL, ESTIMATE, REESTIMATE, INDICATIVE = "actual", "estimate", "reestimate", "indicative"


# --------------------------------------------------------------------------- text
def _fix_line(line: str) -> str:
    """Reverse a visually-ordered line back to logical order."""
    rev = line[::-1]
    rev = re.sub(r"\d[\d,\.]*", lambda m: m.group(0)[::-1], rev)
    rev = rev.translate(str.maketrans("()", ")("))
    rev = unicodedata.normalize("NFKC", rev)
    # Older PDFs break the lam-alef ligature; repair the common results.
    rev = rev.replace("خالصة", "خلاصة").replace("االيرادات", "الايرادات")
    rev = rev.replace("اإليرادات", "الإيرادات").replace("األ", "الأ").replace("اإل", "الإ")
    rev = rev.replace("ھ", "ه")
    return rev.strip()


def norm(s: str) -> str:
    """Loose form used only for matching: drops alef/lam/hamza variants, tatweel and spaces."""
    s = unicodedata.normalize("NFKC", s)
    s = s.replace("ـ", "")
    s = re.sub(r"[اأإآلءئؤىة ه\s\*\(\)/\-|]", "", s)
    return s


def pdf_pages(path) -> list[list[str]]:
    reader = PdfReader(str(path))
    pages = []
    for p in reader.pages:
        try:
            raw = p.extract_text(extraction_mode="layout") or ""
        except Exception:  # pragma: no cover - damaged page
            raw = ""
        lines = []
        for ln in raw.split("\n"):
            ln = re.sub(r"[ \t]{2,}", " | ", ln.strip())
            if ln:
                lines.append(_fix_line(ln))
        pages.append(lines)
    return pages


# --------------------------------------------------------------------------- tables
@dataclass
class TableSpec:
    key: str
    must: tuple[str, ...]
    exclude: tuple[str, ...] = ()
    kind: str = "multi"  # multi = multi-year columns, func = current/capital/total, gov = governorates


SPECS = [
    TableSpec("summary", ("خلاصة الموازنة العامة للسنوات",), ("بالمليون",)),
    TableSpec("revenue", ("الإيرادات العامة للسنوات",), ("تفاصيل", "الوحدات")),
    TableSpec("exp_current", ("النفقات الجارية للسنوات",), ("التصنيف", "الجهاز المدني", "الوحدات")),
    TableSpec("exp_capital", ("النفقات الرأسمالية للسنوات",), ("التصنيف", "خلاصة", "المحافظات", "الوحدات", "الممولة")),
    TableSpec("exp_total", ("جمالي النفقات العامة للسنوات",), ("الوحدات",)),
    TableSpec("econ_current", ("التصنيف الاقتصادي للنفقات الجارية للسنوات",), ("الوحدات",)),
    TableSpec("econ_capital", ("التصنيف الاقتصادي للنفقات الرأسمالية للسنوات",), ("الوحدات",)),
    TableSpec("functional", ("التصنيف الوظيفي للنفقات العامة المقدرة", "للسنة المالية"), ("الوحدات",), "func"),
    TableSpec("governorate", ("النفقات الرأسمالية للمحافظات",), ("موزعة", "السقوف"), "gov"),
    TableSpec("gu_revenue", ("ايرادات الوحدات الحكومية للسنوات",), ()),
    TableSpec("gu_exp_total", ("جمالي النفقات للوحدات الحكومية للسنوات",), ()),
]

TYPE_WORDS = [
    ("إعادة تقدير", REESTIMATE),
    ("اعادة تقدير", REESTIMATE),
    ("فعلي", ACTUAL),
    ("تأشيري", INDICATIVE),
    ("تاشيري", INDICATIVE),
    ("مقدر", ESTIMATE),
]


def _title_matches(text: str, spec: TableSpec) -> bool:
    n = norm(text)
    return all(norm(m) in n for m in spec.must) and not any(norm(x) in n for x in spec.exclude)


def _split_tokens(line: str) -> list[str]:
    """Split on column gaps, then also on single spaces around numbers.

    Some rows are printed with narrow gaps, so a whole row can arrive as one
    piece; numbers are pulled out as their own tokens and consecutive words are
    joined back into a label.
    """
    out: list[str] = []
    for piece in line.split("|"):
        words = piece.split()
        buf: list[str] = []
        for w in words:
            if _to_number(w) is not None or re.fullmatch(r"-?%|%-", w):
                if buf:
                    out.append(" ".join(buf))
                    buf = []
                out.append(w)
            else:
                buf.append(w)
        if buf:
            out.append(" ".join(buf))
    return [t for t in out if t]


def _parse_types(line: str) -> list[str]:
    out, s = [], line
    pos = []
    for word, typ in TYPE_WORDS:
        for m in re.finditer(re.escape(word), s):
            pos.append((m.start(), typ, len(word)))
    pos.sort()
    taken = []
    for start, typ, ln in pos:  # drop "مقدر" inside "إعادة تقدير"
        if any(a <= start < a + l for a, _, l in taken):
            continue
        taken.append((start, typ, ln))
        out.append(typ)
    return out


def _parse_years(line: str) -> list[int]:
    digits = re.sub(r"[^\d]", " ", line)
    years = []
    for chunk in digits.split():
        if len(chunk) % 4 == 0 and len(chunk) >= 4:
            for i in range(0, len(chunk), 4):
                y = int(chunk[i : i + 4])
                if 2000 <= y <= 2100:
                    years.append(y)
    return years


def _to_number(tok: str):
    tok = tok.replace(" ", "")
    if not NUM_RE.match(tok):
        return None
    return int(tok.replace(",", ""))


def _row_values(tokens: list[str]):
    """Split a token list into (label tokens, trailing numeric values)."""
    vals = []
    i = len(tokens) - 1
    while i >= 0:
        v = _to_number(tokens[i])
        if v is None:
            break
        vals.append(v)
        i -= 1
    vals.reverse()
    return tokens[: i + 1], vals


def _label_code(label_tokens: list[str]):
    """Return (code, label, group) for a row's label tokens.

    ``group`` is text printed before the code (e.g. the economic group name
    "تعويضات العاملين" before item 211), kept as the parent label.
    """
    code, parts, pre = None, [], []
    for t in label_tokens:
        m = CODE_RE.match(t)
        if m and code is None:
            code = m.group(1)
            pre, parts = parts, []
            if m.group(2):
                parts.append(m.group(2))
            continue
        if re.fullmatch(r"\d{4}", t) and code is not None and len(code) == 3 and code in FUNC_SECTIONS:
            parts.append("§" + t)  # functional tables: section code + group code in one row
            continue
        if re.fullmatch(r"\d+", t):
            continue  # stray sub-codes are not part of the name
        parts.append(t)
    label = re.sub(r"\s+", " ", " ".join(parts)).strip(" -")
    group = re.sub(r"\s+", " ", " ".join(pre)).strip(" -")
    if code and code in FUNC_SECTIONS and group and not label.startswith("§"):
        label, group = group + " " + label, ""
    return code, label, group


FUNC_SECTIONS = {str(c) for c in range(701, 711)}  # COFOG sections 701–710

CONNECTOR_END = ("على", "و", "في", "من", "الى", "إلى", "عن", "/")


@dataclass
class Found:
    key: str
    spec: TableSpec
    page: int
    unit: int = 1
    columns: list[tuple[str, int]] = field(default_factory=list)
    rows: list[dict] = field(default_factory=list)


def _detect_unit(lines: list[str]) -> int:
    head = " ".join(lines[:6])
    if "بالألف" in head or "باألف" in head or "بالالف" in head or "بااللف" in head:
        return 1000
    if "بالمليون" in head:
        return 1_000_000
    return 1


def _find_columns(lines: list[str], budget_year: int):
    types, years = [], []
    for ln in lines[:10]:
        t = _parse_types(ln)
        if len(t) >= 2 and not types:
            types = t
        y = _parse_years(ln)
        if types and len(y) >= len(types) - 1 and not years and "للسنوات" not in ln:
            years = y
        if types and years:
            break
    if not types:
        return []
    if len(years) != len(types):
        # derive from budget year: actual(Y-2), estimate(Y-1), reestimate(Y-1), estimate(Y), ind(Y+1), ind(Y+2)
        if types == [ACTUAL, ESTIMATE, REESTIMATE, ESTIMATE, INDICATIVE, INDICATIVE]:
            years = [budget_year - 2, budget_year - 1, budget_year - 1, budget_year, budget_year + 1, budget_year + 2]
        elif types == [ESTIMATE, INDICATIVE, INDICATIVE]:
            years = [budget_year, budget_year + 1, budget_year + 2]
        else:
            return []
    return list(zip(types, years))


def parse_main_tables(path, budget_year: int) -> dict[str, Found]:
    pages = pdf_pages(path)
    found: dict[str, Found] = {}
    current: Found | None = None
    done_keys: set[str] = set()

    for pno, lines in enumerate(pages, start=1):
        head_txt = " ".join(lines[:4])
        is_table_head = any(w in head_txt for w in ("جدول رقم", "جــدول رقــم", "جـدول رقم", "جدول"))
        spec_here = None
        if is_table_head:
            for spec in SPECS:
                if _title_matches(head_txt, spec):
                    spec_here = spec
                    break
        if spec_here:
            if spec_here.key in found and spec_here.key not in done_keys and current and current.key == spec_here.key:
                pass  # continuation page of the same table
            elif spec_here.key in found:
                current = None
                continue  # second table with the same title (e.g. duplicate in millions)
            else:
                cols = []
                if spec_here.kind == "multi":
                    cols = _find_columns(lines, budget_year)
                elif spec_here.kind == "gov":
                    cols = _find_columns(lines, budget_year)
                elif spec_here.kind == "func":
                    cols = [("current", budget_year), ("capital", budget_year), ("total", budget_year)]
                if not cols:
                    current = None
                    continue
                current = Found(spec_here.key, spec_here, pno, _detect_unit(lines), cols)
                found[spec_here.key] = current
        elif is_table_head:
            if current:
                done_keys.add(current.key)
            current = None
            continue
        if not current:
            continue
        _consume_rows(current, lines)
    return found


def _consume_rows(tbl: Found, lines: list[str]):
    ncol = len(tbl.columns)
    section = getattr(tbl, "_section", None)
    for ln in lines:
        if "جدول" in ln or "بالدينار" in ln or "بالألف" in ln:
            continue
        if _parse_types(ln) and len(_parse_types(ln)) >= 2:
            continue
        toks = _split_tokens(ln)
        if not toks:
            continue
        if "الناتج" in ln and tbl.key == "summary":
            nums = [float(x) for x in re.findall(r"\d+\.\d+|\d+", ln.split("الإجمالي")[-1])]
            neg = "-%" in ln or "%-" in ln
            if len(nums) == ncol:
                tbl.rows.append(
                    {"code": None, "label": "نسبته الى الناتج المحلي الإجمالي",
                     "values": [-n if neg else n for n in nums], "ratio": True}
                )
            continue
        label_toks, vals = _row_values(toks)
        if len(vals) > ncol:
            # leading numbers belong to the label (e.g. codes); keep the last ncol
            extra = vals[: len(vals) - ncol]
            vals = vals[len(vals) - ncol :]
            label_toks = label_toks + [str(e) for e in extra]
        if len(vals) == ncol:
            code, label, group = _label_code(label_toks)
            if tbl.spec.kind == "func":
                section = _func_row(tbl, code, label, vals, section)
                continue
            if not label and not code:
                continue
            tbl.rows.append({"code": code, "label": label, "group": group, "values": [v * tbl.unit for v in vals]})
        elif not vals and tbl.rows:
            # continuation of the previous label, or a section header
            text = " ".join(toks)
            prev = tbl.rows[-1]
            if prev["label"].endswith(CONNECTOR_END) or text.startswith("و"):
                prev["label"] = (prev["label"] + " " + text).strip()
            else:
                tbl.rows.append({"code": None, "label": text, "values": None, "header": True})
        elif not vals:
            tbl.rows.append({"code": None, "label": " ".join(toks), "values": None, "header": True})
    tbl._section = section


def _func_row(tbl: Found, code, label, vals, section):
    """Functional classification: rows carry section(3-digit 70X) and/or group(4-digit 70XX) codes."""
    group_code, group_label = None, label
    m = re.search(r"§(\d{4}) (.+)$", label)
    if code and len(code) == 3:
        sec_label = label.split("§")[0].strip()
        section = {"code": code, "label": sec_label}
        if m:
            group_code, group_label = m.group(1), m.group(2)
    elif code and len(code) == 4:
        group_code = code
    if group_code and section:
        tbl.rows.append(
            {
                "code": group_code,
                "label": group_label.strip(),
                "parent": section["code"],
                "parent_label": section["label"],
                "values": vals,
            }
        )
    return section


# --------------------------------------------------------------------------- summary keys
SUMMARY_KEYS = [
    ("مجموع الإيرادات المحلية", "domestic_revenue"),
    ("الإيرادات المحلية", "domestic_revenue"),
    ("الإيرادات غير الضريبية", "nontax_revenue"),
    ("الإيرادات الضريبية", "tax_revenue"),
    ("المنح الخارجية", "grants"),
    ("مجموع الإيرادات العامة", "total_revenue"),
    ("الإيرادات العامة", "total_revenue"),
    ("النفقات الجارية", "current_exp"),
    ("الجهاز المدني", "civil"),
    ("الجهاز العسكري", "military"),
    ("جهاز الأمن والسلامة العامة", "security"),
    ("النفقات الأخرى", "other_exp"),
    ("التقاعد والتعويضات", "pensions"),
    ("فوائد الدين العام", "interest"),
    ("دعم السلع", "subsidies"),
    ("دعم الوحدات الحكومية", "gu_support"),
    ("المعالجات والإعفاءات الطبية", "medical"),
    ("تأمين معالجة مرضى السرطان", "cancer"),
    ("دعم الجامعات", "universities"),
    ("المعونة النقدية", "cash_aid"),
    ("تسديد التزامات سابقة", "arrears"),
    ("النفقات الرأسمالية", "capital_exp"),
    ("مجموع النفقات العامة", "total_exp"),
    ("النفقات العامة", "total_exp"),
    ("بعد المنح", "deficit_after"),
    ("قبل المنح", "deficit_before"),
]
SUMMARY_NORM = [(norm(a), k) for a, k in SUMMARY_KEYS]


def summary_key(label: str, prev_key: str | None, section: str) -> str | None:
    n = norm(label)
    if "نسبته" in label or "الناتج" in label:
        return f"{prev_key}_gdp" if prev_key in ("deficit_after", "deficit_before") else None
    if section != "budget":
        return None
    for a, k in SUMMARY_NORM:
        if n == a or (len(a) > 6 and n.startswith(a)):
            return k
    for a, k in SUMMARY_NORM:
        if a in n:
            return k
    return None


def to_records(found: dict[str, Found]) -> list[dict]:
    """Flatten parsed tables into BudgetFact-shaped dicts."""
    recs: list[dict] = []
    for key, tbl in found.items():
        if key == "summary":
            recs += _summary_records(tbl)
            continue
        order = 0
        econ_group = ""
        for row in tbl.rows:
            if row.get("header") or row["values"] is None:
                continue
            code, label = row["code"], row["label"]
            if key in ("revenue",):
                if not code:
                    continue  # totals are in the summary table
            elif key in ("exp_current", "exp_capital", "exp_total", "gu_revenue", "gu_exp_total"):
                if not code or len(code) != 4:
                    continue
            elif key in ("econ_current", "econ_capital"):
                if not code:
                    continue
                if row.get("group"):
                    econ_group = row["group"]
                row = dict(row, parent="", parent_label=econ_group)
            elif key == "governorate":
                if "مجموع" in label or "المجم" in label:
                    continue
                code = _gov_key(label)
                if not code:
                    continue
            order += 1
            for (vtype, year), val in zip(tbl.columns, row["values"]):
                rec = {
                    "table": key,
                    "item_key": code,
                    "item_name_ar": label,
                    "parent_key": row.get("parent") or "",
                    "parent_name_ar": row.get("parent_label") or "",
                    "fiscal_year": year,
                    "value_type": vtype if key != "functional" else ESTIMATE,
                    "measure": vtype if key == "functional" else "amount",
                    "amount": val,
                    "order": order,
                }
                recs.append(rec)
    return recs


def _summary_records(tbl: Found) -> list[dict]:
    recs, section, prev_key, order = [], "budget", None, 0
    fin_i = {"src": 0, "use": 0}
    prev_vals = None
    for row in tbl.rows:
        if row.get("ratio") and prev_vals:
            # the sign of a deficit ratio follows the deficit itself
            row = dict(row, values=[abs(v) * (-1 if pv < 0 else 1) for v, pv in zip(row["values"], prev_vals)])
        elif row["values"] is not None:
            prev_vals = row["values"]
        label = row["label"]
        if row.get("header") or row["values"] is None:
            if "التمويل" in label.replace("ـ", ""):
                section = "fin"
            elif "المصادر" in norm(label) or "مصادر" in norm(label) or "صدر" in norm(label):
                section = "src"
            elif "الاستخدامات" in label or "استخد" in norm(label) or "ستخد" in norm(label):
                section = "use"
            continue
        if section in ("budget", "fin") and ("القروض" in label or "قروض" in label) and prev_key and prev_key.startswith("deficit"):
            section = "src"  # financing table without a readable "sources" header
        if section in ("src", "use"):
            if "المجموع" in label:
                key = f"fin_{section}_total"
                prev_key = key
                order += 1
                for (vtype, year), val in zip(tbl.columns, row["values"]):
                    recs.append({"table": "summary", "item_key": key, "item_name_ar": label, "parent_key": section,
                                 "parent_name_ar": "", "fiscal_year": year, "value_type": vtype,
                                 "measure": "amount", "amount": val, "order": order})
                section = "use" if section == "src" else "done"
                continue
            else:
                fin_i[section] += 1
                key = f"fin_{section}_{fin_i[section]:02d}"
        else:
            key = summary_key(label, prev_key, section)
            if not key:
                continue
        prev_key = key
        order += 1
        is_ratio = key.endswith("_gdp")
        for (vtype, year), val in zip(tbl.columns, row["values"]):
            amount = val
            recs.append(
                {
                    "table": "summary",
                    "item_key": key,
                    "item_name_ar": label,
                    "parent_key": section if section in ("src", "use") else "",
                    "parent_name_ar": "",
                    "fiscal_year": year,
                    "value_type": vtype,
                    "measure": "ratio" if is_ratio else "amount",
                    "amount": amount,
                    "order": order,
                }
            )
    return recs


GOVS = {
    "العاصمة": "amman",
    "اربد": "irbid",
    "إربد": "irbid",
    "الزرقاء": "zarqa",
    "البلقاء": "balqa",
    "المفرق": "mafraq",
    "جرش": "jerash",
    "عجلون": "ajloun",
    "مادبا": "madaba",
    "الكرك": "karak",
    "الطفيلة": "tafilah",
    "معان": "maan",
    "العقبة": "aqaba",
}


def _gov_key(label: str):
    for name, k in GOVS.items():
        if name in label:
            return k
    return None
