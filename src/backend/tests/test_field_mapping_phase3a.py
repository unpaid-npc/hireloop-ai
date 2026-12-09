from __future__ import annotations

import asyncio
from collections.abc import Iterator
from pathlib import Path

import pytest
from langgraph.graph import END, START, StateGraph

from app.agent.field_mapping import (
    FieldMappingState,
    ats_signature_lookup_node,
    vector_memory_and_rag_node,
)
from app.core.config import get_settings
from app.db.base import dispose_engine, get_session_factory, init_db_tables
from app.db.models import AtsDomainMapping
from app.db.repository import (
    replace_resume_chunks,
    save_learned_qa,
    upsert_candidate_profile,
)
from app.schemas.field_mapping import (
    BatchedLLMMappingItem,
    BatchedLLMMappingOutput,
    DistilledField,
    MapFieldsRequest,
    MapFieldsResponse,
    MappedFieldResult,
)
from app.services.cache import CacheService, normalize_label_hash, reset_cache_service
from app.services.embeddings import EmbeddingService


@pytest.fixture(autouse=True)
def _isolated_phase3a_env(
    monkeypatch: pytest.MonkeyPatch,
    tmp_path: Path,
) -> Iterator[None]:
    db_path = tmp_path / "phase3a_field_mapping.db"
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


def test_schemas_and_normalize_label_hash() -> None:
    field_primary = DistilledField(field_uid="f-1", label="First Name *")
    field_legacy = DistilledField.model_validate(
        {"field_uid": "f-2", "label_text": "Expected CTC", "section_header": "Comp"}
    )
    assert field_primary.label == "First Name *"
    assert field_legacy.label == "Expected CTC"
    assert field_legacy.section_hint == "Comp"

    req = MapFieldsRequest(
        portal_domain="boards.greenhouse.io",
        fields=[field_primary, field_legacy],
    )
    assert len(req.fields) == 2

    res = MapFieldsResponse(
        portal_domain="boards.greenhouse.io",
        mapped_fields=[
            MappedFieldResult(
                field_uid="f-1",
                proposed_value="Aarav",
                confidence_score=1.0,
                action="AUTO_FILL",
                resolved_tier="TIER_1_CACHE",
                supporting_evidence_id="profile:first_name",
            )
        ],
        tokens_used=0,
    )
    assert res.tokens_used == 0

    batch = BatchedLLMMappingOutput(
        mappings=[
            BatchedLLMMappingItem(
                field_uid="f-2",
                proposed_value="24 LPA",
                confidence_score=0.92,
                supporting_evidence_id="chunk_1",
                reason="Matched resume summary",
            )
        ]
    )
    assert len(batch.mappings) == 1

    # Punctuation, extra spaces, and casing normalize to identical SHA-256 digest
    h1 = normalize_label_hash("First Name")
    h2 = normalize_label_hash("  first   name* : ")
    assert len(h1) == 64
    assert h1 == h2


def test_cache_service_string_get_set() -> None:
    async def _run() -> None:
        cache = CacheService(redis_url="memory://")
        assert await cache.get("ats:greenhouse.io:abc") is None

        await cache.set("ats:greenhouse.io:abc", "first_name", ttl_seconds=60)
        assert await cache.get("ats:greenhouse.io:abc") == "first_name"

        await cache.close()

    asyncio.run(_run())


def test_node_1_ats_lookup_cache_warming_and_profile_summary() -> None:
    async def _run() -> None:
        await init_db_tables()
        cache = CacheService(redis_url="memory://")
        session_factory = get_session_factory()

        async with session_factory() as db:
            await upsert_candidate_profile(
                db,
                candidate_id="cand_3a",
                profile_data={
                    "first_name": "Aarav",
                    "last_name": "Sharma",
                    "city": "Bengaluru",
                    "country": "India",
                    "total_experience_years": 4.5,
                    "attributes_jsonb": {
                        "expected_ctc": "28 LPA",
                        "notice_period_days": 30,
                    },
                },
                work_experiences=[
                    {
                        "company_name": "Acme Cloud",
                        "job_title": "Senior Backend Engineer",
                        "start_year": 2022,
                        "is_current_role": True,
                        "key_skills_array": ["Python", "FastAPI", "PostgreSQL"],
                    }
                ],
                educations=[
                    {
                        "institution_name": "IIT Delhi",
                        "degree_level": "B.Tech",
                        "specialization": "Computer Science",
                        "graduation_year": 2021,
                    }
                ],
            )
            db.add(
                AtsDomainMapping(
                    hostname="boards.greenhouse.io",
                    normalized_label_hash=normalize_label_hash("Expected Annual CTC"),
                    internal_schema_key="attributes_jsonb.expected_ctc",
                    is_verified=True,
                )
            )
            db.add(
                AtsDomainMapping(
                    hostname="boards.greenhouse.io",
                    normalized_label_hash=normalize_label_hash("Notice Period"),
                    internal_schema_key="attributes_jsonb.notice_period_days",
                    is_verified=False,
                )
            )
            await db.commit()

            incoming_fields = [
                DistilledField(field_uid="f-ctc", label="Expected Annual CTC *"),
                DistilledField(field_uid="f-notice", label="Notice Period"),
                DistilledField(field_uid="f-essay", label="Why do you want to join?"),
            ]
            state: FieldMappingState = {
                "candidate_id": "cand_3a",
                "portal_domain": "boards.greenhouse.io",
                "unresolved_fields": list(incoming_fields),
                "resolved_fields": [],
                "rag_context_chunks": {},
                "candidate_profile_summary": {},
                "tokens_used": 0,
                "retry_count": 0,
            }
            config = {"configurable": {"db": db, "cache": cache}}

            diff = await ats_signature_lookup_node(state, config)

            # Incoming state list was not mutated in place
            assert len(state["unresolved_fields"]) == 3

            assert len(diff["resolved_fields"]) == 1
            hit = diff["resolved_fields"][0]
            assert hit.field_uid == "f-ctc"
            assert hit.proposed_value == "28 LPA"
            assert hit.confidence_score == 1.0
            assert hit.action == "AUTO_FILL"
            assert hit.resolved_tier == "TIER_1_CACHE"
            assert hit.supporting_evidence_id == "profile:attributes_jsonb.expected_ctc"

            # Unverified mapping + unknown field stay unresolved
            assert [f.field_uid for f in diff["unresolved_fields"]] == [
                "f-notice",
                "f-essay",
            ]

            # Cache was warmed on DB hit
            expected_cache_key = (
                f"ats:boards.greenhouse.io:{normalize_label_hash('Expected Annual CTC')}"
            )
            assert await cache.get(expected_cache_key) == "attributes_jsonb.expected_ctc"

            # Compact profile snapshot populated once for downstream Node 3
            summary = diff["candidate_profile_summary"]
            assert summary["full_name"] == "Aarav Sharma"
            assert summary["work_experiences"][0]["company_name"] == "Acme Cloud"
            assert summary["educations"][0]["institution_name"] == "IIT Delhi"

        await cache.close()

    asyncio.run(_run())


def test_node_2_short_circuits_and_batch_embeds_with_tenant_isolation() -> None:
    async def _run() -> None:
        await init_db_tables()
        embedder = EmbeddingService(provider="local-hash")
        session_factory = get_session_factory()

        async with session_factory() as db:
            await upsert_candidate_profile(
                db,
                candidate_id="cand_a",
                profile_data={"first_name": "Aarav", "last_name": "Sharma"},
            )
            await upsert_candidate_profile(
                db,
                candidate_id="cand_b",
                profile_data={"first_name": "Other", "last_name": "User"},
            )

            (vecs, _) = await embedder.embed_texts(
                [
                    "What is your notice period?",
                    "Why do you want to work at Stripe?",
                    "Distributed backend architecture experience with FastAPI and Postgres",
                    "Candidate B private chunk",
                ]
            )
            await save_learned_qa(
                db,
                candidate_id="cand_a",
                portal_domain="lever.co",
                label_text="What is your notice period?",
                normalized_label_hash=normalize_label_hash("What is your notice period?"),
                field_type="text",
                answer_value="30 days",
                category="REUSABLE_FACT",
                embedding=vecs[0],
            )
            await save_learned_qa(
                db,
                candidate_id="cand_a",
                portal_domain="stripe.com",
                label_text="Why do you want to work at Stripe?",
                normalized_label_hash=normalize_label_hash(
                    "Why do you want to work at Stripe?"
                ),
                field_type="textarea",
                answer_value="Stripe essay that must not be reused",
                category="ROLE_SPECIFIC_ESSAY",
                embedding=vecs[1],
            )
            await save_learned_qa(
                db,
                candidate_id="cand_b",
                portal_domain="lever.co",
                label_text="What is your notice period?",
                normalized_label_hash=normalize_label_hash("What is your notice period?"),
                field_type="text",
                answer_value="90 days (tenant B secret)",
                category="REUSABLE_FACT",
                embedding=vecs[0],
            )
            await replace_resume_chunks(
                db,
                candidate_id="cand_a",
                chunks=[
                    {
                        "chunk_id": "cand_a_chunk_01",
                        "source_section": "work_experience",
                        "content_text": "Built distributed FastAPI and PostgreSQL microservices.",
                        "embedding": vecs[2],
                    }
                ],
            )
            await replace_resume_chunks(
                db,
                candidate_id="cand_b",
                chunks=[
                    {
                        "chunk_id": "cand_b_chunk_01",
                        "source_section": "work_experience",
                        "content_text": "Tenant B private resume data.",
                        "embedding": vecs[3],
                    }
                ],
            )

            # 1) Short-circuit when unresolved_fields is empty
            empty_state: FieldMappingState = {
                "candidate_id": "cand_a",
                "portal_domain": "greenhouse.io",
                "unresolved_fields": [],
                "resolved_fields": [],
                "rag_context_chunks": {},
                "candidate_profile_summary": {},
                "tokens_used": 0,
                "retry_count": 0,
            }
            assert (
                await vector_memory_and_rag_node(
                    empty_state,
                    {"configurable": {"db": db, "embedder": embedder}},
                )
                == {}
            )

            # 2) Sync embedder spy verifies ONE batched call via asyncio.to_thread
            embed_calls: list[list[str]] = []

            class SyncBatchEmbedder:
                def embed_texts(self, texts: list[str]) -> list[list[float]]:
                    embed_calls.append(list(texts))
                    mapping = {
                        "What is your notice period?": vecs[0],
                        "Why do you want to work at Stripe?": vecs[1],
                        "Describe your FastAPI and Postgres backend architecture experience": vecs[2],
                    }
                    return [mapping[t] for t in texts]

            state: FieldMappingState = {
                "candidate_id": "cand_a",
                "portal_domain": "greenhouse.io",
                "unresolved_fields": [
                    DistilledField(field_uid="f-1", label="What is your notice period?"),
                    DistilledField(
                        field_uid="f-2",
                        label="Why do you want to work at Stripe?",
                    ),
                    DistilledField(
                        field_uid="f-3",
                        label="Describe your FastAPI and Postgres backend architecture experience",
                    ),
                ],
                "resolved_fields": [],
                "rag_context_chunks": {},
                "candidate_profile_summary": {},
                "tokens_used": 0,
                "retry_count": 0,
            }
            diff = await vector_memory_and_rag_node(
                state,
                {"configurable": {"db": db, "embedder": SyncBatchEmbedder()}},
            )

            # Exactly ONE batched embedding call
            assert len(embed_calls) == 1
            assert len(embed_calls[0]) == 3

            # f-1 resolved via Tier 2 Q&A; f-2 (ROLE_SPECIFIC_ESSAY) and f-3 remain unresolved
            assert len(diff["resolved_fields"]) == 1
            hit = diff["resolved_fields"][0]
            assert hit.field_uid == "f-1"
            assert hit.proposed_value == "30 days"
            assert hit.resolved_tier == "TIER_2_VECTOR"
            assert hit.action == "AUTO_FILL"
            assert hit.supporting_evidence_id is not None
            assert hit.supporting_evidence_id.startswith("qa:")

            assert [f.field_uid for f in diff["unresolved_fields"]] == ["f-2", "f-3"]

            # RAG chunks are tenant-scoped and deduplicated by chunk_id
            assert list(diff["rag_context_chunks"].keys()) == ["cand_a_chunk_01"]
            assert "cand_b_chunk_01" not in diff["rag_context_chunks"]

    asyncio.run(_run())


def test_compiled_langgraph_reducers_node1_to_node2() -> None:
    async def _run() -> None:
        await init_db_tables()
        cache = CacheService(redis_url="memory://")
        embedder = EmbeddingService(provider="local-hash")
        session_factory = get_session_factory()

        async with session_factory() as db:
            await upsert_candidate_profile(
                db,
                candidate_id="cand_graph",
                profile_data={"first_name": "Maya", "last_name": "Rao"},
            )
            db.add(
                AtsDomainMapping(
                    hostname="jobs.lever.co",
                    normalized_label_hash=normalize_label_hash("Full Name"),
                    internal_schema_key="full_name",
                    is_verified=True,
                )
            )
            await db.commit()

            (vecs, _) = await embedder.embed_texts(["Willing to relocate?"])
            await save_learned_qa(
                db,
                candidate_id="cand_graph",
                portal_domain="boards.greenhouse.io",
                label_text="Willing to relocate?",
                normalized_label_hash=normalize_label_hash("Willing to relocate?"),
                field_type="select",
                answer_value="Yes",
                category="REUSABLE_FACT",
                embedding=vecs[0],
            )

            builder: StateGraph[FieldMappingState] = StateGraph(FieldMappingState)
            builder.add_node("ats_lookup", ats_signature_lookup_node)
            builder.add_node("vector_rag", vector_memory_and_rag_node)
            builder.add_edge(START, "ats_lookup")
            builder.add_edge("ats_lookup", "vector_rag")
            builder.add_edge("vector_rag", END)
            graph = builder.compile()

            final_state = await graph.ainvoke(
                {
                    "candidate_id": "cand_graph",
                    "portal_domain": "jobs.lever.co",
                    "unresolved_fields": [
                        DistilledField(field_uid="f-name", label="Full Name"),
                        DistilledField(field_uid="f-reloc", label="Willing to relocate?"),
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
                    }
                },
            )

            resolved_by_uid = {
                item.field_uid: item for item in final_state["resolved_fields"]
            }
            assert set(resolved_by_uid.keys()) == {"f-name", "f-reloc"}
            assert resolved_by_uid["f-name"].resolved_tier == "TIER_1_CACHE"
            assert resolved_by_uid["f-name"].proposed_value == "Maya Rao"
            assert resolved_by_uid["f-reloc"].resolved_tier == "TIER_2_VECTOR"
            assert resolved_by_uid["f-reloc"].proposed_value == "Yes"
            assert final_state["unresolved_fields"] == []
            assert final_state["tokens_used"] == 0

        await cache.close()

    asyncio.run(_run())
