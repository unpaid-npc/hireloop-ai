from __future__ import annotations

import re
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.agent.state import (
    FieldDescriptor,
    HireLoopGraphState,
    ResolvedFieldDraft,
    RetrievedChunk,
)
from app.core.config import get_settings
from app.db.models import Candidate, CandidateFact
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
    sanitize_dom_text,
    sanitize_field_descriptor,
)
from app.services.vault_rag import ensure_vault_documents_indexed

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

SAFE_PROFILE_CONTEXT_SCALARS = (
    "total_experience_years",
    "city",
    "state",
    "country",
    "current_company",
    "current_title",
    "expected_ctc",
    "current_ctc",
    "notice_period_days",
    "requires_visa_sponsorship",
    "willing_to_relocate",
    "work_mode_preference",
    "work_authorization",
    "skills",
)

_QA_DATE_VALUE_RE = re.compile(
    r"^(?:\d{1,2}\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\s+\d{2,4}"
    r"|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\s+\d{1,2},?\s+\d{2,4}"
    r"|\d{4}[-/]\d{1,2}[-/]\d{1,2}|\d{1,2}[-/]\d{1,2}[-/]\d{2,4}|\d{1,2}[-/]\d{4})$",
    re.IGNORECASE,
)
_QA_DATE_FIELD_RE = re.compile(
    r"\b(?:date|dob|birth|born|start|end|graduat|availab|join|when|month|year|day|timeline|from|to)\b",
    re.IGNORECASE,
)
_QA_EMAIL_VALUE_RE = re.compile(r"^[^\s@]+@[^\s@]+\.[^\s@]+$")
_QA_EMAIL_FIELD_RE = re.compile(r"\b(?:e-?mail|mail|contact|user\s*name|login)\b", re.IGNORECASE)
_QA_URL_VALUE_RE = re.compile(r"^https?://\S+$", re.IGNORECASE)
_QA_URL_FIELD_RE = re.compile(
    r"\b(?:url|link|website|site|portfolio|linkedin|github|profile|blog|homepage|social)\b",
    re.IGNORECASE,
)


def _is_qa_answer_compatible(field: FieldDescriptor, answer_value: str) -> bool:
    """Prevent cross-type Tier-2 Q&A recall leaks (e.g. a date onto a Subjects field)."""
    val = (answer_value or "").strip()
    if not val:
        return False

    field_type = (field.field_type or "text").strip().lower()
    descriptor = f"{field.label_text} {field.automation_id}".strip()

    if (
        _QA_DATE_VALUE_RE.fullmatch(val)
        and field_type != "date"
        and not _QA_DATE_FIELD_RE.search(descriptor)
    ):
        return False

    if (
        _QA_EMAIL_VALUE_RE.fullmatch(val)
        and field_type != "email"
        and not _QA_EMAIL_FIELD_RE.search(descriptor)
    ):
        return False

    return not (
        _QA_URL_VALUE_RE.fullmatch(val)
        and field_type != "url"
        and not _QA_URL_FIELD_RE.search(descriptor)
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
    use_learned_qa = bool(state.get("use_learned_qa", True))

    sanitized_fields = [sanitize_field_descriptor(f) for f in raw_fields]
    resolved: dict[str, ResolvedFieldDraft] = dict(state.get("resolved_fields", {}))
    unresolved: list[FieldDescriptor] = []
    trace = [*state.get("node_trace", []), "node_1_domain_cache_and_profile"]

    candidate: Candidate | None = None
    candidate_summary: dict[str, Any] = {}
    if use_learned_qa:
        bundle = await get_candidate_bundle(session, candidate_id)
        candidate = bundle["candidate"] if bundle is not None else None
        candidate_summary = _build_safe_candidate_summary(candidate)

    # Merge sanitized non-sensitive client profile_context when Vault/DB lacks fields
    raw_profile_ctx = state.get("profile_context")
    sanitized_profile_ctx: dict[str, Any] = {}
    if isinstance(raw_profile_ctx, dict) and raw_profile_ctx:
        for key in SAFE_PROFILE_CONTEXT_SCALARS:
            if key not in raw_profile_ctx or raw_profile_ctx[key] is None:
                continue
            val = raw_profile_ctx[key]
            if is_blocked_legal_or_sensitive(key, key, "text"):
                continue
            if isinstance(val, (int, float, bool)):
                sanitized_profile_ctx[key] = val
                if key not in candidate_summary:
                    candidate_summary[key] = val
            elif isinstance(val, str):
                clean_str = sanitize_dom_text(val, max_len=240)
                if clean_str:
                    sanitized_profile_ctx[key] = clean_str
                    if key not in candidate_summary:
                        candidate_summary[key] = clean_str
            elif isinstance(val, list) and key == "skills":
                clean_list = [
                    sanitize_dom_text(str(item), max_len=60)
                    for item in val[:25]
                    if str(item).strip()
                ]
                if clean_list:
                    sanitized_profile_ctx[key] = clean_list
                    if key not in candidate_summary:
                        candidate_summary[key] = clean_list

        raw_exps = raw_profile_ctx.get("work_experiences")
        if isinstance(raw_exps, list):
            clean_exps: list[dict[str, Any]] = []
            for exp in raw_exps[:6]:
                if not isinstance(exp, dict):
                    continue
                company = sanitize_dom_text(str(exp.get("company_name") or ""), max_len=100)
                title = sanitize_dom_text(str(exp.get("job_title") or ""), max_len=100)
                summary = sanitize_dom_text(str(exp.get("summary_text") or ""), max_len=500)
                start_date = sanitize_dom_text(str(exp.get("start_date") or ""), max_len=32)
                end_date = sanitize_dom_text(str(exp.get("end_date") or ""), max_len=32)
                if company or title or summary:
                    clean_exps.append(
                        {
                            "company_name": company,
                            "job_title": title,
                            "start_date": start_date,
                            "end_date": end_date,
                            "summary_text": summary,
                        }
                    )
            if clean_exps:
                sanitized_profile_ctx["work_experiences"] = clean_exps

        raw_summary_text = raw_profile_ctx.get("summary_text")
        if isinstance(raw_summary_text, str) and raw_summary_text.strip():
            sanitized_profile_ctx["summary_text"] = sanitize_dom_text(
                raw_summary_text, max_len=600
            )

    # Load all explicitly approved Document Vault facts for grounded Tier 3 synthesis
    facts_res = await session.execute(
        select(CandidateFact)
        .where(
            CandidateFact.candidate_id == candidate_id,
            CandidateFact.approval_status == "approved",
        )
        .order_by(CandidateFact.updated_at.desc())
    )
    approved_facts: list[dict[str, Any]] = []
    for fact in facts_res.scalars().all():
        if is_blocked_legal_or_sensitive(fact.fact_label, fact.fact_key, "text"):
            continue
        approved_facts.append(
            {
                "fact_id": fact.fact_id,
                "fact_key": fact.fact_key,
                "fact_label": fact.fact_label,
                "fact_value": fact.fact_value,
                "source_filename": fact.source_filename,
            }
        )

    raw_page_ctx = state.get("page_context") or {}
    sanitized_page_ctx = {
        "job_title": sanitize_dom_text(str(raw_page_ctx.get("job_title", "")), max_len=160),
        "company_name": sanitize_dom_text(str(raw_page_ctx.get("company_name", "")), max_len=120),
        "job_description_excerpt": sanitize_dom_text(
            str(raw_page_ctx.get("job_description_excerpt", "")),
            max_len=1200,
        ),
    }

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

        if use_learned_qa and candidate is not None:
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

            if internal_schema_key:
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
        "approved_facts": approved_facts,
        "page_context": sanitized_page_ctx,
        "profile_context": sanitized_profile_ctx,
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
    use_learned_qa = bool(state.get("use_learned_qa", True))

    resolved: dict[str, ResolvedFieldDraft] = dict(state.get("resolved_fields", {}))
    retrieved_by_field: dict[str, list[RetrievedChunk]] = dict(
        state.get("retrieved_chunks_by_field", {})
    )
    allowed_evidence: dict[str, set[str]] = {
        uid: set(ids)
        for uid, ids in state.get("allowed_evidence_ids_by_field", {}).items()
    }
    has_profile_summary = bool(state.get("candidate_summary"))
    approved_facts = list(state.get("approved_facts", []))
    profile_ctx = state.get("profile_context") or {}
    trace = [*state.get("node_trace", []), "node_2_vector_qa_and_resume_rag"]

    if not remaining_fields:
        return {
            "resolved_fields": resolved,
            "unresolved_fields": [],
            "retrieved_chunks_by_field": retrieved_by_field,
            "allowed_evidence_ids_by_field": allowed_evidence,
            "node_trace": trace,
        }

    # On-demand safeguard: ensure any previously uploaded Vault documents are indexed in RAG
    await ensure_vault_documents_indexed(
        session,
        embedding_service,
        candidate_id=candidate_id,
    )

    settings = get_settings()
    qa_threshold = min(settings.qa_similarity_threshold, 0.82)
    top_k = settings.top_k_resume_chunks

    query_vectors, _ = await embedding_service.embed_texts(
        [field.label_text for field in remaining_fields]
    )

    # Build grounded fallback chunks from active profile_context when Vault/DB has 0 chunks
    profile_fallback_chunks: list[RetrievedChunk] = []
    if isinstance(profile_ctx, dict) and profile_ctx:
        raw_exps = profile_ctx.get("work_experiences")
        if isinstance(raw_exps, list):
            for idx, exp in enumerate(raw_exps, start=1):
                if not isinstance(exp, dict):
                    continue
                parts = [
                    p
                    for p in (
                        f"Role: {exp.get('job_title', '')}".strip()
                        if exp.get("job_title")
                        else "",
                        f"at {exp.get('company_name', '')}".strip()
                        if exp.get("company_name")
                        else "",
                        f"({exp.get('start_date', '')} - {exp.get('end_date', '')})".strip()
                        if exp.get("start_date") or exp.get("end_date")
                        else "",
                        str(exp.get("summary_text") or "").strip(),
                    )
                    if p
                ]
                content = " | ".join(parts).strip()
                if content:
                    profile_fallback_chunks.append(
                        RetrievedChunk(
                            chunk_id=f"profile_exp_{idx:02d}",
                            source_section="work_experience",
                            content_text=content,
                            similarity=0.85,
                        )
                    )
        summary_txt = str(profile_ctx.get("summary_text") or "").strip()
        if summary_txt:
            profile_fallback_chunks.append(
                RetrievedChunk(
                    chunk_id="profile_summary_01",
                    source_section="summary",
                    content_text=summary_txt,
                    similarity=0.82,
                )
            )

    still_unresolved: list[FieldDescriptor] = []

    for field, query_vec in zip(remaining_fields, query_vectors, strict=True):
        if use_learned_qa:
            qa_matches = await search_learned_qa(
                session,
                candidate_id=candidate_id,
                query_embedding=query_vec,
                threshold=qa_threshold,
                limit=3,
                query_label=field.label_text,
            )

            compatible_matches = [
                (qa, sim)
                for qa, sim in qa_matches
                if _is_qa_answer_compatible(field, qa.answer_value)
            ]

            if compatible_matches:
                # Prefer a same-domain match if multiple learned Q&As meet threshold
                same_domain_matches = [
                    (qa, sim)
                    for qa, sim in compatible_matches
                    if (qa.portal_domain or "").strip().lower() == portal_domain
                ]
                best_qa, sim = (
                    same_domain_matches[0] if same_domain_matches else compatible_matches[0]
                )
                is_same_domain = (best_qa.portal_domain or "").strip().lower() == portal_domain

                # Cross-domain essay recalls stay strictly capped to Ghost-Text (0.50-0.79).
                # Same-domain learned answers (short or paragraph) auto-fill at high confidence.
                if best_qa.category == "ROLE_SPECIFIC_ESSAY" and not is_same_domain:
                    resolved[field.field_uid] = ResolvedFieldDraft(
                        field_uid=field.field_uid,
                        proposed_value=best_qa.answer_value,
                        confidence_score=0.68,
                        action="GHOST_TEXT",
                        tier_used="TIER_2_VECTOR",
                        supporting_evidence_id=f"learned_qa_{best_qa.id}",
                    )
                    continue

                effective_confidence = round(min(1.0, max(0.90, sim)), 4)
                resolved[field.field_uid] = ResolvedFieldDraft(
                    field_uid=field.field_uid,
                    proposed_value=best_qa.answer_value,
                    confidence_score=effective_confidence,
                    action="AUTO_FILL",
                    tier_used="TIER_2_VECTOR",
                    supporting_evidence_id=f"learned_qa_{best_qa.id}",
                )
                continue

        # Still unresolved -> retrieve Top-K grounded resume/Vault chunks & build allowed evidence set
        still_unresolved.append(field)
        chunk_matches = await search_resume_chunks(
            session,
            candidate_id=candidate_id,
            query_embedding=query_vec,
            top_k=top_k,
            vault_only=not use_learned_qa,
        )

        retrieved_chunks: list[RetrievedChunk] = []
        evidence_ids: set[str] = set()
        if has_profile_summary or approved_facts:
            evidence_ids.add("candidate_profile")
        for fact in approved_facts:
            fid = str(fact.get("fact_id") or "").strip()
            if fid:
                evidence_ids.add(fid)
                evidence_ids.add(f"fact_{fid}")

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

        if not retrieved_chunks and profile_fallback_chunks:
            for pchunk in profile_fallback_chunks[:top_k]:
                retrieved_chunks.append(pchunk)
                evidence_ids.add(pchunk.chunk_id)
                evidence_ids.add(canonical_evidence_id(pchunk.chunk_id))

        retrieved_by_field[field.field_uid] = retrieved_chunks
        allowed_evidence[field.field_uid] = evidence_ids

    return {
        "resolved_fields": resolved,
        "unresolved_fields": still_unresolved,
        "retrieved_chunks_by_field": retrieved_by_field,
        "allowed_evidence_ids_by_field": allowed_evidence,
        "node_trace": trace,
    }
