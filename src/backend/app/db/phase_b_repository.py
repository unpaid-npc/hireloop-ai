from __future__ import annotations

from datetime import UTC, datetime
from typing import Any

from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import (
    Application,
    Candidate,
    JobEvaluation,
    JobPosting,
    TailoredResume,
)

VALID_APPLICATION_STATUSES = (
    "saved",
    "applied",
    "interview",
    "offer",
    "rejected",
    "withdrawn",
)


def _require_candidate_id(candidate_id: str) -> str:
    cleaned = candidate_id.strip()
    if not cleaned:
        raise ValueError("candidate_id is required for tenant-scoped Phase B queries")
    return cleaned


def normalize_canonical_url(url: str) -> str:
    cleaned = url.strip()
    if not cleaned:
        raise ValueError("canonical_url must be non-empty")
    return cleaned.rstrip("/")


async def _ensure_candidate_exists(session: AsyncSession, candidate_id: str) -> None:
    existing = await session.execute(
        select(Candidate.candidate_id).where(Candidate.candidate_id == candidate_id)
    )
    if existing.scalar_one_or_none() is None:
        session.add(Candidate(candidate_id=candidate_id))
        await session.flush()


async def upsert_job_posting(
    session: AsyncSession,
    *,
    canonical_url: str,
    company: str,
    role: str,
    ats_provider: str = "unknown",
    location: str | None = None,
    workplace_type: str | None = None,
    salary_text: str | None = None,
    is_repost_flag: bool = False,
    raw_jd_text: str = "",
) -> JobPosting:
    norm_url = normalize_canonical_url(canonical_url)
    res = await session.execute(
        select(JobPosting).where(JobPosting.canonical_url == norm_url)
    )
    job = res.scalar_one_or_none()
    now = datetime.now(UTC)

    if job is None:
        job = JobPosting(
            canonical_url=norm_url,
            company=company.strip(),
            role=role.strip(),
            ats_provider=ats_provider.strip() or "unknown",
            location=location,
            workplace_type=workplace_type,
            salary_text=salary_text,
            is_repost_flag=bool(is_repost_flag),
            raw_jd_text=raw_jd_text,
            discovered_at=now,
            updated_at=now,
        )
        session.add(job)
        await session.flush()
    else:
        job.company = company.strip() or job.company
        job.role = role.strip() or job.role
        if ats_provider and ats_provider != "unknown":
            job.ats_provider = ats_provider.strip()
        if location is not None:
            job.location = location
        if workplace_type is not None:
            job.workplace_type = workplace_type
        if salary_text is not None:
            job.salary_text = salary_text
        if is_repost_flag:
            job.is_repost_flag = True
        if raw_jd_text:
            job.raw_jd_text = raw_jd_text
        job.updated_at = now
        await session.flush()

    return job


async def upsert_job_evaluation(
    session: AsyncSession,
    *,
    candidate_id: str,
    job_id: int,
    global_score: float | None = None,
    grade: str | None = None,
    final_decision: str = "Review",
    blocks_json: dict[str, Any] | None = None,
    machine_summary_json: dict[str, Any] | None = None,
) -> JobEvaluation:
    cid = _require_candidate_id(candidate_id)
    await _ensure_candidate_exists(session, cid)

    res = await session.execute(
        select(JobEvaluation).where(
            JobEvaluation.candidate_id == cid,
            JobEvaluation.job_id == job_id,
        )
    )
    ev = res.scalar_one_or_none()
    now = datetime.now(UTC)

    if ev is None:
        ev = JobEvaluation(
            candidate_id=cid,
            job_id=job_id,
            global_score=global_score,
            grade=grade,
            final_decision=final_decision,
            blocks_json=dict(blocks_json or {}),
            machine_summary_json=dict(machine_summary_json or {}),
            created_at=now,
            updated_at=now,
        )
        session.add(ev)
    else:
        ev.global_score = global_score
        ev.grade = grade
        ev.final_decision = final_decision
        if blocks_json is not None:
            ev.blocks_json = dict(blocks_json)
        if machine_summary_json is not None:
            ev.machine_summary_json = dict(machine_summary_json)
        ev.updated_at = now

    await session.flush()
    return ev


async def create_tailored_resume_record(
    session: AsyncSession,
    *,
    candidate_id: str,
    job_id: int,
    pdf_path: str | None = None,
    pdf_sha256: str | None = None,
    pdf_size_bytes: int | None = None,
    page_count: int | None = None,
    template_used: str = "default",
    matched_keywords: list[str] | None = None,
    fact_gate_passed: bool = False,
) -> TailoredResume:
    cid = _require_candidate_id(candidate_id)
    await _ensure_candidate_exists(session, cid)

    record = TailoredResume(
        candidate_id=cid,
        job_id=job_id,
        pdf_path=pdf_path,
        pdf_sha256=pdf_sha256,
        pdf_size_bytes=pdf_size_bytes,
        page_count=page_count,
        template_used=template_used,
        matched_keywords_json=list(matched_keywords or []),
        fact_gate_passed=bool(fact_gate_passed),
    )
    session.add(record)
    await session.commit()
    await session.refresh(record)
    return record


async def _verify_tailored_resume_owner(
    session: AsyncSession,
    *,
    candidate_id: str,
    tailored_resume_id: int | None,
) -> int | None:
    if tailored_resume_id is None:
        return None
    res = await session.execute(
        select(TailoredResume.id).where(
            TailoredResume.id == tailored_resume_id,
            TailoredResume.candidate_id == candidate_id,
        )
    )
    found = res.scalar_one_or_none()
    if found is None:
        raise PermissionError("tailored_resume_id does not exist for this candidate")
    return int(found)


async def _hydrate_application(
    session: AsyncSession,
    application: Application,
) -> dict[str, Any]:
    job_res = await session.execute(
        select(JobPosting).where(JobPosting.id == application.job_id)
    )
    job = job_res.scalar_one()

    ev_res = await session.execute(
        select(JobEvaluation).where(
            JobEvaluation.candidate_id == application.candidate_id,
            JobEvaluation.job_id == application.job_id,
        )
    )
    evaluation = ev_res.scalar_one_or_none()
    return {
        "application": application,
        "job": job,
        "evaluation": evaluation,
    }


async def upsert_application_entry(
    session: AsyncSession,
    *,
    candidate_id: str,
    canonical_url: str,
    company: str,
    role: str,
    ats_provider: str = "unknown",
    location: str | None = None,
    workplace_type: str | None = None,
    salary_text: str | None = None,
    is_repost_flag: bool = False,
    raw_jd_text: str = "",
    status: str = "saved",
    applied_at: datetime | None = None,
    notes: str = "",
    tailored_resume_id: int | None = None,
    global_score: float | None = None,
    grade: str | None = None,
    final_decision: str | None = None,
    blocks_json: dict[str, Any] | None = None,
) -> dict[str, Any]:
    cid = _require_candidate_id(candidate_id)
    await _ensure_candidate_exists(session, cid)
    verified_resume_id = await _verify_tailored_resume_owner(
        session,
        candidate_id=cid,
        tailored_resume_id=tailored_resume_id,
    )

    job = await upsert_job_posting(
        session,
        canonical_url=canonical_url,
        company=company,
        role=role,
        ats_provider=ats_provider,
        location=location,
        workplace_type=workplace_type,
        salary_text=salary_text,
        is_repost_flag=is_repost_flag,
        raw_jd_text=raw_jd_text,
    )

    if (
        global_score is not None
        or grade is not None
        or final_decision is not None
        or blocks_json is not None
    ):
        await upsert_job_evaluation(
            session,
            candidate_id=cid,
            job_id=job.id,
            global_score=global_score,
            grade=grade,
            final_decision=final_decision or "Review",
            blocks_json=blocks_json,
        )

    existing_res = await session.execute(
        select(Application).where(
            Application.candidate_id == cid,
            Application.job_id == job.id,
        )
    )
    app_row = existing_res.scalar_one_or_none()
    now = datetime.now(UTC)
    resolved_applied_at = applied_at or (now if status == "applied" else None)

    if app_row is None:
        app_row = Application(
            candidate_id=cid,
            job_id=job.id,
            tailored_resume_id=verified_resume_id,
            status=status,
            applied_at=resolved_applied_at,
            notes=notes,
            created_at=now,
            updated_at=now,
        )
        session.add(app_row)
    else:
        app_row.status = status
        if notes:
            app_row.notes = notes
        if verified_resume_id is not None:
            app_row.tailored_resume_id = verified_resume_id
        if resolved_applied_at is not None and app_row.applied_at is None:
            app_row.applied_at = resolved_applied_at
        app_row.updated_at = now

    await session.commit()
    await session.refresh(app_row)
    return await _hydrate_application(session, app_row)


async def list_applications_for_candidate(
    session: AsyncSession,
    *,
    candidate_id: str,
    status_filter: str | None = None,
) -> tuple[list[dict[str, Any]], dict[str, int]]:
    cid = _require_candidate_id(candidate_id)

    all_res = await session.execute(
        select(Application)
        .where(Application.candidate_id == cid)
        .order_by(Application.updated_at.desc(), Application.id.desc())
    )
    all_rows = list(all_res.scalars().all())

    counts = {name: 0 for name in VALID_APPLICATION_STATUSES}
    for row in all_rows:
        counts[row.status] = counts.get(row.status, 0) + 1

    filtered = [
        row for row in all_rows if status_filter is None or row.status == status_filter
    ]
    hydrated = [await _hydrate_application(session, row) for row in filtered]
    return hydrated, counts


async def get_application_for_candidate(
    session: AsyncSession,
    *,
    candidate_id: str,
    application_id: int,
) -> dict[str, Any] | None:
    cid = _require_candidate_id(candidate_id)
    res = await session.execute(
        select(Application).where(
            Application.id == application_id,
            Application.candidate_id == cid,
        )
    )
    row = res.scalar_one_or_none()
    if row is None:
        return None
    return await _hydrate_application(session, row)


async def update_application_for_candidate(
    session: AsyncSession,
    *,
    candidate_id: str,
    application_id: int,
    status: str | None = None,
    applied_at: datetime | None = None,
    notes: str | None = None,
    tailored_resume_id: int | None = None,
) -> dict[str, Any] | None:
    cid = _require_candidate_id(candidate_id)
    res = await session.execute(
        select(Application).where(
            Application.id == application_id,
            Application.candidate_id == cid,
        )
    )
    row = res.scalar_one_or_none()
    if row is None:
        return None

    if tailored_resume_id is not None:
        row.tailored_resume_id = await _verify_tailored_resume_owner(
            session,
            candidate_id=cid,
            tailored_resume_id=tailored_resume_id,
        )

    now = datetime.now(UTC)
    if status is not None:
        row.status = status
        if status == "applied" and row.applied_at is None and applied_at is None:
            row.applied_at = now
    if applied_at is not None:
        row.applied_at = applied_at
    if notes is not None:
        row.notes = notes
    row.updated_at = now

    await session.commit()
    await session.refresh(row)
    return await _hydrate_application(session, row)


async def delete_application_for_candidate(
    session: AsyncSession,
    *,
    candidate_id: str,
    application_id: int,
) -> bool:
    cid = _require_candidate_id(candidate_id)
    res = await session.execute(
        delete(Application).where(
            Application.id == application_id,
            Application.candidate_id == cid,
        )
    )
    await session.commit()
    return (res.rowcount or 0) > 0