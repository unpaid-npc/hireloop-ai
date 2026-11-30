from __future__ import annotations

from pathlib import Path

from app.schemas.ingestion import DocumentCategory, LoadedDocument
from app.services.ingestion.exceptions import DocumentParseError, EmptyDocumentError
from app.services.ingestion.loaders.base import BaseDocumentLoader


class TextDocumentLoader(BaseDocumentLoader):
    """Loads plain text (`.txt`) and Markdown (`.md`) documents."""

    supported_extensions: tuple[str, ...] = (".txt", ".md")

    def load(
        self,
        file_bytes: bytes,
        filename: str,
        doc_category: DocumentCategory = "other",
    ) -> LoadedDocument:
        self._ensure_non_empty_bytes(file_bytes, filename)

        if b"\x00" in file_bytes:
            raise DocumentParseError(
                f"Text document '{filename}' appears to contain binary data (NUL bytes detected)."
            )

        encoding_used = "utf-8"
        try:
            decoded_text = file_bytes.decode("utf-8-sig")
        except UnicodeDecodeError:
            try:
                decoded_text = file_bytes.decode("cp1252")
                encoding_used = "cp1252"
            except UnicodeDecodeError as exc:
                raise DocumentParseError(
                    f"Failed to decode text document '{filename}' as UTF-8 or cp1252: {exc}"
                ) from exc

        normalized_text = decoded_text.replace("\r\n", "\n").replace("\r", "\n").strip()
        if not normalized_text:
            raise EmptyDocumentError(f"Text document '{filename}' contains only whitespace.")

        extension = Path(filename).suffix.lower() or ".txt"

        return LoadedDocument(
            filename=Path(filename).name,
            file_extension=extension,
            doc_category=doc_category,
            markdown_content=normalized_text,
            page_count=1,
            metadata={
                "loader": "text",
                "encoding": encoding_used,
            },
        )
