from __future__ import annotations

from typing import Any

import httpx

from app.services.job_matcher.normalizer import infer_work_arrangement
from app.services.job_matcher.schemas import JobRecord, SearchCriteria
from app.services.job_matcher.sources.base import (
    JobSourceError,
    _read_env_setting,
    matches_company_filter,
    parse_company_filter_terms,
)


class AdzunaJobSource:
    """Optional Adzuna Jobs API adapter (requires ADZUNA_APP_ID & ADZUNA_APP_KEY)."""

    name = "adzuna"

    def __init__(self) -> None:
        self._app_id = _read_env_setting("ADZUNA_APP_ID")
        self._app_key = _read_env_setting("ADZUNA_APP_KEY")

    async def fetch_jobs(self, criteria: SearchCriteria) -> tuple[list[JobRecord], list[str]]:
        if not self._app_id or not self._app_key or self._app_id.startswith("replace_with_"):
            raise JobSourceError(
                "PROVIDER_NOT_CONFIGURED",
                "Adzuna credentials missing. Set ADZUNA_APP_ID and ADZUNA_APP_KEY in .env.",
            )
        company_terms = parse_company_filter_terms(criteria.company_filter)
        q_parts = [*company_terms, *criteria.titles, *criteria.keywords]
        query = " ".join(p.strip() for p in q_parts if p and p.strip()) or "Software Engineer"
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
        if criteria.location and criteria.location.lower() not in {
            "any",
            "anywhere",
            "all",
            "india",
            "all india",
        }:
            params["where"] = criteria.location

        try:
            async with httpx.AsyncClient(timeout=20.0) as client:
                resp = await client.get(url, params=params)
            if resp.status_code == 429:
                raise JobSourceError(
                    "PROVIDER_RATE_LIMITED",
                    "Adzuna API rate limit reached.",
                    retryable=True,
                )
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
        for item in payload.get("results") or []:
            redirect_url = str(item.get("redirect_url") or "").strip()
            if not redirect_url:
                continue
            s_min, s_max = item.get("salary_min"), item.get("salary_max")
            salary = (
                f"{int(s_min)} - {int(s_max)}"
                if s_min and s_max
                else (str(int(s_min or s_max)) if (s_min or s_max) else None)
            )
            loc = (item.get("location") or {}).get("display_name") or "Not specified"
            comp = str((item.get("company") or {}).get("display_name") or "Unknown")
            records.append(
                JobRecord(
                    provider="adzuna",
                    provider_job_id=str(item.get("id") or redirect_url),
                    title=str(item.get("title") or "Untitled Role"),
                    company=comp,
                    location=str(loc),
                    work_arrangement=infer_work_arrangement(
                        None, str(loc), str(item.get("title") or "")
                    ),
                    salary=salary,
                    posted_at=str(item.get("created") or "")[:10] or None,
                    job_url=redirect_url,
                    application_url=redirect_url,
                    description=str(item.get("description") or "") or None,
                    source_metadata={"attribution": "Jobs by Adzuna"},
                )
            )
        if company_terms:
            records.sort(
                key=lambda rec: (
                    0 if matches_company_filter(rec.company, criteria.company_filter) else 1
                )
            )
        return records[: criteria.max_results], [
            "Adzuna returns JD snippets; display 'Jobs by Adzuna' attribution per ToS."
        ]
