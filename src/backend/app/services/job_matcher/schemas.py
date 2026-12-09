from __future__ import annotations

from datetime import UTC, datetime
from typing import Any, Literal

from pydantic import BaseModel, Field

WorkArrangement = Literal["remote", "hybrid", "onsite", "unknown"]
ProviderName = Literal[
    "career_engine",
    "adzuna",
    "theirstack",
    "serpapi_google_jobs",
    "apify_linkedin",
]
ProviderSelection = Literal[
    "auto",
    "career_engine",
    "adzuna",
    "theirstack",
    "serpapi_google_jobs",
    "apify_linkedin",
]


class SearchCriteria(BaseModel):
    titles: list[str] = Field(default_factory=list, description="Target job titles")
    keywords: list[str] = Field(default_factory=list, description="Additional skill/role keywords")
    location: str = Field(default="India", max_length=120)
    country_code: str = Field(default="in", min_length=2, max_length=2)
    work_arrangement: Literal["any", "remote", "hybrid", "onsite"] = "any"
    experience_level: Literal["any", "fresher", "experienced"] = "any"
    posted_within_days: int = Field(default=14, ge=1, le=90)
    max_results: int = Field(default=25, ge=1, le=100)
    # Optional direct ATS targets when using provider='career_engine'
    tracked_companies: list[dict[str, Any]] = Field(default_factory=list)


class UserPreferences(BaseModel):
    preferred_locations: list[str] = Field(default_factory=list)
    work_arrangement: Literal["any", "remote", "hybrid", "onsite"] = "any"
    seniority_level: str | None = Field(default=None, max_length=60)
    work_authorization: str | None = Field(default=None, max_length=120)
    min_salary: str | None = Field(default=None, max_length=80)
    dealbreakers: list[str] = Field(default_factory=list)


class JobRecord(BaseModel):
    """Normalized common job record shared across all JobSource adapters."""

    provider: str
    provider_job_id: str
    title: str
    company: str
    location: str = "Not specified"
    work_arrangement: WorkArrangement = "unknown"
    salary: str | None = None
    posted_at: str | None = None
    job_url: str
    application_url: str | None = None
    description: str | None = None
    retrieved_at: str = Field(default_factory=lambda: datetime.now(UTC).isoformat())
    source_metadata: dict[str, Any] = Field(default_factory=dict)


class LLMJobEvaluationOutput(BaseModel):
    """Strict structured-output schema enforced via Gemini responseJsonSchema."""

    match_score: int = Field(ge=0, le=100)
    why_it_matches: str = Field(min_length=10, max_length=700)
    relevant_strengths: list[str] = Field(default_factory=list, max_length=6)
    missing_or_uncertain: list[str] = Field(default_factory=list, max_length=6)
    hard_constraint_flags: list[str] = Field(default_factory=list, max_length=5)
    data_completeness: Literal["full", "partial", "limited"] = "partial"


class JobMatchResult(BaseModel):
    job: JobRecord
    match_score: int = Field(ge=0, le=100)
    grade: str
    meets_threshold: bool
    why_it_matches: str
    relevant_strengths: list[str] = Field(default_factory=list)
    missing_or_uncertain: list[str] = Field(default_factory=list)
    hard_constraint_flags: list[str] = Field(default_factory=list)
    data_completeness: Literal["full", "partial", "limited"] = "partial"
    evaluation_mode: Literal["gemini_structured", "heuristic_fallback"] = "gemini_structured"


class MatchSearchRequest(BaseModel):
    provider: ProviderSelection = "auto"
    criteria: SearchCriteria = Field(default_factory=SearchCriteria)
    bypass_cache: bool = False


class MatchSearchResponse(BaseModel):
    provider: str
    cache_hit: bool = False
    total_found: int
    jobs: list[JobRecord] = Field(default_factory=list)
    warnings: list[str] = Field(default_factory=list)


class MatchRunRequest(BaseModel):
    provider: ProviderSelection = "career_engine"
    criteria: SearchCriteria = Field(default_factory=SearchCriteria)
    resume_text: str | None = Field(default=None, max_length=60_000)
    document_id: str | None = Field(default=None, max_length=64)
    preferences: UserPreferences = Field(default_factory=UserPreferences)
    min_score: int = Field(default=60, ge=0, le=100)
    bypass_cache: bool = False
    # Optional pre-fetched jobs (e.g. from Find Jobs tab) to rank & export without re-scanning
    prefetched_jobs: list[dict[str, Any]] | None = None


class MatchRunResponse(BaseModel):
    provider: str
    retrieved_at: str
    min_score: int
    total_fetched: int
    total_deduplicated: int
    total_evaluated: int
    shortlisted_count: int
    below_threshold_count: int
    cache_hit: bool = False
    warnings: list[str] = Field(default_factory=list)
    shortlisted: list[JobMatchResult] = Field(default_factory=list)
    below_threshold: list[JobMatchResult] = Field(default_factory=list)