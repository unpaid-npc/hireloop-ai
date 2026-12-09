from __future__ import annotations

import json

import httpx
from fastapi.testclient import TestClient

from app.core.config import Settings, get_settings
from app.main import app
from app.routers.phase_b import get_career_ops_client_dep
from app.services.cache import get_cache_service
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


def test_settings_default_port_and_allowed_cors_origins() -> None:
    default_settings = Settings(_env_file=None)
    assert default_settings.port == 8002
    assert "http://127.0.0.1:5174" in default_settings.allowed_cors_origins
    assert "http://localhost:5174" in default_settings.allowed_cors_origins

    custom_settings = Settings(
        _env_file=None,
        frontend_base_url="https://app.hireloop.example/",
        cors_extra_origins=(
            "https://app.hireloop.example, https://staging.hireloop.example/ , "
            "http://127.0.0.1:5174, , invalid-origin"
        ),
    )
    origins = custom_settings.allowed_cors_origins
    assert "https://app.hireloop.example" in origins
    assert "https://staging.hireloop.example" in origins
    assert "invalid-origin" not in origins
    assert len(origins) == len(set(origins))


def test_phase_b_routes_pass_per_route_timeout_seconds() -> None:
    recorded_timeouts: list[tuple[str, float | None]] = []

    class RecordingCareerOpsClient(CareerOpsClient):
        async def scan_jobs(
            self,
            payload: dict,
            request_id: str | None = None,
            timeout_seconds: float | None = None,
        ) -> dict:
            recorded_timeouts.append(("scan", timeout_seconds))
            return {"jobs": [], "repost_clusters": []}

        async def evaluate_job(
            self,
            payload: dict,
            request_id: str | None = None,
            timeout_seconds: float | None = None,
        ) -> dict:
            recorded_timeouts.append(("evaluate", timeout_seconds))
            return {"status": "evaluated", "score": 4.2, "final_decision": "Apply"}

        async def tailor_resume(
            self,
            payload: dict,
            request_id: str | None = None,
            timeout_seconds: float | None = None,
        ) -> dict:
            recorded_timeouts.append((f"tailor:{payload.get('mode')}", timeout_seconds))
            return {"pdf_base64": "", "page_count": 1}

    settings = Settings(
        _env_file=None,
        career_ops_base_url="http://127.0.0.1:8001",
        career_ops_internal_api_key=SYNTHETIC_KEY,
    )
    recording_client = RecordingCareerOpsClient(settings=settings)
    app.dependency_overrides[get_career_ops_client_dep] = lambda: recording_client

    try:
        with TestClient(app) as client:
            hdr = {"Authorization": "Bearer dev-token-cand_03_timeout"}
            assert client.post("/api/v1/phase-b/jobs/scan", headers=hdr, json={}).status_code == 200
            assert (
                client.post(
                    "/api/v1/phase-b/jobs/scan",
                    headers=hdr,
                    json={"options": {"verify_liveness": True}},
                ).status_code
                == 200
            )
            assert client.post("/api/v1/phase-b/jobs/evaluate", headers=hdr, json={}).status_code == 200
            assert (
                client.post(
                    "/api/v1/phase-b/resumes/tailor",
                    headers=hdr,
                    json={"mode": "tailor_and_render"},
                ).status_code
                == 200
            )
            assert (
                client.post(
                    "/api/v1/phase-b/resumes/tailor",
                    headers=hdr,
                    json={"mode": "render_payload"},
                ).status_code
                == 200
            )
            assert (
                client.post(
                    "/api/v1/phase-b/resumes/tailor",
                    headers=hdr,
                    json={"mode": "render_payload", "render_options": {"timeout_ms": 60_000}},
                ).status_code
                == 200
            )
    finally:
        app.dependency_overrides.clear()

    assert recorded_timeouts == [
        ("scan", 120.0),
        ("scan", 190.0),
        ("evaluate", 95.0),
        ("tailor:tailor_and_render", 125.0),
        ("tailor:render_payload", 45.0),
        ("tailor:render_payload", 70.0),
    ]


def test_phase_b_scan_cache_hit_dedup_and_bypass_stripping() -> None:
    get_cache_service()._memory_store.clear()
    upstream_payloads: list[dict] = []

    def handler(req: httpx.Request) -> httpx.Response:
        assert req.url.path == "/internal/jobs/scan"
        body = json.loads(req.content.decode("utf-8"))
        upstream_payloads.append(body)
        call_num = len(upstream_payloads)
        return httpx.Response(
            200,
            json={
                "partial_failure": False,
                "summary": {"total_found": 3},
                "jobs": [
                    {
                        "company": "Razorpay",
                        "title": f"Backend Engineer v{call_num}",
                        "url": "https://job-boards.greenhouse.io/razorpaysoftwareprivatelimited/jobs/101?utm=1",
                        "canonical_key": "https://job-boards.greenhouse.io/razorpaysoftwareprivatelimited/jobs/101",
                    },
                    {
                        "company": "Razorpay",
                        "title": "Backend Engineer Duplicate",
                        "url": "https://job-boards.greenhouse.io/razorpaysoftwareprivatelimited/jobs/101?utm=2",
                        "canonical_key": "https://job-boards.greenhouse.io/razorpaysoftwareprivatelimited/jobs/101",
                    },
                    {
                        "company": "CRED",
                        "title": "SDE Intern",
                        "url": "https://jobs.lever.co/cred/202",
                        "canonical_key": "https://jobs.lever.co/cred/202",
                    },
                ],
                "repost_clusters": [],
            },
        )

    app.dependency_overrides[get_career_ops_client_dep] = lambda: _make_client(handler)
    try:
        with TestClient(app) as client:
            hdr = {"Authorization": "Bearer dev-token-cand_04_cache"}
            base_payload = {
                "portals_config": {
                    "tracked_companies": [
                        {
                            "name": "Razorpay",
                            "careers_url": "https://job-boards.greenhouse.io/razorpaysoftwareprivatelimited",
                            "provider": "greenhouse",
                            "enabled": True,
                        }
                    ]
                },
                "prior_scan_history": [],
                "options": {"since_days": 30},
            }

            first = client.post("/api/v1/phase-b/jobs/scan", headers=hdr, json=base_payload)
            assert first.status_code == 200
            first_body = first.json()
            assert first_body["cache_hit"] is False
            assert len(first_body["jobs"]) == 2
            assert [j["title"] for j in first_body["jobs"]] == [
                "Backend Engineer v1",
                "SDE Intern",
            ]
            assert len(upstream_payloads) == 1

            # Omitting empty prior_scan_history should match the same normalized cache key
            second = client.post(
                "/api/v1/phase-b/jobs/scan",
                headers=hdr,
                json={
                    "portals_config": base_payload["portals_config"],
                    "options": {"since_days": 30},
                },
            )
            assert second.status_code == 200
            second_body = second.json()
            assert second_body["cache_hit"] is True
            assert [j["title"] for j in second_body["jobs"]] == [
                "Backend Engineer v1",
                "SDE Intern",
            ]
            assert len(upstream_payloads) == 1

            # bypass_cache=True must skip cache, strip bypass_cache before calling :8001, and refresh cache
            third = client.post(
                "/api/v1/phase-b/jobs/scan",
                headers=hdr,
                json={
                    **base_payload,
                    "options": {"since_days": 30, "bypass_cache": True},
                },
            )
            assert third.status_code == 200
            third_body = third.json()
            assert third_body["cache_hit"] is False
            assert third_body["jobs"][0]["title"] == "Backend Engineer v2"
            assert len(upstream_payloads) == 2
            assert "bypass_cache" not in upstream_payloads[1].get("options", {})
            assert upstream_payloads[1]["options"] == {"since_days": 30}

            # Non-empty prior_scan_history must produce a distinct cache key (cache miss)
            fourth = client.post(
                "/api/v1/phase-b/jobs/scan",
                headers=hdr,
                json={
                    **base_payload,
                    "prior_scan_history": [
                        {"url": "https://jobs.lever.co/cred/202", "status": "added"}
                    ],
                },
            )
            assert fourth.status_code == 200
            assert fourth.json()["cache_hit"] is False
            assert len(upstream_payloads) == 3
    finally:
        app.dependency_overrides.clear()
        get_cache_service()._memory_store.clear()


def test_phase_b_scan_skips_caching_on_partial_failure_or_empty_jobs() -> None:
    get_cache_service()._memory_store.clear()
    responses = [
        {
            "partial_failure": True,
            "jobs": [
                {
                    "company": "Freshworks",
                    "title": "Software Engineer",
                    "canonical_key": "https://careers.smartrecruiters.com/freshworks/1",
                }
            ],
        },
        {
            "partial_failure": False,
            "jobs": [],
        },
        {
            "partial_failure": False,
            "jobs": [
                {
                    "company": "Freshworks",
                    "title": "Software Engineer",
                    "canonical_key": "https://careers.smartrecruiters.com/freshworks/1",
                }
            ],
        },
    ]
    call_count = 0

    def handler(_req: httpx.Request) -> httpx.Response:
        nonlocal call_count
        idx = min(call_count, len(responses) - 1)
        call_count += 1
        return httpx.Response(200, json=responses[idx])

    app.dependency_overrides[get_career_ops_client_dep] = lambda: _make_client(handler)
    try:
        with TestClient(app) as client:
            hdr = {"Authorization": "Bearer dev-token-cand_05_partial"}
            scan_body = {
                "portals_config": {
                    "tracked_companies": [
                        {
                            "name": "Freshworks",
                            "careers_url": "https://careers.smartrecruiters.com/freshworks",
                            "provider": "smartrecruiters",
                            "enabled": True,
                        }
                    ]
                }
            }

            # 1st call: partial_failure=True -> not cached
            r1 = client.post("/api/v1/phase-b/jobs/scan", headers=hdr, json=scan_body)
            assert r1.status_code == 200
            assert r1.json()["cache_hit"] is False
            assert r1.json()["partial_failure"] is True

            # 2nd call: hits upstream again -> empty jobs -> not cached
            r2 = client.post("/api/v1/phase-b/jobs/scan", headers=hdr, json=scan_body)
            assert r2.status_code == 200
            assert r2.json()["cache_hit"] is False
            assert r2.json()["jobs"] == []

            # 3rd call: hits upstream again -> clean non-empty -> cached
            r3 = client.post("/api/v1/phase-b/jobs/scan", headers=hdr, json=scan_body)
            assert r3.status_code == 200
            assert r3.json()["cache_hit"] is False
            assert len(r3.json()["jobs"]) == 1

            # 4th call: served from cache without calling upstream
            r4 = client.post("/api/v1/phase-b/jobs/scan", headers=hdr, json=scan_body)
            assert r4.status_code == 200
            assert r4.json()["cache_hit"] is True
            assert call_count == 3
    finally:
        app.dependency_overrides.clear()
        get_cache_service()._memory_store.clear()