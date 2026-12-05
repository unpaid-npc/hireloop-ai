from __future__ import annotations

from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, Field

ApplicationStatus = Literal[
    "saved",
    "applied",
    "interview",
    "offer",
    "rejected",
    "withdrawn",
]


class JobPostingSummary(BaseModel):
    id: int
    company: str
    role: str
    ats_provider: str
    canonical_url: str
    location: str | None = None
    workplace_type: str | None = None
    salary_text: str | None = None
    is_repost_flag: bool = False
    discovered_at: datetime


class EvaluationSummary(BaseModel):
    id: int
    global_score: float | None = None
    grade: str | None = None
    final_decision: str
    blocks_json: dict[str, Any] = Field(default_factory=dict)
    updated_at: datetime


class ApplicationCreateRequest(BaseModel):
    canonical_url: str = Field(..., min_length=4, max_length=1024)
    company: str = Field(..., min_length=1, max_length=200)
    role: str = Field(..., min_length=1, max_length=255)
    ats_provider: str = Field(default="unknown", max_length=64)
    location: str | None = Field(default=None, max_length=255)
    workplace_type: str | None = Field(default=None, max_length=64)
    salary_text: str | None = Field(default=None, max_length=200)
    is_repost_flag: bool = False
    raw_jd_text: str = ""
    status: ApplicationStatus = "saved"
    applied_at: datetime | None = None
    notes: str = ""
    tailored_resume_id: int | None = None
    global_score: float | None = Field(default=None, ge=0.0, le=5.0)
    grade: str | None = Field(default=None, max_length=32)
    final_decision: str | None = Field(default=None, max_length=64)
    blocks_json: dict[str, Any] | None = None


class ApplicationUpdateRequest(BaseModel):
    status: ApplicationStatus | None = None
    applied_at: datetime | None = None
    notes: str | None = None
    tailored_resume_id: int | None = None


class ApplicationItemResponse(BaseModel):
    id: int
    candidate_id: str
    job_id: int
    tailored_resume_id: int | None = None
    status: ApplicationStatus
    applied_at: datetime | None = None
    notes: str
    created_at: datetime
    updated_at: datetime
    job: JobPostingSummary
    evaluation: EvaluationSummary | None = None


class ApplicationListResponse(BaseModel):
    total: int
    counts_by_status: dict[str, int]
    items: list[ApplicationItemResponse]


class ApplicationDeleteResponse(BaseModel):
    deleted: bool
    application_id: int