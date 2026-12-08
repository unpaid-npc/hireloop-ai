from __future__ import annotations

from functools import lru_cache
from typing import Literal

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Runtime settings loaded from environment variables and local .env."""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=False,
    )

    app_env: str = "development"
    host: str = "127.0.0.1"
    port: int = 8000
    database_url: str = "sqlite+aiosqlite:///./hireloop_dev.db"
    database_url_unpooled: str | None = None
    redis_url: str = "memory://"
    llm_provider: str = "gemini"
    llm_model_id: str = "gemini-3.5-flash-lite"
    gemini_api_key: str = ""
    ollama_base_url: str = "http://127.0.0.1:11434"
    llm_timeout_seconds: float = 8.0
    llm_daily_call_limit: int = 50
    max_fields_per_request: int = 30
    embedding_provider: Literal["auto", "bge-m3", "gemini", "local-hash"] = "auto"
    gemini_embedding_model: str = "gemini-embedding-001"
    qa_similarity_threshold: float = 0.86
    top_k_resume_chunks: int = 3
    jwt_secret: str = "replace_with_random_32_byte_hex"
    rate_limit_per_min: int = 60

    # Observability (Pydantic Logfire)
    logfire_token: str | None = None
    logfire_service_name: str = "hireloop-backend"
    logfire_send_to_logfire: bool = True

    # Auth (Clerk placeholders — not enforced yet)
    clerk_enabled: bool = False
    clerk_jwks_url: str | None = None
    clerk_issuer: str | None = None

    @property
    def is_development(self) -> bool:
        return self.app_env.strip().lower() == "development"

    @property
    def is_postgres(self) -> bool:
        return self.database_url.strip().lower().startswith(("postgresql", "postgres"))

    @property
    def is_redis_network(self) -> bool:
        return self.redis_url.strip().lower().startswith(("redis://", "rediss://"))

    @property
    def is_llm_configured(self) -> bool:
        provider = self.llm_provider.strip().lower()
        if provider == "ollama":
            return bool(self.ollama_base_url.strip())
        key = self.gemini_api_key.strip()
        return bool(key) and not key.lower().startswith("replace_with_")

    @property
    def effective_migration_database_url(self) -> str:
        unpooled = (self.database_url_unpooled or "").strip()
        return unpooled if unpooled else self.database_url

    @property
    def is_logfire_token_configured(self) -> bool:
        token = (self.logfire_token or "").strip()
        return bool(token) and not token.lower().startswith("replace_with_")


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()
