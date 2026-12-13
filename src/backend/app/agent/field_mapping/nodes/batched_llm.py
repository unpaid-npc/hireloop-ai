from __future__ import annotations

import asyncio
from contextlib import AbstractContextManager, nullcontext
from datetime import datetime, timezone
from typing import Any

from langchain_core.runnables import RunnableConfig
from pydantic_ai import Agent
from pydantic_ai.models import Model
from pydantic_ai.models.google import GoogleModel
from pydantic_ai.models.openai import OpenAIChatModel
from pydantic_ai.providers.google import GoogleProvider
from pydantic_ai.providers.ollama import OllamaProvider

from app.agent.field_mapping.prompts import (
    FIELD_MAPPING_SYSTEM_PROMPT,
    build_batched_mapping_user_prompt,
)
from app.agent.field_mapping.state import FieldMappingState
from app.core.config import Settings, get_settings
from app.schemas.field_mapping import (
    BatchedLLMMappingItem,
    BatchedLLMMappingOutput,
    DistilledField,
    FieldAction,
    MappedFieldResult,
)
from app.services.cache import CacheService, get_cache_service

try:
    import logfire
except ImportError:  # pragma: no cover - optional runtime fallback
    logfire = None  # type: ignore[assignment]


def _safe_span(name: str, **attrs: Any) -> AbstractContextManager[Any]:
    if logfire is None:
        return nullcontext()
    return logfire.span(name, **attrs)


def _is_usable_api_key(api_key: str) -> bool:
    cleaned = api_key.strip()
    return bool(cleaned) and not cleaned.lower().startswith("replace_with_")


def _resolve_llm_model(settings: Settings, override: Model | str | None = None) -> Model | str:
    """Resolve a Pydantic AI model from config (supporting gemini and ollama)."""
    if override is not None:
        return override

    model_id = settings.llm_model_id.strip()
    provider = settings.llm_provider.strip().lower()

    if ":" in model_id:
        prefix, raw_name = model_id.split(":", 1)
        if prefix in ("google-gla", "google") and _is_usable_api_key(settings.gemini_api_key):
            return GoogleModel(
                raw_name,
                provider=GoogleProvider(api_key=settings.gemini_api_key.strip()),
            )
        return model_id

    if provider == "ollama":
        base_url = settings.ollama_base_url.strip().rstrip("/")
        if not base_url.endswith("/v1"):
            base_url = f"{base_url}/v1"
        return OpenAIChatModel(
            model_name=model_id,
            provider=OllamaProvider(base_url=base_url),
        )

    if _is_usable_api_key(settings.gemini_api_key):
        return GoogleModel(
            model_id,
            provider=GoogleProvider(api_key=settings.gemini_api_key.strip()),
        )

    return f"google-gla:{model_id}"


def _provisional_action(confidence_score: float) -> FieldAction:
    if confidence_score >= 0.80:
        return "AUTO_FILL"
    if confidence_score >= 0.50:
        return "GHOST_TEXT"
    return "NEEDS_USER_INPUT"


def _unresolved_fallback(
    fields: list[DistilledField],
    *,
    reason: str,
) -> list[MappedFieldResult]:
    return [
        MappedFieldResult(
            field_uid=field.field_uid,
            proposed_value=None,
            confidence_score=0.0,
            action="NEEDS_USER_INPUT",
            resolved_tier="UNRESOLVED",
            supporting_evidence_id=None,
            reason=reason,
        )
        for field in fields
    ]


def _extract_total_tokens(result: Any) -> int:
    usage = getattr(result, "usage", None)
    if usage is None:
        return 0
    total = getattr(usage, "total_tokens", None)
    if isinstance(total, int) and total >= 0:
        return total
    if callable(usage):
        try:
            usage_obj = usage()
        except (AttributeError, TypeError, ValueError):
            return 0
        total = getattr(usage_obj, "total_tokens", None)
        if isinstance(total, int) and total >= 0:
            return total
    return 0


async def batched_structured_llm_node(
    state: FieldMappingState,
    config: RunnableConfig,
) -> dict[str, Any]:
    """Node 3 (Tier 3): Single batched structured LLM call with graceful degradation."""
    unresolved_fields: list[DistilledField] = list(state.get("unresolved_fields") or [])
    if not unresolved_fields:
        return {}

    settings = get_settings()
    configurable = config.get("configurable") or {}
    model_override: Model | str | None = configurable.get("llm_model")
    cache: CacheService = configurable.get("cache") or get_cache_service()
    portal_domain = state["portal_domain"].strip().lower()
    profile_summary = state.get("candidate_profile_summary") or {}
    rag_context_chunks = state.get("rag_context_chunks") or {}

    with _safe_span(
        "field_mapping.node_3_batched_llm",
        portal_domain=portal_domain,
        field_count=len(unresolved_fields),
        rag_chunk_count=len(rag_context_chunks),
        llm_invoked=True,
    ) as span:
        today_utc = datetime.now(timezone.utc).strftime("%Y-%m-%d")
        budget_key = f"llm_calls:{state['candidate_id']}:{today_utc}"
        daily_call_count = await cache.increment(budget_key, ttl_seconds=86400)

        if daily_call_count > settings.LLM_DAILY_CALL_LIMIT:
            if span is not None:
                span.set_attribute("llm_invoked", False)
                span.set_attribute("budget_exceeded", True)
                span.set_attribute("daily_call_count", daily_call_count)
                span.set_attribute("tokens_used", 0)
            if logfire is not None:
                logfire.warning(
                    "field_mapping.node_3_daily_budget_exceeded",
                    portal_domain=portal_domain,
                    field_count=len(unresolved_fields),
                    daily_limit=settings.LLM_DAILY_CALL_LIMIT,
                )
            return {
                "resolved_fields": _unresolved_fallback(
                    unresolved_fields,
                    reason="Daily LLM call budget exceeded",
                ),
                "unresolved_fields": [],
                "tokens_used": 0,
            }

        user_prompt = build_batched_mapping_user_prompt(
            portal_domain=portal_domain,
            profile_summary=profile_summary,
            rag_context_chunks=rag_context_chunks,
            unresolved_fields=unresolved_fields,
        )

        try:
            resolved_model = _resolve_llm_model(settings, override=model_override)
            agent: Agent[None, BatchedLLMMappingOutput] = Agent(
                model=resolved_model,
                output_type=BatchedLLMMappingOutput,
                system_prompt=FIELD_MAPPING_SYSTEM_PROMPT,
                defer_model_check=True,
            )
            run_result = await asyncio.wait_for(
                agent.run(user_prompt),
                timeout=settings.llm_timeout_seconds,
            )
        except TimeoutError:
            if span is not None:
                span.set_attribute("llm_error_type", "TimeoutError")
                span.set_attribute("tokens_used", 0)
            if logfire is not None:
                logfire.warning(
                    "field_mapping.node_3_llm_timeout",
                    portal_domain=portal_domain,
                    field_count=len(unresolved_fields),
                    timeout_seconds=settings.llm_timeout_seconds,
                )
            return {
                "resolved_fields": _unresolved_fallback(
                    unresolved_fields,
                    reason="llm_timeout",
                ),
                "unresolved_fields": [],
                "tokens_used": 0,
            }
        except Exception as exc:  # noqa: BLE001 - intentional graceful degradation boundary
            error_type = type(exc).__name__
            if span is not None:
                span.set_attribute("llm_error_type", error_type)
                span.set_attribute("tokens_used", 0)
            if logfire is not None:
                logfire.warning(
                    "field_mapping.node_3_llm_error",
                    portal_domain=portal_domain,
                    field_count=len(unresolved_fields),
                    error_type=error_type,
                )
            return {
                "resolved_fields": _unresolved_fallback(
                    unresolved_fields,
                    reason=f"llm_error:{error_type}",
                ),
                "unresolved_fields": [],
                "tokens_used": 0,
            }

        total_tokens = _extract_total_tokens(run_result)
        output: BatchedLLMMappingOutput = run_result.output
        items_by_uid: dict[str, BatchedLLMMappingItem] = {
            item.field_uid: item for item in output.mappings
        }

        llm_results: list[MappedFieldResult] = []
        tier_3_hits = 0
        for field in unresolved_fields:
            item = items_by_uid.get(field.field_uid)
            if item is None:
                llm_results.append(
                    MappedFieldResult(
                        field_uid=field.field_uid,
                        proposed_value=None,
                        confidence_score=0.0,
                        action="NEEDS_USER_INPUT",
                        resolved_tier="UNRESOLVED",
                        supporting_evidence_id=None,
                        reason="omitted_by_llm",
                    )
                )
                continue

            cleaned_value = (
                item.proposed_value.strip()
                if isinstance(item.proposed_value, str)
                else None
            )
            if not cleaned_value:
                llm_results.append(
                    MappedFieldResult(
                        field_uid=field.field_uid,
                        proposed_value=None,
                        confidence_score=0.0,
                        action="NEEDS_USER_INPUT",
                        resolved_tier="UNRESOLVED",
                        supporting_evidence_id=None,
                        reason=item.reason or "insufficient_evidence",
                    )
                )
                continue

            score = round(min(1.0, max(0.0, float(item.confidence_score))), 4)
            tier_3_hits += 1
            llm_results.append(
                MappedFieldResult(
                    field_uid=field.field_uid,
                    proposed_value=cleaned_value,
                    confidence_score=score,
                    action=_provisional_action(score),
                    resolved_tier="TIER_3_LLM",
                    supporting_evidence_id=item.supporting_evidence_id,
                    reason=item.reason,
                )
            )

        if span is not None:
            span.set_attribute("resolved_count", tier_3_hits)
            span.set_attribute("unresolved_count", len(llm_results) - tier_3_hits)
            span.set_attribute("tokens_used", total_tokens)

        return {
            "resolved_fields": llm_results,
            "unresolved_fields": [],
            "tokens_used": total_tokens,
        }
