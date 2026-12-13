from __future__ import annotations

from contextlib import AbstractContextManager, nullcontext
from typing import Any

from langchain_core.runnables import RunnableConfig

from app.agent.field_mapping.state import FieldMappingState
from app.core.config import get_settings
from app.schemas.field_mapping import DistilledField, MappedFieldResult
from app.services.guardrails import validate_mapped_field

try:
    import logfire
except ImportError:  # pragma: no cover - optional runtime fallback
    logfire = None  # type: ignore[assignment]


def _safe_span(name: str, **attrs: Any) -> AbstractContextManager[Any]:
    if logfire is None:
        return nullcontext()
    return logfire.span(name, **attrs)


async def guardrail_validator_node(
    state: FieldMappingState,
    config: RunnableConfig,
) -> dict[str, Any]:
    """Node 4: Deterministic validation, evidence verification, and confidence gating.

    Writes exclusively to ``validated_fields`` (overwrite semantics) so we never
    duplicate items in ``resolved_fields`` (which uses ``operator.add``).
    """
    _ = config
    settings = get_settings()
    resolved_fields: list[MappedFieldResult] = list(state.get("resolved_fields") or [])
    all_fields: dict[str, DistilledField] = state.get("all_fields") or {}
    rag_context_chunks: dict[str, str] = state.get("rag_context_chunks") or {}
    candidate_profile_summary: dict[str, Any] = (
        state.get("candidate_profile_summary") or {}
    )

    with _safe_span(
        "node_4_guardrail_validator",
        total_fields=len(resolved_fields),
    ) as span:
        validated_results: list[MappedFieldResult] = []
        blocked_count = 0
        evidence_rejected_count = 0
        dropdown_adjusted_count = 0
        auto_fill_count = 0
        ghost_text_count = 0
        manual_input_count = 0

        for result in resolved_fields:
            field = all_fields.get(result.field_uid)
            validated, flags = validate_mapped_field(
                result=result,
                field=field,
                rag_context_chunks=rag_context_chunks,
                candidate_profile_summary=candidate_profile_summary,
                auto_fill_threshold=settings.CONFIDENCE_AUTO_FILL,
                ghost_text_threshold=settings.CONFIDENCE_GHOST_TEXT,
            )
            validated_results.append(validated)

            if flags["blocked"]:
                blocked_count += 1
            if flags["evidence_rejected"]:
                evidence_rejected_count += 1
            if flags["dropdown_adjusted"]:
                dropdown_adjusted_count += 1

            if validated.action == "AUTO_FILL":
                auto_fill_count += 1
            elif validated.action == "GHOST_TEXT":
                ghost_text_count += 1
            else:
                manual_input_count += 1

        if span is not None:
            span.set_attribute("total_fields", len(validated_results))
            span.set_attribute("blocked_count", blocked_count)
            span.set_attribute("evidence_rejected_count", evidence_rejected_count)
            span.set_attribute("dropdown_adjusted_count", dropdown_adjusted_count)
            span.set_attribute("auto_fill_count", auto_fill_count)
            span.set_attribute("ghost_text_count", ghost_text_count)
            span.set_attribute("manual_input_count", manual_input_count)

        return {"validated_fields": validated_results}
