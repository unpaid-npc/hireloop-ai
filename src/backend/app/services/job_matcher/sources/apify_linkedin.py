from __future__ import annotations

from typing import Any
from urllib.parse import quote_plus

import httpx

from app.services.job_matcher.normalizer import infer_work_arrangement
from app.services.job_matcher.schemas import JobRecord, SearchCriteria
from app.services.job_matcher.sources.base import (
    _EXPERIENCE_QUERY_MARKERS,
    DEFAULT_APIFY_LINKEDIN_ACTOR_ID,
    JobSourceError,
    _normalize_india_search_location,
    _read_env_setting,
    _redact_secret,
    matches_company_filter,
    parse_company_filter_terms,
)

MAX_APIFY_LINKEDIN_RESULTS = 50
APIFY_SYNC_TIMEOUT_SECONDS = 85.0


class ApifyLinkedInJobSource:
    """Optional managed Apify LinkedIn public guest search adapter (never uses personal cookies/logins)."""

    name = "apify_linkedin"

    def __init__(self) -> None:
        self._token = _read_env_setting("APIFY_TOKEN")
        raw_actor = _read_env_setting("APIFY_LINKEDIN_ACTOR_ID") or DEFAULT_APIFY_LINKEDIN_ACTOR_ID
        self._actor_id = raw_actor.replace("/", "~")

    @staticmethod
    def _format_salary(raw_salary: Any) -> str | None:
        if raw_salary is None:
            return None
        if isinstance(raw_salary, list):
            parts = [
                str(p).strip() for p in raw_salary if p not in (None, "") and str(p).strip()
            ]
            return " - ".join(parts) if parts else None
        if isinstance(raw_salary, dict):
            s_min = raw_salary.get("min") or raw_salary.get("minSalary")
            s_max = raw_salary.get("max") or raw_salary.get("maxSalary")
            if s_min and s_max:
                return f"{s_min} - {s_max}"
            val = s_min or s_max or raw_salary.get("text")
            return str(val).strip() if val else None
        text = str(raw_salary).strip()
        return text or None

    async def fetch_jobs(self, criteria: SearchCriteria) -> tuple[list[JobRecord], list[str]]:
        if not self._token or self._token.startswith("replace_with_"):
            raise JobSourceError(
                "PROVIDER_NOT_CONFIGURED",
                "Set APIFY_TOKEN in .env to fetch LinkedIn jobs via Apify.",
            )

        norm_location, add_remote_kw = _normalize_india_search_location(criteria.location)
        company_terms = parse_company_filter_terms(criteria.company_filter)
        q_parts = [t.strip() for t in [*criteria.titles, *criteria.keywords] if t and t.strip()]
        if company_terms:
            joined_lower = " ".join(q_parts).lower()
            missing_companies = [t for t in company_terms if t.lower() not in joined_lower]
            if missing_companies:
                q_parts = [*missing_companies, *q_parts]

        if (criteria.work_arrangement == "remote" or add_remote_kw) and not any(
            p.lower() == "remote" for p in q_parts
        ):
            q_parts.append("remote")
        keywords = " ".join(q_parts).strip() or "Software Engineer"
        if criteria.experience_level == "fresher" and not any(
            marker in keywords.lower() for marker in _EXPERIENCE_QUERY_MARKERS
        ):
            keywords = f"{keywords} intern entry level"

        limit = max(1, min(criteria.max_results, MAX_APIFY_LINKEDIN_RESULTS))
        date_posted = "pastWeek" if criteria.posted_within_days <= 7 else "pastMonth"
        tpr_param = "&f_TPR=r604800" if date_posted == "pastWeek" else "&f_TPR=r2592000"
        exp_filter = "&f_E=1%2C2" if criteria.experience_level == "fresher" else ""
        public_search_url = (
            f"https://www.linkedin.com/jobs/search/?keywords={quote_plus(keywords)}"
            f"&location={quote_plus(norm_location)}{tpr_param}{exp_filter}"
        )
        actor_input: dict[str, Any] = {
            "keywords": keywords,
            "location": norm_location,
            "count": limit,
            "limitPerSource": limit,
            "scrapeCompany": False,
            "datePosted": date_posted,
            "urls": [public_search_url],
        }
        endpoint = f"https://api.apify.com/v2/acts/{self._actor_id}/run-sync-get-dataset-items"

        try:
            async with httpx.AsyncClient(timeout=APIFY_SYNC_TIMEOUT_SECONDS) as client:
                resp = await client.post(
                    endpoint,
                    params={"token": self._token},
                    json=actor_input,
                )
            if resp.status_code == 429:
                raise JobSourceError(
                    "PROVIDER_RATE_LIMITED",
                    "Apify API rate limit or compute quota reached.",
                    retryable=True,
                )
            if resp.status_code in {401, 403}:
                raise JobSourceError(
                    "PROVIDER_AUTH_FAILED",
                    "Invalid APIFY_TOKEN or unauthorized Apify actor access.",
                )
            resp.raise_for_status()
            payload = resp.json()
        except httpx.TimeoutException:
            warning = (
                "Partial failure: apify_linkedin timed out after 85s; "
                "try narrowing role keywords or city for direct LinkedIn scraping."
            )
            return ([], [warning])
        except httpx.HTTPError as exc:
            safe_err = _redact_secret(str(exc), self._token)
            raise JobSourceError(
                "PROVIDER_UPSTREAM_ERROR",
                f"Apify API request failed: {safe_err}",
                retryable=True,
            ) from exc

        items: list[Any]
        if isinstance(payload, list):
            items = payload
        elif isinstance(payload, dict):
            items = list(payload.get("items") or payload.get("data") or [])
        else:
            items = []

        records: list[JobRecord] = []
        for idx, item in enumerate(items):
            if not isinstance(item, dict):
                continue
            job_url = str(
                item.get("jobUrl")
                or item.get("link")
                or item.get("url")
                or item.get("applyUrl")
                or ""
            ).strip()
            if not job_url:
                continue
            apply_url = str(item.get("applyUrl") or "").strip() or job_url
            title = str(item.get("title") or "Untitled Role").strip() or "Untitled Role"
            company = (
                str(item.get("companyName") or item.get("company") or "Unknown").strip()
                or "Unknown"
            )
            location = (
                str(item.get("location") or norm_location or "Not specified").strip()
                or "Not specified"
            )
            desc = str(item.get("descriptionText") or item.get("description") or "").strip() or None
            posted_at = str(item.get("postedAt") or item.get("publishedAt") or "").strip() or None
            salary = self._format_salary(item.get("salary") or item.get("salaryInfo"))
            raw_mode = (
                str(item.get("workplaceType") or item.get("employmentType") or "").strip() or None
            )

            records.append(
                JobRecord(
                    provider="apify_linkedin",
                    provider_job_id=str(item.get("id") or item.get("jobId") or job_url or idx),
                    title=title,
                    company=company,
                    location=location,
                    work_arrangement=infer_work_arrangement(raw_mode, location, title),
                    salary=salary,
                    posted_at=posted_at,
                    job_url=job_url,
                    application_url=apply_url,
                    description=desc,
                    source_metadata={"via": "LinkedIn (Apify)"},
                )
            )

        if company_terms:
            records = [
                rec
                for rec in records
                if matches_company_filter(rec.company, criteria.company_filter)
            ]

        return records[: criteria.max_results], []
