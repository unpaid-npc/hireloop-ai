from __future__ import annotations

import asyncio
from collections.abc import Iterator
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.core.config import get_settings
from app.db.base import dispose_engine
from app.main import app
from app.services.resume_parser import MAX_PDF_BYTES


def _escape_pdf_text(text: str) -> str:
    ascii_text = "".join(ch if 32 <= ord(ch) <= 126 else " " for ch in text)
    return ascii_text.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")


def _build_synthetic_pdf(lines: list[str]) -> bytes:
    """Create a minimal valid %PDF-1.4 document with exact xref byte offsets."""
    commands = ["BT", "/F1 11 Tf", "50 750 Td", "15 TL"]
    for idx, line in enumerate(lines):
        if idx > 0:
            commands.append("T*")
        commands.append(f"({_escape_pdf_text(line)}) Tj")
    commands.append("ET")
    stream_bytes = ("\n".join(commands) + "\n").encode("ascii")

    objects = [
        b"1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n",
        b"2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n",
        (
            b"3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] "
            b"/Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>\nendobj\n"
        ),
        b"4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n",
        (
            f"5 0 obj\n<< /Length {len(stream_bytes)} >>\nstream\n".encode("ascii")
            + stream_bytes
            + b"endstream\nendobj\n"
        ),
    ]

    buf = bytearray(b"%PDF-1.4\n")
    offsets: list[int] = []
    for obj in objects:
        offsets.append(len(buf))
        buf.extend(obj)

    xref_offset = len(buf)
    xref_lines = [
        "xref",
        f"0 {len(objects) + 1}",
        "0000000000 65535 f ",
        *[f"{off:010d} 00000 n " for off in offsets],
    ]
    buf.extend(("\n".join(xref_lines) + "\n").encode("ascii"))
    buf.extend(
        f"trailer\n<< /Size {len(objects) + 1} /Root 1 0 R >>\n"
        f"startxref\n{xref_offset}\n%%EOF\n".encode("ascii")
    )
    return bytes(buf)


AARAV_SYNTHETIC_RESUME_LINES = [
    "Aarav Sharma - Senior Backend Engineer (Synthetic Resume)",
    "Email: aarav.sharma.synthetic@example.com | Phone: +91 9888000001 | Bengaluru, India",
    "LinkedIn: https://linkedin.com/in/aarav-sharma-synthetic | GitHub: https://github.com/aarav-sharma-synthetic",
    "SUMMARY",
    "Senior Backend Engineer with 6 years of experience in Python, FastAPI, PostgreSQL, and pgvector.",
    "Expected CTC: 24 LPA | Notice Period: 30 Days | Visa Sponsorship: No",
    "WORK EXPERIENCE",
    "FinTech Corp - Senior Backend Engineer (Bengaluru, India | 01/2023 - Present)",
    "- Built Python FastAPI microservices and pgvector search pipelines serving 2M+ requests/day.",
    "CloudSys - Backend Software Engineer (Bengaluru, India | 06/2020 - 12/2022)",
    "- Designed PostgreSQL data models, Redis caching layers, and CI/CD automation pipelines.",
    "EDUCATION",
    "NIT Surathkal (Synthetic) - B.Tech in Computer Science (2014-2018) | GPA: 8.7/10",
    "SKILLS",
    "Python, FastAPI, PostgreSQL, pgvector, Redis, Docker",
]


@pytest.fixture(autouse=True)
def _isolated_profile_db(
    monkeypatch: pytest.MonkeyPatch,
    tmp_path: Path,
) -> Iterator[None]:
    db_path = tmp_path / "profile_resume_test.db"
    monkeypatch.setenv("APP_ENV", "development")
    monkeypatch.setenv("DATABASE_URL", f"sqlite+aiosqlite:///{db_path.as_posix()}")
    get_settings.cache_clear()
    yield
    asyncio.run(dispose_engine())
    get_settings.cache_clear()


def test_upload_resume_rejects_missing_auth() -> None:
    pdf_bytes = _build_synthetic_pdf(AARAV_SYNTHETIC_RESUME_LINES)
    with TestClient(app) as client:
        response = client.post(
            "/api/v1/profile/resume",
            files={"file": ("resume.pdf", pdf_bytes, "application/pdf")},
        )
    assert response.status_code == 401


def test_upload_resume_rejects_invalid_pdf_and_oversized_file() -> None:
    headers = {"Authorization": "Bearer dev-token-cand_01_aarav"}
    fake_pdf = b"NOT_A_REAL_PDF_CONTENT_JUST_PLAIN_TEXT"
    oversized_pdf = b"%PDF-1.4\n" + (b"A" * MAX_PDF_BYTES)

    with TestClient(app) as client:
        bad_header_res = client.post(
            "/api/v1/profile/resume",
            headers=headers,
            files={"file": ("renamed.pdf", fake_pdf, "application/pdf")},
        )
        assert bad_header_res.status_code == 400

        oversized_res = client.post(
            "/api/v1/profile/resume",
            headers=headers,
            files={"file": ("huge.pdf", oversized_pdf, "application/pdf")},
        )
        assert oversized_res.status_code == 413


def test_upload_parse_get_tenant_isolation_and_delete_lifecycle() -> None:
    aarav_headers = {"Authorization": "Bearer dev-token-cand_01_aarav"}
    meera_headers = {"Authorization": "Bearer dev-token-cand_02_meera"}
    pdf_bytes = _build_synthetic_pdf(AARAV_SYNTHETIC_RESUME_LINES)
    cover_bytes = _build_synthetic_pdf(
        [
            "Aarav Sharma - Cover Letter (Synthetic)",
            "Excited to build Python FastAPI and PostgreSQL systems at scale.",
        ]
    )

    with TestClient(app) as client:
        # 1. Upload synthetic resume
        upload_res = client.post(
            "/api/v1/profile/resume",
            headers=aarav_headers,
            files={"file": ("Candidate_1_Resume.pdf", pdf_bytes, "application/pdf")},
            data={"doc_type": "resume"},
        )
        assert upload_res.status_code == 200
        body = upload_res.json()
        assert body["candidate_id"] == "cand_01_aarav"
        assert body["doc_type"] == "resume"
        assert body["parser_engine"] in {"docling", "pypdf"}
        assert body["chunks_indexed"] >= 4
        assert body["profile"]["first_name"] == "Aarav"
        assert body["profile"]["last_name"] == "Sharma"
        assert body["profile"]["full_name"] == "Aarav Sharma"
        assert body["profile"]["email"] == "aarav.sharma.synthetic@example.com"
        assert body["profile"]["city"] == "Bengaluru"
        assert body["profile"]["attributes"]["expected_ctc"] == "24 LPA"
        assert body["profile"]["attributes"]["notice_period_days"] == 30
        assert len(body["work_experiences"]) == 2
        assert body["work_experiences"][0]["company_name"] == "FinTech Corp"
        assert body["work_experiences"][0]["start_date"] == "01/2023"
        assert body["work_experiences"][0]["end_date"] == "Present"
        assert body["work_experiences"][1]["company_name"] == "CloudSys"
        assert len(body["educations"]) == 1

        # 2. Upload cover letter appends chunk without overwriting profile fields
        cover_res = client.post(
            "/api/v1/profile/resume",
            headers=aarav_headers,
            files={"file": ("Candidate_1_CoverLetter.pdf", cover_bytes, "application/pdf")},
            data={"doc_type": "cover_letter"},
        )
        assert cover_res.status_code == 200
        assert cover_res.json()["chunks_indexed"] == 1
        assert cover_res.json()["profile"]["first_name"] == "Aarav"

        # 3. GET /api/v1/profile/me returns persisted bundle for cand_01_aarav
        me_res = client.get("/api/v1/profile/me", headers=aarav_headers)
        assert me_res.status_code == 200
        me_body = me_res.json()
        assert me_body["candidate_id"] == "cand_01_aarav"
        assert me_body["profile"]["first_name"] == "Aarav"
        assert len(me_body["work_experiences"]) == 2
        assert me_body["chunks_count"] == body["chunks_indexed"] + 1

        # 4. Strict tenant isolation: cand_02_meera receives 404
        meera_res = client.get("/api/v1/profile/me", headers=meera_headers)
        assert meera_res.status_code == 404

        # 5. DELETE /api/v1/profile/me wipes all data for cand_01_aarav
        del_res = client.delete("/api/v1/profile/me", headers=aarav_headers)
        assert del_res.status_code == 200
        assert del_res.json() == {"deleted": True, "candidate_id": "cand_01_aarav"}

        # 6. Subsequent GET /api/v1/profile/me returns 404
        after_del = client.get("/api/v1/profile/me", headers=aarav_headers)
        assert after_del.status_code == 404
