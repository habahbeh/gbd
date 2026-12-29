"""Turn plain page HTML (imported from the old site or typed in the admin editor)
into a designed layout: numbered section cards, icon tiles, step cards, timelines,
stat cards and people cards. Purely presentational: the stored text is unchanged,
so editors keep writing normal rich text and the page restyles itself.
"""
import re
from bs4 import BeautifulSoup, NavigableString, Tag

ORDINAL = re.compile(
    r"^\s*(أول[اى]?ً?|ثاني[اً]*|ثالث[اً]*|رابع[اً]*|خامس[اً]*|سادس[اً]*|سابع[اً]*|ثامن[اً]*|تاسع[اً]*|عاشر[اً]*|"
    r"(?:ال)?(?:حادي|ثاني|ثالث|رابع|خامس|سادس|سابع|ثامن|تاسع)\s*عشر|First|Second|Third|Fourth|Fifth|Sixth|Seventh|Eighth|Ninth|Tenth|"
    r"Eleventh|Twelfth|Thirteenth)\s*[:：\-–]+\s*", re.I)
YEAR = re.compile(r"(?<!\d)(19[5-9]\d|20[0-4]\d)(?!\d)")
NUM_TAIL = re.compile(r"^(.*?)[\s:]*([\d.,]+)\s*$")
COLORS = ["teal", "gold", "navy", "blue", "red", "green", "purple", "orange"]

# keyword → Bootstrap icon (Arabic stems and English words)
ICONS = [
    (r"عدال|justice|fairness", "bi-shield-check"), (r"شمول|inclusiv", "bi-diagram-3"),
    (r"تشارك|particip|partner", "bi-people"), (r"مساءل|accountab", "bi-clipboard-check"),
    (r"شفاف|transparen", "bi-eye"), (r"استدام|sustainab", "bi-tree"),
    (r"ابتكار|إبداع|innovat", "bi-lightbulb"), (r"تميز|excellen|award|متميز", "bi-award"),
    (r"نزاه|integrity", "bi-gem"), (r"كفاء|فعالي|efficien|effective", "bi-speedometer2"),
    (r"رؤي|vision", "bi-binoculars"), (r"رسال|mission", "bi-send"),
    (r"حقوق الإنسان|حقوق الانسان|human rights", "bi-person-heart"),
    (r"النوع الاجتماعي|gender", "bi-gender-ambiguous"),
    (r"تقرير|تقارير|report", "bi-file-earmark-bar-graph"), (r"تشكيلات|manpower|bylaw", "bi-diagram-3"),
    (r"تدريب|دورات|ورش|training|workshop", "bi-mortarboard"),
    (r"رقمي|إلكترون|الكترون|حاسوب|نظام معلومات|digital|electronic|system", "bi-cpu"),
    (r"مجلس النواب|مجلس الأعيان|الأعيان|parliament|senate|deputies", "bi-bank2"),
    (r"محافظ|governorat|لامركزي|decentrali", "bi-geo-alt"),
    (r"تنفيذ|implement|execution", "bi-gear-wide-connected"),
    (r"متابع|تقييم|monitor|evaluat|follow", "bi-graph-up-arrow"),
    (r"دين|debt|اقتراض|borrow", "bi-credit-card-2-back"),
    (r"استقرار|stabil", "bi-shield"), (r"نمو|growth|اقتصاد|econom", "bi-graph-up"),
    (r"فرص|عمل|employ|job|opportunit", "bi-briefcase"), (r"تنمي|develop", "bi-flower1"),
    (r"تعاون|شراك|cooperat|donor|USAID", "bi-globe2"), (r"قانون|law|تشريع|legislat", "bi-journal-text"),
    (r"موازن|budget|انفاق|إنفاق|spending|expenditure", "bi-cash-stack"),
    (r"إيراد|ايراد|revenue|ضريب|tax", "bi-coin"), (r"خدم|service", "bi-hand-thumbs-up"),
    (r"موظف|كادر|staff|human resource|الموارد البشرية", "bi-person-badge"),
    (r"بيانات|معلومات|data|information", "bi-database"), (r"جود|quality", "bi-patch-check"),
]
DEFAULT_ICONS = ["bi-bookmark-star", "bi-flag", "bi-stars", "bi-compass", "bi-lightning-charge", "bi-bullseye"]


def icon_for(text, i=0):
    for pat, ic in ICONS:
        if re.search(pat, text or "", re.I):
            return ic
    return DEFAULT_ICONS[i % len(DEFAULT_ICONS)]


def _txt(el):
    t = el.get_text(" ", strip=True) if isinstance(el, Tag) else str(el).strip()
    return re.sub(r"\s+", " ", t.replace("ـ", "").replace("\xa0", " ")).strip()


def _new(soup, name, cls=None, text=None, **attrs):
    t = soup.new_tag(name, **attrs)
    if cls:
        t["class"] = cls
    if text is not None:
        t.string = text
    return t


def _icon(soup, ic):
    return _new(soup, "i", f"bi {ic}", **{"aria-hidden": "true"})


def _is_heading(el):
    """A short stand-alone label: <span>/<strong>/<b>/<h*> or a <p> that only wraps one."""
    if not isinstance(el, Tag):
        return False
    t = _txt(el)
    if not t or len(t) > 160:
        return False
    if el.name in ("h2", "h3", "h4", "h5", "h6"):
        return True
    if el.name in ("span", "strong", "b"):
        return not el.find(["ul", "ol", "table", "img"])
    if el.name == "p":
        inner = el.find(["strong", "b"])
        if inner and _txt(inner) == t:
            return True
        if ORDINAL.match(t):
            return True
    return False


def _clean(soup):
    for i in soup.find_all("i"):
        if not _txt(i) and not i.get("class"):
            i.decompose()
    for p in soup.find_all(["p", "span", "div", "strong"]):
        if not _txt(p) and not p.find(["img", "iframe", "table", "a"]):
            p.decompose()
    # unwrap wrapper divs/sections at the top level whose children are all blocks
    changed = True
    while changed:
        changed = False
        for el in list(soup.children):
            if isinstance(el, Tag) and el.name in ("div", "section") and not el.get("class"):
                kids = [k for k in el.children if not (isinstance(k, NavigableString) and not k.strip())]
                if kids and all(isinstance(k, Tag) for k in kids) and not _people_block(el):
                    el.unwrap()
                    changed = True
    for br in list(soup.children):
        if isinstance(br, Tag) and br.name == "br":
            br.decompose()
    for li in soup.find_all("li"):
        while li.contents and isinstance(li.contents[-1], Tag) and li.contents[-1].name == "br":
            li.contents[-1].decompose()


def _people_block(el):
    return bool(el.find("p", string=re.compile(r"(من|from)\s*:", re.I))) or any(
        re.match(r"^(من|from)\s*:", _txt(s), re.I) for s in el.find_all("span"))


# ---------- list renderers ----------
def _tiles(soup, items):
    grid = _new(soup, "div", "pz-tiles")
    for i, t in enumerate(items):
        c = _new(soup, "div", f"pz-tile c-{COLORS[i % len(COLORS)]}")
        ic = _new(soup, "span", "pz-ico")
        ic.append(_icon(soup, icon_for(t, i)))
        c.append(ic)
        c.append(_new(soup, "span", "pz-tile-t", t))
        grid.append(c)
    return grid


def _stats(soup, pairs):
    total = sum(v for _, v in pairs) or 1
    grid = _new(soup, "div", "pz-stats")
    for i, (label, v) in enumerate(pairs):
        c = _new(soup, "div", f"pz-stat c-{COLORS[i % len(COLORS)]}")
        c.append(_new(soup, "b", "pz-stat-v", f"{v:g}"))
        c.append(_new(soup, "span", "pz-stat-l", label))
        bar = _new(soup, "span", "pz-bar")
        bar.append(_new(soup, "i", None, style=f"width:{max(4, round(v / total * 100))}%"))
        c.append(bar)
        c.append(_new(soup, "small", "pz-stat-p", f"{v / total * 100:.0f}%"))
        grid.append(c)
    return grid


def _cards(soup, items):
    """Short parallel items (objectives, goals): an editorial numbered list in two columns."""
    grid = _new(soup, "ol", "pz-goals")
    for i, t in enumerate(items):
        li = _new(soup, "li")
        li.append(_new(soup, "span", "pz-gn num", f"{i + 1:02d}"))
        li.append(_new(soup, "p", None, t))
        grid.append(li)
    return grid


def _steps(soup, lis):
    grid = _new(soup, "ol", "pz-steps")
    for i, li in enumerate(lis):
        li2 = _new(soup, "li", f"c-{COLORS[i % len(COLORS)]}")
        li2.append(_new(soup, "span", "pz-step-n", str(i + 1)))
        body = _new(soup, "div", "pz-step-b")
        body.append(_icon(soup, icon_for(_txt(li), i)))
        for k in list(li.contents):
            body.append(k)
        li2.append(body)
        grid.append(li2)
    return grid


def _timeline(soup, entries):
    """entries: list of (badge, content-nodes)"""
    tl = _new(soup, "ol", "pz-timeline")
    for i, (badge, nodes) in enumerate(entries):
        li = _new(soup, "li", f"c-{COLORS[i % len(COLORS)]}")
        li.append(_new(soup, "span", "pz-tl-badge", badge))
        box = _new(soup, "div", "pz-tl-box")
        for n in nodes:
            box.append(n)
        li.append(box)
        tl.append(li)
    return tl


def _checklist(ul):
    ul["class"] = ul.get("class", []) + ["pz-list"]
    return ul


def _upgrade_list(soup, ul):
    lis = ul.find_all("li", recursive=False)
    if not lis:
        return ul
    texts = [_txt(li) for li in lis]
    # label + number → stat cards
    pairs = []
    for t in texts:
        m = NUM_TAIL.match(t)
        if m and m.group(1).strip() and not YEAR.fullmatch(m.group(2)):
            try:
                pairs.append((m.group(1).strip(" :"), float(m.group(2).replace(",", ""))))
            except ValueError:
                break
    if len(pairs) == len(texts) >= 3 and all(len(l) < 40 for l, _ in pairs):
        return _stats(soup, pairs)
    if ul.name == "ul" and len(texts) >= 3 and all(len(t) <= 40 for t in texts):
        return _tiles(soup, texts)
    if ul.name == "ul" and 3 <= len(texts) <= 12 and all(len(t) <= 130 for t in texts) and not any(li.find(["ul", "ol", "a"]) for li in lis):
        return _cards(soup, texts)
    if ul.name == "ol" and len(texts) >= 2:
        return _steps(soup, lis)
    yrs = [YEAR.search(t[:45]) for t in texts]
    if len(texts) >= 3 and sum(1 for y in yrs if y) >= 0.6 * len(texts):
        entries, last = [], ""
        for li, y in zip(lis, yrs):
            last = y.group(1) if y else last
            entries.append((last, [_new(soup, "p", None)] if False else list(li.contents)))
        return _timeline(soup, entries)
    if ul.name == "ul" and len(texts) >= 3 and sum(len(t) for t in texts) / len(texts) > 70:
        return _steps(soup, lis) if len(texts) <= 8 else _checklist(ul)
    return _checklist(ul) if ul.name == "ul" else ul


def _people(soup, block):
    cards = _new(soup, "div", "pz-people")
    ps = block.find_all("p")
    i, made = 0, []
    for p in ps:
        spans = p.find_all("span")
        dates = [_txt(s) for s in spans if re.match(r"^(من|الى|إلى|from|to)\s*:", _txt(s), re.I)]
        if not dates:
            continue
        prev = p.find_previous_sibling("p")
        name = _txt(prev) if prev else ""
        if not name:
            continue
        clean = re.sub(r"^(السيد|السيدة|د\.|الدكتور|Mr\.|Mrs\.|Ms\.|Dr\.|H\.E\.)\s*", "", name)
        words = [w[2:] if w.startswith("ال") and len(w) > 3 else w for w in clean.split()]
        initials = (words[0][0] + (words[-1][0] if len(words) > 1 else "")) if words else "•"
        c = _new(soup, "div", f"pz-person c-{COLORS[i % len(COLORS)]}")
        c.append(_new(soup, "span", "pz-avatar", initials))
        info = _new(soup, "div", "pz-person-i")
        info.append(_new(soup, "b", None, name))
        d = _new(soup, "span", "pz-dates")
        d.append(_icon(soup, "bi-calendar3"))
        d.append(" " + " — ".join(re.sub(r"^(من|الى|إلى|from|to)\s*:\s*", "", x, flags=re.I) for x in dates))
        info.append(d)
        c.append(info)
        cards.append(c)
        made.append(c)
        i += 1
    if i == 0:
        return None
    return cards


def _pair_timeline(soup, nodes):
    """Consecutive 2-item lists [period, description] → timeline (budget calendar)."""
    out, run = [], []

    def flush():
        if len(run) >= 3:
            out.append(_timeline(soup, [(b, [_new(soup, "p", None, d)]) for b, d in run]))
        else:
            for b, d in run:
                ul = _new(soup, "ul", "pz-list")
                for x in (b, d):
                    ul.append(_new(soup, "li", None, x))
                out.append(ul)
        run.clear()

    for n in nodes:
        lis = n.find_all("li", recursive=False) if isinstance(n, Tag) and n.name == "ul" else []
        if len(lis) == 2 and len(_txt(lis[0])) <= 40:
            run.append((_txt(lis[0]), _txt(lis[1])))
        else:
            flush()
            out.append(n)
    flush()
    return out


# ---------- award / honour boards (photo + name + role + award line) ----------
AWARD_HDR = re.compile(r"^(Distinguished Employee for the year|الموظف المثالي لعام|الموظف المتميز لعام)\s*\d{4}\s*$", re.I)


def _lines(el):
    out = []
    for s in el.stripped_strings:
        s = re.sub(r"\s+", " ", s).strip()
        if s:
            out.append(s)
    return out


def _award_items(soup):
    items = []
    for el in soup.find_all("div"):
        imgs = el.find_all("img")
        if len(imgs) != 1 or any(d.find("img") for d in el.find_all("div")):
            continue
        ln = _lines(el)
        if 2 <= len(ln) <= 4 and any(re.search(r"جائزة|award|winner|حائز", x, re.I) for x in ln):
            items.append((el, imgs[0].get("src", ""), ln))
    return items


def _awards(soup, items, en):
    data = []
    for el, src, ln in items:
        award = next((x for x in ln if re.search(r"جائزة|award|winner|حائز", x, re.I)), ln[-1])
        rest = [x for x in ln if x is not award]
        y = YEAR.search(award)
        data.append({"src": src, "name": rest[0] if rest else "", "role": rest[1] if len(rest) > 1 else "",
                     "award": award, "year": y.group(1) if y else ""})
    T = (lambda a, e: e if en else a)
    wrap = _new(soup, "div", "pz-awards")
    sw = _new(soup, "div", "view-switch mb-3", **{"data-default": "grid", "data-testid": "award-views", "role": "group"})
    sw.append(_new(soup, "span", "lbl", T("طريقة العرض", "View as")))
    for v, ic, c, lbl in (("grid", "bi-grid-3x3-gap", "c-gold", T("بطاقات", "Cards")),
                          ("year", "bi-calendar-range", "c-blue", T("حسب السنة", "By year")),
                          ("table", "bi-table", "c-purple", T("جدول", "Table"))):
        b = _new(soup, "button", c, type="button", **{"data-view": v})
        b.append(_icon(soup, ic)); b.append(_new(soup, "span", None, lbl)); sw.append(b)
    wrap.append(sw)

    def card(d, cls="aw-card"):
        a = _new(soup, "article", cls)
        ph = _new(soup, "div", "aw-photo")
        ph.append(_new(soup, "img", None, src=d["src"], alt=d["name"], loading="lazy"))
        if d["year"]:
            ph.append(_new(soup, "span", "aw-year", d["year"]))
        a.append(ph)
        body = _new(soup, "div", "aw-body")
        body.append(_new(soup, "h3", "aw-name", d["name"]))
        if d["role"]:
            body.append(_new(soup, "p", "aw-role", d["role"]))
        tag = _new(soup, "p", "aw-tag"); tag.append(_icon(soup, "bi-award-fill")); tag.append(NavigableString(" " + d["award"]))
        body.append(tag)
        a.append(body)
        return a

    g = _new(soup, "div", "doc-view", **{"data-v": "grid"}); grid = _new(soup, "div", "aw-grid")
    for d in data:
        grid.append(card(d))
    g.append(grid); wrap.append(g)

    yv = _new(soup, "div", "doc-view", hidden="", **{"data-v": "year"}); ol = _new(soup, "ol", "aw-years")
    years = sorted({d["year"] for d in data}, reverse=True)
    for y in years:
        li = _new(soup, "li"); yb = _new(soup, "div", "aw-yb"); yb.append(_new(soup, "b", "num", y or "—"))
        grp = [d for d in data if d["year"] == y]
        yb.append(_new(soup, "small", None, f"{len(grp)} " + T("مكرَّمين", "honourees"))); li.append(yb)
        row = _new(soup, "div", "aw-row")
        for d in grp:
            row.append(card(d, "aw-card aw-mini"))
        li.append(row); ol.append(li)
    yv.append(ol); wrap.append(yv)

    tv = _new(soup, "div", "doc-view", hidden="", **{"data-v": "table"})
    box = _new(soup, "div", "card-x overflow-hidden"); tb = _new(soup, "table", "table-x doc-table aw-table")
    th = _new(soup, "thead"); tr = _new(soup, "tr")
    for h in ("", T("الاسم", "Name"), T("المسمى الوظيفي", "Position"), T("السنة", "Year")):
        tr.append(_new(soup, "th", None, h))
    th.append(tr); tb.append(th); bd = _new(soup, "tbody")
    for d in data:
        tr = _new(soup, "tr"); td = _new(soup, "td", "aw-th")
        td.append(_new(soup, "img", None, src=d["src"], alt="", loading="lazy")); tr.append(td)
        tr.append(_new(soup, "td", "fw-bold", d["name"])); tr.append(_new(soup, "td", None, d["role"]))
        tr.append(_new(soup, "td", "num", d["year"])); bd.append(tr)
    tb.append(bd); box.append(tb); tv.append(box); wrap.append(tv)
    return wrap


def _apply_awards(soup):
    items = _award_items(soup)
    if len(items) < 3:
        return False
    en = not re.search(r"[\u0600-\u06FF]", " ".join(items[0][2]))
    comp = _awards(soup, items, en)
    first = items[0][0]
    top = first
    while top.parent is not None and top.parent is not soup:
        top = top.parent
    top.insert_before(comp)
    for el, _, _ in items:
        el.decompose()
    for sp in soup.find_all(["span", "p", "strong", "h2", "h3"]):
        if AWARD_HDR.match(_txt(sp)) and not sp.find_parent(class_="pz-awards"):
            sp.decompose()
    for d in reversed(soup.find_all("div")):
        if not d.get("class") and not _txt(d) and not d.find(["img", "table", "iframe"]):
            d.decompose()
    return True


def enhance(html):
    """Return (html, toc). toc = [{'id','title'}] when the page has 3+ sections.
    Never breaks a page: on any unexpected markup the original HTML is returned."""
    if not html or not html.strip():
        return html, []
    try:
        return _enhance(html)
    except Exception:  # pragma: no cover - defensive
        import logging
        logging.getLogger(__name__).exception("prose.enhance failed")
        return html, []



# ---------- contact card (photo + name + address / phone / mobile / email rows) ----------
_EMAIL = re.compile(r"[\w.+-]+@[\w-]+\.[\w.]+")
_PHONE = re.compile(r"^[+\d\s()-]{7,}$")


def _apply_contact(soup):
    img = soup.find("img")
    if not img or len(soup.find_all("img")) != 1:
        return False
    rows = [_txt(p) for p in soup.find_all("p") if p.find_previous_sibling("i") is not None or (p.parent and p.parent.find("i", recursive=False))]
    if len(rows) < 3 or not any(_EMAIL.search(r) for r in rows):
        return False
    name_el = img.find_next("strong")
    name = _txt(name_el) if name_el else ""
    en = bool(re.search(r"[A-Za-z]{3}", name))
    card = _new(soup, "div", "pz-contact")
    ph = _new(soup, "div", "pz-ct-photo")
    ph.append(_new(soup, "img", None, src=img.get("src"), alt=name, loading="lazy"))
    card.append(ph)
    body = _new(soup, "div", "pz-ct-body")
    body.append(_new(soup, "span", "pz-ct-kicker", "Director General" if en else "المدير العام"))
    body.append(_new(soup, "h2", "pz-ct-name", name))
    body.append(_new(soup, "p", "pz-ct-org", "General Budget Department · Ministry of Finance" if en else "دائرة الموازنة العامة · وزارة المالية"))
    lst = _new(soup, "ul", "pz-ct-list")
    phones = 0
    for r in rows:
        if _EMAIL.search(r):
            mail = _EMAIL.search(r).group(0)
            ic, lab, href, val = "bi-envelope", ("Email" if en else "البريد الإلكتروني"), "mailto:" + mail, mail
        elif _PHONE.match(r):
            digits = re.sub(r"\D", "", r)
            # stored as "5666050 6 962 +" in Arabic: rebuild the international form
            parts = r.replace("+", "").split()
            if parts and parts[-1] == "962":
                parts = parts[::-1]
            val = "+" + " ".join(p for p in parts if p)
            mobile = "79" in parts or "77" in parts or "78" in parts
            ic = "bi-phone" if mobile else "bi-telephone"
            lab = ("Mobile" if en else "الهاتف الخلوي") if mobile else ("Office" if en else "هاتف المكتب")
            href = "tel:+" + "".join(p for p in parts if p.isdigit())
            phones += 1
        else:
            ic, lab, href, val = "bi-geo-alt", ("Address" if en else "العنوان"), None, r
        li = _new(soup, "li")
        li.append(_new(soup, "span", "pz-ct-ic", None))
        li.span.append(_new(soup, "i", "bi " + ic))
        tx = _new(soup, "span", "pz-ct-tx")
        tx.append(_new(soup, "small", None, lab))
        if href:
            a = _new(soup, "a", "num" if href.startswith("tel") else None, val, href=href, dir="ltr")
            tx.append(a)
        else:
            tx.append(_new(soup, "b", None, val))
        li.append(tx)
        lst.append(li)
    body.append(lst)
    card.append(body)
    for c in list(soup.contents):
        c.extract()
    soup.append(card)
    return True

def _enhance(html):
    soup = BeautifulSoup(html, "html.parser")
    if _apply_awards(soup) or _apply_contact(soup):
        return str(soup), []
    _clean(soup)

    # people (directors general) blocks
    for block in soup.find_all(["section", "div"]):
        if block.parent is not None and _people_block(block) and not block.find_parent(class_="pz-people"):
            cards = _people(soup, block)
            if cards is not None:
                block.replace_with(cards)

    nodes = [n for n in soup.children if not (isinstance(n, NavigableString) and not n.strip())]
    nodes = _pair_timeline(soup, nodes)

    # lists → designed components
    for i, n in enumerate(nodes):
        if isinstance(n, Tag) and n.name in ("ul", "ol") and not n.get("class"):
            nodes[i] = _upgrade_list(soup, n)
        elif isinstance(n, Tag) and n.name == "table":
            n["class"] = n.get("class", []) + ["table", "table-hover", "align-middle"]
            w = _new(soup, "div", "table-responsive pz-table")
            n.wrap(w) if n.parent else None
            nodes[i] = w if n.parent else n
        elif isinstance(n, Tag) and n.name == "p" and n.find("img") and len(_txt(n)) < 5:
            n["class"] = n.get("class", []) + ["pz-figure"]

    # headings: labels, or short lines ending with ':' that introduce a list
    heads = []
    for i, n in enumerate(nodes):
        t = _txt(n) if isinstance(n, Tag) else ""
        nxt = nodes[i + 1] if i + 1 < len(nodes) else None
        intro_list = (isinstance(n, Tag) and n.name == "p" and t.rstrip("-– ").endswith(":") and len(t) <= 260
                      and isinstance(nxt, Tag) and "pz-intro" not in (n.get("class") or []))
        if _is_heading(n) or (intro_list and heads):
            heads.append(i)
    # an opening paragraph followed by a single list is an intro, not a section
    if len(heads) >= 2:
        out, toc = [], []
        pre = nodes[:heads[0]]
        out.extend(pre)
        for k, h in enumerate(heads):
            end = heads[k + 1] if k + 1 < len(heads) else len(nodes)
            title = ORDINAL.sub("", _txt(nodes[h])).strip(" :-–").replace("ـ", "")
            sid = f"s{k + 1}"
            sec = _new(soup, "section", f"pz-sec c-{COLORS[k % len(COLORS)]}", id=sid)
            head = _new(soup, "header", "pz-sec-h")
            head.append(_new(soup, "span", "pz-num", str(k + 1)))
            ic = _new(soup, "span", "pz-ico")
            ic.append(_icon(soup, icon_for(title, k)))
            head.append(ic)
            head.append(_new(soup, "h2", None, title))
            sec.append(head)
            body = _new(soup, "div", "pz-sec-b")
            for n in nodes[h + 1:end]:
                body.append(n.extract() if isinstance(n, Tag) and n.parent else n)
            sec.append(body)
            out.append(sec)
            toc.append({"id": sid, "title": title})
        nodes = out
    else:
        toc = []

    # first paragraph → lead callout
    for n in nodes:
        if isinstance(n, Tag):
            if n.name == "p" and len(_txt(n)) > 50 and not n.find("img"):
                n["class"] = n.get("class", []) + ["pz-lead"]
            break

    res = BeautifulSoup("", "html.parser")
    for n in nodes:
        res.append(n.extract() if isinstance(n, Tag) and n.parent else n)
    return str(res), (toc if len(toc) >= 3 else [])
