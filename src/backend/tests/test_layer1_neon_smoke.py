from __future__ import annotations

import asyncio
import math
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient

from app.core.config import get_settings
from app.db.base import check_db_connection, dispose_engine, get_session_factory
from app.db.repositories.ingestion_repo import IngestionRepository
from app.db.repository import (
    delete_candidate_all_data,
    list_resume_chunks,
    save_learned_qa,
    search_learned_qa_vectors,
    search_resume_chunks,
)
from app.main import app
from app.schemas.ingestion import (
    AtomicChunk,
    CandidateProfileExtract,
    ParsedResumeSchema,
)


def _unit_vector(dim: int = 1024, hot_index: int = 0) -> list[float]:
    vec = [0.0] * dim
    vec[hot_index] = 1.0
    return vec


def test_clerk_enabled_routes_to_501_placeholder(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("CLERK_ENABLED", "true")
    get_settings.cache_clear()
    try:
        with TestClient(app) as client:
            response = client.get(
                "/api/v1/auth/me",
                headers={"Authorization": "Bearer clerk-sample-token"},
            )
        assert response.status_code == 501
        assert "Clerk" in response.json()["detail"]
    finally:
        get_settings.cache_clear()


def test_health_returns_503_when_database_unreachable(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    async def _always_false() -> bool:
        return False

    monkeypatch.setattr("app.main.check_db_connection", _always_false)
    with TestClient(app) as client:
        response = client.get("/health")

    assert response.status_code == 503
    body = response.json()
    assert body["status"] == "degraded"
    assert body["database"] == "disconnected"
    assert body["pgvector"] is False
    assert "environment" in body


def test_layer1_neon_pgvector_end_to_end_smoke() -> None:
    """Live Neon PostgreSQL + pgvector smoke test (skips automatically if not on Postgres)."""
    get_settings.cache_clear()
    settings = get_settings()
    if not settings.is_postgres:
        pytest.skip("DATABASE_URL is not PostgreSQL; skipping live Neon smoke test.")

    async def _run() -> None:
        temp_cid = f"smoke_cand_{uuid4().hex[:12]}"
        other_cid = f"smoke_other_{uuid4().hex[:12]}"
        vec_a = _unit_vector(1024, hot_index=7)
        vec_b = _unit_vector(1024, hot_index=42)

        try:
            # 1. Verify Neon connection + pgvector extension
            assert await check_db_connection() is True

            session_factory = get_session_factory()
            async with session_factory() as session:
                repo = IngestionRepository(session)

                parsed = ParsedResumeSchema(
                    profile=CandidateProfileExtract(
                        first_name="Smoke",
                        last_name="Tester",
                        email="smoke.tester@example.com",
                        total_experience_years=4.5,
                        core_skills=["Python", "FastAPI", "pgvector"],
                    )
                )
                initial_chunks = [
                    AtomicChunk(
                        chunk_id=f"{temp_cid}_work_01",
                        candidate_id=temp_cid,
                        section_type="work_experience",
                        source_file="smoke_resume.pdf",
                        raw_text="Built FastAPI microservices backed by Neon pgvector.",
                        enriched_text="Source: smoke_resume.pdf | Section: work_experience | Built FastAPI microservices backed by Neon pgvector.",
                    ),
                    AtomicChunk(
                        chunk_id=f"{temp_cid}_work_02",
                        candidate_id=temp_cid,
                        section_type="work_experience",
                        source_file="smoke_resume.pdf",
                        raw_text="Stale chunk to be replaced on re-upload.",
                        enriched_text="Source: smoke_resume.pdf | Section: work_experience | Stale chunk to be replaced on re-upload.",
                    ),
                ]

                # 2. Insert candidate + 1024-dim chunks atomically
                saved_initial = await repo.save_ingestion_bundle(
                    candidate_id=temp_cid,
                    parsed=parsed,
                    chunks=initial_chunks,
                    embeddings=[vec_a, vec_b],
                    replace_resume_chunks=True,
                )
                assert saved_initial == 2

                # Idempotent re-upload replaces stale chunks instead of duplicating
                replacement_chunks = [initial_chunks[0]]
                saved_reupload = await repo.save_ingestion_bundle(
                    candidate_id=temp_cid,
                    parsed=parsed,
                    chunks=replacement_chunks,
                    embeddings=[vec_a],
                    replace_resume_chunks=True,
                )
                assert saved_reupload == 1
                remaining = await list_resume_chunks(session, temp_cid)
                assert len(remaining) == 1
                assert remaining[0].chunk_id == f"{temp_cid}_work_01"

                # 3. Verify native pgvector search + strict SQL-level tenant isolation
                hits = await search_resume_chunks(
                    session,
                    candidate_id=temp_cid,
                    query_embedding=vec_a,
                    top_k=3,
                )
                assert len(hits) == 1
                hit_chunk, similarity = hits[0]
                assert hit_chunk.chunk_id == f"{temp_cid}_work_01"
                assert math.isclose(similarity, 1.0, abs_tol=1e-3)

                isolated_hits = await search_resume_chunks(
                    session,
                    candidate_id=other_cid,
                    query_embedding=vec_a,
                    top_k=3,
                )
                assert isolated_hits == []

                # Verify learned_qa_vectors search excludes ROLE_SPECIFIC entries
                await save_learned_qa(
                    session,
                    candidate_id=temp_cid,
                    portal_domain="boards.greenhouse.io",
                    label_text="Why do you want to work here?",
                    normalized_label_hash="smoke_hash_essay",
                    field_type="textarea",
                    answer_value="Role-specific essay answer",
                    category="ROLE_SPECIFIC_ESSAY",
                    embedding=vec_a,
                )
                await save_learned_qa(
                    session,
                    candidate_id=temp_cid,
                    portal_domain="boards.greenhouse.io",
                    label_text="Notice Period",
                    normalized_label_hash="smoke_hash_notice",
                    field_type="text",
                    answer_value="30 days",
                    category="REUSABLE_FACT",
                    embedding=vec_a,
                )
                qa_hits = await search_learned_qa_vectors(
                    session,
                    candidate_id=temp_cid,
                    query_embedding=vec_a,
                    threshold=0.9,
                    limit=2,
                )
                assert len(qa_hits) == 1
                qa_row, qa_sim = qa_hits[0]
                assert qa_row.category == "REUSABLE_FACT"
                assert qa_row.answer_value == "30 days"
                assert math.isclose(qa_sim, 1.0, abs_tol=1e-3)
        finally:
            # 4. Always clean up temporary candidate (CASCADE deletes chunks & learned Q&A)
            session_factory = get_session_factory()
            async with session_factory() as cleanup_session:
                await delete_candidate_all_data(cleanup_session, temp_cid)
            await dispose_engine()

    asyncio.run(_run())
