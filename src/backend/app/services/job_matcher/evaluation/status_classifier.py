from __future__ import annotations

from typing import TYPE_CHECKING, Literal

if TYPE_CHECKING:
    from app.services.job_matcher.schemas import JobMatchResult

ReviewStatus = Literal["Shortlist", "Needs Review"]

_UNSPECIFIED_MARKERS = frozenset(
    {"", "not specified", "not listed", "unknown", "n/a", "none", "tbd"}
)


def _is_sparse_value(raw: str | None) -> bool:
    return (raw or "").strip().lower() in _UNSPECIFIED_MARKERS


def classify_review_status(
    result: JobMatchResult,
    *,
    min_score: int | None = None,
) -> ReviewStatus:
    """Classify an evaluated job match as 'Shortlist' vs 'Needs Review'.

    Labels a posting 'Needs Review' when:
    - It was produced via rate-limited or heuristic fallback (never verified by LLM)
    - It does not meet the minimum score threshold
    - Its match score is borderline (within +5 points of min_score, or < 65 when min_score is unknown)
    - Explicit hard-constraint flags are present
    - Salary, location, or description metadata is sparse or data_completeness is 'limited'
    """
    why_lower = (result.why_it_matches or "").strip().lower()
    if (
        result.evaluation_mode == "heuristic_fallback"
        or "[rate-limited fallback]" in why_lower
        or why_lower.startswith("[fallback]")
    ):
        return "Needs Review"

    if not result.meets_threshold:
        return "Needs Review"

    borderline_floor = (min_score + 5) if min_score is not None else 65
    if result.match_score < borderline_floor:
        return "Needs Review"

    if result.hard_constraint_flags:
        return "Needs Review"

    if result.data_completeness == "limited":
        return "Needs Review"

    job = result.job
    desc_text = (job.description or "").strip()
    location_sparse = _is_sparse_value(job.location)
    salary_sparse = _is_sparse_value(job.salary)

    if location_sparse:
        return "Needs Review"

    if result.data_completeness != "full":
        if len(desc_text) < 50:
            return "Needs Review"
        if salary_sparse and len(desc_text) < 100:
            return "Needs Review"

    return "Shortlist"
