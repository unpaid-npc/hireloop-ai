from __future__ import annotations

import asyncio
import re
from contextlib import AbstractContextManager, nullcontext
from typing import Any

from pydantic_ai import Agent
from pydantic_ai.models import Model
from pydantic_ai.models.google import GoogleModel
from pydantic_ai.models.openai import OpenAIChatModel
from pydantic_ai.providers.google import GoogleProvider
from pydantic_ai.providers.ollama import OllamaProvider

from app.agent.self_learning.pre_admission import (
    ALLOWED_CORE_ATTRIBUTES_KEYS,
    ALLOWED_CORE_PROFILE_COLUMNS,
)
from app.agent.self_learning.prompts import (
    SELF_LEARNING_SYSTEM_PROMPT,
    build_batched_classification_prompt,
)
from app.core.config import Settings, get_settings
from app.schemas.learning import (
    BatchedEditClassificationOutput,
    EditClassificationItem,
    SanitizedEdit,
)

try:
    import logfire
except ImportError:  # pragma: no cover - optional runtime fallback
    logfire = None  # type: ignore[assignment]

ALL_ALLOWED_CORE_KEYS: frozenset[str] = (
    ALLOWED_CORE_PROFILE_COLUMNS | ALLOWED_CORE_ATTRIBUTES_KEYS
)

MIN_LLM_CLASSIFICATION_CONFIDENCE = 0.70

_DETERMINISTIC_CORE_PATTERNS: tuple[tuple[str, re.Pattern[str]], ...] = (
    (
        "phone_code",
        re.compile(r"\b(?:phone|country|dialing)\s*(?:code|prefix)\b", re.IGNORECASE),
    ),
    (
        "phone_number",
        re.compile(
            r"\b(?:phone|mobile|cell|telephone)(?:\s*(?:number|no\.?|#))?\b"
            r"|\bcontact\s+(?:number|no\.?|#)\b",
            re.IGNORECASE,
        ),
    ),
    (
        "linkedin_url",
        re.compile(r"\blinkedin\b", re.IGNORECASE),
    ),
    (
        "github_url",
        re.compile(r"\bgithub\b", re.IGNORECASE),
    ),
    (
        "portfolio_url",
        re.compile(
            r"\b(?:portfolio|personal\s+website|website|personal\s+site|blog\s+url)\b",
            re.IGNORECASE,
        ),
    ),
    (
        "preferred_locations",
        re.compile(r"\bpreferred\s+(?:work\s+)?locations?\b", re.IGNORECASE),
    ),
    (
        "expected_ctc",
        re.compile(
            r"\bexpected\s+(?:annual\s+)?(?:ctc|salary|compensation|pay)\b"
            r"|\bdesired\s+(?:salary|compensation)\b"
            r"|\bsalary\s+expectation(?:s)?\b",
            re.IGNORECASE,
        ),
    ),
    (
        "current_ctc",
        re.compile(
            r"\bcurrent\s+(?:annual\s+)?(?:ctc|salary|compensation|pay)\b",
            re.IGNORECASE,
        ),
    ),
    (
        "notice_period",
        re.compile(r"\bnotice\s*period\b", re.IGNORECASE),
    ),
    (
        "willing_to_relocate",
        re.compile(
            r"\b(?:willing\s+to\s+relocate|open\s+to\s+relocat(?:e|ion)|relocation)\b",
            re.IGNORECASE,
        ),
    ),
    (
        "visa_sponsorship",
        re.compile(
            r"\b(?:visa\s*sponsorship|require(?:s)?\s+(?:visa\s+)?sponsorship|need\s+sponsorship)\b",
            re.IGNORECASE,
        ),
    ),
    (
        "work_authorization",
        re.compile(
            r"\b(?:work\s+authorization|authorized\s+to\s+work|legally\s+authorized|eligible\s+to\s+work)\b",
            re.IGNORECASE,
        ),
    ),
    (
        "years_of_experience",
        re.compile(
            r"\b(?:total\s+(?:years?\s+of\s+)?experience|years?\s+of\s+(?:relevant\s+|work\s+|professional\s+)?experience)\b",
            re.IGNORECASE,
        ),
    ),
    (
        "current_title",
        re.compile(
            r"\b(?:current\s+(?:job\s+)?title|current\s+role|current\s+designation|current\s+position)\b",
            re.IGNORECASE,
        ),
    ),
    (
        "location",
        re.compile(r"\b(?:current\s+location|current\s+city|city|location)\b", re.IGNORECASE),
    ),
)

_DETERMINISTIC_ROLE_SPECIFIC_PATTERNS: tuple[re.Pattern[str], ...] = (
    # Company-specific motivation
    re.compile(
        r"\b(?:why\s+do\s+you\s+want\s+to\s+(?:join|work)"
        r"|why\s+this\s+(?:company|role|position|team)"
        r"|why\s+us"
        r"|what\s+excites\s+you\s+about"
        r"|interested\s+in\s+working\s+(?:at|for|with)"
        r"|why\s+are\s+you\s+applying\s+(?:to|for)"
        r"|cover\s+letter)\b",
        re.IGNORECASE,
    ),
    # Referral / source prompts
    re.compile(
        r"\b(?:how\s+did\s+you\s+hear\s+about"
        r"|referred\s+by"
        r"|employee\s+referral"
        r"|referral\s+name"
        r"|recruiter)\b",
        re.IGNORECASE,
    ),
    # One-off availability / start date
    re.compile(
        r"\b(?:earliest\s+start\s+date"
        r"|date\s+available\s+to\s+start"
        r"|available\s+start\s+date)\b",
        re.IGNORECASE,
    ),
)

_GENERIC_HOST_TOKENS: frozenset[str] = frozenset(
    {
        "greenhouse",
        "lever",
        "workday",
        "myworkdayjobs",
        "ashbyhq",
        "smartrecruiters",
        "icims",
        "taleo",
        "bamboohr",
        "jobvite",
        "breezy",
        "recruitee",
        "wellfound",
        "linkedin",
        "indeed",
        "naukri",
        "jobs",
        "careers",
        "career",
        "boards",
        "board",
        "apply",
        "app",
        "hire",
        "hiring",
        "talent",
        "portal",
        "www",
        "com",
        "io",
        "co",
        "in",
        "org",
        "net",
        "ai",
        "dev",
        "tech",
        "us",
        "uk",
        "eu",
        "wd1",
        "wd2",
        "wd3",
        "wd5",
    }
)

_WHITESPACE_RE = re.compile(r"\s+")
_HOST_SPLIT_RE = re.compile(r"[._-]+")


def _safe_span(name: str, **attrs: Any) -> AbstractContextManager[Any]:
    if logfire is None:
        return nullcontext()
    return logfire.span(name, **attrs)


def _is_usable_api_key(api_key: str) -> bool:
    cleaned = api_key.strip()
    return bool(cleaned) and not cleaned.lower().startswith("replace_with_")


def _resolve_llm_model(settings: Settings, override: Model | str | None = None) -> Model | str:
    """Resolve a Pydantic AI model from config (supporting gemini and ollama)."""
    if override is not None:
        return override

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


def _extract_total_tokens(result: Any) -> int:
    usage = getattr(result, "usage", None)
    if usage is None:
        return 0
    total = getattr(usage, "total_tokens", None)
    if isinstance(total, int) and total >= 0:
        return total
    if callable(usage):
        try:
            usage_obj = usage()
        except (AttributeError, TypeError, ValueError):
            return 0
        total = getattr(usage_obj, "total_tokens", None)
        if isinstance(total, int) and total >= 0:
            return total
    return 0


def _extract_company_tokens(portal_domain: str) -> list[str]:
    """Extract non-generic company tokens from a portal domain or hostname."""
    cleaned = (portal_domain or "").strip().lower()
    if not cleaned:
        return []
    if "://" in cleaned:
        cleaned = cleaned.split("://", 1)[1]
    host = cleaned.split("/", 1)[0].split(":", 1)[0]

    tokens: list[str] = []
    for raw_token in _HOST_SPLIT_RE.split(host):
        token = raw_token.strip()
        if (
            len(token) < 3
            or token.isdigit()
            or token in _GENERIC_HOST_TOKENS
        ):
            continue
        if token not in tokens:
            tokens.append(token)
    return tokens


def _fail_safe_role_specific(
    field_uid: str,
    *,
    confidence: float = 0.0,
    reason: str = "Fail-safe fallback to ROLE_SPECIFIC",
) -> EditClassificationItem:
    return EditClassificationItem(
        field_uid=field_uid,
        bucket="ROLE_SPECIFIC",
        core_profile_key=None,
        confidence=confidence,
        reason=reason,
    )


def classify_edit_deterministically(
    edit: SanitizedEdit,
    portal_domain: str,
) -> EditClassificationItem | None:
    """Stage 1 (0-token): Classify obvious CORE_PROFILE or ROLE_SPECIFIC edits deterministically."""
    normalized_label = _WHITESPACE_RE.sub(" ", edit.label or "").strip()
    if not normalized_label:
        return None

    # Rule 1: Canonical CORE_PROFILE fields (skip multi-line textarea essays)
    if edit.field_type.strip().lower() != "textarea":
        for key, pattern in _DETERMINISTIC_CORE_PATTERNS:
            if key in ALL_ALLOWED_CORE_KEYS and pattern.search(normalized_label):
                return EditClassificationItem(
                    field_uid=edit.field_uid,
                    bucket="CORE_PROFILE",
                    core_profile_key=key,
                    confidence=1.0,
                    reason="Deterministic core profile match",
                )

    # Rule 2: Company-specific, referral, one-off availability, or company-name mention
    for pattern in _DETERMINISTIC_ROLE_SPECIFIC_PATTERNS:
        if pattern.search(normalized_label):
            return EditClassificationItem(
                field_uid=edit.field_uid,
                bucket="ROLE_SPECIFIC",
                core_profile_key=None,
                confidence=1.0,
                reason="Deterministic role-specific pattern",
            )

    for company_token in _extract_company_tokens(portal_domain):
        if re.search(rf"\b{re.escape(company_token)}\b", normalized_label, re.IGNORECASE):
            return EditClassificationItem(
                field_uid=edit.field_uid,
                bucket="ROLE_SPECIFIC",
                core_profile_key=None,
                confidence=1.0,
                reason="Deterministic role-specific pattern",
            )

    return None


async def classify_user_edits(
    edits: list[SanitizedEdit],
    portal_domain: str,
    *,
    llm_model: Model | str | None = None,
) -> tuple[list[EditClassificationItem], int]:
    """Two-stage hybrid memory classifier: deterministic rules first, single batched LLM second."""
    if not edits:
        return [], 0

    settings = get_settings()
    deterministic_core_count = 0
    deterministic_role_count = 0
    tokens_used = 0
    fallback_triggered = False

    with _safe_span(
        "self_learning_hybrid_classifier",
        total_edits=len(edits),
        deterministic_core_count=0,
        deterministic_role_count=0,
        llm_ambiguous_count=0,
        tokens_used=0,
        fallback_triggered=False,
    ) as span:
        results_by_uid: dict[str, EditClassificationItem] = {}
        ambiguous_edits: list[SanitizedEdit] = []

        # Stage 1: Zero-token deterministic classification
        for edit in edits:
            det_result = classify_edit_deterministically(edit, portal_domain)
            if det_result is not None:
                results_by_uid[edit.field_uid] = det_result
                if det_result.bucket == "CORE_PROFILE":
                    deterministic_core_count += 1
                else:
                    deterministic_role_count += 1
            else:
                ambiguous_edits.append(edit)

        # Stage 2: Single batched Pydantic AI call for ambiguous edits
        if ambiguous_edits:
            user_prompt = build_batched_classification_prompt(
                portal_domain=portal_domain,
                allowed_core_keys=sorted(ALL_ALLOWED_CORE_KEYS),
                edits=ambiguous_edits,
            )

            try:
                resolved_model = _resolve_llm_model(settings, override=llm_model)
                agent: Agent[None, BatchedEditClassificationOutput] = Agent(
                    model=resolved_model,
                    output_type=BatchedEditClassificationOutput,
                    system_prompt=SELF_LEARNING_SYSTEM_PROMPT,
                    defer_model_check=True,
                )
                run_result = await asyncio.wait_for(
                    agent.run(user_prompt),
                    timeout=settings.llm_timeout_seconds,
                )
            except (TimeoutError, Exception):  # noqa: BLE001 - intentional fail-safe boundary
                fallback_triggered = True
                for edit in ambiguous_edits:
                    results_by_uid[edit.field_uid] = _fail_safe_role_specific(
                        edit.field_uid
                    )
            else:
                tokens_used = _extract_total_tokens(run_result)
                output: BatchedEditClassificationOutput = run_result.output
                items_by_uid: dict[str, EditClassificationItem] = {
                    item.field_uid: item for item in output.classifications
                }

                for edit in ambiguous_edits:
                    item = items_by_uid.get(edit.field_uid)
                    if item is None:
                        fallback_triggered = True
                        results_by_uid[edit.field_uid] = _fail_safe_role_specific(
                            edit.field_uid
                        )
                        continue

                    confidence = round(min(1.0, max(0.0, float(item.confidence))), 4)
                    if confidence < MIN_LLM_CLASSIFICATION_CONFIDENCE:
                        fallback_triggered = True
                        results_by_uid[edit.field_uid] = _fail_safe_role_specific(
                            edit.field_uid,
                            confidence=confidence,
                            reason="Fail-safe fallback to ROLE_SPECIFIC",
                        )
                        continue

                    if item.bucket == "CORE_PROFILE":
                        clean_key = (item.core_profile_key or "").strip()
                        if clean_key not in ALL_ALLOWED_CORE_KEYS:
                            fallback_triggered = True
                            results_by_uid[edit.field_uid] = _fail_safe_role_specific(
                                edit.field_uid,
                                confidence=confidence,
                                reason="Fail-safe fallback to ROLE_SPECIFIC",
                            )
                            continue
                        results_by_uid[edit.field_uid] = EditClassificationItem(
                            field_uid=edit.field_uid,
                            bucket="CORE_PROFILE",
                            core_profile_key=clean_key,
                            confidence=confidence,
                            reason=item.reason,
                        )
                    else:
                        results_by_uid[edit.field_uid] = EditClassificationItem(
                            field_uid=edit.field_uid,
                            bucket=item.bucket,
                            core_profile_key=None,
                            confidence=confidence,
                            reason=item.reason,
                        )

        if span is not None:
            span.set_attribute("deterministic_core_count", deterministic_core_count)
            span.set_attribute("deterministic_role_count", deterministic_role_count)
            span.set_attribute("llm_ambiguous_count", len(ambiguous_edits))
            span.set_attribute("tokens_used", tokens_used)
            span.set_attribute("fallback_triggered", fallback_triggered)

        ordered = [results_by_uid[edit.field_uid] for edit in edits]
        return ordered, tokens_used
