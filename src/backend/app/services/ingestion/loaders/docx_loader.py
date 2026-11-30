from __future__ import annotations

import io
import re
from pathlib import Path
from zipfile import BadZipFile

from docx import Document as DocxDocument
from docx.opc.exceptions import PackageNotFoundError
from docx.oxml.ns import qn
from docx.oxml.table import CT_Tbl
from docx.oxml.text.paragraph import CT_P
from docx.table import Table
from docx.text.paragraph import Paragraph

from app.schemas.ingestion import DocumentCategory, LoadedDocument
from app.services.ingestion.exceptions import DocumentParseError, EmptyDocumentError
from app.services.ingestion.loaders.base import BaseDocumentLoader

_HEADING_STYLE_RE = re.compile(r"^Heading\s+(\d+)$", re.IGNORECASE)


def _format_paragraph(paragraph: Paragraph) -> str:
    """Convert a python-docx Paragraph into Markdown preserving headings and lists."""
    text = paragraph.text.strip()
    if not text:
        return ""

    style_name = (paragraph.style.name if paragraph.style is not None else "") or ""

    if style_name.lower() == "title":
        return f"# {text}"
    if style_name.lower() == "subtitle":
        return f"## {text}"

    heading_match = _HEADING_STYLE_RE.match(style_name)
    if heading_match:
        level = max(1, min(6, int(heading_match.group(1))))
        return f"{'#' * level} {text}"

    lower_style = style_name.lower()
    if lower_style.startswith("list bullet"):
        return f"- {text}"
    if lower_style.startswith("list number"):
        return f"1. {text}"

    return text


def _sanitize_table_cell(raw_text: str) -> str:
    """Escape pipe characters and collapse internal newlines for Markdown table cells."""
    cleaned = " ".join(part.strip() for part in raw_text.splitlines() if part.strip())
    return cleaned.replace("|", r"\|")


def _format_table(table: Table) -> str:
    """Convert a python-docx Table into a GitHub-flavored Markdown table."""
    rows: list[list[str]] = []
    for row in table.rows:
        cells = [_sanitize_table_cell(cell.text) for cell in row.cells]
        if any(cells):
            rows.append(cells)

    if not rows:
        return ""

    col_count = max(len(row) for row in rows)
    normalized_rows = [row + [""] * (col_count - len(row)) for row in rows]

    header = normalized_rows[0]
    separator = ["---"] * col_count
    lines = [
        "| " + " | ".join(header) + " |",
        "| " + " | ".join(separator) + " |",
    ]
    for data_row in normalized_rows[1:]:
        lines.append("| " + " | ".join(data_row) + " |")

    return "\n".join(lines)


def _count_explicit_pages(doc: DocxDocument) -> int:
    """Estimate page count from explicit page breaks in the DOCX body (minimum 1)."""
    page_breaks = 0
    for br in doc.element.body.iter(qn("w:br")):
        if br.get(qn("w:type")) == "page":
            page_breaks += 1
    return page_breaks + 1


class DocxDocumentLoader(BaseDocumentLoader):
    """Loads `.docx` documents into Markdown, preserving headings and tables in order."""

    supported_extensions: tuple[str, ...] = (".docx",)

    def load(
        self,
        file_bytes: bytes,
        filename: str,
        doc_category: DocumentCategory = "other",
    ) -> LoadedDocument:
        self._ensure_non_empty_bytes(file_bytes, filename)

        try:
            doc = DocxDocument(io.BytesIO(file_bytes))
        except (BadZipFile, PackageNotFoundError, ValueError, KeyError) as exc:
            raise DocumentParseError(f"Failed to open DOCX '{filename}': {exc}") from exc
        except Exception as exc:
            raise DocumentParseError(f"Failed to parse DOCX '{filename}': {exc}") from exc

        blocks: list[str] = []
        paragraph_count = 0
        table_count = 0

        for child in doc.element.body.iterchildren():
            if isinstance(child, CT_P):
                formatted = _format_paragraph(Paragraph(child, doc))
                if formatted:
                    blocks.append(formatted)
                    paragraph_count += 1
            elif isinstance(child, CT_Tbl):
                formatted_table = _format_table(Table(child, doc))
                if formatted_table:
                    blocks.append(formatted_table)
                    table_count += 1

        markdown_content = "\n\n".join(blocks).strip()
        if not markdown_content:
            raise EmptyDocumentError(f"DOCX '{filename}' contains no extractable text or table content.")

        return LoadedDocument(
            filename=Path(filename).name,
            file_extension=".docx",
            doc_category=doc_category,
            markdown_content=markdown_content,
            page_count=_count_explicit_pages(doc),
            metadata={
                "loader": "python-docx",
                "paragraph_count": paragraph_count,
                "table_count": table_count,
            },
        )
