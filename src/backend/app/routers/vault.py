from __future__ import annotations

import io
import re
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Annotated, Any
from uuid import uuid4
from zipfile import BadZipFile

from docx import Document as DocxDocument
from docx.opc.exceptions import PackageNotFoundError
from fastapi import APIRouter, Depends, File, Form, UploadFile, status
from fastapi.responses import JSONResponse, Response
from pydantic import BaseModel
from pypdf import PdfReader
from pypdf.errors import PdfReadError
from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.auth import (
    create_access_token,
    get_current_candidate_id,
    mark_token_hash_revoked,
)
from app.core.config import get_settings
from app.core.security import generate_link_code, hash_token
from app.db.base import get_db_session
from app.db.models import (
    Candidate,
    CandidateDocument,
    CandidateFact,
    ExtensionLink,
    RevokedToken,
)
from app.services.embeddings import get_embedding_service
from app.services.vault_extractor import (
    KNOWN_FACT_RULES,
    SENSITIVE_FACT_REGEX,
    extract_pending_facts_deterministic,
    extract_pending_facts_with_enrichment,
    normalize_fact_key,
)
from app.services.vault_rag import (
    delete_vault_document_chunks,
    index_vault_document_chunks,
)

__all__ = [
    "KNOWN_FACT_RULES",
    "SENSITIVE_FACT_REGEX",
    "router",
]

router = APIRouter(tags=["vault"])

ALLOWED_EXTENSIONS = frozenset({".pdf", ".docx", ".txt"})
VALID_CATEGORIES = frozenset(
    {"resume", "cover_letter", "personal_record", "academic", "other"}
)
VALID_APPROVAL_STATUSES = frozenset({"pending_review", "approved", "rejected"})
MAX_UPLOAD_BYTES = 5 * 1024 * 1024
LINK_CODE_EXPIRY_SECONDS = 120


class ExtensionLinkExchangeRequest(BaseModel):
    link_code: str
    extension_version: str = "0.1.0"


class FactReviewItem(BaseModel):
    fact_id: str
    approval_status: str | None = None
    fact_value: str | None = None
    fact_label: str | None = None


class FactReviewBatchRequest(BaseModel):
    updates: list[FactReviewItem]


def _err(status_code: int, code: str, message: str) -> JSONResponse:
    return JSONResponse(status_code=status_code, content={"code": code, "message": message})


def _as_utc(dt: datetime) -> datetime:
    return dt.replace(tzinfo=UTC) if dt.tzinfo is None else dt.astimezone(UTC)


async def _ensure_candidate(session: AsyncSession, candidate_id: str) -> None:
    res = await session.execute(
        select(Candidate.candidate_id).where(Candidate.candidate_id == candidate_id)
    )
    if res.scalar_one_or_none() is None:
        session.add(Candidate(candidate_id=candidate_id))
        await session.flush()


def _extract_text_from_bytes(ext: str, raw: bytes) -> str:
    if ext == ".txt":
        try:
            return raw.decode("utf-8")
        except UnicodeDecodeError:
            return raw.decode("cp1252", errors="ignore")
    if ext == ".pdf":
        reader = PdfReader(io.BytesIO(raw))
        return "\n".join((page.extract_text() or "") for page in reader.pages)
    if ext == ".docx":
        doc = DocxDocument(io.BytesIO(raw))
        lines = [p.text for p in doc.paragraphs if p.text.strip()]
        for table in doc.tables:
            for row in table.rows:
                cells = [cell.text.strip() for cell in row.cells if cell.text.strip()]
                if cells:
                    lines.append(": ".join(cells[:2]) if len(cells) >= 2 else cells[0])
        return "\n".join(lines)
    return ""


def _normalize_fact_key(raw_label: str) -> str:
    return normalize_fact_key(raw_label)


def _extract_pending_facts(
    raw_text: str,
    candidate_id: str,
    document_id: str,
    filename: str,
    doc_category: str = "other",
) -> list[CandidateFact]:
    return extract_pending_facts_deterministic(
        raw_text,
        candidate_id=candidate_id,
        document_id=document_id,
        filename=filename,
        doc_category=doc_category,
    )


def _serialize_fact(fact: CandidateFact) -> dict[str, Any]:
    return {
        "fact_id": fact.fact_id,
        "fact_key": fact.fact_key,
        "fact_label": fact.fact_label,
        "fact_value": fact.fact_value,
        "source_document_id": fact.source_document_id,
        "source_filename": fact.source_filename,
        "source_excerpt": fact.source_excerpt,
        "confidence": fact.confidence,
        "approval_status": fact.approval_status,
    }


def _serialize_document(
    doc: CandidateDocument,
    doc_facts: list[CandidateFact],
) -> dict[str, Any]:
    pending_count = sum(1 for f in doc_facts if f.approval_status == "pending_review")
    approved_count = sum(1 for f in doc_facts if f.approval_status == "approved")
    return {
        "document_id": doc.document_id,
        "filename": doc.filename,
        "mime_type": doc.mime_type,
        "doc_category": doc.doc_category,
        "size_bytes": doc.size_bytes,
        "status": "pending_review" if pending_count > 0 else "indexed",
        "uploaded_at": _as_utc(doc.uploaded_at).isoformat(),
        "pending_facts_count": pending_count,
        "approved_facts_count": approved_count,
    }


# --- Extension Pairing Routes ---


@router.post("/api/v1/auth/extension-link/start")
async def start_extension_link(
    candidate_id: Annotated[str, Depends(get_current_candidate_id)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
) -> dict[str, Any]:
    await _ensure_candidate(session, candidate_id)
    now = datetime.now(UTC)
    link_code = generate_link_code()

    res = await session.execute(
        select(ExtensionLink).where(ExtensionLink.candidate_id == candidate_id)
    )
    link = res.scalar_one_or_none()
    if link is None:
        link = ExtensionLink(
            candidate_id=candidate_id,
            link_code=link_code,
            link_code_expires_at=now + timedelta(seconds=LINK_CODE_EXPIRY_SECONDS),
            is_linked=False,
        )
        session.add(link)
    else:
        link.link_code = link_code
        link.link_code_expires_at = now + timedelta(seconds=LINK_CODE_EXPIRY_SECONDS)
        link.updated_at = now

    await session.commit()
    return {
        "link_code": link_code,
        "expires_in_seconds": LINK_CODE_EXPIRY_SECONDS,
    }


@router.post("/api/v1/auth/extension-link/exchange")
async def exchange_extension_link(
    body: ExtensionLinkExchangeRequest,
    session: Annotated[AsyncSession, Depends(get_db_session)],
) -> Any:
    code = body.link_code.strip()
    if not code.startswith("hl_link_") or len(code) < 12:
        return _err(
            status.HTTP_400_BAD_REQUEST,
            "invalid_link_code",
            "Invalid extension link code format.",
        )

    res = await session.execute(
        select(ExtensionLink).where(ExtensionLink.link_code == code)
    )
    link = res.scalar_one_or_none()
    if link is None or link.link_code_expires_at is None:
        return _err(
            status.HTTP_400_BAD_REQUEST,
            "invalid_link_code",
            "Extension link code is invalid or already used.",
        )

    now = datetime.now(UTC)
    if now > _as_utc(link.link_code_expires_at):
        link.link_code = None
        link.link_code_expires_at = None
        await session.commit()
        return _err(
            status.HTTP_400_BAD_REQUEST,
            "link_code_expired",
            "Extension link code expired. Generate a fresh 2-minute code.",
        )

    settings = get_settings()
    ext_token = create_access_token(
        link.candidate_id,
        expires_minutes=settings.jwt_extension_expire_days * 24 * 60,
        scope="extension",
    )
    link.link_code = None
    link.link_code_expires_at = None
    link.is_linked = True
    link.linked_at = now
    link.extension_version = body.extension_version.strip()[:32] or "0.1.0"
    link.extension_token_hash = hash_token(ext_token)
    link.updated_at = now

    await session.commit()
    return {
        "candidate_id": link.candidate_id,
        "extension_token": ext_token,
        "linked_at": now.isoformat(),
        "extension_version": link.extension_version,
    }


@router.get("/api/v1/auth/extension-link/status")
async def extension_link_status(
    candidate_id: Annotated[str, Depends(get_current_candidate_id)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
) -> dict[str, Any]:
    res = await session.execute(
        select(ExtensionLink).where(ExtensionLink.candidate_id == candidate_id)
    )
    link = res.scalar_one_or_none()
    if link is None or not link.is_linked:
        return {"linked": False, "linked_at": None, "extension_version": None}
    return {
        "linked": True,
        "linked_at": _as_utc(link.linked_at).isoformat() if link.linked_at else None,
        "extension_version": link.extension_version,
    }


@router.delete("/api/v1/auth/extension-link")
async def revoke_extension_link(
    candidate_id: Annotated[str, Depends(get_current_candidate_id)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
) -> dict[str, bool]:
    res = await session.execute(
        select(ExtensionLink).where(ExtensionLink.candidate_id == candidate_id)
    )
    link = res.scalar_one_or_none()
    if link is not None:
        if link.extension_token_hash:
            mark_token_hash_revoked(link.extension_token_hash)
            exists = await session.execute(
                select(RevokedToken.id).where(
                    RevokedToken.token_hash == link.extension_token_hash
                )
            )
            if exists.scalar_one_or_none() is None:
                session.add(
                    RevokedToken(
                        token_hash=link.extension_token_hash,
                        candidate_id=candidate_id,
                    )
                )
        link.is_linked = False
        link.linked_at = None
        link.link_code = None
        link.link_code_expires_at = None
        link.extension_token_hash = None
        link.updated_at = datetime.now(UTC)
        await session.commit()

    return {"revoked": True, "linked": False}


# --- Personal Document Vault Routes ---


@router.get("/api/v1/documents")
async def list_documents(
    candidate_id: Annotated[str, Depends(get_current_candidate_id)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
) -> dict[str, Any]:
    docs_res = await session.execute(
        select(CandidateDocument)
        .where(CandidateDocument.candidate_id == candidate_id)
        .order_by(CandidateDocument.uploaded_at.desc())
    )
    docs = list(docs_res.scalars().all())

    facts_res = await session.execute(
        select(CandidateFact).where(CandidateFact.candidate_id == candidate_id)
    )
    facts_by_doc: dict[str, list[CandidateFact]] = {}
    for fact in facts_res.scalars().all():
        facts_by_doc.setdefault(fact.source_document_id, []).append(fact)

    return {
        "documents": [
            _serialize_document(doc, facts_by_doc.get(doc.document_id, []))
            for doc in docs
        ]
    }


@router.post("/api/v1/documents/upload", status_code=status.HTTP_201_CREATED)
async def upload_document(
    candidate_id: Annotated[str, Depends(get_current_candidate_id)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
    file: Annotated[UploadFile, File(...)],
    doc_category: Annotated[str, Form()] = "personal_record",
) -> Any:
    filename = Path(file.filename or "").name.strip()
    ext = Path(filename).suffix.lower()
    if not filename or ext not in ALLOWED_EXTENSIONS:
        return _err(
            status.HTTP_400_BAD_REQUEST,
            "invalid_document",
            "Unsupported file type. Allowed formats: .pdf, .docx, .txt.",
        )

    raw = await file.read()
    if len(raw) == 0:
        return _err(
            status.HTTP_400_BAD_REQUEST,
            "invalid_document",
            "Selected file is empty (0 bytes).",
        )
    if len(raw) > MAX_UPLOAD_BYTES:
        return _err(
            status.HTTP_400_BAD_REQUEST,
            "invalid_document",
            "File exceeds the 5 MB size limit.",
        )

    category = doc_category if doc_category in VALID_CATEGORIES else "other"
    try:
        extracted_text = _extract_text_from_bytes(ext, raw)
    except (
        BadZipFile,
        KeyError,
        OSError,
        PackageNotFoundError,
        PdfReadError,
        UnicodeError,
        ValueError,
    ):
        return _err(
            status.HTTP_422_UNPROCESSABLE_ENTITY,
            "document_parse_failed",
            "Could not extract text from the uploaded document. Ensure the file is not corrupted.",
        )

    await _ensure_candidate(session, candidate_id)
    document_id = f"doc_{uuid4().hex[:16]}"
    mime_type = file.content_type or (
        "application/pdf"
        if ext == ".pdf"
        else "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
        if ext == ".docx"
        else "text/plain"
    )

    pending_facts = await extract_pending_facts_with_enrichment(
        extracted_text,
        candidate_id=candidate_id,
        document_id=document_id,
        filename=filename,
        doc_category=category,
    )
    doc = CandidateDocument(
        document_id=document_id,
        candidate_id=candidate_id,
        filename=filename[:255],
        mime_type=mime_type[:120],
        doc_category=category,
        size_bytes=len(raw),
        status="pending_review" if pending_facts else "indexed",
        extracted_text=extracted_text[:50_000],
        file_bytes=raw,
    )
    session.add(doc)
    for fact in pending_facts:
        session.add(fact)

    await session.flush()
    await index_vault_document_chunks(
        session,
        get_embedding_service(),
        candidate_id=candidate_id,
        document_id=document_id,
        filename=filename[:255],
        doc_category=category,
        extracted_text=extracted_text[:50_000],
        commit=False,
    )

    await session.commit()
    await session.refresh(doc)
    return {
        "document": _serialize_document(doc, pending_facts),
        "pending_facts": [_serialize_fact(f) for f in pending_facts],
    }


@router.get("/api/v1/documents/{document_id}/download")
async def download_document(
    document_id: str,
    candidate_id: Annotated[str, Depends(get_current_candidate_id)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
) -> Any:
    doc_res = await session.execute(
        select(CandidateDocument).where(
            CandidateDocument.document_id == document_id,
            CandidateDocument.candidate_id == candidate_id,
        )
    )
    doc = doc_res.scalar_one_or_none()
    if doc is None:
        return _err(status.HTTP_404_NOT_FOUND, "not_found", "Document not found.")
    if not doc.file_bytes:
        return _err(
            status.HTTP_404_NOT_FOUND,
            "document_content_unavailable",
            "Raw file content is unavailable for this document. Re-upload it to the Document Vault.",
        )

    safe_filename = re.sub(r'["\\\r\n]', "_", doc.filename or "document")
    return Response(
        content=doc.file_bytes,
        media_type=doc.mime_type or "application/octet-stream",
        headers={
            "Content-Disposition": f'attachment; filename="{safe_filename}"',
            "X-Document-Filename": safe_filename,
            "Cache-Control": "no-store",
        },
    )


@router.get("/api/v1/documents/{document_id}/text")
async def get_document_text(
    document_id: str,
    candidate_id: Annotated[str, Depends(get_current_candidate_id)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
) -> Any:
    doc_res = await session.execute(
        select(CandidateDocument).where(
            CandidateDocument.document_id == document_id,
            CandidateDocument.candidate_id == candidate_id,
        )
    )
    doc = doc_res.scalar_one_or_none()
    if doc is None:
        return _err(status.HTTP_404_NOT_FOUND, "not_found", "Document not found.")

    extracted = doc.extracted_text or ""
    return {
        "document_id": doc.document_id,
        "filename": doc.filename,
        "doc_category": doc.doc_category,
        "extracted_text": extracted,
        "char_count": len(extracted),
    }


@router.get("/api/v1/documents/{document_id}/facts")
async def get_document_facts(
    document_id: str,
    candidate_id: Annotated[str, Depends(get_current_candidate_id)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
) -> Any:
    doc_res = await session.execute(
        select(CandidateDocument.document_id).where(
            CandidateDocument.document_id == document_id,
            CandidateDocument.candidate_id == candidate_id,
        )
    )
    if doc_res.scalar_one_or_none() is None:
        return _err(status.HTTP_404_NOT_FOUND, "not_found", "Document not found.")

    facts_res = await session.execute(
        select(CandidateFact)
        .where(
            CandidateFact.source_document_id == document_id,
            CandidateFact.candidate_id == candidate_id,
        )
        .order_by(CandidateFact.created_at.asc())
    )
    return {
        "document_id": document_id,
        "facts": [_serialize_fact(f) for f in facts_res.scalars().all()],
    }


@router.patch("/api/v1/documents/{document_id}/facts")
async def review_document_facts(
    document_id: str,
    body: FactReviewBatchRequest,
    candidate_id: Annotated[str, Depends(get_current_candidate_id)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
) -> Any:
    if not body.updates:
        return _err(
            status.HTTP_400_BAD_REQUEST,
            "invalid_request",
            "At least one fact review update is required.",
        )

    doc_res = await session.execute(
        select(CandidateDocument).where(
            CandidateDocument.document_id == document_id,
            CandidateDocument.candidate_id == candidate_id,
        )
    )
    doc = doc_res.scalar_one_or_none()
    if doc is None:
        return _err(status.HTTP_404_NOT_FOUND, "not_found", "Document not found.")

    facts_res = await session.execute(
        select(CandidateFact).where(
            CandidateFact.source_document_id == document_id,
            CandidateFact.candidate_id == candidate_id,
        )
    )
    facts_map = {f.fact_id: f for f in facts_res.scalars().all()}

    updated_count = 0
    now = datetime.now(UTC)
    for item in body.updates:
        target = facts_map.get(item.fact_id)
        if target is None:
            continue
        if item.approval_status in VALID_APPROVAL_STATUSES:
            target.approval_status = item.approval_status
        if isinstance(item.fact_value, str) and item.fact_value.strip():
            target.fact_value = item.fact_value.strip()[:500]
        if isinstance(item.fact_label, str) and item.fact_label.strip():
            target.fact_label = item.fact_label.strip()[:160]
        target.updated_at = now
        updated_count += 1

    all_facts = list(facts_map.values())
    has_pending = any(f.approval_status == "pending_review" for f in all_facts)
    doc.status = "pending_review" if has_pending else "indexed"
    await session.commit()

    return {
        "document_id": document_id,
        "updated_count": updated_count,
        "facts": [_serialize_fact(f) for f in all_facts],
    }


@router.post("/api/v1/documents/{document_id}/re-extract")
async def re_extract_document_facts(
    document_id: str,
    candidate_id: Annotated[str, Depends(get_current_candidate_id)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
) -> Any:
    doc_res = await session.execute(
        select(CandidateDocument).where(
            CandidateDocument.document_id == document_id,
            CandidateDocument.candidate_id == candidate_id,
        )
    )
    doc = doc_res.scalar_one_or_none()
    if doc is None:
        return _err(status.HTTP_404_NOT_FOUND, "not_found", "Document not found.")

    existing_res = await session.execute(
        select(CandidateFact)
        .where(
            CandidateFact.source_document_id == document_id,
            CandidateFact.candidate_id == candidate_id,
        )
        .order_by(CandidateFact.created_at.asc())
    )
    existing_facts = list(existing_res.scalars().all())
    existing_keys = {f.fact_key for f in existing_facts}

    extracted_candidates = await extract_pending_facts_with_enrichment(
        doc.extracted_text or "",
        candidate_id=candidate_id,
        document_id=document_id,
        filename=doc.filename,
        doc_category=doc.doc_category,
    )

    added_facts: list[CandidateFact] = []
    for fact in extracted_candidates:
        if fact.fact_key in existing_keys:
            continue
        existing_keys.add(fact.fact_key)
        session.add(fact)
        added_facts.append(fact)

    all_facts = [*existing_facts, *added_facts]
    has_pending = any(f.approval_status == "pending_review" for f in all_facts)
    doc.status = "pending_review" if has_pending else "indexed"

    await session.flush()
    if doc.extracted_text:
        await index_vault_document_chunks(
            session,
            get_embedding_service(),
            candidate_id=candidate_id,
            document_id=document_id,
            filename=doc.filename,
            doc_category=doc.doc_category,
            extracted_text=doc.extracted_text[:50_000],
            commit=False,
        )

    await session.commit()
    await session.refresh(doc)
    return {
        "document": _serialize_document(doc, all_facts),
        "added_count": len(added_facts),
        "new_pending_facts": [_serialize_fact(f) for f in added_facts],
        "facts": [_serialize_fact(f) for f in all_facts],
        "pending_facts": [
            _serialize_fact(f) for f in all_facts if f.approval_status == "pending_review"
        ],
    }


@router.delete("/api/v1/documents/{document_id}")
async def delete_document(
    document_id: str,
    candidate_id: Annotated[str, Depends(get_current_candidate_id)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
) -> Any:
    res = await session.execute(
        delete(CandidateDocument).where(
            CandidateDocument.document_id == document_id,
            CandidateDocument.candidate_id == candidate_id,
        )
    )
    if (res.rowcount or 0) == 0:
        await session.commit()
        return _err(status.HTTP_404_NOT_FOUND, "not_found", "Document not found.")
    await delete_vault_document_chunks(
        session,
        candidate_id=candidate_id,
        document_id=document_id,
        commit=False,
    )
    await session.commit()
    return {"deleted": True, "document_id": document_id}


@router.get("/api/v1/facts")
async def list_approved_facts(
    candidate_id: Annotated[str, Depends(get_current_candidate_id)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
) -> dict[str, Any]:
    res = await session.execute(
        select(CandidateFact)
        .where(
            CandidateFact.candidate_id == candidate_id,
            CandidateFact.approval_status == "approved",
        )
        .order_by(CandidateFact.updated_at.desc())
    )
    return {"facts": [_serialize_fact(f) for f in res.scalars().all()]}


@router.delete("/api/v1/facts/{fact_id}")
async def delete_fact(
    fact_id: str,
    candidate_id: Annotated[str, Depends(get_current_candidate_id)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
) -> Any:
    res = await session.execute(
        delete(CandidateFact).where(
            CandidateFact.fact_id == fact_id,
            CandidateFact.candidate_id == candidate_id,
        )
    )
    await session.commit()
    if (res.rowcount or 0) == 0:
        return _err(status.HTTP_404_NOT_FOUND, "not_found", "Fact not found.")
    return {"deleted": True, "fact_id": fact_id}