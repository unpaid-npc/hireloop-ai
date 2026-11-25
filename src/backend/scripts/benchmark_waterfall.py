"""Offline reproducible token-cost & latency benchmark for HireLoop AI Viva slides.

Simulates a 15-field ATS career application across:
  - Baseline: Full-Page 2 MB HTML / Vision Bot (~45,000 tokens/application)
  - Application #1 (Cold Start): Tier 1 local heuristics + Tier 3 batched Micro-LLM
  - Application #2 (Post-Learning via Node 5): Tier 1 + Tier 2 semantic memory (0 LLM calls)

Usage:
    python scripts/benchmark_waterfall.py
"""

from __future__ import annotations

import asyncio
import math
import os
import sys
import tempfile
import time
from pathlib import Path
from typing import Any

# Ensure src/backend is importable when invoked as `python scripts/benchmark_waterfall.py`
BACKEND_ROOT = Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from app.agent.graph import run_mapping_pipeline
from app.agent.node_self_learning import run_self_learning_pipeline
from app.agent.state import FieldDescriptor, RetrievedChunk
from app.core.config import get_settings
from app.db.base import dispose_engine, get_session_factory, init_db_tables
from app.db.repository import (
    replace_resume_chunks,
    upsert_candidate_profile,
)
from app.schemas.mapping import (
    LearnedEditInput,
    LLMFieldMappingBatch,
    LLMFieldSuggestion,
)
from app.services.cache import CacheService
from app.services.embeddings import EmbeddingService
from app.services.llm_provider import (
    BaseLLMProvider,
    LLMResponse,
    build_safe_mapping_messages,
)

# Typical full-page DOM / Vision cloud browser-agent cost on a 2 MB Workday/Greenhouse page
BASELINE_FULL_HTML_VISION_TOKENS = 45_000

# 15-field Greenhouse mock portal breakdown:
#   7 fields resolved locally on client in Tier 1 (First/Last/Email/Phone/City/LinkedIn/GitHub)
#   2 file uploads handled locally via DataTransfer (Resume, Cover Letter)
#   1 legal certification blocked by Guardrail #4
#   5 backend fields sent to /api/v1/map-fields
CLIENT_TIER1_FIELDS_COUNT = 7
CLIENT_FILE_FIELDS_COUNT = 2

BACKEND_TEST_FIELDS: list[FieldDescriptor] = [
    FieldDescriptor(
        field_uid="hl-field-10",
        label_text="How many years of production experience do you have with Python and FastAPI?",
        section_header="Application Questions",
        field_type="select",
        options=["0-1 years", "1-3 years", "3-5 years", "5+ years"],
        required=True,
    ),
    FieldDescriptor(
        field_uid="hl-field-11",
        label_text="What is your expected annual compensation (CTC)?",
        section_header="Application Questions",
        field_type="text",
        required=True,
    ),
    FieldDescriptor(
        field_uid="hl-field-12",
        label_text="Do you require visa sponsorship?",
        section_header="Application Questions",
        field_type="radio",
        options=["Yes", "No"],
        required=True,
    ),
    FieldDescriptor(
        field_uid="hl-field-13",
        label_text="Current Notice Period (Days)",
        section_header="Application Questions",
        field_type="number",
    ),
    FieldDescriptor(
        field_uid="hl-field-14",
        label_text="I certify under penalty of perjury that all information provided in this application is accurate.",
        section_header="Application Questions",
        field_type="checkbox",
        required=True,
    ),
]


class BenchmarkSimulatedLLMProvider(BaseLLMProvider):
    """Offline deterministic Micro-LLM simulator estimating real prompt/output tokens."""

    async def map_fields_batch(
        self,
        fields: list[FieldDescriptor],
        evidence_map: dict[str, list[RetrievedChunk]],
        candidate_summary: dict[str, Any],
    ) -> LLMResponse:
        system_prompt, user_prompt = build_safe_mapping_messages(
            fields,
            evidence_map,
            candidate_summary,
        )
        input_tokens = math.ceil((len(system_prompt) + len(user_prompt)) / 4)

        suggestions: list[LLMFieldSuggestion] = []
        for field in fields:
            label = field.label_text.lower()
            if "python" in label and "fastapi" in label:
                suggestions.append(
                    LLMFieldSuggestion(
                        field_uid=field.field_uid,
                        proposed_value="6 years",
                        confidence_score=0.93,
                        supporting_evidence_id="chunk_exp_01",
                    )
                )
            elif "notice" in label:
                suggestions.append(
                    LLMFieldSuggestion(
                        field_uid=field.field_uid,
                        proposed_value="30",
                        confidence_score=0.91,
                        supporting_evidence_id="candidate_profile",
                    )
                )
            elif "visa" in label:
                suggestions.append(
                    LLMFieldSuggestion(
                        field_uid=field.field_uid,
                        proposed_value="No",
                        confidence_score=0.90,
                        supporting_evidence_id="candidate_profile",
                    )
                )
            elif "ctc" in label or "compensation" in label:
                suggestions.append(
                    LLMFieldSuggestion(
                        field_uid=field.field_uid,
                        proposed_value="24 LPA",
                        confidence_score=0.72,
                        supporting_evidence_id="candidate_profile",
                    )
                )

        batch = LLMFieldMappingBatch(suggestions=suggestions)
        output_tokens = math.ceil(len(batch.model_dump_json()) / 4)

        return LLMResponse(
            batch=batch,
            provider_name="gemini-simulated",
            model_id="gemini-3.5-flash-lite",
            input_tokens=input_tokens,
            output_tokens=output_tokens,
        )


async def run_benchmark() -> None:
    with tempfile.TemporaryDirectory(prefix="hireloop_bench_") as tmp_dir:
        db_path = Path(tmp_dir) / "benchmark.db"
        os.environ["APP_ENV"] = "development"
        os.environ["DATABASE_URL"] = f"sqlite+aiosqlite:///{db_path.as_posix()}"
        os.environ["REDIS_URL"] = "memory://"
        os.environ["EMBEDDING_PROVIDER"] = "local-hash"
        get_settings.cache_clear()

        await init_db_tables()
        cache = CacheService(redis_url="memory://")
        embedder = EmbeddingService(provider="local-hash")
        llm = BenchmarkSimulatedLLMProvider()
        session_factory = get_session_factory()

        try:
            async with session_factory() as session:
                await upsert_candidate_profile(
                    session,
                    candidate_id="cand_01_aarav",
                    profile_data={
                        "first_name": "Aarav",
                        "last_name": "Sharma",
                        "email": "aarav.sharma.synthetic@example.com",
                        "city": "Bengaluru",
                        "country": "India",
                        "total_experience_years": 6.0,
                        "attributes_jsonb": {
                            "expected_ctc": "24 LPA",
                            "notice_period_days": 30,
                            "requires_visa_sponsorship": False,
                        },
                    },
                )

                chunk_texts = [
                    "Role: Senior Backend Engineer at FinTech Corp (01/2023-Present) | Tech: Python, FastAPI, pgvector | Achievement: Built Python FastAPI microservices serving 2M+ requests/day.",
                    "Role: Backend Software Engineer at CloudSys (06/2020-12/2022) | Tech: PostgreSQL, Redis, Docker | Achievement: Designed low-latency caching layers.",
                    "Technical Skills: Python, FastAPI, PostgreSQL, pgvector, Redis, Docker | Total Experience: 6 years",
                ]
                vecs, _ = await embedder.embed_texts(chunk_texts)
                await replace_resume_chunks(
                    session,
                    candidate_id="cand_01_aarav",
                    chunks=[
                        {
                            "chunk_id": f"cand_01_aarav:chunk_exp_{idx:02d}",
                            "source_section": "work_experience",
                            "content_text": text,
                            "embedding": vec,
                        }
                        for idx, (text, vec) in enumerate(
                            zip(chunk_texts, vecs, strict=True), start=1
                        )
                    ],
                )

                # Application #1: Cold Start (no learned Q&A memory yet)
                t0 = time.perf_counter()
                cold_state = await run_mapping_pipeline(
                    session=session,
                    cache=cache,
                    embedding_service=embedder,
                    llm_provider=llm,
                    candidate_id="cand_01_aarav",
                    portal_domain="boards.greenhouse.io",
                    fields=BACKEND_TEST_FIELDS,
                )
                cold_ms = round((time.perf_counter() - t0) * 1000, 2)
                cold_mapped = cold_state["final_mapped_fields"]
                cold_tier2 = sum(1 for m in cold_mapped if m.tier_used == "TIER_2_VECTOR")
                cold_tier3 = sum(1 for m in cold_mapped if m.tier_used == "TIER_3_LLM")
                cold_blocked = sum(1 for m in cold_mapped if m.tier_used == "GUARDRAIL_BLOCK")
                cold_usage = cold_state["llm_usage"]
                cold_tokens = cold_usage.input_tokens + cold_usage.output_tokens

                # Node 5 Self-Learning after Candidate confirms Application #1 answers
                await run_self_learning_pipeline(
                    session=session,
                    embedding_service=embedder,
                    candidate_id="cand_01_aarav",
                    portal_domain="boards.greenhouse.io",
                    edits=[
                        LearnedEditInput(
                            label_text="How many years of production experience do you have with Python and FastAPI?",
                            field_type="select",
                            final_user_value="5+ years",
                        ),
                        LearnedEditInput(
                            label_text="What is your expected annual compensation (CTC)?",
                            field_type="text",
                            final_user_value="24 LPA",
                        ),
                        LearnedEditInput(
                            label_text="Do you require visa sponsorship?",
                            field_type="radio",
                            final_user_value="No",
                        ),
                        LearnedEditInput(
                            label_text="Current Notice Period (Days)",
                            field_type="number",
                            final_user_value="30",
                        ),
                    ],
                )

                # Application #2: Warm Run on a different portal (jobs.lever.co)
                t1 = time.perf_counter()
                warm_state = await run_mapping_pipeline(
                    session=session,
                    cache=cache,
                    embedding_service=embedder,
                    llm_provider=llm,
                    candidate_id="cand_01_aarav",
                    portal_domain="jobs.lever.co",
                    fields=BACKEND_TEST_FIELDS,
                )
                warm_ms = round((time.perf_counter() - t1) * 1000, 2)
                warm_mapped = warm_state["final_mapped_fields"]
                warm_tier2 = sum(1 for m in warm_mapped if m.tier_used == "TIER_2_VECTOR")
                warm_tier3 = sum(1 for m in warm_mapped if m.tier_used == "TIER_3_LLM")
                warm_blocked = sum(1 for m in warm_mapped if m.tier_used == "GUARDRAIL_BLOCK")
                warm_usage = warm_state["llm_usage"]
                warm_tokens = warm_usage.input_tokens + warm_usage.output_tokens

                cold_savings_pct = (
                    (1.0 - (cold_tokens / BASELINE_FULL_HTML_VISION_TOKENS)) * 100.0
                )
                warm_savings_pct = (
                    (1.0 - (warm_tokens / BASELINE_FULL_HTML_VISION_TOKENS)) * 100.0
                )

                print("# HireLoop AI — 15-Field ATS Waterfall Benchmark (Offline Reproducible)\n")
                print(
                    "| Scenario | Tier 1 Local + Files | Tier 2 Vector Memory | Tier 3 Micro-LLM | Blocked (G#4) | Backend Latency | Est. LLM Tokens | Token Savings vs 2 MB Bot |"
                )
                print(
                    "| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |"
                )
                print(
                    f"| Full-Page 2 MB HTML / Vision Bot (Baseline) | 0 | 0 | 15 | 0 | ~8,500 ms | ~{BASELINE_FULL_HTML_VISION_TOKENS:,} | 0.0% |"
                )
                print(
                    f"| HireLoop AI — App #1 (Cold Start) | {CLIENT_TIER1_FIELDS_COUNT} + {CLIENT_FILE_FIELDS_COUNT} PDF | {cold_tier2} | {cold_tier3} | {cold_blocked} | {cold_ms:.2f} ms | {cold_tokens:,} | {cold_savings_pct:.2f}% |"
                )
                print(
                    f"| HireLoop AI — App #2 (Post-Learning, Lever) | {CLIENT_TIER1_FIELDS_COUNT} + {CLIENT_FILE_FIELDS_COUNT} PDF | {warm_tier2} | {warm_tier3} | {warm_blocked} | {warm_ms:.2f} ms | {warm_tokens:,} | {warm_savings_pct:.2f}% |"
                )
        finally:
            await cache.close()
            await dispose_engine()
            get_settings.cache_clear()


if __name__ == "__main__":
    asyncio.run(run_benchmark())
