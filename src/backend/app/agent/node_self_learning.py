from __future__ import annotations

import re
from typing import Any, Literal, TypedDict

from langgraph.graph import END, START, StateGraph
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.repository import (
    get_candidate_bundle,
    save_learned_qa,
    upsert_candidate_profile,
)
from app.schemas.mapping import LearnedEditInput
from app.services.embeddings import EmbeddingService, compute_label_hash
from app.services.guardrails import (
    MAX_VALUE_LENGTH,
    is_blocked_legal_or_sensitive,
    sanitize_dom_text,
)

EditCategory = Literal["REUSABLE_FACT", "ROLE_SPECIFIC_ESSAY"]

_ESSAY_LABEL_RE = re.compile(
    r"(?:why\s+(?:do\s+you\s+want|are\s+you\s+interested|join)"
    r"|cover\s*letter"
    r"|about\s+(?:this\s+company|our\s+mission)"
    r"|describe\s+a\s+)",
    re.IGNORECASE,
)

_CORE_ATTRIBUTE_PATTERNS: list[tuple[str, re.Pattern[str]]] = [
    (
        "expected_ctc",
        re.compile(
            r"\bexpected\s*(?:annual\s*)?(?:ctc|salary|compensation)\b|\bexpected\s+ctc\b",
            re.IGNORECASE,
        ),
    ),
    (
        "current_ctc",
        re.compile(
            r"\bcurrent\s*(?:annual\s*)?(?:ctc|salary|compensation)\b|\bcurrent\s+ctc\b",
            re.IGNORECASE,
        ),
    ),
    (
        "notice_period_days",
        re.compile(r"\bnotice\s*period\b", re.IGNORECASE),
    ),
    (
        "requires_visa_sponsorship",
        re.compile(
            r"\bvisa\s*sponsorship\b|\brequire(?:s)?\s+(?:visa\s+)?sponsorship\b",
            re.IGNORECASE,
        ),
    ),
    (
        "willing_to_relocate",
        re.compile(r"\bwilling\s+to\s+relocate\b|\brelocat(?:e|ion)\b", re.IGNORECASE),
    ),
]

_INT_RE = re.compile(r"\d+")


class SelfLearningState(TypedDict, total=False):
    candidate_id: str
    portal_domain: str
    edits: list[LearnedEditInput]
    saved_count: int
    skipped_sensitive_count: int
    updated_profile_fields: list[str]
    node_trace: list[str]


def _classify_core_attribute(label_text: str) -> str | None:
    for attr_name, pattern in _CORE_ATTRIBUTE_PATTERNS:
        if pattern.search(label_text):
            return attr_name
    return None


def _coerce_attribute_value(attr_name: str, raw_value: str) -> Any:
    cleaned = raw_value.strip()
    if attr_name == "notice_period_days":
        match = _INT_RE.search(cleaned)
        return int(match.group(0)) if match else cleaned
    if attr_name in {"requires_visa_sponsorship", "willing_to_relocate"}:
        lower = cleaned.lower()
        if lower in {"yes", "y", "true", "1"}:
            return True
        if lower in {"no", "n", "false", "0"}:
            return False
    return cleaned


def classify_edit_category(
    label_text: str,
    field_type: str,
    final_user_value: str,
) -> EditCategory:
    if (
        field_type.strip().lower() == "textarea"
        or len(final_user_value) > 120
        or _ESSAY_LABEL_RE.search(label_text)
    ):
        return "ROLE_SPECIFIC_ESSAY"
    return "REUSABLE_FACT"


async def node_5_self_learning_ingestion(
    state: SelfLearningState,
    *,
    session: AsyncSession,
    embedding_service: EmbeddingService,
) -> dict[str, Any]:
    """Node 5: Guardrail-screened self-learning ingestion into SQL attributes & vector memory."""
    candidate_id = state["candidate_id"]
    portal_domain = state["portal_domain"].strip().lower()
    edits = state.get("edits", [])
    trace = [*state.get("node_trace", []), "node_5_self_learning_ingestion"]

    skipped_sensitive_count = 0
    accepted: list[tuple[str, str, str, EditCategory, str | None]] = []

    for edit in edits:
        clean_label = sanitize_dom_text(edit.label_text, max_len=300)
        clean_field_type = sanitize_dom_text(edit.field_type, max_len=32).lower() or "text"
        clean_value = edit.final_user_value.strip()[:MAX_VALUE_LENGTH].strip()

        # Guardrail #4: Screen BEFORE any storage or embedding
        if is_blocked_legal_or_sensitive(clean_label, "", clean_field_type):
            skipped_sensitive_count += 1
            continue

        if not clean_label or not clean_value:
            continue

        category = classify_edit_category(clean_label, clean_field_type, clean_value)
        core_attr = _classify_core_attribute(clean_label)
        accepted.append((clean_label, clean_field_type, clean_value, category, core_attr))

    if not accepted:
        return {
            "saved_count": 0,
            "skipped_sensitive_count": skipped_sensitive_count,
            "updated_profile_fields": [],
            "node_trace": trace,
        }

    # Ensure parent candidate row exists (FK requirement for learned_qa_vectors)
    attribute_updates: dict[str, Any] = {}
    updated_profile_fields: list[str] = []
    for _label, _ftype, clean_value, _cat, core_attr in accepted:
        if core_attr is not None:
            attribute_updates[core_attr] = _coerce_attribute_value(core_attr, clean_value)
            if core_attr not in updated_profile_fields:
                updated_profile_fields.append(core_attr)

    existing_bundle = await get_candidate_bundle(session, candidate_id)
    if existing_bundle is None or attribute_updates:
        profile_payload = (
            {"attributes_jsonb": attribute_updates} if attribute_updates else {}
        )
        await upsert_candidate_profile(session, candidate_id, profile_payload)

    vectors, _ = await embedding_service.embed_texts([item[0] for item in accepted])

    saved_count = 0
    for (clean_label, clean_field_type, clean_value, category, _attr), vector in zip(
        accepted,
        vectors,
        strict=True,
    ):
        await save_learned_qa(
            session,
            candidate_id=candidate_id,
            portal_domain=portal_domain,
            label_text=clean_label,
            normalized_label_hash=compute_label_hash(clean_label),
            field_type=clean_field_type,
            answer_value=clean_value,
            category=category,
            embedding=vector,
        )
        saved_count += 1

    return {
        "saved_count": saved_count,
        "skipped_sensitive_count": skipped_sensitive_count,
        "updated_profile_fields": updated_profile_fields,
        "node_trace": trace,
    }


def build_self_learning_graph(
    *,
    session: AsyncSession,
    embedding_service: EmbeddingService,
) -> Any:
    """Compile Node 5 LangGraph state machine (START -> node_5 -> END)."""

    async def _node_5(state: SelfLearningState) -> dict[str, Any]:
        return await node_5_self_learning_ingestion(
            state,
            session=session,
            embedding_service=embedding_service,
        )

    builder: StateGraph[SelfLearningState] = StateGraph(SelfLearningState)
    builder.add_node("node_5_self_learning_ingestion", _node_5)
    builder.add_edge(START, "node_5_self_learning_ingestion")
    builder.add_edge("node_5_self_learning_ingestion", END)
    return builder.compile()


async def run_self_learning_pipeline(
    session: AsyncSession,
    embedding_service: EmbeddingService,
    candidate_id: str,
    portal_domain: str,
    edits: list[LearnedEditInput],
) -> SelfLearningState:
    """Execute compiled LangGraph Node 5 self-learning ingestion pipeline."""
    compiled = build_self_learning_graph(
        session=session,
        embedding_service=embedding_service,
    )
    initial_state: SelfLearningState = {
        "candidate_id": candidate_id,
        "portal_domain": portal_domain,
        "edits": edits,
        "saved_count": 0,
        "skipped_sensitive_count": 0,
        "updated_profile_fields": [],
        "node_trace": [],
    }
    return await compiled.ainvoke(initial_state)
