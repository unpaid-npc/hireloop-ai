from __future__ import annotations

import hashlib
import logging
from collections import Counter
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.agent.graph import run_mapping_pipeline
from app.agent.node_self_learning import run_self_learning_pipeline
from app.agent.state import FieldDescriptor, LLMUsageInfo
from app.core.auth import get_current_candidate_id
from app.core.config import get_settings
from app.core.logging import get_logger, log_structured
from app.db.base import get_db_session
from app.db.repository import delete_learned_qa_for_candidate
from app.schemas.mapping import (
    ClearLearnedMemoryResponse,
    LearnEditsRequest,
    LearnEditsResponse,
    MapFieldsRequest,
    MapFieldsResponse,
)
from app.services.cache import get_cache_service
from app.services.embeddings import get_embedding_service
from app.services.llm_provider import BaseLLMProvider, get_llm_provider

logger = get_logger("hireloop.mapping")

router = APIRouter(prefix="/api/v1", tags=["mapping"])


def get_llm_provider_dep() -> BaseLLMProvider:
    return get_llm_provider()


@router.post("/map-fields", response_model=MapFieldsResponse)
async def map_fields(
    body: MapFieldsRequest,
    candidate_id: Annotated[str, Depends(get_current_candidate_id)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
    llm_provider: Annotated[BaseLLMProvider, Depends(get_llm_provider_dep)],
) -> MapFieldsResponse:
    settings = get_settings()

    if len(body.fields) > settings.max_fields_per_request:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=f"Maximum {settings.max_fields_per_request} fields allowed per request.",
        )

    cache = get_cache_service()
    allowed, _remaining = await cache.check_rate_limit(
        f"map_rpm:{candidate_id}",
        max_requests=settings.rate_limit_per_min,
        window_seconds=60,
    )
    if not allowed:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Rate limit exceeded. Please wait before retrying.",
        )

    descriptors = [
        FieldDescriptor(
            field_uid=item.field_uid,
            label_text=item.label_text,
            section_header=item.section_header,
            field_type=item.field_type,
            automation_id=item.automation_id,
            options=item.options,
            required=item.required,
        )
        for item in body.fields
    ]

    page_ctx = (
        {
            "job_title": body.page_context.job_title,
            "company_name": body.page_context.company_name,
            "job_description_excerpt": body.page_context.job_description_excerpt,
        }
        if body.page_context is not None
        else {}
    )

    final_state = await run_mapping_pipeline(
        session=session,
        cache=cache,
        embedding_service=get_embedding_service(),
        llm_provider=llm_provider,
        candidate_id=candidate_id,
        portal_domain=body.portal_domain,
        fields=descriptors,
        page_context=page_ctx,
        profile_context=body.profile_context,
        use_learned_qa=body.use_learned_qa,
    )

    mapped_fields = final_state.get("final_mapped_fields", [])
    llm_usage = final_state.get("llm_usage") or LLMUsageInfo()
    tier_counts = dict(Counter(item.tier_used for item in mapped_fields))
    candidate_hash = hashlib.sha256(candidate_id.encode("utf-8")).hexdigest()[:12]

    log_structured(
        logger,
        logging.INFO,
        "[HireLoop] Field mapping completed",
        candidate_hash=candidate_hash,
        portal_domain=body.portal_domain,
        fields_count=len(mapped_fields),
        tier_counts=tier_counts,
        llm_called=llm_usage.llm_called,
        llm_provider=llm_usage.provider,
        input_tokens=llm_usage.input_tokens,
        output_tokens=llm_usage.output_tokens,
    )

    return MapFieldsResponse(mapped_fields=mapped_fields)


@router.post("/learn-edits", response_model=LearnEditsResponse)
async def learn_edits(
    body: LearnEditsRequest,
    candidate_id: Annotated[str, Depends(get_current_candidate_id)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
) -> LearnEditsResponse:
    settings = get_settings()
    cache = get_cache_service()
    allowed, _remaining = await cache.check_rate_limit(
        f"learn_rpm:{candidate_id}",
        max_requests=settings.rate_limit_per_min,
        window_seconds=60,
    )
    if not allowed:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Rate limit exceeded. Please wait before retrying.",
        )

    final_state = await run_self_learning_pipeline(
        session=session,
        embedding_service=get_embedding_service(),
        candidate_id=candidate_id,
        portal_domain=body.portal_domain,
        edits=body.edits,
    )

    saved_count = int(final_state.get("saved_count", 0))
    skipped_sensitive_count = int(final_state.get("skipped_sensitive_count", 0))
    updated_profile_fields = list(final_state.get("updated_profile_fields", []))
    candidate_hash = hashlib.sha256(candidate_id.encode("utf-8")).hexdigest()[:12]

    log_structured(
        logger,
        logging.INFO,
        "[HireLoop] Self-learning ingestion completed",
        candidate_hash=candidate_hash,
        portal_domain=body.portal_domain,
        saved_count=saved_count,
        skipped_sensitive_count=skipped_sensitive_count,
        updated_profile_fields_count=len(updated_profile_fields),
    )

    return LearnEditsResponse(
        saved_count=saved_count,
        skipped_sensitive_count=skipped_sensitive_count,
        updated_profile_fields=updated_profile_fields,
    )


@router.delete("/learned-memory", response_model=ClearLearnedMemoryResponse)
async def clear_learned_memory(
    candidate_id: Annotated[str, Depends(get_current_candidate_id)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
) -> ClearLearnedMemoryResponse:
    deleted_count = await delete_learned_qa_for_candidate(session, candidate_id)
    candidate_hash = hashlib.sha256(candidate_id.encode("utf-8")).hexdigest()[:12]

    log_structured(
        logger,
        logging.INFO,
        "[HireLoop] Cleared tenant learned website memory",
        candidate_hash=candidate_hash,
        deleted_count=deleted_count,
    )

    return ClearLearnedMemoryResponse(deleted_count=deleted_count, cleared=True)
