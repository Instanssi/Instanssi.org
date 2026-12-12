from datetime import timedelta
from pathlib import Path
from typing import Any

from celery.schedules import crontab

PROJECT_DIR = Path(__file__).resolve(strict=True).parent
BASE_DIR = PROJECT_DIR.parent

ADMINS = ()
MANAGERS = ADMINS

SITE_ID = 1
USE_I18N = True
USE_L10N = False  # Disable to keep default timestamps
USE_TZ = True

LANGUAGES = [
    ("en", "English"),
    ("fi", "Finnish"),
]
LANGUAGE_CODE = "en"
LOCALE_PATHS = [PROJECT_DIR / "locale"]

# Files
MEDIA_ROOT = BASE_DIR / "content" / "uploads"
MEDIA_URL = "/uploads/"
STATIC_ROOT = BASE_DIR / "content" / "static"
STATIC_URL = "/static/"

# These configuration options are revealed to templates via settings.OPTION_NAME.
TEMPLATE_SETTINGS_EXPORT = ["GOOGLE_API_KEY"]

# We map qr_code library to /qr/ via path mapping, no need for the library to
# add any more path segments.
SERVE_QR_CODE_IMAGE_PATH = ""

# Max size for request body (8M)
DATA_UPLOAD_MAX_MEMORY_SIZE = 8 * 1024 * 1024

# Celery
CELERY_TASK_SERIALIZER = "json"
CELERY_ACCEPT_CONTENT = ["json"]
CELERY_BROKER_CONNECTION_RETRY_ON_STARTUP = True
CELERY_BEAT_SCHEDULE = {
    "check-upcoming-events": {
        "task": "Instanssi.notifications.tasks.check_upcoming_events",
        "schedule": timedelta(minutes=5),
    },
    "cleanup-old-sent-notifications": {
        "task": "Instanssi.notifications.tasks.cleanup_old_sent_notifications",
        "schedule": timedelta(days=1),
    },
    "cleanup-old-audit-logs": {
        "task": "Instanssi.common.tasks.cleanup_old_audit_logs",
        "schedule": crontab(hour=3, minute=0),
    },
}

# Specific media directories (under MEDIA_ROOT)
MEDIA_COMPO_ALTERNATES: str = "kompomaatti/alternates"
MEDIA_COMPO_ENTRIES: str = "kompomaatti/entries"
MEDIA_COMPO_SOURCES: str = "kompomaatti/sources"
MEDIA_COMPO_IMAGES: str = "kompomaatti/images"
MEDIA_PROGRAMME_IMAGES: str = "programme/images"
MEDIA_STORE_IMAGES: str = "store/images"
MEDIA_UPLOAD_FILES: str = "files"

AUTH_PASSWORD_VALIDATORS = [
    {"NAME": "django.contrib.auth.password_validation.UserAttributeSimilarityValidator"},
    {"NAME": "django.contrib.auth.password_validation.MinimumLengthValidator"},
    {"NAME": "django.contrib.auth.password_validation.CommonPasswordValidator"},
    {"NAME": "django.contrib.auth.password_validation.NumericPasswordValidator"},
]

AUTH_USER_MODEL = "users.User"

LOGIN_URL = "/users/login/"

# Shorten session expiration (default is 2 weeks)
SESSION_COOKIE_AGE = 24 * 3600

DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"

COMMON_STATIC_DIR = PROJECT_DIR / "static"
STATICFILES_DIRS = (COMMON_STATIC_DIR,)

COMPRESS_OFFLINE = True
COMPRESS_PRECOMPILERS = (("text/x-scss", "django_libsass.SassCompiler"),)
COMPRESS_STORAGE = "compressor.storage.GzipCompressorFileStorage"

SENTRY_DSN = ""

# VAPID keys for Web Push notifications
VAPID_PUBLIC_KEY = ""
VAPID_PRIVATE_KEY = ""
VAPID_CLAIMS_EMAIL = "admin@instanssi.org"

REST_KNOX = {
    "AUTH_TOKEN_CHARACTER_LENGTH": 64,
    "TOKEN_TTL": timedelta(days=7),
    "TOKEN_LIMIT_PER_USER": 3,
    "AUTO_REFRESH": True,
}

# Default for django 6.0
FORMS_URLFIELD_ASSUME_HTTPS = True

REST_FRAMEWORK = {
    "DEFAULT_PERMISSION_CLASSES": [
        "rest_framework.permissions.IsAuthenticated",
    ],
    "DEFAULT_AUTHENTICATION_CLASSES": [
        "knox.auth.TokenAuthentication",
        "rest_framework.authentication.SessionAuthentication",
    ],
    "DEFAULT_RENDERER_CLASSES": [
        "rest_framework.renderers.JSONRenderer",
        "rest_framework.renderers.BrowsableAPIRenderer",
    ],
    "DEFAULT_PARSER_CLASSES": [
        "rest_framework.parsers.JSONParser",
        "rest_framework.parsers.FormParser",
        "rest_framework.parsers.MultiPartParser",
    ],
    "DEFAULT_THROTTLE_RATES": {
        "login": "5/min",
    },
    "TEST_REQUEST_DEFAULT_FORMAT": "json",
    "DEFAULT_SCHEMA_CLASS": "drf_spectacular.openapi.AutoSchema",
    "EXCEPTION_HANDLER": "Instanssi.api.exception_handler.custom_exception_handler",
    "LIST_SERIALIZER_ERRORS_AS_DICT": False,  # TODO: Migrate store to use the new error format!
}

# OpenAPI
SPECTACULAR_SETTINGS = {
    "TITLE": "Instanssi.org",
    "DESCRIPTION": "Instanssi.org APIv2",
    "VERSION": "2.0.0",
    "SERVE_INCLUDE_SCHEMA": False,
    "COMPONENT_SPLIT_REQUEST": True,
    "PREPROCESSING_HOOKS": ["Instanssi.api.openapi.preprocessor_hook"],
    "SCHEMA_PATH_PREFIX": "/api/v[0-9]",
}

TEMPLATES = [
    {
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        "DIRS": [PROJECT_DIR / "templates"],
        "APP_DIRS": True,
        "OPTIONS": {
            "context_processors": [
                "django.contrib.auth.context_processors.auth",
                "django.template.context_processors.debug",
                "django.template.context_processors.i18n",
                "django.template.context_processors.media",
                "django.template.context_processors.static",
                "django.template.context_processors.tz",
                "django.template.context_processors.request",
                "Instanssi.common.context.settings_export",
                "django.contrib.messages.context_processors.messages",
            ],
        },
    },
]

STATICFILES_FINDERS = (
    "django.contrib.staticfiles.finders.FileSystemFinder",
    "django.contrib.staticfiles.finders.AppDirectoriesFinder",
    "compressor.finders.CompressorFinder",
)

MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "allauth.account.middleware.AccountMiddleware",
    "Instanssi.common.middleware.UserLanguageMiddleware",
    "django.contrib.messages.middleware.MessageMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
    "auditlog.middleware.AuditlogMiddleware",
]

ROOT_URLCONF = "Instanssi.urls"

INSTALLED_APPS = (
    "Instanssi.base_theme.apps.BaseThemeConfig",
    "Instanssi.base_layout",
    "Instanssi.arkisto",
    "Instanssi.main2026",
    "Instanssi.main2027",
    "Instanssi.admin_upload",
    "Instanssi.users.apps.UsersConfig",
    "Instanssi.kompomaatti",
    "Instanssi.ext_blog",
    "Instanssi.ext_programme",
    "Instanssi.ext_mastodon",
    "Instanssi.store",
    "Instanssi.common",
    "Instanssi.notifications",
    "Instanssi.infodesk",
    "imagekit",
    "rest_framework",
    "knox",
    "csvexport",
    "django_filters",
    "crispy_forms",
    "crispy_bootstrap3",
    "crispy_bootstrap5",
    "allauth",
    "allauth.account",
    "allauth.socialaccount",
    "allauth.socialaccount.providers.discord",
    "allauth.socialaccount.providers.google",
    "allauth.socialaccount.providers.github",
    "allauth.socialaccount.providers.steam",
    "allauth.socialaccount.providers.twitch",
    "allauth.socialaccount.providers.openid",  # Required by Steam provider
    "Instanssi.sceneid",  # Custom SceneID provider
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "django.contrib.sites",
    "django.contrib.messages",
    "django.contrib.staticfiles",
    "django.contrib.humanize",
    "django.contrib.admin",
    "compressor",
    "qr_code",
    "auditlog",
    "drf_spectacular",
    "django_cleanup.apps.CleanupConfig",  # Must be last - cleans up files on model delete/update
)

# Generate imagekit thumbnails on save, not on first access
IMAGEKIT_DEFAULT_CACHEFILE_STRATEGY = "imagekit.cachefiles.strategies.Optimistic"

# Authentication backends
AUTHENTICATION_BACKENDS = ("Instanssi.users.backends.SystemUserAwareAuthenticationBackend",)

# Log handlers, insert our own database log handler
LOGGING = {
    "version": 1,
    "disable_existing_loggers": False,
    "formatters": {
        "verbose": {"format": "[%(levelname)s][%(asctime)s] %(module)s: %(message)s"},
    },
    "handlers": {
        "console": {
            "level": "INFO",
            "class": "logging.StreamHandler",
            "formatter": "verbose",
        },
    },
    "loggers": {
        "": {
            "handlers": ["console"],
            "level": "INFO",
            "propagate": False,
        },
    },
}


def make_celery_conf(debug_mode: bool) -> tuple[str, dict[str, Any]]:
    return "redis://127.0.0.1:6379/3", {}


def make_cache_conf(debug_mode: bool) -> dict[str, Any]:
    if debug_mode:
        return {
            "default": {
                "BACKEND": "django.core.cache.backends.locmem.LocMemCache",
                "LOCATION": "unique-snowflake",
            }
        }
    else:
        return {
            "default": {
                "BACKEND": "django.core.cache.backends.redis.RedisCache",
                "LOCATION": "redis://127.0.0.1:6379/2",
            }
        }


def make_email_conf(debug_mode: bool, **smtp_options: Any) -> dict[str, dict[str, Any]]:
    if debug_mode:
        return {"default": {"BACKEND": "django.core.mail.backends.console.EmailBackend"}}
    return {
        "default": {
            "BACKEND": "django.core.mail.backends.smtp.EmailBackend",
            "OPTIONS": smtp_options,
        }
    }


_SENTRY_DENY_TERMS = ["forwarded", "-ip", "remote-", "via", "-user"]


def setup_sentry(conf: dict[str, Any]) -> None:
    import logging

    import sentry_sdk
    from sentry_sdk.integrations.celery import CeleryIntegration
    from sentry_sdk.integrations.django import DjangoIntegration
    from sentry_sdk.integrations.logging import LoggingIntegration
    from sentry_sdk.integrations.redis import RedisIntegration

    sentry_sdk.init(
        dsn=conf.get("SENTRY_DSN"),
        data_collection={
            "user_info": False,
            "cookies": {"mode": "off"},
            "http_bodies": [],
            "http_headers": {"request": {"mode": "denylist", "terms": _SENTRY_DENY_TERMS}},
            "url_query_params": {"mode": "denylist", "terms": _SENTRY_DENY_TERMS},
            "stack_frame_variables": {"mode": "denylist"},
            "database_query_data": False,
            "queues": False,
        },
        integrations=[
            LoggingIntegration(level=None, breadcrumb_level=logging.INFO, event_level=logging.ERROR),
            DjangoIntegration(),
            RedisIntegration(),
            CeleryIntegration(),
        ],
    )


# django-allauth settings
ACCOUNT_EMAIL_VERIFICATION = "mandatory"
ACCOUNT_LOGIN_METHODS = ["username", "email"]
ACCOUNT_SIGNUP_FIELDS = ["email*", "username*", "password1*", "password2*", "first_name", "last_name"]
ACCOUNT_UNIQUE_EMAIL = True
ACCOUNT_SESSION_REMEMBER = True
ACCOUNT_LOGOUT_ON_GET = True
ACCOUNT_ADAPTER = "Instanssi.users.adapters.InstanssiAccountAdapter"
SOCIALACCOUNT_ADAPTER = "Instanssi.users.adapters.InstanssiSocialAccountAdapter"
SOCIALACCOUNT_AUTO_SIGNUP = True
SOCIALACCOUNT_EMAIL_AUTHENTICATION_AUTO_CONNECT = True
LOGIN_REDIRECT_URL = "/users/profile/"
ACCOUNT_FORMS = {
    "login": "Instanssi.users.forms.CrispyLoginForm",
    "signup": "Instanssi.users.forms.CrispySignupForm",
    "reset_password": "Instanssi.users.forms.CrispyResetPasswordForm",
    "reset_password_from_key": "Instanssi.users.forms.CrispyResetPasswordKeyForm",
    "change_password": "Instanssi.users.forms.CrispyChangePasswordForm",
    "set_password": "Instanssi.users.forms.CrispySetPasswordForm",
    "add_email": "Instanssi.users.forms.CrispyAddEmailForm",
}
