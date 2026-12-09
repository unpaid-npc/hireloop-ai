from __future__ import annotations

from typing import Literal

from pydantic import AliasChoices, BaseModel, ConfigDict, Field

FieldAction = Literal["AUTO_FILL", "GHOST_TEXT", "NEEDS_USER_INPUT"]
ResolvedTier = Literal[
    "TIER_1_CACHE",
    "TIER_2_VECTOR",
    "TIER_3_LLM",
    "GUARDRAIL_BLOCKED",
    "UNRESOLVED",
]


class DistilledField(BaseModel):
    """Sanitized DOM field descriptor passed into the field-mapping workflow."""

    model_config = ConfigDict(populate_by_name=True)

    field_uid: str = Field(..., min_length=1, max_length=128)
    label: str = Field(
        ...,
        max_length=1000,
        validation_alias=AliasChoices("label", "label_text"),
    )
    field_type: str = "text"
    options: list[str] = Field(default_factory=list)
    required: bool = False
    placeholder: str | None = None
    section_hint: str | None = Field(
        default=None,
        validation_alias=AliasChoices("section_hint", "section_header"),
    )


class MapFieldsRequest(BaseModel):
    """Request payload for batch field mapping on a career portal."""

    portal_domain: str = Field(..., min_length=1, max_length=255)
    fields: list[DistilledField] = Field(default_factory=list)


class MappedFieldResult(BaseModel):
    """Per-field resolution output emitted by the tiered LangGraph workflow."""

    field_uid: str
    proposed_value: str | None = None
    confidence_score: float = Field(default=0.0, ge=0.0, le=1.0)
    action: FieldAction = "NEEDS_USER_INPUT"
    resolved_tier: ResolvedTier = "UNRESOLVED"
    supporting_evidence_id: str | None = None
    reason: str | None = None


class MapFieldsResponse(BaseModel):
    """Response payload returning mapped fields and total LLM token usage."""

    portal_domain: str
    mapped_fields: list[MappedFieldResult] = Field(default_factory=list)
    tokens_used: int = 0


class BatchedLLMMappingItem(BaseModel):
    """Single field mapping item produced by the Phase 3B batched LLM structured output."""

    field_uid: str
    proposed_value: str | None = None
    confidence_score: float = Field(default=0.0, ge=0.0, le=1.0)
    supporting_evidence_id: str | None = None
    reason: str | None = None


class BatchedLLMMappingOutput(BaseModel):
    """Structured output envelope for Phase 3B batched LLM field resolution."""

    mappings: list[BatchedLLMMappingItem] = Field(default_factory=list)
