from __future__ import annotations

from collections.abc import Sequence
from pathlib import Path

from app.schemas.ingestion import DocumentCategory, LoadedDocument
from app.services.ingestion.exceptions import UnsupportedFileTypeError
from app.services.ingestion.loaders.base import BaseDocumentLoader
from app.services.ingestion.loaders.docx_loader import DocxDocumentLoader
from app.services.ingestion.loaders.pdf_loader import PdfDocumentLoader
from app.services.ingestion.loaders.pptx_loader import PptxDocumentLoader
from app.services.ingestion.loaders.text_loader import TextDocumentLoader


def _normalize_extension(ext: str) -> str:
    cleaned = ext.strip().lower()
    if cleaned and not cleaned.startswith("."):
        cleaned = f".{cleaned}"
    return cleaned


class LoaderRegistry:
    """Dispatches document bytes or file paths to the registered format loader."""

    def __init__(self, loaders: Sequence[BaseDocumentLoader] | None = None) -> None:
        self._loaders: dict[str, BaseDocumentLoader] = {}
        initial_loaders: Sequence[BaseDocumentLoader] = (
            loaders
            if loaders is not None
            else (
                PdfDocumentLoader(),
                DocxDocumentLoader(),
                PptxDocumentLoader(),
                TextDocumentLoader(),
            )
        )
        for loader in initial_loaders:
            self.register(loader)

    @property
    def supported_extensions(self) -> tuple[str, ...]:
        """Sorted tuple of all currently registered file extensions."""
        return tuple(sorted(self._loaders.keys()))

    def register(self, loader: BaseDocumentLoader) -> None:
        """Register (or replace) a loader for all of its supported extensions."""
        for ext in loader.supported_extensions:
            normalized = _normalize_extension(ext)
            if not normalized:
                continue
            self._loaders[normalized] = loader

    def get_loader(self, filename: str) -> BaseDocumentLoader:
        """Return the loader registered for ``filename``'s extension."""
        extension = Path(filename).suffix.lower()
        loader = self._loaders.get(extension)
        if loader is None:
            raise UnsupportedFileTypeError(
                extension=extension,
                supported_extensions=self.supported_extensions,
            )
        return loader

    def load_document(
        self,
        file_bytes: bytes,
        filename: str,
        doc_category: DocumentCategory = "other",
    ) -> LoadedDocument:
        """Validate extension and parse ``file_bytes`` using the matching loader."""
        loader = self.get_loader(filename)
        return loader.load(
            file_bytes=file_bytes,
            filename=filename,
            doc_category=doc_category,
        )

    def load_path(
        self,
        file_path: Path,
        doc_category: DocumentCategory = "other",
    ) -> LoadedDocument:
        """Validate extension and parse a file on disk using the matching loader."""
        loader = self.get_loader(file_path.name)
        return loader.load_path(file_path=file_path, doc_category=doc_category)
