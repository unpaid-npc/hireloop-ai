from __future__ import annotations

import asyncio
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

from app.agent.self_learning import run_self_learning_pipeline
from app.core.config import get_settings
from app.db.base import Base
from app.db.models import Candidate, LearnedQaVector
from app.main import app
from app.routers import learning as learning_router_mod
from app.schemas.learning import UserFieldEdit
from app.services.cache import CacheService, normalize_label_hash


class _DummyEmbedder:
    def embed_texts(self, texts: list[str]) -> list[list[float]]:
        return [[0.5, 0.5, 0.0, 0.0] for _ in texts]


def test_learn_edits_route_uniquely_registered() -> None:
    from app.routers import mapping as mapping_router_mod

    learning_paths = [
        (getattr(r, "path", None), set(getattr(r, "methods", None) or set()))
        for r in learning_router_mod.router.routes
    ]
    assert ("/api/v1/learn-edits", {"POST"}) in learning_paths

    legacy_paths = [getattr(r, "path", None) for r in mapping_router_mod.router.routes]
    assert "/api/v1/learn-edits" not in legacy_paths
    assert "/api/v1/learned-memory" in legacy_paths

    openapi_paths = app.openapi()["paths"]
    assert "post" in openapi_paths["/api/v1/learn-edits"]
    assert "/health" in openapi_paths
    assert "/api/v1/map-fields" in openapi_paths
    assert "/api/v1/learned-memory" in openapi_paths


def test_router_learn_edits_validation_empty_and_202_ack(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    scheduled_calls: list[dict[str, Any]] = []

    async def _fake_pipeline(
        candidate_id: str,
        portal_domain: str,
        edits: list[UserFieldEdit],
    ) -> dict[str, int]:
        scheduled_calls.append(
            {
                "candidate_id": candidate_id,
                "portal_domain": portal_domain,
                "edit_count": len(edits),
            }
        )
        return {}

    monkeypatch.setattr(learning_router_mod, "run_self_learning_pipeline", _fake_pipeline)
    headers = {"Authorization": "Bearer dev-token-cand_router_test"}

    with TestClient(app) as client:
        # Unauthenticated -> 401
        unauth = client.post(
            "/api/v1/learn-edits",
            json={"portal_domain": "boards.greenhouse.io", "edits": []},
        )
        assert unauth.status_code == 401

        # Empty edits -> 202 with queued_count=0 and no background task scheduled
        empty_res = client.post(
            "/api/v1/learn-edits",
            headers=headers,
            json={"portal_domain": "boards.greenhouse.io", "edits": []},
        )
        assert empty_res.status_code == 202
        assert empty_res.json() == {
            "status": "accepted",
            "portal_domain": "boards.greenhouse.io",
            "queued_count": 0,
        }
        assert scheduled_calls == []

        # Too many edits -> 400
        too_many = [
            {
                "field_uid": f"f{i}",
                "label": f"Question {i}",
                "user_final_value": "Answer",
            }
            for i in range(get_settings().MAX_EDITS_PER_REQUEST + 1)
        ]
        bad_res = client.post(
            "/api/v1/learn-edits",
            headers=headers,
            json={"portal_domain": "boards.greenhouse.io", "edits": too_many},
        )
        assert bad_res.status_code == 400

        # Valid edits -> 202 Accepted & background task executed
        ok_res = client.post(
            "/api/v1/learn-edits",
            headers=headers,
            json={
                "portal_domain": "jobs.stripe.com",
                "edits": [
                    {
                        "field_uid": "f1",
                        "label": "Expected CTC",
                        "user_final_value": "35 LPA",
                    },
                    {
                        "field_uid": "f2",
                        "label": "Why do you want to join Stripe?",
                        "user_final_value": "Strong API culture",
                    },
                ],
            },
        )
        assert ok_res.status_code == 202
        assert ok_res.json() == {
            "status": "accepted",
            "portal_domain": "jobs.stripe.com",
            "queued_count": 2,
        }
        assert scheduled_calls == [
            {
                "candidate_id": "cand_router_test",
                "portal_domain": "jobs.stripe.com",
                "edit_count": 2,
            }
        ]


def test_background_pipeline_end_to_end_and_error_rollback(tmp_path: Path) -> None:
    async def _run() -> None:
        db_url = f"sqlite+aiosqlite:///{(tmp_path / 'phase5d.db').as_posix()}"
        engine = create_async_engine(db_url)
        async with engine.begin() as conn:
            await conn.run_sync(Base.metadata.create_all)
        session_factory = async_sessionmaker(engine, expire_on_commit=False)

        async with session_factory() as db:
            db.add(
                Candidate(
                    candidate_id="cand_bg",
                    first_name="Aarav",
                    last_name="Sharma",
                    email="aarav@example.com",
                    attributes_jsonb={"expected_ctc": "24 LPA"},
                )
            )
            await db.commit()

        cache = CacheService(redis_url="memory://")
        ctc_key = f"ats:jobs.stripe.com:{normalize_label_hash('Expected CTC')}"
        await cache.set(ctc_key, "expected_ctc", ttl_seconds=300)

        # 1. All edits rejected at pre-admission -> early return without opening DB
        def _exploding_factory() -> Any:
            raise AssertionError("DB session must not open when pre-admission rejects all edits")

        counts_rejected = await run_self_learning_pipeline(
            candidate_id="cand_bg",
            portal_domain="jobs.stripe.com",
            edits=[
                UserFieldEdit(
                    field_uid="s1",
                    label="Social Security Number (SSN)",
                    user_final_value="123-45-6789",
                )
            ],
            session_factory=_exploding_factory,
            embedder=_DummyEmbedder(),
            cache=cache,
        )
        assert counts_rejected["raw"] == 1
        assert counts_rejected["accepted"] == 0
        assert counts_rejected["rejected_pre_admission"] == 1

        # 2. Full pipeline run with isolated session
        counts = await run_self_learning_pipeline(
            candidate_id="cand_bg",
            portal_domain="jobs.stripe.com",
            edits=[
                UserFieldEdit(
                    field_uid="e_ssn",
                    label="SSN",
                    user_final_value="123-45-6789",
                ),
                UserFieldEdit(
                    field_uid="e_ctc",
                    label="Expected CTC",
                    original_proposed_value="24 LPA",
                    user_final_value="36 LPA",
                ),
                UserFieldEdit(
                    field_uid="e_why",
                    label="Why do you want to join Stripe?",
                    user_final_value="Great developer products",
                ),
            ],
            session_factory=session_factory,
            embedder=_DummyEmbedder(),
            cache=cache,
        )

        assert counts["raw"] == 3
        assert counts["accepted"] == 2
        assert counts["rejected_pre_admission"] == 1
        assert counts["update"] == 1
        assert counts["add"] == 1
        assert counts["tokens_used"] == 0
        assert await cache.get(ctc_key) is None

        # Verify DB persistence in a fresh session
        async with session_factory() as db:
            cand = (
                await db.execute(select(Candidate).where(Candidate.candidate_id == "cand_bg"))
            ).scalar_one()
            assert cand.attributes_jsonb["expected_ctc"] == "36 LPA"

            qa_rows = (
                await db.execute(
                    select(LearnedQaVector).where(LearnedQaVector.candidate_id == "cand_bg")
                )
            ).scalars().all()
            assert len(qa_rows) == 1
            assert qa_rows[0].category == "ROLE_SPECIFIC"
            assert qa_rows[0].answer_value == "Great developer products"

        # 3. Resilient failure handling: rollback called and no crash
        rolled_back = False

        class _FailingSession:
            async def execute(self, *_args: Any, **_kwargs: Any) -> Any:
                raise RuntimeError("Simulated DB failure")

            async def commit(self) -> None:
                pass

            async def rollback(self) -> None:
                nonlocal rolled_back
                rolled_back = True

        @asynccontextmanager
        async def _failing_factory() -> Any:
            yield _FailingSession()

        fail_counts = await run_self_learning_pipeline(
            candidate_id="cand_bg",
            portal_domain="jobs.stripe.com",
            edits=[
                UserFieldEdit(
                    field_uid="e_fail",
                    label="Expected CTC",
                    user_final_value="40 LPA",
                )
            ],
            session_factory=_failing_factory,
            embedder=_DummyEmbedder(),
            cache=cache,
        )
        assert rolled_back is True
        assert fail_counts["accepted"] == 1
        assert fail_counts["update"] == 0

        await engine.dispose()

    asyncio.run(_run())
