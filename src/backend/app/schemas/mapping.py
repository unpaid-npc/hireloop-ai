from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, Field

ResolutionAction = Literal["AUTO_FILL", "GHOST_TEXT", "NEEDS_USER_INPUT"]


class MapFieldInput(BaseModel):
    field_uid: str = Field(..., min_length=1, max_length=128)
    label_text: str = Field(..., max_length=1000)
    section_header: str = ""
    field_type: str = "text"
    automation_id: str = ""
    options: list[str] = Field(default_factory=list)
    required: bool = False


class PageContextInput(BaseModel):
    job_title: str = Field(default="", max_length=200)
    company_name: str = Field(default="", max_length=160)
    job_description_excerpt: str = Field(default="", max_length=1500)


class MapFieldsRequest(BaseModel):
    portal_domain: str = Field(..., min_length=1, max_length=255)
    fields: list[MapFieldInput] = Field(..., max_length=30)
    page_context: PageContextInput | None = None
    profile_context: dict[str, Any] | None = None
    use_learned_qa: bool = True


class MappedFieldOutput(BaseModel):
    field_uid: str
    proposed_value: str | None = None
    confidence_score: float = Field(default=0.0, ge=0.0, le=1.0)
    action: ResolutionAction = "NEEDS_USER_INPUT"
    tier_used: str
    supporting_evidence_id: str | None = None


class MapFieldsResponse(BaseModel):
    mapped_fields: list[MappedFieldOutput]


class LLMFieldSuggestion(BaseModel):
    field_uid: str
    proposed_value: str | None = None
    confidence_score: float = Field(default=0.0, ge=0.0, le=1.0)
    supporting_evidence_id: str | None = None


class LLMFieldMappingBatch(BaseModel):
    suggestions: list[LLMFieldSuggestion] = Field(default_factory=list)


class LearnedEditInput(BaseModel):
    label_text: str = Field(..., min_length=1, max_length=1000)
    field_type: str = "text"
    initial_ai_value: str | None = None
    final_user_value: str = Field(..., max_length=2000)


class LearnEditsRequest(BaseModel):
    portal_domain: str = Field(..., min_length=1, max_length=255)
    edits: list[LearnedEditInput] = Field(..., max_length=30)


class LearnEditsResponse(BaseModel):
    saved_count: int
    skipped_sensitive_count: int
    updated_profile_fields: list[str] = Field(default_factory=list)


class ClearLearnedMemoryResponse(BaseModel):
    deleted_count: int
    cleared: bool = True
