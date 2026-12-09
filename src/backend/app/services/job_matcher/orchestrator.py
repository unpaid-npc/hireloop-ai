# app/services/job_matcher/orchestrator.py
from __future__ import annotations

import hashlib
import logging
import os
from datetime import UTC, datetime

from app.core.logging import get_logger, log_structured
from app.services.cache import get_cache_service
from app.services.job_matcher.evaluator import ResumeJobEvaluator
from app.services.job_matcher.normalizer import (
    infer_work_arrangement,
    normalize_and_deduplicate_jobs,
)
from app.services.job_matcher.schemas import (
    JobRecord,
    MatchRunRequest,
    MatchRunResponse,
)
from app.services.job_matcher.sources import build_job_source

logger = get_logger("hireloop.job_matcher")


def _cache_key(provider: str, criteria_json: str) -> str:
    digest = hashlib.sha256(f"{provider}:{criteria_json}".encode()).hexdigest()[:32]
    return f"job_matcher_fetch:{digest}"


async def run_job_match_workflow(req: MatchRunRequest, *, resume_text: str) -> MatchRunResponse:
    if not resume_text or not resume_text.strip():
        raise ValueError("Resume text is required to evaluate job matches.")

    max_eval = int(os.getenv("JOB_MATCHER_MAX_EVAL_JOBS", "25"))
    ttl_seconds = int(os.getenv("JOB_MATCHER_CACHE_TTL_SECONDS", "900"))
    cache = get_cache_service()
    warnings: list[str] = []
    cache_hit = False

    if req.prefetched_jobs is not None:
        raw_jobs: list[JobRecord] = []
        for idx, item in enumerate(req.prefetched_jobs):
            job_url = str(item.get("url") or item.get("canonical_key") or "").strip()
            if not job_url:
                continue
            raw_jobs.append(
                JobRecord(
                    provider=str(item.get("source_provider") or req.provider),
                    provider_job_id=str(item.get("canonical_key") or job_url or idx),
                    title=str(item.get("title") or "Untitled Role"),
                    company=str(item.get("company") or "Unknown"),
                    location=str(item.get("location") or "Not specified"),
                    work_arrangement=infer_work_arrangement(
                        item.get("workplace_type"), str(item.get("location") or ""), str(item.get("title") or "")
                    ),
                    salary=str(item.get("salary")) if item.get("salary") else None,
                    posted_at=str(item.get("posted_at")) if item.get("posted_at") else None,
                    job_url=job_url,
                    application_url=job_url,
                    description=str(item.get("description")) if item.get("description") else None,
                )
            )
    else:
        key = _cache_key(req.provider, req.criteria.model_dump_json())
        cached = None if req.bypass_cache else await cache.get_json(key)
        if isinstance(cached, dict) and isinstance(cached.get("jobs"), list):
            cache_hit = True
            raw_jobs = [JobRecord.model_validate(j) for j in cached["jobs"]]
            warnings.extend(cached.get("warnings") or [])
        else:
            source = build_job_source(req.provider)
            raw_jobs, src_warnings = await source.fetch_jobs(req.criteria)
            warnings.extend(src_warnings)
            if raw_jobs and not any("Partial scan failure" in w for w in src_warnings):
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
    results = await evaluator.evaluate_batch(to_evaluate, resume_text, req.preferences, req.min_score)
    results.sort(key=lambda r: r.match_score, reverse=True)

    shortlisted = [r for r in results if r.meets_threshold]
    below = [r for r in results if not r.meets_threshold]

    log_structured(
        logger,
        logging.INFO,
        "[HireLoop] Job match workflow completed",
        provider=req.provider,
        fetched=len(raw_jobs),
        unique=len(unique_jobs),
        evaluated=len(results),
        shortlisted=len(shortlisted),
        cache_hit=cache_hit,
    )

    return MatchRunResponse(
        provider=req.provider,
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