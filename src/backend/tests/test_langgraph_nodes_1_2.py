from __future__ import annotations

import asyncio
from collections.abc import Iterator
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.agent.graph import run_retrieval_pipeline
from app.agent.state import FieldDescriptor
from app.core.config import get_settings
from app.db.base import dispose_engine, get_session_factory, init_db_tables
from app.db.models import AtsDomainMapping
from app.db.repository import (
    list_resume_chunks,
    replace_resume_chunks,
    save_learned_qa,
    upsert_candidate_profile,
)
from app.main import app
from app.services.cache import CacheService, reset_cache_service
from app.services.embeddings import (
    EMBEDDING_DIM,
    EmbeddingService,
    compute_label_hash,
)
from tests.test_profile_resume import AARAV_SYNTHETIC_RESUME_LINES, _build_synthetic_pdf


@pytest.fixture(autouse=True)
def _isolated_retrieval_env(
    monkeypatch: pytest.MonkeyPatch,
    tmp_path: Path,
) -> Iterator[None]:
    db_path = tmp_path / "retrieval_nodes_test.db"
    monkeypatch.setenv("APP_ENV", "development")
    monkeypatch.setenv("DATABASE_URL", f"sqlite+aiosqlite:///{db_path.as_posix()}")
    monkeypatch.setenv("REDIS_URL", "memory://")
    monkeypatch.setenv("EMBEDDING_PROVIDER", "local-hash")
    get_settings.cache_clear()
    yield
    asyncio.run(reset_cache_service())
    asyncio.run(dispose_engine())
    get_settings.cache_clear()


def test_resume_upload_populates_1024_dim_embeddings() -> None:
    pdf_bytes = _build_synthetic_pdf(AARAV_SYNTHETIC_RESUME_LINES)
    headers = {"Authorization": "Bearer dev-token-cand_01_aarav"}

    with TestClient(app) as client:
        res = client.post(
            "/api/v1/profile/resume",
            headers=headers,
            files={"file": ("Candidate_1_Resume.pdf", pdf_bytes, "application/pdf")},
        )
        assert res.status_code == 200
        assert res.json()["chunks_indexed"] >= 4

    async def _verify_embeddings() -> None:
        session_factory = get_session_factory()
        async with session_factory() as session:
            chunks = await list_resume_chunks(session, "cand_01_aarav")
            assert len(chunks) >= 4
            for chunk in chunks:
                assert chunk.embedding is not None
                assert len(chunk.embedding) == EMBEDDING_DIM

    asyncio.run(_verify_embeddings())


def test_node_1_verified_cache_hit_and_unverified_rejection() -> None:
    async def _run() -> None:
        await init_db_tables()
        cache = CacheService(redis_url="memory://")
        embedder = EmbeddingService(provider="local-hash")
        session_factory = get_session_factory()

        async with session_factory() as session:
            await upsert_candidate_profile(
                session,
                candidate_id="cand_01_aarav",
                profile_data={
                    "first_name": "Aarav",
                    "last_name": "Sharma",
                    "attributes_jsonb": {
                        "expected_ctc": "24 LPA",
                        "notice_period_days": 30,
                    },
                },
            )
            session.add(
                AtsDomainMapping(
                    hostname="boards.greenhouse.io",
                    normalized_label_hash=compute_label_hash("Expected Annual CTC"),
                    internal_schema_key="attributes_jsonb.expected_ctc",
                    is_verified=True,
                )
            )
            session.add(
                AtsDomainMapping(
                    hostname="boards.greenhouse.io",
                    normalized_label_hash=compute_label_hash("Current Notice Period"),
                    internal_schema_key="attributes_jsonb.notice_period_days",
                    is_verified=False,
                )
            )
            await session.commit()

            result = await run_retrieval_pipeline(
                session=session,
                cache=cache,
                embedding_service=embedder,
                candidate_id="cand_01_aarav",
                portal_domain="boards.greenhouse.io",
                fields=[
                    FieldDescriptor(
                        field_uid="hl-field-1",
                        label_text="Expected Annual CTC",
                        field_type="text",
                    ),
                    FieldDescriptor(
                        field_uid="hl-field-2",
                        label_text="Current Notice Period",
                        field_type="number",
                    ),
                ],
            )

            assert result["node_trace"] == [
                "node_1_domain_cache_and_profile",
                "node_2_vector_qa_and_resume_rag",
            ]
            assert "hl-field-1" in result["resolved_fields"]
            resolved_ctc = result["resolved_fields"]["hl-field-1"]
            assert resolved_ctc.proposed_value == "24 LPA"
            assert resolved_ctc.tier_used == "TIER_1_CACHE"
            assert resolved_ctc.action == "AUTO_FILL"
            assert resolved_ctc.supporting_evidence_id == "candidate_profile"

            # Unverified mapping (is_verified=False) must NOT be resolved in Node 1
            assert "hl-field-2" not in result["resolved_fields"]
            assert [f.field_uid for f in result["unresolved_fields"]] == ["hl-field-2"]
            # Node 1 resolved field must not have entered Node 2 RAG lookup
            assert "hl-field-1" not in result["retrieved_chunks_by_field"]

        await cache.close()

    asyncio.run(_run())


def test_node_2_tier_2_semantic_memory_hit_on_paraphrase() -> None:
    async def _run() -> None:
        await init_db_tables()
        cache = CacheService(redis_url="memory://")
        embedder = EmbeddingService(provider="local-hash")
        session_factory = get_session_factory()

        stored_label = "What is your expected annual compensation (CTC)?"
        vectors, engine = await embedder.embed_texts([stored_label])
        assert engine == "local-hash"

        async with session_factory() as session:
            await upsert_candidate_profile(
                session,
                candidate_id="cand_01_aarav",
                profile_data={"first_name": "Aarav", "last_name": "Sharma"},
            )
            saved = await save_learned_qa(
                session,
                candidate_id="cand_01_aarav",
                portal_domain="boards.greenhouse.io",
                label_text=stored_label,
                normalized_label_hash=compute_label_hash(stored_label),
                field_type="text",
                answer_value="24 LPA",
                category="REUSABLE_FACT",
                embedding=vectors[0],
            )

            result = await run_retrieval_pipeline(
                session=session,
                cache=cache,
                embedding_service=embedder,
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

            assert "hl-field-ctc" in result["resolved_fields"]
            draft = result["resolved_fields"]["hl-field-ctc"]
            assert draft.proposed_value == "24 LPA"
            assert draft.tier_used == "TIER_2_VECTOR"
            assert draft.action == "AUTO_FILL"
            assert draft.confidence_score >= 0.86
            assert draft.supporting_evidence_id == f"learned_qa_{saved.id}"
            assert result["unresolved_fields"] == []

        await cache.close()

    asyncio.run(_run())


def test_node_2_cross_domain_essay_capped_to_ghost_text() -> None:
    async def _run() -> None:
        await init_db_tables()
        cache = CacheService(redis_url="memory://")
        embedder = EmbeddingService(provider="local-hash")
        session_factory = get_session_factory()

        essay_question = "Why do you want to join our backend engineering team?"
        vectors, _ = await embedder.embed_texts([essay_question])

        async with session_factory() as session:
            await upsert_candidate_profile(
                session,
                candidate_id="cand_01_aarav",
                profile_data={"first_name": "Aarav", "last_name": "Sharma"},
            )
            await save_learned_qa(
                session,
                candidate_id="cand_01_aarav",
                portal_domain="lever.co",
                label_text=essay_question,
                normalized_label_hash=compute_label_hash(essay_question),
                field_type="textarea",
                answer_value="I admire Lever's mission and distributed systems scale.",
                category="ROLE_SPECIFIC_ESSAY",
                embedding=vectors[0],
            )

            result = await run_retrieval_pipeline(
                session=session,
                cache=cache,
                embedding_service=embedder,
                candidate_id="cand_01_aarav",
                portal_domain="boards.greenhouse.io",
                fields=[
                    FieldDescriptor(
                        field_uid="hl-field-essay",
                        label_text="Why do you want to join our backend engineering team?",
                        field_type="textarea",
                    )
                ],
            )

            assert "hl-field-essay" in result["resolved_fields"]
            draft = result["resolved_fields"]["hl-field-essay"]
            assert draft.action == "GHOST_TEXT"
            assert draft.confidence_score == 0.68
            assert draft.confidence_score <= 0.79
            assert draft.tier_used == "TIER_2_VECTOR"

        await cache.close()

    asyncio.run(_run())


def test_node_2_same_domain_learned_paragraph_auto_fills_while_cross_domain_stays_ghost() -> None:
    async def _run() -> None:
        await init_db_tables()
        cache = CacheService(redis_url="memory://")
        embedder = EmbeddingService(provider="local-hash")
        session_factory = get_session_factory()

        paragraph_prompt = (
            "Describe a distributed backend system you architected and scaled in production."
        )
        saved_answer = (
            "Designed an event-driven FastAPI + PostgreSQL ledger pipeline handling "
            "2.5M daily events with sub-40ms p99 latency and zero data loss."
        )
        vectors, _ = await embedder.embed_texts([paragraph_prompt])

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
                label_text=paragraph_prompt,
                normalized_label_hash=compute_label_hash(paragraph_prompt),
                field_type="textarea",
                answer_value=saved_answer,
                category="ROLE_SPECIFIC_ESSAY",
                embedding=vectors[0],
            )

            # Same-domain reload MUST recall at high confidence (>= 0.85 AUTO_FILL)
            same_domain_res = await run_retrieval_pipeline(
                session=session,
                cache=cache,
                embedding_service=embedder,
                candidate_id="cand_01_aarav",
                portal_domain="boards.greenhouse.io",
                fields=[
                    FieldDescriptor(
                        field_uid="hl-field-sysdesign",
                        label_text=paragraph_prompt,
                        field_type="textarea",
                    )
                ],
            )
            same_draft = same_domain_res["resolved_fields"]["hl-field-sysdesign"]
            assert same_draft.action == "AUTO_FILL"
            assert same_draft.confidence_score >= 0.85
            assert same_draft.proposed_value == saved_answer
            assert same_draft.tier_used == "TIER_2_VECTOR"

            # Cross-domain recall of the same essay MUST remain capped to GHOST_TEXT (<= 0.79)
            cross_domain_res = await run_retrieval_pipeline(
                session=session,
                cache=cache,
                embedding_service=embedder,
                candidate_id="cand_01_aarav",
                portal_domain="jobs.lever.co",
                fields=[
                    FieldDescriptor(
                        field_uid="hl-field-sysdesign-other",
                        label_text=paragraph_prompt,
                        field_type="textarea",
                    )
                ],
            )
            cross_draft = cross_domain_res["resolved_fields"]["hl-field-sysdesign-other"]
            assert cross_draft.action == "GHOST_TEXT"
            assert cross_draft.confidence_score == 0.68
            assert cross_draft.confidence_score <= 0.79
            assert cross_draft.proposed_value == saved_answer

        await cache.close()

    asyncio.run(_run())


def test_node_2_resume_rag_top_k_and_tenant_isolation() -> None:
    async def _run() -> None:
        await init_db_tables()
        cache = CacheService(redis_url="memory://")
        embedder = EmbeddingService(provider="local-hash")
        session_factory = get_session_factory()

        aarav_texts = [
            "Role: Senior Backend Engineer at FinTech Corp | Tech: Python, FastAPI, pgvector | Built microservices serving 2M requests/day.",
            "Role: Backend Software Engineer at CloudSys | Tech: PostgreSQL, Redis, Docker | Designed low-latency caching layers.",
            "Technical Skills: Python, FastAPI, PostgreSQL, pgvector, Redis, Docker | Total Experience: 6 years",
            "Education: B.Tech in Computer Science at NIT Surathkal | GPA: 8.7/10",
        ]
        meera_texts = [
            "Role: Staff Frontend Engineer | Tech: Python, FastAPI, React | Meera secret tenant chunk MUST NEVER LEAK.",
        ]
        aarav_vecs, _ = await embedder.embed_texts(aarav_texts)
        meera_vecs, _ = await embedder.embed_texts(meera_texts)

        async with session_factory() as session:
            await upsert_candidate_profile(
                session,
                candidate_id="cand_01_aarav",
                profile_data={"first_name": "Aarav", "last_name": "Sharma"},
            )
            await upsert_candidate_profile(
                session,
                candidate_id="cand_02_meera",
                profile_data={"first_name": "Meera", "last_name": "Patel"},
            )

            await replace_resume_chunks(
                session,
                candidate_id="cand_01_aarav",
                chunks=[
                    {
                        "chunk_id": f"cand_01_aarav:chunk_{idx:02d}",
                        "source_section": "work_experience",
                        "content_text": text,
                        "embedding": vec,
                    }
                    for idx, (text, vec) in enumerate(
                        zip(aarav_texts, aarav_vecs, strict=True), start=1
                    )
                ],
            )
            await replace_resume_chunks(
                session,
                candidate_id="cand_02_meera",
                chunks=[
                    {
                        "chunk_id": "cand_02_meera:chunk_01",
                        "source_section": "work_experience",
                        "content_text": meera_texts[0],
                        "embedding": meera_vecs[0],
                    }
                ],
            )

            result = await run_retrieval_pipeline(
                session=session,
                cache=cache,
                embedding_service=embedder,
                candidate_id="cand_01_aarav",
                portal_domain="boards.greenhouse.io",
                fields=[
                    FieldDescriptor(
                        field_uid="hl-field-py",
                        label_text="How many years of production experience do you have with Python and FastAPI?",
                        field_type="select",
                        options=["0-1 years", "1-3 years", "3-5 years", "5+ years"],
                    )
                ],
            )

            assert [f.field_uid for f in result["unresolved_fields"]] == ["hl-field-py"]
            retrieved = result["retrieved_chunks_by_field"]["hl-field-py"]
            assert 1 <= len(retrieved) <= 3
            for chunk in retrieved:
                assert chunk.chunk_id.startswith("cand_01_aarav:")
                assert "Meera" not in chunk.content_text

        await cache.close()

    asyncio.run(_run())


def test_cache_service_rate_limiter_enforces_limit() -> None:
    async def _run() -> None:
        cache = CacheService(redis_url="memory://")

        allowed_1, rem_1 = await cache.check_rate_limit(
            "cand_01_aarav:map-fields", max_requests=2, window_seconds=60
        )
        allowed_2, rem_2 = await cache.check_rate_limit(
            "cand_01_aarav:map-fields", max_requests=2, window_seconds=60
        )
        allowed_3, rem_3 = await cache.check_rate_limit(
            "cand_01_aarav:map-fields", max_requests=2, window_seconds=60
        )

        assert (allowed_1, rem_1) == (True, 1)
        assert (allowed_2, rem_2) == (True, 0)
        assert (allowed_3, rem_3) == (False, 0)

        await cache.close()

    asyncio.run(_run())
