from __future__ import annotations

import asyncio
import json
from collections.abc import Iterator
from contextlib import asynccontextmanager
from types import SimpleNamespace
from typing import Any
from unittest.mock import AsyncMock, MagicMock

import httpx
import pytest
from httpx import ASGITransport
from pydantic_ai.messages import ModelMessage, ModelResponse, ToolCallPart
from pydantic_ai.models.function import AgentInfo, FunctionModel

from app.agent.field_mapping.nodes.vector_rag import vector_memory_and_rag_node
from app.agent.field_mapping.state import FieldMappingState
from app.agent.self_learning import (
    ALLOWED_CORE_ATTRIBUTES_KEYS,
    ALLOWED_CORE_PROFILE_COLUMNS,
    classify_user_edits,
    execute_memory_writes,
    run_pre_admission_gate,
    run_self_learning_pipeline,
)
from app.agent.self_learning import classifier as classifier_mod
from app.agent.self_learning import write_engine as write_engine_mod
from app.core.config import get_settings
from app.db.learning_repo import update_candidate_core_profile
from app.db.models import Candidate, LearnedQaVector
from app.main import app
from app.routers import learning as learning_router_mod
from app.schemas.field_mapping import DistilledField
from app.schemas.learning import (
    EditClassificationItem,
    SanitizedEdit,
    UserFieldEdit,
)
from app.services.cache import CacheService, normalize_label_hash


@pytest.fixture(autouse=True)
def _offline_settings(monkeypatch: pytest.MonkeyPatch) -> Iterator[None]:
    monkeypatch.setenv("APP_ENV", "development")
    monkeypatch.setenv("REDIS_URL", "memory://")
    monkeypatch.setenv("LOGFIRE_SEND_TO_LOGFIRE", "false")
    get_settings.cache_clear()
    yield
    get_settings.cache_clear()


def _mock_async_db_with_candidate(candidate: Candidate | None) -> Any:
    scalar_result = MagicMock()
    scalar_result.scalar_one_or_none.return_value = candidate

    db = MagicMock()
    db.execute = AsyncMock(return_value=scalar_result)
    db.flush = AsyncMock()
    db.commit = AsyncMock()
    db.rollback = AsyncMock()
    db.add = MagicMock()
    db.get_bind = MagicMock(return_value=None)
    return db


def _sanitized(
    uid: str,
    label: str,
    value: str,
    field_type: str = "text",
) -> SanitizedEdit:
    return SanitizedEdit(
        field_uid=uid,
        label=label,
        field_type=field_type,
        original_proposed_value=None,
        user_final_value=value,
        section_hint=None,
    )


# ---------------------------------------------------------------------------
# 1. Pre-Admission Gate & Sanitization
# ---------------------------------------------------------------------------


@pytest.mark.parametrize(
    "sensitive_label",
    [
        "Electronic Signature - I certify under penalty of perjury",
        "Social Security Number (SSN)",
        "Have you ever been convicted of a felony?",
        "Voluntary Self-Identification of Veteran Status",
    ],
)
def test_pre_admission_gate_blocks_sensitive_and_legal_fields(
    sensitive_label: str,
) -> None:
    decisions = run_pre_admission_gate(
        [
            UserFieldEdit(
                field_uid="f_sens",
                label=sensitive_label,
                user_final_value="Some user value",
            )
        ]
    )
    assert len(decisions) == 1
    assert decisions[0].accepted is False
    assert decisions[0].sanitized_edit is None
    assert (
        decisions[0].rejection_reason
        == "Blocked sensitive/legal field from long-term memory"
    )


def test_pre_admission_gate_rejects_empty_and_unchanged_and_sanitizes_valid() -> None:
    edits = [
        UserFieldEdit(
            field_uid="f_empty",
            label="Expected CTC",
            user_final_value="   \t\n  ",
        ),
        UserFieldEdit(
            field_uid="f_unchanged",
            label="Expected CTC",
            original_proposed_value="18 LPA",
            user_final_value="  18 lpa\u200b ",
        ),
        UserFieldEdit(
            field_uid="f_valid",
            label="<b>Expected\u200b CTC</b> " + ("X" * 400),
            original_proposed_value="18 LPA",
            user_final_value="<span>24 LPA</span> " + ("Y" * 300),
        ),
    ]

    decisions = run_pre_admission_gate(
        edits,
        max_label_length=60,
        max_value_length=80,
    )
    by_uid = {d.field_uid: d for d in decisions}

    assert by_uid["f_empty"].accepted is False
    assert by_uid["f_empty"].rejection_reason == "Empty label or edit value"

    assert by_uid["f_unchanged"].accepted is False
    assert (
        by_uid["f_unchanged"].rejection_reason
        == "Unchanged from originally proposed value"
    )

    valid = by_uid["f_valid"]
    assert valid.accepted is True
    assert valid.sanitized_edit is not None
    assert "<b>" not in valid.sanitized_edit.label
    assert "\u200b" not in valid.sanitized_edit.label
    assert "<span>" not in valid.sanitized_edit.user_final_value
    assert valid.sanitized_edit.label.startswith("Expected CTC")
    assert valid.sanitized_edit.user_final_value.startswith("24 LPA")
    assert len(valid.sanitized_edit.label) <= 60
    assert len(valid.sanitized_edit.user_final_value) <= 80


# ---------------------------------------------------------------------------
# 2. CORE_PROFILE Mutable Allowlist & Cache Invalidation
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_core_profile_allowlist_and_cache_invalidation() -> None:
    candidate = Candidate(
        candidate_id="cand_01",
        first_name="Aarav",
        last_name="Sharma",
        email="aarav@example.com",
        phone_number="9999900000",
        attributes_jsonb={"expected_ctc": "18 LPA"},
    )
    db = _mock_async_db_with_candidate(candidate)

    # Allowed direct column: UPDATE then NOOP
    assert "phone_number" in ALLOWED_CORE_PROFILE_COLUMNS
    assert (
        await update_candidate_core_profile(db, "cand_01", "phone_number", "9876543210")
        == "UPDATE"
    )
    assert candidate.phone_number == "9876543210"
    assert (
        await update_candidate_core_profile(db, "cand_01", "phone_number", "9876543210")
        == "NOOP"
    )

    # Allowed JSONB attribute key: UPDATE then NOOP
    assert "expected_ctc" in ALLOWED_CORE_ATTRIBUTES_KEYS
    assert (
        await update_candidate_core_profile(db, "cand_01", "expected_ctc", "24 LPA")
        == "UPDATE"
    )
    assert candidate.attributes_jsonb["expected_ctc"] == "24 LPA"
    assert (
        await update_candidate_core_profile(db, "cand_01", "expected_ctc", "24 LPA")
        == "NOOP"
    )

    # Disallowed / privileged keys MUST be rejected without mutating Candidate
    for forbidden_key in ("candidate_id", "id", "email", "is_admin"):
        assert (
            await update_candidate_core_profile(db, "cand_01", forbidden_key, "tampered")
            == "REJECT"
        )
    assert candidate.candidate_id == "cand_01"
    assert candidate.email == "aarav@example.com"
    assert not hasattr(candidate, "is_admin")

    # Cache invalidation on CORE_PROFILE UPDATE via execute_memory_writes
    cache = CacheService(redis_url="memory://")
    portal = "boards.greenhouse.io"
    label = "Expected CTC"
    cache_key = f"ats:{portal}:{normalize_label_hash(label)}"
    await cache.set(cache_key, "expected_ctc", ttl_seconds=300)
    assert await cache.get(cache_key) == "expected_ctc"

    write_results = await execute_memory_writes(
        db=db,
        embedder=MagicMock(),
        cache=cache,
        candidate_id="cand_01",
        portal_domain=portal,
        accepted_edits=[_sanitized("f_ctc", label, "28 LPA")],
        classifications=[
            EditClassificationItem(
                field_uid="f_ctc",
                bucket="CORE_PROFILE",
                core_profile_key="expected_ctc",
                confidence=1.0,
            )
        ],
    )
    assert len(write_results) == 1
    assert write_results[0].action == "UPDATE"
    assert await cache.get(cache_key) is None


# ---------------------------------------------------------------------------
# 3. Hybrid Classifier & Fail-Safe Fallback
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_hybrid_classifier_zero_token_deterministic_fast_path() -> None:
    def _exploding_model(
        messages: list[ModelMessage],
        info: AgentInfo,
    ) -> ModelResponse:
        raise AssertionError("LLM must not be invoked for deterministic edits")

    edits = [
        _sanitized("f1", "Expected CTC", "24 LPA"),
        _sanitized("f2", "LinkedIn Profile URL", "https://linkedin.com/in/aarav"),
        _sanitized("f3", "Why do you want to join Stripe?", "Love payments infra"),
    ]

    results, tokens = await classify_user_edits(
        edits,
        "jobs.stripe.com",
        llm_model=FunctionModel(_exploding_model),
    )

    assert tokens == 0
    assert [(r.field_uid, r.bucket, r.core_profile_key) for r in results] == [
        ("f1", "CORE_PROFILE", "expected_ctc"),
        ("f2", "CORE_PROFILE", "linkedin_url"),
        ("f3", "ROLE_SPECIFIC", None),
    ]


@pytest.mark.asyncio
async def test_hybrid_classifier_fail_safe_on_timeout_invalid_key_and_low_confidence(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    ambiguous = [
        _sanitized("f_bad_key", "What is your recovery alias?", "alias@example.com"),
        _sanitized("f_low_conf", "Describe your ideal team culture", "High ownership"),
    ]

    def _invalid_and_low_conf_model(
        messages: list[ModelMessage],
        info: AgentInfo,
    ) -> ModelResponse:
        tool_name = info.output_tools[0].name
        payload = {
            "classifications": [
                {
                    "field_uid": "f_bad_key",
                    "bucket": "CORE_PROFILE",
                    "core_profile_key": "email",  # disallowed
                    "confidence": 0.96,
                    "reason": "Disallowed key test",
                },
                {
                    "field_uid": "f_low_conf",
                    "bucket": "REUSABLE_QA",
                    "core_profile_key": None,
                    "confidence": 0.55,  # below 0.70 threshold
                    "reason": "Low confidence test",
                },
            ]
        }
        return ModelResponse(
            parts=[ToolCallPart(tool_name=tool_name, args=json.dumps(payload))]
        )

    results, _tokens = await classify_user_edits(
        ambiguous,
        "boards.greenhouse.io",
        llm_model=FunctionModel(_invalid_and_low_conf_model),
    )
    assert all(r.bucket == "ROLE_SPECIFIC" for r in results)
    assert all(r.core_profile_key is None for r in results)

    # Timeout fail-safe
    async def _raise_timeout(coro: Any, *_args: Any, **_kwargs: Any) -> Any:
        if hasattr(coro, "close"):
            coro.close()
        raise asyncio.TimeoutError("Simulated LLM timeout")

    monkeypatch.setattr(classifier_mod.asyncio, "wait_for", _raise_timeout)
    timeout_results, timeout_tokens = await classify_user_edits(
        [_sanitized("f_timeout", "Describe your backend architecture style", "Modular")],
        "boards.greenhouse.io",
        llm_model=FunctionModel(_invalid_and_low_conf_model),
    )
    assert timeout_tokens == 0
    assert len(timeout_results) == 1
    assert timeout_results[0].bucket == "ROLE_SPECIFIC"
    assert timeout_results[0].confidence == 0.0


# ---------------------------------------------------------------------------
# 4. 0.92 Semantic Deduplication Write Rules & Intra-Batch Dedup
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_write_engine_semantic_dedup_and_intra_batch_rules(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    embedder = MagicMock()
    embedder.embed_texts.return_value = [
        [1.0, 0.0, 0.0, 0.0],  # q_add
        [0.0, 1.0, 0.0, 0.0],  # q_update
        [0.0, 0.0, 1.0, 0.0],  # q_noop
    ]

    existing_update_row = SimpleNamespace(
        id=10,
        candidate_id="cand_01",
        answer_value="Old answer",
        category="REUSABLE",
        portal_domain="boards.greenhouse.io",
    )
    existing_noop_row = SimpleNamespace(
        id=11,
        candidate_id="cand_01",
        answer_value="Same answer",
        category="REUSABLE",
        portal_domain="boards.greenhouse.io",
    )

    async def _fake_find_similar(
        db: Any,
        candidate_id: str,
        query_embedding: list[float],
        similarity_threshold: float = 0.92,
        scope: str | None = None,
    ) -> tuple[Any, float] | None:
        assert similarity_threshold == pytest.approx(0.92)
        if query_embedding == [1.0, 0.0, 0.0, 0.0]:
            return None
        if query_embedding == [0.0, 1.0, 0.0, 0.0]:
            return (existing_update_row, 0.95)
        if query_embedding == [0.0, 0.0, 1.0, 0.0]:
            return (existing_noop_row, 0.97)
        return None

    upsert_calls: list[dict[str, Any]] = []

    async def _fake_upsert(**kwargs: Any) -> str:
        upsert_calls.append(kwargs)
        existing = kwargs.get("existing_row")
        if existing is None:
            return "ADD"
        if existing.answer_value == kwargs["answer_text"]:
            return "NOOP"
        return "UPDATE"

    monkeypatch.setattr(write_engine_mod, "find_similar_learned_qa", _fake_find_similar)
    monkeypatch.setattr(write_engine_mod, "upsert_learned_qa", _fake_upsert)

    edits = [
        # Superseded duplicate of q_add (same normalized label)
        _sanitized("q_dup_old", "Describe your leadership style?", "Draft 1"),
        _sanitized("q_add", "Describe your leadership style", "Draft 2"),
        _sanitized("q_update", "Describe your testing philosophy", "New answer"),
        _sanitized("q_noop", "Describe your debugging process", "Same answer"),
    ]
    classifications = [
        EditClassificationItem(field_uid="q_dup_old", bucket="REUSABLE_QA", confidence=0.9),
        EditClassificationItem(field_uid="q_add", bucket="REUSABLE_QA", confidence=0.95),
        EditClassificationItem(field_uid="q_update", bucket="REUSABLE_QA", confidence=0.92),
        EditClassificationItem(field_uid="q_noop", bucket="REUSABLE_QA", confidence=0.94),
    ]

    results = await execute_memory_writes(
        db=MagicMock(),
        embedder=embedder,
        cache=CacheService(redis_url="memory://"),
        candidate_id="cand_01",
        portal_domain="boards.greenhouse.io",
        accepted_edits=edits,
        classifications=classifications,
    )

    # Single batch embedding call only for the 3 surviving active QA edits
    embedder.embed_texts.assert_called_once()
    assert len(embedder.embed_texts.call_args.args[0]) == 3

    assert [r.field_uid for r in results] == ["q_dup_old", "q_add", "q_update", "q_noop"]
    assert results[0].action == "NOOP"
    assert results[0].reason == "Superseded by later edit in same batch"
    assert results[1].action == "ADD"
    assert results[2].action == "UPDATE"
    assert results[3].action == "NOOP"

    assert upsert_calls[0]["existing_row"] is None
    assert upsert_calls[1]["existing_row"] is existing_update_row
    assert upsert_calls[2]["existing_row"] is existing_noop_row


# ---------------------------------------------------------------------------
# 5. ROLE_SPECIFIC Isolation End-to-End (Write + Tier 2 Retrieval)
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_role_specific_isolation_between_write_engine_and_tier2_vector_rag(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    persisted_rows: list[LearnedQaVector] = []

    async def _fake_find_similar(*_args: Any, **_kwargs: Any) -> None:
        return None

    async def _fake_upsert(
        db: Any,
        candidate_id: str,
        question_label: str,
        answer_text: str,
        embedding: list[float],
        scope: str,
        existing_row: Any | None = None,
        source_portal: str | None = None,
        field_type: str = "text",
    ) -> str:
        persisted_rows.append(
            LearnedQaVector(
                id=len(persisted_rows) + 1,
                candidate_id=candidate_id,
                portal_domain=source_portal or "unknown",
                label_text=question_label,
                normalized_label_hash="hash",
                field_type=field_type,
                answer_value=answer_text,
                category=scope,
                embedding=embedding,
            )
        )
        return "ADD"

    monkeypatch.setattr(write_engine_mod, "find_similar_learned_qa", _fake_find_similar)
    monkeypatch.setattr(write_engine_mod, "upsert_learned_qa", _fake_upsert)

    embedder = MagicMock()
    embedder.embed_texts.return_value = [[1.0, 0.0, 0.0, 0.0]]

    write_results = await execute_memory_writes(
        db=MagicMock(),
        embedder=embedder,
        cache=CacheService(redis_url="memory://"),
        candidate_id="cand_01",
        portal_domain="boards.greenhouse.io",
        accepted_edits=[
            _sanitized(
                "f_role",
                "Why do you want to join Greenhouse?",
                "Greenhouse-specific motivation",
            )
        ],
        classifications=[
            EditClassificationItem(
                field_uid="f_role",
                bucket="ROLE_SPECIFIC",
                core_profile_key=None,
                confidence=1.0,
            )
        ],
    )
    assert write_results[0].action == "ADD"
    assert len(persisted_rows) == 1
    assert persisted_rows[0].category == "ROLE_SPECIFIC"
    assert persisted_rows[0].portal_domain == "boards.greenhouse.io"

    # Now simulate Tier 2 vector_memory_and_rag_node querying on a DIFFERENT portal (jobs.lever.co):
    # SQLite-style mock DB returns only rows matching the SQL filter (~category.startswith("ROLE_SPECIFIC"))
    mock_result = MagicMock()
    mock_result.scalars.return_value.all.return_value = [
        row for row in persisted_rows if not row.category.startswith("ROLE_SPECIFIC")
    ]
    mock_db = MagicMock()
    mock_db.get_bind.return_value = None
    mock_db.execute = AsyncMock(return_value=mock_result)

    target_field = DistilledField(
        field_uid="lever_q1",
        label="Why do you want to join Lever?",
    )
    state: FieldMappingState = {
        "candidate_id": "cand_01",
        "portal_domain": "jobs.lever.co",
        "all_fields": {"lever_q1": target_field},
        "unresolved_fields": [target_field],
        "resolved_fields": [],
        "validated_fields": [],
        "rag_context_chunks": {},
        "candidate_profile_summary": {},
        "tokens_used": 0,
        "retry_count": 0,
    }

    tier2_out = await vector_memory_and_rag_node(
        state,
        config={"configurable": {"db": mock_db, "embedder": embedder}},
    )
    assert tier2_out["resolved_fields"] == []
    assert [f.field_uid for f in tier2_out["unresolved_fields"]] == ["lever_q1"]


# ---------------------------------------------------------------------------
# 6. POST /api/v1/learn-edits (202 Accepted) & Background Pipeline
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_learn_edits_endpoint_202_ack_and_400_limit(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    scheduled: list[dict[str, Any]] = []

    async def _fake_bg_pipeline(
        candidate_id: str,
        portal_domain: str,
        edits: list[UserFieldEdit],
    ) -> dict[str, int]:
        scheduled.append(
            {
                "candidate_id": candidate_id,
                "portal_domain": portal_domain,
                "count": len(edits),
            }
        )
        return {}

    monkeypatch.setattr(learning_router_mod, "run_self_learning_pipeline", _fake_bg_pipeline)

    headers = {"Authorization": "Bearer dev-token-cand_01"}
    transport = ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        ok_resp = await client.post(
            "/api/v1/learn-edits",
            headers=headers,
            json={
                "portal_domain": "boards.greenhouse.io",
                "edits": [
                    {
                        "field_uid": "f1",
                        "label": "Expected CTC",
                        "original_proposed_value": "18 LPA",
                        "user_final_value": "24 LPA",
                    },
                    {
                        "field_uid": "f2",
                        "label": "Why do you want to join Stripe?",
                        "user_final_value": "Strong engineering culture",
                    },
                ],
            },
        )
        assert ok_resp.status_code == 202
        assert ok_resp.json() == {
            "status": "accepted",
            "portal_domain": "boards.greenhouse.io",
            "queued_count": 2,
        }

        too_many_edits = [
            {
                "field_uid": f"f_{i}",
                "label": f"Question {i}",
                "user_final_value": "Answer",
            }
            for i in range(get_settings().MAX_EDITS_PER_REQUEST + 1)
        ]
        bad_resp = await client.post(
            "/api/v1/learn-edits",
            headers=headers,
            json={
                "portal_domain": "boards.greenhouse.io",
                "edits": too_many_edits,
            },
        )
        assert bad_resp.status_code == 400

    assert scheduled == [
        {
            "candidate_id": "cand_01",
            "portal_domain": "boards.greenhouse.io",
            "count": 2,
        }
    ]


@pytest.mark.asyncio
async def test_run_self_learning_pipeline_commits_and_returns_counters(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    candidate = Candidate(
        candidate_id="cand_01",
        first_name="Aarav",
        last_name="Sharma",
        email="aarav@example.com",
        attributes_jsonb={"expected_ctc": "18 LPA"},
    )
    mock_db = _mock_async_db_with_candidate(candidate)

    @asynccontextmanager
    async def _mock_session_factory() -> Any:
        yield mock_db

    async def _fake_find_similar(*_args: Any, **_kwargs: Any) -> None:
        return None

    async def _fake_upsert(*_args: Any, **_kwargs: Any) -> str:
        return "ADD"

    monkeypatch.setattr(write_engine_mod, "find_similar_learned_qa", _fake_find_similar)
    monkeypatch.setattr(write_engine_mod, "upsert_learned_qa", _fake_upsert)

    embedder = MagicMock()
    embedder.embed_texts.return_value = [[0.2, 0.8, 0.0, 0.0]]
    cache = CacheService(redis_url="memory://")

    edits = [
        # Rejected at pre-admission (sensitive)
        UserFieldEdit(
            field_uid="f_ssn",
            label="Social Security Number (SSN)",
            user_final_value="123-45-6789",
        ),
        # Accepted -> CORE_PROFILE UPDATE
        UserFieldEdit(
            field_uid="f_ctc",
            label="Expected CTC",
            original_proposed_value="18 LPA",
            user_final_value="24 LPA",
        ),
        # Accepted -> ROLE_SPECIFIC ADD
        UserFieldEdit(
            field_uid="f_why",
            label="Why do you want to join Stripe?",
            user_final_value="Love distributed payments systems",
        ),
    ]

    counts = await run_self_learning_pipeline(
        candidate_id="cand_01",
        portal_domain="jobs.stripe.com",
        edits=edits,
        session_factory=_mock_session_factory,
        embedder=embedder,
        cache=cache,
    )

    mock_db.commit.assert_awaited_once()
    mock_db.rollback.assert_not_awaited()
    assert candidate.attributes_jsonb["expected_ctc"] == "24 LPA"
    assert counts == {
        "raw": 3,
        "accepted": 2,
        "rejected_pre_admission": 1,
        "add": 1,
        "update": 1,
        "noop": 0,
        "reject": 0,
        "tokens_used": 0,
    }
