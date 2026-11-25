from __future__ import annotations

import asyncio
import sqlite3
from collections.abc import Iterator
from pathlib import Path

import pytest
from alembic.config import Config

from alembic import command
from app.core.config import get_settings
from app.db.base import dispose_engine, get_session_factory
from app.db.models import AtsDomainMapping
from app.db.repository import (
    delete_candidate_all_data,
    get_candidate_bundle,
    get_verified_domain_mapping,
    list_learned_qa,
    list_resume_chunks,
    replace_resume_chunks,
    save_learned_qa,
    upsert_candidate_profile,
)

BACKEND_ROOT = Path(__file__).resolve().parents[1]

EXPECTED_TABLES = {
    "candidates",
    "work_experiences",
    "educations",
    "ats_domain_mappings",
    "resume_semantic_chunks",
    "learned_qa_vectors",
}


def _run_alembic_upgrade(db_path: Path) -> None:
    alembic_cfg = Config(str(BACKEND_ROOT / "alembic.ini"))
    alembic_cfg.set_main_option("script_location", str(BACKEND_ROOT / "alembic"))
    alembic_cfg.set_main_option("sqlalchemy.url", f"sqlite:///{db_path.as_posix()}")
    command.upgrade(alembic_cfg, "head")


@pytest.fixture()
def migrated_db(
    monkeypatch: pytest.MonkeyPatch,
    tmp_path: Path,
) -> Iterator[Path]:
    db_path = tmp_path / "hireloop_test.db"
    monkeypatch.setenv("DATABASE_URL", f"sqlite+aiosqlite:///{db_path.as_posix()}")
    get_settings.cache_clear()
    _run_alembic_upgrade(db_path)
    yield db_path
    asyncio.run(dispose_engine())
    get_settings.cache_clear()


def test_alembic_upgrade_head_creates_all_six_tables(migrated_db: Path) -> None:
    conn = sqlite3.connect(migrated_db)
    try:
        rows = conn.execute(
            "SELECT name FROM sqlite_master WHERE type='table'"
        ).fetchall()
    finally:
        conn.close()

    found_tables = {row[0] for row in rows}
    assert EXPECTED_TABLES.issubset(found_tables)


def test_upsert_and_read_synthetic_candidate_bundle(migrated_db: Path) -> None:
    async def _run() -> None:
        session_factory = get_session_factory()
        async with session_factory() as session:
            await upsert_candidate_profile(
                session,
                candidate_id="cand_01_aarav",
                profile_data={
                    "first_name": "Aarav",
                    "last_name": "Sharma",
                    "email": "aarav.sharma.synthetic@example.com",
                    "phone_code": "+91",
                    "phone_number": "9888000001",
                    "city": "Bengaluru",
                    "state": "Karnataka",
                    "pincode": "560001",
                    "country": "India",
                    "linkedin_url": "https://linkedin.com/in/aarav-sharma-synthetic",
                    "github_url": "https://github.com/aarav-sharma-synthetic",
                    "total_experience_years": 6.0,
                    "attributes_jsonb": {
                        "current_ctc": "18 LPA",
                        "expected_ctc": "24 LPA",
                        "notice_period_days": 30,
                        "willing_to_relocate": True,
                        "requires_visa_sponsorship": False,
                    },
                },
                work_experiences=[
                    {
                        "company_name": "FinTech Corp",
                        "job_title": "Senior Backend Engineer",
                        "employment_type": "Full-time",
                        "location": "Bengaluru, India",
                        "start_month": 1,
                        "start_year": 2023,
                        "is_current_role": True,
                        "summary_text": "Built Python FastAPI microservices and pgvector pipelines.",
                        "key_skills_array": ["Python", "FastAPI", "pgvector"],
                    },
                    {
                        "company_name": "CloudSys",
                        "job_title": "Backend Software Engineer",
                        "employment_type": "Full-time",
                        "location": "Bengaluru, India",
                        "start_month": 6,
                        "start_year": 2020,
                        "end_month": 12,
                        "end_year": 2022,
                        "is_current_role": False,
                        "summary_text": "Designed PostgreSQL data models and Redis caching layers.",
                        "key_skills_array": ["PostgreSQL", "Redis", "Docker"],
                    },
                ],
                educations=[
                    {
                        "institution_name": "IIIT Bengaluru (Synthetic)",
                        "degree_level": "M.Tech",
                        "specialization": "Distributed Systems",
                        "gpa_or_percentage": "9.1/10",
                        "start_year": 2018,
                        "graduation_year": 2020,
                    },
                    {
                        "institution_name": "NIT Surathkal (Synthetic)",
                        "degree_level": "B.Tech",
                        "specialization": "Computer Science",
                        "gpa_or_percentage": "8.7/10",
                        "start_year": 2014,
                        "graduation_year": 2018,
                    },
                ],
            )

            bundle = await get_candidate_bundle(session, "cand_01_aarav")
            assert bundle is not None
            cand = bundle["candidate"]
            assert cand.first_name == "Aarav"
            assert cand.last_name == "Sharma"
            assert cand.total_experience_years == 6.0
            assert cand.attributes_jsonb["expected_ctc"] == "24 LPA"
            assert len(bundle["work_experiences"]) == 2
            assert bundle["work_experiences"][0].company_name == "FinTech Corp"
            assert bundle["work_experiences"][1].company_name == "CloudSys"
            assert len(bundle["educations"]) == 2
            assert bundle["educations"][0].degree_level == "M.Tech"
            assert bundle["educations"][1].degree_level == "B.Tech"

    asyncio.run(_run())


def test_strict_tenant_isolation_between_candidates(migrated_db: Path) -> None:
    async def _run() -> None:
        session_factory = get_session_factory()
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
                        "chunk_id": "aarav_chunk_exp_01",
                        "source_section": "work_experience",
                        "content_text": "Aarav built FastAPI + pgvector services.",
                        "embedding": [0.1, 0.2, 0.3],
                    }
                ],
            )
            await replace_resume_chunks(
                session,
                candidate_id="cand_02_meera",
                chunks=[
                    {
                        "chunk_id": "meera_chunk_exp_01",
                        "source_section": "work_experience",
                        "content_text": "Meera led frontend React design systems.",
                        "embedding": [0.9, 0.8, 0.7],
                    }
                ],
            )

            await save_learned_qa(
                session,
                candidate_id="cand_01_aarav",
                portal_domain="boards.greenhouse.io",
                label_text="Expected Annual CTC",
                normalized_label_hash="hash_expected_ctc",
                field_type="text",
                answer_value="24 LPA",
                embedding=[0.25, 0.75],
            )
            await save_learned_qa(
                session,
                candidate_id="cand_02_meera",
                portal_domain="boards.greenhouse.io",
                label_text="Expected Annual CTC",
                normalized_label_hash="hash_expected_ctc",
                field_type="text",
                answer_value="18 LPA",
                embedding=[0.5, 0.5],
            )

            aarav_chunks = await list_resume_chunks(session, "cand_01_aarav")
            aarav_qas = await list_learned_qa(session, "cand_01_aarav")

            assert len(aarav_chunks) == 1
            assert aarav_chunks[0].candidate_id == "cand_01_aarav"
            assert aarav_chunks[0].chunk_id == "aarav_chunk_exp_01"
            assert aarav_chunks[0].embedding == [0.1, 0.2, 0.3]

            assert len(aarav_qas) == 1
            assert aarav_qas[0].candidate_id == "cand_01_aarav"
            assert aarav_qas[0].answer_value == "24 LPA"
            assert aarav_qas[0].embedding == [0.25, 0.75]

    asyncio.run(_run())


def test_ats_domain_mapping_returns_only_verified_rows(migrated_db: Path) -> None:
    async def _run() -> None:
        session_factory = get_session_factory()
        async with session_factory() as session:
            session.add(
                AtsDomainMapping(
                    hostname="boards.greenhouse.io",
                    normalized_label_hash="hash_unverified_field",
                    internal_schema_key="expected_ctc",
                    is_verified=False,
                )
            )
            session.add(
                AtsDomainMapping(
                    hostname="boards.greenhouse.io",
                    normalized_label_hash="hash_verified_field",
                    internal_schema_key="linkedin_url",
                    is_verified=True,
                )
            )
            await session.commit()

            unverified = await get_verified_domain_mapping(
                session,
                hostname="boards.greenhouse.io",
                normalized_label_hash="hash_unverified_field",
            )
            verified = await get_verified_domain_mapping(
                session,
                hostname="boards.greenhouse.io",
                normalized_label_hash="hash_verified_field",
            )

            assert unverified is None
            assert verified is not None
            assert verified.internal_schema_key == "linkedin_url"
            assert verified.is_verified is True

    asyncio.run(_run())


def test_delete_candidate_cascades_and_preserves_other_tenants(
    migrated_db: Path,
) -> None:
    async def _run() -> None:
        session_factory = get_session_factory()
        async with session_factory() as session:
            await upsert_candidate_profile(
                session,
                candidate_id="cand_01_aarav",
                profile_data={"first_name": "Aarav", "last_name": "Sharma"},
                work_experiences=[
                    {
                        "company_name": "FinTech Corp",
                        "job_title": "Senior Backend Engineer",
                    }
                ],
                educations=[
                    {
                        "institution_name": "NIT Surathkal (Synthetic)",
                        "degree_level": "B.Tech",
                    }
                ],
            )
            await replace_resume_chunks(
                session,
                candidate_id="cand_01_aarav",
                chunks=[
                    {
                        "chunk_id": "aarav_chunk_01",
                        "source_section": "summary",
                        "content_text": "Aarav summary chunk.",
                    }
                ],
            )
            await save_learned_qa(
                session,
                candidate_id="cand_01_aarav",
                portal_domain="boards.greenhouse.io",
                label_text="Notice Period",
                normalized_label_hash="hash_notice",
                field_type="number",
                answer_value="30",
            )

            await upsert_candidate_profile(
                session,
                candidate_id="cand_02_meera",
                profile_data={"first_name": "Meera", "last_name": "Patel"},
                work_experiences=[
                    {
                        "company_name": "DesignFlow (Synthetic)",
                        "job_title": "Staff Frontend Engineer",
                    }
                ],
            )
            await replace_resume_chunks(
                session,
                candidate_id="cand_02_meera",
                chunks=[
                    {
                        "chunk_id": "meera_chunk_01",
                        "source_section": "summary",
                        "content_text": "Meera summary chunk.",
                    }
                ],
            )
            await save_learned_qa(
                session,
                candidate_id="cand_02_meera",
                portal_domain="boards.greenhouse.io",
                label_text="Notice Period",
                normalized_label_hash="hash_notice",
                field_type="number",
                answer_value="60",
            )

            deleted = await delete_candidate_all_data(session, "cand_01_aarav")
            assert deleted is True

            assert await get_candidate_bundle(session, "cand_01_aarav") is None
            assert await list_resume_chunks(session, "cand_01_aarav") == []
            assert await list_learned_qa(session, "cand_01_aarav") == []

            meera_bundle = await get_candidate_bundle(session, "cand_02_meera")
            assert meera_bundle is not None
            assert meera_bundle["candidate"].first_name == "Meera"
            assert len(meera_bundle["work_experiences"]) == 1
            assert len(await list_resume_chunks(session, "cand_02_meera")) == 1
            meera_qas = await list_learned_qa(session, "cand_02_meera")
            assert len(meera_qas) == 1
            assert meera_qas[0].answer_value == "60"

    asyncio.run(_run())
