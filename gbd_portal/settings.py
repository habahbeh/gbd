"""
إعدادات بوابة دائرة الموازنة العامة
General Budget Department portal settings.

Values that differ between environments are read from environment variables,
so the same code runs on a developer PC and on the production server.
"""
import os
from datetime import timedelta
from pathlib import Path

from django.core.exceptions import ImproperlyConfigured

BASE_DIR = Path(__file__).resolve().parent.parent

DEV_SECRET = "dev-only-change-me-in-production-0f8a7c1e4b2d9a6e"
SECRET_KEY = os.environ.get("GBD_SECRET_KEY", DEV_SECRET)
DEBUG = os.environ.get("GBD_DEBUG", "1") == "1"
if not DEBUG and (SECRET_KEY == DEV_SECRET or len(SECRET_KEY) < 44):
    raise ImproperlyConfigured("Set GBD_SECRET_KEY to a long random value (44+ characters, e.g. 32 random bytes in base64) before running in production.")
ALLOWED_HOSTS = os.environ.get("GBD_ALLOWED_HOSTS", "localhost,127.0.0.1").split(",")
CSRF_TRUSTED_ORIGINS = [
    o for o in os.environ.get("GBD_CSRF_ORIGINS", "").split(",") if o
]

INSTALLED_APPS = [
    "django.contrib.admin",
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "django.contrib.messages",
    "django.contrib.staticfiles",
    "django.contrib.humanize",
    "django.contrib.sitemaps",
    "django.forms",
    "import_export",
    "axes",
    "core",
    "budget",
]

MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    "whitenoise.middleware.WhiteNoiseMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.locale.LocaleMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "django.contrib.messages.middleware.MessageMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
    "core.security.SecurityHeadersMiddleware",
    "axes.middleware.AxesMiddleware",
]

ROOT_URLCONF = "gbd_portal.urls"

TEMPLATES = [
    {
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        "DIRS": [BASE_DIR / "templates"],
        "APP_DIRS": True,
        "OPTIONS": {
            "context_processors": [
                "django.template.context_processors.debug",
                "django.template.context_processors.request",
                "django.template.context_processors.i18n",
                "django.contrib.auth.context_processors.auth",
                "django.contrib.messages.context_processors.messages",
                "core.context_processors.site_context",
                "core.security.csp_nonce",
            ],
        },
    },
]

WSGI_APPLICATION = "gbd_portal.wsgi.application"
# form widgets (e.g. the admin rich-text editor in templates/admin/widgets/) are looked up in the project templates too
FORM_RENDERER = "django.forms.renderers.TemplatesSetting"

# SQLite for development; set GBD_DB_* to use PostgreSQL in production.
if os.environ.get("GBD_DB_NAME"):
    DATABASES = {
        "default": {
            "ENGINE": "django.db.backends.postgresql",
            "NAME": os.environ["GBD_DB_NAME"],
            "USER": os.environ.get("GBD_DB_USER", ""),
            "PASSWORD": os.environ.get("GBD_DB_PASSWORD", ""),
            "HOST": os.environ.get("GBD_DB_HOST", "localhost"),
            "PORT": os.environ.get("GBD_DB_PORT", "5432"),
        }
    }
else:
    DATABASES = {
        "default": {
            "ENGINE": "django.db.backends.sqlite3",
            "NAME": BASE_DIR / "db.sqlite3",
        }
    }

AUTH_PASSWORD_VALIDATORS = [
    {"NAME": "django.contrib.auth.password_validation.UserAttributeSimilarityValidator"},
    {"NAME": "django.contrib.auth.password_validation.MinimumLengthValidator", "OPTIONS": {"min_length": 12}},
    {"NAME": "django.contrib.auth.password_validation.CommonPasswordValidator"},
    {"NAME": "django.contrib.auth.password_validation.NumericPasswordValidator"},
]

# --- Languages: Arabic first, English second -------------------------------
LANGUAGE_CODE = "ar"
LANGUAGES = [("ar", "العربية"), ("en", "English")]
LOCALE_PATHS = [BASE_DIR / "locale"]
TIME_ZONE = "Asia/Amman"
USE_I18N = True
USE_TZ = True

STATIC_URL = "static/"
STATICFILES_DIRS = [BASE_DIR / "static"]
STATIC_ROOT = BASE_DIR / "staticfiles"
MEDIA_URL = "/media/"
MEDIA_ROOT = BASE_DIR / "media"

STORAGES = {
    "default": {"BACKEND": "django.core.files.storage.FileSystemStorage"},
    "staticfiles": {
        "BACKEND": (
            "django.contrib.staticfiles.storage.StaticFilesStorage"
            if DEBUG
            else "whitenoise.storage.CompressedManifestStaticFilesStorage"
        )
    },
}

DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"
DATA_UPLOAD_MAX_NUMBER_FIELDS = 5000
FILE_UPLOAD_MAX_MEMORY_SIZE = 20 * 1024 * 1024

# Address of the original site; used for links to documents not yet copied locally.
LEGACY_SITE = "https://www.gbd.gov.jo"

# --- Security -------------------------------------------------------------------------------------------------
# The admin address can be changed in production (e.g. GBD_ADMIN_PATH=gbd-cms-7x2/) so it is not at the guessable /admin/.
ADMIN_PATH = os.environ.get("GBD_ADMIN_PATH", "admin/").strip("/") + "/"
# Set to 1 only when the site runs behind a reverse proxy (nginx, a load balancer) that sets X-Forwarded-For / -Proto.
GBD_BEHIND_PROXY = os.environ.get("GBD_BEHIND_PROXY", "0") == "1"
# Set to 1 on a demo copy to keep it out of search engines.
GBD_NOINDEX = os.environ.get("GBD_NOINDEX", "0") == "1"

# Login protection (django-axes): 5 wrong passwords for the same account from the same address lock it for 30 minutes.
AUTHENTICATION_BACKENDS = ["axes.backends.AxesStandaloneBackend", "django.contrib.auth.backends.ModelBackend"]
AXES_FAILURE_LIMIT = int(os.environ.get("GBD_LOGIN_ATTEMPTS", "5"))
AXES_COOLOFF_TIME = timedelta(minutes=int(os.environ.get("GBD_LOCKOUT_MINUTES", "30")))
AXES_LOCKOUT_PARAMETERS = [["username", "ip_address"]]
AXES_RESET_ON_SUCCESS = True
AXES_LOCKOUT_TEMPLATE = "core/locked.html"
AXES_ENABLE_RETRY_AFTER_HEADER = True
AXES_SENSITIVE_PARAMETERS = ["password", "password1", "password2"]
if GBD_BEHIND_PROXY:
    AXES_IPWARE_PROXY_COUNT = int(os.environ.get("GBD_PROXY_COUNT", "1"))
    AXES_IPWARE_META_PRECEDENCE_ORDER = ["HTTP_X_FORWARDED_FOR", "REMOTE_ADDR"]

# Staff sessions: closed with the browser, and at most 4 hours.
SESSION_COOKIE_AGE = 4 * 3600
SESSION_EXPIRE_AT_BROWSER_CLOSE = True
SESSION_COOKIE_HTTPONLY = True
SESSION_COOKIE_SAMESITE = "Lax"
SESSION_COOKIE_NAME = "gbd_session"
CSRF_COOKIE_HTTPONLY = True
CSRF_COOKIE_SAMESITE = "Lax"
LANGUAGE_COOKIE_SAMESITE = "Lax"

SECURE_CONTENT_TYPE_NOSNIFF = True
SECURE_REFERRER_POLICY = "strict-origin-when-cross-origin"
SECURE_CROSS_ORIGIN_OPENER_POLICY = "same-origin"
X_FRAME_OPTIONS = "DENY"
DATA_UPLOAD_MAX_MEMORY_SIZE = 5 * 1024 * 1024
FILE_UPLOAD_PERMISSIONS = 0o644
FILE_UPLOAD_DIRECTORY_PERMISSIONS = 0o755

if not DEBUG:
    SESSION_COOKIE_SECURE = True
    CSRF_COOKIE_SECURE = True
    LANGUAGE_COOKIE_SECURE = True
    SECURE_SSL_REDIRECT = os.environ.get("GBD_SSL_REDIRECT", "1") == "1"
    SECURE_HSTS_SECONDS = int(os.environ.get("GBD_HSTS_SECONDS", str(365 * 24 * 3600)))
    SECURE_HSTS_INCLUDE_SUBDOMAINS = True
    SECURE_HSTS_PRELOAD = True
    if GBD_BEHIND_PROXY:
        SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")

LOGGING = {
    "version": 1,
    "disable_existing_loggers": False,
    "formatters": {"plain": {"format": "%(asctime)s %(levelname)s %(name)s %(message)s"}},
    "handlers": {"security": {"class": "logging.handlers.RotatingFileHandler", "filename": str(BASE_DIR / "security.log"),
                              "maxBytes": 5 * 1024 * 1024, "backupCount": 5, "formatter": "plain", "encoding": "utf-8"}},
    "loggers": {"django.security": {"handlers": ["security"], "level": "WARNING", "propagate": True},
                "axes": {"handlers": ["security"], "level": "INFO", "propagate": False},
                "gbd.security": {"handlers": ["security"], "level": "INFO", "propagate": False}},
}
