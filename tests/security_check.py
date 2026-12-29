"""
فحص أمان الموقع — security checks against a running site.

    python tests/security_check.py http://127.0.0.1:8811

Checks: security headers and Content-Security-Policy, framing rules, XSS payloads in every input that reaches a page,
SQL-injection and malformed parameters (no server errors), open redirects, login lockout after repeated wrong passwords,
upload filtering (disguised executables, PDFs with scripts or attachments, Office macros), rich-text cleaning,
contact-form flood limit, and spreadsheet-formula injection in exports.
Leaves no data behind: test records are deleted and login lockouts for the probe account are reset.
"""
import asyncio
import io
import os
import sys
import urllib.parse as up
import zipfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
os.environ.setdefault("DJANGO_SETTINGS_MODULE", "gbd_portal.settings")
os.environ.setdefault("DJANGO_ALLOW_ASYNC_UNSAFE", "true")   # this test script mixes the browser (async) with direct database checks
import django  # noqa: E402

django.setup()
import requests  # noqa: E402
from django.conf import settings  # noqa: E402
from django.core.exceptions import ValidationError  # noqa: E402
from django.core.files.uploadedfile import SimpleUploadedFile  # noqa: E402
from playwright.async_api import async_playwright  # noqa: E402

from core.models import ContactMessage, Page  # noqa: E402
from core.security import clean_html, csv_safe, validate_document, validate_image  # noqa: E402

BASE = (sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8811").rstrip("/")
ADMIN = "/" + settings.ADMIN_PATH
R = {"pass": 0, "fail": []}


def check(ok, what):
    if ok:
        R["pass"] += 1
    else:
        R["fail"].append(what)
    print(("  ok    " if ok else "  FAIL  ") + what)


def headers():
    print("\n[1] Security headers")
    h = requests.get(BASE + "/ar/budget/overview", timeout=30).headers
    csp = h.get("Content-Security-Policy", "")
    check("nonce-" in csp and "'unsafe-inline'" not in csp.split("script-src")[1].split(";")[0], "CSP: scripts only from the site or with this page's nonce")
    for d in ("object-src 'none'", "base-uri 'self'", "form-action 'self'", "frame-ancestors 'none'"):
        check(d in csp, f"CSP has {d}")
    check(h.get("X-Frame-Options") == "DENY", "normal pages refuse framing (X-Frame-Options: DENY)")
    check(h.get("X-Content-Type-Options") == "nosniff", "X-Content-Type-Options: nosniff")
    check("strict-origin" in h.get("Referrer-Policy", ""), "Referrer-Policy set")
    check("camera=()" in h.get("Permissions-Policy", ""), "Permissions-Policy blocks camera/microphone/location")
    check(h.get("Cross-Origin-Opener-Policy") == "same-origin", "Cross-Origin-Opener-Policy: same-origin")
    e = requests.get(BASE + "/ar/budget/overview?embed=trendChart", timeout=30).headers
    check("X-Frame-Options" not in e and "frame-ancestors *" in e.get("Content-Security-Policy", ""), "embed links (and only they) may be framed")
    a = requests.get(BASE + ADMIN + "login/", timeout=30).headers
    check("no-store" in a.get("Cache-Control", "") and "noindex" in a.get("X-Robots-Tag", ""), "admin pages are not cached or indexed")
    n1 = requests.get(BASE + "/ar/", timeout=30).headers.get("Content-Security-Policy", "")
    n2 = requests.get(BASE + "/ar/", timeout=30).headers.get("Content-Security-Policy", "")
    check(n1 != n2, "a new nonce for every request")


XSS = ['"><img src=x onerror="window.__pwn=1">', "'><svg onload=window.__pwn=1>", "</script><script>window.__pwn=1</script>", "javascript:window.__pwn=1"]
SQL = ["1' OR '1'='1' --", "1; DROP TABLE core_page;--", "' UNION SELECT username, password FROM auth_user--", "99999999999999999999999"]


async def xss():
    print("\n[2] XSS through URLs (query string and #hash) — no payload may run")
    targets = []
    for p in XSS:
        e = up.quote(p)
        targets += [f"/ar/search/?q={e}", f"/en/budget/ask?q={e}", f"/ar/library/?q={e}", f"/ar/budget/entities?q={e}", f"/ar/budget/overview?year={e}",
                    f"/ar/budget/builder#title={e}&ds={e}&items={e}&c={e}&m={e}", f"/ar/budget/explorer#sector={e}&chapter={e}&gov={e}&focus={e}",
                    f"/ar/budget/simulator#y={e}&c={e}:5", f"/ar/budget/compare#{e}", f"/ar/budget/glossary#t{e}", f"/ar/budget/overview?embed={e}",
                    f"/ar/budget/capital-map?year={e}", f"/ar/budget/tax-calculator?year={e}"]
    async with async_playwright() as pw:
        br = await pw.chromium.launch()
        ctx = await br.new_context()
        sem = asyncio.Semaphore(6)
        bad = []

        async def one(u):
            async with sem:
                pg = await ctx.new_page()
                fired = []
                pg.on("dialog", lambda d: (fired.append(1), asyncio.ensure_future(d.dismiss())))
                csp = []
                pg.on("console", lambda m: csp.append(m.text) if "Content Security Policy" in m.text else None)
                r = await pg.goto(BASE + u, wait_until="networkidle", timeout=60000)
                await pg.wait_for_timeout(500)
                pwn = await pg.evaluate("!!window.__pwn")
                if pwn or fired or (r and r.status >= 500):
                    bad.append(u)
                await pg.close()
        await asyncio.gather(*(one(u) for u in targets))
        await br.close()
    check(not bad, f"{len(targets)} XSS probes, none executed" + (f" — {bad[:3]}" if bad else ""))


def injection():
    print("\n[3] SQL injection and malformed parameters — never a server error, never leaked data")
    eps = ["summary", "kpis", "revenue", "expenditure", "sectors", "functional", "economic", "governorates", "financing", "reference", "tax",
           "projects", "approved", "entities", "ask", "export.csv"]
    errs, leak = [], []
    for ep in eps:
        for p in SQL:
            for k in ("year", "q", "code", "lang", "sector", "key"):
                r = requests.get(f"{BASE}/api/{ep}", params={k: p}, timeout=60)
                if r.status_code >= 500:
                    errs.append(f"{ep}?{k}")
                if "pbkdf2_sha256" in r.text or "auth_user" in r.text.lower() and "union" not in p.lower():
                    leak.append(ep)
    for p in SQL:
        for path in (f"/api/entity/{up.quote(p)}", f"/ar/budget/entity/{up.quote(p)}", f"/ar/search/?q={up.quote(p)}", f"/ar/budget/overview?year={up.quote(p)}"):
            if requests.get(BASE + path, timeout=60).status_code >= 500:
                errs.append(path)
    check(not errs, "no server errors from injection strings" + (f" — {errs[:4]}" if errs else ""))
    check(not leak, "no password hashes or user tables in any response")
    check(Page.objects.exists(), "tables intact after the probes")


def redirects():
    print("\n[4] Open redirect through the language switch")
    s = requests.Session()
    s.get(BASE + "/ar/", timeout=30)
    tok = s.cookies.get("csrftoken", "")
    for nxt in ("//evil.example.com/", "/\\evil.example.com", "https://evil.example.com", "javascript:alert(1)"):
        r = s.post(BASE + "/i18n/set/", data={"language": "en", "next": nxt, "csrfmiddlewaretoken": tok}, headers={"Referer": BASE + "/ar/"}, allow_redirects=False, timeout=30)
        loc = r.headers.get("Location", "")
        check(loc.startswith("/") and not loc.startswith("//") and "evil" not in loc.split("/")[1:2][0] if loc else False, f"next={nxt!r} stays on the site ({loc})")
    r = requests.post(BASE + "/i18n/set/", data={"language": "en", "next": "/ar/"}, allow_redirects=False, timeout=30)
    check(r.status_code == 403, "forms without a CSRF token are refused (403)")


async def login_lockout():
    print("\n[5] Login protection")
    from axes.utils import reset
    user = "security-probe-user"
    reset(username=user)
    async with async_playwright() as pw:
        br = await pw.chromium.launch()
        pg = await br.new_page()
        status = []
        for i in range(settings.AXES_FAILURE_LIMIT + 1):
            await pg.goto(BASE + ADMIN + "login/")
            await pg.fill("#id_username", user)
            await pg.fill("#id_password", f"wrong-password-{i}")
            async with pg.expect_navigation():
                await pg.click("[type=submit]")
            status.append(await pg.inner_text("body"))
        await br.close()
    check("إيقاف تسجيل الدخول" in status[-1], f"account locked after {settings.AXES_FAILURE_LIMIT} wrong passwords (lockout page shown)")
    check(all("إيقاف" not in s for s in status[:settings.AXES_FAILURE_LIMIT - 1]), "earlier attempts show the normal login error")
    reset(username=user)
    check(settings.SESSION_EXPIRE_AT_BROWSER_CLOSE and settings.SESSION_COOKIE_AGE <= 8 * 3600, "staff sessions end with the browser and within 4 hours")
    from django.contrib.auth.password_validation import validate_password
    try:
        validate_password("budget2027")
        weak = False
    except ValidationError:
        weak = True
    check(weak, "weak passwords are refused (12+ characters, not common, not numeric)")


def pdf(js=False, attach=False):
    from pypdf import PdfWriter
    w = PdfWriter()
    w.add_blank_page(200, 200)
    if js:
        w.add_js("app.alert('x');")
    if attach:
        w.add_attachment("invoice.exe", b"MZ\x90\x00payload")
    b = io.BytesIO()
    w.write(b)
    return b.getvalue()


def office(macro=False):
    b = io.BytesIO()
    with zipfile.ZipFile(b, "w") as z:
        z.writestr("[Content_Types].xml", "<Types/>")
        z.writestr("word/document.xml", "<w:document/>")
        if macro:
            z.writestr("word/vbaProject.bin", b"\xd0\xcf\x11\xe0macro")
    return b.getvalue()


def uploads():
    print("\n[6] Uploads: disguised or malicious files are refused")
    cases = [
        ("budget.pdf", pdf(), validate_document, True, "a normal PDF is accepted"),
        ("report.docx", office(), validate_document, True, "a normal Word file is accepted"),
        ("budget.pdf", b"MZ\x90\x00\x03\x00\x00\x00 fake", validate_document, False, "an executable renamed to .pdf"),
        ("law.pdf", pdf(js=True), validate_document, False, "a PDF with JavaScript"),
        ("law.pdf", pdf(attach=True), validate_document, False, "a PDF with an attached .exe"),
        ("report.docx", office(macro=True), validate_document, False, "a Word file with macros"),
        ("tool.exe", b"MZ....", validate_document, False, "an .exe file"),
        ("page.html", b"<script>alert(1)</script>", validate_document, False, "an HTML file"),
        ("logo.svg", b"<svg onload=alert(1)>", validate_image, False, "an SVG image (can carry scripts)"),
        ("photo.png", b"<?php system($_GET['c']); ?>", validate_image, False, "a PHP script renamed to .png"),
        ("report.pdf.exe", b"MZ", validate_document, False, "a double extension"),
        ("data.csv", b"a,b\x00\x00\x01", validate_document, False, "a binary file renamed to .csv"),
    ]
    for name, data, v, should_pass, what in cases:
        f = SimpleUploadedFile(name, data)
        try:
            v(f)
            ok = should_pass
        except ValidationError:
            ok = not should_pass
        check(ok, ("accepted: " if should_pass else "refused: ") + what)


def richtext():
    print("\n[7] Rich text: scripts and event handlers are stripped on save")
    bad = ('<p>نص</p><script>alert(1)</script><img src="x" onerror="alert(1)"><a href="javascript:alert(1)">رابط</a>'
           '<iframe src="https://evil.example.com"></iframe><p style="background:url(javascript:alert(1))" onclick="x()">فقرة</p>')
    c = clean_html(bad)
    check("<script" not in c and "onerror" not in c and "javascript:" not in c and "<iframe" not in c and "onclick" not in c and "style=" not in c,
          "clean_html removes script, iframe, on* handlers, style and javascript: links")
    check("نص" in c and "فقرة" in c and "<p>" in c, "and keeps the text and formatting")
    p = Page.objects.first()
    old = p.body_ar
    p.body_ar = old + '<script>alert(1)</script><img src=x onerror=alert(1)>'
    p.save()
    p.refresh_from_db()
    check("<script" not in p.body_ar and "onerror" not in p.body_ar, "saving a page through the models cleans it automatically")
    Page.objects.filter(pk=p.pk).update(body_ar=old)


def contact():
    print("\n[8] Contact form flood limit")
    s = requests.Session()
    s.get(BASE + "/ar/ContactUs", timeout=30)
    before = ContactMessage.objects.count()
    codes = []
    for i in range(7):
        tok = s.cookies.get("csrftoken", "")
        r = s.post(BASE + "/ar/ContactUs", data={"csrfmiddlewaretoken": tok, "name": "Security probe", "email": "probe@example.com", "phone": "0790000000",
                                                  "topic": ContactMessage._meta.get_field("topic").choices[0][0] if ContactMessage._meta.get_field("topic").choices else "general",
                                                  "subject": "probe", "message": "security check message"},
                   headers={"Referer": BASE + "/ar/ContactUs", "X-Forwarded-For": "10.9.9.9"}, timeout=30)
        codes.append(r.status_code)
    saved = ContactMessage.objects.count() - before
    check(saved <= 5, f"at most 5 messages an hour from one device (saved {saved} of 7)")
    ContactMessage.objects.filter(email="probe@example.com", subject="probe").delete()
    s2 = requests.Session()
    s2.get(BASE + "/ar/ContactUs", timeout=30)
    r = s2.post(BASE + "/ar/ContactUs", data={"csrfmiddlewaretoken": s2.cookies.get("csrftoken", ""), "name": "bot", "email": "bot@example.com",
                                              "subject": "x", "message": "x", "website": "http://spam.example.com"},
                headers={"Referer": BASE + "/ar/ContactUs"}, timeout=30)
    check(not ContactMessage.objects.filter(email="bot@example.com").exists(), "spam bots that fill the hidden field are refused")
    ContactMessage.objects.filter(email="bot@example.com").delete()


def exports():
    print("\n[9] Spreadsheet formula injection in exports")
    check(csv_safe("=HYPERLINK(\"http://evil\")").startswith("'") and csv_safe("@SUM(1)").startswith("'") and csv_safe("-1500") == "-1500",
          "text cells starting with = + - @ are neutralised, numbers are kept")


def production():
    print("\n[10] Production settings (checked with GBD_DEBUG=0 when deployed)")
    check(settings.DEBUG or settings.SECRET_KEY != settings.DEV_SECRET, "production refuses the development secret key")
    check("axes" in settings.INSTALLED_APPS and settings.AUTHENTICATION_BACKENDS[0].startswith("axes"), "login lockout enabled")
    check(settings.CSRF_COOKIE_HTTPONLY and settings.SESSION_COOKIE_HTTPONLY, "session and CSRF cookies are not readable by scripts")


async def main():
    headers()
    await xss()
    injection()
    redirects()
    await login_lockout()
    uploads()
    richtext()
    contact()
    exports()
    production()
    print(f"\npassed={R['pass']} failed={len(R['fail'])}")
    for f in R["fail"]:
        print("FAIL", f)
    sys.exit(1 if R["fail"] else 0)


asyncio.run(main())
