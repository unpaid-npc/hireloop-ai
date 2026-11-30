from __future__ import annotations

import asyncio
from collections.abc import Iterator
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.core.auth import create_access_token
from app.core.config import get_settings
from app.core.logging import REDACTED_VALUE, scrub_sensitive_dict
from app.db.base import dispose_engine
from app.main import app


@pytest.fixture(autouse=True)
def _isolated_test_env(
    monkeypatch: pytest.MonkeyPatch,
    tmp_path: Path,
) -> Iterator[None]:
    db_path = tmp_path / "health_test.db"
    monkeypatch.setenv("DATABASE_URL", f"sqlite+aiosqlite:///{db_path.as_posix()}")
    get_settings.cache_clear()
    yield
    asyncio.run(dispose_engine())
    get_settings.cache_clear()


def test_health_endpoint_returns_ok_and_required_keys() -> None:
    with TestClient(app) as client:
        response = client.get("/health")

    assert response.status_code == 200
    assert response.headers.get("X-Request-ID")

    body = response.json()
    assert body["status"] == "ok"
    assert body["service"] == "hireloop-ai-backend"
    assert body["version"] == "0.1.0"
    assert isinstance(body["postgres"], bool)
    assert isinstance(body["redis"], bool)
    assert body["db_connected"] is True
    assert body["storage_mode"] in {"postgres", "sqlite-dev"}
    assert body["cache_mode"] in {"redis", "memory-dev"}
    assert isinstance(body["llm_provider"], str) and len(body["llm_provider"]) > 0
    assert isinstance(body["llm_configured"], bool)


def test_auth_me_returns_401_when_missing_or_invalid() -> None:
    with TestClient(app) as client:
        res_missing = client.get("/api/v1/auth/me")
        assert res_missing.status_code == 401

        res_wrong_scheme = client.get(
            "/api/v1/auth/me",
            headers={"Authorization": "Basic dXNlcjpwYXNz"},
        )
        assert res_wrong_scheme.status_code == 401

        res_invalid_token = client.get(
            "/api/v1/auth/me",
            headers={"Authorization": "Bearer not-a-valid-jwt-token"},
        )
        assert res_invalid_token.status_code == 401


def test_auth_me_accepts_dev_token_in_development_mode(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("APP_ENV", "development")
    get_settings.cache_clear()

    with TestClient(app) as client:
        response = client.get(
            "/api/v1/auth/me",
            headers={"Authorization": "Bearer dev-token-cand_01_aarav"},
        )

    assert response.status_code == 200
    assert response.json() == {
        "candidate_id": "cand_01_aarav",
        "auth_mode": "development",
    }


def test_auth_me_rejects_dev_token_outside_development_mode(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("APP_ENV", "production")
    get_settings.cache_clear()

    with TestClient(app) as client:
        response = client.get(
            "/api/v1/auth/me",
            headers={"Authorization": "Bearer dev-token-cand_01_aarav"},
        )

    assert response.status_code == 401


def test_auth_me_accepts_valid_hs256_jwt(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("JWT_SECRET", "test-hs256-secret-key-at-least-32-bytes")
    get_settings.cache_clear()
    token = create_access_token("cand_02_meera")

    with TestClient(app) as client:
        response = client.get(
            "/api/v1/auth/me",
            headers={"Authorization": f"Bearer {token}"},
        )

    assert response.status_code == 200
    assert response.json() == {
        "candidate_id": "cand_02_meera",
        "auth_mode": "jwt",
    }


def test_scrub_sensitive_dict_redacts_secrets_and_pii() -> None:
    sample = {
        "method": "POST",
        "path": "/api/v1/learn-edits",
        "api_key": "fake-secret-key-123",
        "password": "super-secret-password",
        "email": "aarav.sharma.synthetic@example.com",
        "nested": {
            "phone_number": "9888000001",
            "expected_ctc": "24 LPA",
            "authorization": "Bearer dev-token-cand_01_aarav",
            "safe_count": 3,
        },
        "edits": [
            {
                "label_text": "Expected Annual CTC",
                "proposed_value": "20 LPA",
                "final_user_value": "24 LPA",
            }
        ],
    }

    scrubbed = scrub_sensitive_dict(sample)

    assert scrubbed["method"] == "POST"
    assert scrubbed["path"] == "/api/v1/learn-edits"
    assert scrubbed["api_key"] == REDACTED_VALUE
    assert scrubbed["password"] == REDACTED_VALUE
    assert scrubbed["email"] == REDACTED_VALUE
    assert scrubbed["nested"]["phone_number"] == REDACTED_VALUE
    assert scrubbed["nested"]["expected_ctc"] == REDACTED_VALUE
    assert scrubbed["nested"]["authorization"] == REDACTED_VALUE
    assert scrubbed["nested"]["safe_count"] == 3
    assert scrubbed["edits"][0]["label_text"] == "Expected Annual CTC"
    assert scrubbed["edits"][0]["proposed_value"] == REDACTED_VALUE
    assert scrubbed["edits"][0]["final_user_value"] == REDACTED_VALUE
