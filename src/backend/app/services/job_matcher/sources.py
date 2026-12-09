from __future__ import annotations

import os
from typing import Any, Protocol

import httpx

from app.services.career_ops_client import CareerOpsError, get_career_ops_client
from app.services.job_matcher.normalizer import infer_work_arrangement
from app.services.job_matcher.schemas import JobRecord, SearchCriteria

# Verified zero-auth India-hiring public ATS boards (verified Dec 9, 2026)
DEFAULT_INDIA_ATS_COMPANIES: list[dict[str, Any]] = [
    {"name": "Razorpay", "careers_url": "https://job-boards.greenhouse.io/razorpaysoftwareprivatelimited", "provider": "greenhouse", "enabled": True},
    {"name": "Freshworks", "careers_url": "https://careers.smartrecruiters.com/freshworks", "provider": "smartrecruiters", "enabled": True},
    {"name": "Atlassian", "careers_url": "https://www.atlassian.com/company/careers/all-jobs", "provider": "atlassian", "enabled": True},
    {"name": "CRED", "careers_url": "https://jobs.lever.co/cred", "provider": "lever", "enabled": True},
    {"name": "Stripe", "careers_url": "https://job-boards.greenhouse.io/stripe", "provider": "greenhouse", "enabled": True},
]


class JobSourceError(RuntimeError):
    def __init__(self, code: str, message: str, *, retryable: bool = False) -> None:
        super().__init__(message)
        self.code = code
        self.retryable = retryable


class JobSource(Protocol):
    name: str

    async def fetch_jobs(self, criteria: SearchCriteria) -> tuple[list[JobRecord], list[str]]:
        """Return (normalized_jobs, non_fatal_warnings)."""
        ...


class CareerEngineJobSource:
    """Default $0 adapter reusing HireLoop's existing stateless Career Engine (:8001)."""

    name = "career_engine"

    async def fetch_jobs(self, criteria: SearchCriteria) -> tuple[list[JobRecord], list[str]]:
        client = get_career_ops_client()
        companies = criteria.tracked_companies or DEFAULT_INDIA_ATS_COMPANIES
        positive = [t.strip() for t in [*criteria.titles, *criteria.keywords] if t and t.strip()]

        portals_config: dict[str, Any] = {
            "tracked_companies": companies,
            "job_boards": [],
            "max_posting_age_days": criteria.posted_within_days,
        }
        if positive:
            portals_config["title_filter"] = {"positive": positive, "negative": ["Recruiter", "Sales"]}
        if criteria.location and criteria.location.lower() not in {"any", "anywhere", "all"}:
            allow = [criteria.location]
            if criteria.work_arrangement == "remote":
                allow.append("Remote")
            portals_config["location_filter"] = {"allow": allow, "remote_title_fallback": True}

        try:
            data = await client.scan_jobs(
                {
                    "portals_config": portals_config,
                    "prior_scan_history": [],
                    "options": {"since_days": criteria.posted_within_days, "run_repost_detector": True},
                },
                timeout_seconds=120.0,
            )
        except CareerOpsError as exc:
            raise JobSourceError(exc.error_code, exc.message, retryable=exc.retryable) from exc

        warnings: list[str] = []
        if data.get("partial_failure"):
            warnings.append(f"Partial scan failure on {len(data.get('errors') or [])} board(s).")

        records: list[JobRecord] = []
        for raw in (data.get("jobs") or [])[: criteria.max_results]:
            url = str(raw.get("url") or "").strip()
            if not url:
                continue
            sal = raw.get("salary")
            sal_str = str(sal).strip() if sal not in (None, "") else None
            records.append(
                JobRecord(
                    provider=f"career_engine:{raw.get('source_provider') or 'ats'}",
                    provider_job_id=str(raw.get("canonical_key") or url),
                    title=str(raw.get("title") or "Untitled Role"),
                    company=str(raw.get("company") or "Unknown"),
                    location=str(raw.get("location") or "Not specified"),
                    work_arrangement=infer_work_arrangement(
                        raw.get("workplace_type"), str(raw.get("location") or ""), str(raw.get("title") or "")
                    ),
                    salary=sal_str,
                    posted_at=str(raw.get("posted_at")) if raw.get("posted_at") else None,
                    job_url=url,
                    application_url=url,
                    description=str(raw.get("description")) if raw.get("description") else None,
                    source_metadata={
                        "trust_score": raw.get("trust_score"),
                        "liveness_status": raw.get("liveness_status", "unchecked"),
                    },
                )
            )
        return records, warnings


class AdzunaJobSource:
    """Optional Adzuna Jobs API adapter (requires ADZUNA_APP_ID & ADZUNA_APP_KEY)."""

    name = "adzuna"

    def __init__(self) -> None:
        self._app_id = os.getenv("ADZUNA_APP_ID", "").strip()
        self._app_key = os.getenv("ADZUNA_APP_KEY", "").strip()

    async def fetch_jobs(self, criteria: SearchCriteria) -> tuple[list[JobRecord], list[str]]:
        if not self._app_id or not self._app_key or self._app_id.startswith("replace_with_"):
            raise JobSourceError(
                "PROVIDER_NOT_CONFIGURED",
                "Adzuna credentials missing. Set ADZUNA_APP_ID and ADZUNA_APP_KEY in .env.",
            )
        query = " ".join([*criteria.titles, *criteria.keywords]).strip() or "Software Engineer"
        country = criteria.country_code.lower()
        per_page = min(criteria.max_results, 50)
        url = f"https://api.adzuna.com/v1/api/jobs/{country}/search/1"
        params: dict[str, Any] = {
            "app_id": self._app_id,
            "app_key": self._app_key,
            "what": query,
            "results_per_page": per_page,
            "max_days_old": criteria.posted_within_days,
            "content-type": "application/json",
        }
        if criteria.location and criteria.location.lower() not in {"any", "anywhere", "all", "india"}:
            params["where"] = criteria.location

        try:
            async with httpx.AsyncClient(timeout=20.0) as client:
                resp = await client.get(url, params=params)
            if resp.status_code == 429:
                raise JobSourceError("PROVIDER_RATE_LIMITED", "Adzuna API rate limit reached.", retryable=True)
            if resp.status_code in {401, 403}:
                raise JobSourceError("PROVIDER_AUTH_FAILED", "Invalid Adzuna credentials.")
            resp.raise_for_status()
            payload = resp.json()
        except httpx.HTTPError as exc:
            raise JobSourceError(
                "PROVIDER_UPSTREAM_ERROR",
                f"Adzuna API request failed: {exc}",
                retryable=True,
            ) from exc

        records: list[JobRecord] = []
        for item in (payload.get("results") or [])[: criteria.max_results]:
            redirect_url = str(item.get("redirect_url") or "").strip()
            if not redirect_url:
                continue
            s_min, s_max = item.get("salary_min"), item.get("salary_max")
            salary = f"{int(s_min)} - {int(s_max)}" if s_min and s_max else (str(int(s_min or s_max)) if (s_min or s_max) else None)
            loc = (item.get("location") or {}).get("display_name") or "Not specified"
            comp = (item.get("company") or {}).get("display_name") or "Unknown"
            records.append(
                JobRecord(
                    provider="adzuna",
                    provider_job_id=str(item.get("id") or redirect_url),
                    title=str(item.get("title") or "Untitled Role"),
                    company=str(comp),
                    location=str(loc),
                    work_arrangement=infer_work_arrangement(None, str(loc), str(item.get("title") or "")),
                    salary=salary,
                    posted_at=str(item.get("created") or "")[:10] or None,
                    job_url=redirect_url,
                    application_url=redirect_url,
                    description=str(item.get("description") or "") or None,
                    source_metadata={"attribution": "Jobs by Adzuna"},
                )
            )
        return records, ["Adzuna returns JD snippets; display 'Jobs by Adzuna' attribution per ToS."]


class TheirStackJobSource:
    """Optional TheirStack API adapter (requires THEIRSTACK_API_KEY; 1 credit/job)."""

    name = "theirstack"

    def __init__(self) -> None:
        self._api_key = os.getenv("THEIRSTACK_API_KEY", "").strip()

    async def fetch_jobs(self, criteria: SearchCriteria) -> tuple[list[JobRecord], list[str]]:
        if not self._api_key or self._api_key.startswith("replace_with_"):
            raise JobSourceError(
                "PROVIDER_NOT_CONFIGURED",
                "TheirStack API key missing. Set THEIRSTACK_API_KEY in .env.",
            )
        body: dict[str, Any] = {
            "posted_at_max_age_days": criteria.posted_within_days,
            "job_country_code_or": [criteria.country_code.upper()],
            "limit": min(criteria.max_results, 25),
        }
        if criteria.titles or criteria.keywords:
            body["job_title_or"] = [*criteria.titles, *criteria.keywords]
        if criteria.work_arrangement == "remote":
            body["remote"] = True

        headers = {"Authorization": f"Bearer {self._api_key}", "Content-Type": "application/json"}
        try:
            async with httpx.AsyncClient(timeout=25.0) as client:
                resp = await client.post("https://api.theirstack.com/v1/jobs/search", json=body, headers=headers)
            if resp.status_code == 429:
                raise JobSourceError("PROVIDER_RATE_LIMITED", "TheirStack rate limit or credit cap hit.", retryable=True)
            if resp.status_code in {401, 403}:
                raise JobSourceError("PROVIDER_AUTH_FAILED", "Invalid THEIRSTACK_API_KEY.")
            resp.raise_for_status()
            payload = resp.json()
        except httpx.HTTPError as exc:
            raise JobSourceError(
                "PROVIDER_UPSTREAM_ERROR",
                f"TheirStack API request failed: {exc}",
                retryable=True,
            ) from exc

        records: list[JobRecord] = []
        for item in payload.get("data") or []:
            url = str(item.get("final_url") or item.get("url") or "").strip()
            if not url:
                continue
            loc = str(item.get("location") or item.get("country") or "Not specified")
            mode = "remote" if item.get("remote") is True else ("hybrid" if item.get("hybrid") is True else None)
            records.append(
                JobRecord(
                    provider="theirstack",
                    provider_job_id=str(item.get("id") or url),
                    title=str(item.get("job_title") or "Untitled Role"),
                    company=str(item.get("company") or "Unknown"),
                    location=loc,
                    work_arrangement=infer_work_arrangement(mode, loc, str(item.get("job_title") or "")),
                    salary=str(item.get("salary_string")) if item.get("salary_string") else None,
                    posted_at=str(item.get("date_posted") or "")[:10] or None,
                    job_url=url,
                    application_url=str(item.get("final_url") or url),
                    description=str(item.get("description") or "") or None,
                    source_metadata={"source_url": item.get("source_url")},
                )
            )
        return records, []


class SerpApiGoogleJobsSource:
    """Optional SerpApi Google Jobs adapter (requires SERPAPI_API_KEY)."""

    name = "serpapi_google_jobs"

    def __init__(self) -> None:
        self._api_key = os.getenv("SERPAPI_API_KEY", "").strip()

    async def fetch_jobs(self, criteria: SearchCriteria) -> tuple[list[JobRecord], list[str]]:
        if not self._api_key or self._api_key.startswith("replace_with_"):
            raise JobSourceError(
                "PROVIDER_NOT_CONFIGURED",
                "SerpApi key missing. Set SERPAPI_API_KEY in .env.",
            )
        q_parts = [*criteria.titles, *criteria.keywords]
        if criteria.work_arrangement == "remote":
            q_parts.append("remote")
        params: dict[str, Any] = {
            "engine": "google_jobs",
            "q": " ".join(q_parts).strip() or "Software Engineer",
            "location": criteria.location or "India",
            "gl": criteria.country_code.lower(),
            "hl": "en",
            "api_key": self._api_key,
        }
        try:
            async with httpx.AsyncClient(timeout=25.0) as client:
                resp = await client.get("https://serpapi.com/search.json", params=params)
            if resp.status_code == 429:
                raise JobSourceError("PROVIDER_RATE_LIMITED", "SerpApi monthly/rate limit hit.", retryable=True)
            if resp.status_code in {401, 403}:
                raise JobSourceError("PROVIDER_AUTH_FAILED", "Invalid SERPAPI_API_KEY.")
            resp.raise_for_status()
            payload = resp.json()
        except httpx.HTTPError as exc:
            raise JobSourceError(
                "PROVIDER_UPSTREAM_ERROR",
                f"SerpApi request failed: {exc}",
                retryable=True,
            ) from exc

        records: list[JobRecord] = []
        for item in (payload.get("jobs_results") or [])[: criteria.max_results]:
            apply_opts = item.get("apply_options") or []
            apply_url = str(apply_opts[0].get("link") or "") if apply_opts and isinstance(apply_opts[0], dict) else ""
            share_url = str(item.get("share_link") or apply_url or "").strip()
            if not share_url:
                continue
            ext = item.get("detected_extensions") or {}
            mode = "remote" if ext.get("work_from_home") else None
            records.append(
                JobRecord(
                    provider="serpapi_google_jobs",
                    provider_job_id=str(item.get("job_id") or share_url),
                    title=str(item.get("title") or "Untitled Role"),
                    company=str(item.get("company_name") or "Unknown"),
                    location=str(item.get("location") or "Not specified"),
                    work_arrangement=infer_work_arrangement(mode, str(item.get("location") or ""), str(item.get("title") or "")),
                    salary=str(ext.get("salary")) if ext.get("salary") else None,
                    posted_at=str(ext.get("posted_at")) if ext.get("posted_at") else None,
                    job_url=share_url,
                    application_url=apply_url or share_url,
                    description=str(item.get("description") or "") or None,
                    source_metadata={"via": item.get("via")},
                )
            )
        return records, []


def build_job_source(provider: str) -> JobSource:
    registry: dict[str, type[Any]] = {
        "career_engine": CareerEngineJobSource,
        "adzuna": AdzunaJobSource,
        "theirstack": TheirStackJobSource,
        "serpapi_google_jobs": SerpApiGoogleJobsSource,
    }
    cls = registry.get(provider)
    if cls is None:
        raise JobSourceError("UNKNOWN_PROVIDER", f"Unsupported provider: {provider}")
    return cls()