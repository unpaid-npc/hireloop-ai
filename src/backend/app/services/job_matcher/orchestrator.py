# app/services/job_matcher/orchestrator.py
from __future__ import annotations

import hashlib
import json
import logging
import os
from datetime import UTC, datetime

from app.core.logging import get_logger, log_structured
from app.services.cache import get_cache_service
from app.services.job_matcher.evaluation.evaluator import ResumeJobEvaluator
from app.services.job_matcher.normalizer import (
    infer_work_arrangement,
    normalize_and_deduplicate_jobs,
)
from app.services.job_matcher.schemas import (
    JobRecord,
    MatchRunRequest,
    MatchRunResponse,
    MatchSearchRequest,
    MatchSearchResponse,
    SearchCriteria,
)
from app.services.job_matcher.sources import (
    build_job_source,
    resolve_default_broad_provider,
)

logger = get_logger("hireloop.job_matcher")


def _normalized_criteria_json(criteria: SearchCriteria) -> str:
    norm = {
        "titles": sorted(
            {" ".join(t.split()).lower() for t in criteria.titles if t and t.strip()}
        ),
        "keywords": sorted(
            {" ".join(k.split()).lower() for k in criteria.keywords if k and k.strip()}
        ),
        "location": " ".join((criteria.location or "India").split()).lower(),
        "country_code": (criteria.country_code or "in").strip().lower(),
        "work_arrangement": criteria.work_arrangement,
        "experience_level": criteria.experience_level,
        "posted_within_days": criteria.posted_within_days,
        "max_results": criteria.max_results,
        "company_filter": " ".join((criteria.company_filter or "").split()).lower() or None,
        "portal_preference": " ".join((criteria.portal_preference or "").split()).lower() or None,
        "tracked_companies": criteria.tracked_companies,
    }
    return json.dumps(norm, sort_keys=True, separators=(",", ":"), default=str)


def _cache_key(provider: str, criteria_json: str) -> str:
    digest = hashlib.sha256(f"{provider}:{criteria_json}".encode()).hexdigest()[:32]
    return f"job_matcher_fetch:{digest}"


def _has_partial_failure(warnings: list[str]) -> bool:
    return any("partial" in w.lower() and "failure" in w.lower() for w in warnings)


async def run_job_search_workflow(req: MatchSearchRequest) -> MatchSearchResponse:
    """Fast zero-LLM job discovery across configured sources with 15-minute TTL cache."""
    resolved_provider = (
        resolve_default_broad_provider() if req.provider == "auto" else req.provider
    )
    ttl_seconds = int(os.getenv("JOB_MATCHER_CACHE_TTL_SECONDS", "900"))
    cache = get_cache_service()
    key = _cache_key(resolved_provider, _normalized_criteria_json(req.criteria))

    if not req.bypass_cache:
        cached = await cache.get_json(key)
        if isinstance(cached, dict) and isinstance(cached.get("jobs"), list):
            cached_jobs = [JobRecord.model_validate(j) for j in cached["jobs"]]
            unique_cached = normalize_and_deduplicate_jobs(cached_jobs)
            cached_warnings = list(cached.get("warnings") or [])
            log_structured(
                logger,
                logging.INFO,
                "[HireLoop] Fast job search cache hit",
                provider=resolved_provider,
                total_found=len(unique_cached),
                cache_hit=True,
            )
            return MatchSearchResponse(
                provider=resolved_provider,
                cache_hit=True,
                total_found=len(unique_cached),
                jobs=unique_cached,
                warnings=cached_warnings,
            )

    source = build_job_source(resolved_provider)
    raw_jobs, src_warnings = await source.fetch_jobs(req.criteria)
    unique_jobs = normalize_and_deduplicate_jobs(raw_jobs)
    warnings = list(src_warnings)

    if unique_jobs and not _has_partial_failure(warnings):
        await cache.set_json(
            key,
            {
                "jobs": [j.model_dump() for j in unique_jobs],
                "warnings": warnings,
            },
            ttl_seconds=ttl_seconds,
        )

    log_structured(
        logger,
        logging.INFO,
        "[HireLoop] Fast job search completed",
        provider=resolved_provider,
        fetched=len(raw_jobs),
        total_found=len(unique_jobs),
        cache_hit=False,
    )
    return MatchSearchResponse(
        provider=resolved_provider,
        cache_hit=False,
        total_found=len(unique_jobs),
        jobs=unique_jobs,
        warnings=warnings,
    )


async def run_job_match_workflow(req: MatchRunRequest, *, resume_text: str) -> MatchRunResponse:
    if not resume_text or not resume_text.strip():
        raise ValueError("Resume text is required to evaluate job matches.")

    resolved_provider = (
        resolve_default_broad_provider() if req.provider == "auto" else req.provider
    )
    raw_max_eval = (os.getenv("JOB_MATCHER_MAX_EVAL_JOBS") or "").strip()
    if raw_max_eval:
        max_eval = max(1, min(int(raw_max_eval), 100))
    else:
        max_eval = max(1, min(max(60, req.criteria.max_results), 100))
    ttl_seconds = int(os.getenv("JOB_MATCHER_CACHE_TTL_SECONDS", "900"))
    cache = get_cache_service()
    warnings: list[str] = []
    cache_hit = False

    if req.prefetched_jobs is not None:
        raw_jobs: list[JobRecord] = []
        for idx, item in enumerate(req.prefetched_jobs):
            job_url = str(
                item.get("job_url")
                or item.get("url")
                or item.get("application_url")
                or item.get("canonical_key")
                or ""
            ).strip()
            if not job_url:
                continue
            app_url = str(item.get("application_url") or "").strip() or job_url
            raw_mode = item.get("work_arrangement") or item.get("workplace_type")
            mode_hint = None if raw_mode in (None, "", "unknown") else str(raw_mode)
            meta = item.get("source_metadata")
            raw_jobs.append(
                JobRecord(
                    provider=str(
                        item.get("provider") or item.get("source_provider") or resolved_provider
                    ),
                    provider_job_id=str(
                        item.get("provider_job_id") or item.get("canonical_key") or job_url or idx
                    ),
                    title=str(item.get("title") or "Untitled Role"),
                    company=str(item.get("company") or "Unknown"),
                    location=str(item.get("location") or "Not specified"),
                    work_arrangement=infer_work_arrangement(
                        mode_hint, str(item.get("location") or ""), str(item.get("title") or "")
                    ),
                    salary=str(item.get("salary")) if item.get("salary") else None,
                    posted_at=str(item.get("posted_at")) if item.get("posted_at") else None,
                    job_url=job_url,
                    application_url=app_url,
                    description=str(item.get("description")) if item.get("description") else None,
                    source_metadata=dict(meta) if isinstance(meta, dict) else {},
                )
            )
    else:
        key = _cache_key(resolved_provider, _normalized_criteria_json(req.criteria))
        cached = None if req.bypass_cache else await cache.get_json(key)
        if isinstance(cached, dict) and isinstance(cached.get("jobs"), list):
            cache_hit = True
            raw_jobs = [JobRecord.model_validate(j) for j in cached["jobs"]]
            warnings.extend(cached.get("warnings") or [])
        else:
            source = build_job_source(resolved_provider)
            raw_jobs, src_warnings = await source.fetch_jobs(req.criteria)
            warnings.extend(src_warnings)
            if raw_jobs and not _has_partial_failure(src_warnings):
                await cache.set_json(
                    key,
                    {"jobs": [j.model_dump() for j in raw_jobs], "warnings": src_warnings},
                    ttl_seconds=ttl_seconds,
                )

    unique_jobs = normalize_and_deduplicate_jobs(raw_jobs)
    to_evaluate = unique_jobs[:max_eval]
    if len(unique_jobs) > max_eval:
        warnings.append(f"Evaluated top {max_eval} of {len(unique_jobs)} unique postings (JOB_MATCHER_MAX_EVAL_JOBS cap).")

    evaluator = ResumeJobEvaluator()
    results = await evaluator.evaluate_batch(
        to_evaluate, resume_text, req.preferences, req.min_score
    )
    results.sort(
        key=lambda r: (r.match_score, r.evaluation_mode == "gemini_structured"),
        reverse=True,
    )

    fallback_rows = [r for r in results if r.evaluation_mode == "heuristic_fallback"]
    if fallback_rows:
        has_rate_limit_fallback = any(
            "[rate-limited fallback]" in (r.why_it_matches or "").lower()
            for r in fallback_rows
        )
        if has_rate_limit_fallback:
            warnings.append(
                f"Gemini rate limit reached during batch evaluation; {len(fallback_rows)} of "
                f"{len(results)} roles used heuristic fallback estimates (marked Needs Review)."
            )
        else:
            warnings.append(
                f"Heuristic fallback evaluation used for {len(fallback_rows)} of "
                f"{len(results)} roles (marked Needs Review)."
            )

    shortlisted = [r for r in results if r.meets_threshold]
    below = [r for r in results if not r.meets_threshold]

    log_structured(
        logger,
        logging.INFO,
        "[HireLoop] Job match workflow completed",
        provider=resolved_provider,
        fetched=len(raw_jobs),
        unique=len(unique_jobs),
        evaluated=len(results),
        shortlisted=len(shortlisted),
        cache_hit=cache_hit,
    )

    return MatchRunResponse(
        provider=resolved_provider,
        retrieved_at=datetime.now(UTC).isoformat(),
        min_score=req.min_score,
        total_fetched=len(raw_jobs),
        total_deduplicated=len(unique_jobs),
        total_evaluated=len(results),
        shortlisted_count=len(shortlisted),
        below_threshold_count=len(below),
        cache_hit=cache_hit,
        warnings=warnings,
        shortlisted=shortlisted,
        below_threshold=below,
    )