from __future__ import annotations

from contextlib import AbstractContextManager, nullcontext
from datetime import UTC, datetime
from difflib import SequenceMatcher
from typing import Any

from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import (
    AtsDomainMapping,
    Candidate,
    Education,
    LearnedQaVector,
    ResumeSemanticChunk,
    WorkExperience,
)
from app.services.embeddings import (
    compute_label_hash,
    cosine_similarity,
    normalize_label_loose,
)

try:
    import logfire
except ImportError:  # pragma: no cover - optional runtime fallback
    logfire = None  # type: ignore[assignment]


def _safe_span(name: str, **attrs: Any) -> AbstractContextManager[Any]:
    if logfire is None:
        return nullcontext()
    return logfire.span(name, **attrs)

CANDIDATE_UPDATABLE_FIELDS = frozenset(
    {
        "first_name",
        "middle_name",
        "last_name",
        "email",
        "phone_code",
        "phone_number",
        "street_address",
        "city",
        "state",
        "pincode",
        "country",
        "linkedin_url",
        "github_url",
        "portfolio_url",
        "total_experience_years",
        "attributes_jsonb",
    }
)


def _require_candidate_id(candidate_id: str) -> str:
    cleaned = candidate_id.strip()
    if not cleaned:
        raise ValueError("candidate_id is required for tenant-scoped database queries")
    return cleaned


async def upsert_candidate_profile(
    session: AsyncSession,
    candidate_id: str,
    profile_data: dict[str, Any],
    work_experiences: list[dict[str, Any]] | None = None,
    educations: list[dict[str, Any]] | None = None,
) -> Candidate:
    """Create or update a candidate's profile, work experiences, and educations."""
    cid = _require_candidate_id(candidate_id)

    result = await session.execute(
        select(Candidate).where(Candidate.candidate_id == cid)
    )
    candidate = result.scalar_one_or_none()

    if candidate is None:
        candidate = Candidate(candidate_id=cid)
        session.add(candidate)

    for key, value in profile_data.items():
        if key not in CANDIDATE_UPDATABLE_FIELDS:
            continue
        if key == "attributes_jsonb" and isinstance(value, dict):
            merged = dict(candidate.attributes_jsonb or {})
            merged.update(value)
            candidate.attributes_jsonb = merged
        else:
            setattr(candidate, key, value)

    candidate.updated_at = datetime.now(UTC)
    await session.flush()

    if work_experiences is not None:
        await session.execute(
            delete(WorkExperience).where(WorkExperience.candidate_id == cid)
        )
        for exp in work_experiences:
            session.add(
                WorkExperience(
                    candidate_id=cid,
                    company_name=str(exp.get("company_name", "")),
                    job_title=str(exp.get("job_title", "")),
                    employment_type=exp.get("employment_type"),
                    location=exp.get("location"),
                    start_month=exp.get("start_month"),
                    start_year=exp.get("start_year"),
                    end_month=exp.get("end_month"),
                    end_year=exp.get("end_year"),
                    is_current_role=bool(exp.get("is_current_role", False)),
                    summary_text=str(exp.get("summary_text", "")),
                    key_skills_array=list(exp.get("key_skills_array") or []),
                )
            )

    if educations is not None:
        await session.execute(
            delete(Education).where(Education.candidate_id == cid)
        )
        for edu in educations:
            session.add(
                Education(
                    candidate_id=cid,
                    institution_name=str(edu.get("institution_name", "")),
                    degree_level=str(edu.get("degree_level", "")),
                    specialization=edu.get("specialization"),
                    gpa_or_percentage=edu.get("gpa_or_percentage"),
                    start_year=edu.get("start_year"),
                    graduation_year=edu.get("graduation_year"),
                )
            )

    await session.commit()
    await session.refresh(candidate)
    return candidate


async def get_candidate_bundle(
    session: AsyncSession,
    candidate_id: str,
) -> dict[str, Any] | None:
    """Fetch candidate profile, work experiences, and educations strictly scoped to candidate_id."""
    cid = _require_candidate_id(candidate_id)

    cand_res = await session.execute(
        select(Candidate).where(Candidate.candidate_id == cid)
    )
    candidate = cand_res.scalar_one_or_none()
    if candidate is None:
        return None

    exp_res = await session.execute(
        select(WorkExperience)
        .where(WorkExperience.candidate_id == cid)
        .order_by(WorkExperience.id.asc())
    )
    edu_res = await session.execute(
        select(Education)
        .where(Education.candidate_id == cid)
        .order_by(Education.id.asc())
    )

    return {
        "candidate": candidate,
        "work_experiences": list(exp_res.scalars().all()),
        "educations": list(edu_res.scalars().all()),
    }


async def replace_resume_chunks(
    session: AsyncSession,
    candidate_id: str,
    chunks: list[dict[str, Any]],
) -> list[ResumeSemanticChunk]:
    """Replace all resume semantic chunks belonging solely to candidate_id."""
    cid = _require_candidate_id(candidate_id)

    await session.execute(
        delete(ResumeSemanticChunk).where(ResumeSemanticChunk.candidate_id == cid)
    )

    created: list[ResumeSemanticChunk] = []
    for idx, chunk in enumerate(chunks, start=1):
        chunk_id = str(chunk.get("chunk_id") or f"{cid}_chunk_{idx:02d}")
        record = ResumeSemanticChunk(
            chunk_id=chunk_id,
            candidate_id=cid,
            source_section=str(chunk.get("source_section", "summary")),
            content_text=str(chunk.get("content_text", "")),
            embedding=chunk.get("embedding"),
        )
        session.add(record)
        created.append(record)

    await session.commit()
    return created


async def upsert_resume_chunk(
    session: AsyncSession,
    candidate_id: str,
    chunk_id: str,
    source_section: str,
    content_text: str,
    embedding: list[float] | None = None,
) -> ResumeSemanticChunk:
    """Insert or update a single semantic chunk without removing other candidate chunks."""
    cid = _require_candidate_id(candidate_id)

    existing_res = await session.execute(
        select(ResumeSemanticChunk).where(
            ResumeSemanticChunk.chunk_id == chunk_id,
            ResumeSemanticChunk.candidate_id == cid,
        )
    )
    record = existing_res.scalar_one_or_none()

    if record is None:
        record = ResumeSemanticChunk(
            chunk_id=chunk_id,
            candidate_id=cid,
            source_section=source_section,
            content_text=content_text,
            embedding=embedding,
        )
        session.add(record)
    else:
        record.source_section = source_section
        record.content_text = content_text
        record.embedding = embedding

    await session.commit()
    await session.refresh(record)
    return record


async def list_resume_chunks(
    session: AsyncSession,
    candidate_id: str,
) -> list[ResumeSemanticChunk]:
    """Return resume semantic chunks strictly owned by candidate_id."""
    cid = _require_candidate_id(candidate_id)
    result = await session.execute(
        select(ResumeSemanticChunk)
        .where(ResumeSemanticChunk.candidate_id == cid)
        .order_by(ResumeSemanticChunk.chunk_id.asc())
    )
    return list(result.scalars().all())


async def save_learned_qa(
    session: AsyncSession,
    candidate_id: str,
    portal_domain: str,
    label_text: str,
    normalized_label_hash: str,
    field_type: str,
    answer_value: str,
    category: str = "REUSABLE_FACT",
    embedding: list[float] | None = None,
) -> LearnedQaVector:
    """Upsert a learned Q&A vector strictly scoped to candidate_id."""
    cid = _require_candidate_id(candidate_id)

    filters = [
        LearnedQaVector.candidate_id == cid,
        LearnedQaVector.normalized_label_hash == normalized_label_hash,
    ]
    if category == "ROLE_SPECIFIC_ESSAY":
        filters.append(LearnedQaVector.portal_domain == portal_domain)

    existing_res = await session.execute(select(LearnedQaVector).where(*filters))
    record = existing_res.scalars().first()

    if record is None:
        record = LearnedQaVector(
            candidate_id=cid,
            portal_domain=portal_domain,
            label_text=label_text,
            normalized_label_hash=normalized_label_hash,
            field_type=field_type,
            answer_value=answer_value,
            category=category,
            embedding=embedding,
        )
        session.add(record)
    else:
        record.portal_domain = portal_domain
        record.label_text = label_text
        record.field_type = field_type
        record.answer_value = answer_value
        record.category = category
        record.embedding = embedding
        record.updated_at = datetime.now(UTC)

    await session.commit()
    await session.refresh(record)
    return record


async def list_learned_qa(
    session: AsyncSession,
    candidate_id: str,
) -> list[LearnedQaVector]:
    """Return learned Q&A vectors strictly owned by candidate_id."""
    cid = _require_candidate_id(candidate_id)
    result = await session.execute(
        select(LearnedQaVector)
        .where(LearnedQaVector.candidate_id == cid)
        .order_by(LearnedQaVector.id.asc())
    )
    return list(result.scalars().all())


async def delete_learned_qa_for_candidate(
    session: AsyncSession,
    candidate_id: str,
) -> int:
    """Delete all learned Q&A vectors strictly scoped to candidate_id."""
    cid = _require_candidate_id(candidate_id)
    result = await session.execute(
        delete(LearnedQaVector).where(LearnedQaVector.candidate_id == cid)
    )
    await session.commit()
    return int(result.rowcount or 0)


async def search_learned_qa(
    session: AsyncSession,
    candidate_id: str,
    query_embedding: list[float],
    threshold: float = 0.82,
    limit: int = 3,
    query_label: str = "",
    *,
    exclude_role_specific: bool = False,
) -> list[tuple[LearnedQaVector, float]]:
    """Tenant-scoped semantic + normalized label fallback search over learned_qa_vectors."""
    cid = _require_candidate_id(candidate_id)
    cleaned_query_label = (query_label or "").strip()
    if limit <= 0 or (not query_embedding and not cleaned_query_label):
        return []

    with _safe_span(
        "db.search_learned_qa",
        candidate_id=cid,
        limit=limit,
        threshold=threshold,
        exclude_role_specific=exclude_role_specific,
    ) as span:
        bind = session.get_bind()
        dialect_name = bind.dialect.name if bind is not None else "sqlite"

        base_filters = [LearnedQaVector.candidate_id == cid]
        if exclude_role_specific:
            base_filters.append(~LearnedQaVector.category.startswith("ROLE_SPECIFIC"))

        merged_by_id: dict[int, tuple[LearnedQaVector, float]] = {}

        if query_embedding:
            vec_filters = [*base_filters, LearnedQaVector.embedding.is_not(None)]
            if dialect_name == "postgresql":
                distance_expr = LearnedQaVector.embedding.cosine_distance(query_embedding)
                stmt = (
                    select(LearnedQaVector, (1.0 - distance_expr).label("similarity"))
                    .where(*vec_filters)
                    .order_by(distance_expr.asc())
                    .limit(max(limit * 3, limit))
                )
                rows = (await session.execute(stmt)).all()
                for row in rows:
                    if row[1] is not None and float(row[1]) >= threshold:
                        merged_by_id[row[0].id] = (row[0], float(row[1]))
            else:
                result = await session.execute(select(LearnedQaVector).where(*vec_filters))
                for record in result.scalars().all():
                    if not record.embedding:
                        continue
                    sim = cosine_similarity(record.embedding, query_embedding)
                    if sim >= threshold:
                        merged_by_id[record.id] = (record, sim)

        if cleaned_query_label:
            query_hash = compute_label_hash(cleaned_query_label)
            norm_query = normalize_label_loose(cleaned_query_label)
            query_tokens = set(norm_query.split()) if norm_query else set()

            all_res = await session.execute(select(LearnedQaVector).where(*base_filters))
            for record in all_res.scalars().all():
                norm_rec = normalize_label_loose(record.label_text)
                fallback_score = 0.0

                if record.normalized_label_hash == query_hash or (
                    norm_query and norm_rec == norm_query
                ):
                    fallback_score = 1.0
                elif norm_query and norm_rec:
                    seq_ratio = SequenceMatcher(None, norm_query, norm_rec).ratio()
                    rec_tokens = set(norm_rec.split())
                    union_len = len(query_tokens | rec_tokens)
                    jaccard = (
                        len(query_tokens & rec_tokens) / union_len if union_len > 0 else 0.0
                    )
                    fuzzy_score = max(seq_ratio, jaccard)
                    if fuzzy_score >= 0.82:
                        fallback_score = max(0.90, fuzzy_score)

                if fallback_score >= threshold:
                    prev = merged_by_id.get(record.id)
                    if prev is None or fallback_score > prev[1]:
                        merged_by_id[record.id] = (record, fallback_score)

        scored = sorted(merged_by_id.values(), key=lambda pair: pair[1], reverse=True)
        matches = scored[:limit]
        if span is not None:
            span.set_attribute("hit_count", len(matches))
        return matches


async def search_learned_qa_vectors(
    session: AsyncSession,
    candidate_id: str,
    query_embedding: list[float],
    threshold: float = 0.86,
    limit: int = 1,
) -> list[tuple[LearnedQaVector, float]]:
    """Tenant-scoped pgvector search over reusable learned_qa_vectors (excludes ROLE_SPECIFIC)."""
    return await search_learned_qa(
        session,
        candidate_id=candidate_id,
        query_embedding=query_embedding,
        threshold=threshold,
        limit=limit,
        exclude_role_specific=True,
    )


async def search_resume_chunks(
    session: AsyncSession,
    candidate_id: str,
    query_embedding: list[float],
    top_k: int = 3,
    *,
    vault_only: bool = False,
) -> list[tuple[ResumeSemanticChunk, float]]:
    """Tenant-scoped Top-K semantic search over resume_semantic_chunks."""
    cid = _require_candidate_id(candidate_id)
    if not query_embedding or top_k <= 0:
        return []

    with _safe_span(
        "db.search_resume_chunks",
        candidate_id=cid,
        top_k=top_k,
        vault_only=vault_only,
    ) as span:
        bind = session.get_bind()
        dialect_name = bind.dialect.name if bind is not None else "sqlite"

        vault_prefix = f"{cid}:vault_%"
        filters = [
            ResumeSemanticChunk.candidate_id == cid,
            ResumeSemanticChunk.embedding.is_not(None),
        ]
        if vault_only:
            filters.append(ResumeSemanticChunk.chunk_id.like(vault_prefix))

        if dialect_name == "postgresql":
            distance_expr = ResumeSemanticChunk.embedding.cosine_distance(query_embedding)
            stmt = (
                select(ResumeSemanticChunk, (1.0 - distance_expr).label("similarity"))
                .where(*filters)
                .order_by(distance_expr.asc())
                .limit(top_k)
            )
            rows = (await session.execute(stmt)).all()
            matches = [(row[0], float(row[1])) for row in rows if row[1] is not None]
            if span is not None:
                span.set_attribute("hit_count", len(matches))
            return matches

        result = await session.execute(select(ResumeSemanticChunk).where(*filters))
        scored: list[tuple[ResumeSemanticChunk, float]] = []
        for chunk in result.scalars().all():
            if not chunk.embedding:
                continue
            sim = cosine_similarity(chunk.embedding, query_embedding)
            scored.append((chunk, sim))

        scored.sort(key=lambda pair: pair[1], reverse=True)
        matches = scored[:top_k]
        if span is not None:
            span.set_attribute("hit_count", len(matches))
        return matches


async def get_verified_domain_mapping(
    session: AsyncSession,
    hostname: str,
    normalized_label_hash: str,
) -> AtsDomainMapping | None:
    """Return a shared ATS domain mapping ONLY when is_verified is True."""
    result = await session.execute(
        select(AtsDomainMapping).where(
            AtsDomainMapping.hostname == hostname,
            AtsDomainMapping.normalized_label_hash == normalized_label_hash,
            AtsDomainMapping.is_verified.is_(True),
        )
    )
    return result.scalar_one_or_none()


async def delete_candidate_all_data(
    session: AsyncSession,
    candidate_id: str,
) -> bool:
    """Delete candidate and cascade-remove all owned experiences, educations, chunks, and Q&A."""
    cid = _require_candidate_id(candidate_id)
    result = await session.execute(
        delete(Candidate).where(Candidate.candidate_id == cid)
    )
    await session.commit()
    return (result.rowcount or 0) > 0
