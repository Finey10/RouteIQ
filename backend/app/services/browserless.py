"""
Browserless managed-browser service.

Aegis browser workflows can run against a Browserless managed Chromium over the
Chrome DevTools Protocol instead of a locally installed browser. The API token is
read from BROWSERLESS_TOKEN (backend/.env or the environment), so no credential
lives in code or in the repository.
"""

from contextlib import contextmanager
from typing import TYPE_CHECKING, Iterator, Optional
from urllib.parse import quote

from ..config import get_settings

if TYPE_CHECKING:
    from playwright.sync_api import Page

DEFAULT_BROWSERLESS_BASE_URL = "wss://production-sfo.browserless.io"


class BrowserlessConfigError(RuntimeError):
    """Raised when BROWSERLESS_TOKEN is not configured."""


def browserless_ws_endpoint(
    token: Optional[str] = None,
    base_url: Optional[str] = None,
) -> str:
    """Build the Browserless CDP websocket URL with the token as a query parameter."""
    settings = get_settings()
    api_token = (settings.browserless_token if token is None else token).strip()
    host = (base_url or settings.browserless_base_url or DEFAULT_BROWSERLESS_BASE_URL).strip().rstrip("/")

    if not api_token:
        raise BrowserlessConfigError(
            "BROWSERLESS_TOKEN is not set. Add it to backend/.env or set it in the "
            "environment. Get a token from https://browserless.io/account/."
        )

    return f"{host}?token={quote(api_token, safe='')}"


@contextmanager
def browserless_page() -> Iterator["Page"]:
    """Open a page on a Browserless managed browser and close the session on exit."""
    from playwright.sync_api import sync_playwright

    endpoint = browserless_ws_endpoint()

    with sync_playwright() as playwright:
        browser = playwright.chromium.connect_over_cdp(endpoint)
        try:
            # Reuse the remote default context; new_context() drops launch settings.
            context = browser.contexts[0] if browser.contexts else browser.new_context()
            page = context.new_page()
            yield page
        finally:
            browser.close()


def capture_page_title(url: str, timeout_ms: int = 30_000) -> str:
    """Load ``url`` on Browserless and return the rendered page title."""
    with browserless_page() as page:
        page.goto(url, wait_until="domcontentloaded", timeout=timeout_ms)
        return page.title()
