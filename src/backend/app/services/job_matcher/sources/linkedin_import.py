from __future__ import annotations

import csv
import hashlib
import io
import json
import re
from typing import Any, Literal
from urllib.parse import quote_plus

from app.services.job_matcher.normalizer import (
    canonicalize_url,
    infer_work_arrangement,
    normalize_and_deduplicate_jobs,
)
from app.services.job_matcher.schemas import JobRecord

MAX_LINKEDIN_IMPORT_BYTES = 2 * 1024 * 1024  # 2 MB hard safety bound
MAX_LINKEDIN_IMPORT_CHARS = 2_000_000
MAX_LINKEDIN_IMPORT_ROWS = 200

_TITLE_ALIASES: tuple[str, ...] = (
    "title",
    "jobtitle",
    "position",
    "positionname",
    "role",
    "roletitle",
)
_COMPANY_ALIASES: tuple[str, ...] = (
    "company",
    "companyname",
    "organization",
    "employer",
    "hiringorganization",
)
_LOCATION_ALIASES: tuple[str, ...] = (
    "location",
    "joblocation",
    "city",
    "formattedlocation",
)
_DESCRIPTION_ALIASES: tuple[str, ...] = (
    "description",
    "descriptiontext",
    "jdtext",
    "jobdescription",
    "summary",
)
_URL_ALIASES: tuple[str, ...] = (
    "joburl",
    "url",
    "link",
    "applyurl",
    "applicationurl",
    "joblink",
    "navigationurl",
)
_APPLY_URL_ALIASES: tuple[str, ...] = (
    "applyurl",
    "applicationurl",
)
_POSTED_ALIASES: tuple[str, ...] = (
    "postedat",
    "publishedat",
    "date",
    "postingdate",
    "posteddate",
    "listedat",
)
_SALARY_ALIASES: tuple[str, ...] = (
    "salary",
    "compensation",
    "salaryinfo",
    "pay",
)
_WORK_MODE_ALIASES: tuple[str, ...] = (
    "workplacetype",
    "workarrangement",
    "employmenttype",
    "workmode",
)
_ID_ALIASES: tuple[str, ...] = (
    "id",
    "jobid",
    "providerjobid",
)

_RECOGNIZED_HEADER_KEYS = frozenset(
    {
        *_TITLE_ALIASES,
        *_COMPANY_ALIASES,
        *_URL_ALIASES,
        *_DESCRIPTION_ALIASES,
    }
)


class LinkedInImportError(ValueError):
    """Structured error raised when an imported LinkedIn JSON/CSV payload is invalid or unsafe."""

    def __init__(self, code: str, message: str) -> None:
        super().__init__(message)
        self.code = code


def _norm_key(raw_key: Any) -> str:
    return re.sub(r"[^a-z0-9]+", "", str(raw_key or "").strip().lower())


def _format_salary_field(raw_salary: Any) -> str | None:
    if raw_salary is None:
        return None
    if isinstance(raw_salary, list):
        parts = [str(p).strip() for p in raw_salary if p not in (None, "") and str(p).strip()]
        return " - ".join(parts) if parts else None
    if isinstance(raw_salary, dict):
        s_min = raw_salary.get("min") or raw_salary.get("minSalary")
        s_max = raw_salary.get("max") or raw_salary.get("maxSalary")
        if s_min and s_max:
            return f"{s_min} - {s_max}"
        val = s_min or s_max or raw_salary.get("text")
        return str(val).strip() if val else None
    text = str(raw_salary).strip()
    return text or None


def _extract_string_field(norm_map: dict[str, Any], aliases: tuple[str, ...]) -> str:
    for alias in aliases:
        raw_val = norm_map.get(alias)
        if raw_val is None:
            continue
        if isinstance(raw_val, dict):
            nested = raw_val.get("name") or raw_val.get("title") or raw_val.get("text")
            if nested and str(nested).strip():
                return str(nested).strip()
            continue
        if isinstance(raw_val, (str, int, float)) and not isinstance(raw_val, bool):
            text = str(raw_val).strip()
            if text:
                return text
    return ""


def _parse_json_rows(cleaned_text: str) -> list[dict[str, Any]]:
    try:
        parsed = json.loads(cleaned_text)
    except json.JSONDecodeError as exc:
        raise LinkedInImportError(
            "INVALID_JSON_PAYLOAD",
            f"Invalid JSON format in imported file (line {exc.lineno}, column {exc.colno}).",
        ) from exc

    if isinstance(parsed, list):
        if not all(isinstance(item, dict) for item in parsed if item is not None):
            raise LinkedInImportError(
                "INVALID_JSON_SCHEMA",
                "JSON array must contain job objects.",
            )
        return [item for item in parsed if isinstance(item, dict)]

    if isinstance(parsed, dict):
        for key, value in parsed.items():
            if _norm_key(key) in {"jobs", "items", "data", "results", "records"} and isinstance(
                value, list
            ):
                return [item for item in value if isinstance(item, dict)]
        norm_single = {_norm_key(k): v for k, v in parsed.items()}
        if any(k in _RECOGNIZED_HEADER_KEYS for k in norm_single):
            return [parsed]

    raise LinkedInImportError(
        "INVALID_JSON_SCHEMA",
        "Expected a JSON array of job postings or an object containing a 'jobs' or 'items' array.",
    )


def _parse_csv_rows(cleaned_text: str) -> list[dict[str, Any]]:
    if "\x00" in cleaned_text:
        raise LinkedInImportError(
            "INVALID_CSV_PAYLOAD",
            "Binary or null-byte data cannot be imported as CSV.",
        )
    reader = csv.DictReader(io.StringIO(cleaned_text))
    fieldnames = [f for f in (reader.fieldnames or []) if f is not None and str(f).strip()]
    if not fieldnames:
        raise LinkedInImportError(
            "INVALID_CSV_HEADERS",
            "CSV input is missing a header row.",
        )

    normalized_headers = {_norm_key(h) for h in fieldnames}
    if not (normalized_headers & set(_TITLE_ALIASES)) and not (
        normalized_headers & set(_COMPANY_ALIASES)
    ):
        raise LinkedInImportError(
            "INVALID_CSV_HEADERS",
            "CSV header row must include recognizable Title or Company columns.",
        )

    rows: list[dict[str, Any]] = []
    try:
        for row in reader:
            if not isinstance(row, dict):
                continue
            cleaned_row = {
                str(k): v
                for k, v in row.items()
                if k is not None and str(k).strip()
            }
            if any(str(v or "").strip() for v in cleaned_row.values()):
                rows.append(cleaned_row)
    except csv.Error as exc:
        raise LinkedInImportError(
            "INVALID_CSV_PAYLOAD",
            f"Could not parse CSV rows: {exc}",
        ) from exc
    return rows


def parse_linkedin_jobs_payload(
    raw_text: str,
    file_format: Literal["auto", "json", "csv"] = "auto",
    max_rows: int = 200,
) -> tuple[list[JobRecord], list[str]]:
    """Parse offline LinkedIn/Apify/generic JSON or CSV job lists into normalized JobRecords."""
    if not isinstance(raw_text, str) or not raw_text.strip():
        raise LinkedInImportError(
            "EMPTY_IMPORT_PAYLOAD",
            "Provide non-empty JSON or CSV job postings to import.",
        )

    if (
        len(raw_text) > MAX_LINKEDIN_IMPORT_CHARS
        or len(raw_text.encode("utf-8")) > MAX_LINKEDIN_IMPORT_BYTES
    ):
        raise LinkedInImportError(
            "IMPORT_PAYLOAD_TOO_LARGE",
            "Imported job file exceeds the 2 MB safety limit.",
        )

    if file_format not in {"auto", "json", "csv"}:
        raise LinkedInImportError(
            "UNSUPPORTED_IMPORT_FORMAT",
            f"Unsupported import format '{file_format}'. Use 'auto', 'json', or 'csv'.",
        )

    cleaned = raw_text.lstrip("\ufeff").strip()
    if not cleaned:
        raise LinkedInImportError(
            "EMPTY_IMPORT_PAYLOAD",
            "Provide non-empty JSON or CSV job postings to import.",
        )

    effective_max_rows = max(1, min(int(max_rows), MAX_LINKEDIN_IMPORT_ROWS))
    resolved_format: Literal["json", "csv"]
    if file_format == "auto":
        resolved_format = "json" if cleaned[0] in {"[", "{"} else "csv"
    else:
        resolved_format = file_format

    raw_rows = (
        _parse_json_rows(cleaned)
        if resolved_format == "json"
        else _parse_csv_rows(cleaned)
    )

    warnings: list[str] = []
    if len(raw_rows) > effective_max_rows:
        warnings.append(
            f"Imported first {effective_max_rows} of {len(raw_rows)} rows (safety cap: {effective_max_rows} rows)."
        )
        raw_rows = raw_rows[:effective_max_rows]

    records: list[JobRecord] = []
    synthetic_url_count = 0

    for idx, row in enumerate(raw_rows):
        norm_map: dict[str, Any] = {}
        for k, v in row.items():
            nk = _norm_key(k)
            if nk and nk not in norm_map:
                norm_map[nk] = v

        raw_title = _extract_string_field(norm_map, _TITLE_ALIASES)
        raw_company = _extract_string_field(norm_map, _COMPANY_ALIASES)
        raw_url = _extract_string_field(norm_map, _URL_ALIASES)

        if not raw_title and not raw_company and not raw_url:
            continue

        title = raw_title or "Untitled Role"
        company = raw_company or "Unknown"
        location = _extract_string_field(norm_map, _LOCATION_ALIASES) or "Not specified"
        description = _extract_string_field(norm_map, _DESCRIPTION_ALIASES) or None
        posted_at = _extract_string_field(norm_map, _POSTED_ALIASES) or None
        work_mode_raw = _extract_string_field(norm_map, _WORK_MODE_ALIASES) or None

        salary_val = None
        for sal_alias in _SALARY_ALIASES:
            if sal_alias in norm_map:
                salary_val = _format_salary_field(norm_map.get(sal_alias))
                if salary_val:
                    break

        canonical_primary = canonicalize_url(raw_url)
        raw_apply = _extract_string_field(norm_map, _APPLY_URL_ALIASES)
        canonical_apply = canonicalize_url(raw_apply)

        if canonical_primary:
            job_url = canonical_primary
            application_url = canonical_apply or canonical_primary
        elif canonical_apply:
            job_url = canonical_apply
            application_url = canonical_apply
        else:
            query_blob = " ".join(f"{title} {company}".split()).strip()
            job_url = f"https://www.linkedin.com/jobs/search/?keywords={quote_plus(query_blob)}"
            application_url = job_url
            synthetic_url_count += 1

        raw_id = _extract_string_field(norm_map, _ID_ALIASES)
        if not raw_id:
            digest = hashlib.sha256(
                f"{company}|{title}|{location}|{job_url}|{idx}".encode("utf-8")
            ).hexdigest()[:12]
            raw_id = f"li_imp_{digest}"

        records.append(
            JobRecord(
                provider="linkedin_import",
                provider_job_id=raw_id,
                title=title,
                company=company,
                location=location,
                work_arrangement=infer_work_arrangement(work_mode_raw, location, title),
                salary=salary_val,
                posted_at=posted_at,
                job_url=job_url,
                application_url=application_url,
                description=description,
                source_metadata={"via": "LinkedIn (Imported)"},
            )
        )

    if synthetic_url_count > 0:
        warnings.append(
            f"Created synthetic LinkedIn job search links for {synthetic_url_count} row(s) missing direct URLs."
        )

    unique_jobs = normalize_and_deduplicate_jobs(records)
    return unique_jobs, warnings
