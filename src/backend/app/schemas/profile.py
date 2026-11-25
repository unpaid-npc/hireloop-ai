from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, Field


class CandidateLocalProfileSchema(BaseModel):
    first_name: str = ""
    middle_name: str | None = None
    last_name: str = ""
    full_name: str = ""
    email: str = ""
    phone_code: str = "+91"
    phone_number: str = ""
    street_address: str = ""
    city: str = ""
    state: str = ""
    pincode: str = ""
    country: str = ""
    linkedin_url: str = ""
    github_url: str = ""
    portfolio_url: str = ""
    current_company: str | None = None
    current_title: str | None = None
    total_experience_years: float = 0.0
    attributes: dict[str, Any] = Field(default_factory=dict)


class WorkExperienceSchema(BaseModel):
    company_name: str
    job_title: str
    employment_type: str | None = None
    location: str | None = None
    start_date: str = ""
    end_date: str = ""
    start_month: int | None = None
    start_year: int | None = None
    end_month: int | None = None
    end_year: int | None = None
    is_current_role: bool = False
    summary_text: str = ""
    key_skills_array: list[str] = Field(default_factory=list)


class EducationSchema(BaseModel):
    institution_name: str
    degree_level: str
    specialization: str | None = None
    gpa_or_percentage: str | None = None
    start_year: int | None = None
    graduation_year: int | None = None


class ResumeUploadResponse(BaseModel):
    candidate_id: str
    doc_type: Literal["resume", "cover_letter"]
    parser_engine: Literal["docling", "pypdf"]
    profile: CandidateLocalProfileSchema
    work_experiences: list[WorkExperienceSchema] = Field(default_factory=list)
    educations: list[EducationSchema] = Field(default_factory=list)
    chunks_indexed: int


class ProfileMeResponse(BaseModel):
    candidate_id: str
    profile: CandidateLocalProfileSchema
    work_experiences: list[WorkExperienceSchema] = Field(default_factory=list)
    educations: list[EducationSchema] = Field(default_factory=list)
    chunks_count: int


class DeleteProfileResponse(BaseModel):
    deleted: bool
    candidate_id: str
