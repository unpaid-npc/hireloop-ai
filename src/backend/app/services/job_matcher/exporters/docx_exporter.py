from __future__ import annotations

import io
import re
from datetime import UTC, datetime
from typing import Any

from docx import Document
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Inches, Pt, RGBColor

from app.services.job_matcher.drafting.cover_letter import (
    extract_resume_grounding,
    resolve_candidate_display_name,
)
from app.services.job_matcher.normalizer import minimize_resume_pii
from app.services.job_matcher.schemas import CoverLetterDraft, OutreachDraft

_XML_UNSAFE_CONTROL_RE = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f\ud800-\udfff]")

_NAVY = RGBColor(0x1A, 0x36, 0x5D)      # Deep Navy #1A365D (headers & accent border)
_SLATE = RGBColor(0x4A, 0x55, 0x68)     # Slate #4A5568 (metadata / subheaders)
_CHARCOAL = RGBColor(0x2D, 0x37, 0x48)  # Dark Charcoal #2D3748 (body text)
_FONT_FAMILY = "Calibri"


def sanitize_docx_text(value: str | None) -> str:
    """Strip XML-illegal control bytes so python-docx never crashes on copied JD/resume text."""
    if not value:
        return ""
    normalized = str(value).replace("\r\n", "\n").replace("\r", "\n")
    return _XML_UNSAFE_CONTROL_RE.sub("", normalized).strip()


def _coerce_cover_letter(raw: CoverLetterDraft | dict[str, Any]) -> CoverLetterDraft:
    if isinstance(raw, CoverLetterDraft):
        return raw
    return CoverLetterDraft.model_validate(raw)


def _coerce_outreach(raw: OutreachDraft | dict[str, Any]) -> OutreachDraft:
    if isinstance(raw, OutreachDraft):
        return raw
    return OutreachDraft.model_validate(raw)


def _configure_corporate_document(doc: Document) -> None:
    for section in doc.sections:
        section.top_margin = Inches(1.0)
        section.bottom_margin = Inches(1.0)
        section.left_margin = Inches(1.0)
        section.right_margin = Inches(1.0)

    normal_style = doc.styles["Normal"]
    normal_style.font.name = _FONT_FAMILY
    normal_style.font.size = Pt(11)
    normal_style.font.color.rgb = _CHARCOAL


def _add_bottom_accent_border(paragraph: Any, hex_color: str = "1A365D", size_eighths: str = "12") -> None:
    p_pr = paragraph._p.get_or_add_pPr()
    p_bdr = OxmlElement("w:pBdr")
    bottom = OxmlElement("w:bottom")
    bottom.set(qn("w:val"), "single")
    bottom.set(qn("w:sz"), size_eighths)
    bottom.set(qn("w:space"), "6")
    bottom.set(qn("w:color"), hex_color)
    p_bdr.append(bottom)
    p_pr.append(p_bdr)


def _append_styled_run(
    paragraph: Any,
    text: str,
    *,
    size_pt: float = 11.0,
    color: RGBColor = _CHARCOAL,
    bold: bool = False,
    italic: bool = False,
) -> Any:
    run = paragraph.add_run(sanitize_docx_text(text))
    run.font.name = _FONT_FAMILY
    run.font.size = Pt(size_pt)
    run.font.color.rgb = color
    run.bold = bold
    run.italic = italic
    return run


def _write_cover_letter_section(
    doc: Document,
    *,
    display_name: str,
    job_title: str,
    company: str,
    location: str | None,
    cover_letter: CoverLetterDraft,
    subtitle_label: str = "TAILORED COVER LETTER",
) -> None:
    clean_name = sanitize_docx_text(display_name) or "Candidate"
    clean_title = sanitize_docx_text(job_title) or "Open Role"
    clean_company = sanitize_docx_text(company) or "Hiring Organization"
    clean_location = sanitize_docx_text(location)

    # 1. Header Block with Deep Navy accent bottom border
    header_name_p = doc.add_paragraph()
    header_name_p.paragraph_format.space_before = Pt(0)
    header_name_p.paragraph_format.space_after = Pt(2)
    _append_styled_run(header_name_p, clean_name, size_pt=18, color=_NAVY, bold=True)

    meta_parts = [subtitle_label, f"{clean_title} at {clean_company}"]
    if clean_location:
        meta_parts.append(clean_location)
    header_meta_p = doc.add_paragraph()
    header_meta_p.paragraph_format.space_before = Pt(0)
    header_meta_p.paragraph_format.space_after = Pt(14)
    _append_styled_run(header_meta_p, "  |  ".join(meta_parts), size_pt=9.5, color=_SLATE)
    _add_bottom_accent_border(header_meta_p, hex_color="1A365D", size_eighths="12")

    # 2. Date
    date_p = doc.add_paragraph()
    date_p.paragraph_format.space_before = Pt(2)
    date_p.paragraph_format.space_after = Pt(10)
    _append_styled_run(
        date_p,
        datetime.now(UTC).strftime("%B %d, %Y"),
        size_pt=10.5,
        color=_SLATE,
    )

    # 3. Recipient Block & Subject
    recipient_lines = ["Hiring Team", clean_company]
    if clean_location:
        recipient_lines.append(clean_location)
    recipient_p = doc.add_paragraph()
    recipient_p.paragraph_format.space_before = Pt(0)
    recipient_p.paragraph_format.space_after = Pt(10)
    _append_styled_run(
        recipient_p,
        "\n".join(recipient_lines),
        size_pt=10.5,
        color=_SLATE,
    )

    subject_text = sanitize_docx_text(cover_letter.subject)
    if subject_text:
        subject_p = doc.add_paragraph()
        subject_p.paragraph_format.space_before = Pt(0)
        subject_p.paragraph_format.space_after = Pt(10)
        _append_styled_run(
            subject_p,
            f"Re: {subject_text}",
            size_pt=11,
            color=_NAVY,
            bold=True,
        )

    # 4. Greeting
    greeting_text = sanitize_docx_text(cover_letter.greeting) or f"Dear {clean_company} Hiring Team,"
    greeting_p = doc.add_paragraph()
    greeting_p.paragraph_format.space_before = Pt(0)
    greeting_p.paragraph_format.space_after = Pt(8)
    _append_styled_run(greeting_p, greeting_text, size_pt=11, color=_CHARCOAL)

    # 5. Justified Body Paragraphs
    for raw_para in cover_letter.paragraphs:
        clean_para = sanitize_docx_text(raw_para)
        if not clean_para:
            continue
        body_p = doc.add_paragraph()
        body_p.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY
        body_p.paragraph_format.line_spacing = 1.15
        body_p.paragraph_format.space_before = Pt(0)
        body_p.paragraph_format.space_after = Pt(9)
        _append_styled_run(body_p, clean_para, size_pt=11, color=_CHARCOAL)

    # 6. Sign-off
    sign_off_text = sanitize_docx_text(cover_letter.sign_off) or f"Sincerely,\n{clean_name}"
    sign_p = doc.add_paragraph()
    sign_p.paragraph_format.space_before = Pt(6)
    sign_p.paragraph_format.space_after = Pt(6)
    sign_lines = [ln.strip() for ln in sign_off_text.splitlines() if ln.strip()]
    if len(sign_lines) >= 2:
        _append_styled_run(sign_p, f"{sign_lines[0]}\n", size_pt=11, color=_CHARCOAL)
        _append_styled_run(
            sign_p,
            "\n".join(sign_lines[1:]),
            size_pt=11,
            color=_NAVY,
            bold=True,
        )
    else:
        _append_styled_run(sign_p, sign_off_text, size_pt=11, color=_CHARCOAL)


def _write_outreach_section(
    doc: Document,
    *,
    outreach: OutreachDraft,
    heading_text: str = "Recruiter Outreach Notes",
) -> None:
    sec_p = doc.add_paragraph()
    sec_p.paragraph_format.space_before = Pt(4)
    sec_p.paragraph_format.space_after = Pt(4)
    _append_styled_run(sec_p, heading_text, size_pt=14, color=_NAVY, bold=True)
    _add_bottom_accent_border(sec_p, hex_color="1A365D", size_eighths="8")

    note_p = doc.add_paragraph()
    note_p.paragraph_format.space_before = Pt(2)
    note_p.paragraph_format.space_after = Pt(10)
    _append_styled_run(
        note_p,
        "Draft only — grounded in your Vault resume. Review and personalize before sending.",
        size_pt=9.5,
        color=_SLATE,
        italic=True,
    )

    dm_text = sanitize_docx_text(outreach.linkedin_dm)
    dm_label_p = doc.add_paragraph()
    dm_label_p.paragraph_format.space_before = Pt(2)
    dm_label_p.paragraph_format.space_after = Pt(3)
    _append_styled_run(
        dm_label_p,
        f"LinkedIn Connection / Recruiter Note ({len(dm_text)}/450 chars)",
        size_pt=10.5,
        color=_SLATE,
        bold=True,
    )

    dm_body_p = doc.add_paragraph()
    dm_body_p.paragraph_format.space_before = Pt(0)
    dm_body_p.paragraph_format.space_after = Pt(12)
    _append_styled_run(dm_body_p, dm_text, size_pt=11, color=_CHARCOAL)

    email_label_p = doc.add_paragraph()
    email_label_p.paragraph_format.space_before = Pt(2)
    email_label_p.paragraph_format.space_after = Pt(3)
    _append_styled_run(
        email_label_p,
        "Direct Recruiter Email Draft",
        size_pt=10.5,
        color=_SLATE,
        bold=True,
    )

    subj_p = doc.add_paragraph()
    subj_p.paragraph_format.space_before = Pt(0)
    subj_p.paragraph_format.space_after = Pt(6)
    _append_styled_run(subj_p, "Subject: ", size_pt=10.5, color=_SLATE, bold=True)
    _append_styled_run(
        subj_p,
        sanitize_docx_text(outreach.email_subject),
        size_pt=10.5,
        color=_NAVY,
        bold=True,
    )

    for block in sanitize_docx_text(outreach.email_body).split("\n\n"):
        cleaned_block = block.strip()
        if not cleaned_block:
            continue
        eb_p = doc.add_paragraph()
        eb_p.paragraph_format.line_spacing = 1.15
        eb_p.paragraph_format.space_before = Pt(0)
        eb_p.paragraph_format.space_after = Pt(7)
        _append_styled_run(eb_p, cleaned_block, size_pt=11, color=_CHARCOAL)

    clean_points = [sanitize_docx_text(tp) for tp in outreach.talking_points if sanitize_docx_text(tp)]
    if clean_points:
        tp_header = doc.add_paragraph()
        tp_header.paragraph_format.space_before = Pt(6)
        tp_header.paragraph_format.space_after = Pt(3)
        _append_styled_run(
            tp_header,
            "Key Grounded Talking Points",
            size_pt=10.5,
            color=_SLATE,
            bold=True,
        )
        for pt in clean_points:
            tp_p = doc.add_paragraph()
            tp_p.paragraph_format.left_indent = Inches(0.2)
            tp_p.paragraph_format.space_before = Pt(0)
            tp_p.paragraph_format.space_after = Pt(3)
            _append_styled_run(tp_p, f"•  {pt}", size_pt=10.5, color=_CHARCOAL)


def build_cover_letter_docx_bytes(
    candidate_name: str | None,
    job_title: str,
    company: str,
    location: str | None,
    cover_letter_draft: CoverLetterDraft | dict[str, Any],
    outreach_draft: OutreachDraft | dict[str, Any] | None = None,
    *,
    include_outreach: bool = True,
) -> bytes:
    """Build a print-ready, editable corporate Cover Letter .docx in memory."""
    cover_letter = _coerce_cover_letter(cover_letter_draft)
    display_name = sanitize_docx_text(candidate_name) or "Candidate"

    doc = Document()
    _configure_corporate_document(doc)

    _write_cover_letter_section(
        doc,
        display_name=display_name,
        job_title=job_title,
        company=company,
        location=location,
        cover_letter=cover_letter,
    )

    if include_outreach and outreach_draft is not None:
        outreach = _coerce_outreach(outreach_draft)
        doc.add_page_break()
        _write_outreach_section(
            doc,
            outreach=outreach,
            heading_text="Recruiter Outreach Notes",
        )

    buf = io.BytesIO()
    doc.save(buf)
    return buf.getvalue()


def build_application_brief_docx_bytes(
    candidate_name: str | None,
    resume_text: str,
    job_title: str,
    company: str,
    cover_letter_draft: CoverLetterDraft | dict[str, Any],
    outreach_draft: OutreachDraft | dict[str, Any],
    *,
    location: str | None = None,
) -> bytes:
    """Build an editable Application Packet .docx (Cover Letter + Outreach + Grounded Resume Highlights)."""
    cover_letter = _coerce_cover_letter(cover_letter_draft)
    outreach = _coerce_outreach(outreach_draft)
    display_name = resolve_candidate_display_name(candidate_name, resume_text)

    doc = Document()
    _configure_corporate_document(doc)

    _write_cover_letter_section(
        doc,
        display_name=display_name,
        job_title=job_title,
        company=company,
        location=location,
        cover_letter=cover_letter,
        subtitle_label="APPLICATION BRIEF & COVER LETTER",
    )

    doc.add_page_break()
    _write_outreach_section(
        doc,
        outreach=outreach,
        heading_text="Recruiter Outreach Notes",
    )

    # Grounded Resume Highlights section
    safe_resume = minimize_resume_pii(sanitize_docx_text(resume_text))
    matched_skills, extracted_lines = extract_resume_grounding(
        safe_resume,
        sanitize_docx_text(job_title),
        None,
    )

    hl_heading = doc.add_paragraph()
    hl_heading.paragraph_format.space_before = Pt(14)
    hl_heading.paragraph_format.space_after = Pt(4)
    _append_styled_run(
        hl_heading,
        "Grounded Resume Highlights",
        size_pt=13,
        color=_NAVY,
        bold=True,
    )
    _add_bottom_accent_border(hl_heading, hex_color="1A365D", size_eighths="8")

    highlight_bullets: list[str] = []
    for pt in cover_letter.grounded_points:
        cleaned_pt = sanitize_docx_text(pt)
        if cleaned_pt and cleaned_pt not in highlight_bullets:
            highlight_bullets.append(cleaned_pt)
    if matched_skills:
        skills_bullet = f"Core skills on resume: {', '.join(matched_skills)}"
        if skills_bullet not in highlight_bullets:
            highlight_bullets.append(skills_bullet)
    for line in extracted_lines:
        cleaned_ln = sanitize_docx_text(line)
        if cleaned_ln and cleaned_ln not in highlight_bullets:
            highlight_bullets.append(cleaned_ln)

    if not highlight_bullets:
        highlight_bullets.append("Grounded exclusively in the candidate's Vault resume.")

    for item in highlight_bullets[:6]:
        bullet_p = doc.add_paragraph()
        bullet_p.paragraph_format.left_indent = Inches(0.2)
        bullet_p.paragraph_format.space_before = Pt(2)
        bullet_p.paragraph_format.space_after = Pt(4)
        _append_styled_run(bullet_p, f"•  {item}", size_pt=10.5, color=_CHARCOAL)

    buf = io.BytesIO()
    doc.save(buf)
    return buf.getvalue()
