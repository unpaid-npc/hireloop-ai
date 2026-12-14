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
    port: int = 8002
    database_url: str = "sqlite+aiosqlite:///./hireloop_dev.db"
    database_url_unpooled: str | None = None
    redis_url: str = "memory://"
    llm_provider: str = "gemini"
    llm_model_id: str = "gemini-3.5-flash-lite"
    llm_essay_model_id: str = "gemini-3.8-flash"
    gemini_api_key: str = ""
    ollama_base_url: str = "http://127.0.0.1:11434"
    llm_timeout_seconds: float = 12.0
    llm_daily_call_limit: int = 50
    confidence_auto_fill: float = 0.80
    confidence_ghost_text: float = 0.50
    max_label_length: int = 300
    max_fields_per_request: int = 30
    max_edits_per_request: int = 20
    qa_dedup_similarity_threshold: float = 0.92
    max_edit_value_length: int = 2000
    embedding_provider: Literal["auto", "bge-m3", "gemini", "local-hash"] = "auto"
    gemini_embedding_model: str = "gemini-embedding-001"
    qa_similarity_threshold: float = 0.82
    top_k_resume_chunks: int = 3
    jwt_secret: str = "replace_with_random_32_byte_hex"
    rate_limit_per_min: int = 60
    career_ops_base_url: str = "http://127.0.0.1:8001"
    career_ops_internal_api_key: str = ""
    career_ops_timeout_seconds: float = 45.0
    smtp_host: str = ""
    smtp_port: int = 587
    smtp_username: str = ""
    smtp_password: str = ""
    smtp_from_email: str = ""
    smtp_use_tls: bool = True
    jwt_access_expire_minutes: int = 60
    jwt_extension_expire_days: int = 30
    google_client_id: str = ""
    google_client_secret: str = ""
    github_client_id: str = ""
    github_client_secret: str = ""
    frontend_base_url: str = "http://127.0.0.1:5174"
    backend_public_url: str = "http://127.0.0.1:8002"
    cors_extra_origins: str = ""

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
    def is_career_ops_configured(self) -> bool:
        base = self.career_ops_base_url.strip()
        key = self.career_ops_internal_api_key.strip()
        return bool(base) and bool(key) and not key.lower().startswith("replace_with_")

    @property
    def is_smtp_configured(self) -> bool:
        host = self.smtp_host.strip()
        user = self.smtp_username.strip()
        pwd = self.smtp_password.strip()
        sender = (self.smtp_from_email or self.smtp_username).strip()
        return (
            bool(host)
            and bool(user)
            and bool(pwd)
            and bool(sender)
            and not pwd.lower().startswith("replace_with_")
        )

    @property
    def is_google_oauth_configured(self) -> bool:
        client_id = self.google_client_id.strip()
        client_secret = self.google_client_secret.strip()
        return (
            bool(client_id)
            and bool(client_secret)
            and not client_id.lower().startswith("replace_with_")
            and not client_secret.lower().startswith("replace_with_")
        )

    @property
    def is_github_oauth_configured(self) -> bool:
        client_id = self.github_client_id.strip()
        client_secret = self.github_client_secret.strip()
        return (
            bool(client_id)
            and bool(client_secret)
            and not client_id.lower().startswith("replace_with_")
            and not client_secret.lower().startswith("replace_with_")
        )

    @property
    def allowed_cors_origins(self) -> list[str]:
        """Return deduplicated CORS allowlist combining local defaults and env origins."""
        defaults = [
            "http://127.0.0.1:4173",
            "http://localhost:4173",
            "http://127.0.0.1:4174",
            "http://localhost:4174",
            "http://127.0.0.1:5173",
            "http://localhost:5173",
            "http://127.0.0.1:5174",
            "http://localhost:5174",
        ]
        candidates = list(defaults)

        frontend = self.frontend_base_url.strip().rstrip("/")
        if frontend.startswith(("http://", "https://")) and "://" in frontend:
            candidates.append(frontend)

        for raw_origin in self.cors_extra_origins.split(","):
            origin = raw_origin.strip().rstrip("/")
            if origin.startswith(("http://", "https://")) and "://" in origin:
                candidates.append(origin)

        return list(dict.fromkeys(candidates))

    @property
    def effective_migration_database_url(self) -> str:
        unpooled = (self.database_url_unpooled or "").strip()
        return unpooled if unpooled else self.database_url

    @property
    def is_logfire_token_configured(self) -> bool:
        token = (self.logfire_token or "").strip()
        return bool(token) and not token.lower().startswith("replace_with_")

    @property
    def CONFIDENCE_AUTO_FILL(self) -> float:
        return self.confidence_auto_fill

    @property
    def CONFIDENCE_GHOST_TEXT(self) -> float:
        return self.confidence_ghost_text

    @property
    def LLM_DAILY_CALL_LIMIT(self) -> int:
        return self.llm_daily_call_limit

    @property
    def MAX_LABEL_LENGTH(self) -> int:
        return self.max_label_length

    @property
    def MAX_EDITS_PER_REQUEST(self) -> int:
        return self.max_edits_per_request

    @property
    def QA_DEDUP_SIMILARITY_THRESHOLD(self) -> float:
        return self.qa_dedup_similarity_threshold

    @property
    def MAX_EDIT_VALUE_LENGTH(self) -> int:
        return self.max_edit_value_length


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()
