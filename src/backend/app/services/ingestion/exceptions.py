from __future__ import annotations


class IngestionError(Exception):
    """Base domain exception for document ingestion failures."""


class UnsupportedFileTypeError(IngestionError):
    """Raised when a document's file extension has no registered loader."""

    def __init__(self, extension: str, supported_extensions: tuple[str, ...] = ()) -> None:
        self.extension = extension
        self.supported_extensions = supported_extensions
        ext_display = extension or "<none>"
        if supported_extensions:
            supported = ", ".join(sorted(supported_extensions))
            message = f"Unsupported file extension '{ext_display}'. Supported extensions: {supported}."
        else:
            message = f"Unsupported file extension '{ext_display}'."
        super().__init__(message)


class DocumentParseError(IngestionError):
    """Raised when a document is corrupt, unreadable, or cannot be decoded."""


class EmptyDocumentError(IngestionError):
    """Raised when a file is empty or yields no extractable text content."""
