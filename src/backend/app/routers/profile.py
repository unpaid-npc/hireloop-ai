from __future__ import annotations

import logging
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.auth import get_current_candidate_id
from app.core.logging import get_logger, log_structured
from app.db.base import get_db_session
from app.db.models import Candidate, Education, WorkExperience
from app.db.repository import (
    delete_candidate_all_data,
    get_candidate_bundle,
    list_resume_chunks,
    replace_resume_chunks,
    upsert_candidate_profile,
    upsert_resume_chunk,
)
from app.schemas.profile import (
    CandidateLocalProfileSchema,
    DeleteProfileResponse,
    EducationSchema,
    ProfileMeResponse,
    ResumeUploadResponse,
    WorkExperienceSchema,
)
from app.services.embeddings import get_embedding_service
from app.services.resume_parser import (
    MAX_PDF_BYTES,
    InvalidPdfError,
    PdfTooLargeError,
    build_atomic_chunks,
    extract_markdown_from_pdf,
    parse_resume_text,
)

logger = get_logger("hireloop.profile")

router = APIRouter(prefix="/api/v1/profile", tags=["profile"])


def _format_month_year(
    month: int | None,
    year: int | None,
    *,
    is_current: bool = False,
) -> str:
    if is_current:
        return "Present"
    if month and year:
        return f"{month:02d}/{year}"
    if year:
        return str(year)
    return ""


def _serialize_bundle(
    candidate: Candidate,
    work_experiences: list[WorkExperience],
    educations: list[Education],
) -> tuple[
    CandidateLocalProfileSchema,
    list[WorkExperienceSchema],
    list[EducationSchema],
]:
    full_name_parts = [
        part
        for part in (candidate.first_name, candidate.middle_name, candidate.last_name)
        if part
    ]
    full_name = " ".join(full_name_parts)

    current_exp = next((w for w in work_experiences if w.is_current_role), None)
    if current_exp is None and work_experiences:
        current_exp = work_experiences[0]

    profile_schema = CandidateLocalProfileSchema(
        first_name=candidate.first_name,
        middle_name=candidate.middle_name,
        last_name=candidate.last_name,
        full_name=full_name,
        email=candidate.email,
        phone_code=candidate.phone_code,
        phone_number=candidate.phone_number,
        street_address=candidate.street_address,
        city=candidate.city,
        state=candidate.state,
        pincode=candidate.pincode,
        country=candidate.country,
        linkedin_url=candidate.linkedin_url,
        github_url=candidate.github_url,
        portfolio_url=candidate.portfolio_url,
        current_company=current_exp.company_name if current_exp else None,
        current_title=current_exp.job_title if current_exp else None,
        total_experience_years=candidate.total_experience_years,
        attributes=dict(candidate.attributes_jsonb or {}),
    )

    exp_schemas = [
        WorkExperienceSchema(
            company_name=exp.company_name,
            job_title=exp.job_title,
            employment_type=exp.employment_type,
            location=exp.location,
            start_date=_format_month_year(exp.start_month, exp.start_year),
            end_date=_format_month_year(
                exp.end_month,
                exp.end_year,
                is_current=exp.is_current_role,
            ),
            start_month=exp.start_month,
            start_year=exp.start_year,
            end_month=exp.end_month,
            end_year=exp.end_year,
            is_current_role=exp.is_current_role,
            summary_text=exp.summary_text,
            key_skills_array=list(exp.key_skills_array or []),
        )
        for exp in work_experiences
    ]

    edu_schemas = [
        EducationSchema(
            institution_name=edu.institution_name,
            degree_level=edu.degree_level,
            specialization=edu.specialization,
            gpa_or_percentage=edu.gpa_or_percentage,
            start_year=edu.start_year,
            graduation_year=edu.graduation_year,
        )
        for edu in educations
    ]

    return profile_schema, exp_schemas, edu_schemas


@router.post("/resume", response_model=ResumeUploadResponse)
async def upload_resume_pdf(
    file: Annotated[UploadFile, File(...)],
    candidate_id: Annotated[str, Depends(get_current_candidate_id)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
    doc_type: Annotated[Literal["resume", "cover_letter"], Form()] = "resume",
) -> ResumeUploadResponse:
    content = await file.read(MAX_PDF_BYTES + 1)
    if len(content) > MAX_PDF_BYTES:
        raise HTTPException(
            status_code=status.HTTP_413_CONTENT_TOO_LARGE,
            detail="PDF file exceeds the 5 MB maximum size limit.",
        )

    try:
        extracted_text, parser_engine = extract_markdown_from_pdf(content)
    except PdfTooLargeError as exc:
        raise HTTPException(
            status_code=status.HTTP_413_CONTENT_TOO_LARGE,
            detail=str(exc),
        ) from exc
    except InvalidPdfError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(exc),
        ) from exc

    if doc_type == "resume":
        parsed = parse_resume_text(extracted_text)

        profile_payload = {
            "first_name": parsed.first_name,
            "middle_name": parsed.middle_name,
            "last_name": parsed.last_name,
            "email": parsed.email,
            "phone_code": parsed.phone_code,
            "phone_number": parsed.phone_number,
            "street_address": parsed.street_address,
            "city": parsed.city,
            "state": parsed.state,
            "pincode": parsed.pincode,
            "country": parsed.country,
            "linkedin_url": parsed.linkedin_url,
            "github_url": parsed.github_url,
            "portfolio_url": parsed.portfolio_url,
            "total_experience_years": parsed.total_experience_years,
            "attributes_jsonb": parsed.attributes,
        }

        work_payload = [
            {
                "company_name": exp.company_name,
                "job_title": exp.job_title,
                "employment_type": exp.employment_type,
                "location": exp.location,
                "start_month": exp.start_month,
                "start_year": exp.start_year,
                "end_month": exp.end_month,
                "end_year": exp.end_year,
                "is_current_role": exp.is_current_role,
                "summary_text": exp.summary_text,
                "key_skills_array": exp.key_skills_array,
            }
            for exp in parsed.work_experiences
        ]

        edu_payload = [
            {
                "institution_name": edu.institution_name,
                "degree_level": edu.degree_level,
                "specialization": edu.specialization,
                "gpa_or_percentage": edu.gpa_or_percentage,
                "start_year": edu.start_year,
                "graduation_year": edu.graduation_year,
            }
            for edu in parsed.educations
        ]

        await upsert_candidate_profile(
            session,
            candidate_id=candidate_id,
            profile_data=profile_payload,
            work_experiences=work_payload,
            educations=edu_payload,
        )

        atomic_chunks = build_atomic_chunks(parsed)
        embedding_service = get_embedding_service()
        chunk_vectors, _ = await embedding_service.embed_texts(
            [chunk["content_text"] for chunk in atomic_chunks]
        )
        scoped_chunks = [
            {
                "chunk_id": f"{candidate_id}:{chunk['chunk_id']}",
                "source_section": chunk["source_section"],
                "content_text": chunk["content_text"],
                "embedding": vector,
            }
            for chunk, vector in zip(atomic_chunks, chunk_vectors, strict=True)
        ]
        await replace_resume_chunks(session, candidate_id, scoped_chunks)
        chunks_indexed = len(scoped_chunks)
    else:
        existing_bundle = await get_candidate_bundle(session, candidate_id)
        if existing_bundle is None:
            await upsert_candidate_profile(session, candidate_id, {})

        cover_text = (extracted_text.strip() or "Uploaded cover letter PDF.")[:4000]
        embedding_service = get_embedding_service()
        cover_vectors, _ = await embedding_service.embed_texts([cover_text])
        await upsert_resume_chunk(
            session,
            candidate_id=candidate_id,
            chunk_id=f"{candidate_id}:chunk_cover_01",
            source_section="cover_letter",
            content_text=cover_text,
            embedding=cover_vectors[0] if cover_vectors else None,
        )
        chunks_indexed = 1

    bundle = await get_candidate_bundle(session, candidate_id)
    assert bundle is not None

    profile_schema, exp_schemas, edu_schemas = _serialize_bundle(
        bundle["candidate"],
        bundle["work_experiences"],
        bundle["educations"],
    )

    log_structured(
        logger,
        logging.INFO,
        "[HireLoop] Resume document indexed",
        doc_type=doc_type,
        parser_engine=parser_engine,
        chunks_indexed=chunks_indexed,
    )

    return ResumeUploadResponse(
        candidate_id=candidate_id,
        doc_type=doc_type,
        parser_engine=parser_engine,
        profile=profile_schema,
        work_experiences=exp_schemas,
        educations=edu_schemas,
        chunks_indexed=chunks_indexed,
    )


@router.get("/me", response_model=ProfileMeResponse)
async def get_my_profile(
    candidate_id: Annotated[str, Depends(get_current_candidate_id)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
) -> ProfileMeResponse:
    bundle = await get_candidate_bundle(session, candidate_id)
    if bundle is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Candidate profile not found. Upload a resume PDF first.",
        )

    chunks = await list_resume_chunks(session, candidate_id)
    profile_schema, exp_schemas, edu_schemas = _serialize_bundle(
        bundle["candidate"],
        bundle["work_experiences"],
        bundle["educations"],
    )

    return ProfileMeResponse(
        candidate_id=candidate_id,
        profile=profile_schema,
        work_experiences=exp_schemas,
        educations=edu_schemas,
        chunks_count=len(chunks),
    )


@router.delete("/me", response_model=DeleteProfileResponse)
async def delete_my_profile(
    candidate_id: Annotated[str, Depends(get_current_candidate_id)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
) -> DeleteProfileResponse:
    deleted = await delete_candidate_all_data(session, candidate_id)
    log_structured(
        logger,
        logging.INFO,
        "[HireLoop] Candidate profile deleted",
        deleted=deleted,
    )
    return DeleteProfileResponse(deleted=deleted, candidate_id=candidate_id)
