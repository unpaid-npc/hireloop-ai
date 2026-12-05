from __future__ import annotations

from collections.abc import AsyncIterator
from typing import Any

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


def get_engine() -> AsyncEngine:
    global _cached_url, _cached_engine, _cached_session_factory

    settings = get_settings()
    target_url = settings.database_url

    if _cached_engine is None or _cached_url != target_url:
        engine = create_async_engine(target_url, future=True)
        if target_url.strip().lower().startswith("sqlite"):
            _attach_sqlite_pragma_listener(engine)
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
    """Verify live database connectivity with a lightweight SELECT 1 probe."""
    try:
        engine = get_engine()
        async with engine.connect() as conn:
            await conn.execute(text("SELECT 1"))
        return True
    except (SQLAlchemyError, OSError):
        return False
