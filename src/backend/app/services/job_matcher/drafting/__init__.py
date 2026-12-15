from __future__ import annotations

import asyncio

from app.services.job_matcher.drafting.cover_letter import (
    build_heuristic_cover_letter,
    clean_draft_prose,
    extract_resume_grounding,
    generate_cover_letter_draft,
    resolve_candidate_display_name,
)
from app.services.job_matcher.drafting.outreach import (
    MAX_LINKEDIN_DM_CHARS,
    build_heuristic_outreach,
    clamp_linkedin_dm,
    generate_outreach_draft,
)
from app.services.job_matcher.normalizer import sanitize_untrusted_text
from app.services.job_matcher.schemas import (
    DraftGenerateRequest,
    DraftGenerateResponse,
)


async def generate_application_drafts(
    req: DraftGenerateRequest,
    *,
    resume_text: str,
    api_key: str | None = None,
    model_id: str | None = None,
) -> DraftGenerateResponse:
    """Concurrently generate Vault-grounded cover letter and recruiter outreach drafts."""
    if not resume_text or not resume_text.strip():
        raise ValueError("Resume text is required to generate grounded application drafts.")

    safe_title = sanitize_untrusted_text(req.job_title, max_chars=200) or "Open Role"
    safe_company = sanitize_untrusted_text(req.company, max_chars=160) or "Hiring Team"
    safe_location = sanitize_untrusted_text(req.location, max_chars=160) or "India"

    cover_letter, outreach = await asyncio.gather(
        generate_cover_letter_draft(
            resume_text=resume_text,
            job_title=safe_title,
            company=safe_company,
            location=safe_location,
            jd_text=req.jd_text,
            candidate_name=req.candidate_name,
            tone=req.tone,
            api_key=api_key,
            model_id=model_id,
        ),
        generate_outreach_draft(
            resume_text=resume_text,
            job_title=safe_title,
            company=safe_company,
            location=safe_location,
            jd_text=req.jd_text,
            candidate_name=req.candidate_name,
            tone=req.tone,
            api_key=api_key,
            model_id=model_id,
        ),
    )

    warnings: list[str] = []
    if (
        cover_letter.generation_mode == "heuristic_fallback"
        or outreach.generation_mode == "heuristic_fallback"
    ):
        warnings.append(
            "Generated using deterministic resume-grounded template fallback. Review and personalize before sending."
        )

    return DraftGenerateResponse(
        job_title=safe_title,
        company=safe_company,
        location=safe_location,
        tone=req.tone,
        cover_letter=cover_letter,
        outreach=outreach,
        warnings=warnings,
        draft_only=True,
    )


__all__ = [
    "MAX_LINKEDIN_DM_CHARS",
    "build_heuristic_cover_letter",
    "build_heuristic_outreach",
    "clamp_linkedin_dm",
    "clean_draft_prose",
    "extract_resume_grounding",
    "generate_application_drafts",
    "generate_cover_letter_draft",
    "generate_outreach_draft",
    "resolve_candidate_display_name",
]
