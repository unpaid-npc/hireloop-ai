from __future__ import annotations

import logging
import time
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from typing import Any
from uuid import uuid4

from fastapi import Depends, FastAPI, Header, Request, Response, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.core.auth import DEV_TOKEN_PREFIX, get_current_candidate_id
from app.core.config import get_settings
from app.core.logging import configure_observability, get_logger, log_structured
from app.db.base import check_db_connection, dispose_engine, init_db_tables
from app.routers import auth as auth_router
from app.routers import ingestion as ingestion_router
from app.routers import mapping as mapping_router
from app.routers import phase_b as phase_b_router
from app.routers import profile as profile_router
from app.routers import vault as vault_router
from app.services.cache import get_cache_service, reset_cache_service
from app.services.career_ops_client import reset_career_ops_client

logger = get_logger("hireloop.api")


@asynccontextmanager
async def lifespan(_app: FastAPI) -> AsyncIterator[None]:
    settings = get_settings()
    if not settings.is_postgres:
        await init_db_tables()
    try:
        yield
    finally:
        await reset_career_ops_client()
        await reset_cache_service()
        await dispose_engine()


app = FastAPI(
    title="HireLoop AI Backend",
    version="0.1.0",
    description="Human-in-the-Loop Career Page Auto-Fill Assistant & Self-Learning Backend",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://127.0.0.1:4173",
        "http://localhost:4173",
        "http://127.0.0.1:4174",
        "http://localhost:4174",
        "http://127.0.0.1:5173",
        "http://localhost:5173",
        "http://127.0.0.1:5174",
        "http://localhost:5174",
    ],
    allow_origin_regex=r"^chrome-extension://[a-z]{32}$",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(profile_router.router)
app.include_router(mapping_router.router)
app.include_router(ingestion_router.router)
app.include_router(phase_b_router.router)
app.include_router(auth_router.router)
app.include_router(vault_router.router)


@app.middleware("http")
async def request_id_and_logging_middleware(request: Request, call_next: Any) -> Response:
    request_id = request.headers.get("X-Request-ID") or uuid4().hex
    start = time.perf_counter()

    response: Response = await call_next(request)

    elapsed_ms = round((time.perf_counter() - start) * 1000, 2)
    response.headers["X-Request-ID"] = request_id

    log_structured(
        logger,
        logging.INFO,
        "[HireLoop] HTTP request completed",
        request_id=request_id,
        method=request.method,
        path=request.url.path,
        status_code=response.status_code,
        elapsed_ms=elapsed_ms,
    )
    return response


configure_observability(app=app)


@app.get("/health")
async def health_check() -> Any:
    settings = get_settings()
    db_connected = await check_db_connection()
    redis_connected = await get_cache_service().ping()
    payload: dict[str, Any] = {
        "status": "ok" if db_connected else "degraded",
        "database": "connected" if db_connected else "disconnected",
        "pgvector": bool(db_connected and settings.is_postgres),
        "environment": settings.app_env,
        "service": "hireloop-ai-backend",
        "version": "0.1.0",
        "postgres": settings.is_postgres,
        "redis": redis_connected,
        "db_connected": db_connected,
        "storage_mode": "postgres" if settings.is_postgres else "sqlite-dev",
        "cache_mode": "redis" if settings.is_redis_network else "memory-dev",
        "llm_provider": settings.llm_provider,
        "llm_configured": settings.is_llm_configured,
        "api_contract_version": "1.1.0",
        "capabilities": {
            "smtp_otp": settings.is_smtp_configured,
            "google_oauth": settings.is_google_oauth_configured,
            "github_oauth": settings.is_github_oauth_configured,
            "document_vault": True,
            "extension_linking": True,
        },
    }
    if not db_connected:
        return JSONResponse(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            content=payload,
        )
    return payload


@app.get("/api/v1/auth/me")
def auth_me(
    candidate_id: str = Depends(get_current_candidate_id),
    authorization: str | None = Header(default=None),
) -> dict[str, str]:
    token = (authorization or "").strip().split(" ", 1)[-1].strip()
    auth_mode = "development" if token.startswith(DEV_TOKEN_PREFIX) else "jwt"
    return {
        "candidate_id": candidate_id,
        "auth_mode": auth_mode,
    }
