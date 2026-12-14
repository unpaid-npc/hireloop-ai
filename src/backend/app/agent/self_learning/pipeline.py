from __future__ import annotations

from collections.abc import Callable
from contextlib import AbstractAsyncContextManager, AbstractContextManager, nullcontext
from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession

from app.agent.self_learning.classifier import classify_user_edits
from app.agent.self_learning.pre_admission import run_pre_admission_gate
from app.agent.self_learning.write_engine import execute_memory_writes
from app.core.config import get_settings
from app.db.base import get_session_factory
from app.schemas.learning import SanitizedEdit, UserFieldEdit
from app.services.cache import CacheService, get_cache_service
from app.services.embeddings import get_embedding_service

try:
    import logfire
except ImportError:  # pragma: no cover - optional runtime fallback
    logfire = None  # type: ignore[assignment]


def _safe_span(name: str, **attrs: Any) -> AbstractContextManager[Any]:
    if logfire is None:
        return nullcontext()
    return logfire.span(name, **attrs)


async def run_self_learning_pipeline(
    candidate_id: str,
    portal_domain: str,
    edits: list[UserFieldEdit],
    session_factory: Callable[[], AbstractAsyncContextManager[AsyncSession]] | None = None,
    embedder: Any = None,
    cache: CacheService | None = None,
) -> dict[str, int]:
    """Execute the full Layer 5 self-learning pipeline in an isolated background DB session."""
    settings = get_settings()
    counts: dict[str, int] = {
        "raw": len(edits),
        "accepted": 0,
        "rejected_pre_admission": 0,
        "add": 0,
        "update": 0,
        "noop": 0,
        "reject": 0,
        "tokens_used": 0,
    }

    with _safe_span(
        "self_learning_background_pipeline",
        candidate_id=candidate_id,
        portal_domain=portal_domain,
        raw_edit_count=len(edits),
    ) as span:
        try:
            # Stage 1: Deterministic Pre-Admission Gate
            decisions = run_pre_admission_gate(
                edits,
                max_label_length=settings.MAX_LABEL_LENGTH,
                max_value_length=settings.MAX_EDIT_VALUE_LENGTH,
            )
            accepted_edits: list[SanitizedEdit] = [
                decision.sanitized_edit
                for decision in decisions
                if decision.accepted and decision.sanitized_edit is not None
            ]
            counts["accepted"] = len(accepted_edits)
            counts["rejected_pre_admission"] = len(edits) - len(accepted_edits)

            if not accepted_edits:
                return counts

            # Stage 2: Two-Stage Hybrid Classification
            classifications, tokens_used = await classify_user_edits(
                accepted_edits,
                portal_domain,
            )
            counts["tokens_used"] = tokens_used

            # Stage 3: Isolated DB Write Rules & Cache Coherency
            active_session_factory = session_factory or get_session_factory()
            active_embedder = embedder or get_embedding_service()
            active_cache = cache or get_cache_service()

            async with active_session_factory() as db:
                try:
                    write_results = await execute_memory_writes(
                        db=db,
                        embedder=active_embedder,
                        cache=active_cache,
                        candidate_id=candidate_id,
                        portal_domain=portal_domain,
                        accepted_edits=accepted_edits,
                        classifications=classifications,
                    )
                    await db.commit()
                except Exception:
                    await db.rollback()
                    raise

            for res in write_results:
                if res.action == "ADD":
                    counts["add"] += 1
                elif res.action == "UPDATE":
                    counts["update"] += 1
                elif res.action == "NOOP":
                    counts["noop"] += 1
                elif res.action == "REJECT":
                    counts["reject"] += 1
        except Exception:  # noqa: BLE001 - resilient background worker boundary
            if logfire is not None:
                logfire.exception(
                    "self_learning_pipeline_failed",
                    candidate_id=candidate_id,
                    portal_domain=portal_domain,
                )
        finally:
            if span is not None:
                span.set_attribute("accepted_count", counts["accepted"])
                span.set_attribute(
                    "rejected_pre_admission_count",
                    counts["rejected_pre_admission"],
                )
                span.set_attribute("add_count", counts["add"])
                span.set_attribute("update_count", counts["update"])
                span.set_attribute("noop_count", counts["noop"])
                span.set_attribute("reject_count", counts["reject"])
                span.set_attribute("tokens_used", counts["tokens_used"])

        return counts
