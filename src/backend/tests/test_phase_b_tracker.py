from __future__ import annotations

import asyncio
from pathlib import Path

from alembic.config import Config
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, inspect

from alembic import command
from app.core.config import get_settings
from app.db.base import dispose_engine, get_session_factory
from app.db.phase_b_repository import create_tailored_resume_record
from app.db.repository import delete_candidate_all_data
from app.main import app

AARAV_AUTH = {"Authorization": "Bearer dev-token-cand_01_aarav"}
MEERA_AUTH = {"Authorization": "Bearer dev-token-cand_02_meera"}


def _setup_isolated_db(monkeypatch, tmp_path: Path) -> Path:
    db_file = tmp_path / "phase_b_tracker_test.db"
    monkeypatch.setenv("DATABASE_URL", f"sqlite+aiosqlite:///{db_file.as_posix()}")
    monkeypatch.setenv("DATABASE_URL_UNPOOLED", "")
    get_settings.cache_clear()
    asyncio.run(dispose_engine())
    return db_file


def test_alembic_0002_upgrade_and_downgrade_are_strictly_additive(
    monkeypatch,
    tmp_path: Path,
) -> None:
    db_file = _setup_isolated_db(monkeypatch, tmp_path)
    backend_dir = Path(__file__).resolve().parents[1]
    alembic_cfg = Config(str(backend_dir / "alembic.ini"))
    alembic_cfg.set_main_option("script_location", str(backend_dir / "alembic"))
    alembic_cfg.set_main_option("sqlalchemy.url", f"sqlite:///{db_file.as_posix()}")

    try:
        command.upgrade(alembic_cfg, "head")
        sync_engine = create_engine(f"sqlite:///{db_file.as_posix()}")
        try:
            tables = set(inspect(sync_engine).get_table_names())
            assert {
                "candidates",
                "work_experiences",
                "educations",
                "ats_domain_mappings",
                "resume_semantic_chunks",
                "learned_qa_vectors",
                "job_postings",
                "job_evaluations",
                "tailored_resumes",
                "applications",
            }.issubset(tables)
        finally:
            sync_engine.dispose()

        command.downgrade(alembic_cfg, "0001_initial_schema")
        sync_engine = create_engine(f"sqlite:///{db_file.as_posix()}")
        try:
            tables_after = set(inspect(sync_engine).get_table_names())
            assert "candidates" in tables_after
            assert "job_postings" not in tables_after
            assert "applications" not in tables_after
        finally:
            sync_engine.dispose()

        command.upgrade(alembic_cfg, "head")
    finally:
        asyncio.run(dispose_engine())
        get_settings.cache_clear()


def test_application_tracker_crud_dedup_and_funnel_counts(
    monkeypatch,
    tmp_path: Path,
) -> None:
    _setup_isolated_db(monkeypatch, tmp_path)
    try:
        with TestClient(app) as client:
            assert client.get("/api/v1/phase-b/applications").status_code == 401

            create_resp = client.post(
                "/api/v1/phase-b/applications",
                headers=AARAV_AUTH,
                json={
                    "canonical_url": "https://jobs.ashbyhq.com/finstack/senior-backend/",
                    "company": "FinStack Synthetic",
                    "role": "Senior Backend Engineer",
                    "ats_provider": "ashby",
                    "location": "Bengaluru, India",
                    "status": "saved",
                    "notes": "Strong Python/FastAPI fit",
                    "global_score": 4.6,
                    "grade": "A",
                    "final_decision": "Apply",
                    "blocks_json": {"a_role_summary": "Backend platform role"},
                },
            )
            assert create_resp.status_code == 201
            created = create_resp.json()
            app_id = created["id"]
            job_id = created["job_id"]
            assert created["candidate_id"] == "cand_01_aarav"
            assert created["status"] == "saved"
            assert created["applied_at"] is None
            assert created["job"]["canonical_url"] == "https://jobs.ashbyhq.com/finstack/senior-backend"
            assert created["evaluation"]["global_score"] == 4.6

            # Upsert same URL (without trailing slash) deduplicates job_id & application id
            upsert_resp = client.post(
                "/api/v1/phase-b/applications",
                headers=AARAV_AUTH,
                json={
                    "canonical_url": "https://jobs.ashbyhq.com/finstack/senior-backend",
                    "company": "FinStack Synthetic",
                    "role": "Senior Backend Engineer",
                    "status": "applied",
                    "notes": "Submitted manually after HITL review",
                },
            )
            assert upsert_resp.status_code == 201
            upserted = upsert_resp.json()
            assert upserted["id"] == app_id
            assert upserted["job_id"] == job_id
            assert upserted["status"] == "applied"
            assert upserted["applied_at"] is not None

            # Update to interview
            patch_resp = client.patch(
                f"/api/v1/phase-b/applications/{app_id}",
                headers=AARAV_AUTH,
                json={"status": "interview", "notes": "Technical round scheduled"},
            )
            assert patch_resp.status_code == 200
            assert patch_resp.json()["status"] == "interview"
            assert patch_resp.json()["notes"] == "Technical round scheduled"

            # List + filter + funnel counts
            list_resp = client.get("/api/v1/phase-b/applications", headers=AARAV_AUTH)
            assert list_resp.status_code == 200
            listing = list_resp.json()
            assert listing["total"] == 1
            assert listing["counts_by_status"]["interview"] == 1
            assert listing["counts_by_status"]["saved"] == 0

            filtered = client.get(
                "/api/v1/phase-b/applications?status=offer",
                headers=AARAV_AUTH,
            )
            assert filtered.status_code == 200
            assert filtered.json()["total"] == 0

            # Delete
            del_resp = client.delete(
                f"/api/v1/phase-b/applications/{app_id}",
                headers=AARAV_AUTH,
            )
            assert del_resp.status_code == 200
            assert del_resp.json()["deleted"] is True

            missing = client.get(
                f"/api/v1/phase-b/applications/{app_id}",
                headers=AARAV_AUTH,
            )
            assert missing.status_code == 404
    finally:
        asyncio.run(dispose_engine())
        get_settings.cache_clear()


def test_application_tracker_strict_tenant_isolation_and_idor_block(
    monkeypatch,
    tmp_path: Path,
) -> None:
    _setup_isolated_db(monkeypatch, tmp_path)
    try:
        with TestClient(app) as client:
            aarav_app = client.post(
                "/api/v1/phase-b/applications",
                headers=AARAV_AUTH,
                json={
                    "canonical_url": "https://boards.greenhouse.io/cloudsys/jobs/101",
                    "company": "CloudSys Synthetic",
                    "role": "Platform Engineer",
                    "status": "applied",
                    "global_score": 4.3,
                },
            ).json()
            aarav_app_id = aarav_app["id"]
            shared_job_id = aarav_app["job_id"]

            async def _seed_aarav_resume() -> int:
                factory = get_session_factory()
                async with factory() as session:
                    rec = await create_tailored_resume_record(
                        session,
                        candidate_id="cand_01_aarav",
                        job_id=shared_job_id,
                        template_used="default",
                        matched_keywords=["FastAPI", "PostgreSQL"],
                        fact_gate_passed=True,
                    )
                    return rec.id

            aarav_resume_id = asyncio.run(_seed_aarav_resume())

            # Meera cannot see, read, update, or delete Aarav's application
            assert client.get("/api/v1/phase-b/applications", headers=MEERA_AUTH).json()["total"] == 0
            assert (
                client.get(f"/api/v1/phase-b/applications/{aarav_app_id}", headers=MEERA_AUTH).status_code
                == 404
            )
            assert (
                client.patch(
                    f"/api/v1/phase-b/applications/{aarav_app_id}",
                    headers=MEERA_AUTH,
                    json={"status": "rejected"},
                ).status_code
                == 404
            )
            assert (
                client.delete(
                    f"/api/v1/phase-b/applications/{aarav_app_id}",
                    headers=MEERA_AUTH,
                ).status_code
                == 404
            )

            # Meera cannot attach Aarav's tailored_resume_id (IDOR protection)
            idor_resp = client.post(
                "/api/v1/phase-b/applications",
                headers=MEERA_AUTH,
                json={
                    "canonical_url": "https://boards.greenhouse.io/cloudsys/jobs/101",
                    "company": "CloudSys Synthetic",
                    "role": "Platform Engineer",
                    "tailored_resume_id": aarav_resume_id,
                },
            )
            assert idor_resp.status_code == 404

            # Meera can track the same shared job_posting cleanly with her own row
            meera_app = client.post(
                "/api/v1/phase-b/applications",
                headers=MEERA_AUTH,
                json={
                    "canonical_url": "https://boards.greenhouse.io/cloudsys/jobs/101",
                    "company": "CloudSys Synthetic",
                    "role": "Platform Engineer",
                    "status": "saved",
                },
            )
            assert meera_app.status_code == 201
            assert meera_app.json()["job_id"] == shared_job_id
            assert meera_app.json()["id"] != aarav_app_id

            # Deleting Aarav cascades all Aarav's Phase B records while preserving Meera's
            async def _delete_aarav() -> bool:
                factory = get_session_factory()
                async with factory() as session:
                    return await delete_candidate_all_data(session, "cand_01_aarav")

            assert asyncio.run(_delete_aarav()) is True
            assert client.get("/api/v1/phase-b/applications", headers=AARAV_AUTH).json()["total"] == 0
            assert client.get("/api/v1/phase-b/applications", headers=MEERA_AUTH).json()["total"] == 1
    finally:
        asyncio.run(dispose_engine())
        get_settings.cache_clear()