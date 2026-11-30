from __future__ import annotations

import io
from pathlib import Path

import pymupdf
import pytest
from docx import Document as DocxDocument
from pptx import Presentation
from pptx.util import Inches

from app.schemas.ingestion import AtomicChunk, DocumentCategory, LoadedDocument
from app.services.ingestion import (
    BaseDocumentLoader,
    DocumentParseError,
    EmptyDocumentError,
    LoaderRegistry,
    UnsupportedFileTypeError,
)


def _make_pdf_bytes(pages: list[str]) -> bytes:
    doc = pymupdf.open()
    try:
        for text in pages:
            page = doc.new_page()
            if text:
                page.insert_text((72, 72), text)
        return doc.tobytes()
    finally:
        doc.close()


def _make_docx_bytes(include_content: bool = True) -> bytes:
    doc = DocxDocument()
    if include_content:
        doc.add_heading("Shubham Verma", level=1)
        doc.add_heading("Experience", level=2)
        doc.add_paragraph("Senior Software Engineer building multi-agent AI systems.")
        table = doc.add_table(rows=2, cols=2)
        table.cell(0, 0).text = "Skill"
        table.cell(0, 1).text = "Level"
        table.cell(1, 0).text = "Python | FastAPI"
        table.cell(1, 1).text = "Expert"
    buf = io.BytesIO()
    doc.save(buf)
    return buf.getvalue()


def _make_pptx_bytes(include_content: bool = True) -> bytes:
    prs = Presentation()
    if include_content:
        slide_1 = prs.slides.add_slide(prs.slide_layouts[1])
        slide_1.shapes.title.text = "HireLoop Architecture"
        slide_1.placeholders[1].text = "Multi-format ingestion pipeline"

        slide_2 = prs.slides.add_slide(prs.slide_layouts[5])
        slide_2.shapes.title.text = "Benchmarks"
        table_shape = slide_2.shapes.add_table(2, 2, Inches(1), Inches(2), Inches(6), Inches(2))
        table = table_shape.table
        table.cell(0, 0).text = "Format"
        table.cell(0, 1).text = "Loader"
        table.cell(1, 0).text = "PDF"
        table.cell(1, 1).text = "pymupdf4llm"
    else:
        prs.slides.add_slide(prs.slide_layouts[6])
    buf = io.BytesIO()
    prs.save(buf)
    return buf.getvalue()


def test_pdf_loader_extracts_markdown_and_page_count() -> None:
    registry = LoaderRegistry()
    pdf_bytes = _make_pdf_bytes(["Candidate Resume\nPython Engineer", "Education\nB.Tech CS"])

    result = registry.load_document(pdf_bytes, "resume.PDF", doc_category="resume")

    assert isinstance(result, LoadedDocument)
    assert result.filename == "resume.PDF"
    assert result.file_extension == ".pdf"
    assert result.doc_category == "resume"
    assert result.page_count == 2
    assert "Candidate Resume" in result.markdown_content
    assert "Education" in result.markdown_content
    assert result.metadata["loader"] == "pymupdf4llm"


def test_pdf_loader_rejects_image_only_or_blank_pdf() -> None:
    registry = LoaderRegistry()
    blank_pdf = _make_pdf_bytes([""])

    with pytest.raises(EmptyDocumentError):
        registry.load_document(blank_pdf, "scanned.pdf", doc_category="resume")


def test_pdf_loader_rejects_corrupt_bytes() -> None:
    registry = LoaderRegistry()

    with pytest.raises(DocumentParseError):
        registry.load_document(b"not-a-real-pdf", "corrupt.pdf")


def test_docx_loader_extracts_headings_and_tables_in_markdown() -> None:
    registry = LoaderRegistry()
    docx_bytes = _make_docx_bytes(include_content=True)

    result = registry.load_document(docx_bytes, "resume.docx", doc_category="resume")

    assert result.file_extension == ".docx"
    assert result.doc_category == "resume"
    assert result.page_count == 1
    assert "# Shubham Verma" in result.markdown_content
    assert "## Experience" in result.markdown_content
    assert "| Skill | Level |" in result.markdown_content
    assert r"| Python \| FastAPI | Expert |" in result.markdown_content
    assert result.metadata["table_count"] == 1


def test_docx_loader_rejects_empty_and_corrupt_files() -> None:
    registry = LoaderRegistry()

    with pytest.raises(EmptyDocumentError):
        registry.load_document(_make_docx_bytes(include_content=False), "blank.docx")

    with pytest.raises(DocumentParseError):
        registry.load_document(b"corrupt-docx-payload", "broken.docx")


def test_pptx_loader_extracts_slides_titles_and_tables() -> None:
    registry = LoaderRegistry()
    pptx_bytes = _make_pptx_bytes(include_content=True)

    result = registry.load_document(pptx_bytes, "deck.pptx", doc_category="project_deck")

    assert result.file_extension == ".pptx"
    assert result.doc_category == "project_deck"
    assert result.page_count == 2
    assert "## Slide 1: HireLoop Architecture" in result.markdown_content
    assert "Multi-format ingestion pipeline" in result.markdown_content
    assert "## Slide 2: Benchmarks" in result.markdown_content
    assert "| Format | Loader |" in result.markdown_content
    assert "| PDF | pymupdf4llm |" in result.markdown_content


def test_pptx_loader_rejects_blank_and_corrupt_decks() -> None:
    registry = LoaderRegistry()

    with pytest.raises(EmptyDocumentError):
        registry.load_document(_make_pptx_bytes(include_content=False), "empty.pptx")

    with pytest.raises(DocumentParseError):
        registry.load_document(b"corrupt-pptx-payload", "broken.pptx")


def test_text_loader_handles_txt_md_utf8_and_cp1252_fallback() -> None:
    registry = LoaderRegistry()

    md_result = registry.load_document(b"# Cover Letter\r\nHello world!", "cover.md", doc_category="cover_letter")
    assert md_result.file_extension == ".md"
    assert md_result.doc_category == "cover_letter"
    assert md_result.markdown_content == "# Cover Letter\nHello world!"
    assert md_result.metadata["encoding"] == "utf-8"

    cp1252_bytes = "Résumé — Senior Engineer".encode("cp1252")
    txt_result = registry.load_document(cp1252_bytes, "notes.txt")
    assert txt_result.file_extension == ".txt"
    assert "Résumé" in txt_result.markdown_content
    assert txt_result.metadata["encoding"] == "cp1252"


def test_text_loader_rejects_empty_whitespace_and_binary() -> None:
    registry = LoaderRegistry()

    with pytest.raises(EmptyDocumentError):
        registry.load_document(b"", "empty.txt")

    with pytest.raises(EmptyDocumentError):
        registry.load_document(b"   \n\t  ", "whitespace.md")

    with pytest.raises(DocumentParseError):
        registry.load_document(b"\x89PNG\r\n\x1a\n\x00\x00", "fake.txt")


def test_registry_unsupported_extension_and_custom_loader_swap(tmp_path: Path) -> None:
    registry = LoaderRegistry()
    assert registry.supported_extensions == (".docx", ".md", ".pdf", ".pptx", ".txt")

    with pytest.raises(UnsupportedFileTypeError):
        registry.load_document(b"hello", "archive.zip")

    class CustomPdfLoader(BaseDocumentLoader):
        supported_extensions: tuple[str, ...] = (".pdf",)

        def load(
            self,
            file_bytes: bytes,
            filename: str,
            doc_category: DocumentCategory = "other",
        ) -> LoadedDocument:
            self._ensure_non_empty_bytes(file_bytes, filename)
            return LoadedDocument(
                filename=filename,
                file_extension=".pdf",
                doc_category=doc_category,
                markdown_content="custom-docling-output",
                page_count=1,
                metadata={"loader": "custom"},
            )

    registry.register(CustomPdfLoader())
    swapped = registry.load_document(b"%PDF-dummy", "resume.pdf", doc_category="resume")
    assert swapped.markdown_content == "custom-docling-output"
    assert swapped.metadata["loader"] == "custom"

    sample_file = tmp_path / "readme.md"
    sample_file.write_text("# Path Load\nWorks cleanly.", encoding="utf-8")
    path_result = registry.load_path(sample_file, doc_category="other")
    assert path_result.filename == "readme.md"
    assert "Works cleanly." in path_result.markdown_content


def test_atomic_chunk_schema_instantiation() -> None:
    chunk = AtomicChunk(
        chunk_id="chk-1",
        candidate_id="cand-1",
        section_type="experience",
        source_file="resume.pdf",
        raw_text="Built FastAPI services.",
        enriched_text="Experience: Built FastAPI services.",
    )
    assert chunk.metadata == {}
    assert chunk.chunk_id == "chk-1"
