from __future__ import annotations

import asyncio
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from pydantic_ai.models.test import TestModel
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from app.db.base import Base
from app.db.models import Candidate, Education, ResumeSemanticChunk, WorkExperience
from app.db.repositories.ingestion_repo import IngestionRepository
from app.main import app
from app.routers.ingestion import MAX_UPLOAD_BYTES, get_ingestion_pipeline
from app.schemas.ingestion import (
    CandidateProfileExtract,
    EducationExtract,
    ParsedResumeSchema,
    ProjectExtract,
    WorkExperienceExtract,
)
from app.services.embeddings import EMBEDDING_DIM, EmbeddingService
from app.services.ingestion import (
    AtomicResumeChunker,
    IngestionPipeline,
    LoaderRegistry,
    RecursiveDocumentChunker,
    ResumeExtractor,
)


def _sample_resume_schema() -> ParsedResumeSchema:
    return ParsedResumeSchema(
        profile=CandidateProfileExtract(
            first_name="Shubh",
            last_name="Yadav",
            email="shubh@example.com",
            phone="+91 9876543210",
            location="Bengaluru, India",
            linkedin_url="https://linkedin.com/in/shubh",
            github_url="https://github.com/shubh",
            total_experience_years=4.0,
            core_skills=["Python", "FastAPI", "PostgreSQL"],
        ),
        work_experiences=[
            WorkExperienceExtract(
                company_name="Acme AI",
                job_title="Senior Engineer",
                employment_type="Full-time",
                location="Remote",
                start_date="Jan 2022",
                end_date="Present",
                is_current_role=True,
                skills=["Python", "FastAPI"],
                achievements=["Built async ingestion pipeline.", "Reduced latency by 45%."],
            )
        ],
        educations=[
            EducationExtract(
                institution_name="IIT Delhi",
                degree_level="B.Tech",
                specialization="Computer Science",
                gpa_or_percentage="8.8 CGPA",
                start_year=2017,
                graduation_year=2021,
            )
        ],
        projects=[
            ProjectExtract(
                project_name="HireLoop AI",
                role="Lead",
                tech_stack=["LangGraph", "pgvector"],
                highlights=["Multi-format document ingestion with zero-hallucination guardrails."],
            )
        ],
    )


async def _create_test_session_factory(
    tmp_path: Path,
) -> tuple[async_sessionmaker[AsyncSession], object]:
    db_path = tmp_path / "test_ingestion.db"
    engine = create_async_engine(f"sqlite+aiosqlite:///{db_path.as_posix()}", future=True)
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    session_factory = async_sessionmaker(bind=engine, class_=AsyncSession, expire_on_commit=False)
    return session_factory, engine


def _build_pipeline(session: AsyncSession, *, embedding_service: EmbeddingService | None = None) -> IngestionPipeline:
    expected = _sample_resume_schema()
    return IngestionPipeline(
        loader_registry=LoaderRegistry(),
        resume_extractor=ResumeExtractor(model=TestModel(custom_output_args=expected.model_dump())),
        atomic_chunker=AtomicResumeChunker(),
        recursive_chunker=RecursiveDocumentChunker(),
        embedding_service=embedding_service or EmbeddingService(provider="local-hash"),
        repository=IngestionRepository(session),
    )


def test_pipeline_end_to_end_resume_and_document_ingestion(tmp_path: Path) -> None:
    async def _run() -> None:
        session_factory, engine = await _create_test_session_factory(tmp_path)
        try:
            captured_texts: list[str] = []

            class SpyEmbeddingService(EmbeddingService):
                def __init__(self) -> None:
                    super().__init__(provider="local-hash")

                async def embed_texts(self, texts: list[str]):
                    captured_texts.extend(texts)
                    return await super().embed_texts(texts)

            async with session_factory() as session:
                pipeline = _build_pipeline(session, embedding_service=SpyEmbeddingService())
                resume_resp = await pipeline.ingest_file(
                    candidate_id="cand_01",
                    file_bytes=b"# Shubh Yadav\nSenior Engineer at Acme AI\nSkills: Python, FastAPI",
                    filename="shubh_resume.md",
                    doc_category="resume",
                )

                assert resume_resp.candidate_id == "cand_01"
                assert resume_resp.doc_category == "resume"
                assert resume_resp.structured_profile_saved is True
                assert resume_resp.chunks_created == 4
                assert resume_resp.chunk_ids == [
                    "cand_01_exp_01",
                    "cand_01_proj_01",
                    "cand_01_edu_01",
                    "cand_01_skills_01",
                ]
                assert resume_resp.processing_time_ms >= 0.0
                # Must embed enriched_text, never raw_text
                assert all(text.startswith("Candidate: Shubh Yadav | Section:") for text in captured_texts)

                # Verify DB persistence
                cand = (
                    await session.execute(select(Candidate).where(Candidate.candidate_id == "cand_01"))
                ).scalar_one()
                assert cand.first_name == "Shubh"
                assert cand.email == "shubh@example.com"
                assert cand.phone_code == "+91"

                exps = (
                    await session.execute(select(WorkExperience).where(WorkExperience.candidate_id == "cand_01"))
                ).scalars().all()
                assert len(exps) == 1
                assert exps[0].start_month == 1
                assert exps[0].start_year == 2022
                assert exps[0].is_current_role is True

                edus = (
                    await session.execute(select(Education).where(Education.candidate_id == "cand_01"))
                ).scalars().all()
                assert len(edus) == 1
                assert edus[0].institution_name == "IIT Delhi"

                chunks = (
                    await session.execute(
                        select(ResumeSemanticChunk).where(ResumeSemanticChunk.candidate_id == "cand_01")
                    )
                ).scalars().all()
                assert len(chunks) == 4
                assert all(c.embedding is not None and len(c.embedding) == EMBEDDING_DIM for c in chunks)

                # Re-uploading resume should be idempotent (no duplicate PKs)
                second_resp = await pipeline.ingest_file(
                    candidate_id="cand_01",
                    file_bytes=b"# Shubh Yadav\nUpdated Resume",
                    filename="shubh_resume_v2.md",
                    doc_category="resume",
                )
                assert second_resp.chunks_created == 4

                # Supporting document for a brand-new candidate (no prior Candidate row)
                cover_md = (
                    b"# Cover Letter\n\n"
                    b"## Why Acme\n"
                    b"I am excited to apply for the Senior Backend Engineer role and build reliable AI systems."
                )
                doc_resp = await pipeline.ingest_file(
                    candidate_id="cand_new",
                    file_bytes=cover_md,
                    filename="cover_letter.md",
                    doc_category="cover_letter",
                )
                assert doc_resp.structured_profile_saved is False
                assert doc_resp.chunks_created == 1
                assert doc_resp.chunk_ids == ["cand_new_doc_01"]
        finally:
            await engine.dispose()

    asyncio.run(_run())


def test_repository_atomic_rollback_on_chunk_failure(tmp_path: Path) -> None:
    async def _run() -> None:
        session_factory, engine = await _create_test_session_factory(tmp_path)
        try:
            async with session_factory() as session:
                repo = IngestionRepository(session)
                parsed = _sample_resume_schema()
                chunks = AtomicResumeChunker().chunk(parsed, "cand_rollback", "resume.pdf")

                # Deliberately pass mismatched embeddings length to trigger failure after profile insert
                with pytest.raises(ValueError, match="Chunk/embedding count mismatch"):
                    await repo.save_ingestion_bundle(
                        candidate_id="cand_rollback",
                        parsed=parsed,
                        chunks=chunks,
                        embeddings=[[0.0] * EMBEDDING_DIM],
                        replace_resume_chunks=True,
                    )

                cand = (
                    await session.execute(
                        select(Candidate).where(Candidate.candidate_id == "cand_rollback")
                    )
                ).scalar_one_or_none()
                assert cand is None
        finally:
            await engine.dispose()

    asyncio.run(_run())


def test_ingestion_router_endpoints_and_error_mappings(tmp_path: Path) -> None:
    db_path = tmp_path / "router_test.db"
    engine = create_async_engine(f"sqlite+aiosqlite:///{db_path.as_posix()}", future=True)

    async def _init() -> None:
        async with engine.begin() as conn:
            await conn.run_sync(Base.metadata.create_all)

    asyncio.run(_init())
    session_factory = async_sessionmaker(bind=engine, class_=AsyncSession, expire_on_commit=False)

    async def _override_pipeline():
        async with session_factory() as session:
            yield _build_pipeline(session)

    app.dependency_overrides[get_ingestion_pipeline] = _override_pipeline
    try:
        client = TestClient(app)

        # 1. Valid resume upload
        res = client.post(
            "/api/v1/upload-resume",
            data={"candidate_id": "cand_router"},
            files={"file": ("resume.md", b"# Shubh Yadav\nBackend Engineer", "text/markdown")},
        )
        assert res.status_code == 200
        body = res.json()
        assert body["candidate_id"] == "cand_router"
        assert body["doc_category"] == "resume"
        assert body["structured_profile_saved"] is True
        assert body["chunks_created"] == 4

        # 2. Valid supporting document upload
        cover_bytes = (
            b"# Cover Letter\n\n"
            b"I have 4 years of production experience building distributed Python and FastAPI services."
        )
        res_doc = client.post(
            "/api/v1/upload-document",
            data={"candidate_id": "cand_router", "doc_category": "cover_letter"},
            files={"file": ("cover.md", cover_bytes, "text/markdown")},
        )
        assert res_doc.status_code == 200
        doc_body = res_doc.json()
        assert doc_body["doc_category"] == "cover_letter"
        assert doc_body["structured_profile_saved"] is False
        assert doc_body["chunks_created"] == 1

        # 3. Unsupported extension -> HTTP 415
        res_415 = client.post(
            "/api/v1/upload-resume",
            data={"candidate_id": "cand_router"},
            files={"file": ("malware.exe", b"MZ...", "application/octet-stream")},
        )
        assert res_415.status_code == 415

        # 4. Empty file -> HTTP 422
        res_empty = client.post(
            "/api/v1/upload-resume",
            data={"candidate_id": "cand_router"},
            files={"file": ("empty.pdf", b"", "application/pdf")},
        )
        assert res_empty.status_code == 422

        # 5. Corrupt PDF -> HTTP 422
        res_corrupt = client.post(
            "/api/v1/upload-resume",
            data={"candidate_id": "cand_router"},
            files={"file": ("corrupt.pdf", b"not-a-valid-pdf", "application/pdf")},
        )
        assert res_corrupt.status_code == 422

        # 6. Oversized file (> 10 MB) -> HTTP 413
        res_413 = client.post(
            "/api/v1/upload-document",
            data={"candidate_id": "cand_router", "doc_category": "other"},
            files={"file": ("huge.txt", b"a" * (MAX_UPLOAD_BYTES + 1), "text/plain")},
        )
        assert res_413.status_code == 413
    finally:
        app.dependency_overrides.clear()
        asyncio.run(engine.dispose())
