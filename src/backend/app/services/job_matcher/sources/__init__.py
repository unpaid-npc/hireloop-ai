from __future__ import annotations

from typing import Any

import httpx

from app.services.career_ops_client import get_career_ops_client
from app.services.job_matcher.schemas import ProviderName
from app.services.job_matcher.sources.adzuna import AdzunaJobSource
from app.services.job_matcher.sources.apify_linkedin import ApifyLinkedInJobSource
from app.services.job_matcher.sources.base import (
    _BACKEND_ENV_FILE,
    _ENV_FILE_CACHE,
    DEFAULT_APIFY_LINKEDIN_ACTOR_ID,
    DEFAULT_INDIA_ATS_COMPANIES,
    INDIA_BROAD_LOCATIONS,
    JobSource,
    JobSourceError,
    _is_env_configured,
    _normalize_india_search_location,
    _parse_dotenv_file,
    _read_env_setting,
    _redact_secret,
    matches_company_filter,
    parse_company_filter_terms,
)
from app.services.job_matcher.sources.career_engine import CareerEngineJobSource
from app.services.job_matcher.sources.combined import (
    AllPortalsCombinedJobSource,
    FastPortalsCombinedJobSource,
)
from app.services.job_matcher.sources.linkedin_import import (
    LinkedInImportError,
    parse_linkedin_jobs_payload,
)
from app.services.job_matcher.sources.serpapi_google_jobs import SerpApiGoogleJobsSource
from app.services.job_matcher.sources.theirstack import TheirStackJobSource


def list_configured_job_sources() -> list[dict[str, Any]]:
    """Return status metadata for all supported job discovery sources in broad-India priority order."""
    serp_ok = _is_env_configured("SERPAPI_API_KEY")
    apify_ok = _is_env_configured("APIFY_TOKEN")
    return [
        {
            "id": "all_portals",
            "label": "All Portals Combined (Google Jobs, LinkedIn, Naukri, Indeed & Direct ATS)",
            "configured": True,
            "covers_linkedin": serp_ok or apify_ok,
            "covers_all_india": True,
        },
        {
            "id": "fast_portals",
            "label": "Fast Portals Combined (Google Jobs, Naukri, Indeed & Direct ATS)",
            "configured": True,
            "covers_linkedin": serp_ok,
            "covers_all_india": True,
        },
        {
            "id": "serpapi_google_jobs",
            "label": "Google Jobs - India Aggregator (LinkedIn, Naukri, Internshala, Indeed)",
            "configured": serp_ok,
            "covers_linkedin": True,
            "covers_all_india": True,
        },
        {
            "id": "apify_linkedin",
            "label": "LinkedIn Jobs (Managed Apify)",
            "configured": apify_ok,
            "covers_linkedin": True,
            "covers_all_india": True,
        },
        {
            "id": "adzuna",
            "label": "Adzuna India Jobs",
            "configured": _is_env_configured("ADZUNA_APP_ID", "ADZUNA_APP_KEY"),
            "covers_linkedin": False,
            "covers_all_india": True,
        },
        {
            "id": "theirstack",
            "label": "TheirStack Tech Jobs",
            "configured": _is_env_configured("THEIRSTACK_API_KEY"),
            "covers_linkedin": False,
            "covers_all_india": True,
        },
        {
            "id": "career_engine",
            "label": "Direct ATS Boards (Razorpay, Freshworks, Atlassian, CRED, Stripe)",
            "configured": True,
            "covers_linkedin": False,
            "covers_all_india": False,
        },
    ]


def resolve_default_broad_provider() -> ProviderName:
    """Pick the highest-priority configured broad India job provider."""
    priority: tuple[ProviderName, ...] = (
        "serpapi_google_jobs",
        "apify_linkedin",
        "adzuna",
        "theirstack",
        "career_engine",
    )
    configured_ids = {
        str(entry["id"]) for entry in list_configured_job_sources() if entry.get("configured")
    }
    for candidate in priority:
        if candidate in configured_ids:
            return candidate
    return "career_engine"


def build_job_source(provider: str) -> JobSource:
    registry: dict[str, type[Any]] = {
        "all_portals": AllPortalsCombinedJobSource,
        "fast_portals": FastPortalsCombinedJobSource,
        "career_engine": CareerEngineJobSource,
        "adzuna": AdzunaJobSource,
        "theirstack": TheirStackJobSource,
        "serpapi_google_jobs": SerpApiGoogleJobsSource,
        "apify_linkedin": ApifyLinkedInJobSource,
    }
    cls = registry.get(provider)
    if cls is None:
        raise JobSourceError("UNKNOWN_PROVIDER", f"Unsupported provider: {provider}")
    return cls()


__all__ = [
    "DEFAULT_APIFY_LINKEDIN_ACTOR_ID",
    "DEFAULT_INDIA_ATS_COMPANIES",
    "INDIA_BROAD_LOCATIONS",
    "_BACKEND_ENV_FILE",
    "_ENV_FILE_CACHE",
    "AdzunaJobSource",
    "AllPortalsCombinedJobSource",
    "ApifyLinkedInJobSource",
    "CareerEngineJobSource",
    "FastPortalsCombinedJobSource",
    "JobSource",
    "JobSourceError",
    "LinkedInImportError",
    "SerpApiGoogleJobsSource",
    "TheirStackJobSource",
    "_is_env_configured",
    "_normalize_india_search_location",
    "_parse_dotenv_file",
    "_read_env_setting",
    "_redact_secret",
    "build_job_source",
    "get_career_ops_client",
    "httpx",
    "list_configured_job_sources",
    "matches_company_filter",
    "parse_company_filter_terms",
    "parse_linkedin_jobs_payload",
    "resolve_default_broad_provider",
]
