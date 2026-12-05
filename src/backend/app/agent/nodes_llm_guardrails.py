from __future__ import annotations

import inspect
import logging
from typing import Any

import httpx
from pydantic import ValidationError

from app.agent.state import (
    HireLoopGraphState,
    LLMUsageInfo,
    ResolvedFieldDraft,
)
from app.core.config import get_settings
from app.core.logging import get_logger, log_structured
from app.schemas.mapping import MappedFieldOutput
from app.services.cache import CacheService
from app.services.guardrails import (
    enforce_option_and_type,
    gate_confidence,
    is_blocked_legal_or_sensitive,
    is_valid_evidence_id,
)
from app.services.llm_provider import BaseLLMProvider

logger = get_logger("hireloop.agent")


async def node_3_batched_micro_llm(
    state: HireLoopGraphState,
    *,
    cache: CacheService,
    llm_provider: BaseLLMProvider,
) -> dict[str, Any]:
    """Node 3: Single batched Micro-LLM call for unresolved fields with daily budget guard."""
    candidate_id = state["candidate_id"]
    unresolved_fields = state.get("unresolved_fields", [])
    resolved: dict[str, ResolvedFieldDraft] = dict(state.get("resolved_fields", {}))
    trace = [*state.get("node_trace", []), "node_3_batched_micro_llm"]

    if not unresolved_fields:
        return {
            "resolved_fields": resolved,
            "llm_usage": LLMUsageInfo(llm_called=False),
            "node_trace": trace,
        }

    settings = get_settings()
    allowed, _remaining = await cache.check_rate_limit(
        f"llm_daily:{candidate_id}",
        max_requests=settings.llm_daily_call_limit,
        window_seconds=86400,
    )
    if not allowed:
        log_structured(
            logger,
            logging.WARNING,
            "[HireLoop] Daily Tier-3 LLM budget exhausted; degrading gracefully",
            unresolved_count=len(unresolved_fields),
        )
        return {
            "resolved_fields": resolved,
            "llm_usage": LLMUsageInfo(provider="budget_exhausted", llm_called=False),
            "node_trace": trace,
        }

    evidence_map = state.get("retrieved_chunks_by_field", {})
    candidate_summary = state.get("candidate_summary", {})
    approved_facts = state.get("approved_facts", [])
    page_context = state.get("page_context", {})
    unresolved_uids = {f.field_uid for f in unresolved_fields}

    try:
        sig = inspect.signature(llm_provider.map_fields_batch)
        params = sig.parameters
        extra_kwargs: dict[str, Any] = {}
        has_var_kw = any(p.kind == inspect.Parameter.VAR_KEYWORD for p in params.values())
        if has_var_kw or "approved_facts" in params:
            extra_kwargs["approved_facts"] = approved_facts
        if has_var_kw or "page_context" in params:
            extra_kwargs["page_context"] = page_context

        llm_res = await llm_provider.map_fields_batch(
            unresolved_fields,
            evidence_map,
            candidate_summary,
            **extra_kwargs,
        )
    except httpx.HTTPStatusError as exc:
        # Log ONLY numeric status_code — never log request URL or headers
        log_structured(
            logger,
            logging.WARNING,
            "[HireLoop] Tier-3 LLM HTTP error; degraded gracefully",
            error_type=type(exc).__name__,
            status_code=exc.response.status_code,
            unresolved_count=len(unresolved_fields),
        )
        return {
            "resolved_fields": resolved,
            "llm_usage": LLMUsageInfo(provider="degraded", llm_called=True),
            "node_trace": trace,
        }
    except (httpx.HTTPError, ValidationError, ValueError, RuntimeError, TimeoutError, OSError) as exc:
        log_structured(
            logger,
            logging.WARNING,
            "[HireLoop] Tier-3 LLM call degraded gracefully",
            error_type=type(exc).__name__,
            unresolved_count=len(unresolved_fields),
        )
        return {
            "resolved_fields": resolved,
            "llm_usage": LLMUsageInfo(provider="degraded", llm_called=True),
            "node_trace": trace,
        }

    for suggestion in llm_res.batch.suggestions:
        if suggestion.field_uid not in unresolved_uids:
            continue
        resolved[suggestion.field_uid] = ResolvedFieldDraft(
            field_uid=suggestion.field_uid,
            proposed_value=suggestion.proposed_value,
            confidence_score=suggestion.confidence_score,
            action="NEEDS_USER_INPUT",
            tier_used="TIER_3_LLM",
            supporting_evidence_id=suggestion.supporting_evidence_id,
        )

    usage = LLMUsageInfo(
        provider=llm_res.provider_name,
        model_id=llm_res.model_id,
        input_tokens=llm_res.input_tokens,
        output_tokens=llm_res.output_tokens,
        llm_called=True,
    )

    return {
        "resolved_fields": resolved,
        "llm_usage": usage,
        "node_trace": trace,
    }


async def node_4_production_guardrails(
    state: HireLoopGraphState,
) -> dict[str, Any]:
    """Node 4: Enforce all 5 deterministic production guardrails in original field order."""
    fields = state.get("fields", [])
    resolved = state.get("resolved_fields", {})
    allowed_evidence = state.get("allowed_evidence_ids_by_field", {})
    trace = [*state.get("node_trace", []), "node_4_production_guardrails"]

    final_outputs: list[MappedFieldOutput] = []

    for field in fields:
        uid = field.field_uid

        # 1. Re-check Guardrail #4 (Legal / Sensitive hard block)
        if is_blocked_legal_or_sensitive(
            field.label_text,
            field.automation_id,
            field.field_type,
        ):
            final_outputs.append(
                MappedFieldOutput(
                    field_uid=uid,
                    proposed_value=None,
                    confidence_score=0.0,
                    action="NEEDS_USER_INPUT",
                    tier_used="GUARDRAIL_BLOCK",
                    supporting_evidence_id=None,
                )
            )
            continue

        draft = resolved.get(uid)
        if draft is None:
            final_outputs.append(
                MappedFieldOutput(
                    field_uid=uid,
                    proposed_value=None,
                    confidence_score=0.0,
                    action="NEEDS_USER_INPUT",
                    tier_used="UNRESOLVED",
                    supporting_evidence_id=None,
                )
            )
            continue

        if draft.tier_used == "GUARDRAIL_BLOCK":
            final_outputs.append(
                MappedFieldOutput(
                    field_uid=uid,
                    proposed_value=None,
                    confidence_score=0.0,
                    action="NEEDS_USER_INPUT",
                    tier_used="GUARDRAIL_BLOCK",
                    supporting_evidence_id=None,
                )
            )
            continue

        # 2. Guardrail #1: Zero-Hallucination Evidence Verification on Tier-3 LLM outputs
        if draft.tier_used == "TIER_3_LLM":
            allowed_ids = allowed_evidence.get(uid, set())
            has_non_empty_value = (
                draft.proposed_value is not None and len(draft.proposed_value.strip()) > 0
            )
            has_cited_id = (
                draft.supporting_evidence_id is not None
                and len(draft.supporting_evidence_id.strip()) > 0
            )
            if (has_non_empty_value or has_cited_id) and not is_valid_evidence_id(
                draft.supporting_evidence_id,
                allowed_ids,
            ):
                final_outputs.append(
                    MappedFieldOutput(
                        field_uid=uid,
                        proposed_value=None,
                        confidence_score=0.0,
                        action="NEEDS_USER_INPUT",
                        tier_used="GUARDRAIL_BLOCK",
                        supporting_evidence_id=None,
                    )
                )
                continue

        # 3. Guardrail #3: Dropdown & Data-Type Enforcer
        enforced_val, is_valid_value = enforce_option_and_type(
            draft.proposed_value,
            field.field_type,
            field.options,
        )
        effective_score = draft.confidence_score if is_valid_value else 0.0

        # 4. Guardrail #2: Confidence Threshold Gate (0.80 / 0.50)
        final_val, final_score, final_action = gate_confidence(
            effective_score,
            enforced_val,
        )

        final_outputs.append(
            MappedFieldOutput(
                field_uid=uid,
                proposed_value=final_val,
                confidence_score=final_score,
                action=final_action,
                tier_used=draft.tier_used,
                supporting_evidence_id=(
                    draft.supporting_evidence_id if final_val is not None else None
                ),
            )
        )

    return {
        "final_mapped_fields": final_outputs,
        "node_trace": trace,
    }
