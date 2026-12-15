from __future__ import annotations

import html
import re
from datetime import datetime
from typing import Any, Literal

from app.agent.state import FieldDescriptor
from app.schemas.field_mapping import DistilledField, FieldAction, MappedFieldResult

ResolutionAction = Literal["AUTO_FILL", "GHOST_TEXT", "NEEDS_USER_INPUT"]

MAX_VALUE_LENGTH = 500
MAX_OPTIONS = 25

SENSITIVE_BLOCK_REASON = "Blocked sensitive/legal attestation field"
DROPDOWN_REJECT_REASON = "Proposed value not in allowed dropdown options"
EVIDENCE_REJECT_REASON = "Missing or invalid supporting evidence"

_ZERO_WIDTH_RE = re.compile(r"[\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]")
_CONTROL_CHARS_RE = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f]")
_HTML_TAG_RE = re.compile(r"</?[a-zA-Z][^>]*>")
_WHITESPACE_RE = re.compile(r"\s+")

_BLOCKED_FIELD_TYPES = frozenset({"password", "file"})

LEGAL_AND_SENSITIVE_PATTERN = re.compile(
    r"\bpassword\b|\bpasscode\b|\botp\b|\bone-time\b|\bverification\s*code\b"
    r"|\bsecurity\s*code\b|\b2fa\b|\btwo[-\s]?factor\b|\bmfa\s+code\b"
    r"|\bcaptcha\b|\b(?:atm|card|upi|security)\s+pin\b|\bpin\s+number\b"
    r"|\bi\s+certify\b|\belectronic\s+signature\b|\be-?signature\b"
    r"|\bnon[-\s]?compete\b|\bcriminal\s+(?:history|record|conviction)|\bfelony\b"
    r"|\bunder\s+penalty\s+of\s+perjury\b|\bperjury\b|\bbackground\s+check\s+consent\b"
    r"|\bconsent\s+to\s+(?:a\s+)?background\s+check\b|\backnowledge\s+and\s+agree\b"
    r"|\bauthorize\s+verification\b|\bterms\s+(?:and|&)\s+conditions\b"
    r"|\bterms\s+of\s+(?:service|use)\b|\bprivacy\s+policy\b"
    r"|\bi\s+(?:agree|accept|attest|declare)\s+(?:to|that|the)\b|\battestation\b"
    r"|\bcard\b|\bcredit\b|\bdebit\b|\bcredit\s+card\b|\bdebit\s+card\b|\bpayment\s+card\b"
    r"|\bcard\s*(?:number|no\.?)\b|\bcardholder\b"
    r"|\bcc[-_\s]?(?:num|number|exp|cvv|cvc)\b|\bcvv\b|\bcvc\b|\bcsc\b"
    r"|\b(?:card\s+)?expir(?:ation|y)(?:\s+(?:date|month|year))?\b"
    r"|\bexp[-_\s]?(?:date|month|year|mm|yy)\b|\bvalid\s+thru\b"
    r"|\bissuing\s+bank\b"
    r"|\bsocial\s+security\b|\bssn\b|\bpassport(?:\s+(?:number|no\.?|id))?\b"
    r"|\bdriver['’]?s?\s+licen[cs]e\b|\bdriving\s+licen[cs]e\b|\bdl\s+(?:number|no\.?)\b"
    r"|\bgovernment\s+id\b|\bnational\s+id\b|\btax\s+id\b"
    r"|\baadhaar\b|\baadhar\b|\bpan\s+(?:number|card|no\.?)\b"
    r"|\b(?:bank|checking|savings)\s+account\b|\baccount\s+(?:number|no\.?)\b"
    r"|\brouting(?:\s+number)?\b|\biban\b|\bswift\s+code\b|\bifsc\b|\bsort\s+code\b"
    r"|\brace\b|\bethnicity\b|\bsex\b|\bgender(?:\s+identity)?\b|\bveteran(?:\s+status)?\b"
    r"|\bdisability(?:\s+status)?\b",
    re.IGNORECASE,
)

_SENSITIVE_FIELD_PATTERNS: tuple[re.Pattern[str], ...] = (
    # Legal attestations & declarations
    re.compile(
        r"\b(?:i\s+certify|under\s+penalty\s+of\s+perjury|declare\s+that|attest|attestation|certify\s+that)\b",
        re.IGNORECASE,
    ),
    # E-signatures
    re.compile(
        r"\b(?:electronic\s+signature|e-?signature|digital\s+signature|type\s+your\s+full\s+name\s+to\s+sign|signature)\b",
        re.IGNORECASE,
    ),
    # Criminal / background checks
    re.compile(
        r"\b(?:felony|criminal|conviction|convicted\s+of|background\s+check|misdemeanor)\b",
        re.IGNORECASE,
    ),
    # Non-compete / NDA agreements
    re.compile(
        r"\b(?:non-?\s?compete|nda|non-?\s?disclosure|confidentiality\s+agreement)\b",
        re.IGNORECASE,
    ),
    # Government IDs
    re.compile(
        r"\b(?:ssn|social\s+security|aadha?ar|pan\s+number|pan\s+card|passport\s+number|tax\s+id|national\s+id)\b",
        re.IGNORECASE,
    ),
    # EEO / protected demographic disclosures
    re.compile(
        r"\b(?:race|ethnicity|sex|gender(?:\s+identity)?|sexual\s+orientation|veteran\s+status|disability\s+status|voluntary\s+self-?\s?identification|equal\s+employment\s+opportunity|eeo|hispanic\s+or\s+latino|protected\s+veteran)\b",
        re.IGNORECASE,
    ),
)

_LEADING_NUMBER_RE = re.compile(r"^\s*(\d+(?:\.\d+)?)\b")
_NUMBER_RE = re.compile(r"-?\d+(?:\.\d+)?")
_RANGE_CLOSED_RE = re.compile(
    r"(?<!\d)(\d+(?:\.\d+)?)\s*(?:-|–|—|to)\s*(\d+(?:\.\d+)?)",
    re.IGNORECASE,
)
_RANGE_PLUS_RE = re.compile(
    r"(?<!\d)(\d+(?:\.\d+)?)\s*(?:\+|or\s+more|plus\b)",
    re.IGNORECASE,
)
_RANGE_MIN_PREFIX_RE = re.compile(
    r"(?:>=|at\s+least|more\s+than|over|>)\s*(\d+(?:\.\d+)?)",
    re.IGNORECASE,
)
_RANGE_MAX_PREFIX_RE = re.compile(
    r"(?:<=|<|under|less\s+than|up\s+to)\s*(\d+(?:\.\d+)?)",
    re.IGNORECASE,
)

_TRUE_SYNONYMS = frozenset({"yes", "y", "true", "1", "authorized", "willing"})
_FALSE_SYNONYMS = frozenset({"no", "n", "false", "0", "none", "not required"})

_MONTH_YEAR_HINT_RE = re.compile(r"\bMM[/\-]YYYY\b", re.IGNORECASE)
_ISO_DATE_HINT_RE = re.compile(r"\bYYYY[/\-]MM[/\-]DD\b", re.IGNORECASE)
_ISO_MONTH_HINT_RE = re.compile(r"\bYYYY[/\-]MM\b", re.IGNORECASE)

_FULL_DATE_FORMATS: tuple[str, ...] = (
    "%Y-%m-%d",
    "%Y/%m/%d",
    "%B %d, %Y",
    "%b %d, %Y",
    "%d %B %Y",
    "%d %b %Y",
    "%B %d %Y",
    "%b %d %Y",
)
_MONTH_YEAR_FORMATS: tuple[str, ...] = (
    "%Y-%m",
    "%Y/%m",
    "%m/%Y",
    "%m-%Y",
    "%B %Y",
    "%b %Y",
    "%B, %Y",
    "%b, %Y",
)

_ISO_DATE_RE = re.compile(r"^(\d{4})-(\d{1,2})-(\d{1,2})$")
_MM_YYYY_RE = re.compile(r"^(\d{1,2})/(\d{4})$")
_YYYY_MM_RE = re.compile(r"^(\d{4})-(\d{1,2})$")
_MONTH_YEAR_RE = re.compile(
    r"^(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*[\s,]+(\d{4})$",
    re.IGNORECASE,
)
_MONTH_MAP = {
    "jan": 1,
    "feb": 2,
    "mar": 3,
    "apr": 4,
    "may": 5,
    "jun": 6,
    "jul": 7,
    "aug": 8,
    "sep": 9,
    "oct": 10,
    "nov": 11,
    "dec": 12,
}


# ---------------------------------------------------------------------------
# Phase 4A: Pure, Stateless Deterministic Guardrails
# ---------------------------------------------------------------------------


def sanitize_dom_text(
    text: str | None,
    max_length: int = 300,
    *,
    max_len: int | None = None,
) -> str:
    """Sanitize untrusted DOM text before inserting it into XML-delimited LLM prompts.

    Strips zero-width characters, non-printable ASCII control characters, and raw HTML
    tags, collapses repeated whitespace, truncates to ``max_length``, and escapes
    ``<`` and ``>`` via ``html.escape(..., quote=False)``.
    """
    if not text:
        return ""

    effective_limit = max(0, max_len if max_len is not None else max_length)

    cleaned = _ZERO_WIDTH_RE.sub("", text)
    cleaned = _CONTROL_CHARS_RE.sub("", cleaned)
    cleaned = _HTML_TAG_RE.sub(" ", cleaned)
    cleaned = _WHITESPACE_RE.sub(" ", cleaned).strip()

    if len(cleaned) > effective_limit:
        cleaned = cleaned[:effective_limit].rstrip()

    return html.escape(cleaned, quote=False)


def is_sensitive_or_legal_field(field: DistilledField) -> tuple[bool, str | None]:
    """Deterministically detect sensitive, legal, government-ID, or EEO fields."""
    if field.field_type.strip().lower() in _BLOCKED_FIELD_TYPES:
        return True, SENSITIVE_BLOCK_REASON

    raw_parts = [
        field.label or "",
        field.section_hint or "",
        field.placeholder or "",
    ]
    combined = " ".join(part for part in raw_parts if part)
    normalized = _ZERO_WIDTH_RE.sub("", combined)
    normalized = _CONTROL_CHARS_RE.sub(" ", normalized)
    normalized = _WHITESPACE_RE.sub(" ", normalized).strip()

    for pattern in _SENSITIVE_FIELD_PATTERNS:
        if pattern.search(normalized):
            return True, SENSITIVE_BLOCK_REASON

    return False, None


def _has_non_empty_value(value: Any) -> bool:
    if value is None:
        return False
    if isinstance(value, bool):
        return True
    if isinstance(value, (int, float)):
        return True
    if isinstance(value, str):
        return bool(value.strip())
    if isinstance(value, (list, dict, tuple, set)):
        return len(value) > 0
    return True


def verify_supporting_evidence(
    result: MappedFieldResult,
    rag_context_chunks: dict[str, str],
    candidate_profile_summary: dict[str, Any],
) -> bool:
    """Verify that a non-empty Tier 3 LLM mapping cites real RAG or profile evidence."""
    if result.resolved_tier != "TIER_3_LLM":
        return True
    if not result.proposed_value or not result.proposed_value.strip():
        return True

    evidence_id = (result.supporting_evidence_id or "").strip()
    if not evidence_id:
        return False

    if evidence_id in rag_context_chunks:
        chunk_text = rag_context_chunks.get(evidence_id)
        return isinstance(chunk_text, str) and bool(chunk_text.strip())

    if evidence_id.startswith("profile:"):
        key = evidence_id.split(":", 1)[1].strip()
        if not key:
            return False

        if key in candidate_profile_summary and _has_non_empty_value(
            candidate_profile_summary[key]
        ):
            return True

        attrs = candidate_profile_summary.get("attributes")
        if isinstance(attrs, dict):
            nested_key = key
            for prefix in ("attributes.", "attributes_jsonb."):
                if nested_key.startswith(prefix):
                    nested_key = nested_key[len(prefix) :]
                    break
            if nested_key in attrs and _has_non_empty_value(attrs[nested_key]):
                return True

        return False

    return False


def _match_numeric_to_range_option(num: float, options: list[str]) -> str | None:
    """Match a numeric value deterministically against bounded or open-ended range options."""
    closed_matches: list[tuple[float, float, str]] = []
    plus_matches: list[tuple[float, str]] = []

    for option in options:
        closed = _RANGE_CLOSED_RE.search(option)
        if closed:
            low = float(closed.group(1))
            high = float(closed.group(2))
            if low > high:
                low, high = high, low
            if low <= num <= high:
                closed_matches.append((low, high, option))
            continue

        plus_match = _RANGE_PLUS_RE.search(option) or _RANGE_MIN_PREFIX_RE.search(option)
        if plus_match:
            threshold = float(plus_match.group(1))
            if num >= threshold:
                plus_matches.append((threshold, option))
            continue

        max_match = _RANGE_MAX_PREFIX_RE.search(option)
        if max_match and num <= float(max_match.group(1)):
            return option

    if closed_matches:
        strict_match = next(
            (opt for _low, high, opt in closed_matches if num < high),
            None,
        )
        return strict_match or closed_matches[0][2]

    if plus_matches:
        plus_matches.sort(key=lambda item: item[0], reverse=True)
        return plus_matches[0][1]

    return None


def _normalize_date_for_field(value: str, field: DistilledField) -> str:
    """Normalize parseable ISO or month-year date strings without inventing missing parts."""
    hints = f"{field.placeholder or ''} {field.label or ''}"
    wants_month_year = bool(_MONTH_YEAR_HINT_RE.search(hints))
    wants_iso_month = bool(_ISO_MONTH_HINT_RE.search(hints)) and not bool(
        _ISO_DATE_HINT_RE.search(hints)
    )
    wants_iso_date = (
        field.field_type.strip().lower() == "date"
        or bool(_ISO_DATE_HINT_RE.search(hints))
    )

    if not (wants_month_year or wants_iso_month or wants_iso_date):
        return value

    candidate = value.strip()
    if "T" in candidate and len(candidate) >= 10:
        iso_prefix = candidate.split("T", 1)[0]
        try:
            parsed = datetime.strptime(iso_prefix, "%Y-%m-%d")
            return (
                parsed.strftime("%m/%Y")
                if wants_month_year and not wants_iso_date
                else parsed.strftime("%Y-%m-%d")
            )
        except ValueError:
            pass

    for fmt in _FULL_DATE_FORMATS:
        try:
            parsed = datetime.strptime(candidate, fmt)
            if wants_month_year and not wants_iso_date:
                return parsed.strftime("%m/%Y")
            return parsed.strftime("%Y-%m-%d")
        except ValueError:
            continue

    for fmt in _MONTH_YEAR_FORMATS:
        try:
            parsed = datetime.strptime(candidate, fmt)
            if wants_month_year:
                return parsed.strftime("%m/%Y")
            return parsed.strftime("%Y-%m")
        except ValueError:
            continue

    return value


def enforce_dropdown_and_date(
    proposed_value: str | None,
    field: DistilledField,
) -> tuple[str | None, str | None]:
    """Enforce dropdown allowlists and normalize date strings deterministically."""
    if proposed_value is None:
        return None, None

    cleaned = proposed_value.strip()
    if not cleaned:
        return None, None

    if field.options:
        # 1. Exact match
        if proposed_value in field.options:
            return proposed_value, None
        if cleaned in field.options:
            return cleaned, None

        # 2. Case-insensitive / stripped match -> canonical option string
        lower_map = {opt.strip().lower(): opt for opt in field.options if opt.strip()}
        canonical = lower_map.get(cleaned.lower())
        if canonical is not None:
            return canonical, None

        # 3. Numeric-to-range matching
        num_match = _LEADING_NUMBER_RE.match(cleaned)
        if num_match is not None:
            matched_option = _match_numeric_to_range_option(
                float(num_match.group(1)),
                field.options,
            )
            if matched_option is not None:
                return matched_option, None

        # 4. No valid option matched
        return None, DROPDOWN_REJECT_REASON

    normalized_date = _normalize_date_for_field(cleaned, field)
    return normalized_date, None


def apply_confidence_gate(
    proposed_value: str | None,
    confidence_score: float,
    auto_fill_threshold: float,
    ghost_text_threshold: float,
) -> FieldAction:
    """Deterministically map proposed value + confidence score to a UI FieldAction."""
    if proposed_value is None or proposed_value.strip() == "":
        return "NEEDS_USER_INPUT"
    if confidence_score >= auto_fill_threshold:
        return "AUTO_FILL"
    if confidence_score >= ghost_text_threshold:
        return "GHOST_TEXT"
    return "NEEDS_USER_INPUT"


def validate_mapped_field(
    result: MappedFieldResult,
    field: DistilledField | None,
    rag_context_chunks: dict[str, str],
    candidate_profile_summary: dict[str, Any],
    *,
    auto_fill_threshold: float = 0.80,
    ghost_text_threshold: float = 0.50,
) -> tuple[MappedFieldResult, dict[str, bool]]:
    """Run all deterministic Node 4 guardrails on a single MappedFieldResult.

    Orchestration order:
      1. Sensitive/legal field backstop
      2. Tier 3 supporting-evidence citation verification
      3. Dropdown allowlist & date normalization
      4. Confidence threshold action gate
    """
    flags: dict[str, bool] = {
        "blocked": False,
        "evidence_rejected": False,
        "dropdown_adjusted": False,
    }

    # 1. Sensitive / legal backstop
    if result.resolved_tier == "GUARDRAIL_BLOCKED":
        flags["blocked"] = True
        return (
            MappedFieldResult(
                field_uid=result.field_uid,
                proposed_value=None,
                confidence_score=0.0,
                action="NEEDS_USER_INPUT",
                resolved_tier="GUARDRAIL_BLOCKED",
                supporting_evidence_id=None,
                reason=result.reason or SENSITIVE_BLOCK_REASON,
            ),
            flags,
        )

    if field is not None:
        is_sensitive, block_reason = is_sensitive_or_legal_field(field)
        if is_sensitive:
            flags["blocked"] = True
            return (
                MappedFieldResult(
                    field_uid=result.field_uid,
                    proposed_value=None,
                    confidence_score=0.0,
                    action="NEEDS_USER_INPUT",
                    resolved_tier="GUARDRAIL_BLOCKED",
                    supporting_evidence_id=None,
                    reason=block_reason,
                ),
                flags,
            )

    # 2. Evidence verification (strictly for non-empty TIER_3_LLM results)
    if (
        result.resolved_tier == "TIER_3_LLM"
        and result.proposed_value
        and result.proposed_value.strip()
        and not verify_supporting_evidence(
            result,
            rag_context_chunks=rag_context_chunks,
            candidate_profile_summary=candidate_profile_summary,
        )
    ):
        flags["evidence_rejected"] = True
        return (
            MappedFieldResult(
                field_uid=result.field_uid,
                proposed_value=None,
                confidence_score=0.0,
                action="NEEDS_USER_INPUT",
                resolved_tier="UNRESOLVED",
                supporting_evidence_id=None,
                reason=EVIDENCE_REJECT_REASON,
            ),
            flags,
        )

    # 3. Dropdown and date enforcement
    proposed_value = result.proposed_value
    confidence_score = result.confidence_score
    resolved_tier = result.resolved_tier
    supporting_evidence_id = result.supporting_evidence_id
    reason = result.reason

    if field is not None and proposed_value is not None:
        enforced_value, enforcement_reason = enforce_dropdown_and_date(
            proposed_value,
            field,
        )
        if field.options and enforced_value != proposed_value:
            flags["dropdown_adjusted"] = True

        if enforced_value is None and enforcement_reason is not None:
            proposed_value = None
            confidence_score = 0.0
            resolved_tier = "UNRESOLVED"
            supporting_evidence_id = None
            reason = enforcement_reason
        else:
            proposed_value = enforced_value

    # 4. Confidence gate
    action = apply_confidence_gate(
        proposed_value=proposed_value,
        confidence_score=confidence_score,
        auto_fill_threshold=auto_fill_threshold,
        ghost_text_threshold=ghost_text_threshold,
    )

    return (
        MappedFieldResult(
            field_uid=result.field_uid,
            proposed_value=proposed_value,
            confidence_score=confidence_score,
            action=action,
            resolved_tier=resolved_tier,
            supporting_evidence_id=supporting_evidence_id,
            reason=reason,
        ),
        flags,
    )


# ---------------------------------------------------------------------------
# Legacy helpers retained for existing Node 5 / v1 mapping router compatibility
# ---------------------------------------------------------------------------


def canonical_evidence_id(evidence_id: str) -> str:
    """Strip optional tenant prefix (`cand_01_aarav:chunk_exp_01` -> `chunk_exp_01`)."""
    cleaned = evidence_id.strip()
    if ":" in cleaned:
        return cleaned.split(":", 1)[1].strip()
    return cleaned


def sanitize_field_descriptor(field: FieldDescriptor) -> FieldDescriptor:
    """Apply Guardrail #5 caps across every text attribute of a distilled field."""
    clean_label = sanitize_dom_text(field.label_text, max_len=300) or "Unlabeled Field"
    clean_section = sanitize_dom_text(field.section_header, max_len=120)
    clean_auto = sanitize_dom_text(field.automation_id, max_len=120)

    clean_options: list[str] = []
    for raw_opt in field.options:
        if len(clean_options) >= MAX_OPTIONS:
            break
        opt = sanitize_dom_text(raw_opt, max_len=120)
        if opt:
            clean_options.append(opt)

    return FieldDescriptor(
        field_uid=sanitize_dom_text(field.field_uid, max_len=128),
        label_text=clean_label,
        section_header=clean_section,
        field_type=sanitize_dom_text(field.field_type, max_len=32).lower() or "text",
        automation_id=clean_auto,
        options=clean_options,
        required=bool(field.required),
    )


def is_blocked_legal_or_sensitive(
    label_text: str,
    automation_id: str = "",
    field_type: str = "",
) -> bool:
    """Hard-block passwords, files, OTP/CAPTCHA, legal, gov IDs, and EEO."""
    if field_type.strip().lower() in _BLOCKED_FIELD_TYPES:
        return True
    combined = f"{label_text} {automation_id}".strip()
    return bool(LEGAL_AND_SENSITIVE_PATTERN.search(combined))


def _match_option_value(val: str, options: list[str]) -> str | None:
    lower_val = val.lower()

    for opt in options:
        if opt.strip().lower() == lower_val:
            return opt

    if lower_val in _TRUE_SYNONYMS:
        for opt in options:
            opt_lower = opt.strip().lower()
            if opt_lower == "yes" or opt_lower.startswith("yes "):
                return opt
    if lower_val in _FALSE_SYNONYMS:
        for opt in options:
            opt_lower = opt.strip().lower()
            if opt_lower == "no" or opt_lower.startswith("no "):
                return opt

    num_match = _NUMBER_RE.search(val)
    if num_match:
        try:
            num = float(num_match.group(0))
        except ValueError:
            num = None
        if num is not None:
            return _match_numeric_to_range_option(num, options)

    return None


def _normalize_date_value(val: str) -> tuple[str | None, bool]:
    cleaned = val.strip()
    if cleaned.lower() in {"present", "current"}:
        return "Present", True

    iso_match = _ISO_DATE_RE.fullmatch(cleaned)
    if iso_match:
        y, m, d = (
            int(iso_match.group(1)),
            int(iso_match.group(2)),
            int(iso_match.group(3)),
        )
        if 1 <= m <= 12 and 1 <= d <= 31:
            return f"{y:04d}-{m:02d}-{d:02d}", True
        return None, False

    mm_yyyy = _MM_YYYY_RE.fullmatch(cleaned)
    if mm_yyyy:
        m, y = int(mm_yyyy.group(1)), int(mm_yyyy.group(2))
        if 1 <= m <= 12:
            return f"{m:02d}/{y:04d}", True
        return None, False

    yyyy_mm = _YYYY_MM_RE.fullmatch(cleaned)
    if yyyy_mm:
        y, m = int(yyyy_mm.group(1)), int(yyyy_mm.group(2))
        if 1 <= m <= 12:
            return f"{y:04d}-{m:02d}", True
        return None, False

    month_year = _MONTH_YEAR_RE.fullmatch(cleaned)
    if month_year:
        m = _MONTH_MAP[month_year.group(1).lower()[:3]]
        y = int(month_year.group(2))
        return f"{m:02d}/{y:04d}", True

    if re.fullmatch(r"(?:19|20)\d{2}", cleaned):
        return cleaned, True

    return None, False


def enforce_option_and_type(
    proposed_value: str | None,
    field_type: str,
    options: list[str],
) -> tuple[str | None, bool]:
    """Enforce allowed options for select/radio/combobox & normalize number/date."""
    if proposed_value is None:
        return None, False

    val = proposed_value.strip()[:MAX_VALUE_LENGTH].strip()
    if not val:
        return None, False

    ftype = field_type.strip().lower()

    if ftype in {"select", "radio", "combobox"} and options:
        matched = _match_option_value(val, options)
        if matched is None:
            return None, False
        return matched[:MAX_VALUE_LENGTH], True

    if ftype == "number":
        num_match = _NUMBER_RE.search(val)
        if not num_match:
            return None, False
        raw_num = num_match.group(0).removesuffix(".0")
        return raw_num, True

    if ftype == "date":
        return _normalize_date_value(val)

    return val, True


def is_valid_evidence_id(
    evidence_id: str | None,
    allowed_evidence_ids: set[str],
) -> bool:
    """Zero-hallucination verification of cited supporting_evidence_id."""
    if not evidence_id or not evidence_id.strip():
        return False
    cleaned = evidence_id.strip()
    if cleaned in allowed_evidence_ids:
        return True
    return canonical_evidence_id(cleaned) in allowed_evidence_ids


def gate_confidence(
    score: float,
    proposed_value: str | None,
) -> tuple[str | None, float, ResolutionAction]:
    """Enforce exact 0.80 (AUTO_FILL) and 0.50 (GHOST_TEXT) thresholds."""
    if proposed_value is None or not proposed_value.strip() or score < 0.50:
        capped = round(max(0.0, min(score, 0.49)), 4)
        return None, capped, "NEEDS_USER_INPUT"

    if score < 0.80:
        return proposed_value, round(score, 4), "GHOST_TEXT"

    return proposed_value, round(min(score, 1.0), 4), "AUTO_FILL"
