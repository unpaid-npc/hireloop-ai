from __future__ import annotations

import asyncio
import sys
from itertools import zip_longest

from app.services.job_matcher.normalizer import normalize_and_deduplicate_jobs
from app.services.job_matcher.schemas import JobRecord, SearchCriteria
from app.services.job_matcher.sources.base import (
    JobSource,
    JobSourceError,
    _is_env_configured,
    matches_company_filter,
    parse_company_filter_terms,
)

_COMBINED_SUBPROVIDER_ORDER: tuple[tuple[str, tuple[str, ...]], ...] = (
    ("serpapi_google_jobs", ("SERPAPI_API_KEY",)),
    ("apify_linkedin", ("APIFY_TOKEN",)),
    ("career_engine", ()),
    ("adzuna", ("ADZUNA_APP_ID", "ADZUNA_APP_KEY")),
    ("theirstack", ("THEIRSTACK_API_KEY",)),
)

_FAST_COMBINED_SUBPROVIDER_ORDER: tuple[tuple[str, tuple[str, ...]], ...] = (
    ("serpapi_google_jobs", ("SERPAPI_API_KEY",)),
    ("career_engine", ()),
    ("adzuna", ("ADZUNA_APP_ID", "ADZUNA_APP_KEY")),
    ("theirstack", ("THEIRSTACK_API_KEY",)),
)


def _interleave_buckets(buckets: list[list[JobRecord]]) -> list[JobRecord]:
    merged: list[JobRecord] = []
    for row in zip_longest(*buckets):
        for item in row:
            if item is not None:
                merged.append(item)
    return merged


class AllPortalsCombinedJobSource:
    """Concurrently queries all configured sources (Google Jobs + LinkedIn + Direct ATS + India APIs)."""

    name = "all_portals"
    _subprovider_order: tuple[tuple[str, tuple[str, ...]], ...] = _COMBINED_SUBPROVIDER_ORDER

    def __init__(
        self,
        *,
        sources: list[JobSource] | None = None,
        per_source_timeout_seconds: float = 105.0,
    ) -> None:
        self._explicit_sources = sources
        self._per_source_timeout_seconds = per_source_timeout_seconds

    def _resolve_active_sources(self) -> list[JobSource]:
        if self._explicit_sources is not None:
            return list(self._explicit_sources)

        pkg = sys.modules.get("app.services.job_matcher.sources")
        builder = getattr(pkg, "build_job_source", None)
        if builder is None:
            from app.services.job_matcher.sources import build_job_source as builder

        active: list[JobSource] = []
        for provider_id, required_vars in self._subprovider_order:
            if required_vars and not _is_env_configured(*required_vars):
                continue
            active.append(builder(provider_id))
        return active

    async def _run_one(
        self,
        source: JobSource,
        criteria: SearchCriteria,
    ) -> tuple[list[JobRecord], list[str]]:
        return await asyncio.wait_for(
            source.fetch_jobs(criteria),
            timeout=self._per_source_timeout_seconds,
        )

    async def fetch_jobs(self, criteria: SearchCriteria) -> tuple[list[JobRecord], list[str]]:
        active_sources = self._resolve_active_sources()
        if not active_sources:
            raise JobSourceError(
                "PROVIDER_NOT_CONFIGURED",
                f"No job sources are configured for {self.name}.",
            )

        outcomes = await asyncio.gather(
            *(self._run_one(src, criteria) for src in active_sources),
            return_exceptions=True,
        )

        buckets: list[list[JobRecord]] = []
        warnings: list[str] = []
        errors: list[Exception] = []

        for src, outcome in zip(active_sources, outcomes, strict=True):
            src_name = getattr(src, "name", type(src).__name__)
            if isinstance(outcome, BaseException):
                err = outcome if isinstance(outcome, Exception) else RuntimeError(str(outcome))
                errors.append(err)
                warnings.append(
                    f"Partial failure: {src_name} unavailable ({err}); returning jobs from remaining portals."
                )
                continue

            src_jobs, src_warnings = outcome
            if src_jobs:
                buckets.append(src_jobs)
            warnings.extend(src_warnings)

        if len(errors) == len(active_sources):
            first_err = errors[0]
            if isinstance(first_err, JobSourceError):
                raise first_err
            raise JobSourceError(
                "ALL_PORTALS_FAILED",
                f"All configured job portals failed: {first_err}",
                retryable=True,
            ) from first_err

        interleaved = _interleave_buckets(buckets)
        deduped = normalize_and_deduplicate_jobs(interleaved)

        company_terms = parse_company_filter_terms(criteria.company_filter)
        if company_terms:
            matched = [
                rec
                for rec in deduped
                if matches_company_filter(rec.company, criteria.company_filter)
            ]
            deduped = matched if matched else deduped

        return deduped[: criteria.max_results], warnings


class FastPortalsCombinedJobSource(AllPortalsCombinedJobSource):
    """Concurrently queries only fast sources (Google Jobs + Direct ATS + India APIs), excluding slow Apify LinkedIn."""

    name = "fast_portals"
    _subprovider_order = _FAST_COMBINED_SUBPROVIDER_ORDER

    def __init__(
        self,
        *,
        sources: list[JobSource] | None = None,
        per_source_timeout_seconds: float = 35.0,
    ) -> None:
        filtered = (
            [s for s in sources if getattr(s, "name", "") != "apify_linkedin"]
            if sources is not None
            else None
        )
        super().__init__(
            sources=filtered,
            per_source_timeout_seconds=per_source_timeout_seconds,
        )
