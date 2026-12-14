from __future__ import annotations

import hashlib
import logging
from typing import Annotated

from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.auth import get_current_candidate_id
from app.core.logging import get_logger, log_structured
from app.db.base import get_db_session
from app.db.repository import delete_learned_qa_for_candidate
from app.schemas.mapping import ClearLearnedMemoryResponse

logger = get_logger("hireloop.mapping")

router = APIRouter(prefix="/api/v1", tags=["mapping"])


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
