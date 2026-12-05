"""Add strictly additive Phase B tables for job postings, evaluations, tailored resumes, and applications.

Revision ID: 0002_phase_b_tables
Revises: 0001_initial_schema
Create Date: 2026-12-02 14:35:00
"""

from __future__ import annotations

import sqlalchemy as sa

from alembic import op
from app.db.types import PortableJSON

revision = "0002_phase_b_tables"
down_revision = "0001_initial_schema"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "job_postings",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column("company", sa.String(length=200), nullable=False),
        sa.Column("role", sa.String(length=255), nullable=False),
        sa.Column(
            "ats_provider",
            sa.String(length=64),
            nullable=False,
            server_default="unknown",
        ),
        sa.Column("canonical_url", sa.String(length=1024), nullable=False),
        sa.Column("location", sa.String(length=255), nullable=True),
        sa.Column("workplace_type", sa.String(length=64), nullable=True),
        sa.Column("salary_text", sa.String(length=200), nullable=True),
        sa.Column(
            "is_repost_flag",
            sa.Boolean(),
            nullable=False,
            server_default=sa.false(),
        ),
        sa.Column("raw_jd_text", sa.Text(), nullable=False, server_default=""),
        sa.Column("discovered_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("canonical_url", name="uq_job_postings_canonical_url"),
    )
    op.create_index("ix_job_postings_company", "job_postings", ["company"])
    op.create_index("ix_job_postings_canonical_url", "job_postings", ["canonical_url"])

    op.create_table(
        "job_evaluations",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column(
            "candidate_id",
            sa.String(length=64),
            sa.ForeignKey("candidates.candidate_id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "job_id",
            sa.Integer(),
            sa.ForeignKey("job_postings.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("global_score", sa.Float(), nullable=True),
        sa.Column("grade", sa.String(length=32), nullable=True),
        sa.Column(
            "final_decision",
            sa.String(length=64),
            nullable=False,
            server_default="Review",
        ),
        sa.Column("blocks_json", PortableJSON, nullable=False),
        sa.Column("machine_summary_json", PortableJSON, nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint(
            "candidate_id",
            "job_id",
            name="uq_job_evaluations_candidate_job",
        ),
    )
    op.create_index("ix_job_evaluations_candidate_id", "job_evaluations", ["candidate_id"])
    op.create_index("ix_job_evaluations_job_id", "job_evaluations", ["job_id"])

    op.create_table(
        "tailored_resumes",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column(
            "candidate_id",
            sa.String(length=64),
            sa.ForeignKey("candidates.candidate_id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "job_id",
            sa.Integer(),
            sa.ForeignKey("job_postings.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("pdf_path", sa.String(length=512), nullable=True),
        sa.Column("pdf_sha256", sa.String(length=64), nullable=True),
        sa.Column("pdf_size_bytes", sa.Integer(), nullable=True),
        sa.Column("page_count", sa.Integer(), nullable=True),
        sa.Column(
            "template_used",
            sa.String(length=64),
            nullable=False,
            server_default="default",
        ),
        sa.Column("matched_keywords_json", PortableJSON, nullable=False),
        sa.Column(
            "fact_gate_passed",
            sa.Boolean(),
            nullable=False,
            server_default=sa.false(),
        ),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_tailored_resumes_candidate_id", "tailored_resumes", ["candidate_id"])
    op.create_index("ix_tailored_resumes_job_id", "tailored_resumes", ["job_id"])

    op.create_table(
        "applications",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column(
            "candidate_id",
            sa.String(length=64),
            sa.ForeignKey("candidates.candidate_id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "job_id",
            sa.Integer(),
            sa.ForeignKey("job_postings.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "tailored_resume_id",
            sa.Integer(),
            sa.ForeignKey("tailored_resumes.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column(
            "status",
            sa.String(length=32),
            nullable=False,
            server_default="saved",
        ),
        sa.Column("applied_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("notes", sa.Text(), nullable=False, server_default=""),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint(
            "candidate_id",
            "job_id",
            name="uq_applications_candidate_job",
        ),
    )
    op.create_index("ix_applications_candidate_id", "applications", ["candidate_id"])
    op.create_index("ix_applications_job_id", "applications", ["job_id"])
    op.create_index("ix_applications_status", "applications", ["status"])


def downgrade() -> None:
    op.drop_index("ix_applications_status", table_name="applications")
    op.drop_index("ix_applications_job_id", table_name="applications")
    op.drop_index("ix_applications_candidate_id", table_name="applications")
    op.drop_table("applications")

    op.drop_index("ix_tailored_resumes_job_id", table_name="tailored_resumes")
    op.drop_index("ix_tailored_resumes_candidate_id", table_name="tailored_resumes")
    op.drop_table("tailored_resumes")

    op.drop_index("ix_job_evaluations_job_id", table_name="job_evaluations")
    op.drop_index("ix_job_evaluations_candidate_id", table_name="job_evaluations")
    op.drop_table("job_evaluations")

    op.drop_index("ix_job_postings_canonical_url", table_name="job_postings")
    op.drop_index("ix_job_postings_company", table_name="job_postings")
    op.drop_table("job_postings")