from __future__ import annotations

from contextlib import AbstractContextManager, nullcontext
from typing import Any

from langchain_core.runnables import RunnableConfig
from sqlalchemy.ext.asyncio import AsyncSession

from app.agent.field_mapping.state import FieldMappingState
from app.db.models import Candidate, Education, WorkExperience
from app.db.repository import get_candidate_bundle, get_verified_domain_mapping
from app.schemas.field_mapping import DistilledField, MappedFieldResult
from app.services.cache import CacheService, normalize_label_hash
from app.services.guardrails import is_sensitive_or_legal_field

try:
    import logfire
except ImportError:  # pragma: no cover - optional runtime fallback
    logfire = None  # type: ignore[assignment]

ATS_CACHE_TTL_SECONDS = 3600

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


def _safe_span(name: str, **attrs: Any) -> AbstractContextManager[Any]:
    if logfire is None:
        return nullcontext()
    return logfire.span(name, **attrs)


def _format_profile_value(value: Any) -> str | None:
    if value is None:
        return None
    if isinstance(value, bool):
        return "Yes" if value else "No"
    if isinstance(value, float):
        return f"{value:g}"
    if isinstance(value, list):
        items = [str(item).strip() for item in value if str(item).strip()]
        return ", ".join(items) if items else None
    text = str(value).strip()
    return text if text else None


def _resolve_candidate_value(
    candidate: Candidate,
    internal_schema_key: str,
) -> str | None:
    key = internal_schema_key.strip()
    if not key:
        return None

    if key == "full_name":
        parts = [
            part.strip()
            for part in (candidate.first_name, candidate.middle_name, candidate.last_name)
            if part and part.strip()
        ]
        return " ".join(parts) or None

    attrs = candidate.attributes_jsonb or {}

    if key.startswith("attributes_jsonb."):
        attr_key = key.split(".", 1)[1]
        return _format_profile_value(attrs.get(attr_key))

    if key in DIRECT_CANDIDATE_COLUMNS:
        return _format_profile_value(getattr(candidate, key, None))

    if key in attrs:
        return _format_profile_value(attrs.get(key))

    return None


def _build_profile_summary(bundle: dict[str, Any] | None) -> dict[str, Any]:
    """Build a compact JSON-serializable profile snapshot for downstream LLM grounding."""
    if bundle is None:
        return {}

    candidate: Candidate | None = bundle.get("candidate")
    if candidate is None:
        return {}

    work_experiences: list[WorkExperience] = bundle.get("work_experiences") or []
    educations: list[Education] = bundle.get("educations") or []

    summary: dict[str, Any] = {}

    full_name = _resolve_candidate_value(candidate, "full_name")
    if full_name:
        summary["full_name"] = full_name

    for col in (
        "first_name",
        "last_name",
        "city",
        "state",
        "country",
        "linkedin_url",
        "github_url",
        "portfolio_url",
    ):
        val = _format_profile_value(getattr(candidate, col, None))
        if val:
            summary[col] = val

    if candidate.total_experience_years and candidate.total_experience_years > 0:
        summary["total_experience_years"] = candidate.total_experience_years

    attrs = candidate.attributes_jsonb or {}
    if attrs:
        summary["attributes"] = {
            k: v for k, v in attrs.items() if v is not None and v != ""
        }

    if work_experiences:
        summary["work_experiences"] = [
            {
                "company_name": exp.company_name,
                "job_title": exp.job_title,
                "location": exp.location,
                "start_year": exp.start_year,
                "end_year": exp.end_year,
                "is_current_role": exp.is_current_role,
                "key_skills": list(exp.key_skills_array or []),
            }
            for exp in work_experiences
        ]

    if educations:
        summary["educations"] = [
            {
                "institution_name": edu.institution_name,
                "degree_level": edu.degree_level,
                "specialization": edu.specialization,
                "gpa_or_percentage": edu.gpa_or_percentage,
                "graduation_year": edu.graduation_year,
            }
            for edu in educations
        ]

    return summary


async def ats_signature_lookup_node(
    state: FieldMappingState,
    config: RunnableConfig,
) -> dict[str, Any]:
    """Node 1 (0 LLM tokens): Resolve known ATS fields via cache + verified DB mappings."""
    configurable = config.get("configurable") or {}
    db: AsyncSession | None = configurable.get("db")
    cache: CacheService | None = configurable.get("cache")
    if db is None or cache is None:
        raise ValueError(
            "ats_signature_lookup_node requires 'db' and 'cache' in config['configurable']"
        )

    candidate_id = state["candidate_id"]
    portal_domain = state["portal_domain"].strip().lower()
    incoming_fields: list[DistilledField] = list(state.get("unresolved_fields") or [])

    with _safe_span(
        "field_mapping.node_1_ats_lookup",
        portal_domain=portal_domain,
        incoming_count=len(incoming_fields),
    ) as span:
        bundle = await get_candidate_bundle(db, candidate_id)
        candidate: Candidate | None = bundle["candidate"] if bundle is not None else None
        profile_summary = _build_profile_summary(bundle)

        resolved: list[MappedFieldResult] = []
        remaining_fields: list[DistilledField] = []
        cache_hits = 0
        db_hits = 0
        blocked_count = 0

        for field in incoming_fields:
            is_sensitive, block_reason = is_sensitive_or_legal_field(field)
            if is_sensitive:
                blocked_count += 1
                resolved.append(
                    MappedFieldResult(
                        field_uid=field.field_uid,
                        proposed_value=None,
                        confidence_score=0.0,
                        action="NEEDS_USER_INPUT",
                        resolved_tier="GUARDRAIL_BLOCKED",
                        supporting_evidence_id=None,
                        reason=block_reason,
                    )
                )
                continue

            label_hash = normalize_label_hash(field.label)
            cache_key = f"ats:{portal_domain}:{label_hash}"

            internal_schema_key = await cache.get(cache_key)
            if internal_schema_key:
                cache_hits += 1
            else:
                mapping = await get_verified_domain_mapping(
                    db,
                    hostname=portal_domain,
                    normalized_label_hash=label_hash,
                )
                if mapping is not None and mapping.is_verified:
                    internal_schema_key = mapping.internal_schema_key
                    db_hits += 1
                    await cache.set(
                        cache_key,
                        internal_schema_key,
                        ttl_seconds=ATS_CACHE_TTL_SECONDS,
                    )

            if internal_schema_key and candidate is not None:
                proposed_value = _resolve_candidate_value(candidate, internal_schema_key)
                if proposed_value:
                    resolved.append(
                        MappedFieldResult(
                            field_uid=field.field_uid,
                            proposed_value=proposed_value,
                            confidence_score=1.0,
                            action="AUTO_FILL",
                            resolved_tier="TIER_1_CACHE",
                            supporting_evidence_id=f"profile:{internal_schema_key}",
                        )
                    )
                    continue

            remaining_fields.append(field)

        if span is not None:
            span.set_attribute("resolved_count", len(resolved))
            span.set_attribute("remaining_count", len(remaining_fields))
            span.set_attribute("cache_hits", cache_hits)
            span.set_attribute("db_hits", db_hits)
            span.set_attribute("blocked_count", blocked_count)

        return {
            "resolved_fields": resolved,
            "unresolved_fields": remaining_fields,
            "candidate_profile_summary": profile_summary,
        }
