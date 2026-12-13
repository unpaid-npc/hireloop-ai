from __future__ import annotations

import operator
from typing import Annotated, Any, TypedDict

from app.schemas.field_mapping import DistilledField, MappedFieldResult


class FieldMappingState(TypedDict):
    """Pure, JSON-serializable LangGraph state for tiered field mapping.

    External dependencies (DB session, EmbeddingService, CacheService) must
    never be stored here—inject them via ``config["configurable"]``.
    """

    candidate_id: str
    portal_domain: str
    all_fields: dict[str, DistilledField]
    unresolved_fields: list[DistilledField]
    resolved_fields: Annotated[list[MappedFieldResult], operator.add]
    validated_fields: list[MappedFieldResult]
    rag_context_chunks: dict[str, str]
    candidate_profile_summary: dict[str, Any]
    tokens_used: Annotated[int, operator.add]
    retry_count: int
