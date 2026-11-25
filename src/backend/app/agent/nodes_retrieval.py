from __future__ import annotations

from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession

from app.agent.state import (
    FieldDescriptor,
    HireLoopGraphState,
    ResolvedFieldDraft,
    RetrievedChunk,
)
from app.core.config import get_settings
from app.db.models import Candidate
from app.db.repository import (
    get_candidate_bundle,
    get_verified_domain_mapping,
    search_learned_qa,
    search_resume_chunks,
)
from app.services.cache import CacheService
from app.services.embeddings import EmbeddingService, compute_label_hash
from app.services.guardrails import (
    canonical_evidence_id,
    is_blocked_legal_or_sensitive,
    sanitize_field_descriptor,
)

DIRECT_CANDIDATE_COLUMNS = frozenset(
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
    }
)

SAFE_SUMMARY_ATTRIBUTES = (
    "expected_ctc",
    "current_ctc",
    "notice_period_days",
    "requires_visa_sponsorship",
    "willing_to_relocate",
)


def _format_profile_value(value: Any) -> str | None:
    if value is None:
        return None
    if isinstance(value, bool):
        return "Yes" if value else "No"
    if isinstance(value, float):
        return f"{value:g}"
    text = str(value).strip()
    return text if text else None


def _resolve_candidate_schema_key(
    candidate: Candidate,
    internal_schema_key: str,
) -> str | None:
    key = internal_schema_key.strip()
    if not key:
        return None

    if key == "full_name":
        parts = [
            p
            for p in (candidate.first_name, candidate.middle_name, candidate.last_name)
            if p
        ]
        return " ".join(parts) or None

    if key.startswith("attributes_jsonb."):
        attr_key = key.split(".", 1)[1]
        return _format_profile_value((candidate.attributes_jsonb or {}).get(attr_key))

    if key in DIRECT_CANDIDATE_COLUMNS:
        return _format_profile_value(getattr(candidate, key, None))

    attrs = candidate.attributes_jsonb or {}
    if key in attrs:
        return _format_profile_value(attrs.get(key))

    return None


def _build_safe_candidate_summary(candidate: Candidate | None) -> dict[str, Any]:
    """Build minimal non-secret structured facts for optional Tier-3 LLM grounding."""
    if candidate is None:
        return {}

    summary: dict[str, Any] = {}
    if candidate.total_experience_years and candidate.total_experience_years > 0:
        summary["total_experience_years"] = candidate.total_experience_years
    if candidate.city:
        summary["city"] = candidate.city
    if candidate.country:
        summary["country"] = candidate.country

    attrs = candidate.attributes_jsonb or {}
    for attr_key in SAFE_SUMMARY_ATTRIBUTES:
        if attr_key in attrs and attrs[attr_key] is not None:
            summary[attr_key] = attrs[attr_key]

    return summary


async def node_1_domain_cache_and_profile(
    state: HireLoopGraphState,
    *,
    session: AsyncSession,
    cache: CacheService,
) -> dict[str, Any]:
    """Node 1: Guardrail #5 sanitize + Guardrail #4 block + verified domain cache lookup."""
    candidate_id = state["candidate_id"]
    portal_domain = state["portal_domain"].strip().lower()
    raw_fields = state.get("fields", [])

    sanitized_fields = [sanitize_field_descriptor(f) for f in raw_fields]
    resolved: dict[str, ResolvedFieldDraft] = dict(state.get("resolved_fields", {}))
    unresolved: list[FieldDescriptor] = []
    trace = [*state.get("node_trace", []), "node_1_domain_cache_and_profile"]

    bundle = await get_candidate_bundle(session, candidate_id)
    candidate: Candidate | None = bundle["candidate"] if bundle is not None else None
    candidate_summary = _build_safe_candidate_summary(candidate)

    for field in sanitized_fields:
        if field.field_uid in resolved:
            continue

        # Guardrail #4: Hard-block legal/sensitive fields before any vector/LLM tier
        if is_blocked_legal_or_sensitive(
            field.label_text,
            field.automation_id,
            field.field_type,
        ):
            resolved[field.field_uid] = ResolvedFieldDraft(
                field_uid=field.field_uid,
                proposed_value=None,
                confidence_score=0.0,
                action="NEEDS_USER_INPUT",
                tier_used="GUARDRAIL_BLOCK",
                supporting_evidence_id=None,
            )
            continue

        label_hash = compute_label_hash(field.label_text)
        cache_key = f"ats_map:{portal_domain}:{label_hash}"

        internal_schema_key: str | None = None
        cached_entry = await cache.get_json(cache_key)
        if cached_entry and cached_entry.get("is_verified") is True:
            raw_key = cached_entry.get("internal_schema_key")
            if isinstance(raw_key, str) and raw_key.strip():
                internal_schema_key = raw_key.strip()
        else:
            mapping = await get_verified_domain_mapping(
                session,
                hostname=portal_domain,
                normalized_label_hash=label_hash,
            )
            if mapping is not None and mapping.is_verified:
                internal_schema_key = mapping.internal_schema_key
                await cache.set_json(
                    cache_key,
                    {
                        "internal_schema_key": mapping.internal_schema_key,
                        "is_verified": True,
                    },
                    ttl_seconds=3600,
                )

        if internal_schema_key and candidate is not None:
            resolved_value = _resolve_candidate_schema_key(candidate, internal_schema_key)
            if resolved_value:
                resolved[field.field_uid] = ResolvedFieldDraft(
                    field_uid=field.field_uid,
                    proposed_value=resolved_value,
                    confidence_score=0.95,
                    action="AUTO_FILL",
                    tier_used="TIER_1_CACHE",
                    supporting_evidence_id="candidate_profile",
                )
                continue

        unresolved.append(field)

    return {
        "fields": sanitized_fields,
        "resolved_fields": resolved,
        "unresolved_fields": unresolved,
        "candidate_summary": candidate_summary,
        "node_trace": trace,
    }


async def node_2_vector_qa_and_resume_rag(
    state: HireLoopGraphState,
    *,
    session: AsyncSession,
    embedding_service: EmbeddingService,
) -> dict[str, Any]:
    """Node 2: Tenant-scoped vector Q&A memory lookup + Top-K resume RAG retrieval."""
    candidate_id = state["candidate_id"]
    portal_domain = state["portal_domain"].strip().lower()
    remaining_fields = state.get("unresolved_fields", [])

    resolved: dict[str, ResolvedFieldDraft] = dict(state.get("resolved_fields", {}))
    retrieved_by_field: dict[str, list[RetrievedChunk]] = dict(
        state.get("retrieved_chunks_by_field", {})
    )
    allowed_evidence: dict[str, set[str]] = {
        uid: set(ids)
        for uid, ids in state.get("allowed_evidence_ids_by_field", {}).items()
    }
    has_profile_summary = bool(state.get("candidate_summary"))
    trace = [*state.get("node_trace", []), "node_2_vector_qa_and_resume_rag"]

    if not remaining_fields:
        return {
            "resolved_fields": resolved,
            "unresolved_fields": [],
            "retrieved_chunks_by_field": retrieved_by_field,
            "allowed_evidence_ids_by_field": allowed_evidence,
            "node_trace": trace,
        }

    settings = get_settings()
    qa_threshold = settings.qa_similarity_threshold
    top_k = settings.top_k_resume_chunks

    query_vectors, _ = await embedding_service.embed_texts(
        [field.label_text for field in remaining_fields]
    )

    still_unresolved: list[FieldDescriptor] = []

    for field, query_vec in zip(remaining_fields, query_vectors, strict=True):
        qa_matches = await search_learned_qa(
            session,
            candidate_id=candidate_id,
            query_embedding=query_vec,
            threshold=qa_threshold,
            limit=3,
        )

        if qa_matches:
            best_qa, sim = qa_matches[0]
            if best_qa.category == "ROLE_SPECIFIC_ESSAY":
                capped_score = (
                    0.68
                    if best_qa.portal_domain.strip().lower() != portal_domain
                    else min(0.78, round(sim, 4))
                )
                resolved[field.field_uid] = ResolvedFieldDraft(
                    field_uid=field.field_uid,
                    proposed_value=best_qa.answer_value,
                    confidence_score=capped_score,
                    action="GHOST_TEXT",
                    tier_used="TIER_2_VECTOR",
                    supporting_evidence_id=f"learned_qa_{best_qa.id}",
                )
                continue

            resolved[field.field_uid] = ResolvedFieldDraft(
                field_uid=field.field_uid,
                proposed_value=best_qa.answer_value,
                confidence_score=round(min(1.0, sim), 4),
                action="AUTO_FILL",
                tier_used="TIER_2_VECTOR",
                supporting_evidence_id=f"learned_qa_{best_qa.id}",
            )
            continue

        # Still unresolved -> retrieve Top-K grounded resume chunks & build allowed evidence set
        still_unresolved.append(field)
        chunk_matches = await search_resume_chunks(
            session,
            candidate_id=candidate_id,
            query_embedding=query_vec,
            top_k=top_k,
        )

        retrieved_chunks: list[RetrievedChunk] = []
        evidence_ids: set[str] = set()
        if has_profile_summary:
            evidence_ids.add("candidate_profile")

        for chunk, sim in chunk_matches:
            retrieved_chunks.append(
                RetrievedChunk(
                    chunk_id=chunk.chunk_id,
                    source_section=chunk.source_section,
                    content_text=chunk.content_text,
                    similarity=round(sim, 4),
                )
            )
            evidence_ids.add(chunk.chunk_id)
            evidence_ids.add(canonical_evidence_id(chunk.chunk_id))

        retrieved_by_field[field.field_uid] = retrieved_chunks
        allowed_evidence[field.field_uid] = evidence_ids

    return {
        "resolved_fields": resolved,
        "unresolved_fields": still_unresolved,
        "retrieved_chunks_by_field": retrieved_by_field,
        "allowed_evidence_ids_by_field": allowed_evidence,
        "node_trace": trace,
    }
