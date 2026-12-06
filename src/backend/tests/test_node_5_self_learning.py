from __future__ import annotations

import asyncio
from collections.abc import Iterator
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient

from app.agent.state import FieldDescriptor, RetrievedChunk
from app.core.config import get_settings
from app.core.logging import REDACTED_VALUE, scrub_sensitive_dict
from app.db.base import dispose_engine, get_session_factory
from app.db.repository import get_candidate_bundle, list_learned_qa
from app.main import app
from app.routers.mapping import get_llm_provider_dep
from app.schemas.mapping import LLMFieldMappingBatch, LLMFieldSuggestion
from app.services.cache import reset_cache_service
from app.services.llm_provider import BaseLLMProvider, LLMResponse


class ExplodingLLMProvider(BaseLLMProvider):
    """Fails the test if Tier-3 LLM is ever invoked when Tier 2 should handle it."""

    async def map_fields_batch(
        self,
        fields: list[FieldDescriptor],
        evidence_map: dict[str, list[RetrievedChunk]],
        candidate_summary: dict[str, Any],
    ) -> LLMResponse:
        raise AssertionError("Tier-3 LLM must NOT be called when Tier 2 resolves the field!")


@pytest.fixture(autouse=True)
def _isolated_learning_env(
    monkeypatch: pytest.MonkeyPatch,
    tmp_path: Path,
) -> Iterator[None]:
    db_path = tmp_path / "node5_learning_test.db"
    monkeypatch.setenv("APP_ENV", "development")
    monkeypatch.setenv("DATABASE_URL", f"sqlite+aiosqlite:///{db_path.as_posix()}")
    monkeypatch.setenv("REDIS_URL", "memory://")
    monkeypatch.setenv("EMBEDDING_PROVIDER", "local-hash")
    monkeypatch.setenv("RATE_LIMIT_PER_MIN", "60")
    get_settings.cache_clear()
    app.dependency_overrides.clear()
    yield
    app.dependency_overrides.clear()
    asyncio.run(reset_cache_service())
    asyncio.run(dispose_engine())
    get_settings.cache_clear()


def test_1_full_self_learning_loop_across_portals_with_zero_llm_calls() -> None:
    headers = {"Authorization": "Bearer dev-token-cand_01_aarav"}
    app.dependency_overrides[get_llm_provider_dep] = lambda: ExplodingLLMProvider()

    with TestClient(app) as client:
        # Step 1: Learn edit on Application A (boards.greenhouse.io)
        learn_res = client.post(
            "/api/v1/learn-edits",
            headers=headers,
            json={
                "portal_domain": "boards.greenhouse.io",
                "edits": [
                    {
                        "label_text": "What is your expected annual compensation (CTC)?",
                        "field_type": "text",
                        "initial_ai_value": None,
                        "final_user_value": "24 LPA",
                    }
                ],
            },
        )
        assert learn_res.status_code == 200
        learn_body = learn_res.json()
        assert learn_body["saved_count"] == 1
        assert learn_body["skipped_sensitive_count"] == 0
        assert "expected_ctc" in learn_body["updated_profile_fields"]

        # Step 2: Map paraphrased field on Application B (jobs.lever.co) -> 0 LLM calls!
        map_res = client.post(
            "/api/v1/map-fields",
            headers=headers,
            json={
                "portal_domain": "jobs.lever.co",
                "fields": [
                    {
                        "field_uid": "hl-field-ctc",
                        "label_text": "Expected annual compensation (CTC)?",
                        "field_type": "text",
                    }
                ],
            },
        )
        assert map_res.status_code == 200
        mapped = map_res.json()["mapped_fields"]
        assert len(mapped) == 1
        assert mapped[0]["proposed_value"] == "24 LPA"
        assert mapped[0]["tier_used"] == "TIER_2_VECTOR"
        assert mapped[0]["action"] == "AUTO_FILL"


def test_2_sensitive_and_legal_hard_exclusion() -> None:
    headers = {"Authorization": "Bearer dev-token-cand_01_aarav"}

    with TestClient(app) as client:
        res = client.post(
            "/api/v1/learn-edits",
            headers=headers,
            json={
                "portal_domain": "boards.greenhouse.io",
                "edits": [
                    {
                        "label_text": "Create Portal Password",
                        "field_type": "password",
                        "final_user_value": "SuperSecret123!",
                    },
                    {
                        "label_text": "Enter Email OTP Verification Code",
                        "field_type": "text",
                        "final_user_value": "849201",
                    },
                    {
                        "label_text": "I certify under penalty of perjury that all information is accurate.",
                        "field_type": "checkbox",
                        "final_user_value": "true",
                    },
                    {
                        "label_text": "Current Notice Period (Days)",
                        "field_type": "number",
                        "final_user_value": "30",
                    },
                ],
            },
        )
        assert res.status_code == 200
        body = res.json()
        assert body["saved_count"] == 1
        assert body["skipped_sensitive_count"] == 3
        assert "notice_period_days" in body["updated_profile_fields"]

    async def _verify_db() -> None:
        session_factory = get_session_factory()
        async with session_factory() as session:
            qas = await list_learned_qa(session, "cand_01_aarav")
            assert len(qas) == 1
            assert qas[0].label_text == "Current Notice Period (Days)"
            assert qas[0].answer_value == "30"
            for qa in qas:
                assert "password" not in qa.label_text.lower()
                assert "otp" not in qa.label_text.lower()
                assert "perjury" not in qa.label_text.lower()

    asyncio.run(_verify_db())


def test_3_essay_classification_and_cross_domain_ghost_cap() -> None:
    headers = {"Authorization": "Bearer dev-token-cand_01_aarav"}
    app.dependency_overrides[get_llm_provider_dep] = lambda: ExplodingLLMProvider()

    long_essay = (
        "I want to join FinTech Corp because I love building resilient distributed Python "
        "and FastAPI payment pipelines that serve millions of daily requests with low p99 latency."
    )

    with TestClient(app) as client:
        learn_res = client.post(
            "/api/v1/learn-edits",
            headers=headers,
            json={
                "portal_domain": "boards.greenhouse.io",
                "edits": [
                    {
                        "label_text": "Why do you want to join FinTech Corp?",
                        "field_type": "textarea",
                        "final_user_value": long_essay,
                    }
                ],
            },
        )
        assert learn_res.status_code == 200
        assert learn_res.json()["saved_count"] == 1

        async def _verify_category() -> None:
            session_factory = get_session_factory()
            async with session_factory() as session:
                qas = await list_learned_qa(session, "cand_01_aarav")
                assert len(qas) == 1
                assert qas[0].category == "ROLE_SPECIFIC_ESSAY"

        asyncio.run(_verify_category())

        # Query same essay prompt on a different portal -> MUST cap to GHOST_TEXT (never AUTO_FILL)
        map_res = client.post(
            "/api/v1/map-fields",
            headers=headers,
            json={
                "portal_domain": "jobs.ashbyhq.com",
                "fields": [
                    {
                        "field_uid": "hl-field-why",
                        "label_text": "Why do you want to join FinTech Corp?",
                        "field_type": "textarea",
                    }
                ],
            },
        )
        assert map_res.status_code == 200
        item = map_res.json()["mapped_fields"][0]
        assert item["action"] == "GHOST_TEXT"
        assert item["confidence_score"] <= 0.79
        assert item["tier_used"] == "TIER_2_VECTOR"


def test_4_upsert_overwrite_and_strict_tenant_isolation() -> None:
    aarav_headers = {"Authorization": "Bearer dev-token-cand_01_aarav"}
    meera_headers = {"Authorization": "Bearer dev-token-cand_02_meera"}

    with TestClient(app) as client:
        r1 = client.post(
            "/api/v1/learn-edits",
            headers=aarav_headers,
            json={
                "portal_domain": "boards.greenhouse.io",
                "edits": [
                    {
                        "label_text": "Expected Annual CTC",
                        "field_type": "text",
                        "final_user_value": "24 LPA",
                    }
                ],
            },
        )
        assert r1.status_code == 200

        r2 = client.post(
            "/api/v1/learn-edits",
            headers=aarav_headers,
            json={
                "portal_domain": "jobs.lever.co",
                "edits": [
                    {
                        "label_text": "Expected Annual CTC",
                        "field_type": "text",
                        "final_user_value": "26 LPA",
                    }
                ],
            },
        )
        assert r2.status_code == 200

        # Ensure Meera NEVER sees Aarav's 26 LPA answer
        meera_map = client.post(
            "/api/v1/map-fields",
            headers=meera_headers,
            json={
                "portal_domain": "jobs.lever.co",
                "fields": [
                    {
                        "field_uid": "hl-field-ctc",
                        "label_text": "Expected Annual CTC",
                        "field_type": "text",
                    }
                ],
            },
        )
        assert meera_map.status_code == 200
        assert meera_map.json()["mapped_fields"][0]["proposed_value"] is None

    async def _verify_upsert_and_isolation() -> None:
        session_factory = get_session_factory()
        async with session_factory() as session:
            aarav_qas = await list_learned_qa(session, "cand_01_aarav")
            meera_qas = await list_learned_qa(session, "cand_02_meera")
            assert len(aarav_qas) == 1
            assert aarav_qas[0].answer_value == "26 LPA"
            assert meera_qas == []

            bundle = await get_candidate_bundle(session, "cand_01_aarav")
            assert bundle is not None
            assert bundle["candidate"].attributes_jsonb["expected_ctc"] == "26 LPA"

    asyncio.run(_verify_upsert_and_isolation())


def test_7_greenhouse_learn_edits_recalls_all_question_types_at_high_confidence() -> None:
    headers = {"Authorization": "Bearer dev-token-cand_01_aarav"}
    app.dependency_overrides[get_llm_provider_dep] = lambda: ExplodingLLMProvider()

    with TestClient(app) as client:
        learn_res = client.post(
            "/api/v1/learn-edits",
            headers=headers,
            json={
                "portal_domain": "127.0.0.1",
                "edits": [
                    {
                        "label_text": "What is your expected annual compensation (CTC)?",
                        "field_type": "text",
                        "initial_ai_value": None,
                        "final_user_value": "24 LPA",
                    },
                    {
                        "label_text": "Current Notice Period (Days)",
                        "field_type": "number",
                        "initial_ai_value": None,
                        "final_user_value": "30",
                    },
                    {
                        "label_text": "Do you require visa sponsorship?",
                        "field_type": "radio",
                        "initial_ai_value": None,
                        "final_user_value": "No",
                    },
                    {
                        "label_text": "How many years of production experience do you have with Python and FastAPI?",
                        "field_type": "select",
                        "initial_ai_value": None,
                        "final_user_value": "5+ years",
                    },
                ],
            },
        )
        assert learn_res.status_code == 200
        assert learn_res.json()["saved_count"] == 4

        map_res = client.post(
            "/api/v1/map-fields",
            headers=headers,
            json={
                "portal_domain": "127.0.0.1",
                "use_learned_qa": True,
                "fields": [
                    {
                        "field_uid": "f_ctc",
                        "label_text": "What is your expected annual compensation (CTC)?*",
                        "field_type": "text",
                    },
                    {
                        "field_uid": "f_notice",
                        "label_text": "Current Notice Period (Days)",
                        "field_type": "number",
                    },
                    {
                        "field_uid": "f_visa",
                        "label_text": "Do you require visa sponsorship?*",
                        "field_type": "radio",
                        "options": ["Yes", "No"],
                    },
                    {
                        "field_uid": "f_exp",
                        "label_text": "How many years of production experience do you have with Python and FastAPI?*",
                        "field_type": "select",
                        "options": ["0-1 years", "1-3 years", "3-5 years", "5+ years"],
                    },
                ],
            },
        )
        assert map_res.status_code == 200
        mapped = {item["field_uid"]: item for item in map_res.json()["mapped_fields"]}
        assert mapped["f_ctc"]["proposed_value"] == "24 LPA"
        assert mapped["f_ctc"]["action"] == "AUTO_FILL"
        assert mapped["f_ctc"]["tier_used"] == "TIER_2_VECTOR"
        assert mapped["f_ctc"]["confidence_score"] >= 0.90

        assert mapped["f_notice"]["proposed_value"] == "30"
        assert mapped["f_notice"]["action"] == "AUTO_FILL"
        assert mapped["f_notice"]["confidence_score"] >= 0.90

        assert mapped["f_visa"]["proposed_value"] == "No"
        assert mapped["f_visa"]["action"] == "AUTO_FILL"
        assert mapped["f_visa"]["confidence_score"] >= 0.90

        assert mapped["f_exp"]["proposed_value"] == "5+ years"
        assert mapped["f_exp"]["action"] == "AUTO_FILL"
        assert mapped["f_exp"]["confidence_score"] >= 0.90


def test_8_label_fallback_recalls_even_without_embeddings_and_profile_context_grounds_tier3() -> None:
    headers = {"Authorization": "Bearer dev-token-cand_01_aarav"}

    async def _seed_null_embedding_qa() -> None:
        from app.db.base import init_db_tables
        from app.db.repository import save_learned_qa, upsert_candidate_profile
        from app.services.embeddings import compute_label_hash

        await init_db_tables()
        session_factory = get_session_factory()
        async with session_factory() as session:
            await upsert_candidate_profile(
                session,
                candidate_id="cand_01_aarav",
                profile_data={"first_name": "Aarav", "last_name": "Sharma"},
            )
            await save_learned_qa(
                session,
                candidate_id="cand_01_aarav",
                portal_domain="127.0.0.1",
                label_text="Expected Annual CTC",
                normalized_label_hash=compute_label_hash("Expected Annual CTC"),
                field_type="text",
                answer_value="28 LPA",
                category="REUSABLE_FACT",
                embedding=None,
            )

    asyncio.run(_seed_null_embedding_qa())

    from app.services.llm_provider import FallbackNoopProvider

    app.dependency_overrides[get_llm_provider_dep] = lambda: FallbackNoopProvider()

    with TestClient(app) as client:
        res = client.post(
            "/api/v1/map-fields",
            headers=headers,
            json={
                "portal_domain": "127.0.0.1",
                "use_learned_qa": True,
                "profile_context": {
                    "total_experience_years": 6,
                    "work_experiences": [
                        {
                            "company_name": "FinTech Corp",
                            "job_title": "Senior Backend Engineer",
                            "start_date": "01/2023",
                            "end_date": "Present",
                            "summary_text": "Built Python FastAPI microservices and pgvector search pipelines serving 2M+ requests/day.",
                        }
                    ],
                },
                "fields": [
                    {
                        "field_uid": "f_ctc",
                        "label_text": "Expected Annual CTC",
                        "field_type": "text",
                    },
                    {
                        "field_uid": "f_years",
                        "label_text": "How many years of production experience do you have with Python and FastAPI?",
                        "field_type": "select",
                        "options": ["0-1 years", "1-3 years", "3-5 years", "5+ years"],
                    },
                    {
                        "field_uid": "f_essay",
                        "label_text": "Describe a complex distributed backend system you architected in production.",
                        "field_type": "textarea",
                    },
                    {
                        "field_uid": "f_pw",
                        "label_text": "Create Portal Password",
                        "field_type": "password",
                    },
                ],
            },
        )
        assert res.status_code == 200
        mapped = {item["field_uid"]: item for item in res.json()["mapped_fields"]}
        assert mapped["f_ctc"]["proposed_value"] == "28 LPA"
        assert mapped["f_ctc"]["tier_used"] == "TIER_2_VECTOR"
        assert mapped["f_ctc"]["confidence_score"] >= 0.90

        assert mapped["f_years"]["proposed_value"] == "5+ years"
        assert mapped["f_years"]["action"] == "AUTO_FILL"

        assert mapped["f_essay"]["action"] == "GHOST_TEXT"
        assert "FinTech Corp" in (mapped["f_essay"]["proposed_value"] or "")

        assert mapped["f_pw"]["tier_used"] == "GUARDRAIL_BLOCK"
        assert mapped["f_pw"]["proposed_value"] is None


def test_5_logging_keeps_token_telemetry_unredacted_while_redacting_secrets() -> None:
    payload = {
        "input_tokens": 320,
        "output_tokens": 95,
        "total_tokens": 415,
        "estimated_tokens": 210,
        "api_key": "fake-secret-api-key",
        "auth_token": "dev-token-cand_01_aarav",
        "access_token": "jwt.secret.token",
        "token": "raw-token",
    }

    scrubbed = scrub_sensitive_dict(payload)

    assert scrubbed["input_tokens"] == 320
    assert scrubbed["output_tokens"] == 95
    assert scrubbed["total_tokens"] == 415
    assert scrubbed["estimated_tokens"] == 210
    assert scrubbed["api_key"] == REDACTED_VALUE
    assert scrubbed["auth_token"] == REDACTED_VALUE
    assert scrubbed["access_token"] == REDACTED_VALUE
    assert scrubbed["token"] == REDACTED_VALUE


def test_6_vault_only_map_fields_skips_learned_qa_and_clear_memory_is_tenant_scoped() -> None:
    aarav_headers = {"Authorization": "Bearer dev-token-cand_01_aarav"}
    meera_headers = {"Authorization": "Bearer dev-token-cand_02_meera"}
    captured_summaries: list[dict[str, Any]] = []

    class _SpyNoFillLLMProvider(BaseLLMProvider):
        async def map_fields_batch(
            self,
            fields: list[FieldDescriptor],
            evidence_map: dict[str, list[RetrievedChunk]],
            candidate_summary: dict[str, Any],
        ) -> LLMResponse:
            captured_summaries.append(dict(candidate_summary))
            return LLMResponse(
                batch=LLMFieldMappingBatch(
                    suggestions=[
                        LLMFieldSuggestion(
                            field_uid=field.field_uid,
                            proposed_value=None,
                            confidence_score=0.0,
                            supporting_evidence_id=None,
                        )
                        for field in fields
                    ]
                ),
                provider_name="spy-test",
                model_id="spy-test",
                input_tokens=10,
                output_tokens=5,
            )

    app.dependency_overrides[get_llm_provider_dep] = lambda: _SpyNoFillLLMProvider()

    with TestClient(app) as client:
        # Seed learned site memory for two separate candidates
        r1 = client.post(
            "/api/v1/learn-edits",
            headers=aarav_headers,
            json={
                "portal_domain": "www.roboform.com",
                "edits": [
                    {
                        "label_text": "Expected Annual CTC",
                        "field_type": "text",
                        "final_user_value": "24 LPA",
                    }
                ],
            },
        )
        assert r1.status_code == 200

        r2 = client.post(
            "/api/v1/learn-edits",
            headers=meera_headers,
            json={
                "portal_domain": "www.roboform.com",
                "edits": [
                    {
                        "label_text": "Expected Annual CTC",
                        "field_type": "text",
                        "final_user_value": "32 LPA",
                    }
                ],
            },
        )
        assert r2.status_code == 200

        # Vault-Only mode (use_learned_qa=False): MUST NOT recall learned_qa or seed login name
        vault_only_res = client.post(
            "/api/v1/map-fields",
            headers=aarav_headers,
            json={
                "portal_domain": "www.roboform.com",
                "use_learned_qa": False,
                "fields": [
                    {
                        "field_uid": "hl-field-ctc-vo",
                        "label_text": "Expected Annual CTC",
                        "field_type": "text",
                    }
                ],
            },
        )
        assert vault_only_res.status_code == 200
        item = vault_only_res.json()["mapped_fields"][0]
        assert item["proposed_value"] is None
        assert item["tier_used"] != "TIER_2_VECTOR"
        assert all(summary == {} for summary in captured_summaries)

        # DELETE /api/v1/learned-memory wipes strictly the authenticated candidate's rows
        clear_res = client.delete("/api/v1/learned-memory", headers=aarav_headers)
        assert clear_res.status_code == 200
        clear_body = clear_res.json()
        assert clear_body["cleared"] is True
        assert clear_body["deleted_count"] == 1

    async def _verify_scoped_delete() -> None:
        session_factory = get_session_factory()
        async with session_factory() as session:
            aarav_qas = await list_learned_qa(session, "cand_01_aarav")
            meera_qas = await list_learned_qa(session, "cand_02_meera")
            assert aarav_qas == []
            assert len(meera_qas) == 1
            assert meera_qas[0].answer_value == "32 LPA"

    asyncio.run(_verify_scoped_delete())
