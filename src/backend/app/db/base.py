from __future__ import annotations

from collections.abc import AsyncIterator
from typing import Any
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

from sqlalchemy import event, text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.ext.asyncio import (
    AsyncEngine,
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)
from sqlalchemy.orm import DeclarativeBase

from app.core.config import get_settings
from app.core.logging import instrument_db_engine


class Base(DeclarativeBase):
    """SQLAlchemy 2.0 declarative base for all HireLoop AI backend models."""


_cached_url: str | None = None
_cached_engine: AsyncEngine | None = None
_cached_session_factory: async_sessionmaker[AsyncSession] | None = None


def _attach_sqlite_pragma_listener(engine: AsyncEngine) -> None:
    @event.listens_for(engine.sync_engine, "connect")
    def _set_sqlite_pragma(dbapi_connection: Any, _connection_record: Any) -> None:
        cursor = dbapi_connection.cursor()
        try:
            cursor.execute("PRAGMA foreign_keys=ON")
        finally:
            cursor.close()


def _prepare_async_engine_args(raw_url: str) -> tuple[str, dict[str, Any]]:
    """Build SQLAlchemy async engine URL + kwargs (Neon PgBouncer & SSL safe)."""
    url = raw_url.strip()
    lower_url = url.lower()

    if lower_url.startswith("sqlite"):
        return url, {"future": True}

    if lower_url.startswith("postgres://"):
        url = "postgresql+asyncpg://" + url[len("postgres://") :]
    elif lower_url.startswith("postgresql://"):
        url = "postgresql+asyncpg://" + url[len("postgresql://") :]

    engine_kwargs: dict[str, Any] = {
        "future": True,
        "pool_pre_ping": True,
        "pool_recycle": 300,
        "pool_size": 5,
        "max_overflow": 10,
    }

    if url.lower().startswith("postgresql+asyncpg://"):
        connect_args: dict[str, Any] = {
            "statement_cache_size": 0,
        }
        parsed = urlsplit(url)
        if parsed.query:
            filtered_params: list[tuple[str, str]] = []
            for key, value in parse_qsl(parsed.query, keep_blank_values=True):
                key_lower = key.lower()
                if key_lower == "sslmode":
                    if value.lower() in {"require", "verify-ca", "verify-full", "prefer"}:
                        connect_args["ssl"] = "require"
                    elif value.lower() == "disable":
                        connect_args["ssl"] = False
                elif key_lower == "channel_binding":
                    # asyncpg does not accept libpq's channel_binding query param
                    continue
                else:
                    filtered_params.append((key, value))
            url = urlunsplit(
                (
                    parsed.scheme,
                    parsed.netloc,
                    parsed.path,
                    urlencode(filtered_params),
                    parsed.fragment,
                )
            )
        engine_kwargs["connect_args"] = connect_args

    return url, engine_kwargs


def get_engine() -> AsyncEngine:
    global _cached_url, _cached_engine, _cached_session_factory

    settings = get_settings()
    target_url = settings.database_url

    if _cached_engine is None or _cached_url != target_url:
        effective_url, engine_kwargs = _prepare_async_engine_args(target_url)
        engine = create_async_engine(effective_url, **engine_kwargs)
        if effective_url.lower().startswith("sqlite"):
            _attach_sqlite_pragma_listener(engine)
        instrument_db_engine(engine)
        _cached_url = target_url
        _cached_engine = engine
        _cached_session_factory = async_sessionmaker(
            bind=engine,
            class_=AsyncSession,
            expire_on_commit=False,
        )

    return _cached_engine


def get_session_factory() -> async_sessionmaker[AsyncSession]:
    get_engine()
    assert _cached_session_factory is not None
    return _cached_session_factory


async def dispose_engine() -> None:
    global _cached_url, _cached_engine, _cached_session_factory

    if _cached_engine is not None:
        await _cached_engine.dispose()
    _cached_url = None
    _cached_engine = None
    _cached_session_factory = None


async def get_db_session() -> AsyncIterator[AsyncSession]:
    """FastAPI dependency yielding an async SQLAlchemy session."""
    session_factory = get_session_factory()
    async with session_factory() as session:
        yield session


async def init_db_tables() -> None:
    """Create all ORM tables cleanly (used for local SQLite dev startup)."""
    # Ensure all ORM models are registered on Base.metadata before create_all
    import app.db.models  # noqa: F401

    engine = get_engine()
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
        if engine.dialect.name == "sqlite":
            cols_res = await conn.execute(text("PRAGMA table_info(candidate_documents)"))
            col_names = {row[1] for row in cols_res.fetchall()}
            if "file_bytes" not in col_names:
                await conn.execute(
                    text("ALTER TABLE candidate_documents ADD COLUMN file_bytes BLOB")
                )


async def check_db_connection() -> bool:
    """Verify live database connectivity (and pgvector extension on PostgreSQL)."""
    try:
        engine = get_engine()
        async with engine.connect() as conn:
            await conn.execute(text("SELECT 1"))
            if engine.dialect.name == "postgresql":
                ext_res = await conn.execute(
                    text("SELECT 1 FROM pg_extension WHERE extname = 'vector'")
                )
                if ext_res.scalar_one_or_none() != 1:
                    return False
        return True
    except (SQLAlchemyError, OSError):
        return False
