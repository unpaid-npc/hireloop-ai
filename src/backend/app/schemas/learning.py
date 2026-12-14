from __future__ import annotations

from typing import Literal

from pydantic import AliasChoices, BaseModel, ConfigDict, Field

MemoryBucket = Literal["CORE_PROFILE", "REUSABLE_QA", "ROLE_SPECIFIC"]
WriteAction = Literal["ADD", "UPDATE", "NOOP", "REJECT"]


class UserFieldEdit(BaseModel):
    """Single user edit captured on a career portal before submission."""

    model_config = ConfigDict(populate_by_name=True)

    field_uid: str = Field(..., min_length=1, max_length=128)
    label: str = Field(
        ...,
        validation_alias=AliasChoices("label", "label_text"),
    )
    field_type: str = "text"
    original_proposed_value: str | None = Field(
        default=None,
        validation_alias=AliasChoices("original_proposed_value", "initial_ai_value"),
    )
    user_final_value: str = Field(
        ...,
        validation_alias=AliasChoices("user_final_value", "final_user_value"),
    )
    section_hint: str | None = Field(
        default=None,
        validation_alias=AliasChoices("section_hint", "section_header"),
    )
    options: list[str] = Field(default_factory=list)


class LearnEditsRequest(BaseModel):
    """API request payload for ingesting user edits into long-term memory."""

    portal_domain: str = Field(..., min_length=1, max_length=255)
    job_url: str | None = None
    edits: list[UserFieldEdit] = Field(default_factory=list)


class LearnEditsAckResponse(BaseModel):
    """Immediate acknowledgement response for background self-learning ingestion."""

    status: Literal["accepted"] = "accepted"
    portal_domain: str
    queued_count: int


class SanitizedEdit(BaseModel):
    """Guardrail-sanitized edit approved by the deterministic pre-admission gate."""

    field_uid: str
    label: str
    field_type: str
    original_proposed_value: str | None = None
    user_final_value: str
    section_hint: str | None = None


class PreAdmissionDecision(BaseModel):
    """Deterministic pre-admission outcome for a single user edit."""

    field_uid: str
    accepted: bool
    sanitized_edit: SanitizedEdit | None = None
    rejection_reason: str | None = None


class EditClassificationItem(BaseModel):
    """Single edit classification produced by the Phase 5B batched classifier."""

    field_uid: str
    bucket: MemoryBucket
    core_profile_key: str | None = None
    confidence: float = Field(default=0.0, ge=0.0, le=1.0)
    reason: str | None = None


class BatchedEditClassificationOutput(BaseModel):
    """Structured output envelope for Phase 5B batched edit classification."""

    classifications: list[EditClassificationItem] = Field(default_factory=list)


class MemoryWriteResult(BaseModel):
    """Outcome of writing a single classified edit to tenant-scoped memory."""

    field_uid: str
    bucket: MemoryBucket | None = None
    action: WriteAction
    target_key: str | None = None
    reason: str | None = None
