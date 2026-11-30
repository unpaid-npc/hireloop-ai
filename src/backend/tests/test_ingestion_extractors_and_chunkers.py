from __future__ import annotations

import asyncio

import pytest
from pydantic_ai.models.google import GoogleModel
from pydantic_ai.models.openai import OpenAIChatModel
from pydantic_ai.models.test import TestModel

from app.core.config import Settings
from app.schemas.ingestion import (
    CandidateProfileExtract,
    EducationExtract,
    LoadedDocument,
    ParsedResumeSchema,
    ProjectExtract,
    WorkExperienceExtract,
)
from app.services.ingestion import (
    AtomicResumeChunker,
    EmptyDocumentError,
    RecursiveDocumentChunker,
    ResumeExtractor,
)
from app.services.ingestion.extractors.resume_extractor import _resolve_model


def _sample_parsed_resume(achievements_count: int = 3) -> ParsedResumeSchema:
    achievements = [f"Delivered milestone #{i} improving throughput by {i * 5}%." for i in range(1, achievements_count + 1)]
    return ParsedResumeSchema(
        profile=CandidateProfileExtract(
            first_name="Shubh",
            last_name="Yadav",
            email="shubh@example.com",
            location="Bengaluru, India",
            total_experience_years=4.5,
            core_skills=["Python", "FastAPI", "PostgreSQL", "PyTorch"],
        ),
        work_experiences=[
            WorkExperienceExtract(
                company_name="Acme AI",
                job_title="Senior Backend Engineer",
                employment_type="Full-time",
                location="Remote",
                start_date="Jan 2023",
                end_date="Present",
                is_current_role=True,
                skills=["Python", "FastAPI", "Redis"],
                achievements=achievements,
            )
        ],
        projects=[
            ProjectExtract(
                project_name="HireLoop AI",
                role="Creator",
                tech_stack=["LangGraph", "pgvector", "Pydantic AI"],
                highlights=[
                    "Built multi-format document ingestion pipeline.",
                    "Implemented zero-hallucination evidence guardrails.",
                ],
            )
        ],
        educations=[
            EducationExtract(
                institution_name="IIT Delhi",
                degree_level="B.Tech",
                specialization="Computer Science",
                gpa_or_percentage="8.9 CGPA",
                start_year=2017,
                graduation_year=2021,
            )
        ],
    )


def test_resume_extractor_returns_parsed_schema_with_test_model() -> None:
    expected = _sample_parsed_resume(achievements_count=2)
    test_model = TestModel(custom_output_args=expected.model_dump())
    extractor = ResumeExtractor(model=test_model)

    loaded_doc = LoadedDocument(
        filename="Shubh Yadav.pdf",
        file_extension=".pdf",
        doc_category="resume",
        markdown_content="# Shubh Yadav\nSenior Backend Engineer at Acme AI",
        page_count=1,
    )

    result = asyncio.run(extractor.extract(loaded_doc))

    assert isinstance(result, ParsedResumeSchema)
    assert result.profile.first_name == "Shubh"
    assert result.profile.last_name == "Yadav"
    assert len(result.work_experiences) == 1
    assert result.work_experiences[0].company_name == "Acme AI"
    assert len(result.projects) == 1
    assert len(result.educations) == 1


def test_resume_extractor_rejects_empty_markdown() -> None:
    extractor = ResumeExtractor(model=TestModel())
    empty_doc = LoadedDocument(
        filename="blank.pdf",
        file_extension=".pdf",
        doc_category="resume",
        markdown_content="   \n\t  ",
        page_count=1,
    )

    with pytest.raises(EmptyDocumentError):
        asyncio.run(extractor.extract(empty_doc))


def test_resume_extractor_model_resolution_from_settings() -> None:
    gemini_with_key = Settings(
        llm_provider="gemini",
        llm_model_id="gemini-2.5-flash",
        gemini_api_key="AIzaSyRealKeyForTest",
    )
    assert isinstance(_resolve_model(None, gemini_with_key), GoogleModel)

    gemini_without_key = Settings(
        llm_provider="gemini",
        llm_model_id="gemini-2.5-flash",
        gemini_api_key="",
    )
    assert _resolve_model(None, gemini_without_key) == "google-gla:gemini-2.5-flash"

    ollama_settings = Settings(
        llm_provider="ollama",
        llm_model_id="llama3.2",
        ollama_base_url="http://127.0.0.1:11434",
    )
    assert isinstance(_resolve_model(None, ollama_settings), OpenAIChatModel)

    explicit = _resolve_model("google-gla:gemini-2.5-flash", gemini_without_key)
    assert explicit == "google-gla:gemini-2.5-flash"


def test_atomic_chunker_creates_deterministic_enriched_chunks() -> None:
    parsed = _sample_parsed_resume(achievements_count=3)
    chunker = AtomicResumeChunker()

    chunks = chunker.chunk(parsed, candidate_id="cand42", source_file="Shubh Yadav.pdf")

    ids = [c.chunk_id for c in chunks]
    assert ids == [
        "cand42_exp_01",
        "cand42_proj_01",
        "cand42_edu_01",
        "cand42_skills_01",
    ]

    exp_chunk = chunks[0]
    assert exp_chunk.section_type == "work_experience"
    assert exp_chunk.source_file == "Shubh Yadav.pdf"
    assert exp_chunk.enriched_text.startswith(
        "Candidate: Shubh Yadav | Section: work_experience | "
        "Role: Senior Backend Engineer at Acme AI (Jan 2023 - Present) | "
        "Tech: Python, FastAPI, Redis | Details: "
    )

    proj_chunk = chunks[1]
    assert proj_chunk.section_type == "project"
    assert proj_chunk.enriched_text.startswith(
        "Candidate: Shubh Yadav | Section: project | "
        "Project: HireLoop AI | Tech: LangGraph, pgvector, Pydantic AI | Details: "
    )

    edu_chunk = chunks[2]
    assert edu_chunk.section_type == "education"
    assert "IIT Delhi" in edu_chunk.enriched_text
    assert "B.Tech in Computer Science" in edu_chunk.enriched_text

    skills_chunk = chunks[3]
    assert skills_chunk.section_type == "core_skills"
    assert skills_chunk.enriched_text == (
        "Candidate: Shubh Yadav | Section: core_skills | "
        "Skills: Python, FastAPI, PostgreSQL, PyTorch"
    )


def test_atomic_chunker_splits_roles_with_more_than_five_achievements() -> None:
    chunker = AtomicResumeChunker()

    parsed_seven = _sample_parsed_resume(achievements_count=7)
    exp_chunks_7 = [
        c
        for c in chunker.chunk(parsed_seven, candidate_id="c1", source_file="resume.pdf")
        if c.section_type == "work_experience"
    ]
    assert [c.chunk_id for c in exp_chunks_7] == ["c1_exp_01", "c1_exp_02"]
    assert exp_chunks_7[0].metadata["part_index"] == 1
    assert exp_chunks_7[0].metadata["total_parts"] == 2
    assert exp_chunks_7[1].metadata["part_index"] == 2
    # Both chunks repeat the full parent role header
    for chunk in exp_chunks_7:
        assert "Role: Senior Backend Engineer at Acme AI (Jan 2023 - Present)" in chunk.enriched_text
    assert "milestone #4" in exp_chunks_7[0].raw_text
    assert "milestone #5" in exp_chunks_7[1].raw_text

    parsed_six = _sample_parsed_resume(achievements_count=6)
    exp_chunks_6 = [
        c
        for c in chunker.chunk(parsed_six, candidate_id="c2", source_file="resume.pdf")
        if c.section_type == "work_experience"
    ]
    assert len(exp_chunks_6) == 2
    assert exp_chunks_6[0].raw_text.count("- Delivered milestone") == 3
    assert exp_chunks_6[1].raw_text.count("- Delivered milestone") == 3


def test_atomic_chunker_skips_empty_sections() -> None:
    parsed = ParsedResumeSchema(
        profile=CandidateProfileExtract(first_name="Jane", last_name="Doe", core_skills=["   ", ""]),
        work_experiences=[
            WorkExperienceExtract(company_name=" ", job_title="", skills=[], achievements=[" "])
        ],
        projects=[ProjectExtract(project_name="", tech_stack=[], highlights=[])],
        educations=[EducationExtract(institution_name=" ")],
    )
    chunks = AtomicResumeChunker().chunk(parsed, candidate_id="empty1", source_file="empty.pdf")
    assert chunks == []


def test_recursive_chunker_splits_headers_oversized_sections_and_drops_tiny_fragments() -> None:
    long_paragraph = " ".join(
        f"Sentence {i} describes distributed retrieval pipelines and benchmark latency improvements."
        for i in range(1, 35)
    )
    markdown = (
        "# Project Deck\n\n"
        "## Overview\n"
        "Too short.\n\n"
        "## Architecture\n"
        "### Retrieval Layer\n"
        f"{long_paragraph}\n"
    )
    loaded_doc = LoadedDocument(
        filename="hireloop_deck.pptx",
        file_extension=".pptx",
        doc_category="project_deck",
        markdown_content=markdown,
        page_count=3,
    )

    chunker = RecursiveDocumentChunker(chunk_size=1000, chunk_overlap=150, min_chunk_chars=30)
    chunks = chunker.chunk(loaded_doc, candidate_id="cand99")

    # "Too short." (< 30 chars) must be dropped; long Architecture section must split into >= 2 chunks
    assert len(chunks) >= 2
    assert all(len(c.raw_text) >= 30 for c in chunks)
    assert chunks[0].chunk_id == "cand99_doc_01"
    assert chunks[1].chunk_id == "cand99_doc_02"
    assert all(c.section_type == "project_deck" for c in chunks)
    assert all(c.source_file == "hireloop_deck.pptx" for c in chunks)
    assert all(
        c.enriched_text.startswith(
            "Source: hireloop_deck.pptx | Category: project_deck | "
            "Section: Project Deck > Architecture > Retrieval Layer | Content: "
        )
        for c in chunks
    )
