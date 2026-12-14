from __future__ import annotations

from datetime import UTC, datetime
from typing import Any, Literal

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm.attributes import flag_modified

from app.agent.self_learning.pre_admission import (
    ALLOWED_CORE_ATTRIBUTES_KEYS,
    ALLOWED_CORE_PROFILE_COLUMNS,
)
from app.db.models import Candidate, LearnedQaVector
from app.services.embeddings import compute_label_hash, cosine_similarity


def _require_candidate_id(candidate_id: str) -> str:
    cleaned = (candidate_id or "").strip()
    if not cleaned:
        raise ValueError("candidate_id is required for tenant-scoped database queries")
    return cleaned


async def update_candidate_core_profile(
    db: AsyncSession,
    candidate_id: str,
    key: str,
    value: str,
) -> Literal["UPDATE", "NOOP", "REJECT"]:
    """Update an allowlisted Candidate column or attributes_jsonb key scoped strictly to candidate_id."""
    cid = _require_candidate_id(candidate_id)
    clean_key = (key or "").strip()
    clean_value = (value or "").strip()

    is_direct_column = clean_key in ALLOWED_CORE_PROFILE_COLUMNS
    is_attribute_key = clean_key in ALLOWED_CORE_ATTRIBUTES_KEYS
    if not (is_direct_column or is_attribute_key) or not clean_value:
        return "REJECT"

    result = await db.execute(
        select(Candidate).where(Candidate.candidate_id == cid)
    )
    candidate = result.scalar_one_or_none()
    if candidate is None:
        return "REJECT"

    if is_direct_column:
        current = getattr(candidate, clean_key, None)
        current_str = str(current).strip() if current is not None else ""
        if current_str == clean_value:
            return "NOOP"

        setattr(candidate, clean_key, clean_value)
        candidate.updated_at = datetime.now(UTC)
        await db.flush()
        return "UPDATE"

    existing_attrs = dict(candidate.attributes_jsonb or {})
    current_attr = existing_attrs.get(clean_key)
    current_attr_str = str(current_attr).strip() if current_attr is not None else ""
    if current_attr_str == clean_value:
        return "NOOP"

    existing_attrs[clean_key] = clean_value
    candidate.attributes_jsonb = existing_attrs
    flag_modified(candidate, "attributes_jsonb")
    candidate.updated_at = datetime.now(UTC)
    await db.flush()
    return "UPDATE"


async def find_similar_learned_qa(
    db: AsyncSession,
    candidate_id: str,
    query_embedding: list[float],
    similarity_threshold: float = 0.92,
    scope: str | None = None,
) -> tuple[Any, float] | None:
    """Find the closest learned_qa_vectors row for candidate_id meeting similarity_threshold."""
    cid = _require_candidate_id(candidate_id)
    if not query_embedding:
        return None

    filters = [
        LearnedQaVector.candidate_id == cid,
        LearnedQaVector.embedding.is_not(None),
    ]
    if scope is not None:
        filters.append(LearnedQaVector.category == scope)

    bind = db.get_bind()
    dialect_name = bind.dialect.name if bind is not None else "sqlite"

    if dialect_name == "postgresql":
        distance_expr = LearnedQaVector.embedding.cosine_distance(query_embedding)
        stmt = (
            select(LearnedQaVector, (1.0 - distance_expr).label("similarity"))
            .where(*filters)
            .order_by(distance_expr.asc())
            .limit(1)
        )
        row = (await db.execute(stmt)).first()
        if row is None or row[1] is None:
            return None
        similarity = float(row[1])
        if similarity >= similarity_threshold:
            return (row[0], similarity)
        return None

    result = await db.execute(select(LearnedQaVector).where(*filters))
    best_row: LearnedQaVector | None = None
    best_sim = -1.0
    for record in result.scalars().all():
        if not record.embedding:
            continue
        sim = cosine_similarity(record.embedding, query_embedding)
        if sim > best_sim:
            best_sim = sim
            best_row = record

    if best_row is not None and best_sim >= similarity_threshold:
        return (best_row, best_sim)
    return None


async def upsert_learned_qa(
    db: AsyncSession,
    candidate_id: str,
    question_label: str,
    answer_text: str,
    embedding: list[float],
    scope: str,
    existing_row: Any | None = None,
    source_portal: str | None = None,
    field_type: str = "text",
) -> Literal["ADD", "UPDATE", "NOOP"]:
    """Insert or update a learned_qa_vectors row strictly scoped to candidate_id."""
    cid = _require_candidate_id(candidate_id)
    clean_label = question_label.strip()[:300]
    clean_answer = answer_text.strip()
    clean_scope = scope.strip()[:32]
    clean_portal = (source_portal or "unknown").strip()[:255] or "unknown"
    clean_field_type = (field_type or "text").strip().lower()[:32] or "text"

    if existing_row is not None:
        if getattr(existing_row, "candidate_id", None) != cid:
            raise ValueError("Cannot update learned_qa_vectors row belonging to another candidate")

        existing_answer = (getattr(existing_row, "answer_value", "") or "").strip()
        existing_scope = (getattr(existing_row, "category", "") or "").strip()
        if existing_answer == clean_answer and existing_scope == clean_scope:
            return "NOOP"

        existing_row.answer_value = clean_answer
        existing_row.embedding = embedding
        existing_row.category = clean_scope
        existing_row.updated_at = datetime.now(UTC)
        if source_portal is not None:
            existing_row.portal_domain = clean_portal
        await db.flush()
        return "UPDATE"

    record = LearnedQaVector(
        candidate_id=cid,
        portal_domain=clean_portal,
        label_text=clean_label,
        normalized_label_hash=compute_label_hash(clean_label),
        field_type=clean_field_type,
        answer_value=clean_answer,
        category=clean_scope,
        embedding=embedding,
    )
    db.add(record)
    await db.flush()
    return "ADD"
