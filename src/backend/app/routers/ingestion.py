from __future__ import annotations

from functools import lru_cache
from typing import Annotated

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.base import get_db_session
from app.db.repositories.ingestion_repo import IngestionRepository
from app.schemas.ingestion import DocumentCategory, IngestionResponse
from app.services.embeddings import get_embedding_service
from app.services.ingestion.chunkers.atomic_chunker import AtomicResumeChunker
from app.services.ingestion.chunkers.recursive_chunker import RecursiveDocumentChunker
from app.services.ingestion.exceptions import (
    DocumentParseError,
    EmptyDocumentError,
    UnsupportedFileTypeError,
)
from app.services.ingestion.extractors.resume_extractor import ResumeExtractor
from app.services.ingestion.loaders.registry import LoaderRegistry
from app.services.ingestion.pipeline import IngestionPipeline

MAX_UPLOAD_BYTES = 10 * 1024 * 1024  # 10 MB

router = APIRouter(prefix="/api/v1", tags=["ingestion"])


@lru_cache(maxsize=1)
def _get_loader_registry() -> LoaderRegistry:
    return LoaderRegistry()


@lru_cache(maxsize=1)
def _get_atomic_chunker() -> AtomicResumeChunker:
    return AtomicResumeChunker()


@lru_cache(maxsize=1)
def _get_recursive_chunker() -> RecursiveDocumentChunker:
    return RecursiveDocumentChunker()


@lru_cache(maxsize=1)
def _get_resume_extractor() -> ResumeExtractor:
    return ResumeExtractor()


def get_ingestion_pipeline(
    session: Annotated[AsyncSession, Depends(get_db_session)],
) -> IngestionPipeline:
    """FastAPI dependency assembling IngestionPipeline with per-request repository."""
    return IngestionPipeline(
        loader_registry=_get_loader_registry(),
        resume_extractor=_get_resume_extractor(),
        atomic_chunker=_get_atomic_chunker(),
        recursive_chunker=_get_recursive_chunker(),
        embedding_service=get_embedding_service(),
        repository=IngestionRepository(session),
    )


async def _handle_upload(
    *,
    candidate_id: str,
    file: UploadFile,
    doc_category: DocumentCategory,
    pipeline: IngestionPipeline,
) -> IngestionResponse:
    cleaned_candidate_id = candidate_id.strip()
    if not cleaned_candidate_id:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="candidate_id must not be empty.",
        )

    file_bytes = await file.read()
    if not file_bytes:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Uploaded file is empty (0 bytes).",
        )

    if len(file_bytes) > MAX_UPLOAD_BYTES:
        raise HTTPException(
            status_code=status.HTTP_413_CONTENT_TOO_LARGE,
            detail=f"Uploaded file exceeds the maximum allowed size of {MAX_UPLOAD_BYTES // (1024 * 1024)} MB.",
        )

    filename = (file.filename or "uploaded_file").strip() or "uploaded_file"

    try:
        return await pipeline.ingest_file(
            candidate_id=cleaned_candidate_id,
            file_bytes=file_bytes,
            filename=filename,
            doc_category=doc_category,
        )
    except UnsupportedFileTypeError as exc:
        raise HTTPException(
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            detail=str(exc),
        ) from exc
    except (EmptyDocumentError, DocumentParseError) as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=str(exc),
        ) from exc


@router.post("/upload-resume", response_model=IngestionResponse)
async def upload_resume(
    candidate_id: Annotated[str, Form(...)],
    file: Annotated[UploadFile, File(...)],
    pipeline: Annotated[IngestionPipeline, Depends(get_ingestion_pipeline)],
) -> IngestionResponse:
    """Ingest a candidate resume (PDF/DOCX/TXT/MD), extract structured profile, and index chunks."""
    return await _handle_upload(
        candidate_id=candidate_id,
        file=file,
        doc_category="resume",
        pipeline=pipeline,
    )


@router.post("/upload-document", response_model=IngestionResponse)
async def upload_document(
    candidate_id: Annotated[str, Form(...)],
    file: Annotated[UploadFile, File(...)],
    pipeline: Annotated[IngestionPipeline, Depends(get_ingestion_pipeline)],
    doc_category: Annotated[DocumentCategory, Form()] = "other",
) -> IngestionResponse:
    """Ingest a supporting candidate document (cover_letter, project_deck, other) and index chunks."""
    return await _handle_upload(
        candidate_id=candidate_id,
        file=file,
        doc_category=doc_category,
        pipeline=pipeline,
    )
