from __future__ import annotations

import sys
from logging.config import fileConfig
from pathlib import Path
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

from sqlalchemy import engine_from_config, pool

from alembic import context

# Ensure src/backend is importable when Alembic runs from any working directory
BACKEND_ROOT = Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

import app.db.models  # noqa: F401
from app.core.config import get_settings
from app.db.base import Base

config = context.config

if config.config_file_name is not None:
    fileConfig(config.config_file_name)

target_metadata = Base.metadata


def _to_sync_database_url(database_url: str) -> str:
    """Normalize SQLAlchemy URL to a sync driver (postgresql+psycopg:// for Postgres)."""
    url = database_url.strip()
    lower_url = url.lower()

    if lower_url.startswith("sqlite+aiosqlite://"):
        return "sqlite://" + url[len("sqlite+aiosqlite://") :]

    if lower_url.startswith("postgresql+asyncpg://"):
        url = "postgresql+psycopg://" + url[len("postgresql+asyncpg://") :]
    elif lower_url.startswith("postgres+asyncpg://"):
        url = "postgresql+psycopg://" + url[len("postgres+asyncpg://") :]
    elif lower_url.startswith("postgresql+psycopg2://"):
        url = "postgresql+psycopg://" + url[len("postgresql+psycopg2://") :]
    elif lower_url.startswith("postgresql://"):
        url = "postgresql+psycopg://" + url[len("postgresql://") :]
    elif lower_url.startswith("postgres://"):
        url = "postgresql+psycopg://" + url[len("postgres://") :]

    if url.lower().startswith("postgresql+psycopg://"):
        parsed = urlsplit(url)
        if parsed.query:
            params: list[tuple[str, str]] = []
            has_sslmode = False
            for key, value in parse_qsl(parsed.query, keep_blank_values=True):
                key_lower = key.lower()
                if key_lower == "sslmode":
                    has_sslmode = True
                    params.append((key, value))
                elif key_lower == "ssl" and not has_sslmode:
                    # Convert asyncpg-style ?ssl=require to libpq/psycopg ?sslmode=require
                    params.append(("sslmode", value))
                    has_sslmode = True
                else:
                    params.append((key, value))
            url = urlunsplit(
                (
                    parsed.scheme,
                    parsed.netloc,
                    parsed.path,
                    urlencode(params),
                    parsed.fragment,
                )
            )

    return url


def _get_migration_url() -> str:
    configured = config.get_main_option("sqlalchemy.url")
    if configured:
        return _to_sync_database_url(configured)
    settings = get_settings()
    raw_url = (settings.database_url_unpooled or "").strip() or settings.database_url
    return _to_sync_database_url(raw_url)


def run_migrations_offline() -> None:
    url = _get_migration_url()
    context.configure(
        url=url,
        target_metadata=target_metadata,
        literal_binds=True,
        dialect_opts={"paramstyle": "named"},
    )

    with context.begin_transaction():
        context.run_migrations()


def run_migrations_online() -> None:
    section = config.get_section(config.config_ini_section, {})
    section["sqlalchemy.url"] = _get_migration_url()

    connectable = engine_from_config(
        section,
        prefix="sqlalchemy.",
        poolclass=pool.NullPool,
    )

    with connectable.connect() as connection:
        context.configure(connection=connection, target_metadata=target_metadata)

        with context.begin_transaction():
            context.run_migrations()


if context.is_offline_mode():
    run_migrations_offline()
else:
    run_migrations_online()
