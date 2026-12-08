from __future__ import annotations

from typing import Any, Literal

from langgraph.graph import END, START, StateGraph
from sqlalchemy.ext.asyncio import AsyncSession

from app.agent.nodes_llm_guardrails import (
    node_3_batched_micro_llm,
    node_4_production_guardrails,
)
from app.agent.nodes_retrieval import (
    node_1_domain_cache_and_profile,
    node_2_vector_qa_and_resume_rag,
)
from app.agent.state import FieldDescriptor, HireLoopGraphState, LLMUsageInfo
from app.services.cache import CacheService
from app.services.embeddings import EmbeddingService
from app.services.llm_provider import BaseLLMProvider


def build_retrieval_graph(
    *,
    session: AsyncSession,
    cache: CacheService,
    embedding_service: EmbeddingService,
) -> Any:
    """Compile the Module B4 retrieval subgraph (Node 1 -> Node 2 -> END)."""

    async def _node_1(state: HireLoopGraphState) -> dict[str, Any]:
        return await node_1_domain_cache_and_profile(
            state,
            session=session,
            cache=cache,
        )

    async def _node_2(state: HireLoopGraphState) -> dict[str, Any]:
        return await node_2_vector_qa_and_resume_rag(
            state,
            session=session,
            embedding_service=embedding_service,
        )

    builder: StateGraph[HireLoopGraphState] = StateGraph(HireLoopGraphState)
    builder.add_node("node_1_domain_cache_and_profile", _node_1)
    builder.add_node("node_2_vector_qa_and_resume_rag", _node_2)

    builder.add_edge(START, "node_1_domain_cache_and_profile")
    builder.add_edge(
        "node_1_domain_cache_and_profile",
        "node_2_vector_qa_and_resume_rag",
    )
    builder.add_edge("node_2_vector_qa_and_resume_rag", END)

    return builder.compile()


async def run_retrieval_pipeline(
    session: AsyncSession,
    cache: CacheService,
    embedding_service: EmbeddingService,
    candidate_id: str,
    portal_domain: str,
    fields: list[FieldDescriptor],
    use_learned_qa: bool = True,
) -> HireLoopGraphState:
    """Execute compiled LangGraph retrieval pipeline (Nodes 1 & 2) for a candidate."""
    compiled = build_retrieval_graph(
        session=session,
        cache=cache,
        embedding_service=embedding_service,
    )

    initial_state: HireLoopGraphState = {
        "candidate_id": candidate_id,
        "portal_domain": portal_domain,
        "fields": fields,
        "use_learned_qa": use_learned_qa,
        "resolved_fields": {},
        "unresolved_fields": [],
        "retrieved_chunks_by_field": {},
        "allowed_evidence_ids_by_field": {},
        "candidate_summary": {},
        "approved_facts": [],
        "page_context": {},
        "profile_context": {},
        "llm_usage": LLMUsageInfo(llm_called=False),
        "final_mapped_fields": [],
        "node_trace": [],
    }
    return await compiled.ainvoke(initial_state)


def _route_after_node_2(
    state: HireLoopGraphState,
) -> Literal["node_3_batched_micro_llm", "node_4_production_guardrails"]:
    if state.get("unresolved_fields"):
        return "node_3_batched_micro_llm"
    return "node_4_production_guardrails"


def build_mapping_graph(
    *,
    session: AsyncSession,
    cache: CacheService,
    embedding_service: EmbeddingService,
    llm_provider: BaseLLMProvider,
) -> Any:
    """Compile full 4-node mapping graph with conditional Tier-3 LLM routing."""

    async def _node_1(state: HireLoopGraphState) -> dict[str, Any]:
        return await node_1_domain_cache_and_profile(
            state,
            session=session,
            cache=cache,
        )

    async def _node_2(state: HireLoopGraphState) -> dict[str, Any]:
        return await node_2_vector_qa_and_resume_rag(
            state,
            session=session,
            embedding_service=embedding_service,
        )

    async def _node_3(state: HireLoopGraphState) -> dict[str, Any]:
        return await node_3_batched_micro_llm(
            state,
            cache=cache,
            llm_provider=llm_provider,
        )

    async def _node_4(state: HireLoopGraphState) -> dict[str, Any]:
        return await node_4_production_guardrails(state)

    builder: StateGraph[HireLoopGraphState] = StateGraph(HireLoopGraphState)
    builder.add_node("node_1_domain_cache_and_profile", _node_1)
    builder.add_node("node_2_vector_qa_and_resume_rag", _node_2)
    builder.add_node("node_3_batched_micro_llm", _node_3)
    builder.add_node("node_4_production_guardrails", _node_4)

    builder.add_edge(START, "node_1_domain_cache_and_profile")
    builder.add_edge(
        "node_1_domain_cache_and_profile",
        "node_2_vector_qa_and_resume_rag",
    )
    builder.add_conditional_edges(
        "node_2_vector_qa_and_resume_rag",
        _route_after_node_2,
        {
            "node_3_batched_micro_llm": "node_3_batched_micro_llm",
            "node_4_production_guardrails": "node_4_production_guardrails",
        },
    )
    builder.add_edge("node_3_batched_micro_llm", "node_4_production_guardrails")
    builder.add_edge("node_4_production_guardrails", END)

    return builder.compile()


async def run_mapping_pipeline(
    session: AsyncSession,
    cache: CacheService,
    embedding_service: EmbeddingService,
    llm_provider: BaseLLMProvider,
    candidate_id: str,
    portal_domain: str,
    fields: list[FieldDescriptor],
    page_context: dict[str, str] | None = None,
    profile_context: dict[str, Any] | None = None,
    use_learned_qa: bool = True,
) -> HireLoopGraphState:
    """Execute full LangGraph mapping pipeline (Nodes 1 -> 2 -> [3] -> 4)."""
    compiled = build_mapping_graph(
        session=session,
        cache=cache,
        embedding_service=embedding_service,
        llm_provider=llm_provider,
    )

    initial_state: HireLoopGraphState = {
        "candidate_id": candidate_id,
        "portal_domain": portal_domain,
        "fields": fields,
        "use_learned_qa": use_learned_qa,
        "resolved_fields": {},
        "unresolved_fields": [],
        "retrieved_chunks_by_field": {},
        "allowed_evidence_ids_by_field": {},
        "candidate_summary": {},
        "approved_facts": [],
        "page_context": dict(page_context or {}),
        "profile_context": dict(profile_context or {}),
        "llm_usage": LLMUsageInfo(llm_called=False),
        "final_mapped_fields": [],
        "node_trace": [],
    }
    return await compiled.ainvoke(initial_state)
