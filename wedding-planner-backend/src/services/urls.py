"""Shared URL builders so link generation can't drift from the frontend router,
plus the edition lookup: which app (Wedi or the full edition) is this request from?

Both editions share this backend, so a link in an email or a Stripe return URL
must point at the edition the couple is actually using. ``frontend_url()``
answers that per request from the Origin / Referer / Host headers, but ONLY for
the fixed hosts below. An unknown host never ends up in a link (a forged Origin
or Host header must not be able to redirect a password-reset email); it falls
back to ``FRONTEND_URL``.
"""
import os
from contextvars import ContextVar
from urllib.parse import urlparse

WEDI_URL = "https://wedi.party"

# host -> (frontend base URL, product name)
_EDITIONS = {
    "wedi.party": (WEDI_URL, "Wedi"),
    "www.wedi.party": (WEDI_URL, "Wedi"),
    "wedi.romanhess1994.workers.dev": (WEDI_URL, "Wedi"),
    "wedding-planner-frontend.romanhess1994.workers.dev": (
        "https://wedding-planner-frontend.romanhess1994.workers.dev", "Wedding OS"),
}

_edition: ContextVar = ContextVar("edition", default=None)


def _host_of(value: str | None) -> str:
    value = (value or "").strip()
    if not value:
        return ""
    try:
        return (urlparse(value if "://" in value else f"//{value}").hostname or "").lower()
    except ValueError:
        return ""


def remember_edition(origin: str | None = None, referer: str | None = None,
                     host: str | None = None) -> None:
    """Record the edition of the current request (first allow-listed header wins)."""
    for candidate in (origin, referer, host):
        found = _EDITIONS.get(_host_of(candidate))
        if found:
            _edition.set(found)
            return


class EditionMiddleware:
    """Pure ASGI middleware: remember the edition for the duration of a request."""

    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            return await self.app(scope, receive, send)
        headers = {k.decode("latin-1").lower(): v.decode("latin-1")
                   for k, v in scope.get("headers") or []}
        token = _edition.set(None)
        try:
            remember_edition(headers.get("origin"), headers.get("referer"), headers.get("host"))
            await self.app(scope, receive, send)
        finally:
            _edition.reset(token)


def frontend_url() -> str:
    """Base URL (no trailing slash) of the app this request came from."""
    found = _edition.get()
    if found:
        return found[0]
    return (os.environ.get("FRONTEND_URL") or "http://localhost:5173").rstrip("/")


def product_name() -> str:
    """Product name for emails, matching ``frontend_url()``."""
    found = _edition.get()
    if found:
        return found[1]
    fallback = _EDITIONS.get(_host_of(os.environ.get("FRONTEND_URL")))
    return fallback[1] if fallback else "Wedi"


def rsvp_link(frontend_url: str, token: str) -> str:
    """Build the guest RSVP invitation link. Must match the frontend's
    top-level `/rsvp/:token` route (see wedding-planner-frontend/src/App.jsx)."""
    return f"{frontend_url}/rsvp/{token}"
