"""ASGI entrypoint: ``uvicorn --factory vgame.main:create_app``.

No module-level app: importing this module (tests do) must never read ``backend/.env``.
"""

import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from http import HTTPStatus
from typing import cast

from fastapi import FastAPI, Request, status
from fastapi.exception_handlers import http_exception_handler
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, Response
from starlette.exceptions import HTTPException as StarletteHTTPException

from vgame.api import api_router
from vgame.api.engine import EngineServices, build_engine
from vgame.config import Settings
from vgame.content.repository import load_catalog
from vgame.engine.constants import MAX_PAYLOAD_BYTES
from vgame.security import CONTENT_SECURITY_POLICY, SECURITY_HEADERS, SecurityHeadersMiddleware

DOCS_URL = "/docs"
REDOC_URL = "/redoc"
OPENAPI_URL = "/openapi.json"

# Every route's ceiling, also a future one's. Twice the graph limit: a graph just over its own
# still gets the validator's words (P01), and nothing buffers more than this.
MAX_BODY_BYTES = 2 * MAX_PAYLOAD_BYTES

INTERNAL_ERROR = "Lỗi máy chủ, vui lòng thử lại sau."
INVALID_REQUEST = "Yêu cầu không hợp lệ."
# The framework's own errors (no route, wrong method) carry English reason phrases.
FRAMEWORK_DETAIL_VI = {
    404: "Không tìm thấy đường dẫn.",
    405: "Phương thức này không được hỗ trợ.",
    413: "Dữ liệu gửi lên quá lớn.",
}


async def _invalid_request(_request: Request, exc: Exception) -> JSONResponse:
    # Field paths only: the default body echoes the input and English messages.
    errors = cast(RequestValidationError, exc).errors()  # registered for this type only
    fields = [".".join(str(p) for p in err["loc"]) for err in errors]
    return JSONResponse(
        status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
        content={"detail": INVALID_REQUEST, "fields": fields},
    )


async def _http_error(request: Request, exc: Exception) -> Response:
    # Route details are already Vietnamese; only the default reason phrase is replaced. The body
    # limit words its 413 the way newer Pythons do, which is not this one's phrase.
    error = cast(StarletteHTTPException, exc)  # registered for this type only
    if error.detail in (HTTPStatus(error.status_code).phrase, "Content Too Large"):
        fallback = INTERNAL_ERROR if error.status_code >= 500 else INVALID_REQUEST
        detail = FRAMEWORK_DETAIL_VI.get(error.status_code, fallback)
        error = StarletteHTTPException(error.status_code, detail, error.headers)
    return await http_exception_handler(request, error)


async def _internal_error(_request: Request, _exc: Exception) -> JSONResponse:
    # Generic body only. Starlette re-raises the exception afterwards, so the
    # server log still records the full traceback. This handler runs in
    # ServerErrorMiddleware, outside SecurityHeadersMiddleware, so it sets the headers itself.
    return JSONResponse(
        status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
        content={"detail": INTERNAL_ERROR},
        headers={**SECURITY_HEADERS, "Content-Security-Policy": CONTENT_SECURITY_POLICY},
    )


def _show_app_logs() -> None:
    # uvicorn configures only its own loggers; INFO lines such as the per-run Gemini accounting
    # (engine/runtime.py) would otherwise never reach the server log. Named, so it is added once.
    log = logging.getLogger("vgame")
    log.setLevel(logging.INFO)
    if not any(handler.get_name() == "vgame" for handler in log.handlers):
        handler = logging.StreamHandler()
        handler.set_name("vgame")
        handler.setFormatter(logging.Formatter("%(levelname)s:     %(name)s: %(message)s"))
        log.addHandler(handler)


def create_app(
    settings: Settings | None = None,
    engine: EngineServices | None = None,
) -> FastAPI:
    """``engine`` is for tests (fakes); by default it is built here."""
    settings = settings or Settings()
    _show_app_logs()
    load_catalog()  # Fail fast: invalid content must stop startup, not a request.

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        # Built here, not at import: loading the index/reranker must not slow `import vgame.main`.
        app.state.engine = engine or build_engine(settings)
        yield
        await app.state.engine.aclose()

    docs = settings.docs_enabled
    app = FastAPI(
        title="V-Game API",
        version="0.2.0",
        docs_url=DOCS_URL if docs else None,
        redoc_url=REDOC_URL if docs else None,
        openapi_url=OPENAPI_URL if docs else None,
        swagger_ui_oauth2_redirect_url=None,
        max_body_size=MAX_BODY_BYTES,
        lifespan=lifespan,
    )
    app.add_exception_handler(Exception, _internal_error)
    app.add_exception_handler(RequestValidationError, _invalid_request)
    app.add_exception_handler(StarletteHTTPException, _http_error)

    # Middleware added last runs outermost: security headers wrap CORS responses too.
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        # POST only for /api/runs; JSON bodies and SSE reconnects need these request headers.
        allow_methods=["GET", "POST"],
        allow_headers=["Content-Type", "Class-Code", "Idempotency-Key", "Last-Event-ID"],
        # Not CORS-safelisted: the workbench words a 429's wait from it.
        expose_headers=["Retry-After"],
        allow_credentials=False,
    )
    app.add_middleware(
        SecurityHeadersMiddleware, csp_exempt_paths=(DOCS_URL, REDOC_URL) if docs else ()
    )

    app.include_router(api_router)
    return app
