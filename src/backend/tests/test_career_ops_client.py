from __future__ import annotations

import asyncio
import json
import logging

import httpx
import pytest

from app.core.config import Settings
from app.services.career_ops_client import (
    CareerOpsClient,
    CareerOpsUnavailableError,
    CareerOpsUpstreamError,
    get_career_ops_client,
    reset_career_ops_client,
)

SYNTHETIC_API_KEY = "synthetic-internal-key-do-not-log-999"


def _make_settings(
    *,
    base_url: str = "http://127.0.0.1:8001",
    api_key: str = SYNTHETIC_API_KEY,
    timeout: float = 30.0,
) -> Settings:
    return Settings(
        _env_file=None,
        career_ops_base_url=base_url,
        career_ops_internal_api_key=api_key,
        career_ops_timeout_seconds=timeout,
    )


def test_is_career_ops_configured_validation() -> None:
    assert _make_settings(api_key="").is_career_ops_configured is False
    assert (
        _make_settings(api_key="replace_with_shared_internal_api_key").is_career_ops_configured
        is False
    )
    assert _make_settings(base_url="").is_career_ops_configured is False
    assert _make_settings(api_key=SYNTHETIC_API_KEY).is_career_ops_configured is True


def test_unconfigured_client_raises_503_and_safe_health_degrades() -> None:
    called = False

    def handler(_request: httpx.Request) -> httpx.Response:
        nonlocal called
        called = True
        return httpx.Response(200, json={"status": "ok"})

    async def _run() -> None:
        client = CareerOpsClient(
            settings=_make_settings(api_key="replace_with_shared_internal_api_key"),
            transport=httpx.MockTransport(handler),
        )
        try:
            with pytest.raises(CareerOpsUnavailableError) as exc_info:
                await client.health(probe="fast", request_id="req-unconf-1")
            assert exc_info.value.status_code == 503
            assert exc_info.value.error_code == "CAREER_OPS_NOT_CONFIGURED"

            safe = await client.safe_health(probe="fast", request_id="req-unconf-2")
            assert safe["available"] is False
            assert safe["status"] == "unavailable"
            assert safe["error_code"] == "CAREER_OPS_NOT_CONFIGURED"
        finally:
            await client.aclose()

    asyncio.run(_run())
    assert called is False


def test_offline_and_timeout_map_to_503_unavailable() -> None:
    def offline_handler(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("Connection refused", request=request)

    def timeout_handler(request: httpx.Request) -> httpx.Response:
        raise httpx.ReadTimeout("Timed out", request=request)

    async def _run() -> None:
        offline_client = CareerOpsClient(
            settings=_make_settings(),
            transport=httpx.MockTransport(offline_handler),
        )
        timeout_client = CareerOpsClient(
            settings=_make_settings(timeout=5.0),
            transport=httpx.MockTransport(timeout_handler),
        )
        try:
            with pytest.raises(CareerOpsUnavailableError) as off_exc:
                await offline_client.scan_jobs({"portals_config": {}}, request_id="req-off")
            assert off_exc.value.status_code == 503
            assert off_exc.value.error_code == "CAREER_OPS_OFFLINE"
            assert off_exc.value.retryable is True

            safe = await offline_client.safe_health()
            assert safe["available"] is False
            assert safe["error_code"] == "CAREER_OPS_OFFLINE"

            with pytest.raises(CareerOpsUnavailableError) as to_exc:
                await timeout_client.evaluate_job({"job": {"jd_text": "test"}}, request_id="req-to")
            assert to_exc.value.status_code == 503
            assert to_exc.value.error_code == "CAREER_OPS_TIMEOUT"
            assert to_exc.value.retryable is True
        finally:
            await offline_client.aclose()
            await timeout_client.aclose()

    asyncio.run(_run())


def test_upstream_401_maps_to_503_auth_misconfigured_and_503_health_degraded() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/internal/health":
            return httpx.Response(
                503,
                json={
                    "status": "degraded",
                    "checks": {"playwright_chromium": {"ok": False, "error": "missing binary"}},
                },
            )
        return httpx.Response(
            401,
            json={"error": {"code": "UNAUTHORIZED", "message": "Invalid key", "retryable": False}},
        )

    async def _run() -> None:
        client = CareerOpsClient(
            settings=_make_settings(),
            transport=httpx.MockTransport(handler),
        )
        try:
            with pytest.raises(CareerOpsUnavailableError) as auth_exc:
                await client.evaluate_job({"job": {"jd_text": "x"}}, request_id="req-auth")
            assert auth_exc.value.status_code == 503
            assert auth_exc.value.error_code == "CAREER_OPS_AUTH_MISCONFIGURED"

            safe = await client.safe_health(probe="deep", request_id="req-deg")
            assert safe["available"] is False
            assert safe["status"] == "degraded"
            assert safe["error_code"] == "HEALTH_DEGRADED"
            assert safe["details"]["checks"]["playwright_chromium"]["ok"] is False
        finally:
            await client.aclose()

    asyncio.run(_run())


def test_happy_paths_forward_contract_headers_and_routes() -> None:
    seen: list[tuple[str, str, str, str, str]] = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append(
            (
                request.method,
                request.url.path,
                str(request.url.query.decode("utf-8")),
                request.headers.get("X-Internal-Api-Key", ""),
                request.headers.get("X-Request-Id", ""),
            )
        )
        if request.url.path == "/internal/health":
            return httpx.Response(200, json={"status": "ok", "service": "career-ops-engine"})
        if request.url.path == "/internal/jobs/scan":
            return httpx.Response(200, json={"jobs": [], "repost_clusters": []})
        if request.url.path == "/internal/jobs/evaluate":
            return httpx.Response(200, json={"status": "evaluated", "score": 4.6})
        if request.url.path == "/internal/resumes/tailor":
            return httpx.Response(
                200,
                json={"pdf_base64": "JVBERi0xLjQK", "fact_check": {"verdict": "pass"}},
            )
        return httpx.Response(404)

    async def _run() -> None:
        client = CareerOpsClient(
            settings=_make_settings(),
            transport=httpx.MockTransport(handler),
        )
        try:
            health = await client.safe_health(probe="deep", request_id="req-1")
            assert health["available"] is True
            assert health["status"] == "ok"

            scan = await client.scan_jobs({"portals_config": {}}, request_id="req-2")
            assert "repost_clusters" in scan

            ev = await client.evaluate_job({"job": {"jd_text": "Backend"}}, request_id="req-3")
            assert ev["score"] == 4.6

            tailor = await client.tailor_resume(
                {"mode": "render_payload", "candidate": {"cv_markdown": "# Aarav Sharma"}},
                request_id="req-4",
            )
            assert tailor["fact_check"]["verdict"] == "pass"
        finally:
            await client.aclose()

    asyncio.run(_run())
    assert seen == [
        ("GET", "/internal/health", "probe=deep", SYNTHETIC_API_KEY, "req-1"),
        ("POST", "/internal/jobs/scan", "", SYNTHETIC_API_KEY, "req-2"),
        ("POST", "/internal/jobs/evaluate", "", SYNTHETIC_API_KEY, "req-3"),
        ("POST", "/internal/resumes/tailor", "", SYNTHETIC_API_KEY, "req-4"),
    ]


def test_fact_check_blocked_422_preserves_upstream_details() -> None:
    def handler(_request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            422,
            json={
                "error": {
                    "code": "FACT_CHECK_BLOCKED",
                    "message": "Tailored CV contains unverified claims.",
                    "retryable": False,
                    "details": {
                        "verdict": "block",
                        "invented": ["50k users"],
                        "unsupported_facts": [],
                    },
                    "request_id": "req-fact-1",
                }
            },
        )

    async def _run() -> None:
        client = CareerOpsClient(
            settings=_make_settings(),
            transport=httpx.MockTransport(handler),
        )
        try:
            with pytest.raises(CareerOpsUpstreamError) as exc_info:
                await client.tailor_resume(
                    {"mode": "render_payload", "candidate": {"cv_markdown": "# Aarav Sharma"}},
                    request_id="req-fact-1",
                )
            assert exc_info.value.status_code == 422
            assert exc_info.value.error_code == "FACT_CHECK_BLOCKED"
            assert exc_info.value.retryable is False
            assert exc_info.value.details == {
                "verdict": "block",
                "invented": ["50k users"],
                "unsupported_facts": [],
            }
        finally:
            await client.aclose()

    asyncio.run(_run())


def test_structured_logs_never_leak_api_key_or_cv_pii() -> None:
    records: list[str] = []

    class CaptureHandler(logging.Handler):
        def emit(self, record: logging.LogRecord) -> None:
            extra = getattr(record, "extra_fields", {})
            records.append(json.dumps({"msg": record.getMessage(), "extra": extra}))

    career_logger = logging.getLogger("hireloop.career_ops")
    capture = CaptureHandler()
    career_logger.addHandler(capture)

    def handler(_request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, json={"status": "evaluated", "score": 4.2})

    async def _run() -> None:
        client = CareerOpsClient(
            settings=_make_settings(),
            transport=httpx.MockTransport(handler),
        )
        try:
            await client.evaluate_job(
                {
                    "job": {"jd_text": "FinTech Backend Role"},
                    "candidate": {
                        "cv_markdown": "# Aarav Sharma\nEmail: aarav.synthetic@example.com"
                    },
                },
                request_id="req-log-1",
            )
        finally:
            await client.aclose()

    try:
        asyncio.run(_run())
    finally:
        career_logger.removeHandler(capture)

    combined = "\n".join(records)
    assert "req-log-1" in combined
    assert SYNTHETIC_API_KEY not in combined
    assert "Aarav Sharma" not in combined
    assert "aarav.synthetic@example.com" not in combined


def test_singleton_client_and_reset_lifecycle() -> None:
    async def _run() -> None:
        await reset_career_ops_client()
        c1 = get_career_ops_client()
        c2 = get_career_ops_client()
        assert c1 is c2
        await reset_career_ops_client()
        c3 = get_career_ops_client()
        assert c3 is not c1
        await reset_career_ops_client()

    asyncio.run(_run())