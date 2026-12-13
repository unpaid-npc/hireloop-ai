from __future__ import annotations

import asyncio
from collections.abc import Iterator
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient
from pydantic_ai.messages import ModelMessage, ModelResponse, ToolCallPart
from pydantic_ai.models.function import AgentInfo, FunctionModel

from app.agent.field_mapping import (
    FIELD_MAPPING_SYSTEM_PROMPT,
    FieldMappingState,
    batched_structured_llm_node,
    build_batched_mapping_user_prompt,
    field_mapping_graph,
    guardrail_validator_node,
    should_invoke_llm,
)
from app.core.config import get_settings
from app.db.base import dispose_engine, get_session_factory, init_db_tables
from app.db.models import AtsDomainMapping
from app.db.repository import (
    replace_resume_chunks,
    save_learned_qa,
    upsert_candidate_profile,
)
from app.main import app
from app.schemas.field_mapping import (
    BatchedLLMMappingItem,
    BatchedLLMMappingOutput,
    DistilledField,
)
from app.services.cache import CacheService, normalize_label_hash, reset_cache_service
from app.services.embeddings import EmbeddingService


@pytest.fixture(autouse=True)
def _isolated_phase3b_env(
    monkeypatch: pytest.MonkeyPatch,
    tmp_path: Path,
) -> Iterator[None]:
    db_path = tmp_path / "phase3b_field_mapping.db"
    monkeypatch.setenv("APP_ENV", "development")
    monkeypatch.setenv("DATABASE_URL", f"sqlite+aiosqlite:///{db_path.as_posix()}")
    monkeypatch.setenv("REDIS_URL", "memory://")
    monkeypatch.setenv("EMBEDDING_PROVIDER", "local-hash")
    monkeypatch.setenv("LOGFIRE_SEND_TO_LOGFIRE", "false")
    get_settings.cache_clear()
    yield
    asyncio.run(reset_cache_service())
    asyncio.run(dispose_engine())
    get_settings.cache_clear()


def _make_structured_model(
    payload: BatchedLLMMappingOutput,
    *,
    call_counter: list[int] | None = None,
) -> FunctionModel:
    def _responder(_messages: list[ModelMessage], info: AgentInfo) -> ModelResponse:
        if call_counter is not None:
            call_counter.append(1)
        tool_name = info.output_tools[0].name
        return ModelResponse(
            parts=[ToolCallPart(tool_name=tool_name, args=payload.model_dump())]
        )

    return FunctionModel(_responder)


def test_prompts_and_should_invoke_llm() -> None:
    assert "supporting_evidence_id" in FIELD_MAPPING_SYSTEM_PROMPT
    assert "options" in FIELD_MAPPING_SYSTEM_PROMPT

    prompt = build_batched_mapping_user_prompt(
        portal_domain="boards.greenhouse.io",
        profile_summary={"full_name": "Aarav Sharma", "city": "Bengaluru"},
        rag_context_chunks={"chunk_exp_01": "Built FastAPI microservices at Acme."},
        unresolved_fields=[
            DistilledField(
                field_uid="f-1",
                label="Work Mode Preference",
                field_type="select",
                options=["Remote", "Hybrid", "On-site"],
                required=True,
            )
        ],
    )
    assert "<candidate_profile>" in prompt
    assert "<resume_chunks>" in prompt
    assert "[chunk_id=chunk_exp_01]" in prompt
    assert "<target_fields>" in prompt
    assert "Hybrid" in prompt

    base_state: FieldMappingState = {
        "candidate_id": "cand_1",
        "portal_domain": "greenhouse.io",
        "unresolved_fields": [],
        "resolved_fields": [],
        "rag_context_chunks": {},
        "candidate_profile_summary": {},
        "tokens_used": 0,
        "retry_count": 0,
    }
    assert should_invoke_llm(base_state) == "skip_llm"

    non_empty_state = dict(base_state)
    non_empty_state["unresolved_fields"] = [
        DistilledField(field_uid="f-1", label="Bio")
    ]
    assert should_invoke_llm(non_empty_state) == "call_llm"  # type: ignore[arg-type]


def test_node_3_batched_llm_structured_mapping_and_omission_fallback() -> None:
    async def _run() -> None:
        calls: list[int] = []
        fake_output = BatchedLLMMappingOutput(
            mappings=[
                BatchedLLMMappingItem(
                    field_uid="f-auto",
                    proposed_value="Python, FastAPI",
                    confidence_score=0.92,
                    supporting_evidence_id="chunk_01",
                    reason="Explicitly listed in experience",
                ),
                BatchedLLMMappingItem(
                    field_uid="f-ghost",
                    proposed_value="Hybrid",
                    confidence_score=0.65,
                    supporting_evidence_id="profile:city",
                    reason="Inferred from city",
                ),
                BatchedLLMMappingItem(
                    field_uid="f-null",
                    proposed_value=None,
                    confidence_score=0.0,
                    supporting_evidence_id=None,
                    reason="Not in resume",
                ),
                # f-omitted intentionally left out
            ]
        )
        model = _make_structured_model(fake_output, call_counter=calls)

        state: FieldMappingState = {
            "candidate_id": "cand_llm",
            "portal_domain": "jobs.lever.co",
            "unresolved_fields": [
                DistilledField(field_uid="f-auto", label="Primary Tech Stack"),
                DistilledField(
                    field_uid="f-ghost",
                    label="Preferred Work Mode",
                    options=["Remote", "Hybrid", "On-site"],
                ),
                DistilledField(field_uid="f-null", label="Security Clearance"),
                DistilledField(field_uid="f-omitted", label="Patent Number"),
            ],
            "resolved_fields": [],
            "rag_context_chunks": {"chunk_01": "Built Python and FastAPI APIs."},
            "candidate_profile_summary": {"city": "Bengaluru"},
            "tokens_used": 0,
            "retry_count": 0,
        }

        diff = await batched_structured_llm_node(
            state,
            {"configurable": {"llm_model": model}},
        )

        # Exactly ONE batched LLM call
        assert len(calls) == 1
        assert diff["unresolved_fields"] == []
        by_uid = {item.field_uid: item for item in diff["resolved_fields"]}

        assert by_uid["f-auto"].resolved_tier == "TIER_3_LLM"
        assert by_uid["f-auto"].action == "AUTO_FILL"
        assert by_uid["f-auto"].supporting_evidence_id == "chunk_01"

        assert by_uid["f-ghost"].resolved_tier == "TIER_3_LLM"
        assert by_uid["f-ghost"].action == "GHOST_TEXT"

        assert by_uid["f-null"].resolved_tier == "UNRESOLVED"
        assert by_uid["f-null"].action == "NEEDS_USER_INPUT"
        assert by_uid["f-null"].proposed_value is None

        assert by_uid["f-omitted"].resolved_tier == "UNRESOLVED"
        assert by_uid["f-omitted"].action == "NEEDS_USER_INPUT"
        assert by_uid["f-omitted"].reason == "omitted_by_llm"

        # Node 4 writes to validated_fields without touching resolved_fields
        node4_diff = await guardrail_validator_node(state, {})
        assert node4_diff == {"validated_fields": []}
        assert "resolved_fields" not in node4_diff

    asyncio.run(_run())


def test_node_3_graceful_degradation_on_timeout_and_preserves_tier_1_2(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    async def _run() -> None:
        await init_db_tables()
        monkeypatch.setenv("LLM_TIMEOUT_SECONDS", "0.05")
        get_settings.cache_clear()

        cache = CacheService(redis_url="memory://")
        embedder = EmbeddingService(provider="local-hash")
        session_factory = get_session_factory()

        async def _slow_responder(
            _messages: list[ModelMessage],
            _info: AgentInfo,
        ) -> ModelResponse:
            await asyncio.sleep(0.5)
            return ModelResponse(parts=[])

        slow_model = FunctionModel(_slow_responder)

        async with session_factory() as db:
            await upsert_candidate_profile(
                db,
                candidate_id="cand_timeout",
                profile_data={"first_name": "Maya", "last_name": "Rao"},
            )
            db.add(
                AtsDomainMapping(
                    hostname="boards.greenhouse.io",
                    normalized_label_hash=normalize_label_hash("Full Name"),
                    internal_schema_key="full_name",
                    is_verified=True,
                )
            )
            await db.commit()

            (vecs, _) = await embedder.embed_texts(["Notice Period", "FastAPI work"])
            await save_learned_qa(
                db,
                candidate_id="cand_timeout",
                portal_domain="lever.co",
                label_text="Notice Period",
                normalized_label_hash=normalize_label_hash("Notice Period"),
                field_type="text",
                answer_value="15 days",
                category="REUSABLE_FACT",
                embedding=vecs[0],
            )
            await replace_resume_chunks(
                db,
                candidate_id="cand_timeout",
                chunks=[
                    {
                        "chunk_id": "chunk_t1",
                        "source_section": "work_experience",
                        "content_text": "Led FastAPI backend services.",
                        "embedding": vecs[1],
                    }
                ],
            )

            final_state = await field_mapping_graph.ainvoke(
                {
                    "candidate_id": "cand_timeout",
                    "portal_domain": "boards.greenhouse.io",
                    "unresolved_fields": [
                        DistilledField(field_uid="f-1", label="Full Name"),
                        DistilledField(field_uid="f-2", label="Notice Period"),
                        DistilledField(field_uid="f-3", label="Describe your leadership style"),
                    ],
                    "resolved_fields": [],
                    "rag_context_chunks": {},
                    "candidate_profile_summary": {},
                    "tokens_used": 0,
                    "retry_count": 0,
                },
                config={
                    "configurable": {
                        "db": db,
                        "cache": cache,
                        "embedder": embedder,
                        "llm_model": slow_model,
                    },
                    "recursion_limit": 10,
                },
            )

            by_uid = {item.field_uid: item for item in final_state["resolved_fields"]}
            assert by_uid["f-1"].resolved_tier == "TIER_1_CACHE"
            assert by_uid["f-1"].proposed_value == "Maya Rao"
            assert by_uid["f-2"].resolved_tier == "TIER_2_VECTOR"
            assert by_uid["f-2"].proposed_value == "15 days"
            assert by_uid["f-3"].resolved_tier == "UNRESOLVED"
            assert by_uid["f-3"].action == "NEEDS_USER_INPUT"
            assert by_uid["f-3"].reason == "llm_timeout"
            assert final_state["tokens_used"] == 0

        await cache.close()

    asyncio.run(_run())


def test_router_no_duplicate_routes_ordering_and_validation() -> None:
    from app.routers import field_mapping as field_mapping_router
    from app.routers import mapping as mapping_router

    # Exactly one router registers POST /api/v1/map-fields
    fm_map_routes = [
        r
        for r in field_mapping_router.router.routes
        if getattr(r, "path", None) == "/api/v1/map-fields"
        and "POST" in (getattr(r, "methods", None) or set())
    ]
    legacy_map_routes = [
        r
        for r in mapping_router.router.routes
        if getattr(r, "path", None) == "/api/v1/map-fields"
    ]
    assert len(fm_map_routes) == 1
    assert len(legacy_map_routes) == 0

    # OpenAPI schema confirms /api/v1/map-fields and non-mapping endpoints are registered
    openapi_paths = app.openapi()["paths"]
    assert "post" in openapi_paths["/api/v1/map-fields"]
    assert "/health" in openapi_paths
    assert "/api/v1/learn-edits" in openapi_paths
    assert "/api/v1/learned-memory" in openapi_paths

    headers = {"Authorization": "Bearer dev-token-cand_router_3b"}

    async def _seed() -> None:
        await init_db_tables()
        embedder = EmbeddingService(provider="local-hash")
        session_factory = get_session_factory()
        async with session_factory() as db:
            await upsert_candidate_profile(
                db,
                candidate_id="cand_router_3b",
                profile_data={"first_name": "Rohan", "last_name": "Verma"},
            )
            db.add(
                AtsDomainMapping(
                    hostname="boards.greenhouse.io",
                    normalized_label_hash=normalize_label_hash("Full Name"),
                    internal_schema_key="full_name",
                    is_verified=True,
                )
            )
            await db.commit()

            (vecs, _) = await embedder.embed_texts(["Willing to relocate?"])
            await save_learned_qa(
                db,
                candidate_id="cand_router_3b",
                portal_domain="lever.co",
                label_text="Willing to relocate?",
                normalized_label_hash=normalize_label_hash("Willing to relocate?"),
                field_type="select",
                answer_value="Yes",
                category="REUSABLE_FACT",
                embedding=vecs[0],
            )

    asyncio.run(_seed())

    with TestClient(app) as client:
        # Empty fields returns immediately with 0 tokens
        empty_res = client.post(
            "/api/v1/map-fields",
            headers=headers,
            json={"portal_domain": "boards.greenhouse.io", "fields": []},
        )
        assert empty_res.status_code == 200
        assert empty_res.json() == {
            "portal_domain": "boards.greenhouse.io",
            "mapped_fields": [],
            "tokens_used": 0,
        }

        # Too many fields -> HTTP 400
        too_many = [
            {"field_uid": f"f-{i}", "label": f"Field {i}"}
            for i in range(get_settings().max_fields_per_request + 1)
        ]
        limit_res = client.post(
            "/api/v1/map-fields",
            headers=headers,
            json={"portal_domain": "boards.greenhouse.io", "fields": too_many},
        )
        assert limit_res.status_code == 400

        # Order reconciliation: Tier 2 field listed BEFORE Tier 1 field -> exact request order preserved
        # Also 100% Tier 1/2 hits -> short-circuits Node 3 -> 0 tokens
        res = client.post(
            "/api/v1/map-fields",
            headers=headers,
            json={
                "portal_domain": "boards.greenhouse.io",
                "fields": [
                    {"field_uid": "f-reloc", "label": "Willing to relocate?"},
                    {"field_uid": "f-name", "label": "Full Name"},
                ],
            },
        )
        assert res.status_code == 200
        body: dict[str, Any] = res.json()
        assert body["portal_domain"] == "boards.greenhouse.io"
        assert body["tokens_used"] == 0
        assert [m["field_uid"] for m in body["mapped_fields"]] == [
            "f-reloc",
            "f-name",
        ]
        assert body["mapped_fields"][0]["resolved_tier"] == "TIER_2_VECTOR"
        assert body["mapped_fields"][0]["proposed_value"] == "Yes"
        assert body["mapped_fields"][1]["resolved_tier"] == "TIER_1_CACHE"
        assert body["mapped_fields"][1]["proposed_value"] == "Rohan Verma"
