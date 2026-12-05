from __future__ import annotations

import re
from typing import Literal

from app.agent.state import FieldDescriptor

ResolutionAction = Literal["AUTO_FILL", "GHOST_TEXT", "NEEDS_USER_INPUT"]

MAX_VALUE_LENGTH = 500
MAX_OPTIONS = 25

_HTML_TAG_RE = re.compile(r"<[^>]*>")
_INVISIBLE_UNICODE_RE = re.compile(r"[\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]")
_CONTROL_CHARS_RE = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f]")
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

_NUMBER_RE = re.compile(r"-?\d+(?:\.\d+)?")
_RANGE_CLOSED_RE = re.compile(
    r"(\d+(?:\.\d+)?)\s*(?:-|–|—|to)\s*(\d+(?:\.\d+)?)",
    re.IGNORECASE,
)
_RANGE_PLUS_RE = re.compile(r"(\d+(?:\.\d+)?)\s*\+")
_RANGE_LT_RE = re.compile(r"(?:less\s+than|under|<)\s*(\d+(?:\.\d+)?)", re.IGNORECASE)
_RANGE_GT_RE = re.compile(r"(?:more\s+than|over|>)\s*(\d+(?:\.\d+)?)", re.IGNORECASE)

_TRUE_SYNONYMS = frozenset({"yes", "y", "true", "1", "authorized", "willing"})
_FALSE_SYNONYMS = frozenset({"no", "n", "false", "0", "none", "not required"})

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


def canonical_evidence_id(evidence_id: str) -> str:
    """Strip optional tenant prefix (`cand_01_aarav:chunk_exp_01` -> `chunk_exp_01`)."""
    cleaned = evidence_id.strip()
    if ":" in cleaned:
        return cleaned.split(":", 1)[1].strip()
    return cleaned


def sanitize_dom_text(text: str, max_len: int = 300) -> str:
    """Guardrail #5: Strip HTML tags, invisible Unicode, control chars; cap length."""
    cleaned = _HTML_TAG_RE.sub(" ", text)
    cleaned = _INVISIBLE_UNICODE_RE.sub("", cleaned)
    cleaned = _CONTROL_CHARS_RE.sub("", cleaned)
    cleaned = _WHITESPACE_RE.sub(" ", cleaned).strip()
    if len(cleaned) <= max_len:
        return cleaned
    return cleaned[:max_len].rstrip()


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
    """Guardrail #4: Hard-block passwords, files, OTP/CAPTCHA, legal, gov IDs, and EEO."""
    if field_type.strip().lower() in _BLOCKED_FIELD_TYPES:
        return True
    combined = f"{label_text} {automation_id}".strip()
    return bool(LEGAL_AND_SENSITIVE_PATTERN.search(combined))


def _match_option_value(val: str, options: list[str]) -> str | None:
    lower_val = val.lower()

    # 1. Exact case-insensitive match
    for opt in options:
        if opt.strip().lower() == lower_val:
            return opt

    # 2. Boolean synonym matching for Yes/No dropdowns & radio groups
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

    # 3. Numeric-to-range matching (e.g. "6 years" -> "5+ years", "2" -> "1-3 years")
    num_match = _NUMBER_RE.search(val)
    if num_match:
        try:
            num = float(num_match.group(0))
        except ValueError:
            num = None

        if num is not None:
            # First pass: strict half-open [low, high) ranges or exact high match
            closed_matches: list[tuple[float, float, str]] = []
            plus_matches: list[tuple[float, str]] = []

            for opt in options:
                closed = _RANGE_CLOSED_RE.search(opt)
                if closed:
                    low = float(closed.group(1))
                    high = float(closed.group(2))
                    if low <= num <= high:
                        closed_matches.append((low, high, opt))
                    continue

                plus = _RANGE_PLUS_RE.search(opt)
                if plus:
                    threshold = float(plus.group(1))
                    if num >= threshold:
                        plus_matches.append((threshold, opt))
                    continue

                lt = _RANGE_LT_RE.search(opt)
                if lt and num < float(lt.group(1)):
                    return opt

                gt = _RANGE_GT_RE.search(opt)
                if gt and num > float(gt.group(1)):
                    return opt

            if closed_matches:
                # Prefer range where num < high when sitting on a shared boundary
                strict_match = next(
                    (opt for _low, high, opt in closed_matches if num < high),
                    None,
                )
                return strict_match or closed_matches[0][2]

            if plus_matches:
                # Pick highest matching lower bound (e.g. "5+" over "3+" for 6)
                plus_matches.sort(key=lambda item: item[0], reverse=True)
                return plus_matches[0][1]

    return None


def _normalize_date_value(val: str) -> tuple[str | None, bool]:
    cleaned = val.strip()
    if cleaned.lower() in {"present", "current"}:
        return "Present", True

    iso_match = _ISO_DATE_RE.fullmatch(cleaned)
    if iso_match:
        y, m, d = int(iso_match.group(1)), int(iso_match.group(2)), int(iso_match.group(3))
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
    """Guardrail #3: Enforce allowed options for select/radio/combobox & normalize number/date."""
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
    """Guardrail #1: Zero-hallucination verification of cited supporting_evidence_id."""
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
    """Guardrail #2: Enforce exact 0.80 (AUTO_FILL) and 0.50 (GHOST_TEXT) thresholds."""
    if proposed_value is None or not proposed_value.strip() or score < 0.50:
        capped = round(max(0.0, min(score, 0.49)), 4)
        return None, capped, "NEEDS_USER_INPUT"

    if score < 0.80:
        return proposed_value, round(score, 4), "GHOST_TEXT"

    return proposed_value, round(min(score, 1.0), 4), "AUTO_FILL"
