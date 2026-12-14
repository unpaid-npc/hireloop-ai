from __future__ import annotations

import asyncio
from pathlib import Path

import pytest
from sqlalchemy import select
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

from app.agent.self_learning import (
    ALLOWED_CORE_ATTRIBUTES_KEYS,
    ALLOWED_CORE_PROFILE_COLUMNS,
    run_pre_admission_gate,
)
from app.core.config import Settings
from app.db.base import Base
from app.db.learning_repo import (
    find_similar_learned_qa,
    update_candidate_core_profile,
    upsert_learned_qa,
)
from app.db.models import Candidate, LearnedQaVector
from app.schemas.learning import (
    BatchedEditClassificationOutput,
    EditClassificationItem,
    LearnEditsAckResponse,
    LearnEditsRequest,
    MemoryWriteResult,
    UserFieldEdit,
)


def test_config_phase5a_defaults() -> None:
    settings = Settings()
    assert settings.MAX_EDITS_PER_REQUEST == 20
    assert settings.max_edits_per_request == 20
    assert settings.QA_DEDUP_SIMILARITY_THRESHOLD == pytest.approx(0.92)
    assert settings.qa_dedup_similarity_threshold == pytest.approx(0.92)
    assert settings.MAX_EDIT_VALUE_LENGTH == 2000
    assert settings.max_edit_value_length == 2000


def test_learning_schemas_and_legacy_aliases() -> None:
    # New schema field names
    edit_new = UserFieldEdit(
        field_uid="f1",
        label="Expected CTC",
        field_type="text",
        original_proposed_value="20 LPA",
        user_final_value="28 LPA",
        section_hint="Compensation",
        options=[],
    )
    assert edit_new.label == "Expected CTC"
    assert edit_new.user_final_value == "28 LPA"

    # Legacy Chrome extension field aliases
    edit_legacy = UserFieldEdit.model_validate(
        {
            "field_uid": "f2",
            "label_text": "Notice Period",
            "field_type": "text",
            "initial_ai_value": "60 days",
            "final_user_value": "30 days",
            "section_header": "Availability",
        }
    )
    assert edit_legacy.label == "Notice Period"
    assert edit_legacy.original_proposed_value == "60 days"
    assert edit_legacy.user_final_value == "30 days"
    assert edit_legacy.section_hint == "Availability"

    req = LearnEditsRequest(
        portal_domain="boards.greenhouse.io",
        job_url="https://boards.greenhouse.io/acme/jobs/123",
        edits=[edit_new, edit_legacy],
    )
    assert len(req.edits) == 2

    ack = LearnEditsAckResponse(portal_domain=req.portal_domain, queued_count=2)
    assert ack.status == "accepted"
    assert ack.queued_count == 2

    batch = BatchedEditClassificationOutput(
        classifications=[
            EditClassificationItem(
                field_uid="f1",
                bucket="CORE_PROFILE",
                core_profile_key="expected_ctc",
                confidence=0.95,
                reason="Compensation expectation",
            )
        ]
    )
    assert batch.classifications[0].bucket == "CORE_PROFILE"

    write_res = MemoryWriteResult(
        field_uid="f1",
        bucket="CORE_PROFILE",
        action="UPDATE",
        target_key="expected_ctc",
    )
    assert write_res.action == "UPDATE"


def test_allowed_core_profile_columns_match_candidate_model() -> None:
    candidate_columns = set(Candidate.__table__.columns.keys())
    assert ALLOWED_CORE_PROFILE_COLUMNS.issubset(candidate_columns)
    for forbidden in {
        "id",
        "candidate_id",
        "email",
        "attributes_jsonb",
        "created_at",
        "updated_at",
        "password_hash",
    }:
        assert forbidden not in ALLOWED_CORE_PROFILE_COLUMNS
    assert ALLOWED_CORE_PROFILE_COLUMNS.isdisjoint(ALLOWED_CORE_ATTRIBUTES_KEYS)


def test_pre_admission_gate_filters_empty_unchanged_and_sensitive() -> None:
    edits = [
        # Empty value
        UserFieldEdit(field_uid="e_empty", label="City", user_final_value="   "),
        # Unchanged (case-insensitive after sanitization)
        UserFieldEdit(
            field_uid="e_same",
            label="City",
            original_proposed_value="Bengaluru",
            user_final_value="  bengaluru\u200b ",
        ),
        # Sensitive: SSN
        UserFieldEdit(
            field_uid="e_ssn",
            label="Social Security Number (SSN)",
            user_final_value="123-45-6789",
        ),
        # Sensitive: E-signature
        UserFieldEdit(
            field_uid="e_sig",
            label="Electronic Signature",
            user_final_value="Aarav Sharma",
        ),
        # Sensitive: EEO
        UserFieldEdit(
            field_uid="e_eeo",
            label="Voluntary Self-Identification of Gender Identity",
            user_final_value="Decline to answer",
        ),
        # Sensitive: Criminal history
        UserFieldEdit(
            field_uid="e_crim",
            label="Have you ever been convicted of a felony?",
            user_final_value="No",
        ),
        # Sensitive: NDA
        UserFieldEdit(
            field_uid="e_nda",
            label="Non-compete or NDA agreement",
            user_final_value="No",
        ),
        # Sensitive: password field type
        UserFieldEdit(
            field_uid="e_pwd",
            label="Portal Secret",
            field_type="password",
            user_final_value="s3cr3t",
        ),
        # Valid edit with HTML + zero-width noise
        UserFieldEdit(
            field_uid="e_ok",
            label="<b>Expected CTC</b>\u200b",
            original_proposed_value="20 LPA",
            user_final_value="  <span>30 LPA</span>  ",
            section_hint="<i>Compensation</i>",
        ),
    ]

    decisions = run_pre_admission_gate(edits)
    by_uid = {d.field_uid: d for d in decisions}

    assert by_uid["e_empty"].accepted is False
    assert by_uid["e_empty"].rejection_reason == "Empty label or edit value"

    assert by_uid["e_same"].accepted is False
    assert by_uid["e_same"].rejection_reason == "Unchanged from originally proposed value"

    for uid in ("e_ssn", "e_sig", "e_eeo", "e_crim", "e_nda", "e_pwd"):
        assert by_uid[uid].accepted is False
        assert (
            by_uid[uid].rejection_reason
            == "Blocked sensitive/legal field from long-term memory"
        )

    ok = by_uid["e_ok"]
    assert ok.accepted is True
    assert ok.sanitized_edit is not None
    assert ok.sanitized_edit.label == "Expected CTC"
    assert ok.sanitized_edit.user_final_value == "30 LPA"
    assert ok.sanitized_edit.section_hint == "Compensation"


def test_learning_repo_core_profile_and_qa_tenant_isolation(tmp_path: Path) -> None:
    async def _run() -> None:
        db_url = f"sqlite+aiosqlite:///{(tmp_path / 'phase5a_repo.db').as_posix()}"
        engine = create_async_engine(db_url)
        async with engine.begin() as conn:
            await conn.run_sync(Base.metadata.create_all)

        session_factory = async_sessionmaker(engine, expire_on_commit=False)

        async with session_factory() as db:
            db.add(
                Candidate(
                    candidate_id="cand_a",
                    first_name="Aarav",
                    last_name="Sharma",
                    email="aarav@example.com",
                    linkedin_url="https://linkedin.com/in/old",
                    attributes_jsonb={"notice_period": "60 days"},
                )
            )
            db.add(
                Candidate(
                    candidate_id="cand_b",
                    first_name="Priya",
                    last_name="Patel",
                    email="priya@example.com",
                )
            )
            await db.commit()

        async with session_factory() as db:
            # Disallowed keys rejected
            assert (
                await update_candidate_core_profile(db, "cand_a", "email", "hacked@evil.com")
                == "REJECT"
            )
            assert (
                await update_candidate_core_profile(db, "cand_a", "candidate_id", "cand_x")
                == "REJECT"
            )
            assert (
                await update_candidate_core_profile(db, "cand_a", "nonexistent", "val")
                == "REJECT"
            )
            # Missing candidate rejected
            assert (
                await update_candidate_core_profile(
                    db, "cand_missing", "linkedin_url", "https://linkedin.com/in/new"
                )
                == "REJECT"
            )

            # Direct column update + NOOP
            assert (
                await update_candidate_core_profile(
                    db, "cand_a", "linkedin_url", "https://linkedin.com/in/new"
                )
                == "UPDATE"
            )
            assert (
                await update_candidate_core_profile(
                    db, "cand_a", "linkedin_url", "https://linkedin.com/in/new"
                )
                == "NOOP"
            )

            # JSONB attribute update + NOOP
            assert (
                await update_candidate_core_profile(db, "cand_a", "expected_ctc", "32 LPA")
                == "UPDATE"
            )
            assert (
                await update_candidate_core_profile(db, "cand_a", "expected_ctc", "32 LPA")
                == "NOOP"
            )
            await db.commit()

        # Verify persistence across a fresh session
        async with session_factory() as db:
            cand_a = (
                await db.execute(select(Candidate).where(Candidate.candidate_id == "cand_a"))
            ).scalar_one()
            assert cand_a.email == "aarav@example.com"
            assert cand_a.linkedin_url == "https://linkedin.com/in/new"
            assert cand_a.attributes_jsonb["expected_ctc"] == "32 LPA"
            assert cand_a.attributes_jsonb["notice_period"] == "60 days"

            # Insert learned Q&A for cand_a
            emb_a = [1.0, 0.0, 0.0, 0.0]
            action_add = await upsert_learned_qa(
                db,
                candidate_id="cand_a",
                question_label="Are you authorized to work in India?",
                answer_text="Yes",
                embedding=emb_a,
                scope="REUSABLE_QA",
                source_portal="boards.greenhouse.io",
            )
            assert action_add == "ADD"
            await db.commit()

            # Similar query finds cand_a's row
            match = await find_similar_learned_qa(
                db,
                candidate_id="cand_a",
                query_embedding=[0.99, 0.1, 0.0, 0.0],
                similarity_threshold=0.92,
                scope="REUSABLE_QA",
            )
            assert match is not None
            row, sim = match
            assert isinstance(row, LearnedQaVector)
            assert sim >= 0.92
            assert row.answer_value == "Yes"

            # Scope mismatch returns None
            assert (
                await find_similar_learned_qa(
                    db,
                    candidate_id="cand_a",
                    query_embedding=emb_a,
                    similarity_threshold=0.92,
                    scope="ROLE_SPECIFIC",
                )
                is None
            )

            # Tenant isolation: cand_b cannot see cand_a's row
            assert (
                await find_similar_learned_qa(
                    db,
                    candidate_id="cand_b",
                    query_embedding=emb_a,
                    similarity_threshold=0.50,
                )
                is None
            )

            # Upsert NOOP when answer & scope unchanged
            assert (
                await upsert_learned_qa(
                    db,
                    candidate_id="cand_a",
                    question_label="Are you authorized to work in India?",
                    answer_text="Yes",
                    embedding=emb_a,
                    scope="REUSABLE_QA",
                    existing_row=row,
                    source_portal="jobs.lever.co",
                )
                == "NOOP"
            )

            # Upsert UPDATE when answer changes
            assert (
                await upsert_learned_qa(
                    db,
                    candidate_id="cand_a",
                    question_label="Are you authorized to work in India?",
                    answer_text="Yes, Indian citizen",
                    embedding=emb_a,
                    scope="REUSABLE_QA",
                    existing_row=row,
                    source_portal="jobs.lever.co",
                )
                == "UPDATE"
            )
            assert row.answer_value == "Yes, Indian citizen"
            assert row.portal_domain == "jobs.lever.co"

            # Cross-tenant update guard
            with pytest.raises(ValueError):
                await upsert_learned_qa(
                    db,
                    candidate_id="cand_b",
                    question_label="Hack",
                    answer_text="No",
                    embedding=emb_a,
                    scope="REUSABLE_QA",
                    existing_row=row,
                )

        await engine.dispose()

    asyncio.run(_run())
