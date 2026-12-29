"""
تحويل نسخة الموقع القديم (ناتج الزحف) إلى ملف بيانات واحد data/legacy.json
Converts the crawl of www.gbd.gov.jo into data/legacy.json, which the
``import_legacy`` management command loads into the database.

usage: python tools/extract_legacy.py <crawl_dir> <out_json>
"""
import json
import os
import re
import sys
from datetime import datetime
from urllib.parse import urljoin, urlparse

from bs4 import BeautifulSoup, Comment

BASE = "https://www.gbd.gov.jo"
FILE_EXT = (".pdf", ".xls", ".xlsx", ".doc", ".docx", ".zip", ".ppt", ".pptx", ".rar")
YEAR = re.compile(r"(?<!\d)(19[89]\d|20[0-4]\d)(?!\d)")


def load(crawl, idx, path):
    p = os.path.join(crawl, idx[path]["file"])
    return BeautifulSoup(open(p, "rb").read(), "html.parser")


def absolute(u):
    u = u.strip()
    if u.startswith(("http://gbd.gov.jo", "http://www.gbd.gov.jo")):
        u = "https://www." + u.split("://", 1)[1].removeprefix("www.")
    return urljoin(BASE + "/", u)


def is_file(u):
    return urlparse(u).path.lower().endswith(FILE_EXT)


def clean_html(el, lang):
    """Strip legacy inline styling; make file links absolute and internal links relative."""
    if el is None:
        return ""
    for c in el.find_all(string=lambda t: isinstance(t, Comment)):
        c.extract()
    for t in el.find_all(["script", "style", "iframe", "form", "input", "button"]):
        t.decompose()
    for t in el.find_all(True):
        for attr in list(t.attrs):
            if attr not in ("href", "src", "alt", "colspan", "rowspan", "target"):
                del t.attrs[attr]
        if t.name == "a" and t.get("href"):
            h = t["href"].strip()
            if h.startswith(("mailto:", "tel:", "#")):
                continue
            full = absolute(h)
            if is_file(full) or "gbd.gov.jo" not in urlparse(full).netloc:
                t["href"] = full
                t["target"] = "_blank"
                t["rel"] = "noopener"
            else:
                t["href"] = urlparse(full).path
        if t.name == "img" and t.get("src"):
            t["src"] = absolute(t["src"])
            t["loading"] = "lazy"
        if t.name == "table":
            t["class"] = "table table-sm table-bordered"
    html = el.decode_contents()
    html = re.sub(r"(<br\s*/?>\s*){3,}", "<br><br>", html)
    html = re.sub(r"(&nbsp;\s*){2,}", " ", html)
    return html.strip()


def main_col(b):
    row = b.select_one(".row.resize")
    if not row:
        return None
    col = row.find("div", recursive=False)
    rc = col.select_one(".raw-content") if col else None
    return rc or col


def title_of(b):
    t = b.select_one("#main-title")
    s = t.get_text(" ", strip=True) if t else (b.title.string.strip() if b.title and b.title.string else "")
    s = re.sub(r"\s*\d{2}/\d{2}/\d{4}.*$", "", s)  # drop "updated on" date and font buttons
    s = s.replace("ا لمديريات", "المديريات").replace("الخاطر", "المخاطر")
    return s.strip(" +-")


def updated_of(b):
    t = b.select_one("#main-title")
    m = re.search(r"(\d{2})/(\d{2})/(\d{4})", t.get_text(" ", strip=True) if t else "")
    return f"{m.group(3)}-{m.group(2)}-{m.group(1)}" if m else None


def file_links(el):
    out, seen = [], set()
    if el is None:
        return out
    for a in el.find_all("a", href=True):
        u = absolute(a["href"])
        if not is_file(u) or u.split("?")[0].lower() in seen:
            continue
        seen.add(u.split("?")[0].lower())
        img = a.find("img")
        text = a.get_text(" ", strip=True)
        if not text:
            # use the surrounding list item / paragraph / heading text
            par = a.find_parent(["li", "p", "td", "tr", "div"])
            text = par.get_text(" ", strip=True) if par else ""
        if not text and img is not None:
            text = img.get("alt") or ""
        name = os.path.splitext(os.path.basename(urlparse(u).path))[0]
        y = YEAR.findall(text) or YEAR.findall(name)
        # nearest heading above the link = group label
        head = a.find_previous(["h2", "h3", "h4", "h5", "strong"])
        out.append({
            "url": u,
            "text": text[:390],
            "cover": absolute(img["src"]) if img is not None and img.get("src") else "",
            "year": int(y[0]) if y else None,
            "group": head.get_text(" ", strip=True)[:150] if head else "",
            "file": name,
        })
    return out


def text_len(el):
    if el is None:
        return 0
    return len(el.get_text(" ", strip=True))


def parse_releases(b):
    main = b.select_one("#main-table-box")
    items = [{"text": a.get_text(" ", strip=True), "url": absolute(a["href"])}
             for a in (main.find_all("a", href=True) if main else []) if a.get_text(strip=True)]
    head = b.select_one("#releases-title, .releases-title")
    law_title = ""
    rb = b.select_one("#releases-years-box")
    if rb:
        prev = rb.find_previous(["h2", "h3", "p"])
    chapters = []
    box = b.select_one("#gov-box")
    if box:
        for ul in box.find_all("ul"):
            lis = ul.find_all("li")
            if not lis:
                continue
            sector = lis[0].get_text(" ", strip=True)
            for li in lis[1:]:
                a = li.find("a", href=True)
                if not a:
                    continue
                t = a.get_text(" ", strip=True).lstrip("- ").strip()
                m = re.match(r"(\d{4})\s*-\s*(.+)", t)
                chapters.append({"sector": sector, "code": m.group(1) if m else "", "name": m.group(2).strip() if m else t,
                                 "summary": not m, "url": absolute(a["href"])})
    years = [int(a.get_text(strip=True)) for a in (rb.find_all("a") if rb else []) if a.get_text(strip=True).isdigit()]
    # the official title of the law appears above the year list
    txt = b.select_one(".row.resize")
    if txt:
        for p in txt.find_all(["p", "h3", "h4", "span"]):
            s = p.get_text(" ", strip=True)
            if ("قانون رقم" in s or "Law No" in s or "نظام رقم" in s) and len(s) < 250:
                law_title = s
                break
    return {"main": items, "chapters": chapters, "years": years, "law_title": law_title}


def main(crawl, out):
    idx = json.load(open(os.path.join(crawl, "index.json"), encoding="utf-8"))["pages"]
    pages, news, releases = {}, {}, {}
    news_meta = {}
    # pass 1: news list pages give dates and summaries
    for path in idx:
        m = re.match(r"/(ar|en)/news/?(\?.*)?$", path, re.I)
        if not m:
            continue
        lang = m.group(1).lower()
        b = load(crawl, idx, path)
        for li in b.select("#all-news-box li"):
            a = li.find("a", href=True)
            if not a:
                continue
            slug = a["href"].rstrip("/").split("/")[-1]
            h4, p, sp = a.find("h4"), a.find("p"), a.find("span")
            d = None
            if sp:
                try:
                    d = datetime.strptime(sp.get_text(strip=True), "%d/%m/%Y").date().isoformat()
                except ValueError:
                    d = None
            news_meta.setdefault(slug, {})[lang] = {
                "kicker": h4.get_text(" ", strip=True) if h4 else "",
                "summary": p.get_text(" ", strip=True) if p else "",
                "date": d,
            }
    for path, info in idx.items():
        if info.get("status") != 200:
            continue
        m = re.match(r"/(ar|en)/([^/?]+)(?:/([^?]*))?", path, re.I)
        if not m:
            continue
        lang, slug, rest = m.group(1).lower(), m.group(2), (m.group(3) or "").strip("/")
        lslug = slug.lower()
        if lslug in ("home", "oldhome", "sitemap", "contactus") or "@" in slug:
            continue
        b = load(crawl, idx, path)
        if lslug == "news":
            if not rest:
                continue
            col = main_col(b)
            n = news.setdefault(rest, {"slug": rest})
            meta = news_meta.get(rest, {}).get(lang, {})
            n[lang] = {"title": meta.get("summary") or title_of(b), "kicker": meta.get("kicker") or title_of(b),
                       "body": clean_html(col, lang) if col else "", "date": meta.get("date"),
                       "images": [absolute(i["src"]) for i in (col.find_all("img") if col else []) if i.get("src")],
                       "files": file_links(col)}
            continue
        if lslug == "releases":
            parts = rest.split("/")
            kind = parts[0].lower() if parts and parts[0] else ""
            if not kind:
                continue
            r = parse_releases(b)
            year = int(parts[1]) if len(parts) > 1 and parts[1].isdigit() else (r["years"][0] if r["years"] else None)
            if not year:
                continue
            # pages for a year that does not exist fall back to another year: keep only matching data
            if r["main"] and not any(f"/{year}/" in i["url"] for i in r["main"] + r["chapters"]):
                continue
            releases.setdefault(f"{kind}/{year}", {})[lang] = r
            continue
        if rest:
            continue
        col = main_col(b)
        pages.setdefault(lslug, {"slug": slug})[lang] = {
            "title": title_of(b), "updated": updated_of(b), "html": clean_html(col, lang) if col else "",
            "files": file_links(col), "text_len": text_len(col),
        }
    data = {"pages": pages, "news": news, "releases": releases}
    json.dump(data, open(out, "w", encoding="utf-8"), ensure_ascii=False, indent=0)
    print(f"pages={len(pages)} news={len(news)} releases={len(releases)}")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
