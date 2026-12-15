from __future__ import annotations

import io
import re
from pathlib import Path
from urllib.parse import urlsplit

from openpyxl import Workbook
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.utils import get_column_letter

from app.services.job_matcher.evaluation.status_classifier import classify_review_status
from app.services.job_matcher.schemas import JobMatchResult, JobRecord, MatchRunResponse

_FORMULA_PREFIXES = ("=", "+", "-", "@", "\t", "\r")
_HEADERS = [
    ("Grade", 18),
    ("Match Score", 13),
    ("Meets Threshold", 16),
    ("Job Title", 30),
    ("Company", 20),
    ("Location", 22),
    ("Work Arrangement", 16),
    ("Salary", 20),
    ("Posting Date", 14),
    ("Why It Matches", 42),
    ("Relevant Strengths", 36),
    ("Missing / Uncertain", 36),
    ("Constraint Flags", 28),
    ("Application Link", 24),
    ("Source", 22),
    ("Review Status", 16),
    ("Source Portal", 18),
]

_HEADER_FILL = PatternFill("solid", fgColor="1F2937")
_HEADER_FONT = Font(color="FFFFFF", bold=True, size=10)
_LINK_FONT = Font(color="1D4ED8", underline="single", size=10)
_FILL_HIGH = PatternFill("solid", fgColor="DCFCE7")  # >= 80 / Shortlist
_FILL_MID = PatternFill("solid", fgColor="FEF9C3")   # 60-79 / Needs Review
_FILL_LOW = PatternFill("solid", fgColor="F3F4F6")   # < 60

_PORTAL_MARKERS: tuple[tuple[tuple[str, ...], str], ...] = (
    (("linkedin", "apify_linkedin", "linkedin_import"), "LinkedIn"),
    (("naukri",), "Naukri"),
    (("indeed",), "Indeed"),
    (("internshala",), "Internshala"),
    (("unstop",), "Unstop"),
    (("wellfound", "angel.co"), "Wellfound"),
    (("instahyre",), "Instahyre"),
    (("foundit", "monsterindia"), "Foundit"),
    (("cutshort",), "Cutshort"),
    (("hirist",), "Hirist"),
    (("myinternships",), "MyInternships"),
    (("greenhouse",), "Greenhouse"),
    (("lever.co", ":lever"), "Lever"),
    (("smartrecruiters",), "SmartRecruiters"),
    (("ashby",), "Ashby"),
    (("atlassian",), "Atlassian"),
    (("workable",), "Workable"),
    (("myworkdayjobs", "workday"), "Workday"),
    (("adzuna",), "Adzuna"),
    (("theirstack",), "TheirStack"),
)


def escape_excel_cell(value: str | None) -> str:
    """Neutralize spreadsheet formula injection (=, +, -, @) on untrusted JD/ATS text."""
    text = str(value or "").strip()
    if text and text[0] in _FORMULA_PREFIXES:
        return f"'{text}"
    return text


def _safe_http_url(url: str | None) -> str | None:
    if not url:
        return None
    parts = urlsplit(url.strip())
    return url.strip() if parts.scheme.lower() in {"http", "https"} and parts.netloc else None


def resolve_source_portal(job: JobRecord) -> str:
    """Derive a clean human-readable portal label from via metadata, apply URL, or provider."""
    raw_via = str((job.source_metadata or {}).get("via") or "").strip()
    raw_url = f"{job.application_url or ''} {job.job_url or ''}".lower()
    raw_provider = (job.provider or "").strip().lower()
    combined = f"{raw_via.lower()} {raw_url} {raw_provider}"

    for markers, label in _PORTAL_MARKERS:
        if any(marker in combined for marker in markers):
            return label

    if raw_via:
        cleaned_via = re.sub(r"^via\s+", "", raw_via, flags=re.IGNORECASE)
        cleaned_via = re.sub(r"\s*\(apify\)\s*", "", cleaned_via, flags=re.IGNORECASE)
        cleaned_via = re.sub(r"\.com$", "", cleaned_via, flags=re.IGNORECASE).strip()
        if cleaned_via:
            return cleaned_via

    if raw_provider == "serpapi_google_jobs":
        return "Google Jobs"
    if raw_provider.startswith("career_engine:"):
        ats_name = raw_provider.removeprefix("career_engine:").strip()
        return ats_name.capitalize() if ats_name else "Company Careers"
    return "Direct / Other"


def _write_results_sheet(ws, rows: list[JobMatchResult], *, min_score: int | None = None) -> None:
    ws.freeze_panes = "A2"
    ws.auto_filter.ref = f"A1:{get_column_letter(len(_HEADERS))}{max(1, len(rows) + 1)}"

    for col_idx, (title, width) in enumerate(_HEADERS, start=1):
        cell = ws.cell(row=1, column=col_idx, value=title)
        cell.fill = _HEADER_FILL
        cell.font = _HEADER_FONT
        cell.alignment = Alignment(vertical="center", horizontal="left", wrap_text=True)
        ws.column_dimensions[get_column_letter(col_idx)].width = width
    ws.row_dimensions[1].height = 24

    for row_idx, item in enumerate(rows, start=2):
        job = item.job
        link = _safe_http_url(job.application_url or job.job_url)
        review_status = item.review_status or classify_review_status(item, min_score=min_score)
        source_portal = resolve_source_portal(job)
        values = [
            escape_excel_cell(item.grade),
            item.match_score,
            "Yes" if item.meets_threshold else "Below threshold",
            escape_excel_cell(job.title),
            escape_excel_cell(job.company),
            escape_excel_cell(job.location),
            escape_excel_cell(job.work_arrangement),
            escape_excel_cell(job.salary or "Not listed"),
            escape_excel_cell(job.posted_at or "Not listed"),
            escape_excel_cell(item.why_it_matches),
            escape_excel_cell("; ".join(item.relevant_strengths)),
            escape_excel_cell("; ".join(item.missing_or_uncertain)),
            escape_excel_cell("; ".join(item.hard_constraint_flags) or "None"),
            "Open Posting" if link else "Unavailable",
            escape_excel_cell(job.provider),
            escape_excel_cell(review_status),
            escape_excel_cell(source_portal),
        ]
        for col_idx, val in enumerate(values, start=1):
            c = ws.cell(row=row_idx, column=col_idx, value=val)
            c.alignment = Alignment(vertical="top", wrap_text=True)
            if col_idx in {1, 2}:
                c.fill = (
                    _FILL_HIGH
                    if item.match_score >= 80
                    else (_FILL_MID if item.match_score >= 60 else _FILL_LOW)
                )
            elif col_idx == 16:
                c.fill = _FILL_HIGH if review_status == "Shortlist" else _FILL_MID
            if col_idx == 14 and link:
                c.hyperlink = link
                c.font = _LINK_FONT


def build_match_workbook_bytes(result: MatchRunResponse) -> bytes:
    """Create a 3-sheet .xlsx workbook (Shortlisted, All Evaluated, Run Summary)."""
    wb = Workbook()

    ws_short = wb.active
    ws_short.title = "Shortlisted Matches"
    _write_results_sheet(ws_short, result.shortlisted, min_score=result.min_score)

    ws_all = wb.create_sheet("All Evaluated")
    all_rows = sorted(
        [*result.shortlisted, *result.below_threshold],
        key=lambda r: r.match_score,
        reverse=True,
    )
    _write_results_sheet(ws_all, all_rows, min_score=result.min_score)

    ws_sum = wb.create_sheet("Summary")
    summary_rows = [
        ("Retrieved At (UTC)", result.retrieved_at),
        ("Job Source Provider", result.provider),
        ("Minimum Score Threshold", result.min_score),
        ("Total Jobs Fetched", result.total_fetched),
        ("Deduplicated Unique Jobs", result.total_deduplicated),
        ("Total Jobs Evaluated", result.total_evaluated),
        ("Shortlisted (>= Threshold)", result.shortlisted_count),
        ("Retained Below Threshold", result.below_threshold_count),
        ("Cache Hit", "Yes" if result.cache_hit else "No"),
        ("Warnings", "; ".join(result.warnings) or "None"),
        (
            "Disclaimer",
            "Match scores are decision-support estimates based strictly on resume and posting text, not interview guarantees.",
        ),
    ]
    ws_sum.column_dimensions["A"].width = 28
    ws_sum.column_dimensions["B"].width = 72
    for idx, (k, v) in enumerate(summary_rows, start=1):
        ws_sum.cell(row=idx, column=1, value=k).font = Font(bold=True)
        ws_sum.cell(row=idx, column=2, value=escape_excel_cell(str(v))).alignment = Alignment(
            wrap_text=True
        )

    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()


def save_workbook_safely(
    xlsx_bytes: bytes,
    output_dir: Path,
    prefix: str = "hireloop_matches",
) -> Path:
    """Write .xlsx without overwriting existing files."""
    output_dir.mkdir(parents=True, exist_ok=True)
    base = output_dir / f"{prefix}.xlsx"
    target = base
    counter = 1
    while target.exists():
        target = output_dir / f"{prefix}_{counter}.xlsx"
        counter += 1
    target.write_bytes(xlsx_bytes)
    return target
