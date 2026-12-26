import asyncio
from typing import cast

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from starlette.types import Message

from vgame.config import Settings
from vgame.main import MAX_BODY_BYTES, create_app

EXPECTED_HEADERS = {
    "x-content-type-options": "nosniff",
    "referrer-policy": "no-referrer",
    "x-frame-options": "DENY",
    "content-security-policy": "default-src 'none'; frame-ancestors 'none'",
    "cross-origin-resource-policy": "same-site",
}


@pytest.mark.parametrize("path", ["/api/health", "/api/zones", "/api/zones/nope", "/missing"])
def test_security_headers_on_every_response(client: TestClient, path: str) -> None:
    response = client.get(path)

    for name, value in EXPECTED_HEADERS.items():
        assert response.headers.get(name) == value, name


def test_cors_echoes_allowed_origin(client: TestClient, allowed_origin: str) -> None:
    response = client.get("/api/zones", headers={"Origin": allowed_origin})

    assert response.headers["access-control-allow-origin"] == allowed_origin
    assert "access-control-allow-credentials" not in response.headers
    assert "Origin" in response.headers["vary"]


def test_cors_ignores_disallowed_origin(client: TestClient) -> None:
    response = client.get("/api/zones", headers={"Origin": "https://evil.example"})

    assert response.status_code == 200
    assert "access-control-allow-origin" not in response.headers


# POST exists only for /api/runs (CORSMiddleware cannot scope methods per path).
@pytest.mark.parametrize(
    ("method", "expected_status"), [("GET", 200), ("POST", 200), ("PUT", 400), ("DELETE", 400)]
)
def test_cors_preflight_allows_only_get_and_post(
    client: TestClient, allowed_origin: str, method: str, expected_status: int
) -> None:
    response = client.options(
        "/api/zones",
        headers={"Origin": allowed_origin, "Access-Control-Request-Method": method},
    )

    assert response.status_code == expected_status


def test_cors_preflight_allows_the_headers_a_run_is_sent_with(
    client: TestClient, allowed_origin: str
) -> None:
    # A frontend on another origin than the API (VITE_API_BASE_URL): one header missing here and
    # the browser never sends the run.
    response = client.options(
        "/api/runs",
        headers={
            "Origin": allowed_origin,
            "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "class-code,content-type,idempotency-key",
        },
    )

    assert response.status_code == 200, response.text


@pytest.mark.parametrize("path", ["/docs", "/redoc", "/openapi.json"])
def test_docs_disabled_in_production(settings: Settings, path: str) -> None:
    with TestClient(create_app(settings.model_copy(update={"env": "production"}))) as client:
        assert client.get(path).status_code == 404


def test_docs_served_in_development_without_csp(settings: Settings) -> None:
    with TestClient(create_app(settings.model_copy(update={"env": "development"}))) as client:
        response = client.get("/docs")

    assert response.status_code == 200
    assert "content-security-policy" not in response.headers
    assert response.headers["x-content-type-options"] == "nosniff"


def test_unhandled_error_hides_details(settings: Settings) -> None:
    app = create_app(settings.model_copy(update={"env": "production"}))

    async def boom() -> None:
        raise RuntimeError("secret internal detail")

    app.add_api_route("/api/boom", boom)

    with TestClient(app, raise_server_exceptions=False) as client:
        response = client.get("/api/boom")

    assert response.status_code == 500
    assert response.json() == {"detail": "Lỗi máy chủ, vui lòng thử lại sau."}
    assert "secret internal detail" not in response.text
    assert "Traceback" not in response.text
    # ServerErrorMiddleware sits outside user middleware, so the handler must add these itself.
    for name, value in EXPECTED_HEADERS.items():
        assert response.headers.get(name) == value, name


CHUNK = b" " * (64 * 1024)
OFFERED = 64 * len(CHUNK)  # 4 MB, far past any real body


async def _post_without_end(app: FastAPI, path: str) -> tuple[int, int]:
    """(status, bytes the app took) of a POST whose body keeps coming, its length undeclared."""
    taken = status = 0

    async def receive() -> Message:
        nonlocal taken
        taken += len(CHUNK)
        return {"type": "http.request", "body": CHUNK, "more_body": taken < OFFERED}

    async def send(message: Message) -> None:
        nonlocal status
        if message["type"] == "http.response.start":
            status = message["status"]

    scope = {
        "type": "http",
        "http_version": "1.1",
        "method": "POST",
        "scheme": "http",
        "path": path,
        "raw_path": path.encode(),
        "root_path": "",
        "query_string": b"level=grounded-citation",
        "headers": [(b"content-type", b"application/json")],
        "client": ("127.0.0.1", 1),
        "server": ("testserver", 80),
    }
    await app(scope, receive, send)
    return status, taken


def test_no_post_route_buffers_a_body_without_end(client: TestClient) -> None:
    # 512 MB on Render free: one route that reads whatever it is sent can take the server down.
    app = cast(FastAPI, client.app)
    posts = [path for path, item in app.openapi()["paths"].items() if "post" in item]
    assert "/api/quota/refund" in posts  # the list is the app's own
    for path in posts:
        status, taken = asyncio.run(_post_without_end(app, path.replace("{run_id}", "0" * 32)))
        assert taken <= MAX_BODY_BYTES + len(CHUNK), path
        assert 400 <= status < 500, path


def test_a_body_over_the_limit_is_a_vietnamese_413(client: TestClient) -> None:
    pieces = MAX_BODY_BYTES // 1024 + 1
    response = client.post(
        "/api/quota/refund",
        content=(b" " * 1024 for _ in range(pieces)),
        headers={"Content-Type": "application/json"},
    )

    assert response.status_code == 413
    assert response.json() == {"detail": "Dữ liệu gửi lên quá lớn."}
    for name, value in EXPECTED_HEADERS.items():
        assert response.headers.get(name) == value, name
