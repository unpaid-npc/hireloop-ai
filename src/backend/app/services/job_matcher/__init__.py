"""Multi-source job discovery, resume matching, and Excel (.xlsx) export package."""

from __future__ import annotations

from app.services.job_matcher.evaluation import (
    ResumeJobEvaluator,
    classify_review_status,
    evaluate_job_heuristic,
    grade_for_score,
)
from app.services.job_matcher.exporters import (
    build_match_workbook_bytes,
    escape_excel_cell,
    resolve_source_portal,
    save_workbook_safely,
)
from app.services.job_matcher.orchestrator import (
    run_job_match_workflow,
    run_job_search_workflow,
)
from app.services.job_matcher.sources import (
    AllPortalsCombinedJobSource,
    ApifyLinkedInJobSource,
    CareerEngineJobSource,
    FastPortalsCombinedJobSource,
    JobSourceError,
    SerpApiGoogleJobsSource,
    build_job_source,
    list_configured_job_sources,
    resolve_default_broad_provider,
)

__all__ = [
    "AllPortalsCombinedJobSource",
    "ApifyLinkedInJobSource",
    "CareerEngineJobSource",
    "FastPortalsCombinedJobSource",
    "JobSourceError",
    "ResumeJobEvaluator",
    "SerpApiGoogleJobsSource",
    "build_job_source",
    "build_match_workbook_bytes",
    "classify_review_status",
    "escape_excel_cell",
    "evaluate_job_heuristic",
    "grade_for_score",
    "list_configured_job_sources",
    "resolve_default_broad_provider",
    "resolve_source_portal",
    "run_job_match_workflow",
    "run_job_search_workflow",
    "save_workbook_safely",
]
