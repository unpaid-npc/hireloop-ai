from __future__ import annotations

from abc import ABC, abstractmethod
from pathlib import Path

from app.schemas.ingestion import DocumentCategory, LoadedDocument
from app.services.ingestion.exceptions import DocumentParseError, EmptyDocumentError


class BaseDocumentLoader(ABC):
    """Abstract strategy interface for multi-format document loaders."""

    supported_extensions: tuple[str, ...] = ()

    @abstractmethod
    def load(
        self,
        file_bytes: bytes,
        filename: str,
        doc_category: DocumentCategory = "other",
    ) -> LoadedDocument:
        """Parse raw document bytes into a normalized LoadedDocument."""

    def load_path(
        self,
        file_path: Path,
        doc_category: DocumentCategory = "other",
    ) -> LoadedDocument:
        """Read a document from disk and delegate to :meth:`load`."""
        try:
            file_bytes = file_path.read_bytes()
        except OSError as exc:
            raise DocumentParseError(f"Failed to read file '{file_path}': {exc}") from exc
        return self.load(file_bytes=file_bytes, filename=file_path.name, doc_category=doc_category)

    @staticmethod
    def _ensure_non_empty_bytes(file_bytes: bytes, filename: str) -> None:
        """Fail fast when the provided file payload contains zero bytes."""
        if not file_bytes:
            raise EmptyDocumentError(f"Document '{filename}' is empty (0 bytes).")
