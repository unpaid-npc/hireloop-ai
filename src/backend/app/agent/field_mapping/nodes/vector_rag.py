from __future__ import annotations

import asyncio
import inspect
from contextlib import AbstractContextManager, nullcontext
from typing import Any

from langchain_core.runnables import RunnableConfig
from sqlalchemy.ext.asyncio import AsyncSession

from app.agent.field_mapping.state import FieldMappingState
from app.core.config import get_settings
from app.db.repository import search_learned_qa_vectors, search_resume_chunks
from app.schemas.field_mapping import DistilledField, MappedFieldResult

try:
    import logfire
except ImportError:  # pragma: no cover - optional runtime fallback
    logfire = None  # type: ignore[assignment]


def _safe_span(name: str, **attrs: Any) -> AbstractContextManager[Any]:
    if logfire is None:
        return nullcontext()
    return logfire.span(name, **attrs)


async def _batch_embed_labels(
    embedder: Any,
    labels: list[str],
) -> list[list[float]]:
    """Batch-embed field labels in ONE non-blocking call.

    Supports both synchronous ``embed_texts(labels) -> list[list[float]]`` (offloaded
    via ``asyncio.to_thread``) and async ``EmbeddingService.embed_texts(labels)``
    returning ``(vectors, engine)``.
    """
    embed_fn = embedder.embed_texts
    if inspect.iscoroutinefunction(embed_fn):
        result = await embed_fn(labels)
    else:
        result = await asyncio.to_thread(embed_fn, labels)
        if inspect.isawaitable(result):
            result = await result

    if isinstance(result, tuple) and len(result) == 2:
        vectors, _engine = result
        return list(vectors)
    return list(result)


async def vector_memory_and_rag_node(
    state: FieldMappingState,
    config: RunnableConfig,
) -> dict[str, Any]:
    """Node 2 (0 LLM tokens): Tenant-scoped Q&A vector memory + Top-K resume RAG."""
    unresolved_fields: list[DistilledField] = list(state.get("unresolved_fields") or [])
    if not unresolved_fields:
        return {}

    configurable = config.get("configurable") or {}
    db: AsyncSession | None = configurable.get("db")
    embedder: Any = configurable.get("embedder")
    if db is None or embedder is None:
        raise ValueError(
            "vector_memory_and_rag_node requires 'db' and 'embedder' in config['configurable']"
        )

    candidate_id = state["candidate_id"]
    settings = get_settings()
    qa_threshold = settings.qa_similarity_threshold
    top_k = settings.top_k_resume_chunks

    with _safe_span(
        "field_mapping.node_2_vector_rag",
        incoming_count=len(unresolved_fields),
    ) as span:
        labels = [field.label for field in unresolved_fields]
        query_vectors = await _batch_embed_labels(embedder, labels)

        resolved: list[MappedFieldResult] = []
        remaining_fields: list[DistilledField] = []
        rag_context_chunks: dict[str, str] = dict(state.get("rag_context_chunks") or {})

        for field, query_vector in zip(unresolved_fields, query_vectors, strict=True):
            qa_matches = await search_learned_qa_vectors(
                db,
                candidate_id=candidate_id,
                query_embedding=query_vector,
                threshold=qa_threshold,
                limit=1,
            )

            if qa_matches:
                match, similarity = qa_matches[0]
                clamped_score = round(min(1.0, max(0.0, float(similarity))), 4)
                resolved.append(
                    MappedFieldResult(
                        field_uid=field.field_uid,
                        proposed_value=match.answer_value,
                        confidence_score=clamped_score,
                        action="AUTO_FILL",
                        resolved_tier="TIER_2_VECTOR",
                        supporting_evidence_id=f"qa:{match.id}",
                    )
                )
                continue

            remaining_fields.append(field)
            chunk_matches = await search_resume_chunks(
                db,
                candidate_id=candidate_id,
                query_embedding=query_vector,
                top_k=top_k,
            )
            for chunk, _sim in chunk_matches:
                rag_context_chunks[chunk.chunk_id] = chunk.content_text

        if span is not None:
            span.set_attribute("resolved_count", len(resolved))
            span.set_attribute("remaining_count", len(remaining_fields))
            span.set_attribute("chunks_retrieved", len(rag_context_chunks))

        return {
            "resolved_fields": resolved,
            "unresolved_fields": remaining_fields,
            "rag_context_chunks": rag_context_chunks,
        }
