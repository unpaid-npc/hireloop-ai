"""Seed a synthetic Candidate 1 (Aarav Sharma) PDF resume into a running HireLoop AI backend.

Usage:
    python scripts/seed_synthetic_resume.py
    python scripts/seed_synthetic_resume.py --base-url http://127.0.0.1:8000 --token dev-token-cand_01_aarav
"""

from __future__ import annotations

import argparse
import json
import sys

import httpx

SYNTHETIC_RESUME_LINES = [
    "Aarav Sharma - Senior Backend Engineer (Synthetic Resume)",
    "Email: aarav.sharma.synthetic@example.com | Phone: +91-9888000001 | Bengaluru, India",
    "LinkedIn: https://linkedin.com/in/aarav-sharma-synthetic | GitHub: https://github.com/aarav-sharma-synthetic",
    "SUMMARY",
    "Senior Backend Engineer with 6 years of experience in Python, FastAPI, PostgreSQL, pgvector, and Redis.",
    "Expected CTC: 24 LPA | Notice Period: 30 Days | Visa Sponsorship: No | Willing to Relocate: Yes",
    "WORK EXPERIENCE",
    "FinTech Corp - Senior Backend Engineer (Bengaluru, India | 01/2023 - Present)",
    "- Built Python FastAPI microservices and pgvector search pipelines serving 2M+ requests/day.",
    "CloudSys - Backend Software Engineer (Bengaluru, India | 06/2020 - 12/2022)",
    "- Designed PostgreSQL data models, Redis caching layers, and CI/CD automation pipelines.",
    "EDUCATION",
    "NIT Surathkal (Synthetic) - B.Tech in Computer Science (2014-2018) | GPA: 8.7/10",
    "SKILLS",
    "Python, FastAPI, PostgreSQL, pgvector, Redis, Docker, SQLAlchemy, LangGraph",
    "Note: 100% synthetic candidate document generated for HireLoop AI development.",
]


def _escape_pdf_text(text: str) -> str:
    ascii_text = "".join(ch if 32 <= ord(ch) <= 126 else " " for ch in text)
    return ascii_text.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")


def build_synthetic_resume_pdf(lines: list[str]) -> bytes:
    """Create a minimal valid %PDF-1.4 binary with exact byte offsets."""
    commands = ["BT", "/F1 10.5 Tf", "50 748 Td", "15 TL"]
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


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Seed synthetic Aarav Sharma resume into HireLoop AI backend."
    )
    parser.add_argument(
        "--base-url",
        default="http://127.0.0.1:8000",
        help="Running HireLoop AI backend URL (default: http://127.0.0.1:8000)",
    )
    parser.add_argument(
        "--token",
        default="dev-token-cand_01_aarav",
        help="Bearer auth token (default: dev-token-cand_01_aarav)",
    )
    args = parser.parse_args()

    pdf_bytes = build_synthetic_resume_pdf(SYNTHETIC_RESUME_LINES)
    url = f"{args.base_url.rstrip('/')}/api/v1/profile/resume"

    try:
        response = httpx.post(
            url,
            headers={"Authorization": f"Bearer {args.token}"},
            files={"file": ("Candidate_1_Resume.pdf", pdf_bytes, "application/pdf")},
            data={"doc_type": "resume"},
            timeout=15.0,
        )
        response.raise_for_status()
    except httpx.HTTPError as exc:
        print(f"[HireLoop] Failed to seed resume: {exc}", file=sys.stderr)
        return 1

    body = response.json()
    summary = {
        "candidate_id": body.get("candidate_id"),
        "parser_engine": body.get("parser_engine"),
        "chunks_indexed": body.get("chunks_indexed"),
        "work_experiences_count": len(body.get("work_experiences") or []),
        "educations_count": len(body.get("educations") or []),
        "attributes_keys": sorted((body.get("profile") or {}).get("attributes", {}).keys()),
    }
    print("[HireLoop] Synthetic Candidate 1 seeded successfully:")
    print(json.dumps(summary, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
