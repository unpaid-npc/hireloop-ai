from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, Field

DocumentCategory = Literal["resume", "cover_letter", "project_deck", "other"]


class LoadedDocument(BaseModel):
    """Normalized output returned by all Sub-Layer 2A document loaders."""

    filename: str
    file_extension: str
    doc_category: DocumentCategory = "other"
    markdown_content: str
    page_count: int = Field(ge=1)
    metadata: dict[str, Any] = Field(default_factory=dict)


class AtomicChunk(BaseModel):
    """Deterministic, context-enriched chunk ready for embedding and guardrail verification."""

    chunk_id: str
    candidate_id: str
    section_type: str
    source_file: str
    raw_text: str
    enriched_text: str
    metadata: dict[str, Any] = Field(default_factory=dict)


class WorkExperienceExtract(BaseModel):
    """Structured work experience entry extracted from a resume."""

    company_name: str
    job_title: str
    employment_type: str | None = None
    location: str | None = None
    start_date: str | None = None
    end_date: str | None = None
    is_current_role: bool = False
    skills: list[str] = Field(default_factory=list)
    achievements: list[str] = Field(default_factory=list)


class EducationExtract(BaseModel):
    """Structured education entry extracted from a resume."""

    institution_name: str
    degree_level: str | None = None
    specialization: str | None = None
    gpa_or_percentage: str | None = None
    start_year: int | None = None
    graduation_year: int | None = None


class ProjectExtract(BaseModel):
    """Structured project entry extracted from a resume."""

    project_name: str
    role: str | None = None
    tech_stack: list[str] = Field(default_factory=list)
    highlights: list[str] = Field(default_factory=list)


class CandidateProfileExtract(BaseModel):
    """Top-level candidate profile metadata extracted from a resume."""

    first_name: str = ""
    last_name: str = ""
    email: str | None = None
    phone: str | None = None
    location: str | None = None
    linkedin_url: str | None = None
    github_url: str | None = None
    portfolio_url: str | None = None
    total_experience_years: float = Field(default=0.0, ge=0.0)
    core_skills: list[str] = Field(default_factory=list)


class ParsedResumeSchema(BaseModel):
    """Complete structured representation of a parsed candidate resume."""

    profile: CandidateProfileExtract
    work_experiences: list[WorkExperienceExtract] = Field(default_factory=list)
    educations: list[EducationExtract] = Field(default_factory=list)
    projects: list[ProjectExtract] = Field(default_factory=list)


class IngestionResponse(BaseModel):
    """API response returned after ingesting a resume or supporting document."""

    candidate_id: str
    filename: str
    doc_category: DocumentCategory
    chunks_created: int = Field(ge=0)
    chunk_ids: list[str] = Field(default_factory=list)
    structured_profile_saved: bool
    processing_time_ms: float = Field(ge=0.0)
