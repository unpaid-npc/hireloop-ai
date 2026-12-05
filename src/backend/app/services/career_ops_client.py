from __future__ import annotations

import logging
import time
from typing import Any, Literal
from uuid import uuid4

import httpx

from app.core.config import Settings, get_settings
from app.core.logging import get_logger, log_structured

logger = get_logger("hireloop.career_ops")

HealthProbe = Literal["fast", "deep"]


class CareerOpsError(Exception):
    """Base exception for Career Engine (:8001) bridge failures."""

    def __init__(
        self,
        *,
        status_code: int,
        error_code: str,
        message: str,
        details: dict[str, Any] | None = None,
        retryable: bool = False,
        request_id: str | None = None,
    ) -> None:
        super().__init__(message)
        self.status_code = status_code
        self.error_code = error_code
        self.message = message
        self.details = details
        self.retryable = retryable
        self.request_id = request_id

    def to_response_dict(self) -> dict[str, Any]:
        payload: dict[str, Any] = {
            "error_code": self.error_code,
            "message": self.message,
            "retryable": self.retryable,
        }
        if self.details is not None:
            payload["details"] = self.details
        if self.request_id:
            payload["request_id"] = self.request_id
        return payload


class CareerOpsUnavailableError(CareerOpsError):
    """Raised when the Career Engine microservice is offline, degraded, or misconfigured."""

    def __init__(
        self,
        *,
        error_code: str = "CAREER_OPS_UNAVAILABLE",
        message: str = "Career Engine microservice is currently unavailable.",
        details: dict[str, Any] | None = None,
        retryable: bool = True,
        request_id: str | None = None,
        status_code: int = 503,
    ) -> None:
        super().__init__(
            status_code=status_code,
            error_code=error_code,
            message=message,
            details=details,
            retryable=retryable,
            request_id=request_id,
        )


class CareerOpsUpstreamError(CareerOpsError):
    """Raised for domain or validation errors returned by Career Engine (e.g. 400, 422, 429)."""


class CareerOpsClient:
    """Async HTTP client bridging HireLoop FastAPI to Repo 2 Career Engine (:8001)."""

    def __init__(
        self,
        settings: Settings | None = None,
        transport: httpx.AsyncBaseTransport | None = None,
    ) -> None:
        resolved = settings if settings is not None else get_settings()
        self._settings = resolved
        self._base_url = resolved.career_ops_base_url.strip().rstrip("/")
        self._api_key = resolved.career_ops_internal_api_key.strip()
        self._timeout_seconds = max(1.0, float(resolved.career_ops_timeout_seconds))
        self._transport = transport
        self._client: httpx.AsyncClient | None = None

    @property
    def is_configured(self) -> bool:
        return (
            bool(self._base_url)
            and bool(self._api_key)
            and not self._api_key.lower().startswith("replace_with_")
        )

    def _get_client(self) -> httpx.AsyncClient:
        if self._client is None:
            self._client = httpx.AsyncClient(
                base_url=self._base_url,
                timeout=httpx.Timeout(self._timeout_seconds),
                transport=self._transport,
            )
        return self._client

    def _build_headers(self, request_id: str, *, has_body: bool) -> dict[str, str]:
        headers = {
            "X-Internal-Api-Key": self._api_key,
            "X-Request-Id": request_id,
            "Accept": "application/json",
        }
        if has_body:
            headers["Content-Type"] = "application/json; charset=utf-8"
        return headers

    @staticmethod
    def _parse_json_safe(response: httpx.Response) -> dict[str, Any] | None:
        try:
            parsed = response.json()
        except ValueError:
            return None
        return parsed if isinstance(parsed, dict) else None

    @staticmethod
    def _extract_error_envelope(
        body: dict[str, Any] | None,
        *,
        fallback_code: str,
        fallback_message: str,
        fallback_retryable: bool,
    ) -> tuple[str, str, dict[str, Any] | None, bool]:
        if isinstance(body, dict) and isinstance(body.get("error"), dict):
            err = body["error"]
            code = str(err.get("code") or fallback_code)
            message = str(err.get("message") or fallback_message)
            raw_details = err.get("details")
            details = raw_details if isinstance(raw_details, dict) else None
            retryable = bool(err.get("retryable", fallback_retryable))
            return code, message, details, retryable
        return fallback_code, fallback_message, None, fallback_retryable

    async def _request(
        self,
        method: str,
        path: str,
        *,
        params: dict[str, Any] | None = None,
        payload: dict[str, Any] | None = None,
        request_id: str | None = None,
        timeout_seconds: float | None = None,
    ) -> dict[str, Any]:
        req_id = (request_id or "").strip() or str(uuid4())

        if not self.is_configured:
            log_structured(
                logger,
                logging.WARNING,
                "[CareerOps] Bridge call skipped because service is not configured",
                request_id=req_id,
                method=method,
                path=path,
                status_code=503,
                error_code="CAREER_OPS_NOT_CONFIGURED",
            )
            raise CareerOpsUnavailableError(
                error_code="CAREER_OPS_NOT_CONFIGURED",
                message=(
                    "Career Engine microservice is not configured "
                    "(set CAREER_OPS_BASE_URL and CAREER_OPS_INTERNAL_API_KEY)."
                ),
                retryable=False,
                request_id=req_id,
            )

        client = self._get_client()
        headers = self._build_headers(req_id, has_body=payload is not None)
        effective_timeout = (
            max(1.0, float(timeout_seconds))
            if timeout_seconds is not None
            else self._timeout_seconds
        )
        started = time.perf_counter()

        try:
            response = await client.request(
                method,
                path,
                params=params,
                json=payload,
                headers=headers,
                timeout=effective_timeout,
            )
        except httpx.TimeoutException as exc:
            elapsed_ms = round((time.perf_counter() - started) * 1000, 2)
            log_structured(
                logger,
                logging.WARNING,
                "[CareerOps] Request timed out",
                request_id=req_id,
                method=method,
                path=path,
                status_code=503,
                elapsed_ms=elapsed_ms,
                error_code="CAREER_OPS_TIMEOUT",
            )
            raise CareerOpsUnavailableError(
                error_code="CAREER_OPS_TIMEOUT",
                message=f"Career Engine request timed out after {effective_timeout:.1f}s.",
                retryable=True,
                request_id=req_id,
            ) from exc
        except httpx.HTTPError as exc:
            elapsed_ms = round((time.perf_counter() - started) * 1000, 2)
            log_structured(
                logger,
                logging.WARNING,
                "[CareerOps] Microservice unreachable",
                request_id=req_id,
                method=method,
                path=path,
                status_code=503,
                elapsed_ms=elapsed_ms,
                error_code="CAREER_OPS_OFFLINE",
            )
            raise CareerOpsUnavailableError(
                error_code="CAREER_OPS_OFFLINE",
                message="Career Engine microservice is offline or unreachable.",
                retryable=True,
                request_id=req_id,
            ) from exc

        elapsed_ms = round((time.perf_counter() - started) * 1000, 2)
        status = response.status_code
        body = self._parse_json_safe(response)

        if 200 <= status < 300:
            if body is None:
                log_structured(
                    logger,
                    logging.ERROR,
                    "[CareerOps] Non-JSON success response received",
                    request_id=req_id,
                    method=method,
                    path=path,
                    status_code=status,
                    elapsed_ms=elapsed_ms,
                    error_code="CAREER_OPS_INVALID_RESPONSE",
                )
                raise CareerOpsUnavailableError(
                    error_code="CAREER_OPS_INVALID_RESPONSE",
                    message="Career Engine returned a non-JSON response.",
                    retryable=True,
                    request_id=req_id,
                )
            log_structured(
                logger,
                logging.INFO,
                "[CareerOps] Request succeeded",
                request_id=req_id,
                method=method,
                path=path,
                status_code=status,
                elapsed_ms=elapsed_ms,
            )
            return body

        if (
            path == "/internal/health"
            and status == 503
            and isinstance(body, dict)
            and body.get("status") == "degraded"
        ):
            log_structured(
                logger,
                logging.WARNING,
                "[CareerOps] Health probe reported degraded state",
                request_id=req_id,
                method=method,
                path=path,
                status_code=status,
                elapsed_ms=elapsed_ms,
                error_code="HEALTH_DEGRADED",
            )
            raise CareerOpsUnavailableError(
                error_code="HEALTH_DEGRADED",
                message="Career Engine health probe reported degraded dependencies.",
                details=body,
                retryable=True,
                request_id=req_id,
            )

        if status in (401, 403):
            log_structured(
                logger,
                logging.ERROR,
                "[CareerOps] Internal API key rejected by microservice",
                request_id=req_id,
                method=method,
                path=path,
                status_code=status,
                elapsed_ms=elapsed_ms,
                error_code="CAREER_OPS_AUTH_MISCONFIGURED",
            )
            raise CareerOpsUnavailableError(
                error_code="CAREER_OPS_AUTH_MISCONFIGURED",
                message=(
                    "Career Engine internal authentication failed. "
                    "Verify CAREER_OPS_INTERNAL_API_KEY."
                ),
                retryable=False,
                request_id=req_id,
            )

        if status in (502, 503, 504):
            code, message, details, retryable = self._extract_error_envelope(
                body,
                fallback_code="CAREER_OPS_UNAVAILABLE",
                fallback_message=f"Career Engine unavailable (HTTP {status}).",
                fallback_retryable=True,
            )
            log_structured(
                logger,
                logging.WARNING,
                "[CareerOps] Upstream transient error",
                request_id=req_id,
                method=method,
                path=path,
                status_code=status,
                elapsed_ms=elapsed_ms,
                error_code=code,
            )
            raise CareerOpsUnavailableError(
                error_code=code,
                message=message,
                details=details,
                retryable=retryable,
                request_id=req_id,
            )

        code, message, details, retryable = self._extract_error_envelope(
            body,
            fallback_code=f"CAREER_OPS_HTTP_{status}",
            fallback_message=f"Career Engine rejected request (HTTP {status}).",
            fallback_retryable=status == 429,
        )
        log_structured(
            logger,
            logging.WARNING,
            "[CareerOps] Upstream domain/validation error",
            request_id=req_id,
            method=method,
            path=path,
            status_code=status,
            elapsed_ms=elapsed_ms,
            error_code=code,
        )
        raise CareerOpsUpstreamError(
            status_code=status,
            error_code=code,
            message=message,
            details=details,
            retryable=retryable,
            request_id=req_id,
        )

    async def health(
        self,
        probe: HealthProbe = "fast",
        request_id: str | None = None,
    ) -> dict[str, Any]:
        if probe not in ("fast", "deep"):
            raise ValueError("probe must be 'fast' or 'deep'")
        cap = 5.0 if probe == "fast" else 20.0
        return await self._request(
            "GET",
            "/internal/health",
            params={"probe": probe},
            request_id=request_id,
            timeout_seconds=min(cap, self._timeout_seconds),
        )

    async def safe_health(
        self,
        probe: HealthProbe = "fast",
        request_id: str | None = None,
    ) -> dict[str, Any]:
        try:
            data = await self.health(probe=probe, request_id=request_id)
            return {"available": True, **data}
        except CareerOpsError as exc:
            status_label = "degraded" if exc.error_code == "HEALTH_DEGRADED" else "unavailable"
            result: dict[str, Any] = {
                "available": False,
                "status": status_label,
                "error_code": exc.error_code,
                "message": exc.message,
                "retryable": exc.retryable,
            }
            if exc.details is not None:
                result["details"] = exc.details
            return result

    async def scan_jobs(
        self,
        payload: dict[str, Any],
        request_id: str | None = None,
        timeout_seconds: float | None = None,
    ) -> dict[str, Any]:
        return await self._request(
            "POST",
            "/internal/jobs/scan",
            payload=payload,
            request_id=request_id,
            timeout_seconds=timeout_seconds,
        )

    async def evaluate_job(
        self,
        payload: dict[str, Any],
        request_id: str | None = None,
        timeout_seconds: float | None = None,
    ) -> dict[str, Any]:
        return await self._request(
            "POST",
            "/internal/jobs/evaluate",
            payload=payload,
            request_id=request_id,
            timeout_seconds=timeout_seconds,
        )

    async def tailor_resume(
        self,
        payload: dict[str, Any],
        request_id: str | None = None,
        timeout_seconds: float | None = None,
    ) -> dict[str, Any]:
        return await self._request(
            "POST",
            "/internal/resumes/tailor",
            payload=payload,
            request_id=request_id,
            timeout_seconds=timeout_seconds,
        )

    async def aclose(self) -> None:
        if self._client is not None:
            await self._client.aclose()
            self._client = None


_cached_client_key: tuple[str, str, float] | None = None
_cached_client: CareerOpsClient | None = None


def get_career_ops_client() -> CareerOpsClient:
    global _cached_client_key, _cached_client

    settings = get_settings()
    target_key = (
        settings.career_ops_base_url.strip().rstrip("/"),
        settings.career_ops_internal_api_key.strip(),
        float(settings.career_ops_timeout_seconds),
    )
    if _cached_client is None or _cached_client_key != target_key:
        _cached_client_key = target_key
        _cached_client = CareerOpsClient(settings=settings)
    return _cached_client


async def reset_career_ops_client() -> None:
    global _cached_client_key, _cached_client

    if _cached_client is not None:
        await _cached_client.aclose()
    _cached_client_key = None
    _cached_client = None