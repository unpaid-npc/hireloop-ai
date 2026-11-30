"""Structured LLM extractors for Sub-Layer 2B ingestion."""

from app.services.ingestion.extractors.resume_extractor import (
    RESUME_EXTRACTION_SYSTEM_PROMPT,
    ResumeExtractor,
)

__all__ = [
    "RESUME_EXTRACTION_SYSTEM_PROMPT",
    "ResumeExtractor",
]
