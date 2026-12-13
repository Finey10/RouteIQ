import pytest

from app.services.browserless import BrowserlessConfigError, browserless_ws_endpoint


def test_endpoint_targets_browserless_with_token():
    endpoint = browserless_ws_endpoint(token="test-token")

    assert endpoint.startswith("wss://")
    assert "/chromium/playwright?token=test-token" in endpoint


def test_endpoint_encodes_token_and_strips_trailing_slash():
    endpoint = browserless_ws_endpoint(
        token="a b&c",
        base_url="wss://production-eu.browserless.io/",
    )

    assert endpoint == "wss://production-eu.browserless.io/chromium/playwright?token=a%20b%26c"


def test_missing_token_raises_config_error():
    with pytest.raises(BrowserlessConfigError):
        browserless_ws_endpoint(token="")