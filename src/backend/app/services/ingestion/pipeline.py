from __future__ import annotations

import asyncio
import inspect
import logging
import time
from typing import Any

from app.core.logging import get_logger, log_structured
from app.db.repositories.ingestion_repo import IngestionRepository
from app.schemas.ingestion import (
    AtomicChunk,
    DocumentCategory,
    IngestionResponse,
    ParsedResumeSchema,
)
from app.services.embeddings import EmbeddingService
from app.services.ingestion.chunkers.atomic_chunker import AtomicResumeChunker
from app.services.ingestion.chunkers.recursive_chunker import RecursiveDocumentChunker
from app.services.ingestion.extractors.resume_extractor import ResumeExtractor
from app.services.ingestion.loaders.registry import LoaderRegistry

logger = get_logger("hireloop.ingestion.pipeline")


class IngestionPipeline:
    """End-to-end async document ingestion orchestrator (load -> extract/chunk -> embed -> persist)."""

    def __init__(
        self,
        *,
        loader_registry: LoaderRegistry,
        resume_extractor: ResumeExtractor,
        atomic_chunker: AtomicResumeChunker,
        recursive_chunker: RecursiveDocumentChunker,
        embedding_service: EmbeddingService,
        repository: IngestionRepository,
    ) -> None:
        self.loader_registry = loader_registry
        self.resume_extractor = resume_extractor
        self.atomic_chunker = atomic_chunker
        self.recursive_chunker = recursive_chunker
        self.embedding_service = embedding_service
        self.repository = repository

    async def _embed_enriched_texts(
        self,
        enriched_texts: list[str],
    ) -> tuple[list[list[float]], str]:
        """Batch-embed enriched chunk strings without blocking the FastAPI event loop."""
        if not enriched_texts:
            return [], "none"

        embed_fn: Any = self.embedding_service.embed_texts
        if inspect.iscoroutinefunction(embed_fn):
            result = await embed_fn(enriched_texts)
        else:
            result = await asyncio.to_thread(embed_fn, enriched_texts)

        if isinstance(result, tuple) and len(result) == 2:
            vectors, engine = result
            return vectors, str(engine)
        return result, "custom"

    async def ingest_file(
        self,
        candidate_id: str,
        file_bytes: bytes,
        filename: str,
        doc_category: DocumentCategory,
    ) -> IngestionResponse:
        """Orchestrate multi-format document ingestion and atomic database persistence."""
        total_start = time.perf_counter()

        # Step 1: Parse raw bytes into normalized Markdown off the event loop
        load_start = time.perf_counter()
        loaded_doc = await asyncio.to_thread(
            self.loader_registry.load_document,
            file_bytes,
            filename,
            doc_category,
        )
        load_ms = round((time.perf_counter() - load_start) * 1000, 2)

        # Step 2: Structured extraction + deterministic chunking
        extract_chunk_start = time.perf_counter()
        parsed_resume: ParsedResumeSchema | None = None
        chunks: list[AtomicChunk]

        if doc_category == "resume":
            parsed_resume = await self.resume_extractor.extract(loaded_doc)
            chunks = await asyncio.to_thread(
                self.atomic_chunker.chunk,
                parsed_resume,
                candidate_id,
                loaded_doc.filename,
            )
        else:
            chunks = await asyncio.to_thread(
                self.recursive_chunker.chunk,
                loaded_doc,
                candidate_id,
            )
        extract_chunk_ms = round((time.perf_counter() - extract_chunk_start) * 1000, 2)

        # Step 3: Batch-embed context-enriched text (never raw_text)
        embed_start = time.perf_counter()
        enriched_texts = [chunk.enriched_text for chunk in chunks]
        embeddings, embedding_engine = await self._embed_enriched_texts(enriched_texts)
        embed_ms = round((time.perf_counter() - embed_start) * 1000, 2)

        # Step 4: Atomic persistence via IngestionRepository
        db_start = time.perf_counter()
        chunks_created = await self.repository.save_ingestion_bundle(
            candidate_id=candidate_id,
            parsed=parsed_resume,
            chunks=chunks,
            embeddings=embeddings,
            replace_resume_chunks=(doc_category == "resume"),
        )
        db_ms = round((time.perf_counter() - db_start) * 1000, 2)

        total_ms = round((time.perf_counter() - total_start) * 1000, 2)

        # Step 5: Log stage timings and return response
        log_structured(
            logger,
            logging.INFO,
            "[HireLoop] Document ingestion completed",
            candidate_id=candidate_id,
            filename=loaded_doc.filename,
            doc_category=doc_category,
            chunks_created=chunks_created,
            structured_profile_saved=parsed_resume is not None,
            embedding_engine=embedding_engine,
            load_ms=load_ms,
            extract_chunk_ms=extract_chunk_ms,
            embed_ms=embed_ms,
            db_ms=db_ms,
            processing_time_ms=total_ms,
        )

        return IngestionResponse(
            candidate_id=candidate_id,
            filename=loaded_doc.filename,
            doc_category=doc_category,
            chunks_created=chunks_created,
            chunk_ids=[chunk.chunk_id for chunk in chunks],
            structured_profile_saved=parsed_resume is not None,
            processing_time_ms=total_ms,
        )
