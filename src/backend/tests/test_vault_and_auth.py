from __future__ import annotations

import asyncio
from pathlib import Path

from fastapi.testclient import TestClient

from app.core.auth import clear_revoked_tokens_cache
from app.core.config import get_settings
from app.db.base import dispose_engine
from app.main import app
from app.routers import auth as auth_router_mod


def _setup_env(monkeypatch, tmp_path: Path) -> None:
    db_file = tmp_path / "vault_text_test.db"
    monkeypatch.setenv("DATABASE_URL", f"sqlite+aiosqlite:///{db_file.as_posix()}")
    monkeypatch.setenv("JWT_SECRET", "test_secret_key_for_vault_text_32bytes")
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


def test_vault_document_text_owner_access_and_cross_tenant_404(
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
            tokens: dict[str, str] = {}
            for email, name in [
                ("owner.alpha@example.com", "Shubh Yadav"),
                ("other.beta@example.com", "Other Tenant"),
            ]:
                reg = client.post(
                    "/api/v1/auth/register",
                    json={
                        "full_name": name,
                        "email": email,
                        "password": "StrongPassword2026",
                    },
                )
                assert reg.status_code == 201
                ver = client.post(
                    "/api/v1/auth/verify-otp",
                    json={"email": email, "otp_code": sent_otps[email]},
                )
                assert ver.status_code == 200
                tokens[email] = ver.json()["access_token"]

            headers_owner = {
                "Authorization": f"Bearer {tokens['owner.alpha@example.com']}"
            }
            headers_other = {
                "Authorization": f"Bearer {tokens['other.beta@example.com']}"
            }

            resume_body = (
                "Shubh Yadav\n"
                "Email: shubh.synthetic@example.com\n"
                "Experience: Built FastAPI and pgvector microservices.\n"
            )
            upload_res = client.post(
                "/api/v1/documents/upload",
                headers=headers_owner,
                data={"doc_category": "resume"},
                files={
                    "file": (
                        "Shubh_Yadav_Resume.txt",
                        resume_body.encode("utf-8"),
                        "text/plain",
                    )
                },
            )
            assert upload_res.status_code == 201
            doc_id = upload_res.json()["document"]["document_id"]

            # 1. Unauthenticated request is rejected with 401
            unauth_res = client.get(f"/api/v1/documents/{doc_id}/text")
            assert unauth_res.status_code == 401

            # 2. Owner receives extracted_text and accurate metadata
            owner_res = client.get(
                f"/api/v1/documents/{doc_id}/text",
                headers=headers_owner,
            )
            assert owner_res.status_code == 200
            payload = owner_res.json()
            assert payload == {
                "document_id": doc_id,
                "filename": "Shubh_Yadav_Resume.txt",
                "doc_category": "resume",
                "extracted_text": resume_body,
                "char_count": len(resume_body),
            }

            # 3. Missing document_id returns 404 not_found
            missing_res = client.get(
                "/api/v1/documents/doc_missing_nonexistent/text",
                headers=headers_owner,
            )
            assert missing_res.status_code == 404
            assert missing_res.json()["code"] == "not_found"

            # 4. Cross-tenant access strictly returns 404 not_found
            cross_res = client.get(
                f"/api/v1/documents/{doc_id}/text",
                headers=headers_other,
            )
            assert cross_res.status_code == 404
            assert cross_res.json()["code"] == "not_found"
    finally:
        clear_revoked_tokens_cache()
        auth_router_mod.clear_oauth_states_cache()
        asyncio.run(dispose_engine())
        get_settings.cache_clear()
