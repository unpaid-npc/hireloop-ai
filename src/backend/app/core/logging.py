from __future__ import annotations

import json
import logging
import re
from datetime import UTC, datetime
from typing import Any

from app.core.config import get_settings

try:
    import logfire
except ImportError:  # pragma: no cover - optional runtime fallback
    logfire = None  # type: ignore[assignment]

REDACTED_VALUE = "[REDACTED]"

SAFE_TELEMETRY_KEYS = frozenset(
    {
        "input_tokens",
        "output_tokens",
        "total_tokens",
        "estimated_tokens",
    }
)

SENSITIVE_KEY_PATTERN = re.compile(
    r"(password|secret|token|authorization|api_key|email|phone|ctc|final_user_value|proposed_value)",
    re.IGNORECASE,
)

LOGFIRE_EXTRA_SCRUBBING_PATTERNS: tuple[str, ...] = (
    "email",
    "phone",
    "ctc",
    "final_user_value",
    "proposed_value",
    "api_key",
    "authorization",
    "jwt_secret",
    "gemini_api_key",
    "logfire_token",
)

_logfire_configured = False
_pydantic_instrumented = False
_instrumented_app_ids: set[int] = set()
_instrumented_engine_ids: set[int] = set()


def scrub_sensitive_dict(data: Any) -> Any:
    """Recursively redact sensitive or PII keys before emitting logs."""
    if isinstance(data, dict):
        scrubbed: dict[str, Any] = {}
        for key, value in data.items():
            key_str = str(key)
            if (
                key_str.lower() not in SAFE_TELEMETRY_KEYS
                and SENSITIVE_KEY_PATTERN.search(key_str)
            ):
                scrubbed[key_str] = REDACTED_VALUE
            else:
                scrubbed[key_str] = scrub_sensitive_dict(value)
        return scrubbed

    if isinstance(data, list):
        return [scrub_sensitive_dict(item) for item in data]

    if isinstance(data, tuple):
        return tuple(scrub_sensitive_dict(item) for item in data)

    return data


class StructuredJsonFormatter(logging.Formatter):
    """Formats log records as single-line JSON with scrubbed extra payloads."""

    def format(self, record: logging.LogRecord) -> str:
        payload: dict[str, Any] = {
            "timestamp": datetime.now(UTC).isoformat(),
            "level": record.levelname,
            "logger": record.name,
            "message": record.getMessage(),
        }

        extra_fields = getattr(record, "extra_fields", None)
        if isinstance(extra_fields, dict):
            payload.update(scrub_sensitive_dict(extra_fields))

        if record.exc_info:
            payload["exception"] = self.formatException(record.exc_info)

        return json.dumps(payload, default=str)


def get_logger(name: str = "hireloop") -> logging.Logger:
    logger = logging.getLogger(name)
    if not logger.handlers:
        handler = logging.StreamHandler()
        handler.setFormatter(StructuredJsonFormatter())
        logger.addHandler(handler)
        logger.setLevel(logging.INFO)
        logger.propagate = False
    return logger


def log_structured(
    logger: logging.Logger,
    level: int,
    message: str,
    **fields: Any,
) -> None:
    logger.log(
        level,
        message,
        extra={"extra_fields": scrub_sensitive_dict(fields)},
    )


def _ensure_logfire_configured() -> bool:
    """Configure Pydantic Logfire once in a fail-safe, secret-scrubbed manner."""
    global _logfire_configured

    if _logfire_configured:
        return True

    obs_logger = get_logger("hireloop.observability")
    if logfire is None:
        log_structured(
            obs_logger,
            logging.WARNING,
            "[HireLoop] Logfire package not installed; skipping observability setup",
        )
        return False

    settings = get_settings()
    token = settings.logfire_token.strip() if settings.is_logfire_token_configured else None
    send_mode: bool | str = "if-token-present" if settings.logfire_send_to_logfire else False

    try:
        logfire.configure(
            token=token,
            send_to_logfire=send_mode,  # type: ignore[arg-type]
            service_name=settings.logfire_service_name,
            environment=settings.app_env,
            console=False,
            scrubbing=logfire.ScrubbingOptions(
                extra_patterns=LOGFIRE_EXTRA_SCRUBBING_PATTERNS,
            ),
        )
        _logfire_configured = True
        return True
    except Exception as exc:  # noqa: BLE001
        log_structured(
            obs_logger,
            logging.WARNING,
            "[HireLoop] Failed to configure Logfire; continuing without telemetry",
            error_type=type(exc).__name__,
        )
        return False


def instrument_db_engine(engine: Any) -> bool:
    """Safely instrument a SQLAlchemy sync or async engine with Logfire."""
    if engine is None or logfire is None:
        return False

    engine_id = id(engine)
    if engine_id in _instrumented_engine_ids:
        return True

    if not _ensure_logfire_configured():
        return False

    obs_logger = get_logger("hireloop.observability")
    try:
        logfire.instrument_sqlalchemy(engine=engine)
        _instrumented_engine_ids.add(engine_id)
        return True
    except Exception as exc:  # noqa: BLE001
        log_structured(
            obs_logger,
            logging.WARNING,
            "[HireLoop] Failed to instrument SQLAlchemy engine with Logfire",
            error_type=type(exc).__name__,
        )
        return False


def configure_observability(
    app: Any | None = None,
    engine: Any | None = None,
) -> bool:
    """Initialize Logfire before instrumenting Pydantic, FastAPI, and optional SQLAlchemy engine."""
    global _pydantic_instrumented

    if not _ensure_logfire_configured():
        return False

    assert logfire is not None
    obs_logger = get_logger("hireloop.observability")

    if not _pydantic_instrumented:
        try:
            logfire.instrument_pydantic()
            _pydantic_instrumented = True
        except Exception as exc:  # noqa: BLE001
            log_structured(
                obs_logger,
                logging.WARNING,
                "[HireLoop] Failed to instrument Pydantic with Logfire",
                error_type=type(exc).__name__,
            )

    if app is not None and id(app) not in _instrumented_app_ids:
        try:
            logfire.instrument_fastapi(app, capture_headers=False)
            _instrumented_app_ids.add(id(app))
        except Exception as exc:  # noqa: BLE001
            log_structured(
                obs_logger,
                logging.WARNING,
                "[HireLoop] Failed to instrument FastAPI app with Logfire",
                error_type=type(exc).__name__,
            )

    if engine is not None:
        instrument_db_engine(engine)

    return True
