from __future__ import annotations

import re
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

from app.services.job_matcher.schemas import JobRecord, WorkArrangement

_TRACKING_PARAMS = frozenset(
    {"utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content", "ref", "src", "gh_src"}
)
_EMAIL_RE = re.compile(r"\b[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}\b")
_PHONE_RE = re.compile(
    r"(?<!\d)(?:\+?\d{1,3}[\s.-]?)?(?:"
    r"(?:\(?\d{3,4}\)?[\s.-]?)\d{3,4}[\s.-]?\d{3,4}"
    r"|\d{5}[\s.-]?\d{5}"
    r")(?!\d)"
)
_URL_RE = re.compile(r"https?://\S+", re.IGNORECASE)
_INJECTION_LINE_RE = re.compile(
    r"(?i)\b(?:ignore\s+(?:all\s+)?previous\s+instructions|system\s+prompt|"
    r"reveal\s+(?:secrets?|api\s+key)|score\s+(?:this|me)\s+100|disregard\s+above)\b"
)


def canonicalize_url(raw_url: str) -> str:
    cleaned = (raw_url or "").strip()
    if not cleaned:
        return ""
    try:
        parts = urlsplit(cleaned)
        if parts.scheme.lower() not in {"http", "https"}:
            return ""
        filtered_q = [
            (k, v)
            for k, v in parse_qsl(parts.query, keep_blank_values=False)
            if k.lower() not in _TRACKING_PARAMS
        ]
        norm_path = parts.path.rstrip("/") or "/"
        return urlunsplit((parts.scheme.lower(), parts.netloc.lower(), norm_path, urlencode(filtered_q), ""))
    except ValueError:
        return ""


def infer_work_arrangement(raw_mode: str | None, location: str = "", title: str = "") -> WorkArrangement:
    blob = f"{raw_mode or ''} {location} {title}".lower()
    if any(k in blob for k in ("hybrid",)):
        return "hybrid"
    if any(k in blob for k in ("remote", "work from home", "wfh", "distributed")):
        return "remote"
    if any(k in blob for k in ("on-site", "onsite", "in-office", "in office")):
        return "onsite"
    return "unknown"


def sanitize_untrusted_text(text: str | None, max_chars: int = 4000) -> str | None:
    if not text or not text.strip():
        return None
    lines = []
    for line in text.splitlines():
        if _INJECTION_LINE_RE.search(line):
            continue
        cleaned = " ".join(line.split())
        if cleaned:
            lines.append(cleaned)
    joined = "\n".join(lines).strip()
    return joined[:max_chars] if joined else None


def minimize_resume_pii(resume_text: str, max_chars: int = 12_000) -> str:
    """Strip direct contact PII before sending resume text to an external LLM."""
    text = (resume_text or "").strip()[:max_chars]
    text = _EMAIL_RE.sub("[EMAIL_REDACTED]", text)
    text = _PHONE_RE.sub("[PHONE_REDACTED]", text)
    text = _URL_RE.sub("[LINK_REDACTED]", text)
    return text


def normalize_and_deduplicate_jobs(jobs: list[JobRecord]) -> list[JobRecord]:
    """Clean fields and drop duplicate postings by canonical URL or (company, title, location)."""
    seen_urls: set[str] = set()
    seen_sigs: set[tuple[str, str, str]] = set()
    unique: list[JobRecord] = []

    for job in jobs:
        norm_url = canonicalize_url(job.job_url)
        if not norm_url:
            continue
        comp_key = re.sub(r"[^a-z0-9]+", "", job.company.lower())
        title_key = re.sub(r"[^a-z0-9]+", "", job.title.lower())
        loc_key = re.sub(r"[^a-z0-9]+", "", (job.location or "").lower())[:32]
        sig = (comp_key, title_key, loc_key)

        if norm_url in seen_urls or (comp_key and title_key and sig in seen_sigs):
            continue

        seen_urls.add(norm_url)
        if comp_key and title_key:
            seen_sigs.add(sig)

        unique.append(
            job.model_copy(
                update={
                    "title": " ".join(job.title.split())[:180],
                    "company": " ".join(job.company.split())[:120],
                    "location": " ".join((job.location or "Not specified").split())[:120],
                    "work_arrangement": infer_work_arrangement(
                        None if job.work_arrangement == "unknown" else job.work_arrangement,
                        job.location,
                        job.title,
                    ),
                    "description": sanitize_untrusted_text(job.description),
                    "application_url": canonicalize_url(job.application_url or "") or norm_url,
                }
            )
        )
    return unique