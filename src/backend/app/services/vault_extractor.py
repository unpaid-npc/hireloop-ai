from __future__ import annotations

import json
import os
import re
from typing import Any
from uuid import uuid4

import httpx

from app.core.config import get_settings
from app.db.models import CandidateFact
from app.services.guardrails import is_blocked_legal_or_sensitive

MAX_EXTRACTED_FACTS = 35

SENSITIVE_FACT_REGEX = re.compile(
    r"\b(?:password|passcode|otp|one-time|ssn|social\s+security|"
    r"bank\s+account|routing\s+number|cvv|cvc|secret\s+key|pin\s+number|"
    r"credit\s+card|debit\s+card|card\s+number|aadhaar|aadhar|"
    r"pan\s+(?:number|card|no\.?)|passport\s+(?:number|no\.?))\b",
    re.IGNORECASE,
)

KNOWN_FACT_RULES: list[tuple[str, str, re.Pattern[str]]] = [
    ("full_name", "Full Name", re.compile(r"^(?:full\s+name|legal\s+name|candidate\s+name|name)$", re.IGNORECASE)),
    ("first_name", "First Name", re.compile(r"^(?:first\s+name|given\s+name)$", re.IGNORECASE)),
    ("last_name", "Last Name", re.compile(r"^(?:last\s+name|family\s+name|surname)$", re.IGNORECASE)),
    ("email", "Email Address", re.compile(r"^(?:e-?mail(?:\s+address)?|personal\s+e-?mail|contact\s+e-?mail)$", re.IGNORECASE)),
    (
        "phone_number",
        "Phone Number",
        re.compile(r"^(?:phone(?:\s+number)?|mobile(?:\s+number)?|contact\s+number|telephone)$", re.IGNORECASE),
    ),
    (
        "father_name",
        "Father's Name",
        re.compile(r"^(?:father(?:'?s)?(?:\s*/\s*parent(?:'?s)?)?\s*name|guardian(?:'?s)?\s*name)$", re.IGNORECASE),
    ),
    ("mother_name", "Mother's Name", re.compile(r"^mother(?:'?s)?\s*name$", re.IGNORECASE)),
    (
        "permanent_address",
        "Permanent Address",
        re.compile(r"^(?:permanent\s+(?:residential\s+)?address|registered\s+address)$", re.IGNORECASE),
    ),
    (
        "street_address",
        "Current Address",
        re.compile(r"^(?:current\s+(?:residential\s+)?address|residential\s+address|street\s+address|address)$", re.IGNORECASE),
    ),
    ("city", "City", re.compile(r"^(?:city|current\s+city|location)$", re.IGNORECASE)),
    ("state", "State", re.compile(r"^(?:state|province|state\s*/\s*province)$", re.IGNORECASE)),
    ("country", "Country", re.compile(r"^(?:country|country\s+of\s+residence)$", re.IGNORECASE)),
    ("pincode", "PIN / Postal Code", re.compile(r"^(?:pin\s*code|postal\s+code|zip\s*code|zip)$", re.IGNORECASE)),
    ("nationality", "Nationality", re.compile(r"^(?:nationality|citizenship(?:\s+status)?)$", re.IGNORECASE)),
    (
        "work_authorization",
        "Work Authorization",
        re.compile(r"^(?:work\s+authorization|employment\s+authorization|visa\s+status|work\s+auth)$", re.IGNORECASE),
    ),
    (
        "expected_ctc",
        "Expected Annual CTC",
        re.compile(r"^(?:expected\s+(?:annual\s+)?(?:ctc|salary|compensation)|desired\s+salary)$", re.IGNORECASE),
    ),
    (
        "notice_period_days",
        "Notice Period (Days)",
        re.compile(r"^notice\s+period(?:\s*\(?days\)?)?$", re.IGNORECASE),
    ),
    ("date_of_birth", "Date of Birth", re.compile(r"^(?:date\s+of\s+birth|birth\s*date|dob)$", re.IGNORECASE)),
    (
        "work_mode_preference",
        "Work Mode Preference",
        re.compile(r"^(?:work\s+mode(?:\s+preference)?|preferred\s+work\s+mode)$", re.IGNORECASE),
    ),
    (
        "total_experience_years",
        "Total Experience",
        re.compile(r"^(?:total\s+(?:work\s+)?experience|years?\s+of\s+experience)$", re.IGNORECASE),
    ),
    ("linkedin_url", "LinkedIn URL", re.compile(r"^linkedin(?:\s+url|\s+profile)?$", re.IGNORECASE)),
    ("github_url", "GitHub URL", re.compile(r"^github(?:\s+url|\s+profile)?$", re.IGNORECASE)),
    ("portfolio_url", "Portfolio URL", re.compile(r"^(?:portfolio(?:\s+url)?|personal\s+website|website)$", re.IGNORECASE)),
    (
        "university_name",
        "University / School",
        re.compile(r"^(?:university(?:\s+name)?|school(?:\s+name)?|college(?:\s+name)?|institution)$", re.IGNORECASE),
    ),
    (
        "highest_degree",
        "Highest Degree",
        re.compile(r"^(?:highest\s+degree|degree(?:\s+level)?|education\s+level)$", re.IGNORECASE),
    ),
    (
        "discipline",
        "Discipline / Major",
        re.compile(r"^(?:discipline|major|field\s+of\s+study|specialization|branch)$", re.IGNORECASE),
    ),
    (
        "graduation_year",
        "Graduation Year",
        re.compile(r"^(?:graduation\s+year|year\s+of\s+graduation|passing\s+year)$", re.IGNORECASE),
    ),
    (
        "undergraduate_cgpa",
        "Undergraduate CGPA / GPA",
        re.compile(r"^(?:(?:undergraduate\s+)?c?gpa|gpa\s*\(?undergraduate\)?|academic\s+score)$", re.IGNORECASE),
    ),
    (
        "current_company",
        "Current Company",
        re.compile(r"^(?:current\s+(?:company|employer)|employer|most\s+recent\s+employer)$", re.IGNORECASE),
    ),
    (
        "current_title",
        "Current Title",
        re.compile(r"^(?:current\s+(?:job\s+)?title|current\s+role|job\s+title|designation)$", re.IGNORECASE),
    ),
    (
        "preferred_role",
        "Preferred Role",
        re.compile(r"^(?:preferred\s+role|target\s+role)$", re.IGNORECASE),
    ),
]

_EMAIL_RE = re.compile(r"\b[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}\b")
_LINKEDIN_RE = re.compile(
    r"(?:https?://)?(?:www\.)?linkedin\.com/in/[A-Za-z0-9._%-]+/?",
    re.IGNORECASE,
)
_GITHUB_RE = re.compile(
    r"(?:https?://)?(?:www\.)?github\.com/[A-Za-z0-9._-]+(?:/[A-Za-z0-9._-]+)?/?",
    re.IGNORECASE,
)
_URL_RE = re.compile(r"https?://[^\s|,)>\"']+", re.IGNORECASE)
_INTL_PHONE_RE = re.compile(
    r"(?<!\d)(\+\d{1,3}[\s-]?(?:\(\d{2,4}\)[\s-]?)?\d[\d\s\-()]{7,14}\d)(?!\d)"
)
_LABELED_PHONE_RE = re.compile(
    r"\b(?:phone|mobile|tel|contact)\b\s*[:\-]?\s*(\+?\d[\d\s\-()]{8,15}\d)",
    re.IGNORECASE,
)

_RESUME_FILENAME_RE = re.compile(r"(?:^|[^a-z])(?:resume|cv)(?:[^a-z]|$)", re.IGNORECASE)
_ACADEMIC_FILENAME_RE = re.compile(
    r"(?:^|[^a-z])(?:academic|transcript|marksheet|degree|diploma|education)(?:[^a-z]|$)",
    re.IGNORECASE,
)

_NAME_FORBIDDEN_WORDS = frozenset(
    {
        "resume",
        "cv",
        "curriculum",
        "vitae",
        "summary",
        "professional",
        "profile",
        "objective",
        "experience",
        "work",
        "employment",
        "education",
        "academics",
        "skills",
        "technical",
        "projects",
        "certifications",
        "achievements",
        "awards",
        "publications",
        "languages",
        "contact",
        "personal",
        "details",
        "record",
        "records",
        "cover",
        "letter",
        "application",
        "candidate",
        "engineer",
        "developer",
        "architect",
        "manager",
        "lead",
        "senior",
        "staff",
        "principal",
        "junior",
        "backend",
        "frontend",
        "fullstack",
        "software",
        "data",
        "scientist",
        "analyst",
        "designer",
        "intern",
        "consultant",
        "director",
        "university",
        "institute",
        "college",
        "school",
        "transcript",
    }
)

_SECTION_MAP: dict[str, str] = {
    "summary": "summary",
    "professional summary": "summary",
    "profile": "summary",
    "work experience": "work_experience",
    "experience": "work_experience",
    "professional experience": "work_experience",
    "employment history": "work_experience",
    "employment": "work_experience",
    "education": "education",
    "academics": "education",
    "academic background": "education",
    "academic qualifications": "education",
    "skills": "skills",
    "technical skills": "skills",
    "projects": "projects",
    "certifications": "certifications",
}

_DEGREE_LINE_RE = re.compile(
    r"\b(Ph\.?\s?D\.?|M\.?\s?Tech|B\.?\s?Tech|M\.?\s?E\.?|B\.?\s?E\.?|M\.?\s?S\.?|B\.?\s?S\.?|"
    r"M\.?\s?Sc\.?|B\.?\s?Sc\.?|MBA|MCA|BCA|Bachelor(?:'s)?(?:\s+of\s+[A-Za-z]+)?|"
    r"Master(?:'s)?(?:\s+of\s+[A-Za-z]+)?)\b",
    re.IGNORECASE,
)

_UNIVERSITY_RE = re.compile(
    r"\b(?:university|institute|college|school\s+of|academy|polytechnic|"
    r"iit|nit|iiit|bits|mit|stanford|harvard|berkeley|caltech|cmu)\b",
    re.IGNORECASE,
)

_CGPA_RE = re.compile(
    r"\b(?:undergraduate\s+)?(?:c?gpa)\b\s*[:\-]?\s*([0-9]+(?:\.[0-9]+)?(?:\s*/\s*(?:4(?:\.0)?|10(?:\.0)?|100))?)",
    re.IGNORECASE,
)

_GRAD_ONLY_GPA_RE = re.compile(
    r"\b(?:graduate|master'?s?|postgraduate|phd|doctorate|doctoral|high\s+school)\b",
    re.IGNORECASE,
)

_YEAR_RANGE_RE = re.compile(
    r"\b((?:19|20)\d{2})\s*(?:-|–|—|to)\s*(present|current|now|(?:19|20)\d{2})\b",
    re.IGNORECASE,
)
_MONTH_YEAR_RANGE_RE = re.compile(
    r"\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?\s+(?:19|20)\d{2}"
    r"\s*(?:-|–|—|to)\s*"
    r"(?:present|current|now|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?\s+(?:19|20)\d{2})\b",
    re.IGNORECASE,
)
_SINGLE_YEAR_RE = re.compile(r"\b((?:19|20)\d{2})\b")

_JOB_TITLE_HINT_RE = re.compile(
    r"\b(?:engineer|developer|architect|manager|lead|analyst|scientist|designer|"
    r"intern|consultant|specialist|director|vp|vice\s+president|sde|swe|cto|ceo|"
    r"founder|researcher|associate|administrator|programmer|devops|sre|qa|tester)\b",
    re.IGNORECASE,
)

_CODE_FENCE_RE = re.compile(r"^```(?:json)?\s*|\s*```$", re.IGNORECASE)


def normalize_fact_key(raw_label: str) -> str:
    cleaned = re.sub(r"['’]s\b", "", raw_label.lower())
    cleaned = re.sub(r"[^a-z0-9]+", "_", cleaned).strip("_")
    return cleaned[:64]


def is_sensitive_fact(label: str, key: str = "", excerpt: str = "") -> bool:
    if SENSITIVE_FACT_REGEX.search(label) or SENSITIVE_FACT_REGEX.search(key):
        return True
    if excerpt and SENSITIVE_FACT_REGEX.search(excerpt):
        return True
    return is_blocked_legal_or_sensitive(label, key, "text")


def _detect_section(line: str) -> str | None:
    cleaned = re.sub(r"^[#*\-•\s]+|[:*\s]+$", "", line).strip().lower()
    return _SECTION_MAP.get(cleaned)


def _extract_discipline_from_degree(degree_text: str) -> str:
    text = degree_text.strip()
    if not text:
        return ""
    in_match = re.search(
        r"\b(?:in|of)\s+([A-Za-z][A-Za-z &/\-]{2,80})$",
        text,
        re.IGNORECASE,
    )
    if in_match:
        candidate = in_match.group(1).strip(" ,-|()")
        if candidate and not _UNIVERSITY_RE.search(candidate) and not re.fullmatch(
            r"(?:technology|science|engineering|arts|business|commerce)",
            candidate,
            re.IGNORECASE,
        ):
            return candidate
        # Handle "Bachelor of Technology in Computer Science and Engineering"
        nested_in = re.search(
            r"\bin\s+([A-Za-z][A-Za-z &/\-]{2,80})$",
            text,
            re.IGNORECASE,
        )
        if nested_in:
            return nested_in.group(1).strip(" ,-|()")

    dash_match = re.search(
        r"(?:,|\s+[-–—]\s+)\s*([A-Za-z][A-Za-z &/\-]{2,80})$",
        text,
    )
    if dash_match:
        candidate = dash_match.group(1).strip(" ,-|()")
        if candidate and not _UNIVERSITY_RE.search(candidate):
            return candidate

    return ""


def _strip_dates_and_parens(text: str) -> str:
    cleaned = _MONTH_YEAR_RANGE_RE.sub("", text)
    cleaned = _YEAR_RANGE_RE.sub("", cleaned)
    cleaned = _CGPA_RE.sub("", cleaned)
    cleaned = re.sub(r"\([^)]*(?:19|20)\d{2}[^)]*\)", "", cleaned)
    cleaned = re.sub(r"\(\s*\)", "", cleaned)
    return cleaned.strip(" |-,–—•*")


def _extract_top_resume_name(non_empty_lines: list[str]) -> str:
    for raw_line in non_empty_lines[:5]:
        cleaned = re.sub(r"^[#*\s]+", "", raw_line).strip()
        if not cleaned or ":" in cleaned or "@" in cleaned or "://" in cleaned:
            continue
        if re.search(r"\d", cleaned):
            continue

        segment = cleaned
        for sep in (" — ", " – ", " - ", " | "):
            if sep in cleaned:
                segment = cleaned.split(sep, 1)[0].strip()
                break

        segment = re.sub(r"\([^)]*\)", "", segment).strip()
        tokens = segment.split()
        if not (2 <= len(tokens) <= 4):
            continue
        if not all(re.fullmatch(r"[A-Za-z][A-Za-z'.-]*", t) for t in tokens):
            continue
        if any(t.lower().strip(".") in _NAME_FORBIDDEN_WORDS for t in tokens):
            continue
        return " ".join(tokens)
    return ""


def _parse_top_work_role(work_lines: list[str]) -> tuple[str, str, str]:
    """Extract (current_company, current_title, source_excerpt) from top work entry."""
    header_candidates: list[str] = []
    for raw in work_lines[:10]:
        line = raw.strip()
        if not line:
            continue
        if line.startswith(("-", "*", "•", "▪", "–")):
            if header_candidates:
                break
            continue
        if line.lower().startswith("note:"):
            continue
        header_candidates.append(line)
        if len(header_candidates) >= 2:
            break

    if not header_candidates:
        return "", "", ""

    first_line = header_candidates[0]
    stripped_first = _strip_dates_and_parens(first_line)

    # Case 1: Single-line "Role at Company"
    at_match = re.match(r"^(.+?)\s+at\s+(.+?)$", stripped_first, re.IGNORECASE)
    if at_match:
        title = at_match.group(1).strip(" |-,–—")
        company = at_match.group(2).strip(" |-,–—").split(",")[0].strip()
        if company and title:
            return company, title, first_line

    # Case 2: Single-line separated by " — ", " – ", " - ", or " | "
    parts = [
        p.strip()
        for p in re.split(r"\s+[—–-]\s+|\s*\|\s*", stripped_first)
        if p.strip()
    ]
    if len(parts) >= 2:
        p0, p1 = parts[0], parts[1]
        p0_is_title = bool(_JOB_TITLE_HINT_RE.search(p0))
        p1_is_title = bool(_JOB_TITLE_HINT_RE.search(p1))
        if p0_is_title and not p1_is_title:
            return p1.split(",")[0].strip(), p0, first_line
        if p1_is_title and not p0_is_title:
            return p0.split(",")[0].strip(), p1, first_line
        return p0.split(",")[0].strip(), p1, first_line

    # Case 3: Two-line layout (Line 1 = Title or Company, Line 2 = Company or Title)
    if len(header_candidates) >= 2:
        second_line = header_candidates[1]
        stripped_second = _strip_dates_and_parens(second_line)
        # Split second line on pipe/dash if it carries location/dates
        second_head = re.split(r"\s*[|—–]\s*|\s+-\s+", stripped_second)[0].strip()
        if stripped_first and second_head:
            first_is_title = bool(_JOB_TITLE_HINT_RE.search(stripped_first))
            second_is_title = bool(_JOB_TITLE_HINT_RE.search(second_head))
            excerpt = f"{first_line} | {second_line}"
            if first_is_title and not second_is_title:
                return second_head.split(",")[0].strip(), stripped_first, excerpt
            if second_is_title and not first_is_title:
                return stripped_first.split(",")[0].strip(), second_head, excerpt

    return "", "", ""


def _parse_education_facts(edu_lines: list[str]) -> dict[str, tuple[str, str]]:
    """Extract university_name, highest_degree, discipline, graduation_year, undergraduate_cgpa."""
    found: dict[str, tuple[str, str]] = {}
    if not edu_lines:
        return found

    for raw in edu_lines:
        line = re.sub(r"^[-*•▪\s]+", "", raw).strip()
        if not line or is_sensitive_fact(line):
            continue

        # 1. CGPA / GPA (exclude explicit Graduate/Master/PhD GPA lines)
        if "undergraduate_cgpa" not in found:
            without_undergrad = re.sub(r"\bundergraduate\b", "", line, flags=re.IGNORECASE)
            if not _GRAD_ONLY_GPA_RE.search(without_undergrad):
                cgpa_match = _CGPA_RE.search(line)
                if cgpa_match:
                    found["undergraduate_cgpa"] = (cgpa_match.group(1).strip(), line)

        # 2. Degree + Discipline
        if "highest_degree" not in found and _DEGREE_LINE_RE.search(line):
            cleaned_line = _strip_dates_and_parens(line)
            segments = [s.strip() for s in re.split(r"\s*[|—–]\s*|\s+-\s+", cleaned_line) if s.strip()]
            degree_seg = next((s for s in segments if _DEGREE_LINE_RE.search(s)), cleaned_line)
            cleaned_degree = _strip_dates_and_parens(degree_seg)
            # If the segment also contains ", University Name", trim after university comma
            if "," in cleaned_degree:
                comma_parts = [p.strip() for p in cleaned_degree.split(",")]
                kept: list[str] = []
                for part in comma_parts:
                    if _UNIVERSITY_RE.search(part):
                        break
                    kept.append(part)
                if kept:
                    cleaned_degree = ", ".join(kept).strip()
            if cleaned_degree:
                found["highest_degree"] = (cleaned_degree, line)
                disc = _extract_discipline_from_degree(cleaned_degree)
                if disc and "discipline" not in found:
                    found["discipline"] = (disc, line)

            # Check remaining segments on the same line for university
            if "university_name" not in found:
                for seg in segments:
                    if seg != degree_seg and _UNIVERSITY_RE.search(seg):
                        uni = _strip_dates_and_parens(seg)
                        if uni:
                            found["university_name"] = (uni, line)
                            break

        # 3. University on its own line
        if "university_name" not in found and _UNIVERSITY_RE.search(line):
            cleaned_line = _strip_dates_and_parens(line)
            segments = [s.strip() for s in re.split(r"\s*[|—–]\s*|\s+-\s+", cleaned_line) if s.strip()]
            uni_seg = next((s for s in segments if _UNIVERSITY_RE.search(s)), cleaned_line)
            uni = _strip_dates_and_parens(uni_seg)
            if uni and not _DEGREE_LINE_RE.search(uni):
                found["university_name"] = (uni, line)

        # 4. Graduation year
        if "graduation_year" not in found:
            range_match = _YEAR_RANGE_RE.search(line)
            if range_match:
                end_tok = range_match.group(2).strip()
                if re.fullmatch(r"(?:19|20)\d{2}", end_tok):
                    found["graduation_year"] = (end_tok, line)
            else:
                years = _SINGLE_YEAR_RE.findall(line)
                if years and (
                    _DEGREE_LINE_RE.search(line)
                    or _UNIVERSITY_RE.search(line)
                    or re.search(r"\b(?:graduat|class\s+of|passing|expected)\b", line, re.IGNORECASE)
                ):
                    found["graduation_year"] = (years[-1], line)

    return found


def extract_pending_facts_deterministic(
    raw_text: str,
    *,
    candidate_id: str,
    document_id: str,
    filename: str,
    doc_category: str = "other",
) -> list[CandidateFact]:
    """Zero-latency deterministic extractor for colon key-value docs, resumes, and academic docs."""
    text = (raw_text or "")[:50_000]
    facts: list[CandidateFact] = []
    seen_keys: set[str] = set()
    value_by_key: dict[str, str] = {}

    def _add_fact(
        fact_key: str,
        fact_label: str,
        fact_value: str,
        source_excerpt: str,
        confidence: float = 0.92,
    ) -> None:
        if len(facts) >= MAX_EXTRACTED_FACTS:
            return
        k = normalize_fact_key(fact_key)
        val = fact_value.strip()
        lbl = fact_label.strip()
        if not k or not val or not lbl or k in seen_keys:
            return
        if is_sensitive_fact(lbl, k, source_excerpt):
            return
        seen_keys.add(k)
        value_by_key[k] = val
        facts.append(
            CandidateFact(
                fact_id=f"fact_{uuid4().hex[:16]}",
                candidate_id=candidate_id,
                source_document_id=document_id,
                source_filename=filename,
                fact_key=k,
                fact_label=lbl[:160],
                fact_value=val[:500],
                source_excerpt=source_excerpt[:220],
                confidence=confidence,
                approval_status="pending_review",
            )
        )

    lines = text.splitlines()
    non_empty_lines = [ln.strip() for ln in lines if ln.strip()]

    # Pass 1: Explicit Key: Value lines (preserving existing Document Vault behavior)
    for raw_line in lines:
        if len(facts) >= MAX_EXTRACTED_FACTS:
            break
        line = raw_line.strip()
        if not line or line.startswith("#") or ":" not in line:
            continue
        if line.startswith(("-", "*", "•", "▪")):
            continue
        raw_label, raw_value = line.split(":", 1)
        raw_label = raw_label.strip()
        raw_value = raw_value.strip()
        if raw_label.lower() in {"http", "https", "mailto", "tel"}:
            continue
        if not (2 <= len(raw_label) <= 80 and 1 <= len(raw_value) <= 400):
            continue
        if len(raw_label.split()) > 7:
            continue
        if SENSITIVE_FACT_REGEX.search(raw_label):
            continue

        fact_key = ""
        fact_label = raw_label
        for rule_key, rule_label, pattern in KNOWN_FACT_RULES:
            if pattern.fullmatch(raw_label):
                fact_key = rule_key
                fact_label = rule_label
                break
        if not fact_key:
            fact_key = normalize_fact_key(raw_label)

        if (
            fact_key in {"linkedin_url", "github_url"}
            and not raw_value.lower().startswith("http")
            and ("linkedin.com" in raw_value.lower() or "github.com" in raw_value.lower())
        ):
            raw_value = f"https://{raw_value.lstrip('/')}"

        _add_fact(fact_key, fact_label, raw_value, line, confidence=0.92)

    is_resume_doc = doc_category == "resume" or bool(_RESUME_FILENAME_RE.search(filename))
    is_academic_doc = doc_category == "academic" or bool(_ACADEMIC_FILENAME_RE.search(filename))

    # Pass 2: Resume header name + First/Last Name split
    if is_resume_doc:
        if "full_name" not in seen_keys:
            top_name = _extract_top_resume_name(non_empty_lines)
            if top_name:
                _add_fact("full_name", "Full Name", top_name, top_name, confidence=0.94)

        full_name_val = value_by_key.get("full_name", "")
        if full_name_val:
            parts = full_name_val.split()
            if len(parts) >= 2:
                if "first_name" not in seen_keys:
                    _add_fact("first_name", "First Name", parts[0], full_name_val, confidence=0.94)
                if "last_name" not in seen_keys:
                    _add_fact(
                        "last_name",
                        "Last Name",
                        " ".join(parts[1:]),
                        full_name_val,
                        confidence=0.94,
                    )

    # Pass 3: Contact & Links without requiring colons
    for line in non_empty_lines:
        if is_sensitive_fact(line):
            continue
        if "email" not in seen_keys:
            em = _EMAIL_RE.search(line)
            if em:
                _add_fact("email", "Email Address", em.group(0), line, confidence=0.95)
        if "linkedin_url" not in seen_keys:
            li = _LINKEDIN_RE.search(line)
            if li:
                raw_li = li.group(0).rstrip(".,;)")
                url = raw_li if raw_li.lower().startswith("http") else f"https://{raw_li}"
                _add_fact("linkedin_url", "LinkedIn URL", url, line, confidence=0.95)
        if "github_url" not in seen_keys:
            gh = _GITHUB_RE.search(line)
            if gh:
                raw_gh = gh.group(0).rstrip(".,;)")
                url = raw_gh if raw_gh.lower().startswith("http") else f"https://{raw_gh}"
                _add_fact("github_url", "GitHub URL", url, line, confidence=0.95)
        if "portfolio_url" not in seen_keys:
            for url_match in _URL_RE.finditer(line):
                u = url_match.group(0).rstrip(".,;)")
                ul = u.lower()
                if not any(
                    host in ul
                    for host in ("linkedin.com", "github.com", "google.com", "dropbox.com")
                ):
                    _add_fact("portfolio_url", "Portfolio URL", u, line, confidence=0.88)
                    break
        if "phone_number" not in seen_keys:
            pm = _INTL_PHONE_RE.search(line) or _LABELED_PHONE_RE.search(line)
            if pm:
                phone_candidate = pm.group(1).strip()
                digits = re.sub(r"\D", "", phone_candidate)
                if 10 <= len(digits) <= 15:
                    _add_fact("phone_number", "Phone Number", phone_candidate, line, confidence=0.93)

    # Pass 4: Derive discipline if highest_degree came from a colon line
    if "highest_degree" in value_by_key and "discipline" not in seen_keys:
        derived_disc = _extract_discipline_from_degree(value_by_key["highest_degree"])
        if derived_disc:
            _add_fact(
                "discipline",
                "Discipline / Major",
                derived_disc,
                value_by_key["highest_degree"],
                confidence=0.91,
            )

    # Pass 5: Section-aware Work Experience & Education extraction
    sections: dict[str, list[str]] = {
        "work_experience": [],
        "education": [],
    }
    active_section: str | None = None
    for raw_line in lines:
        stripped = raw_line.strip()
        detected = _detect_section(stripped) if stripped else None
        if detected is not None:
            active_section = detected
            continue
        if active_section in sections and stripped:
            sections[active_section].append(stripped)

    if is_resume_doc or sections["work_experience"]:
        comp, title, excerpt = _parse_top_work_role(sections["work_experience"])
        if comp and "current_company" not in seen_keys:
            _add_fact("current_company", "Current Company", comp, excerpt, confidence=0.90)
        if title and "current_title" not in seen_keys:
            _add_fact("current_title", "Current Title", title, excerpt, confidence=0.90)

    edu_source_lines = sections["education"]
    if not edu_source_lines and (is_resume_doc or is_academic_doc):
        edu_source_lines = non_empty_lines

    if edu_source_lines:
        edu_facts = _parse_education_facts(edu_source_lines)
        edu_labels = {
            "university_name": "University / School",
            "highest_degree": "Highest Degree",
            "discipline": "Discipline / Major",
            "graduation_year": "Graduation Year",
            "undergraduate_cgpa": "Undergraduate CGPA / GPA",
        }
        for key, label in edu_labels.items():
            if key in edu_facts and key not in seen_keys:
                val, excerpt = edu_facts[key]
                _add_fact(key, label, val, excerpt, confidence=0.90)

    return facts


def _is_value_grounded_in_text(value: str, raw_text: str) -> bool:
    norm_val = re.sub(r"\s+", " ", value).strip().lower()
    norm_text = re.sub(r"\s+", " ", raw_text).strip().lower()
    if not norm_val or not norm_text:
        return False
    if norm_val in norm_text:
        return True
    tokens = [t for t in re.findall(r"[a-z0-9]+", norm_val) if len(t) >= 2]
    if not tokens:
        return False
    hits = sum(1 for t in tokens if t in norm_text)
    return (hits / len(tokens)) >= 0.8


async def _enrich_facts_with_gemini(
    raw_text: str,
    *,
    existing_keys: set[str],
    candidate_id: str,
    document_id: str,
    filename: str,
    doc_category: str,
) -> list[CandidateFact]:
    """Optional fast grounded Gemini enrichment pass when configured & non-test."""
    if os.environ.get("PYTEST_CURRENT_TEST"):
        return []

    settings = get_settings()
    if not settings.is_llm_configured or settings.llm_provider.strip().lower() != "gemini":
        return []

    excerpt_text = (raw_text or "").strip()[:12_000]
    if len(excerpt_text) < 40:
        return []

    system_prompt = (
        "Extract ONLY factual personal, career, or academic profile fields explicitly stated "
        "in <document_text>. Never invent or infer missing facts. NEVER extract passwords, OTPs, "
        "PINs, bank accounts, routing numbers, credit/debit cards, CVV, SSN, Aadhaar, PAN, "
        "passport numbers, or EEO demographics (race/gender/sex/ethnicity/veteran/disability). "
        "Use canonical snake_case keys when applicable: full_name, first_name, last_name, email, "
        "phone_number, city, state, country, pincode, nationality, work_authorization, "
        "linkedin_url, github_url, portfolio_url, current_company, current_title, "
        "university_name, highest_degree, discipline, graduation_year, undergraduate_cgpa, "
        "expected_ctc, notice_period_days, date_of_birth, work_mode_preference. "
        'Return strict JSON: {"facts":[{"fact_key":"...","fact_label":"...","fact_value":"...","source_excerpt":"..."}]}'
    )
    user_prompt = (
        f"Document category: {doc_category}\n"
        f"Filename: {filename}\n"
        f"<document_text>\n{excerpt_text}\n</document_text>"
    )

    url = (
        f"https://generativelanguage.googleapis.com/v1beta/models/"
        f"{settings.llm_model_id}:generateContent"
    )
    headers = {
        "Content-Type": "application/json",
        "x-goog-api-key": settings.gemini_api_key.strip(),
    }
    payload = {
        "systemInstruction": {"parts": [{"text": system_prompt}]},
        "contents": [{"role": "user", "parts": [{"text": user_prompt}]}],
        "generationConfig": {
            "temperature": 0.0,
            "responseMimeType": "application/json",
        },
    }

    try:
        async with httpx.AsyncClient(timeout=8.0) as client:
            resp = await client.post(url, headers=headers, json=payload)
            resp.raise_for_status()
            body = resp.json()
        candidates = body.get("candidates") or []
        if not candidates:
            return []
        parts = (candidates[0].get("content") or {}).get("parts") or []
        raw_json = "".join(str(p.get("text", "")) for p in parts if isinstance(p, dict))
        cleaned = _CODE_FENCE_RE.sub("", raw_json.strip()).strip()
        parsed: dict[str, Any] = json.loads(cleaned)
        raw_items = parsed.get("facts") if isinstance(parsed, dict) else []
        if not isinstance(raw_items, list):
            return []
    except (
        httpx.HTTPError,
        json.JSONDecodeError,
        ValueError,
        TypeError,
        KeyError,
        RuntimeError,
    ):
        return []

    enriched: list[CandidateFact] = []
    seen = set(existing_keys)
    for item in raw_items:
        if not isinstance(item, dict):
            continue
        raw_key = str(item.get("fact_key") or "").strip()
        raw_label = str(item.get("fact_label") or raw_key.replace("_", " ").title()).strip()
        raw_value = str(item.get("fact_value") or "").strip()
        raw_excerpt = str(item.get("source_excerpt") or f"{raw_label}: {raw_value}").strip()
        norm_key = normalize_fact_key(raw_key or raw_label)
        if not norm_key or norm_key in seen or not raw_value:
            continue
        if is_sensitive_fact(raw_label, norm_key, raw_excerpt):
            continue
        if not _is_value_grounded_in_text(raw_value, raw_text):
            continue
        seen.add(norm_key)
        enriched.append(
            CandidateFact(
                fact_id=f"fact_{uuid4().hex[:16]}",
                candidate_id=candidate_id,
                source_document_id=document_id,
                source_filename=filename,
                fact_key=norm_key,
                fact_label=raw_label[:160],
                fact_value=raw_value[:500],
                source_excerpt=raw_excerpt[:220],
                confidence=0.86,
                approval_status="pending_review",
            )
        )
    return enriched


async def extract_pending_facts_with_enrichment(
    raw_text: str,
    *,
    candidate_id: str,
    document_id: str,
    filename: str,
    doc_category: str = "other",
) -> list[CandidateFact]:
    """Run deterministic extraction first, then optionally merge grounded Gemini enrichment."""
    facts = extract_pending_facts_deterministic(
        raw_text,
        candidate_id=candidate_id,
        document_id=document_id,
        filename=filename,
        doc_category=doc_category,
    )
    if len(facts) >= MAX_EXTRACTED_FACTS:
        return facts

    existing_keys = {f.fact_key for f in facts}
    ai_facts = await _enrich_facts_with_gemini(
        raw_text,
        existing_keys=existing_keys,
        candidate_id=candidate_id,
        document_id=document_id,
        filename=filename,
        doc_category=doc_category,
    )
    for fact in ai_facts:
        if len(facts) >= MAX_EXTRACTED_FACTS:
            break
        facts.append(fact)

    return facts
