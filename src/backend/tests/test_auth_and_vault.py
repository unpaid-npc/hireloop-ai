from __future__ import annotations

import asyncio
from pathlib import Path
from typing import Any, Self
from urllib.parse import parse_qs, urlparse

import httpx
from fastapi.testclient import TestClient

from app.core.auth import clear_revoked_tokens_cache
from app.core.config import get_settings
from app.db.base import dispose_engine
from app.main import app
from app.routers import auth as auth_router_mod
from app.services.email_otp import SmtpDeliveryError


def _setup_env(monkeypatch, tmp_path: Path) -> None:
    db_file = tmp_path / "auth_vault_test.db"
    monkeypatch.setenv("DATABASE_URL", f"sqlite+aiosqlite:///{db_file.as_posix()}")
    monkeypatch.setenv("JWT_SECRET", "test_secret_key_for_phase_b_auth_32bytes")
    monkeypatch.setenv("SMTP_HOST", "smtp.gmail.com")
    monkeypatch.setenv("SMTP_PORT", "587")
    monkeypatch.setenv("SMTP_USERNAME", "hireloop.bot@example.com")
    monkeypatch.setenv("SMTP_PASSWORD", "abcd1234efgh5678")
    monkeypatch.setenv("SMTP_FROM_EMAIL", "hireloop.bot@example.com")
    monkeypatch.setenv("GOOGLE_CLIENT_ID", "")
    monkeypatch.setenv("GOOGLE_CLIENT_SECRET", "")
    monkeypatch.setenv("GITHUB_CLIENT_ID", "")
    monkeypatch.setenv("GITHUB_CLIENT_SECRET", "")
    monkeypatch.setenv("FRONTEND_BASE_URL", "http://127.0.0.1:5174")
    monkeypatch.setenv("BACKEND_PUBLIC_URL", "http://127.0.0.1:8002")
    get_settings.cache_clear()
    clear_revoked_tokens_cache()
    auth_router_mod.clear_oauth_states_cache()
    asyncio.run(dispose_engine())


def test_real_auth_otp_login_logout_and_extension_vault_sync(
    monkeypatch,
    tmp_path: Path,
) -> None:
    _setup_env(monkeypatch, tmp_path)
    sent_emails: list[tuple[str, str, str]] = []
    welcome_emails: list[tuple[str, str]] = []

    async def _fake_send(recipient: str, full_name: str, otp: str) -> None:
        sent_emails.append((recipient, full_name, otp))

    async def _fake_welcome(recipient: str, full_name: str) -> None:
        welcome_emails.append((recipient, full_name))

    monkeypatch.setattr(auth_router_mod, "send_otp_email", _fake_send)
    monkeypatch.setattr(auth_router_mod, "send_welcome_email", _fake_welcome)

    try:
        with TestClient(app) as client:
            # 1. Health & providers reflect v1.1 capabilities
            health = client.get("/health").json()
            assert health["api_contract_version"] == "1.1.0"
            assert health["capabilities"]["smtp_otp"] is True
            assert health["capabilities"]["document_vault"] is True

            # 2. Register sends OTP via SMTP service
            reg = client.post(
                "/api/v1/auth/register",
                json={
                    "full_name": "Aarav Sharma",
                    "email": "aarav.test@example.com",
                    "password": "StrongPassword2026",
                },
            )
            assert reg.status_code == 201
            assert reg.json()["verification_required"] is True
            assert len(sent_emails) == 1
            otp_code = sent_emails[0][2]

            # Unverified login blocked
            blocked = client.post(
                "/api/v1/auth/login",
                json={"email": "aarav.test@example.com", "password": "StrongPassword2026"},
            )
            assert blocked.status_code == 403

            # Wrong OTP rejected
            bad_otp = client.post(
                "/api/v1/auth/verify-otp",
                json={"email": "aarav.test@example.com", "otp_code": "000000"},
            )
            assert bad_otp.status_code == 401

            # Valid OTP returns JWT session
            verified = client.post(
                "/api/v1/auth/verify-otp",
                json={"email": "aarav.test@example.com", "otp_code": otp_code},
            )
            assert verified.status_code == 200
            session_data = verified.json()
            web_headers = {"Authorization": f"Bearer {session_data['access_token']}"}
            assert session_data["user"]["email_verified"] is True
            assert welcome_emails == [("aarav.test@example.com", "Aarav Sharma")]

            # 3. Extension pairing lifecycle (start -> exchange -> status)
            link_start = client.post("/api/v1/auth/extension-link/start", headers=web_headers)
            assert link_start.status_code == 200
            link_code = link_start.json()["link_code"]
            assert link_code.startswith("hl_link_")

            link_ex = client.post(
                "/api/v1/auth/extension-link/exchange",
                json={"link_code": link_code, "extension_version": "0.1.0"},
            )
            assert link_ex.status_code == 200
            ext_headers = {"Authorization": f"Bearer {link_ex.json()['extension_token']}"}

            # 4. Upload document -> facts stay pending_review -> approve -> synced to extension
            txt_content = b"Father's Name: Rajesh Sharma\nNotice Period: 30 Days\nPassword: secret123\n"
            up = client.post(
                "/api/v1/documents/upload",
                headers=web_headers,
                data={"doc_category": "personal_record"},
                files={"file": ("Personal_Details.txt", txt_content, "text/plain")},
            )
            assert up.status_code == 201
            doc_id = up.json()["document"]["document_id"]
            pending = up.json()["pending_facts"]
            assert len(pending) == 2  # Password excluded!
            assert all(f["approval_status"] == "pending_review" for f in pending)

            # Extension sees 0 approved facts before user approves
            assert client.get("/api/v1/facts", headers=ext_headers).json()["facts"] == []

            # Approve father_name
            father = next(f for f in pending if f["fact_key"] == "father_name")
            patch_res = client.patch(
                f"/api/v1/documents/{doc_id}/facts",
                headers=web_headers,
                json={
                    "updates": [
                        {
                            "fact_id": father["fact_id"],
                            "approval_status": "approved",
                            "fact_value": "Rajesh K. Sharma",
                        }
                    ]
                },
            )
            assert patch_res.status_code == 200

            # Extension immediately reads the approved fact from the same account
            ext_facts = client.get("/api/v1/facts", headers=ext_headers).json()["facts"]
            assert len(ext_facts) == 1
            assert ext_facts[0]["fact_value"] == "Rajesh K. Sharma"

            # 5. Logout revokes web JWT immediately
            out = client.post("/api/v1/auth/logout", headers=web_headers)
            assert out.status_code == 200
            assert client.get("/api/v1/documents", headers=web_headers).status_code == 401

            # Revoking extension link invalidates extension token
            relogin = client.post(
                "/api/v1/auth/login",
                json={"email": "aarav.test@example.com", "password": "StrongPassword2026"},
            )
            assert relogin.status_code == 200
            new_web = {"Authorization": f"Bearer {relogin.json()['access_token']}"}
            assert client.delete("/api/v1/auth/extension-link", headers=new_web).status_code == 200
            assert client.get("/api/v1/facts", headers=ext_headers).status_code == 401
    finally:
        clear_revoked_tokens_cache()
        auth_router_mod.clear_oauth_states_cache()
        asyncio.run(dispose_engine())
        get_settings.cache_clear()


class _FakeHttpResponse:
    def __init__(self, status_code: int, payload: Any) -> None:
        self.status_code = status_code
        self._payload = payload

    def json(self) -> Any:
        return self._payload


def test_oauth_returns_503_when_unconfigured_or_placeholder(
    monkeypatch,
    tmp_path: Path,
) -> None:
    _setup_env(monkeypatch, tmp_path)
    monkeypatch.setenv("GOOGLE_CLIENT_ID", "replace_with_google_oauth_client_id")
    monkeypatch.setenv("GOOGLE_CLIENT_SECRET", "replace_with_google_oauth_client_secret")
    monkeypatch.setenv("GITHUB_CLIENT_ID", "")
    monkeypatch.setenv("GITHUB_CLIENT_SECRET", "")
    get_settings.cache_clear()

    try:
        with TestClient(app) as client:
            health = client.get("/health").json()
            assert health["capabilities"]["google_oauth"] is False
            assert health["capabilities"]["github_oauth"] is False

            providers = client.get("/api/v1/auth/providers").json()
            assert providers["google_oauth"] is False
            assert providers["github_oauth"] is False

            for provider in ("google", "github"):
                start_res = client.get(f"/api/v1/auth/oauth/{provider}/start")
                assert start_res.status_code == 503
                assert start_res.json()["code"] == "provider_not_configured"

                ex_res = client.post(
                    f"/api/v1/auth/oauth/{provider}/exchange",
                    json={"code": "sample_code", "state": "sample_state"},
                )
                assert ex_res.status_code == 503
                assert ex_res.json()["code"] == "provider_not_configured"
    finally:
        clear_revoked_tokens_cache()
        auth_router_mod.clear_oauth_states_cache()
        asyncio.run(dispose_engine())
        get_settings.cache_clear()


def test_google_oauth_start_callback_exchange_and_state_validation(
    monkeypatch,
    tmp_path: Path,
) -> None:
    _setup_env(monkeypatch, tmp_path)
    monkeypatch.setenv("GOOGLE_CLIENT_ID", "google-client-123")
    monkeypatch.setenv("GOOGLE_CLIENT_SECRET", "google-secret-456")
    get_settings.cache_clear()

    welcome_emails: list[tuple[str, str]] = []

    async def _fake_welcome(recipient: str, full_name: str) -> None:
        welcome_emails.append((recipient, full_name))

    class _FakeGoogleClient:
        def __init__(self, *args: Any, **kwargs: Any) -> None:
            pass

        async def __aenter__(self) -> Self:
            return self

        async def __aexit__(self, *args: object) -> None:
            return None

        async def post(self, url: str, **kwargs: Any) -> _FakeHttpResponse:
            assert url == auth_router_mod.GOOGLE_TOKEN_URL
            assert kwargs["data"]["client_id"] == "google-client-123"
            assert kwargs["data"]["client_secret"] == "google-secret-456"
            assert (
                kwargs["data"]["redirect_uri"]
                == "http://127.0.0.1:8002/api/v1/auth/oauth/google/callback"
            )
            return _FakeHttpResponse(200, {"access_token": "google_access_tok_1"})

        async def get(self, url: str, **kwargs: Any) -> _FakeHttpResponse:
            assert url == auth_router_mod.GOOGLE_USERINFO_URL
            assert kwargs["headers"]["Authorization"] == "Bearer google_access_tok_1"
            return _FakeHttpResponse(
                200,
                {
                    "email": "priya.google@example.com",
                    "email_verified": True,
                    "name": "Priya Patel",
                },
            )

    monkeypatch.setattr(auth_router_mod, "send_welcome_email", _fake_welcome)
    monkeypatch.setattr(httpx, "AsyncClient", _FakeGoogleClient)

    try:
        with TestClient(app) as client:
            health = client.get("/health").json()
            assert health["capabilities"]["google_oauth"] is True
            assert health["capabilities"]["github_oauth"] is False

            providers = client.get("/api/v1/auth/providers").json()
            assert providers["google_oauth"] is True
            assert providers["github_oauth"] is False

            # 1. Start returns official Google URL + single-use state
            start_res = client.get("/api/v1/auth/oauth/google/start")
            assert start_res.status_code == 200
            start_data = start_res.json()
            state = start_data["state"]
            parsed_auth = urlparse(start_data["authorization_url"])
            assert parsed_auth.netloc == "accounts.google.com"
            qs = parse_qs(parsed_auth.query)
            assert qs["client_id"] == ["google-client-123"]
            assert qs["scope"] == ["openid email profile"]
            assert qs["redirect_uri"] == [
                "http://127.0.0.1:8002/api/v1/auth/oauth/google/callback"
            ]
            assert qs["state"] == [state]

            # 2. Callback redirects 302 to frontend with code & state
            cb_res = client.get(
                "/api/v1/auth/oauth/google/callback",
                params={"code": "google_auth_code_99", "state": state},
                follow_redirects=False,
            )
            assert cb_res.status_code == 302
            cb_loc = urlparse(cb_res.headers["location"])
            cb_qs = parse_qs(cb_loc.query)
            assert cb_loc.netloc == "127.0.0.1:5174"
            assert cb_qs["oauth_provider"] == ["google"]
            assert cb_qs["code"] == ["google_auth_code_99"]
            assert cb_qs["state"] == [state]

            # 3. Exchange creates verified account, Candidate, welcome email, and JWT
            ex_res = client.post(
                "/api/v1/auth/oauth/google/exchange",
                json={"code": "google_auth_code_99", "state": state},
            )
            assert ex_res.status_code == 200
            session_data = ex_res.json()
            assert session_data["token_type"] == "bearer"
            assert session_data["user"]["email"] == "priya.google@example.com"
            assert session_data["user"]["full_name"] == "Priya Patel"
            assert session_data["user"]["email_verified"] is True
            assert welcome_emails == [("priya.google@example.com", "Priya Patel")]

            # Verify JWT works on /api/v1/auth/me
            me_res = client.get(
                "/api/v1/auth/me",
                headers={"Authorization": f"Bearer {session_data['access_token']}"},
            )
            assert me_res.status_code == 200
            assert me_res.json()["candidate_id"] == session_data["user"]["candidate_id"]

            # 4. Replaying the consumed state is rejected with 400
            replay_res = client.post(
                "/api/v1/auth/oauth/google/exchange",
                json={"code": "google_auth_code_99", "state": state},
            )
            assert replay_res.status_code == 400
            assert replay_res.json()["code"] == "invalid_oauth_state"

            # 5. Re-login reuses the existing account and does not re-send welcome email
            start_again = client.get("/api/v1/auth/oauth/google/start").json()
            relogin_res = client.post(
                "/api/v1/auth/oauth/google/exchange",
                json={"code": "google_auth_code_100", "state": start_again["state"]},
            )
            assert relogin_res.status_code == 200
            assert (
                relogin_res.json()["user"]["candidate_id"]
                == session_data["user"]["candidate_id"]
            )
            assert len(welcome_emails) == 1
    finally:
        clear_revoked_tokens_cache()
        auth_router_mod.clear_oauth_states_cache()
        asyncio.run(dispose_engine())
        get_settings.cache_clear()


def test_github_oauth_private_email_fallback_and_denied_callback(
    monkeypatch,
    tmp_path: Path,
) -> None:
    _setup_env(monkeypatch, tmp_path)
    monkeypatch.setenv("GITHUB_CLIENT_ID", "github-client-abc")
    monkeypatch.setenv("GITHUB_CLIENT_SECRET", "github-secret-xyz")
    get_settings.cache_clear()

    async def _failing_welcome(recipient: str, full_name: str) -> None:
        raise SmtpDeliveryError("transient smtp error")

    class _FakeGitHubClient:
        def __init__(self, *args: Any, **kwargs: Any) -> None:
            pass

        async def __aenter__(self) -> Self:
            return self

        async def __aexit__(self, *args: object) -> None:
            return None

        async def post(self, url: str, **kwargs: Any) -> _FakeHttpResponse:
            assert url == auth_router_mod.GITHUB_TOKEN_URL
            assert kwargs["data"]["client_id"] == "github-client-abc"
            assert kwargs["data"]["client_secret"] == "github-secret-xyz"
            return _FakeHttpResponse(200, {"access_token": "gho_token_123"})

        async def get(self, url: str, **kwargs: Any) -> _FakeHttpResponse:
            assert kwargs["headers"]["Authorization"] == "Bearer gho_token_123"
            if url == auth_router_mod.GITHUB_USER_URL:
                return _FakeHttpResponse(
                    200,
                    {"login": "dev-octo", "name": "Dev Octocat", "email": None},
                )
            assert url == auth_router_mod.GITHUB_EMAILS_URL
            return _FakeHttpResponse(
                200,
                [
                    {"email": "secondary@example.com", "primary": False, "verified": True},
                    {"email": "dev.octo@example.com", "primary": True, "verified": True},
                ],
            )

    monkeypatch.setattr(auth_router_mod, "send_welcome_email", _failing_welcome)
    monkeypatch.setattr(httpx, "AsyncClient", _FakeGitHubClient)

    try:
        with TestClient(app) as client:
            # Denied callback redirects cleanly with oauth_error
            denied = client.get(
                "/api/v1/auth/oauth/github/callback",
                params={"error": "access_denied"},
                follow_redirects=False,
            )
            assert denied.status_code == 302
            denied_qs = parse_qs(urlparse(denied.headers["location"]).query)
            assert denied_qs["oauth_provider"] == ["github"]
            assert denied_qs["oauth_error"] == ["access_denied"]

            # Start -> Callback -> Exchange (private email fetched from /user/emails; SMTP error does not block login)
            start_res = client.get("/api/v1/auth/oauth/github/start")
            assert start_res.status_code == 200
            start_data = start_res.json()
            parsed_auth = urlparse(start_data["authorization_url"])
            assert parsed_auth.netloc == "github.com"
            assert parse_qs(parsed_auth.query)["scope"] == ["read:user user:email"]

            cb_res = client.get(
                "/api/v1/auth/oauth/github/callback",
                params={"code": "gh_code_42", "state": start_data["state"]},
                follow_redirects=False,
            )
            assert cb_res.status_code == 302

            # Invalid state rejected with 400
            bad_state = client.post(
                "/api/v1/auth/oauth/github/exchange",
                json={"code": "gh_code_42", "state": "totally_invalid_state"},
            )
            assert bad_state.status_code == 400
            assert bad_state.json()["code"] == "invalid_oauth_state"

            # Valid exchange succeeds despite transient welcome SMTP failure
            ex_res = client.post(
                "/api/v1/auth/oauth/github/exchange",
                json={"code": "gh_code_42", "state": start_data["state"]},
            )
            assert ex_res.status_code == 200
            payload = ex_res.json()
            assert payload["user"]["email"] == "dev.octo@example.com"
            assert payload["user"]["full_name"] == "Dev Octocat"
            assert payload["user"]["email_verified"] is True
    finally:
        clear_revoked_tokens_cache()
        auth_router_mod.clear_oauth_states_cache()
        asyncio.run(dispose_engine())
        get_settings.cache_clear()


def test_vault_document_download_returns_exact_bytes_and_enforces_tenant_isolation(
    monkeypatch,
    tmp_path: Path,
) -> None:
    _setup_env(monkeypatch, tmp_path)
    sent_otps: dict[str, str] = {}

    async def _fake_otp(recipient: str, full_name: str, otp: str) -> None:
        sent_otps[recipient] = otp

    async def _fake_welcome(recipient: str, full_name: str) -> None:
        return None

    monkeypatch.setattr(auth_router_mod, "send_otp_email", _fake_otp)
    monkeypatch.setattr(auth_router_mod, "send_welcome_email", _fake_welcome)

    try:
        with TestClient(app) as client:
            # Register & verify Tenant A and Tenant B
            tokens: dict[str, str] = {}
            for email, name in [
                ("tenant.a@example.com", "Tenant Alpha"),
                ("tenant.b@example.com", "Tenant Beta"),
            ]:
                reg = client.post(
                    "/api/v1/auth/register",
                    json={"full_name": name, "email": email, "password": "StrongPassword2026"},
                )
                assert reg.status_code == 201
                ver = client.post(
                    "/api/v1/auth/verify-otp",
                    json={"email": email, "otp_code": sent_otps[email]},
                )
                assert ver.status_code == 200
                tokens[email] = ver.json()["access_token"]

            headers_a = {"Authorization": f"Bearer {tokens['tenant.a@example.com']}"}
            headers_b = {"Authorization": f"Bearer {tokens['tenant.b@example.com']}"}

            exact_content = (
                b"Full Name: Tenant Alpha\n"
                b"Phone: +91 98765 43210\n"
                b"Notice Period: 30 Days\n"
            )
            upload_res = client.post(
                "/api/v1/documents/upload",
                headers=headers_a,
                data={"doc_category": "resume"},
                files={"file": ("01_Resume_Tenant_Alpha.txt", exact_content, "text/plain")},
            )
            assert upload_res.status_code == 201
            doc_id = upload_res.json()["document"]["document_id"]

            # Owner Tenant A receives exact uploaded bytes & real filename header
            dl_a = client.get(f"/api/v1/documents/{doc_id}/download", headers=headers_a)
            assert dl_a.status_code == 200
            assert dl_a.content == exact_content
            assert "01_Resume_Tenant_Alpha.txt" in dl_a.headers.get("content-disposition", "")
            assert dl_a.headers.get("content-type", "").startswith("text/plain")

            # Other Tenant B MUST receive 404 (strict tenant isolation)
            dl_b = client.get(f"/api/v1/documents/{doc_id}/download", headers=headers_b)
            assert dl_b.status_code == 404
    finally:
        clear_revoked_tokens_cache()
        auth_router_mod.clear_oauth_states_cache()
        asyncio.run(dispose_engine())
        get_settings.cache_clear()


def test_vault_upload_auto_indexes_rag_chunks_for_map_fields_and_cleans_up_on_delete(
    monkeypatch,
    tmp_path: Path,
) -> None:
    from app.agent.state import FieldDescriptor, RetrievedChunk
    from app.routers.mapping import get_llm_provider_dep
    from app.schemas.mapping import LLMFieldMappingBatch, LLMFieldSuggestion
    from app.services.guardrails import is_blocked_legal_or_sensitive
    from app.services.llm_provider import BaseLLMProvider, LLMResponse

    _setup_env(monkeypatch, tmp_path)
    sent_otps: dict[str, str] = {}

    async def _fake_otp(recipient: str, full_name: str, otp: str) -> None:
        sent_otps[recipient] = otp

    async def _fake_welcome(recipient: str, full_name: str) -> None:
        return None

    monkeypatch.setattr(auth_router_mod, "send_otp_email", _fake_otp)
    monkeypatch.setattr(auth_router_mod, "send_welcome_email", _fake_welcome)

    captured_calls: list[dict[str, Any]] = []

    class _InspectingVaultLLMProvider(BaseLLMProvider):
        async def map_fields_batch(
            self,
            fields: list[FieldDescriptor],
            evidence_map: dict[str, list[RetrievedChunk]],
            candidate_summary: dict[str, Any],
            approved_facts: list[dict[str, Any]] | None = None,
            page_context: dict[str, str] | None = None,
        ) -> LLMResponse:
            captured_calls.append(
                {
                    "fields": fields,
                    "evidence_map": evidence_map,
                    "approved_facts": approved_facts or [],
                    "page_context": page_context or {},
                }
            )
            suggestions: list[LLMFieldSuggestion] = []
            for f in fields:
                uid = f.field_uid
                ev_list = evidence_map.get(uid, [])
                vault_ev = next(
                    (ev for ev in ev_list if "vault_" in str(ev.chunk_id)),
                    None,
                )
                if vault_ev is not None:
                    suggestions.append(
                        LLMFieldSuggestion(
                            field_uid=uid,
                            proposed_value=(
                                "Led distributed payments migration at FinScale cutting p99 latency by 42%."
                            ),
                            confidence_score=0.74,
                            supporting_evidence_id=vault_ev.chunk_id,
                        )
                    )
                else:
                    suggestions.append(
                        LLMFieldSuggestion(
                            field_uid=uid,
                            proposed_value=None,
                            confidence_score=0.0,
                            supporting_evidence_id=None,
                        )
                    )
            return LLMResponse(
                batch=LLMFieldMappingBatch(suggestions=suggestions),
                provider_name="inspecting-mock",
                model_id="mock-v1",
            )

    # Verify standalone Sex / Gender Guardrail #4 block on backend
    assert is_blocked_legal_or_sensitive("Sex") is True
    assert is_blocked_legal_or_sensitive("Gender") is True
    assert is_blocked_legal_or_sensitive("Preferred Work Location") is False

    app.dependency_overrides[get_llm_provider_dep] = lambda: _InspectingVaultLLMProvider()
    try:
        with TestClient(app) as client:
            # Register & verify two separate tenants
            tokens: dict[str, str] = {}
            for email, name in [
                ("rag.owner@example.com", "Riya Kapoor"),
                ("rag.other@example.com", "Other Candidate"),
            ]:
                reg = client.post(
                    "/api/v1/auth/register",
                    json={"full_name": name, "email": email, "password": "StrongPassword2026"},
                )
                assert reg.status_code == 201
                ver = client.post(
                    "/api/v1/auth/verify-otp",
                    json={"email": email, "otp_code": sent_otps[email]},
                )
                assert ver.status_code == 200
                tokens[email] = ver.json()["access_token"]

            headers_owner = {"Authorization": f"Bearer {tokens['rag.owner@example.com']}"}
            headers_other = {"Authorization": f"Bearer {tokens['rag.other@example.com']}"}

            # 1. Upload resume document via Document Vault -> must auto-index into RAG chunks
            resume_text = (
                b"Full Name: Riya Kapoor\n"
                b"Email: rag.owner@example.com\n"
                b"Experience: Staff Distributed Systems Engineer at FinScale.\n"
                b"Impact Highlights: Architected low-latency payments ledger reducing p99 latency by 42% "
                b"and led Python/Kubernetes startup infrastructure for 12M daily transactions.\n"
            )
            upload_res = client.post(
                "/api/v1/documents/upload",
                headers=headers_owner,
                data={"doc_category": "resume"},
                files={"file": ("Riya_Kapoor_Resume.txt", resume_text, "text/plain")},
            )
            assert upload_res.status_code == 201
            doc_id = upload_res.json()["document"]["document_id"]

            # Approve extracted facts so they also flow into Tier 3 context
            pending_facts = upload_res.json()["pending_facts"]
            if pending_facts:
                app_res = client.patch(
                    f"/api/v1/documents/{doc_id}/facts",
                    headers=headers_owner,
                    json={
                        "updates": [
                            {
                                "fact_id": f["fact_id"],
                                "approval_status": "approved",
                            }
                            for f in pending_facts
                        ]
                    },
                )
                assert app_res.status_code == 200

            # 2. Call /api/v1/map-fields for Owner with screening essay + Sex guardrail + page_context
            map_payload = {
                "portal_domain": "jobs.ashbyhq.com",
                "page_context": {
                    "job_title": "Staff Backend Engineer",
                    "company_name": "Ramp",
                    "job_description_excerpt": "Build resilient low-latency financial infrastructure.",
                },
                "fields": [
                    {
                        "field_uid": "f_impact",
                        "label_text": "Tell us about a time you made a meaningful engineering impact",
                        "field_type": "textarea",
                    },
                    {
                        "field_uid": "f_sex",
                        "label_text": "Sex",
                        "field_type": "select",
                        "options": ["Female", "Male"],
                    },
                ],
            }
            owner_map = client.post(
                "/api/v1/map-fields",
                headers=headers_owner,
                json=map_payload,
            )
            assert owner_map.status_code == 200
            owner_mappings = {m["field_uid"]: m for m in owner_map.json()["mapped_fields"]}

            # Standalone Sex field is strictly blocked by Guardrail #4 (never sent to LLM)
            assert owner_mappings["f_sex"]["action"] == "NEEDS_USER_INPUT"
            assert owner_mappings["f_sex"]["proposed_value"] is None
            assert owner_mappings["f_sex"]["tier_used"] == "GUARDRAIL_BLOCK"

            # Screening question receives Vault-grounded Ghost-Text Draft citing vault_<doc_id> chunk
            assert owner_mappings["f_impact"]["action"] == "GHOST_TEXT"
            assert "42%" in (owner_mappings["f_impact"]["proposed_value"] or "")
            assert f"vault_{doc_id}_" in (
                owner_mappings["f_impact"]["supporting_evidence_id"] or ""
            )
            assert len(captured_calls) == 1
            assert captured_calls[0]["page_context"]["company_name"] == "Ramp"
            assert len(captured_calls[0]["approved_facts"]) >= 1

            # 3. Tenant isolation: Other tenant MUST NOT see Owner's Vault RAG chunks
            captured_calls.clear()
            other_map = client.post(
                "/api/v1/map-fields",
                headers=headers_other,
                json=map_payload,
            )
            assert other_map.status_code == 200
            other_mappings = {m["field_uid"]: m for m in other_map.json()["mapped_fields"]}
            assert other_mappings["f_impact"]["proposed_value"] is None

            # 4. Delete Vault document -> stale RAG chunks MUST be removed immediately
            del_res = client.delete(f"/api/v1/documents/{doc_id}", headers=headers_owner)
            assert del_res.status_code == 200

            captured_calls.clear()
            after_del = client.post(
                "/api/v1/map-fields",
                headers=headers_owner,
                json={
                    "portal_domain": "jobs.ashbyhq.com",
                    "fields": [
                        {
                            "field_uid": "f_impact_after",
                            "label_text": "Describe a meaningful latency optimization you shipped",
                            "field_type": "textarea",
                        }
                    ],
                },
            )
            assert after_del.status_code == 200
            after_mappings = {m["field_uid"]: m for m in after_del.json()["mapped_fields"]}
            assert after_mappings["f_impact_after"]["proposed_value"] is None
    finally:
        app.dependency_overrides.pop(get_llm_provider_dep, None)
        clear_revoked_tokens_cache()
        auth_router_mod.clear_oauth_states_cache()
        asyncio.run(dispose_engine())
        get_settings.cache_clear()


def test_colonless_resume_extraction_re_extract_and_sensitive_blocking(
    monkeypatch,
    tmp_path: Path,
) -> None:
    _setup_env(monkeypatch, tmp_path)
    sent_otps: list[tuple[str, str, str]] = []

    async def _fake_send(recipient: str, full_name: str, otp: str) -> None:
        sent_otps.append((recipient, full_name, otp))

    async def _fake_welcome(recipient: str, full_name: str) -> None:
        return None

    monkeypatch.setattr(auth_router_mod, "send_otp_email", _fake_send)
    monkeypatch.setattr(auth_router_mod, "send_welcome_email", _fake_welcome)

    try:
        with TestClient(app) as client:
            # Login account intentionally has a different name than the uploaded resume
            reg = client.post(
                "/api/v1/auth/register",
                json={
                    "full_name": "PARTH LALIT",
                    "email": "parth.login@example.com",
                    "password": "StrongPassword2026",
                },
            )
            assert reg.status_code == 201
            otp = sent_otps[-1][2]
            ver = client.post(
                "/api/v1/auth/verify-otp",
                json={"email": "parth.login@example.com", "otp_code": otp},
            )
            assert ver.status_code == 200
            headers = {"Authorization": f"Bearer {ver.json()['access_token']}"}

            resume_text = (
                "Aarav Sharma\n"
                "Senior Backend Engineer\n"
                "aarav.sharma.real@example.com | +91 9876543210\n"
                "https://linkedin.com/in/aarav-sharma-real | https://github.com/aarav-real\n\n"
                "WORK EXPERIENCE\n"
                "FinStack Labs — Senior Backend Engineer (2023 - Present)\n"
                "- Architected Python FastAPI microservices and PostgreSQL pipelines.\n\n"
                "EDUCATION\n"
                "GLA University, Mathura\n"
                "B.Tech in Computer Science and Engineering (2019 - 2023)\n"
                "CGPA: 8.7 / 10\n\n"
                "Password: never_extract_me\n"
                "Bank Account Number: 123456789012\n"
                "OTP Code: 998877\n"
                "CVV: 412\n"
            ).encode()

            up = client.post(
                "/api/v1/documents/upload",
                headers=headers,
                data={"doc_category": "resume"},
                files={"file": ("01_Resume_Aarav_Sharma.txt", resume_text, "text/plain")},
            )
            assert up.status_code == 201
            doc_id = up.json()["document"]["document_id"]
            pending = up.json()["pending_facts"]
            by_key = {f["fact_key"]: f["fact_value"] for f in pending}

            assert by_key["full_name"] == "Aarav Sharma"
            assert by_key["first_name"] == "Aarav"
            assert by_key["last_name"] == "Sharma"
            assert by_key["email"] == "aarav.sharma.real@example.com"
            assert "9876543210" in by_key["phone_number"]
            assert by_key["linkedin_url"] == "https://linkedin.com/in/aarav-sharma-real"
            assert by_key["github_url"] == "https://github.com/aarav-real"
            assert by_key["current_company"] == "FinStack Labs"
            assert by_key["current_title"] == "Senior Backend Engineer"
            assert by_key["university_name"] == "GLA University, Mathura"
            assert by_key["highest_degree"] == "B.Tech in Computer Science and Engineering"
            assert by_key["discipline"] == "Computer Science and Engineering"
            assert by_key["graduation_year"] == "2023"
            assert by_key["undergraduate_cgpa"] == "8.7 / 10"

            # Verify hard blocking of sensitive credentials/banking lines
            joined_facts = " ".join(
                f"{f['fact_key']} {f['fact_label']} {f['fact_value']}" for f in pending
            ).lower()
            for forbidden in ("password", "never_extract_me", "123456789012", "998877", "412", "cvv", "otp"):
                assert forbidden not in joined_facts

            # Approve full_name, delete discipline, then call /re-extract
            full_name_fact = next(f for f in pending if f["fact_key"] == "full_name")
            discipline_fact = next(f for f in pending if f["fact_key"] == "discipline")

            patch_res = client.patch(
                f"/api/v1/documents/{doc_id}/facts",
                headers=headers,
                json={
                    "updates": [
                        {
                            "fact_id": full_name_fact["fact_id"],
                            "approval_status": "approved",
                            "fact_value": "Aarav Sharma",
                        }
                    ]
                },
            )
            assert patch_res.status_code == 200

            del_fact = client.delete(
                f"/api/v1/facts/{discipline_fact['fact_id']}",
                headers=headers,
            )
            assert del_fact.status_code == 200

            re_ext = client.post(
                f"/api/v1/documents/{doc_id}/re-extract",
                headers=headers,
            )
            assert re_ext.status_code == 200
            re_body = re_ext.json()
            new_keys = {f["fact_key"] for f in re_body["new_pending_facts"]}
            assert "discipline" in new_keys
            assert "full_name" not in new_keys  # Preserved existing approved fact

            approved_now = client.get("/api/v1/facts", headers=headers).json()["facts"]
            assert len(approved_now) == 1
            assert approved_now[0]["fact_key"] == "full_name"
            assert approved_now[0]["fact_value"] == "Aarav Sharma"
    finally:
        clear_revoked_tokens_cache()
        auth_router_mod.clear_oauth_states_cache()
        asyncio.run(dispose_engine())
        get_settings.cache_clear()
