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


class TheirStackJobSource:
    """Optional TheirStack API adapter (requires THEIRSTACK_API_KEY; 1 credit/job)."""

    name = "theirstack"

    def __init__(self) -> None:
        self._api_key = _read_env_setting("THEIRSTACK_API_KEY")

    async def fetch_jobs(self, criteria: SearchCriteria) -> tuple[list[JobRecord], list[str]]:
        if not self._api_key or self._api_key.startswith("replace_with_"):
            raise JobSourceError(
                "PROVIDER_NOT_CONFIGURED",
                "TheirStack API key missing. Set THEIRSTACK_API_KEY in .env.",
            )
        company_terms = parse_company_filter_terms(criteria.company_filter)
        body: dict[str, Any] = {
            "posted_at_max_age_days": criteria.posted_within_days,
            "job_country_code_or": [criteria.country_code.upper()],
            "limit": min(criteria.max_results, 50),
        }
        if criteria.titles or criteria.keywords:
            body["job_title_or"] = [*criteria.titles, *criteria.keywords]
        if company_terms:
            body["company_name_partial_or"] = company_terms
        if criteria.work_arrangement == "remote":
            body["remote"] = True

        headers = {
            "Authorization": f"Bearer {self._api_key}",
            "Content-Type": "application/json",
        }
        try:
            async with httpx.AsyncClient(timeout=25.0) as client:
                resp = await client.post(
                    "https://api.theirstack.com/v1/jobs/search",
                    json=body,
                    headers=headers,
                )
            if resp.status_code == 429:
                raise JobSourceError(
                    "PROVIDER_RATE_LIMITED",
                    "TheirStack rate limit or credit cap hit.",
                    retryable=True,
                )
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
            mode = (
                "remote"
                if item.get("remote") is True
                else ("hybrid" if item.get("hybrid") is True else None)
            )
            records.append(
                JobRecord(
                    provider="theirstack",
                    provider_job_id=str(item.get("id") or url),
                    title=str(item.get("job_title") or "Untitled Role"),
                    company=str(item.get("company") or "Unknown"),
                    location=loc,
                    work_arrangement=infer_work_arrangement(
                        mode, loc, str(item.get("job_title") or "")
                    ),
                    salary=str(item.get("salary_string")) if item.get("salary_string") else None,
                    posted_at=str(item.get("date_posted") or "")[:10] or None,
                    job_url=url,
                    application_url=str(item.get("final_url") or url),
                    description=str(item.get("description") or "") or None,
                    source_metadata={"source_url": item.get("source_url")},
                )
            )
        if company_terms:
            records.sort(
                key=lambda rec: (
                    0 if matches_company_filter(rec.company, criteria.company_filter) else 1
                )
            )
        return records[: criteria.max_results], []
