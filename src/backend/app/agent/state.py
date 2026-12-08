from __future__ import annotations

from typing import Any, Literal, TypedDict

from pydantic import BaseModel, Field

from app.schemas.mapping import MappedFieldOutput

ResolutionAction = Literal["AUTO_FILL", "GHOST_TEXT", "NEEDS_USER_INPUT"]


class FieldDescriptor(BaseModel):
    field_uid: str
    label_text: str
    section_header: str = ""
    field_type: str = "text"
    automation_id: str = ""
    options: list[str] = Field(default_factory=list)
    required: bool = False


class ResolvedFieldDraft(BaseModel):
    field_uid: str
    proposed_value: str | None = None
    confidence_score: float = 0.0
    action: ResolutionAction = "NEEDS_USER_INPUT"
    tier_used: str = "TIER_1_CACHE"
    supporting_evidence_id: str | None = None


class RetrievedChunk(BaseModel):
    chunk_id: str
    source_section: str
    content_text: str
    similarity: float


class LLMUsageInfo(BaseModel):
    provider: str = "none"
    model_id: str = "none"
    input_tokens: int = 0
    output_tokens: int = 0
    llm_called: bool = False


class HireLoopGraphState(TypedDict, total=False):
    candidate_id: str
    portal_domain: str
    fields: list[FieldDescriptor]
    use_learned_qa: bool
    resolved_fields: dict[str, ResolvedFieldDraft]
    unresolved_fields: list[FieldDescriptor]
    retrieved_chunks_by_field: dict[str, list[RetrievedChunk]]
    allowed_evidence_ids_by_field: dict[str, set[str]]
    candidate_summary: dict[str, Any]
    approved_facts: list[dict[str, Any]]
    page_context: dict[str, str]
    profile_context: dict[str, Any]
    llm_usage: LLMUsageInfo
    final_mapped_fields: list[MappedFieldOutput]
    node_trace: list[str]
