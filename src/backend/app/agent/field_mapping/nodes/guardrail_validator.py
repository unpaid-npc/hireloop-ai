from __future__ import annotations

from contextlib import AbstractContextManager, nullcontext
from typing import Any

from langchain_core.runnables import RunnableConfig

from app.agent.field_mapping.state import FieldMappingState

try:
    import logfire
except ImportError:  # pragma: no cover - optional runtime fallback
    logfire = None  # type: ignore[assignment]


def _safe_span(name: str, **attrs: Any) -> AbstractContextManager[Any]:
    if logfire is None:
        return nullcontext()
    return logfire.span(name, **attrs)


async def guardrail_validator_node(
    state: FieldMappingState,
    config: RunnableConfig,
) -> dict[str, Any]:
    """Node 4 pass-through hook for Layer 4 deterministic guardrails.

    Layer 4 will plug the 5 deterministic guardrails (citation verification,
    dropdown option validation, legal/sensitive field blocking, confidence
    thresholding, and prompt-injection sanitization) directly into this node
    without modifying the compiled graph topology.
    """
    _ = config
    resolved_count = len(state.get("resolved_fields") or [])
    with _safe_span(
        "node_4_guardrail_passthrough",
        resolved_count=resolved_count,
    ):
        return {}
