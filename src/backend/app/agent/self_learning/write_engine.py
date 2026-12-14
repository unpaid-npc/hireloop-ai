from __future__ import annotations

import asyncio
import inspect
from contextlib import AbstractContextManager, nullcontext
from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession

from app.agent.self_learning.pre_admission import (
    ALLOWED_CORE_ATTRIBUTES_KEYS,
    ALLOWED_CORE_PROFILE_COLUMNS,
)
from app.core.config import get_settings
from app.db.learning_repo import (
    find_similar_learned_qa,
    update_candidate_core_profile,
    upsert_learned_qa,
)
from app.schemas.learning import (
    EditClassificationItem,
    MemoryWriteResult,
    SanitizedEdit,
)
from app.services.cache import CacheService, normalize_label_hash

try:
    import logfire
except ImportError:  # pragma: no cover - optional runtime fallback
    logfire = None  # type: ignore[assignment]

ALL_ALLOWED_CORE_KEYS: frozenset[str] = (
    ALLOWED_CORE_PROFILE_COLUMNS | ALLOWED_CORE_ATTRIBUTES_KEYS
)

DB_SCOPE_REUSABLE = "REUSABLE"
DB_SCOPE_ROLE_SPECIFIC = "ROLE_SPECIFIC"

SUPERSEDED_BATCH_REASON = "Superseded by later edit in same batch"


def _safe_span(name: str, **attrs: Any) -> AbstractContextManager[Any]:
    if logfire is None:
        return nullcontext()
    return logfire.span(name, **attrs)


async def _batch_embed_labels(
    embedder: Any,
    labels: list[str],
) -> list[list[float]]:
    """Batch-embed question labels in ONE non-blocking call.

    Supports both synchronous ``embed_texts(labels) -> list[list[float]]`` (offloaded
    via ``asyncio.to_thread``) and async ``EmbeddingService.embed_texts(labels)``
    returning ``(vectors, engine)``.
    """
    embed_fn = embedder.embed_texts
    if inspect.iscoroutinefunction(embed_fn):
        result = await embed_fn(labels)
    else:
        result = await asyncio.to_thread(embed_fn, labels)
        if inspect.isawaitable(result):
            result = await result

    if isinstance(result, tuple) and len(result) == 2:
        vectors, _engine = result
        return list(vectors)
    return list(result)


def _default_classification(field_uid: str) -> EditClassificationItem:
    return EditClassificationItem(
        field_uid=field_uid,
        bucket="ROLE_SPECIFIC",
        core_profile_key=None,
        confidence=0.0,
        reason="Missing classification defaulted to ROLE_SPECIFIC",
    )


async def execute_memory_writes(
    db: AsyncSession,
    embedder: Any,
    cache: CacheService,
    candidate_id: str,
    portal_domain: str,
    accepted_edits: list[SanitizedEdit],
    classifications: list[EditClassificationItem],
) -> list[MemoryWriteResult]:
    """Execute deterministic ADD/UPDATE/NOOP/REJECT memory writes with cache coherency."""
    if not accepted_edits:
        return []

    settings = get_settings()
    normalized_portal = (portal_domain or "").strip().lower()
    dedup_threshold = settings.QA_DEDUP_SIMILARITY_THRESHOLD

    class_by_uid: dict[str, EditClassificationItem] = {
        item.field_uid: item for item in classifications
    }
    paired: list[tuple[int, SanitizedEdit, EditClassificationItem]] = [
        (
            idx,
            edit,
            class_by_uid.get(edit.field_uid) or _default_classification(edit.field_uid),
        )
        for idx, edit in enumerate(accepted_edits)
    ]

    results_by_index: dict[int, MemoryWriteResult] = {}
    add_count = 0
    update_count = 0
    noop_count = 0
    reject_count = 0
    cache_invalidations = 0

    with _safe_span(
        "self_learning_write_engine",
        candidate_id=candidate_id,
        portal_domain=normalized_portal,
        add_count=0,
        update_count=0,
        noop_count=0,
        reject_count=0,
        cache_invalidations=0,
    ) as span:
        # Step 1: Intra-batch deduplication (latest edit wins; earlier duplicates -> NOOP)
        seen_uids: set[str] = set()
        seen_core_keys: set[str] = set()
        seen_qa_labels: set[tuple[str, str]] = set()
        active_indices: set[int] = set()

        for idx, edit, classification in reversed(paired):
            is_duplicate = False
            label_hash = normalize_label_hash(edit.label)
            core_key = (
                (classification.core_profile_key or "").strip()
                if classification.bucket == "CORE_PROFILE"
                else ""
            )

            if edit.field_uid in seen_uids:
                is_duplicate = True
            elif classification.bucket == "CORE_PROFILE" and core_key:
                if core_key in seen_core_keys:
                    is_duplicate = True
            elif (classification.bucket, label_hash) in seen_qa_labels:
                is_duplicate = True

            if is_duplicate:
                target_key = (
                    core_key
                    if classification.bucket == "CORE_PROFILE" and core_key
                    else (
                        f"learned_qa_vectors:{DB_SCOPE_REUSABLE}"
                        if classification.bucket == "REUSABLE_QA"
                        else f"learned_qa_vectors:{DB_SCOPE_ROLE_SPECIFIC}"
                    )
                )
                results_by_index[idx] = MemoryWriteResult(
                    field_uid=edit.field_uid,
                    bucket=classification.bucket,
                    action="NOOP",
                    target_key=target_key,
                    reason=SUPERSEDED_BATCH_REASON,
                )
                noop_count += 1
                continue

            seen_uids.add(edit.field_uid)
            if classification.bucket == "CORE_PROFILE" and core_key:
                seen_core_keys.add(core_key)
            else:
                seen_qa_labels.add((classification.bucket, label_hash))
            active_indices.add(idx)

        core_work: list[tuple[int, SanitizedEdit, EditClassificationItem]] = []
        qa_work: list[tuple[int, SanitizedEdit, EditClassificationItem]] = []
        for idx, edit, classification in paired:
            if idx not in active_indices:
                continue
            if classification.bucket == "CORE_PROFILE":
                core_work.append((idx, edit, classification))
            else:
                qa_work.append((idx, edit, classification))

        # Step 2: Process CORE_PROFILE writes + ATS cache invalidation on UPDATE
        for idx, edit, classification in core_work:
            core_key = (classification.core_profile_key or "").strip()
            if not core_key or core_key not in ALL_ALLOWED_CORE_KEYS:
                results_by_index[idx] = MemoryWriteResult(
                    field_uid=edit.field_uid,
                    bucket="CORE_PROFILE",
                    action="REJECT",
                    target_key=core_key or None,
                    reason="Disallowed or missing core_profile_key",
                )
                reject_count += 1
                continue

            action = await update_candidate_core_profile(
                db=db,
                candidate_id=candidate_id,
                key=core_key,
                value=edit.user_final_value,
            )
            if action == "UPDATE":
                cache_key = f"ats:{normalized_portal}:{normalize_label_hash(edit.label)}"
                await cache.delete(cache_key)
                cache_invalidations += 1
                update_count += 1
                reason = "Updated core profile field"
            elif action == "NOOP":
                noop_count += 1
                reason = "Core profile value already up to date"
            else:
                reject_count += 1
                reason = "Core profile update rejected"

            results_by_index[idx] = MemoryWriteResult(
                field_uid=edit.field_uid,
                bucket="CORE_PROFILE",
                action=action,
                target_key=core_key,
                reason=reason,
            )

        # Step 3: Process REUSABLE_QA & ROLE_SPECIFIC writes with ONE batch embedding call
        if qa_work:
            labels = [edit.label for _idx, edit, _cls in qa_work]
            embeddings = await _batch_embed_labels(embedder, labels)

            for (idx, edit, classification), embedding in zip(
                qa_work,
                embeddings,
                strict=True,
            ):
                db_scope = (
                    DB_SCOPE_REUSABLE
                    if classification.bucket == "REUSABLE_QA"
                    else DB_SCOPE_ROLE_SPECIFIC
                )
                similar = await find_similar_learned_qa(
                    db=db,
                    candidate_id=candidate_id,
                    query_embedding=embedding,
                    similarity_threshold=dedup_threshold,
                    scope=db_scope,
                )

                existing_row: Any | None = None
                if similar is not None:
                    matched_row, _sim = similar
                    if db_scope == DB_SCOPE_ROLE_SPECIFIC:
                        matched_portal = (
                            getattr(matched_row, "portal_domain", "") or ""
                        ).strip().lower()
                        if matched_portal == normalized_portal:
                            existing_row = matched_row
                    else:
                        existing_row = matched_row

                action = await upsert_learned_qa(
                    db=db,
                    candidate_id=candidate_id,
                    question_label=edit.label,
                    answer_text=edit.user_final_value,
                    embedding=embedding,
                    scope=db_scope,
                    existing_row=existing_row,
                    source_portal=normalized_portal,
                    field_type=edit.field_type,
                )

                if action == "ADD":
                    add_count += 1
                    reason = "Added new learned Q&A vector"
                elif action == "UPDATE":
                    update_count += 1
                    reason = "Updated existing similar learned Q&A vector"
                else:
                    noop_count += 1
                    reason = "Matching learned Q&A vector already up to date"

                results_by_index[idx] = MemoryWriteResult(
                    field_uid=edit.field_uid,
                    bucket=classification.bucket,
                    action=action,
                    target_key=f"learned_qa_vectors:{db_scope}",
                    reason=reason,
                )

        if span is not None:
            span.set_attribute("add_count", add_count)
            span.set_attribute("update_count", update_count)
            span.set_attribute("noop_count", noop_count)
            span.set_attribute("reject_count", reject_count)
            span.set_attribute("cache_invalidations", cache_invalidations)

    return [results_by_index[idx] for idx in range(len(accepted_edits))]
