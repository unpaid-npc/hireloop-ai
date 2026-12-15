"""Backward-compatible re-exports for app.services.job_matcher.exporter."""

from __future__ import annotations

from app.services.job_matcher.exporters.excel_exporter import (
    build_match_workbook_bytes,
    escape_excel_cell,
    resolve_source_portal,
    save_workbook_safely,
)

__all__ = [
    "build_match_workbook_bytes",
    "escape_excel_cell",
    "resolve_source_portal",
    "save_workbook_safely",
]
