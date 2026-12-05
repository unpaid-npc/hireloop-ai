from __future__ import annotations

import httpx
from fastapi.testclient import TestClient

from app.core.config import Settings, get_settings
from app.main import app
from app.routers.phase_b import get_career_ops_client_dep
from app.services.career_ops_client import CareerOpsClient

AUTH_HEADER = {"Authorization": "Bearer dev-token-cand_01_aarav"}
SYNTHETIC_KEY = "synthetic-internal-key-bridge-test-123"


def _make_client(handler) -> CareerOpsClient:
    settings = Settings(
        _env_file=None,
        career_ops_base_url="http://127.0.0.1:8001",
        career_ops_internal_api_key=SYNTHETIC_KEY,
        career_ops_timeout_seconds=15.0,
    )
    return CareerOpsClient(settings=settings, transport=httpx.MockTransport(handler))


def test_phase_b_routes_require_bearer_auth() -> None:
    with TestClient(app) as client:
        assert client.get("/api/v1/phase-b/health").status_code == 401
        assert client.post("/api/v1/phase-b/jobs/scan", json={}).status_code == 401
        assert client.post("/api/v1/phase-b/jobs/evaluate", json={}).status_code == 401
        assert client.post("/api/v1/phase-b/resumes/tailor", json={}).status_code == 401


def test_phase_b_health_online_and_offline_fallback() -> None:
    def ok_handler(_req: httpx.Request) -> httpx.Response:
        return httpx.Response(200, json={"status": "ok", "service": "career-ops-engine"})

    def offline_handler(req: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("Connection refused", request=req)

    app.dependency_overrides[get_career_ops_client_dep] = lambda: _make_client(ok_handler)
    try:
        with TestClient(app) as client:
            resp = client.get("/api/v1/phase-b/health?probe=fast", headers=AUTH_HEADER)
            assert resp.status_code == 200
            body = resp.json()
            assert body["available"] is True
            assert body["status"] == "ok"
    finally:
        app.dependency_overrides.clear()

    app.dependency_overrides[get_career_ops_client_dep] = lambda: _make_client(offline_handler)
    try:
        with TestClient(app) as client:
            resp = client.get("/api/v1/phase-b/health", headers=AUTH_HEADER)
            assert resp.status_code == 200
            body = resp.json()
            assert body["available"] is False
            assert body["error_code"] == "CAREER_OPS_OFFLINE"
    finally:
        app.dependency_overrides.clear()


def test_phase_b_scan_and_evaluate_happy_paths() -> None:
    seen_paths: list[str] = []

    def handler(req: httpx.Request) -> httpx.Response:
        seen_paths.append(req.url.path)
        assert req.headers.get("X-Internal-Api-Key") == SYNTHETIC_KEY
        if req.url.path == "/internal/jobs/scan":
            return httpx.Response(200, json={"jobs": [{"title": "Backend Engineer"}], "repost_clusters": []})
        if req.url.path == "/internal/jobs/evaluate":
            return httpx.Response(200, json={"status": "evaluated", "score": 4.4, "final_decision": "Apply"})
        return httpx.Response(404)

    app.dependency_overrides[get_career_ops_client_dep] = lambda: _make_client(handler)
    try:
        with TestClient(app) as client:
            scan_resp = client.post(
                "/api/v1/phase-b/jobs/scan",
                headers={**AUTH_HEADER, "X-Request-ID": "req-scan-1"},
                json={"portals_config": {"tracked_companies": []}},
            )
            assert scan_resp.status_code == 200
            assert len(scan_resp.json()["jobs"]) == 1

            eval_resp = client.post(
                "/api/v1/phase-b/jobs/evaluate",
                headers={**AUTH_HEADER, "X-Request-ID": "req-eval-1"},
                json={"job": {"jd_text": "Python FastAPI"}, "candidate": {"cv_markdown": "# Aarav Sharma"}},
            )
            assert eval_resp.status_code == 200
            assert eval_resp.json()["score"] == 4.4
    finally:
        app.dependency_overrides.clear()

    assert seen_paths == ["/internal/jobs/scan", "/internal/jobs/evaluate"]


def test_phase_b_offline_returns_503_gracefully() -> None:
    def offline_handler(req: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("Connection refused", request=req)

    app.dependency_overrides[get_career_ops_client_dep] = lambda: _make_client(offline_handler)
    try:
        with TestClient(app) as client:
            resp = client.post(
                "/api/v1/phase-b/jobs/scan",
                headers=AUTH_HEADER,
                json={"portals_config": {}},
            )
            assert resp.status_code == 503
            assert resp.json()["detail"]["error_code"] == "CAREER_OPS_OFFLINE"
    finally:
        app.dependency_overrides.clear()


def test_phase_b_tailor_preserves_422_fact_check_blocked_and_rejects_skip_flag() -> None:
    def fact_block_handler(_req: httpx.Request) -> httpx.Response:
        return httpx.Response(
            422,
            json={
                "error": {
                    "code": "FACT_CHECK_BLOCKED",
                    "message": "Fabricated claim blocked.",
                    "retryable": False,
                    "details": {"verdict": "block", "invented": ["99%"], "unsupported_facts": []},
                }
            },
        )

    app.dependency_overrides[get_career_ops_client_dep] = lambda: _make_client(fact_block_handler)
    try:
        with TestClient(app) as client:
            skip_resp = client.post(
                "/api/v1/phase-b/resumes/tailor",
                headers=AUTH_HEADER,
                json={"mode": "render_payload", "skip_fact_check": True},
            )
            assert skip_resp.status_code == 400
            assert skip_resp.json()["detail"]["error_code"] == "VALIDATION_ERROR"

            block_resp = client.post(
                "/api/v1/phase-b/resumes/tailor",
                headers=AUTH_HEADER,
                json={"mode": "render_payload", "candidate": {"cv_markdown": "# Aarav Sharma"}},
            )
            assert block_resp.status_code == 422
            detail = block_resp.json()["detail"]
            assert detail["error_code"] == "FACT_CHECK_BLOCKED"
            assert detail["details"]["invented"] == ["99%"]
    finally:
        app.dependency_overrides.clear()


def test_phase_b_rate_limit_enforced(monkeypatch) -> None:
    monkeypatch.setenv("RATE_LIMIT_PER_MIN", "2")
    get_settings.cache_clear()

    def ok_handler(_req: httpx.Request) -> httpx.Response:
        return httpx.Response(200, json={"jobs": []})

    app.dependency_overrides[get_career_ops_client_dep] = lambda: _make_client(ok_handler)
    try:
        with TestClient(app) as client:
            hdr = {"Authorization": "Bearer dev-token-cand_02_meera"}
            assert client.post("/api/v1/phase-b/jobs/scan", headers=hdr, json={}).status_code == 200
            assert client.post("/api/v1/phase-b/jobs/scan", headers=hdr, json={}).status_code == 200
            third = client.post("/api/v1/phase-b/jobs/scan", headers=hdr, json={})
            assert third.status_code == 429
            assert third.json()["detail"]["error_code"] == "RATE_LIMIT_EXCEEDED"
    finally:
        app.dependency_overrides.clear()
        get_settings.cache_clear()