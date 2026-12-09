from __future__ import annotations

from typing import Any, Literal

from langgraph.graph import END, START, StateGraph

from app.agent.field_mapping.nodes.ats_lookup import ats_signature_lookup_node
from app.agent.field_mapping.nodes.batched_llm import batched_structured_llm_node
from app.agent.field_mapping.nodes.guardrail_validator import guardrail_validator_node
from app.agent.field_mapping.nodes.vector_rag import vector_memory_and_rag_node
from app.agent.field_mapping.state import FieldMappingState


def should_invoke_llm(
    state: FieldMappingState,
) -> Literal["skip_llm", "call_llm"]:
    """Conditional router: skip Node 3 completely when Tier 1/2 resolved every field."""
    if not state.get("unresolved_fields"):
        return "skip_llm"
    return "call_llm"


def build_field_mapping_graph() -> Any:
    """Build and compile the stateless tiered field-mapping StateGraph (no checkpointer)."""
    builder: StateGraph[FieldMappingState] = StateGraph(FieldMappingState)

    builder.add_node("ats_lookup", ats_signature_lookup_node)
    builder.add_node("vector_rag", vector_memory_and_rag_node)
    builder.add_node("batched_llm", batched_structured_llm_node)
    builder.add_node("guardrail_validator", guardrail_validator_node)

    builder.add_edge(START, "ats_lookup")
    builder.add_edge("ats_lookup", "vector_rag")
    builder.add_conditional_edges(
        "vector_rag",
        should_invoke_llm,
        {
            "skip_llm": "guardrail_validator",
            "call_llm": "batched_llm",
        },
    )
    builder.add_edge("batched_llm", "guardrail_validator")
    builder.add_edge("guardrail_validator", END)

    return builder.compile()


field_mapping_graph = build_field_mapping_graph()
