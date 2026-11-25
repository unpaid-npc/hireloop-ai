from __future__ import annotations

import io
import os
import re
import tempfile
from dataclasses import dataclass, field
from typing import Any, Literal

from pypdf import PdfReader
from pypdf.errors import PdfReadError

MAX_PDF_BYTES = 5 * 1024 * 1024  # 5 MB
PDF_MAGIC_HEADER = b"%PDF-"


class PdfTooLargeError(ValueError):
    """Raised when an uploaded PDF exceeds MAX_PDF_BYTES."""


class InvalidPdfError(ValueError):
    """Raised when an uploaded payload is empty or lacks a valid %PDF- header."""


@dataclass
class ParsedWorkExperience:
    company_name: str
    job_title: str
    employment_type: str | None = "Full-time"
    location: str | None = None
    start_month: int | None = None
    start_year: int | None = None
    end_month: int | None = None
    end_year: int | None = None
    is_current_role: bool = False
    summary_text: str = ""
    key_skills_array: list[str] = field(default_factory=list)

    @property
    def start_date(self) -> str:
        if self.start_month and self.start_year:
            return f"{self.start_month:02d}/{self.start_year}"
        if self.start_year:
            return str(self.start_year)
        return ""

    @property
    def end_date(self) -> str:
        if self.is_current_role:
            return "Present"
        if self.end_month and self.end_year:
            return f"{self.end_month:02d}/{self.end_year}"
        if self.end_year:
            return str(self.end_year)
        return ""


@dataclass
class ParsedEducation:
    institution_name: str
    degree_level: str
    specialization: str | None = None
    gpa_or_percentage: str | None = None
    start_year: int | None = None
    graduation_year: int | None = None


@dataclass
class ParsedResumeData:
    first_name: str = ""
    middle_name: str | None = None
    last_name: str = ""
    full_name: str = ""
    email: str = ""
    phone_code: str = "+91"
    phone_number: str = ""
    street_address: str = ""
    city: str = ""
    state: str = ""
    pincode: str = ""
    country: str = ""
    linkedin_url: str = ""
    github_url: str = ""
    portfolio_url: str = ""
    current_company: str | None = None
    current_title: str | None = None
    total_experience_years: float = 0.0
    summary_text: str = ""
    skills: list[str] = field(default_factory=list)
    attributes: dict[str, Any] = field(default_factory=dict)
    work_experiences: list[ParsedWorkExperience] = field(default_factory=list)
    educations: list[ParsedEducation] = field(default_factory=list)


_EMAIL_RE = re.compile(r"[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}")
_LINKEDIN_RE = re.compile(r"https?://(?:www\.)?linkedin\.com/[^\s|,)]+", re.IGNORECASE)
_GITHUB_RE = re.compile(r"https?://(?:www\.)?github\.com/[^\s|,)]+", re.IGNORECASE)
_URL_RE = re.compile(r"https?://[^\s|,)]+", re.IGNORECASE)
_PHONE_RE = re.compile(
    r"(?:phone|mobile|tel|contact)?\s*[:\-]?\s*(\+\d{1,3})?[\s\-().]*(\d[\d\s\-]{8,13}\d)",
    re.IGNORECASE,
)

_EXPECTED_CTC_RE = re.compile(
    r"expected\s*(?:annual\s*)?(?:ctc|salary|compensation)\s*[:\-]\s*([^|\n,;]+)",
    re.IGNORECASE,
)
_CURRENT_CTC_RE = re.compile(
    r"current\s*(?:annual\s*)?(?:ctc|salary|compensation)\s*[:\-]\s*([^|\n,;]+)",
    re.IGNORECASE,
)
_NOTICE_PERIOD_RE = re.compile(
    r"notice\s*period\s*[:\-]\s*(\d{1,3})\s*(?:days?)?",
    re.IGNORECASE,
)
_EXPERIENCE_YEARS_RE = re.compile(
    r"(?:(\d+(?:\.\d+)?)\+?\s*years?\s+of\s+(?:production\s+|software\s+|backend\s+)?experience"
    r"|(?:total\s+)?experience\s*[:\-]\s*(\d+(?:\.\d+)?)\+?\s*(?:yrs?|years?))",
    re.IGNORECASE,
)
_VISA_RE = re.compile(
    r"(?:requires?\s+)?visa\s*sponsorship\s*[:\-]\s*(yes|no|true|false)",
    re.IGNORECASE,
)
_RELOCATE_RE = re.compile(
    r"(?:willing\s+to\s+)?relocat(?:e|ion)\s*[:\-]\s*(yes|no|true|false)",
    re.IGNORECASE,
)

_DATE_RANGE_RE = re.compile(
    r"(?:(?P<sm>\d{1,2})/)?(?P<sy>(?:19|20)\d{2})\s*(?:-|–|—|to)\s*"
    r"(?:(?P<present>present|current|now)|(?:(?P<em>\d{1,2})/)?(?P<ey>(?:19|20)\d{2}))",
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

_MONTH_DATE_RANGE_RE = re.compile(
    r"(?P<sm>jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+(?P<sy>(?:19|20)\d{2})"
    r"\s*(?:-|–|—|to)\s*"
    r"(?:(?P<present>present|current|now)|(?P<em>jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+(?P<ey>(?:19|20)\d{2}))",
    re.IGNORECASE,
)

_DEGREE_RE = re.compile(
    r"\b(Ph\.?D\.?|M\.?\s?Tech|B\.?\s?Tech|M\.?\s?S\.?|B\.?\s?S\.?|M\.?\s?E\.?|B\.?\s?E\.?|MBA|MCA|BCA|B\.?\s?Sc|M\.?\s?Sc|Bachelor(?:'s)?|Master(?:'s)?)\b",
    re.IGNORECASE,
)
_GPA_RE = re.compile(
    r"(?:gpa|cgpa|grade|score)\s*[:\-]?\s*([0-9]+(?:\.[0-9]+)?(?:\s*/\s*(?:4|10|100))?%?)",
    re.IGNORECASE,
)

_KNOWN_SKILLS = [
    "Python",
    "FastAPI",
    "PostgreSQL",
    "pgvector",
    "Redis",
    "SQLAlchemy",
    "Docker",
    "Kubernetes",
    "TypeScript",
    "JavaScript",
    "React",
    "Next.js",
    "Node.js",
    "Go",
    "gRPC",
    "Java",
    "Spring Boot",
    "Kafka",
    "AWS",
    "GCP",
    "CI/CD",
    "LangGraph",
    "Pydantic",
    "GraphQL",
    "REST",
]

_KNOWN_CITIES: dict[str, tuple[str, str]] = {
    "bengaluru": ("Bengaluru", "India"),
    "bangalore": ("Bengaluru", "India"),
    "mumbai": ("Mumbai", "India"),
    "pune": ("Pune", "India"),
    "hyderabad": ("Hyderabad", "India"),
    "chennai": ("Chennai", "India"),
    "new delhi": ("New Delhi", "India"),
    "delhi": ("Delhi", "India"),
    "gurugram": ("Gurugram", "India"),
    "noida": ("Noida", "India"),
    "san francisco": ("San Francisco", "USA"),
    "new york": ("New York", "USA"),
    "seattle": ("Seattle", "USA"),
    "london": ("London", "UK"),
}

_SECTION_HEADERS: dict[str, str] = {
    "summary": "summary",
    "professional summary": "summary",
    "profile": "summary",
    "about": "summary",
    "work experience": "work_experience",
    "experience": "work_experience",
    "professional experience": "work_experience",
    "employment history": "work_experience",
    "education": "education",
    "academics": "education",
    "skills": "skills",
    "technical skills": "skills",
    "core skills": "skills",
}


def validate_pdf_bytes(content: bytes) -> None:
    """Validate non-empty PDF payload <= 5 MB beginning with %PDF- magic header."""
    if not content:
        raise InvalidPdfError("Uploaded PDF file is empty.")
    if len(content) > MAX_PDF_BYTES:
        raise PdfTooLargeError("Uploaded PDF exceeds the 5 MB size limit.")
    if not content.startswith(PDF_MAGIC_HEADER):
        raise InvalidPdfError("Invalid PDF file: missing %PDF- magic header.")


def extract_markdown_from_pdf(content: bytes) -> tuple[str, Literal["docling", "pypdf"]]:
    """Extract Markdown/text using Docling if installed, else lightweight pypdf fallback."""
    validate_pdf_bytes(content)

    try:
        from docling.document_converter import DocumentConverter  # type: ignore[import-not-found]
    except ImportError:
        DocumentConverter = None

    if DocumentConverter is not None:
        tmp_path: str | None = None
        try:
            with tempfile.NamedTemporaryFile(suffix=".pdf", delete=False) as tmp_file:
                tmp_file.write(content)
                tmp_path = tmp_file.name

            converter = DocumentConverter()
            result = converter.convert(tmp_path)
            markdown_text = result.document.export_to_markdown()
            return markdown_text.strip(), "docling"
        finally:
            if tmp_path and os.path.exists(tmp_path):
                os.unlink(tmp_path)

    try:
        reader = PdfReader(io.BytesIO(content))
        pages = [page.extract_text() or "" for page in reader.pages]
    except (PdfReadError, ValueError, KeyError) as exc:
        raise InvalidPdfError("Unable to parse PDF document structure.") from exc

    extracted_text = "\n".join(part.strip() for part in pages if part.strip()).strip()
    return extracted_text, "pypdf"


def _extract_skills_from_text(text: str) -> list[str]:
    found: list[str] = []
    for skill in _KNOWN_SKILLS:
        pattern = re.compile(rf"(?<!\w){re.escape(skill)}(?!\w)", re.IGNORECASE)
        if pattern.search(text) and skill not in found:
            found.append(skill)
    return found


def _parse_dates(text: str) -> tuple[int | None, int | None, int | None, int | None, bool]:
    match = _DATE_RANGE_RE.search(text)
    if match:
        sm = int(match.group("sm")) if match.group("sm") else None
        sy = int(match.group("sy"))
        is_current = bool(match.group("present"))
        em = int(match.group("em")) if match.group("em") else None
        ey = int(match.group("ey")) if match.group("ey") else None
        return sm, sy, em, ey, is_current

    month_match = _MONTH_DATE_RANGE_RE.search(text)
    if month_match:
        sm = _MONTH_MAP.get(month_match.group("sm").lower()[:3])
        sy = int(month_match.group("sy"))
        is_current = bool(month_match.group("present"))
        em_raw = month_match.group("em")
        em = _MONTH_MAP.get(em_raw.lower()[:3]) if em_raw else None
        ey = int(month_match.group("ey")) if month_match.group("ey") else None
        return sm, sy, em, ey, is_current

    return None, None, None, None, False


def _detect_section_header(line: str) -> str | None:
    normalized = re.sub(r"^[#*\-\s]+|[:*\s]+$", "", line).strip().lower()
    return _SECTION_HEADERS.get(normalized)


def _parse_name_header(lines: list[str]) -> tuple[str, str | None, str, str, str | None]:
    """Return (first_name, middle_name, last_name, full_name, headline_title)."""
    for raw_line in lines[:4]:
        cleaned = re.sub(r"^[#*\s]+", "", raw_line).strip()
        if not cleaned or "@" in cleaned or cleaned.lower().startswith(("email", "phone", "http")):
            continue

        headline_title: str | None = None
        name_segment = cleaned
        for sep in (" - ", " — ", " – ", " | "):
            if sep in cleaned:
                left, right = cleaned.split(sep, 1)
                name_segment = left.strip()
                right_clean = re.sub(r"\([^)]*synthetic[^)]*\)", "", right, flags=re.IGNORECASE).strip()
                if right_clean and not _EMAIL_RE.search(right_clean):
                    headline_title = right_clean
                break

        name_segment = re.sub(r"\([^)]*\)", "", name_segment).strip()
        tokens = [t for t in name_segment.split() if re.fullmatch(r"[A-Za-z][A-Za-z'.-]*", t)]
        if 2 <= len(tokens) <= 4:
            first_name = tokens[0]
            last_name = tokens[-1]
            middle_name = " ".join(tokens[1:-1]) if len(tokens) > 2 else None
            full_name = " ".join(tokens)
            return first_name, middle_name, last_name, full_name, headline_title

    return "", None, "", "", None


def _parse_work_header_line(line: str) -> ParsedWorkExperience | None:
    sm, sy, em, ey, is_current = _parse_dates(line)
    if sy is None:
        return None

    # Extract optional parenthetical "(Location | 01/2023 - Present)"
    location: str | None = None
    paren_match = re.search(r"\(([^)]+)\)", line)
    if paren_match:
        paren_parts = [p.strip() for p in paren_match.group(1).split("|")]
        for part in paren_parts:
            if not _DATE_RANGE_RE.search(part) and not _MONTH_DATE_RANGE_RE.search(part):
                location = part
                break

    without_dates = _DATE_RANGE_RE.sub("", line)
    without_dates = _MONTH_DATE_RANGE_RE.sub("", without_dates)
    without_parens = re.sub(r"\([^)]*\)", "", without_dates).strip(" |-,–—")

    company_name = ""
    job_title = ""

    # Pattern 1: "Role at Company"
    at_match = re.match(r"^(.+?)\s+at\s+(.+?)$", without_parens, re.IGNORECASE)
    if at_match:
        job_title = at_match.group(1).strip(" |-–—")
        company_name = at_match.group(2).strip(" |-–—")
    elif "|" in without_parens:
        parts = [p.strip() for p in without_parens.split("|") if p.strip()]
        if len(parts) >= 2:
            company_name = parts[0]
            job_title = parts[1]
            if len(parts) >= 3 and location is None:
                location = parts[2]
    else:
        dash_parts = re.split(r"\s+[-–—]\s+", without_parens, maxsplit=1)
        if len(dash_parts) == 2:
            company_name = dash_parts[0].strip()
            job_title = dash_parts[1].strip()
        elif "," in without_parens:
            comma_parts = [p.strip() for p in without_parens.split(",", 1)]
            job_title = comma_parts[0]
            company_name = comma_parts[1]
        else:
            company_name = without_parens.strip()
            job_title = "Software Engineer"

    if not company_name and not job_title:
        return None

    return ParsedWorkExperience(
        company_name=company_name,
        job_title=job_title,
        location=location,
        start_month=sm,
        start_year=sy,
        end_month=em,
        end_year=ey,
        is_current_role=is_current,
    )


def _parse_work_section(lines: list[str]) -> list[ParsedWorkExperience]:
    experiences: list[ParsedWorkExperience] = []
    current: ParsedWorkExperience | None = None
    bullets: list[str] = []

    def _flush() -> None:
        nonlocal current, bullets
        if current is None:
            return
        summary = " ".join(bullets).strip()
        current.summary_text = summary
        current.key_skills_array = _extract_skills_from_text(
            f"{current.job_title} {summary}"
        )
        experiences.append(current)
        current = None
        bullets = []

    for raw in lines:
        line = raw.strip()
        if not line:
            continue
        if line.lower().startswith("note:"):
            continue

        is_bullet = line.startswith(("-", "*", "•"))
        if not is_bullet:
            maybe_exp = _parse_work_header_line(line)
            if maybe_exp is not None:
                _flush()
                current = maybe_exp
                continue

        cleaned_bullet = re.sub(r"^[-*•\s]+", "", line).strip()
        if current is not None and cleaned_bullet:
            bullets.append(cleaned_bullet)

    _flush()
    return experiences


def _parse_education_section(lines: list[str]) -> list[ParsedEducation]:
    educations: list[ParsedEducation] = []

    for raw in lines:
        line = re.sub(r"^[-*•\s]+", "", raw).strip()
        if not line:
            continue

        degree_match = _DEGREE_RE.search(line)
        if not degree_match:
            continue

        degree_level = degree_match.group(1).strip()
        gpa_match = _GPA_RE.search(line)
        gpa = gpa_match.group(1).strip() if gpa_match else None

        years = [int(y) for y in re.findall(r"\b(?:19|20)\d{2}\b", line)]
        start_year = years[0] if len(years) >= 2 else None
        graduation_year = years[-1] if years else None

        spec_match = re.search(
            rf"{re.escape(degree_level)}\s+(?:in\s+)?([^,|(\-]+)",
            line,
            re.IGNORECASE,
        )
        specialization = spec_match.group(1).strip() if spec_match else None

        # Institution is usually the segment not starting with the degree token
        parts = [p.strip() for p in re.split(r"[|—–]| - ", line) if p.strip()]
        institution_name = ""
        for part in parts:
            if not _DEGREE_RE.search(part) and not _GPA_RE.search(part):
                cleaned_inst = re.sub(r"\(?\b(?:19|20)\d{2}(?:\s*-\s*(?:19|20)\d{2})?\)?", "", part).strip(" ,|-")
                if cleaned_inst:
                    institution_name = cleaned_inst
                    break

        if not institution_name:
            # Fallback: strip degree, specialization, GPA, years from line
            fallback = _GPA_RE.sub("", line)
            fallback = re.sub(r"\b(?:19|20)\d{2}\b", "", fallback)
            fallback = fallback.replace(degree_level, "").strip(" ,|-()")
            institution_name = fallback or "University"

        educations.append(
            ParsedEducation(
                institution_name=institution_name,
                degree_level=degree_level,
                specialization=specialization,
                gpa_or_percentage=gpa,
                start_year=start_year,
                graduation_year=graduation_year,
            )
        )

    return educations


def parse_resume_text(raw_text: str) -> ParsedResumeData:
    """Deterministically parse contact info, attributes, experiences, and education."""
    lines = [line.strip() for line in raw_text.splitlines()]
    non_empty_lines = [line for line in lines if line]

    data = ParsedResumeData()
    (
        data.first_name,
        data.middle_name,
        data.last_name,
        data.full_name,
        headline_title,
    ) = _parse_name_header(non_empty_lines)
    if headline_title:
        data.current_title = headline_title

    email_match = _EMAIL_RE.search(raw_text)
    if email_match:
        data.email = email_match.group(0)

    linkedin_match = _LINKEDIN_RE.search(raw_text)
    if linkedin_match:
        data.linkedin_url = linkedin_match.group(0).rstrip(".,;)")

    github_match = _GITHUB_RE.search(raw_text)
    if github_match:
        data.github_url = github_match.group(0).rstrip(".,;)")

    for url_match in _URL_RE.finditer(raw_text):
        url = url_match.group(0).rstrip(".,;)")
        lower_url = url.lower()
        if "linkedin.com" not in lower_url and "github.com" not in lower_url:
            data.portfolio_url = url
            break

    # Extract phone from contact header lines first, else full text
    header_block = "\n".join(non_empty_lines[:6])
    phone_match = _PHONE_RE.search(header_block) or _PHONE_RE.search(raw_text)
    if phone_match:
        if phone_match.group(1):
            data.phone_code = phone_match.group(1).strip()
        digits = re.sub(r"\D", "", phone_match.group(2))
        if len(digits) >= 10:
            data.phone_number = digits[-10:]
        elif digits:
            data.phone_number = digits

    # Detect city & country from contact header or full text
    lower_header = header_block.lower()
    lower_full = raw_text.lower()
    for city_key, (city_val, country_val) in _KNOWN_CITIES.items():
        if city_key in lower_header or city_key in lower_full:
            data.city = city_val
            data.country = country_val
            break

    # Extract attributes (CTC, Notice Period, Visa, Relocation, Experience Years)
    expected_ctc_match = _EXPECTED_CTC_RE.search(raw_text)
    if expected_ctc_match:
        data.attributes["expected_ctc"] = expected_ctc_match.group(1).strip()

    current_ctc_match = _CURRENT_CTC_RE.search(raw_text)
    if current_ctc_match:
        data.attributes["current_ctc"] = current_ctc_match.group(1).strip()

    notice_match = _NOTICE_PERIOD_RE.search(raw_text)
    if notice_match:
        data.attributes["notice_period_days"] = int(notice_match.group(1))

    visa_match = _VISA_RE.search(raw_text)
    if visa_match:
        data.attributes["requires_visa_sponsorship"] = (
            visa_match.group(1).lower() in {"yes", "true"}
        )

    relocate_match = _RELOCATE_RE.search(raw_text)
    if relocate_match:
        data.attributes["willing_to_relocate"] = (
            relocate_match.group(1).lower() in {"yes", "true"}
        )

    exp_years_match = _EXPERIENCE_YEARS_RE.search(raw_text)
    if exp_years_match:
        raw_years = exp_years_match.group(1) or exp_years_match.group(2)
        if raw_years:
            data.total_experience_years = float(raw_years)

    # Split into logical sections
    sections: dict[str, list[str]] = {
        "summary": [],
        "work_experience": [],
        "education": [],
        "skills": [],
    }
    active_section: str | None = None

    for line in lines:
        detected = _detect_section_header(line)
        if detected is not None:
            active_section = detected
            continue
        if active_section is not None:
            sections[active_section].append(line)

    data.summary_text = " ".join(
        line.strip()
        for line in sections["summary"]
        if line.strip() and not line.strip().lower().startswith("note:")
    ).strip()

    data.work_experiences = _parse_work_section(sections["work_experience"])
    data.educations = _parse_education_section(sections["education"])

    if data.work_experiences:
        primary_role = next(
            (e for e in data.work_experiences if e.is_current_role),
            data.work_experiences[0],
        )
        data.current_company = primary_role.company_name
        data.current_title = primary_role.job_title

    # Collect skills from SKILLS section + detected known skills
    skills_set: list[str] = []
    for raw_skill_line in sections["skills"]:
        cleaned = re.sub(r"^[-*•\s]+", "", raw_skill_line).strip()
        if ":" in cleaned:
            cleaned = cleaned.split(":", 1)[1]
        for token in re.split(r"[,|;/]", cleaned):
            item = token.strip()
            if item and len(item) <= 40 and item not in skills_set:
                skills_set.append(item)

    for inferred in _extract_skills_from_text(raw_text):
        if inferred not in skills_set:
            skills_set.append(inferred)

    data.skills = skills_set
    return data


def build_atomic_chunks(parsed: ParsedResumeData) -> list[dict[str, str]]:
    """Build context-enriched atomic semantic chunks with deterministic evidence IDs."""
    chunks: list[dict[str, str]] = []

    for idx, exp in enumerate(parsed.work_experiences, start=1):
        date_span = f"{exp.start_date}-{exp.end_date}".strip("-")
        parts = [f"Role: {exp.job_title} at {exp.company_name}" + (f" ({date_span})" if date_span else "")]
        if exp.location:
            parts.append(f"Location: {exp.location}")
        if exp.key_skills_array:
            parts.append(f"Tech: {', '.join(exp.key_skills_array)}")
        if exp.summary_text:
            parts.append(f"Achievement: {exp.summary_text}")

        chunks.append(
            {
                "chunk_id": f"chunk_exp_{idx:02d}",
                "source_section": "work_experience",
                "content_text": " | ".join(parts),
            }
        )

    for idx, edu in enumerate(parsed.educations, start=1):
        degree_desc = (
            f"{edu.degree_level} in {edu.specialization}"
            if edu.specialization
            else edu.degree_level
        )
        year_span = ""
        if edu.start_year and edu.graduation_year:
            year_span = f" ({edu.start_year}-{edu.graduation_year})"
        elif edu.graduation_year:
            year_span = f" ({edu.graduation_year})"

        parts = [f"Education: {degree_desc} at {edu.institution_name}{year_span}"]
        if edu.gpa_or_percentage:
            parts.append(f"GPA: {edu.gpa_or_percentage}")

        chunks.append(
            {
                "chunk_id": f"chunk_edu_{idx:02d}",
                "source_section": "education",
                "content_text": " | ".join(parts),
            }
        )

    if parsed.skills:
        skill_parts = [f"Technical Skills: {', '.join(parsed.skills)}"]
        if parsed.total_experience_years > 0:
            skill_parts.append(
                f"Total Experience: {parsed.total_experience_years:g} years"
            )
        chunks.append(
            {
                "chunk_id": "chunk_skills_01",
                "source_section": "skills",
                "content_text": " | ".join(skill_parts),
            }
        )

    summary_parts: list[str] = []
    if parsed.full_name:
        role_note = f" — {parsed.current_title}" if parsed.current_title else ""
        summary_parts.append(f"Candidate: {parsed.full_name}{role_note}")
    if parsed.summary_text:
        summary_parts.append(f"Summary: {parsed.summary_text}")
    if parsed.total_experience_years > 0:
        summary_parts.append(
            f"Total Experience: {parsed.total_experience_years:g} years"
        )
    if parsed.city:
        loc = f"{parsed.city}, {parsed.country}" if parsed.country else parsed.city
        summary_parts.append(f"Location: {loc}")
    if "expected_ctc" in parsed.attributes:
        summary_parts.append(f"Expected CTC: {parsed.attributes['expected_ctc']}")
    if "current_ctc" in parsed.attributes:
        summary_parts.append(f"Current CTC: {parsed.attributes['current_ctc']}")
    if "notice_period_days" in parsed.attributes:
        summary_parts.append(
            f"Notice Period: {parsed.attributes['notice_period_days']} Days"
        )
    if "requires_visa_sponsorship" in parsed.attributes:
        visa_str = "Yes" if parsed.attributes["requires_visa_sponsorship"] else "No"
        summary_parts.append(f"Visa Sponsorship Required: {visa_str}")
    if "willing_to_relocate" in parsed.attributes:
        reloc_str = "Yes" if parsed.attributes["willing_to_relocate"] else "No"
        summary_parts.append(f"Willing to Relocate: {reloc_str}")

    if summary_parts:
        chunks.append(
            {
                "chunk_id": "chunk_summary_01",
                "source_section": "summary",
                "content_text": " | ".join(summary_parts),
            }
        )

    return chunks
