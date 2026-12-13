from __future__ import annotations

from collections import Counter
from contextlib import AbstractContextManager, nullcontext
from typing import Annotated, Any

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.agent.field_mapping.graph import field_mapping_graph
from app.agent.field_mapping.state import FieldMappingState
from app.core.auth import get_current_candidate_id
from app.core.config import get_settings
from app.db.base import get_db_session
from app.schemas.field_mapping import (
    MapFieldsRequest,
    MapFieldsResponse,
    MappedFieldResult,
)
from app.services.cache import get_cache_service
from app.services.embeddings import get_embedding_service

try:
    import logfire
except ImportError:  # pragma: no cover - optional runtime fallback
    logfire = None  # type: ignore[assignment]

router = APIRouter(prefix="/api/v1", tags=["field-mapping"])


def _safe_span(name: str, **attrs: Any) -> AbstractContextManager[Any]:
    if logfire is None:
        return nullcontext()
    return logfire.span(name, **attrs)


@router.post("/map-fields", response_model=MapFieldsResponse)
async def map_fields(
    payload: MapFieldsRequest,
    candidate_id: Annotated[str, Depends(get_current_candidate_id)],
    db: Annotated[AsyncSession, Depends(get_db_session)],
) -> MapFieldsResponse:
    """Resolve distilled DOM form fields through the stateless 4-node LangGraph workflow."""
    settings = get_settings()
    portal_domain = payload.portal_domain.strip().lower()

    if len(payload.fields) > settings.max_fields_per_request:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Maximum {settings.max_fields_per_request} fields allowed per request.",
        )

    if not payload.fields:
        return MapFieldsResponse(
            portal_domain=payload.portal_domain,
            mapped_fields=[],
            tokens_used=0,
        )

    with _safe_span(
        "router.map_fields",
        portal_domain=portal_domain,
        field_count=len(payload.fields),
    ) as span:
        initial_state: FieldMappingState = {
            "candidate_id": candidate_id,
            "portal_domain": portal_domain,
            "all_fields": {f.field_uid: f for f in payload.fields},
            "unresolved_fields": list(payload.fields),
            "resolved_fields": [],
            "validated_fields": [],
            "rag_context_chunks": {},
            "candidate_profile_summary": {},
            "tokens_used": 0,
            "retry_count": 0,
        }

        config: dict[str, Any] = {
            "configurable": {
                "db": db,
                "embedder": get_embedding_service(),
                "cache": get_cache_service(),
            },
            "recursion_limit": 10,
        }

        final_state = await field_mapping_graph.ainvoke(initial_state, config=config)

        final_results = final_state.get("validated_fields") or final_state.get(
            "resolved_fields", []
        )
        resolved_by_uid: dict[str, MappedFieldResult] = {
            item.field_uid: item for item in final_results
        }
        ordered_results: list[MappedFieldResult] = [
            resolved_by_uid.get(
                field.field_uid,
                MappedFieldResult(
                    field_uid=field.field_uid,
                    proposed_value=None,
                    confidence_score=0.0,
                    action="NEEDS_USER_INPUT",
                    resolved_tier="UNRESOLVED",
                ),
            )
            for field in payload.fields
        ]

        tokens_used = int(final_state.get("tokens_used", 0) or 0)
        tier_counts = dict(Counter(item.resolved_tier for item in ordered_results))
        llm_invoked = (
            tokens_used > 0
            or tier_counts.get("TIER_3_LLM", 0) > 0
            or tier_counts.get("UNRESOLVED", 0) > 0
        )

        if span is not None:
            span.set_attribute("llm_invoked", llm_invoked)
            span.set_attribute("tokens_used", tokens_used)
            span.set_attribute("tier_counts", tier_counts)

        return MapFieldsResponse(
            portal_domain=payload.portal_domain,
            mapped_fields=ordered_results,
            tokens_used=tokens_used,
        )
