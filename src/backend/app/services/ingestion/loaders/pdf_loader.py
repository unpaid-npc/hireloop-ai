from __future__ import annotations

from pathlib import Path
from typing import Any

import pymupdf
import pymupdf4llm

from app.schemas.ingestion import DocumentCategory, LoadedDocument
from app.services.ingestion.exceptions import DocumentParseError, EmptyDocumentError
from app.services.ingestion.loaders.base import BaseDocumentLoader


class PdfDocumentLoader(BaseDocumentLoader):
    """Loads `.pdf` documents into clean Markdown using PyMuPDF and pymupdf4llm."""

    supported_extensions: tuple[str, ...] = (".pdf",)

    def load(
        self,
        file_bytes: bytes,
        filename: str,
        doc_category: DocumentCategory = "other",
    ) -> LoadedDocument:
        self._ensure_non_empty_bytes(file_bytes, filename)

        try:
            doc = pymupdf.open(stream=file_bytes, filetype="pdf")
        except Exception as exc:
            raise DocumentParseError(f"Failed to open PDF '{filename}': {exc}") from exc

        try:
            if doc.needs_pass:
                raise DocumentParseError(f"PDF '{filename}' is password-protected and cannot be parsed.")

            page_count = len(doc)
            if page_count == 0:
                raise EmptyDocumentError(f"PDF '{filename}' has 0 pages.")

            try:
                markdown_raw = pymupdf4llm.to_markdown(doc)
            except Exception as exc:
                raise DocumentParseError(f"Failed to extract Markdown from PDF '{filename}': {exc}") from exc

            markdown_content = markdown_raw.strip() if isinstance(markdown_raw, str) else ""
            if not markdown_content:
                raise EmptyDocumentError(
                    f"PDF '{filename}' contains no extractable text (possibly scanned or image-only)."
                )

            raw_meta = doc.metadata or {}
            pdf_metadata: dict[str, Any] = {
                key: value for key, value in raw_meta.items() if value not in (None, "")
            }

            return LoadedDocument(
                filename=Path(filename).name,
                file_extension=".pdf",
                doc_category=doc_category,
                markdown_content=markdown_content,
                page_count=page_count,
                metadata={
                    "loader": "pymupdf4llm",
                    "pdf_metadata": pdf_metadata,
                },
            )
        finally:
            doc.close()
