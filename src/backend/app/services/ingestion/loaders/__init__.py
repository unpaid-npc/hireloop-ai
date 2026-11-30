"""Multi-format document loaders for Sub-Layer 2A ingestion."""

from app.services.ingestion.loaders.base import BaseDocumentLoader
from app.services.ingestion.loaders.docx_loader import DocxDocumentLoader
from app.services.ingestion.loaders.pdf_loader import PdfDocumentLoader
from app.services.ingestion.loaders.pptx_loader import PptxDocumentLoader
from app.services.ingestion.loaders.registry import LoaderRegistry
from app.services.ingestion.loaders.text_loader import TextDocumentLoader

__all__ = [
    "BaseDocumentLoader",
    "DocxDocumentLoader",
    "LoaderRegistry",
    "PdfDocumentLoader",
    "PptxDocumentLoader",
    "TextDocumentLoader",
]
