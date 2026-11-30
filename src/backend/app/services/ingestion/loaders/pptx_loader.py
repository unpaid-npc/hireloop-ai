from __future__ import annotations

import io
from collections.abc import Iterable
from pathlib import Path
from typing import Any
from zipfile import BadZipFile

from pptx import Presentation
from pptx.exc import PackageNotFoundError

from app.schemas.ingestion import DocumentCategory, LoadedDocument
from app.services.ingestion.exceptions import DocumentParseError, EmptyDocumentError
from app.services.ingestion.loaders.base import BaseDocumentLoader


def _sanitize_table_cell(raw_text: str) -> str:
    """Escape pipe characters and collapse internal newlines for Markdown table cells."""
    cleaned = " ".join(part.strip() for part in raw_text.splitlines() if part.strip())
    return cleaned.replace("|", r"\|")


def _format_pptx_table(table: Any) -> str:
    """Convert a python-pptx Table into a GitHub-flavored Markdown table."""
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


def _iter_leaf_shapes(shapes: Iterable[Any]) -> Iterable[Any]:
    """Yield shapes, flattening nested group shapes recursively."""
    for shape in shapes:
        if hasattr(shape, "shapes"):
            yield from _iter_leaf_shapes(shape.shapes)
        else:
            yield shape


def _extract_text_frame(text_frame: Any) -> str:
    """Extract non-empty paragraphs from a shape's text frame."""
    lines: list[str] = []
    for paragraph in text_frame.paragraphs:
        text = paragraph.text.strip()
        if not text:
            continue
        indent = "  " * max(0, getattr(paragraph, "level", 0))
        lines.append(f"{indent}{text}")
    return "\n".join(lines)


class PptxDocumentLoader(BaseDocumentLoader):
    """Loads `.pptx` slide decks into structured Markdown."""

    supported_extensions: tuple[str, ...] = (".pptx",)

    def load(
        self,
        file_bytes: bytes,
        filename: str,
        doc_category: DocumentCategory = "other",
    ) -> LoadedDocument:
        self._ensure_non_empty_bytes(file_bytes, filename)

        try:
            prs = Presentation(io.BytesIO(file_bytes))
        except (BadZipFile, PackageNotFoundError, ValueError, KeyError) as exc:
            raise DocumentParseError(f"Failed to open PPTX '{filename}': {exc}") from exc
        except Exception as exc:
            raise DocumentParseError(f"Failed to parse PPTX '{filename}': {exc}") from exc

        slide_count = len(prs.slides)
        if slide_count == 0:
            raise EmptyDocumentError(f"PPTX '{filename}' contains 0 slides.")

        slide_sections: list[str] = []
        has_any_text = False
        table_count = 0

        for index, slide in enumerate(prs.slides, start=1):
            title_shape = slide.shapes.title
            raw_title = (
                title_shape.text.strip()
                if title_shape is not None and title_shape.has_text_frame
                else ""
            )
            if raw_title:
                has_any_text = True
            display_title = raw_title or "Untitled"

            slide_blocks: list[str] = [f"## Slide {index}: {display_title}"]

            for shape in _iter_leaf_shapes(slide.shapes):
                if title_shape is not None and shape.shape_id == title_shape.shape_id:
                    continue

                if getattr(shape, "has_table", False):
                    table_md = _format_pptx_table(shape.table)
                    if table_md:
                        slide_blocks.append(table_md)
                        table_count += 1
                        has_any_text = True
                elif getattr(shape, "has_text_frame", False):
                    text_md = _extract_text_frame(shape.text_frame)
                    if text_md:
                        slide_blocks.append(text_md)
                        has_any_text = True

            slide_sections.append("\n\n".join(slide_blocks))

        if not has_any_text:
            raise EmptyDocumentError(f"PPTX '{filename}' contains no extractable slide text or tables.")

        markdown_content = "\n\n".join(slide_sections).strip()

        return LoadedDocument(
            filename=Path(filename).name,
            file_extension=".pptx",
            doc_category=doc_category,
            markdown_content=markdown_content,
            page_count=slide_count,
            metadata={
                "loader": "python-pptx",
                "slide_count": slide_count,
                "table_count": table_count,
            },
        )
