"""
حماية الموقع — Site security in one place.

* SecurityHeadersMiddleware: a strict Content-Security-Policy with a per-request nonce for inline scripts,
  plus Permissions-Policy and Cross-Origin-Opener-Policy. Pages opened with ?embed=<chart id> may be framed
  by other sites; every other page refuses framing.
* clean_html: an allowlist sanitiser for rich text entered in the admin or imported from the old site.
* validate_document / validate_image: upload checks against disguised or malicious files
  (extension, size, real file signature, active content in PDFs, macros in Office files, optional ClamAV scan).
* rate_limited: a small per-client counter used by the contact form.
* csv_safe: neutralises spreadsheet formulas in exported text cells.
"""
import hashlib
import io
import os
import re
import secrets
import socket
import struct
import zipfile

import bleach
from django.conf import settings
from django.core.cache import cache
from django.core.exceptions import ValidationError
from django.utils.translation import gettext_lazy as _

# --------------------------------------------------------------------------- headers


class SecurityHeadersMiddleware:
    """Must come after XFrameOptionsMiddleware in MIDDLEWARE, so its response step runs first."""

    IMG = "'self' data: blob: https://www.gbd.gov.jo https://gbd.gov.jo"

    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        request.csp_nonce = secrets.token_urlsafe(18)
        response = self.get_response(request)
        embed = request.method in ("GET", "HEAD") and bool(request.GET.get("embed"))
        html = response.get("Content-Type", "").startswith("text/html")
        if embed and html:
            response.xframe_options_exempt = True
            response["X-Robots-Tag"] = "noindex"
        if html and "Content-Security-Policy" not in response:
            admin = request.path.startswith("/" + settings.ADMIN_PATH)
            # the admin's own pages and widgets use inline handlers of Django and its add-ons
            script = "'self' 'unsafe-inline'" if admin else f"'self' 'nonce-{request.csp_nonce}'"
            policy = [
                "default-src 'self'",
                f"script-src {script}",
                "style-src 'self' 'unsafe-inline'",
                f"img-src {self.IMG}",
                "font-src 'self' data:",
                "connect-src 'self'",
                "frame-src 'self'",
                "object-src 'none'",
                "base-uri 'self'",
                "form-action 'self'",
                "frame-ancestors *" if embed else "frame-ancestors 'none'",
            ]
            if not settings.DEBUG:
                policy.append("upgrade-insecure-requests")
            response["Content-Security-Policy"] = "; ".join(policy)
        response.setdefault("Permissions-Policy", "camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()")
        response.setdefault("Cross-Origin-Opener-Policy", "same-origin")
        if request.path.startswith("/" + settings.ADMIN_PATH):
            response["Cache-Control"] = "no-store"
            response["X-Robots-Tag"] = "noindex, nofollow"
        if settings.GBD_NOINDEX:
            response["X-Robots-Tag"] = "noindex, nofollow"
        return response


def csp_nonce(request):
    """Context processor: {{ CSP_NONCE }} for <script nonce=...>."""
    return {"CSP_NONCE": getattr(request, "csp_nonce", "")}


# --------------------------------------------------------------------------- rich text

ALLOWED_TAGS = ["p", "br", "hr", "span", "div", "section", "article", "strong", "b", "em", "i", "u", "s", "sub", "sup", "small", "mark",
                "h1", "h2", "h3", "h4", "h5", "h6", "blockquote", "pre", "code", "ul", "ol", "li", "dl", "dt", "dd",
                "a", "img", "figure", "figcaption", "table", "thead", "tbody", "tfoot", "tr", "th", "td", "caption", "colgroup", "col"]
ALLOWED_ATTRS = {
    "*": ["class", "dir", "lang", "title", "id"],
    "a": ["href", "target", "rel", "name"],
    "img": ["src", "alt", "width", "height", "loading"],
    "td": ["colspan", "rowspan"], "th": ["colspan", "rowspan", "scope"], "ol": ["start", "type"],
}
ALLOWED_PROTOCOLS = ["http", "https", "mailto", "tel"]


def clean_html(html):
    """Keep formatting, drop scripts, event handlers, styles, iframes, forms and javascript: links."""
    if not html:
        return html
    return bleach.clean(html, tags=ALLOWED_TAGS, attributes=ALLOWED_ATTRS, protocols=ALLOWED_PROTOCOLS, strip=True, strip_comments=True)


# fields that hold rich text, per model label
RICH_TEXT = {
    "core.Page": ("body_ar", "body_en"),
    "core.NewsItem": ("body_ar", "body_en"),
    "core.FAQ": ("answer_ar", "answer_en"),
    "core.DocumentCategory": ("intro_ar", "intro_en"),
}


def sanitize_instance(sender, instance, **kwargs):
    for f in RICH_TEXT.get(sender._meta.label, ()):
        v = getattr(instance, f, None)
        if v:
            setattr(instance, f, clean_html(v))


# --------------------------------------------------------------------------- uploads

DOC_EXT = {"pdf", "doc", "docx", "xls", "xlsx", "ppt", "pptx", "csv", "txt", "zip", "jpg", "jpeg", "png"}
IMG_EXT = {"jpg", "jpeg", "png", "webp", "gif"}
MAX_DOC_MB = int(os.environ.get("GBD_MAX_UPLOAD_MB", "40"))
MAX_IMG_MB = 8

# real file signatures: a renamed executable (e.g. "report.pdf" that is really an .exe) is refused
SIGNATURES = {
    "pdf": [b"%PDF-"], "docx": [b"PK\x03\x04"], "xlsx": [b"PK\x03\x04"], "pptx": [b"PK\x03\x04"], "zip": [b"PK\x03\x04", b"PK\x05\x06"],
    "doc": [b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1"], "xls": [b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1"], "ppt": [b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1"],
    "jpg": [b"\xff\xd8\xff"], "jpeg": [b"\xff\xd8\xff"], "png": [b"\x89PNG\r\n\x1a\n"], "gif": [b"GIF87a", b"GIF89a"], "webp": [b"RIFF"],
}
EXECUTABLE = [b"MZ", b"\x7fELF", b"\xca\xfe\xba\xbe", b"\xcf\xfa\xed\xfe", b"#!"]
PDF_ACTIVE = re.compile(rb"/(JavaScript|JS|Launch|EmbeddedFile|RichMedia|XFA)(?![A-Za-z])")


def pdf_is_active(data):
    """True when the PDF carries scripts, launch actions, embedded files or XFA forms.

    The PDF structure is read with pypdf; scanning raw bytes would give false alarms inside compressed images."""
    try:
        from pypdf import PdfReader
        from pypdf.generic import DictionaryObject, ArrayObject, IndirectObject
        r = PdfReader(io.BytesIO(data), strict=False)
        seen = set()

        def bad(o, depth=0):
            if depth > 12:
                return False
            if isinstance(o, IndirectObject):
                key = (o.idnum, o.generation)
                if key in seen:
                    return False
                seen.add(key)
                o = o.get_object()
            if isinstance(o, DictionaryObject):
                if o.get("/S") in ("/JavaScript", "/Launch", "/ImportData", "/SubmitForm") or "/JS" in o or "/JavaScript" in o \
                        or "/EmbeddedFiles" in o or "/XFA" in o or "/RichMedia" in o or o.get("/Subtype") in ("/FileAttachment", "/RichMedia"):
                    return True
                for k, v in o.items():
                    if k in ("/Parent", "/Contents", "/Resources", "/Font", "/XObject", "/ColorSpace", "/ExtGState", "/Pattern", "/Shading"):
                        continue
                    if bad(v, depth + 1):
                        return True
            elif isinstance(o, ArrayObject):
                return any(bad(v, depth + 1) for v in o)
            return False

        root = r.trailer["/Root"]
        if bad(root):
            return True
        return any(bad(pg.get("/Annots"), 1) or bad(pg.get("/AA"), 1) for pg in r.pages)
    except Exception:  # noqa: BLE001 — unreadable structure: fall back to the text outside binary streams
        outside = re.sub(rb"stream\r?\n.*?endstream", b"", data, flags=re.S)
        return bool(PDF_ACTIVE.search(outside))


RISKY_IN_ZIP = re.compile(r"(vbaProject\.bin|activeX|\.(exe|dll|bat|cmd|com|scr|js|jse|vbs|vbe|wsf|ps1|msi|hta|lnk|jar|sh|apk)$)", re.I)


def _read_head(f, n):
    pos = f.tell() if hasattr(f, "tell") else 0
    f.seek(0); data = f.read(n); f.seek(pos)
    return data


def _all_bytes(f):
    pos = f.tell(); f.seek(0); data = f.read(); f.seek(pos)
    return data


def clamav_scan(data):
    """Optional antivirus scan through clamd (set GBD_CLAMAV_HOST / GBD_CLAMAV_PORT, or GBD_CLAMAV_SOCKET on Linux)."""
    host, sock_path = os.environ.get("GBD_CLAMAV_HOST"), os.environ.get("GBD_CLAMAV_SOCKET")
    if not host and not sock_path:
        return None
    try:
        if sock_path:
            s = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM); s.connect(sock_path)
        else:
            s = socket.create_connection((host, int(os.environ.get("GBD_CLAMAV_PORT", "3310"))), timeout=30)
        with s:
            s.sendall(b"zINSTREAM\0")
            for i in range(0, len(data), 65536):
                chunk = data[i:i + 65536]
                s.sendall(struct.pack("!L", len(chunk)) + chunk)
            s.sendall(struct.pack("!L", 0))
            reply = s.recv(4096).decode(errors="replace")
    except OSError:
        if os.environ.get("GBD_CLAMAV_REQUIRED") == "1":
            raise ValidationError(_("تعذّر فحص الملف بمضاد الفيروسات؛ أعد المحاولة لاحقاً."))
        return None
    if "FOUND" in reply:
        raise ValidationError(_("رُفض الملف: اكتشف مضاد الفيروسات محتوى ضاراً (%(sig)s).") % {"sig": reply.split(":")[-1].replace("FOUND", "").strip()})
    return True


def _check(f, allowed, max_mb):
    name = getattr(f, "name", "") or ""
    ext = name.rsplit(".", 1)[-1].lower() if "." in name else ""
    if ext not in allowed:
        raise ValidationError(_("نوع الملف غير مسموح (%(ext)s). الأنواع المسموحة: %(ok)s") % {"ext": ext or "—", "ok": "، ".join(sorted(allowed))})
    if name.count(".") > 1 and re.search(r"\.(exe|js|vbs|bat|cmd|scr|com|ps1|hta|html?|svg|php)\.", name, re.I):
        raise ValidationError(_("اسم الملف يحتوي امتداداً مزدوجاً مريباً."))
    size = getattr(f, "size", 0) or 0
    if size > max_mb * 1024 * 1024:
        raise ValidationError(_("حجم الملف أكبر من الحد المسموح (%(mb)s ميغابايت).") % {"mb": max_mb})
    head = _read_head(f, 16)
    if any(head.startswith(sig) for sig in EXECUTABLE):
        raise ValidationError(_("رُفض الملف: محتواه برنامج تنفيذي وليس مستنداً."))
    sigs = SIGNATURES.get(ext)
    if sigs and not any(head.startswith(s) for s in sigs):
        raise ValidationError(_("محتوى الملف لا يطابق امتداده (%(ext)s)؛ قد يكون ملفاً متنكراً.") % {"ext": ext})
    if ext in ("csv", "txt") and b"\0" in _read_head(f, 4096):
        raise ValidationError(_("الملف النصي يحتوي بيانات ثنائية."))
    data = _all_bytes(f)
    if ext == "pdf" and pdf_is_active(data):
        raise ValidationError(_("رُفض ملف PDF: يحتوي شيفرة أو إجراءات تلقائية أو ملفات مضمّنة. احفظه من جديد كملف PDF عادي."))
    if ext in ("docx", "xlsx", "pptx", "zip"):
        try:
            with zipfile.ZipFile(io.BytesIO(data)) as z:
                names = z.namelist()
                if sum(i.file_size for i in z.infolist()) > 400 * 1024 * 1024:
                    raise ValidationError(_("رُفض الملف المضغوط: حجمه بعد فك الضغط كبير على نحو غير طبيعي."))
        except zipfile.BadZipFile:
            raise ValidationError(_("الملف تالف أو ليس بالصيغة المعلنة."))
        bad = [n for n in names if RISKY_IN_ZIP.search(n) or n.startswith("/") or ".." in n.split("/")]
        if bad:
            raise ValidationError(_("رُفض الملف: يحتوي وحدات ماكرو أو ملفات تنفيذية (%(n)s).") % {"n": bad[0]})
    if ext in ("doc", "xls", "ppt") and (b"_\x00V\x00B\x00A\x00_\x00P\x00R\x00O\x00J\x00E\x00C\x00T" in data or b"M\x00a\x00c\x00r\x00o\x00s\x00" in data):
        raise ValidationError(_("رُفض الملف: يحتوي وحدات ماكرو. احفظه بصيغة docx أو xlsx أو pptx دون ماكرو."))
    clamav_scan(data)


def validate_document(f):
    _check(f, DOC_EXT, MAX_DOC_MB)


def validate_image(f):
    _check(f, IMG_EXT, MAX_IMG_MB)


# --------------------------------------------------------------------------- misc


def client_ip(request):
    fwd = request.META.get("HTTP_X_FORWARDED_FOR", "") if settings.GBD_BEHIND_PROXY else ""
    return (fwd.split(",")[0].strip() if fwd else request.META.get("REMOTE_ADDR", "")) or "unknown"


def rate_limited(request, scope, limit, seconds):
    """True when this client has used `scope` more than `limit` times in the last `seconds`."""
    key = "rl:" + scope + ":" + hashlib.sha256(client_ip(request).encode()).hexdigest()[:24]
    if cache.add(key, 1, seconds):
        return limit < 1
    try:
        return cache.incr(key) > limit
    except ValueError:      # expired between add() and incr()
        cache.set(key, 1, seconds)
        return False


def csv_safe(v):
    """A text cell starting with = + - @ (or a tab/CR) would run as a formula in Excel: prefix it with an apostrophe."""
    if isinstance(v, str) and v[:1] in ("=", "+", "-", "@", "\t", "\r") and not re.fullmatch(r"-?\d[\d,.]*", v):
        return "'" + v
    return v
