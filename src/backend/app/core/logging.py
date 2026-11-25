from __future__ import annotations

import json
import logging
import re
from datetime import UTC, datetime
from typing import Any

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
