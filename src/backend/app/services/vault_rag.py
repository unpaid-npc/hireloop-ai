from __future__ import annotations

import asyncio
import inspect
from datetime import UTC, datetime

from langchain_text_splitters import RecursiveCharacterTextSplitter
from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import Candidate, CandidateDocument, ResumeSemanticChunk
from app.services.embeddings import EmbeddingService

VAULT_CHUNK_PREFIX = "vault_"
_DEFAULT_CHUNK_SIZE = 900
_DEFAULT_CHUNK_OVERLAP = 120
_MIN_VAULT_CHUNK_CHARS = 15


def build_vault_chunk_prefix(candidate_id: str, document_id: str) -> str:
    return f"{candidate_id.strip()}:{VAULT_CHUNK_PREFIX}{document_id.strip()}_"


def _split_vault_text(extracted_text: str) -> list[str]:
    cleaned = (extracted_text or "").strip()
    if len(cleaned) < _MIN_VAULT_CHUNK_CHARS:
        return []
    if len(cleaned) <= _DEFAULT_CHUNK_SIZE:
        return [cleaned]

    splitter = RecursiveCharacterTextSplitter(
        chunk_size=_DEFAULT_CHUNK_SIZE,
        chunk_overlap=_DEFAULT_CHUNK_OVERLAP,
    )
    pieces = [piece.strip() for piece in splitter.split_text(cleaned)]
    valid = [p for p in pieces if len(p) >= _MIN_VAULT_CHUNK_CHARS]
    return valid or [cleaned[:_DEFAULT_CHUNK_SIZE]]


async def _embed_texts_async(
    embedding_service: EmbeddingService,
    texts: list[str],
) -> list[list[float]]:
    if not texts:
        return []
    embed_fn = embedding_service.embed_texts
    if inspect.iscoroutinefunction(embed_fn):
        result = await embed_fn(texts)
    else:
        result = await asyncio.to_thread(embed_fn, texts)
    if isinstance(result, tuple) and len(result) == 2:
        vectors, _engine = result
        return vectors
    return result


async def _ensure_candidate_row(session: AsyncSession, candidate_id: str) -> None:
    res = await session.execute(
        select(Candidate.candidate_id).where(Candidate.candidate_id == candidate_id)
    )
    if res.scalar_one_or_none() is None:
        session.add(Candidate(candidate_id=candidate_id))
        await session.flush()


async def delete_vault_document_chunks(
    session: AsyncSession,
    *,
    candidate_id: str,
    document_id: str,
    commit: bool = False,
) -> int:
    """Remove all RAG chunks belonging to a deleted Document Vault file for candidate_id."""
    cid = candidate_id.strip()
    did = document_id.strip()
    if not cid or not did:
        return 0

    prefix = build_vault_chunk_prefix(cid, did)
    res = await session.execute(
        delete(ResumeSemanticChunk).where(
            ResumeSemanticChunk.candidate_id == cid,
            ResumeSemanticChunk.chunk_id.like(f"{prefix}%"),
        )
    )
    if commit:
        await session.commit()
    return int(res.rowcount or 0)


async def index_vault_document_chunks(
    session: AsyncSession,
    embedding_service: EmbeddingService,
    *,
    candidate_id: str,
    document_id: str,
    filename: str,
    doc_category: str,
    extracted_text: str,
    commit: bool = True,
) -> int:
    """Chunk, embed, and persist a Document Vault file into ResumeSemanticChunk for RAG."""
    cid = candidate_id.strip()
    did = document_id.strip()
    if not cid or not did:
        return 0

    await delete_vault_document_chunks(
        session,
        candidate_id=cid,
        document_id=did,
        commit=False,
    )

    pieces = _split_vault_text(extracted_text)
    if not pieces:
        if commit:
            await session.commit()
        return 0

    await _ensure_candidate_row(session, cid)

    safe_category = (doc_category or "other").strip()[:48] or "other"
    source_section = f"vault_{safe_category}"[:64]
    prefix = build_vault_chunk_prefix(cid, did)

    enriched_texts = [
        f"Source: {filename} | Category: {safe_category} | Content: {piece}"
        for piece in pieces
    ]
    embeddings = await _embed_texts_async(embedding_service, enriched_texts)

    now = datetime.now(UTC)
    for idx, (content, vector) in enumerate(
        zip(enriched_texts, embeddings, strict=True),
        start=1,
    ):
        chunk_id = f"{prefix}{idx:02d}"[:128]
        session.add(
            ResumeSemanticChunk(
                chunk_id=chunk_id,
                candidate_id=cid,
                source_section=source_section,
                content_text=content,
                embedding=[float(v) for v in vector],
                created_at=now,
            )
        )

    await session.flush()
    if commit:
        await session.commit()
    return len(pieces)


async def ensure_vault_documents_indexed(
    session: AsyncSession,
    embedding_service: EmbeddingService,
    *,
    candidate_id: str,
) -> int:
    """Backfill RAG chunks on demand for any existing Vault document with extracted_text."""
    cid = candidate_id.strip()
    if not cid:
        return 0

    docs_res = await session.execute(
        select(CandidateDocument).where(CandidateDocument.candidate_id == cid)
    )
    docs = [
        doc
        for doc in docs_res.scalars().all()
        if (doc.extracted_text or "").strip()
        and len((doc.extracted_text or "").strip()) >= _MIN_VAULT_CHUNK_CHARS
    ]
    if not docs:
        return 0

    existing_ids_res = await session.execute(
        select(ResumeSemanticChunk.chunk_id).where(
            ResumeSemanticChunk.candidate_id == cid,
            ResumeSemanticChunk.chunk_id.like(f"{cid}:{VAULT_CHUNK_PREFIX}%"),
        )
    )
    existing_chunk_ids = list(existing_ids_res.scalars().all())

    indexed_total = 0
    for doc in docs:
        prefix = build_vault_chunk_prefix(cid, doc.document_id)
        if any(cid_val.startswith(prefix) for cid_val in existing_chunk_ids):
            continue
        indexed_total += await index_vault_document_chunks(
            session,
            embedding_service,
            candidate_id=cid,
            document_id=doc.document_id,
            filename=doc.filename,
            doc_category=doc.doc_category,
            extracted_text=doc.extracted_text,
            commit=False,
        )

    if indexed_total > 0:
        await session.commit()
    return indexed_total
