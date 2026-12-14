from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, status

from app.agent.self_learning.pipeline import run_self_learning_pipeline
from app.core.auth import get_current_candidate_id
from app.core.config import get_settings
from app.schemas.learning import LearnEditsAckResponse, LearnEditsRequest

router = APIRouter(prefix="/api/v1", tags=["Self-Learning"])


@router.post(
    "/learn-edits",
    response_model=LearnEditsAckResponse,
    status_code=status.HTTP_202_ACCEPTED,
)
async def learn_edits(
    payload: LearnEditsRequest,
    background_tasks: BackgroundTasks,
    candidate_id: Annotated[str, Depends(get_current_candidate_id)],
) -> LearnEditsAckResponse:
    """Validate and queue user edits for asynchronous self-learning ingestion."""
    settings = get_settings()

    if len(payload.edits) > settings.MAX_EDITS_PER_REQUEST:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Maximum {settings.MAX_EDITS_PER_REQUEST} edits allowed per request.",
        )

    if len(payload.edits) == 0:
        return LearnEditsAckResponse(
            status="accepted",
            portal_domain=payload.portal_domain,
            queued_count=0,
        )

    background_tasks.add_task(
        run_self_learning_pipeline,
        candidate_id=candidate_id,
        portal_domain=payload.portal_domain,
        edits=payload.edits,
    )

    return LearnEditsAckResponse(
        status="accepted",
        portal_domain=payload.portal_domain,
        queued_count=len(payload.edits),
    )
