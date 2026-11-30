from __future__ import annotations

from pydantic_ai import Agent
from pydantic_ai.models import Model
from pydantic_ai.models.google import GoogleModel
from pydantic_ai.models.openai import OpenAIChatModel
from pydantic_ai.providers.google import GoogleProvider
from pydantic_ai.providers.ollama import OllamaProvider

from app.core.config import Settings, get_settings
from app.schemas.ingestion import LoadedDocument, ParsedResumeSchema
from app.services.ingestion.exceptions import (
    DocumentParseError,
    EmptyDocumentError,
    IngestionError,
)

RESUME_EXTRACTION_SYSTEM_PROMPT = (
    "You are a precision resume parser. Extract structured candidate data from the provided "
    "resume Markdown into the exact output schema.\n"
    "Strict rules:\n"
    "1. Extract ONLY facts explicitly stated in the resume text. NEVER hallucinate, infer, or "
    "fabricate dates, skills, job titles, companies, GPAs, URLs, or quantitative metrics.\n"
    "2. If a field is not explicitly present in the resume, leave it as null (for optional fields) "
    "or an empty list (for list fields).\n"
    "3. Keep every achievement bullet attached to its exact parent work experience and every "
    "highlight attached to its exact parent project.\n"
    "4. Preserve exact numbers, percentages, tool names, and dates as written in the resume.\n"
    "5. Populate core_skills only with skills explicitly mentioned in the resume."
)


def _is_usable_api_key(api_key: str) -> bool:
    cleaned = api_key.strip()
    return bool(cleaned) and not cleaned.lower().startswith("replace_with_")


def _resolve_model(model: Model | str | None, settings: Settings) -> Model | str:
    """Resolve a Pydantic AI model instance or identifier from config or explicit override."""
    if model is not None:
        return model

    model_id = settings.llm_model_id.strip()
    provider = settings.llm_provider.strip().lower()

    if ":" in model_id:
        prefix, raw_name = model_id.split(":", 1)
        if prefix in ("google-gla", "google") and _is_usable_api_key(settings.gemini_api_key):
            return GoogleModel(
                raw_name,
                provider=GoogleProvider(api_key=settings.gemini_api_key.strip()),
            )
        return model_id

    if provider == "ollama":
        base_url = settings.ollama_base_url.strip().rstrip("/")
        if not base_url.endswith("/v1"):
            base_url = f"{base_url}/v1"
        return OpenAIChatModel(
            model_name=model_id,
            provider=OllamaProvider(base_url=base_url),
        )

    if _is_usable_api_key(settings.gemini_api_key):
        return GoogleModel(
            model_id,
            provider=GoogleProvider(api_key=settings.gemini_api_key.strip()),
        )

    return f"google-gla:{model_id}"


class ResumeExtractor:
    """LLM-powered structured resume extractor backed by Pydantic AI."""

    def __init__(
        self,
        model: Model | str | None = None,
        settings: Settings | None = None,
    ) -> None:
        resolved_settings = settings or get_settings()
        resolved_model = _resolve_model(model=model, settings=resolved_settings)
        self._agent: Agent[None, ParsedResumeSchema] = Agent(
            model=resolved_model,
            output_type=ParsedResumeSchema,
            system_prompt=RESUME_EXTRACTION_SYSTEM_PROMPT,
            defer_model_check=True,
        )

    async def extract(self, loaded_doc: LoadedDocument) -> ParsedResumeSchema:
        """Extract a strictly typed ParsedResumeSchema from a loaded resume Markdown document."""
        content = loaded_doc.markdown_content.strip()
        if not content:
            raise EmptyDocumentError(
                f"Cannot extract resume fields from empty document '{loaded_doc.filename}'."
            )

        prompt = (
            f"Filename: {loaded_doc.filename}\n"
            f"Document Category: {loaded_doc.doc_category}\n\n"
            "Extract the structured resume fields from the Markdown below:\n\n"
            f"{content}"
        )

        try:
            result = await self._agent.run(prompt)
        except IngestionError:
            raise
        except Exception as exc:
            raise DocumentParseError(
                f"Failed to extract structured resume data from '{loaded_doc.filename}': {exc}"
            ) from exc

        return result.output
