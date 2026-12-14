from __future__ import annotations

import asyncio
from pathlib import Path

from sqlalchemy import select
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

from app.agent.self_learning import execute_memory_writes
from app.db.base import Base
from app.db.models import Candidate, LearnedQaVector
from app.db.repository import search_learned_qa_vectors
from app.schemas.learning import EditClassificationItem, SanitizedEdit
from app.services.cache import CacheService, normalize_label_hash


class _CountingSyncEmbedder:
    """Deterministic synchronous embedder that tracks batch call count."""

    def __init__(self) -> None:
        self.calls: list[list[str]] = []

    def embed_texts(self, texts: list[str]) -> list[list[float]]:
        self.calls.append(list(texts))
        vectors: list[list[float]] = []
        for text in texts:
            lower = text.lower()
            if "leadership" in lower:
                vectors.append([1.0, 0.0, 0.0, 0.0])
            elif "stripe" in lower or "join" in lower:
                vectors.append([0.0, 1.0, 0.0, 0.0])
            elif "stack" in lower:
                vectors.append([0.0, 0.0, 1.0, 0.0])
            else:
                vectors.append([0.0, 0.0, 0.0, 1.0])
        return vectors


def _edit(uid: str, label: str, value: str, field_type: str = "text") -> SanitizedEdit:
    return SanitizedEdit(
        field_uid=uid,
        label=label,
        field_type=field_type,
        original_proposed_value=None,
        user_final_value=value,
        section_hint=None,
    )


def test_cache_service_delete_in_memory() -> None:
    async def _run() -> None:
        cache = CacheService(redis_url="memory://")
        await cache.set("ats:boards.greenhouse.io:abc", "expected_ctc", ttl_seconds=60)
        assert await cache.get("ats:boards.greenhouse.io:abc") == "expected_ctc"

        await cache.delete("ats:boards.greenhouse.io:abc")
        assert await cache.get("ats:boards.greenhouse.io:abc") is None

        # Deleting a non-existent key is safe
        await cache.delete("ats:boards.greenhouse.io:missing")

    asyncio.run(_run())


def test_write_engine_empty_returns_empty() -> None:
    async def _run() -> None:
        embedder = _CountingSyncEmbedder()
        cache = CacheService(redis_url="memory://")
        result = await execute_memory_writes(
            db=None,  # type: ignore[arg-type]
            embedder=embedder,
            cache=cache,
            candidate_id="cand_1",
            portal_domain="boards.greenhouse.io",
            accepted_edits=[],
            classifications=[],
        )
        assert result == []
        assert embedder.calls == []

    asyncio.run(_run())


def test_write_engine_dedup_cache_invalidation_and_tier2_scope(tmp_path: Path) -> None:
    async def _run() -> None:
        db_url = f"sqlite+aiosqlite:///{(tmp_path / 'phase5c.db').as_posix()}"
        engine = create_async_engine(db_url)
        async with engine.begin() as conn:
            await conn.run_sync(Base.metadata.create_all)
        session_factory = async_sessionmaker(engine, expire_on_commit=False)

        async with session_factory() as db:
            db.add(
                Candidate(
                    candidate_id="cand_1",
                    first_name="Aarav",
                    last_name="Sharma",
                    email="aarav@example.com",
                    linkedin_url="https://linkedin.com/in/old",
                    attributes_jsonb={"expected_ctc": "22 LPA"},
                )
            )
            await db.commit()

        cache = CacheService(redis_url="memory://")
        ctc_cache_key = f"ats:jobs.stripe.com:{normalize_label_hash('Expected CTC')}"
        await cache.set(ctc_cache_key, "expected_ctc", ttl_seconds=300)

        embedder = _CountingSyncEmbedder()

        edits = [
            # Superseded CORE_PROFILE duplicate (same core_profile_key)
            _edit("e0", "Expected Annual CTC", "25 LPA"),
            # Winning CORE_PROFILE edit
            _edit("e1", "Expected CTC", "30 LPA"),
            # Disallowed CORE_PROFILE key -> REJECT
            _edit("e2", "Email Address", "new@example.com"),
            # Superseded REUSABLE_QA duplicate (same normalized label)
            _edit("e3", "Describe your leadership style?", "Old draft"),
            # Winning REUSABLE_QA edit
            _edit("e4", "Describe your leadership style", "Collaborative and data-driven"),
            # ROLE_SPECIFIC edit
            _edit("e5", "Why do you want to join Stripe?", "Love Stripe's developer APIs"),
        ]
        classifications = [
            EditClassificationItem(
                field_uid="e0", bucket="CORE_PROFILE", core_profile_key="expected_ctc", confidence=1.0
            ),
            EditClassificationItem(
                field_uid="e1", bucket="CORE_PROFILE", core_profile_key="expected_ctc", confidence=1.0
            ),
            EditClassificationItem(
                field_uid="e2", bucket="CORE_PROFILE", core_profile_key="email", confidence=1.0
            ),
            EditClassificationItem(
                field_uid="e3", bucket="REUSABLE_QA", core_profile_key=None, confidence=0.92
            ),
            EditClassificationItem(
                field_uid="e4", bucket="REUSABLE_QA", core_profile_key=None, confidence=0.95
            ),
            EditClassificationItem(
                field_uid="e5", bucket="ROLE_SPECIFIC", core_profile_key=None, confidence=1.0
            ),
        ]

        async with session_factory() as db:
            results = await execute_memory_writes(
                db=db,
                embedder=embedder,
                cache=cache,
                candidate_id="cand_1",
                portal_domain="jobs.stripe.com",
                accepted_edits=edits,
                classifications=classifications,
            )
            await db.commit()

        # Exact input order preserved
        assert [r.field_uid for r in results] == ["e0", "e1", "e2", "e3", "e4", "e5"]

        # Intra-batch dedup
        assert results[0].action == "NOOP"
        assert results[0].reason == "Superseded by later edit in same batch"

        # Winning CORE_PROFILE updated & ATS cache invalidated
        assert results[1].action == "UPDATE"
        assert results[1].target_key == "expected_ctc"
        assert await cache.get(ctc_cache_key) is None

        # Disallowed CORE_PROFILE key rejected
        assert results[2].action == "REJECT"

        # Earlier QA duplicate superseded, single batch embedding call for remaining 2 QA edits
        assert results[3].action == "NOOP"
        assert results[3].reason == "Superseded by later edit in same batch"
        assert len(embedder.calls) == 1
        assert len(embedder.calls[0]) == 2

        assert results[4].action == "ADD"
        assert results[4].target_key == "learned_qa_vectors:REUSABLE"
        assert results[5].action == "ADD"
        assert results[5].target_key == "learned_qa_vectors:ROLE_SPECIFIC"

        # Verify Tier 2 vector_rag retrieval: REUSABLE is returned, ROLE_SPECIFIC is excluded
        async with session_factory() as db:
            reusable_hits = await search_learned_qa_vectors(
                db,
                candidate_id="cand_1",
                query_embedding=[1.0, 0.0, 0.0, 0.0],
                threshold=0.86,
                limit=1,
            )
            assert len(reusable_hits) == 1
            assert reusable_hits[0][0].answer_value == "Collaborative and data-driven"

            role_hits = await search_learned_qa_vectors(
                db,
                candidate_id="cand_1",
                query_embedding=[0.0, 1.0, 0.0, 0.0],
                threshold=0.86,
                limit=1,
            )
            assert role_hits == []

        # Second pass: semantic dedup (NOOP on identical REUSABLE, UPDATE on changed ROLE_SPECIFIC same portal,
        # and isolated ADD on ROLE_SPECIFIC different portal)
        embedder_pass2 = _CountingSyncEmbedder()
        async with session_factory() as db:
            res_same_portal = await execute_memory_writes(
                db=db,
                embedder=embedder_pass2,
                cache=cache,
                candidate_id="cand_1",
                portal_domain="jobs.stripe.com",
                accepted_edits=[
                    _edit("p2_reusable_same", "What is your leadership style?", "Collaborative and data-driven"),
                    _edit("p2_role_update", "Why do you want to join Stripe?", "Updated Stripe motivation"),
                ],
                classifications=[
                    EditClassificationItem(field_uid="p2_reusable_same", bucket="REUSABLE_QA", confidence=0.9),
                    EditClassificationItem(field_uid="p2_role_update", bucket="ROLE_SPECIFIC", confidence=1.0),
                ],
            )
            assert res_same_portal[0].action == "NOOP"
            assert res_same_portal[1].action == "UPDATE"

            # Different portal with same ROLE_SPECIFIC question must ADD a separate row, NOT overwrite Stripe
            res_other_portal = await execute_memory_writes(
                db=db,
                embedder=embedder_pass2,
                cache=cache,
                candidate_id="cand_1",
                portal_domain="jobs.acme.com",
                accepted_edits=[
                    _edit("p3_role_other", "Why do you want to join Acme?", "Acme motivation"),
                ],
                classifications=[
                    EditClassificationItem(field_uid="p3_role_other", bucket="ROLE_SPECIFIC", confidence=1.0),
                ],
            )
            assert res_other_portal[0].action == "ADD"
            await db.commit()

            all_role_rows = (
                await db.execute(
                    select(LearnedQaVector).where(
                        LearnedQaVector.candidate_id == "cand_1",
                        LearnedQaVector.category == "ROLE_SPECIFIC",
                    )
                )
            ).scalars().all()
            assert len(all_role_rows) == 2
            by_portal = {row.portal_domain: row.answer_value for row in all_role_rows}
            assert by_portal == {
                "jobs.stripe.com": "Updated Stripe motivation",
                "jobs.acme.com": "Acme motivation",
            }

        await engine.dispose()

    asyncio.run(_run())
