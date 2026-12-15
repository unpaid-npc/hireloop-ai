from __future__ import annotations

from typing import Any

from app.services.career_ops_client import CareerOpsError
from app.services.job_matcher.normalizer import infer_work_arrangement
from app.services.job_matcher.schemas import JobRecord, SearchCriteria
from app.services.job_matcher.sources.base import (
    DEFAULT_INDIA_ATS_COMPANIES,
    INDIA_BROAD_LOCATIONS,
    JobSourceError,
    matches_company_filter,
    parse_company_filter_terms,
    resolve_career_ops_client,
)

_CAREER_ENGINE_FRESHER_NEGATIVES: tuple[str, ...] = (
    "Senior",
    "Principal",
    "Staff",
    "Manager",
    "Director",
    "Lead",
    "Head of",
)


class CareerEngineJobSource:
    """Default $0 adapter reusing HireLoop's existing stateless Career Engine (:8001)."""

    name = "career_engine"

    async def fetch_jobs(self, criteria: SearchCriteria) -> tuple[list[JobRecord], list[str]]:
        client = resolve_career_ops_client()
        base_companies = criteria.tracked_companies or DEFAULT_INDIA_ATS_COMPANIES
        company_terms = parse_company_filter_terms(criteria.company_filter)
        if company_terms:
            matched_boards = [
                c
                for c in base_companies
                if matches_company_filter(str(c.get("name") or ""), criteria.company_filter)
            ]
            if not matched_boards:
                return [], []
            companies = matched_boards
        else:
            companies = base_companies

        positive = [t.strip() for t in [*criteria.titles, *criteria.keywords] if t and t.strip()]

        portals_config: dict[str, Any] = {
            "tracked_companies": companies,
            "job_boards": [],
        }
        options: dict[str, Any] = {"run_repost_detector": True}
        if criteria.posted_within_days < 30:
            portals_config["max_posting_age_days"] = criteria.posted_within_days
            options["since_days"] = criteria.posted_within_days

        negative = ["Recruiter", "Sales"]
        if criteria.experience_level == "fresher":
            negative.extend(_CAREER_ENGINE_FRESHER_NEGATIVES)
        if positive or criteria.experience_level == "fresher":
            portals_config["title_filter"] = {"positive": positive, "negative": negative}

        raw_loc = (criteria.location or "").strip()
        loc_lower = raw_loc.lower()
        if raw_loc and loc_lower not in {"any", "anywhere", "all"}:
            if loc_lower in {"all india", "india"}:
                allow = list(INDIA_BROAD_LOCATIONS)
            elif loc_lower in {"delhi ncr", "ncr", "new delhi ncr"}:
                allow = ["Delhi", "New Delhi", "Gurgaon", "Gurugram", "Noida", "NCR"]
                if criteria.work_arrangement == "remote":
                    allow.append("Remote")
            else:
                allow = [raw_loc]
                if criteria.work_arrangement == "remote" and loc_lower != "remote":
                    allow.append("Remote")
            portals_config["location_filter"] = {"allow": allow, "remote_title_fallback": True}

        try:
            data = await client.scan_jobs(
                {
                    "portals_config": portals_config,
                    "prior_scan_history": [],
                    "options": options,
                },
                timeout_seconds=120.0,
            )
        except CareerOpsError as exc:
            raise JobSourceError(exc.error_code, exc.message, retryable=exc.retryable) from exc

        warnings: list[str] = []
        if data.get("partial_failure"):
            warnings.append(f"Partial scan failure on {len(data.get('errors') or [])} board(s).")

        records: list[JobRecord] = []
        for raw in data.get("jobs") or []:
            url = str(raw.get("url") or "").strip()
            if not url:
                continue
            comp_name = str(raw.get("company") or "Unknown")
            if company_terms and not matches_company_filter(comp_name, criteria.company_filter):
                continue
            sal = raw.get("salary")
            sal_str = str(sal).strip() if sal not in (None, "") else None
            records.append(
                JobRecord(
                    provider=f"career_engine:{raw.get('source_provider') or 'ats'}",
                    provider_job_id=str(raw.get("canonical_key") or url),
                    title=str(raw.get("title") or "Untitled Role"),
                    company=comp_name,
                    location=str(raw.get("location") or "Not specified"),
                    work_arrangement=infer_work_arrangement(
                        raw.get("workplace_type"),
                        str(raw.get("location") or ""),
                        str(raw.get("title") or ""),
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
        return records[: criteria.max_results], warnings
