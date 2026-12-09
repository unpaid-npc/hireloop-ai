from __future__ import annotations

import hashlib
import logging
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.agent.node_self_learning import run_self_learning_pipeline
from app.core.auth import get_current_candidate_id
from app.core.config import get_settings
from app.core.logging import get_logger, log_structured
from app.db.base import get_db_session
from app.db.repository import delete_learned_qa_for_candidate
from app.schemas.mapping import (
    ClearLearnedMemoryResponse,
    LearnEditsRequest,
    LearnEditsResponse,
)
from app.services.cache import get_cache_service
from app.services.embeddings import get_embedding_service

logger = get_logger("hireloop.mapping")

router = APIRouter(prefix="/api/v1", tags=["mapping"])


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
