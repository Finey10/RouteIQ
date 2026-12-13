"""Minimal runnable Browserless example for RouteIQ.

Connects to a Browserless managed browser and prints the title of a public page.
Run it from the backend folder:

    pip install -r requirements.txt
    $env:BROWSERLESS_TOKEN = "<your token>"    # or put BROWSERLESS_TOKEN in backend/.env
    python scripts/browserless_example.py
"""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.services.browserless import (  # noqa: E402
    BrowserlessConfigError,
    browserless_ws_endpoint,
    capture_page_title,
)

PUBLIC_PAGE_URL = "https://example.com/"


def main() -> int:
    try:
        endpoint = browserless_ws_endpoint()
    except BrowserlessConfigError as exc:
        print(f"Configuration error: {exc}")
        return 1

    # Print the host only, never the token.
    print(f"Connecting to Browserless at {endpoint.split('?')[0]} ...")
    title = capture_page_title(PUBLIC_PAGE_URL)
    print(f"The page's title is: {title}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())