from __future__ import annotations

from langchain_text_splitters import (
    MarkdownHeaderTextSplitter,
    RecursiveCharacterTextSplitter,
)

from app.schemas.ingestion import AtomicChunk, LoadedDocument

_DEFAULT_HEADERS_TO_SPLIT_ON: list[tuple[str, str]] = [
    ("#", "h1"),
    ("##", "h2"),
    ("###", "h3"),
]


def _format_section_header(header_metadata: dict[str, str]) -> str:
    """Build a breadcrumb section label from Markdown header levels."""
    parts = [
        header_metadata[key].strip()
        for key in ("h1", "h2", "h3")
        if key in header_metadata and str(header_metadata[key]).strip()
    ]
    return " > ".join(parts) if parts else "General"


class RecursiveDocumentChunker:
    """Pure-Python deterministic chunker for non-resume documents (cover letters, decks, etc.)."""

    def __init__(
        self,
        chunk_size: int = 1000,
        chunk_overlap: int = 150,
        min_chunk_chars: int = 30,
    ) -> None:
        self._chunk_size = chunk_size
        self._chunk_overlap = chunk_overlap
        self._min_chunk_chars = min_chunk_chars
        self._header_splitter = MarkdownHeaderTextSplitter(
            headers_to_split_on=_DEFAULT_HEADERS_TO_SPLIT_ON,
            strip_headers=True,
        )
        self._text_splitter = RecursiveCharacterTextSplitter(
            chunk_size=chunk_size,
            chunk_overlap=chunk_overlap,
        )

    def chunk(self, loaded_doc: LoadedDocument, candidate_id: str) -> list[AtomicChunk]:
        """Split a Markdown document by headers and recursive character windows."""
        content = loaded_doc.markdown_content.strip()
        if not content:
            return []

        header_docs = self._header_splitter.split_text(content)
        chunks: list[AtomicChunk] = []
        counter = 0

        for section_doc in header_docs:
            section_text = section_doc.page_content.strip()
            if not section_text:
                continue

            section_header = _format_section_header(section_doc.metadata)
            sub_chunks = (
                self._text_splitter.split_text(section_text)
                if len(section_text) > self._chunk_size
                else [section_text]
            )

            for raw_piece in sub_chunks:
                raw_text = raw_piece.strip()
                if len(raw_text) < self._min_chunk_chars:
                    continue

                counter += 1
                enriched_text = (
                    f"Source: {loaded_doc.filename} | Category: {loaded_doc.doc_category} | "
                    f"Section: {section_header} | Content: {raw_text}"
                )

                chunks.append(
                    AtomicChunk(
                        chunk_id=f"{candidate_id}_doc_{counter:02d}",
                        candidate_id=candidate_id,
                        section_type=loaded_doc.doc_category,
                        source_file=loaded_doc.filename,
                        raw_text=raw_text,
                        enriched_text=enriched_text,
                        metadata={
                            "doc_category": loaded_doc.doc_category,
                            "file_extension": loaded_doc.file_extension,
                            "section_header": section_header,
                            "page_count": loaded_doc.page_count,
                        },
                    )
                )

        return chunks
