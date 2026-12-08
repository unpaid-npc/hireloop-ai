from __future__ import annotations

import re
from contextlib import AbstractContextManager, nullcontext
from datetime import UTC, datetime
from typing import Any

from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import Candidate, Education, ResumeSemanticChunk, WorkExperience
from app.schemas.ingestion import AtomicChunk, ParsedResumeSchema

try:
    import logfire
except ImportError:  # pragma: no cover - optional runtime fallback
    logfire = None  # type: ignore[assignment]


def _safe_span(name: str, **attrs: Any) -> AbstractContextManager[Any]:
    if logfire is None:
        return nullcontext()
    return logfire.span(name, **attrs)

_RESUME_SECTION_TYPES: tuple[str, ...] = (
    "work_experience",
    "project",
    "education",
    "core_skills",
)

_MONTH_MAP: dict[str, int] = {
    "jan": 1,
    "january": 1,
    "feb": 2,
    "february": 2,
    "mar": 3,
    "march": 3,
    "apr": 4,
    "april": 4,
    "may": 5,
    "jun": 6,
    "june": 6,
    "jul": 7,
    "july": 7,
    "aug": 8,
    "august": 8,
    "sep": 9,
    "sept": 9,
    "september": 9,
    "oct": 10,
    "october": 10,
    "nov": 11,
    "november": 11,
    "dec": 12,
    "december": 12,
}

_YEAR_RE = re.compile(r"\b(19\d{2}|20\d{2})\b")
_NUMERIC_MONTH_YEAR_RE = re.compile(r"\b(0?[1-9]|1[0-2])[/\-](19\d{2}|20\d{2})\b")
_PHONE_CODE_RE = re.compile(r"^(\+\d{1,4})[\s\-]*(.+)$")


def _parse_month_year(raw: str | None) -> tuple[int | None, int | None]:
    """Best-effort extraction of (month, year) from free-form resume date strings."""
    if not raw:
        return None, None

    cleaned = raw.strip()
    if not cleaned or cleaned.lower() in {"present", "current", "now", "ongoing"}:
        return None, None

    numeric = _NUMERIC_MONTH_YEAR_RE.search(cleaned)
    if numeric:
        return int(numeric.group(1)), int(numeric.group(2))

    year_match = _YEAR_RE.search(cleaned)
    year = int(year_match.group(1)) if year_match else None

    month: int | None = None
    for token in re.findall(r"[a-zA-Z]+", cleaned.lower()):
        if token in _MONTH_MAP:
            month = _MONTH_MAP[token]
            break

    return month, year


def _split_phone(raw_phone: str | None) -> tuple[str | None, str]:
    """Split optional phone string into (phone_code, phone_number)."""
    if not raw_phone or not raw_phone.strip():
        return None, ""
    cleaned = raw_phone.strip()
    match = _PHONE_CODE_RE.match(cleaned)
    if match:
        return match.group(1), match.group(2).strip()
    return None, cleaned


def _require_candidate_id(candidate_id: str) -> str:
    cleaned = candidate_id.strip()
    if not cleaned:
        raise ValueError("candidate_id must be a non-empty string")
    return cleaned


class IngestionRepository:
    """Repository isolating all ingestion persistence (SQLite JSON now, Neon pgvector later)."""

    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def _ensure_candidate(self, candidate_id: str) -> Candidate:
        result = await self._session.execute(
            select(Candidate).where(Candidate.candidate_id == candidate_id)
        )
        candidate = result.scalar_one_or_none()
        if candidate is None:
            candidate = Candidate(candidate_id=candidate_id)
            self._session.add(candidate)
            await self._session.flush()
        return candidate

    async def save_parsed_resume(
        self,
        candidate_id: str,
        parsed: ParsedResumeSchema,
        *,
        commit: bool = True,
    ) -> None:
        """Upsert a candidate's structured profile, work experiences, and educations."""
        cid = _require_candidate_id(candidate_id)

        try:
            candidate = await self._ensure_candidate(cid)
            profile = parsed.profile

            if profile.first_name.strip():
                candidate.first_name = profile.first_name.strip()
            if profile.last_name.strip():
                candidate.last_name = profile.last_name.strip()
            if profile.email:
                candidate.email = profile.email.strip()

            phone_code, phone_number = _split_phone(profile.phone)
            if phone_code:
                candidate.phone_code = phone_code
            if phone_number:
                candidate.phone_number = phone_number

            if profile.location and profile.location.strip():
                candidate.city = profile.location.strip()[:120]
            if profile.linkedin_url:
                candidate.linkedin_url = profile.linkedin_url.strip()
            if profile.github_url:
                candidate.github_url = profile.github_url.strip()
            if profile.portfolio_url:
                candidate.portfolio_url = profile.portfolio_url.strip()

            candidate.total_experience_years = float(profile.total_experience_years)

            merged_attrs = dict(candidate.attributes_jsonb or {})
            if profile.core_skills:
                merged_attrs["core_skills"] = list(profile.core_skills)
            if profile.location:
                merged_attrs["location"] = profile.location.strip()
            if parsed.projects:
                merged_attrs["projects"] = [p.model_dump() for p in parsed.projects]
            candidate.attributes_jsonb = merged_attrs
            candidate.updated_at = datetime.now(UTC)
            await self._session.flush()

            await self._session.execute(
                delete(WorkExperience).where(WorkExperience.candidate_id == cid)
            )
            for exp in parsed.work_experiences:
                start_month, start_year = _parse_month_year(exp.start_date)
                end_month, end_year = _parse_month_year(exp.end_date)
                summary_text = "\n".join(
                    bullet.strip() for bullet in exp.achievements if bullet and bullet.strip()
                )
                self._session.add(
                    WorkExperience(
                        candidate_id=cid,
                        company_name=exp.company_name.strip(),
                        job_title=exp.job_title.strip(),
                        employment_type=exp.employment_type,
                        location=exp.location,
                        start_month=start_month,
                        start_year=start_year,
                        end_month=None if exp.is_current_role else end_month,
                        end_year=None if exp.is_current_role else end_year,
                        is_current_role=exp.is_current_role,
                        summary_text=summary_text,
                        key_skills_array=list(exp.skills),
                    )
                )

            await self._session.execute(
                delete(Education).where(Education.candidate_id == cid)
            )
            for edu in parsed.educations:
                self._session.add(
                    Education(
                        candidate_id=cid,
                        institution_name=edu.institution_name.strip(),
                        degree_level=(edu.degree_level or "").strip(),
                        specialization=edu.specialization,
                        gpa_or_percentage=edu.gpa_or_percentage,
                        start_year=edu.start_year,
                        graduation_year=edu.graduation_year,
                    )
                )

            await self._session.flush()
            if commit:
                await self._session.commit()
        except Exception:
            if commit:
                await self._session.rollback()
            raise

    async def save_semantic_chunks(
        self,
        chunks: list[AtomicChunk],
        embeddings: list[list[float]],
        *,
        commit: bool = True,
    ) -> int:
        """Upsert semantic chunks and their embeddings cleanly via EmbeddingVector."""
        if len(chunks) != len(embeddings):
            raise ValueError(
                f"Chunk/embedding count mismatch: {len(chunks)} chunks vs {len(embeddings)} embeddings."
            )
        if not chunks:
            return 0

        try:
            seen_candidates: set[str] = set()
            for chunk in chunks:
                cid = _require_candidate_id(chunk.candidate_id)
                if cid not in seen_candidates:
                    await self._ensure_candidate(cid)
                    seen_candidates.add(cid)

            now = datetime.now(UTC)
            for chunk, vector in zip(chunks, embeddings, strict=True):
                cid = _require_candidate_id(chunk.candidate_id)
                existing_res = await self._session.execute(
                    select(ResumeSemanticChunk).where(
                        ResumeSemanticChunk.chunk_id == chunk.chunk_id,
                        ResumeSemanticChunk.candidate_id == cid,
                    )
                )
                existing = existing_res.scalar_one_or_none()
                normalized_vector = [float(v) for v in vector]

                if existing is not None:
                    existing.source_section = chunk.section_type[:64]
                    existing.content_text = chunk.enriched_text
                    existing.embedding = normalized_vector
                    existing.created_at = now
                else:
                    self._session.add(
                        ResumeSemanticChunk(
                            chunk_id=chunk.chunk_id,
                            candidate_id=cid,
                            source_section=chunk.section_type[:64],
                            content_text=chunk.enriched_text,
                            embedding=normalized_vector,
                            created_at=now,
                        )
                    )

            await self._session.flush()
            if commit:
                await self._session.commit()
            return len(chunks)
        except Exception:
            if commit:
                await self._session.rollback()
            raise

    async def save_ingestion_bundle(
        self,
        *,
        candidate_id: str,
        parsed: ParsedResumeSchema | None,
        chunks: list[AtomicChunk],
        embeddings: list[list[float]],
        replace_resume_chunks: bool = False,
    ) -> int:
        """Persist parsed resume data and semantic chunks inside a single atomic transaction."""
        cid = _require_candidate_id(candidate_id)
        with _safe_span(
            "db.save_ingestion_bundle",
            candidate_id=cid,
            replace_resume_chunks=replace_resume_chunks,
            has_parsed_resume=parsed is not None,
        ) as span:
            try:
                if parsed is not None:
                    await self.save_parsed_resume(cid, parsed, commit=False)

                if replace_resume_chunks:
                    await self._session.execute(
                        delete(ResumeSemanticChunk).where(
                            ResumeSemanticChunk.candidate_id == cid,
                            ResumeSemanticChunk.source_section.in_(_RESUME_SECTION_TYPES),
                        )
                    )
                elif chunks:
                    # Idempotent document re-upload: clear stale chunks for the same source_file
                    source_files = {
                        chunk.source_file.strip()
                        for chunk in chunks
                        if chunk.source_file and chunk.source_file.strip()
                    }
                    for source_file in source_files:
                        await self._session.execute(
                            delete(ResumeSemanticChunk).where(
                                ResumeSemanticChunk.candidate_id == cid,
                                ResumeSemanticChunk.content_text.startswith(
                                    f"Source: {source_file} |"
                                ),
                            )
                        )

                saved_count = await self.save_semantic_chunks(chunks, embeddings, commit=False)
                await self._session.commit()
                if span is not None:
                    span.set_attribute("chunks_saved", saved_count)
                return saved_count
            except Exception:
                await self._session.rollback()
                raise
