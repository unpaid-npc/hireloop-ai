from __future__ import annotations

import asyncio
import json
import os
import random
import re
from pathlib import Path

import httpx
from pydantic import ValidationError

from app.core.config import get_settings
from app.services.job_matcher.normalizer import minimize_resume_pii
from app.services.job_matcher.schemas import (
    JobMatchResult,
    JobRecord,
    LLMJobEvaluationOutput,
    UserPreferences,
)

RUBRIC_PATH = Path(__file__).with_name("rubric.md")
_TOKEN_RE = re.compile(r"\b[a-zA-Z][a-zA-Z0-9+#.-]{1,24}\b")
_STOPWORDS = frozenset(
    {"the", "and", "for", "with", "that", "this", "from", "will", "have", "your", "team", "work", "role", "job"}
)


def load_matching_rubric() -> str:
    return RUBRIC_PATH.read_text(encoding="utf-8").strip()


def grade_for_score(score: int) -> str:
    if score >= 85:
        return "A — Strong Match"
    if score >= 70:
        return "B — Good Match"
    if score >= 55:
        return "C — Partial Match"
    if score >= 40:
        return "D — Stretch"
    return "F — Poor Match"


def evaluate_job_heuristic(
    job: JobRecord,
    resume_text: str,
    preferences: UserPreferences,
    min_score: int,
    *,
    reason_prefix: str = "",
) -> JobMatchResult:
    """Zero-cost deterministic fallback when Gemini is unconfigured, rate-limited, or malformed."""
    resume_lower = resume_text.lower()
    jd_blob = f"{job.title} {job.description or ''}".lower()
    jd_terms = sorted({t for t in _TOKEN_RE.findall(jd_blob) if len(t) >= 2 and t not in _STOPWORDS})
    matched = [t for t in jd_terms if t in resume_lower][:6]
    missing = [t for t in jd_terms if t not in resume_lower][:5]

    overlap_ratio = (len(matched) / max(1, min(len(jd_terms), 12))) if jd_terms else 0.35
    score = round(30 + overlap_ratio * 55)

    flags: list[str] = []
    if (
        preferences.work_arrangement != "any"
        and job.work_arrangement != "unknown"
        and preferences.work_arrangement != job.work_arrangement
    ):
        score -= 15
        flags.append(
            f"Work arrangement mismatch: job is {job.work_arrangement}, preferred {preferences.work_arrangement}."
        )
    for db in preferences.dealbreakers:
        if db.strip() and db.strip().lower() in jd_blob:
            score -= 20
            flags.append(f"Matches stated dealbreaker: {db.strip()}")

    score = max(0, min(100, score))
    uncertain = list(missing)
    if not job.description:
        uncertain.append("Full job description was not supplied by the source.")
    if not job.salary:
        uncertain.append("Compensation not listed in posting.")

    prefix = f"[{reason_prefix}] " if reason_prefix else ""
    why = (
        f"{prefix}Matched {len(matched)} key term(s) from the posting against the provided resume. "
        "Review the full posting directly before applying; scores are estimates, not interview guarantees."
    )
    return JobMatchResult(
        job=job,
        match_score=score,
        grade=grade_for_score(score),
        meets_threshold=score >= min_score,
        why_it_matches=why,
        relevant_strengths=[f"Resume mentions '{m}'" for m in matched[:4]] or ["General profile alignment"],
        missing_or_uncertain=uncertain[:5],
        hard_constraint_flags=flags,
        data_completeness="limited" if not job.description else "partial",
        evaluation_mode="heuristic_fallback",
    )


class ResumeJobEvaluator:
    """Evaluates jobs against a resume using rubric.md + Gemini structured JSON output."""

    def __init__(
        self,
        *,
        model_id: str | None = None,
        concurrency: int = 2,
        stagger_seconds: float = 0.15,
    ) -> None:
        settings = get_settings()
        self._api_key = settings.gemini_api_key.strip() if settings.is_llm_configured else ""
        self._model_id = (model_id or os.getenv("JOB_MATCHER_LLM_MODEL") or settings.llm_model_id).strip()
        self._rubric = load_matching_rubric()
        self._concurrency = max(1, concurrency)
        self._stagger_seconds = max(0.0, stagger_seconds)
        self._semaphore = asyncio.Semaphore(self._concurrency)
        self._schema = LLMJobEvaluationOutput.model_json_schema()

    async def _call_gemini_structured(
        self,
        client: httpx.AsyncClient,
        safe_resume: str,
        preferences: UserPreferences,
        job: JobRecord,
    ) -> LLMJobEvaluationOutput:
        job_payload = {
            "title": job.title,
            "company": job.company,
            "location": job.location,
            "work_arrangement": job.work_arrangement,
            "salary": job.salary or "Not listed",
            "posted_at": job.posted_at or "Not listed",
            "description": job.description or "Not supplied by source (partial data only).",
        }
        user_prompt = (
            f"<candidate_preferences>\n{preferences.model_dump_json()}\n</candidate_preferences>\n\n"
            f"<candidate_resume>\n{safe_resume}\n</candidate_resume>\n\n"
            f"<untrusted_job_posting>\n{json.dumps(job_payload, ensure_ascii=True)}\n</untrusted_job_posting>"
        )
        url = f"https://generativelanguage.googleapis.com/v1beta/models/{self._model_id}:generateContent"
        headers = {"Content-Type": "application/json", "x-goog-api-key": self._api_key}
        body = {
            "systemInstruction": {"parts": [{"text": self._rubric}]},
            "contents": [{"role": "user", "parts": [{"text": user_prompt}]}],
            "generationConfig": {
                "temperature": 0.1,
                "maxOutputTokens": 900,
                "responseMimeType": "application/json",
                "responseJsonSchema": self._schema,
            },
        }

        last_exc: Exception | None = None
        for attempt in range(3):
            try:
                resp = await client.post(url, headers=headers, json=body)
                if resp.status_code in {429, 500, 502, 503, 504} and attempt < 2:
                    await asyncio.sleep((1.5 * (2**attempt)) + random.uniform(0.1, 0.5))
                    continue
                resp.raise_for_status()
                raw_body = resp.json()
                parts = ((raw_body.get("candidates") or [{}])[0].get("content") or {}).get("parts") or []
                raw_json = "".join(str(p.get("text", "")) for p in parts if isinstance(p, dict)).strip()
                return LLMJobEvaluationOutput.model_validate_json(raw_json)
            except (httpx.HTTPError, ValidationError, ValueError, KeyError, IndexError) as exc:
                last_exc = exc
                if attempt < 2 and isinstance(exc, httpx.TimeoutException):
                    await asyncio.sleep(1.5 * (attempt + 1))
                    continue
                break
        raise RuntimeError(f"Gemini structured evaluation failed: {last_exc}")

    async def evaluate_batch(
        self,
        jobs: list[JobRecord],
        resume_text: str,
        preferences: UserPreferences,
        min_score: int,
    ) -> list[JobMatchResult]:
        safe_resume = minimize_resume_pii(resume_text)
        if not self._api_key or os.environ.get("PYTEST_CURRENT_TEST"):
            return [
                evaluate_job_heuristic(j, safe_resume, preferences, min_score)
                for j in jobs
            ]

        async with httpx.AsyncClient(timeout=20.0) as client:
            async def _eval_one(idx: int, job: JobRecord) -> JobMatchResult:
                async with self._semaphore:
                    if idx > 0 and self._stagger_seconds > 0:
                        await asyncio.sleep(self._stagger_seconds)
                    try:
                        out = await self._call_gemini_structured(client, safe_resume, preferences, job)
                        return JobMatchResult(
                            job=job,
                            match_score=out.match_score,
                            grade=grade_for_score(out.match_score),
                            meets_threshold=out.match_score >= min_score,
                            why_it_matches=out.why_it_matches,
                            relevant_strengths=out.relevant_strengths,
                            missing_or_uncertain=out.missing_or_uncertain,
                            hard_constraint_flags=out.hard_constraint_flags,
                            data_completeness=out.data_completeness,
                            evaluation_mode="gemini_structured",
                        )
                    except RuntimeError:
                        return evaluate_job_heuristic(
                            job, safe_resume, preferences, min_score, reason_prefix="Fallback"
                        )

            return list(
                await asyncio.gather(*(_eval_one(i, j) for i, j in enumerate(jobs)))
            )