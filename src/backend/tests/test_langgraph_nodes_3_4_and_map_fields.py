from __future__ import annotations

import asyncio
from collections.abc import Iterator
from pathlib import Path
from typing import Any

import httpx
import pytest
from fastapi.testclient import TestClient

from app.agent.graph import run_mapping_pipeline
from app.agent.state import FieldDescriptor, RetrievedChunk
from app.core.config import get_settings
from app.db.base import dispose_engine, get_session_factory, init_db_tables
from app.db.repository import save_learned_qa, upsert_candidate_profile
from app.main import app
from app.routers.mapping import get_llm_provider_dep
from app.schemas.mapping import LLMFieldMappingBatch, LLMFieldSuggestion
from app.services.cache import CacheService, reset_cache_service
from app.services.embeddings import EmbeddingService, compute_label_hash
from app.services.llm_provider import BaseLLMProvider, LLMResponse
from tests.test_profile_resume import AARAV_SYNTHETIC_RESUME_LINES, _build_synthetic_pdf


class MockLLMProvider(BaseLLMProvider):
    """Deterministic test double recording calls and returning scripted suggestions."""

    def __init__(
        self,
        suggestions: list[LLMFieldSuggestion] | None = None,
        *,
        error_to_raise: Exception | None = None,
    ) -> None:
        self._suggestions = suggestions or []
        self._error = error_to_raise
        self.call_count = 0
        self.seen_field_uids: list[str] = []

    async def map_fields_batch(
        self,
        fields: list[FieldDescriptor],
        evidence_map: dict[str, list[RetrievedChunk]],
        candidate_summary: dict[str, Any],
    ) -> LLMResponse:
        self.call_count += 1
        self.seen_field_uids.extend(f.field_uid for f in fields)
        if self._error is not None:
            raise self._error
        return LLMResponse(
            batch=LLMFieldMappingBatch(suggestions=self._suggestions),
            provider_name="mock",
            model_id="mock-flash",
            input_tokens=120,
            output_tokens=35,
        )


@pytest.fixture(autouse=True)
def _isolated_mapping_env(
    monkeypatch: pytest.MonkeyPatch,
    tmp_path: Path,
) -> Iterator[None]:
    db_path = tmp_path / "mapping_b5_test.db"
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


def _seed_aarav_via_upload(client: TestClient) -> dict[str, str]:
    headers = {"Authorization": "Bearer dev-token-cand_01_aarav"}
    pdf_bytes = _build_synthetic_pdf(AARAV_SYNTHETIC_RESUME_LINES)
    res = client.post(
        "/api/v1/profile/resume",
        headers=headers,
        files={"file": ("Candidate_1_Resume.pdf", pdf_bytes, "application/pdf")},
    )
    assert res.status_code == 200
    return headers


def test_1_batched_llm_and_dropdown_range_enforcer() -> None:
    mock_llm = MockLLMProvider(
        suggestions=[
            LLMFieldSuggestion(
                field_uid="hl-field-py",
                proposed_value="6 years",
                confidence_score=0.94,
                supporting_evidence_id="chunk_exp_01",
            )
        ]
    )
    app.dependency_overrides[get_llm_provider_dep] = lambda: mock_llm

    with TestClient(app) as client:
        headers = _seed_aarav_via_upload(client)
        res = client.post(
            "/api/v1/map-fields",
            headers=headers,
            json={
                "portal_domain": "boards.greenhouse.io",
                "fields": [
                    {
                        "field_uid": "hl-field-py",
                        "label_text": "How many years of production experience do you have with Python and FastAPI?",
                        "field_type": "select",
                        "options": ["0-1 years", "1-3 years", "3-5 years", "5+ years"],
                    }
                ],
            },
        )

    assert res.status_code == 200
    assert mock_llm.call_count == 1
    mapped = res.json()["mapped_fields"]
    assert len(mapped) == 1
    assert mapped[0]["field_uid"] == "hl-field-py"
    assert mapped[0]["proposed_value"] == "5+ years"
    assert mapped[0]["action"] == "AUTO_FILL"
    assert mapped[0]["tier_used"] == "TIER_3_LLM"
    assert mapped[0]["supporting_evidence_id"] == "chunk_exp_01"


def test_2_guardrail_1_blocks_hallucinated_evidence_id() -> None:
    mock_llm = MockLLMProvider(
        suggestions=[
            LLMFieldSuggestion(
                field_uid="hl-field-py",
                proposed_value="5+ years",
                confidence_score=0.95,
                supporting_evidence_id="chunk_hallucinated_99",
            )
        ]
    )
    app.dependency_overrides[get_llm_provider_dep] = lambda: mock_llm

    with TestClient(app) as client:
        headers = _seed_aarav_via_upload(client)
        res = client.post(
            "/api/v1/map-fields",
            headers=headers,
            json={
                "portal_domain": "boards.greenhouse.io",
                "fields": [
                    {
                        "field_uid": "hl-field-py",
                        "label_text": "Years of production experience with Python and FastAPI?",
                        "field_type": "select",
                        "options": ["0-1 years", "1-3 years", "3-5 years", "5+ years"],
                    }
                ],
            },
        )

    assert res.status_code == 200
    item = res.json()["mapped_fields"][0]
    assert item["proposed_value"] is None
    assert item["action"] == "NEEDS_USER_INPUT"
    assert item["tier_used"] == "GUARDRAIL_BLOCK"


def test_3_guardrail_2_confidence_thresholds() -> None:
    mock_llm = MockLLMProvider(
        suggestions=[
            LLMFieldSuggestion(
                field_uid="hl-field-notice",
                proposed_value="30 days",
                confidence_score=0.68,
                supporting_evidence_id="candidate_profile",
            ),
            LLMFieldSuggestion(
                field_uid="hl-field-why",
                proposed_value="Some uncertain answer",
                confidence_score=0.35,
                supporting_evidence_id="chunk_exp_01",
            ),
        ]
    )
    app.dependency_overrides[get_llm_provider_dep] = lambda: mock_llm

    with TestClient(app) as client:
        headers = _seed_aarav_via_upload(client)
        res = client.post(
            "/api/v1/map-fields",
            headers=headers,
            json={
                "portal_domain": "boards.greenhouse.io",
                "fields": [
                    {
                        "field_uid": "hl-field-notice",
                        "label_text": "Current Notice Period (Days)",
                        "field_type": "number",
                    },
                    {
                        "field_uid": "hl-field-why",
                        "label_text": "Why do you want to join FinTech Corp?",
                        "field_type": "textarea",
                    },
                ],
            },
        )

    assert res.status_code == 200
    mapped = {item["field_uid"]: item for item in res.json()["mapped_fields"]}

    # 0.68 -> GHOST_TEXT (also numeric normalized "30 days" -> "30")
    assert mapped["hl-field-notice"]["action"] == "GHOST_TEXT"
    assert mapped["hl-field-notice"]["proposed_value"] == "30"
    assert mapped["hl-field-notice"]["confidence_score"] == 0.68

    # 0.35 -> NEEDS_USER_INPUT with proposed_value=None
    assert mapped["hl-field-why"]["action"] == "NEEDS_USER_INPUT"
    assert mapped["hl-field-why"]["proposed_value"] is None


def test_4_guardrail_4_blocks_legal_and_password_without_calling_llm() -> None:
    mock_llm = MockLLMProvider(suggestions=[])
    app.dependency_overrides[get_llm_provider_dep] = lambda: mock_llm

    with TestClient(app) as client:
        headers = _seed_aarav_via_upload(client)
        res = client.post(
            "/api/v1/map-fields",
            headers=headers,
            json={
                "portal_domain": "boards.greenhouse.io",
                "fields": [
                    {
                        "field_uid": "hl-field-legal",
                        "label_text": "I certify under penalty of perjury that all information provided is accurate.",
                        "field_type": "checkbox",
                    },
                    {
                        "field_uid": "hl-field-pass",
                        "label_text": "Create Portal Password",
                        "field_type": "password",
                    },
                ],
            },
        )

    assert res.status_code == 200
    assert mock_llm.call_count == 0
    for item in res.json()["mapped_fields"]:
        assert item["action"] == "NEEDS_USER_INPUT"
        assert item["tier_used"] == "GUARDRAIL_BLOCK"
        assert item["proposed_value"] is None


def test_5_conditional_edge_skips_llm_when_tier_2_resolves_all() -> None:
    async def _run() -> None:
        await init_db_tables()
        cache = CacheService(redis_url="memory://")
        embedder = EmbeddingService(provider="local-hash")
        mock_llm = MockLLMProvider(suggestions=[])
        session_factory = get_session_factory()

        label = "What is your expected annual compensation (CTC)?"
        vecs, _ = await embedder.embed_texts([label])

        async with session_factory() as session:
            await upsert_candidate_profile(
                session,
                candidate_id="cand_01_aarav",
                profile_data={"first_name": "Aarav", "last_name": "Sharma"},
            )
            await save_learned_qa(
                session,
                candidate_id="cand_01_aarav",
                portal_domain="boards.greenhouse.io",
                label_text=label,
                normalized_label_hash=compute_label_hash(label),
                field_type="text",
                answer_value="24 LPA",
                category="REUSABLE_FACT",
                embedding=vecs[0],
            )

            state = await run_mapping_pipeline(
                session=session,
                cache=cache,
                embedding_service=embedder,
                llm_provider=mock_llm,
                candidate_id="cand_01_aarav",
                portal_domain="jobs.ashbyhq.com",
                fields=[
                    FieldDescriptor(
                        field_uid="hl-field-ctc",
                        label_text="Expected annual compensation CTC?",
                        field_type="text",
                    )
                ],
            )

            assert mock_llm.call_count == 0
            assert state["llm_usage"].llm_called is False
            assert state["llm_usage"].input_tokens == 0
            assert "node_3_batched_micro_llm" not in state["node_trace"]
            assert state["final_mapped_fields"][0].proposed_value == "24 LPA"
            assert state["final_mapped_fields"][0].action == "AUTO_FILL"
            assert state["final_mapped_fields"][0].tier_used == "TIER_2_VECTOR"

        await cache.close()

    asyncio.run(_run())


def test_6_graceful_degradation_on_llm_timeout_preserves_tier_2() -> None:
    timeout_llm = MockLLMProvider(
        error_to_raise=httpx.TimeoutException("Simulated Gemini timeout")
    )
    app.dependency_overrides[get_llm_provider_dep] = lambda: timeout_llm

    with TestClient(app) as client:
        headers = _seed_aarav_via_upload(client)

        async def _seed_qa() -> None:
            embedder = EmbeddingService(provider="local-hash")
            label = "Expected Annual CTC"
            vecs, _ = await embedder.embed_texts([label])
            session_factory = get_session_factory()
            async with session_factory() as session:
                await save_learned_qa(
                    session,
                    candidate_id="cand_01_aarav",
                    portal_domain="boards.greenhouse.io",
                    label_text=label,
                    normalized_label_hash=compute_label_hash(label),
                    field_type="text",
                    answer_value="24 LPA",
                    category="REUSABLE_FACT",
                    embedding=vecs[0],
                )

        asyncio.run(_seed_qa())

        res = client.post(
            "/api/v1/map-fields",
            headers=headers,
            json={
                "portal_domain": "boards.greenhouse.io",
                "fields": [
                    {
                        "field_uid": "hl-field-ctc",
                        "label_text": "Expected Annual CTC",
                        "field_type": "text",
                    },
                    {
                        "field_uid": "hl-field-essay",
                        "label_text": "Describe a distributed system you architected in production.",
                        "field_type": "textarea",
                    },
                ],
            },
        )

    assert res.status_code == 200
    assert timeout_llm.call_count == 1
    mapped = {item["field_uid"]: item for item in res.json()["mapped_fields"]}
    assert mapped["hl-field-ctc"]["proposed_value"] == "24 LPA"
    assert mapped["hl-field-ctc"]["action"] == "AUTO_FILL"
    assert mapped["hl-field-essay"]["action"] == "NEEDS_USER_INPUT"
    assert mapped["hl-field-essay"]["proposed_value"] is None


def test_7_auth_required_and_rate_limit_enforced(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("RATE_LIMIT_PER_MIN", "2")
    get_settings.cache_clear()

    mock_llm = MockLLMProvider(suggestions=[])
    app.dependency_overrides[get_llm_provider_dep] = lambda: mock_llm

    payload = {
        "portal_domain": "boards.greenhouse.io",
        "fields": [
            {
                "field_uid": "hl-field-1",
                "label_text": "Create Portal Password",
                "field_type": "password",
            }
        ],
    }

    with TestClient(app) as client:
        # Missing auth -> 401
        unauth = client.post("/api/v1/map-fields", json=payload)
        assert unauth.status_code == 401

        headers = {"Authorization": "Bearer dev-token-cand_01_aarav"}
        assert client.post("/api/v1/map-fields", headers=headers, json=payload).status_code == 200
        assert client.post("/api/v1/map-fields", headers=headers, json=payload).status_code == 200
        # 3rd request within 60s exceeds RATE_LIMIT_PER_MIN=2 -> 429
        limited = client.post("/api/v1/map-fields", headers=headers, json=payload)
        assert limited.status_code == 429
