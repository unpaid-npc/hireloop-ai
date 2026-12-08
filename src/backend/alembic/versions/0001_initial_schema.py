"""Initial 6-table HireLoop AI schema with pgvector HNSW support.

Revision ID: 0001_initial_schema
Revises:
Create Date: 2026-11-22 14:05:00
"""

from __future__ import annotations

import sqlalchemy as sa

from alembic import op
from app.db.types import EmbeddingVector, PortableJSON

revision = "0001_initial_schema"
down_revision = None
branch_labels = None
depends_on = None


def upgrade() -> None:
    bind = op.get_bind()
    is_postgres = bind.dialect.name == "postgresql"

    if is_postgres:
        op.execute("CREATE EXTENSION IF NOT EXISTS vector")

    op.create_table(
        "candidates",
        sa.Column("candidate_id", sa.String(length=64), primary_key=True),
        sa.Column("first_name", sa.String(length=120), nullable=False, server_default=""),
        sa.Column("middle_name", sa.String(length=120), nullable=True),
        sa.Column("last_name", sa.String(length=120), nullable=False, server_default=""),
        sa.Column("email", sa.String(length=255), nullable=False, server_default=""),
        sa.Column("phone_code", sa.String(length=16), nullable=False, server_default="+91"),
        sa.Column("phone_number", sa.String(length=40), nullable=False, server_default=""),
        sa.Column("street_address", sa.String(length=255), nullable=False, server_default=""),
        sa.Column("city", sa.String(length=120), nullable=False, server_default=""),
        sa.Column("state", sa.String(length=120), nullable=False, server_default=""),
        sa.Column("pincode", sa.String(length=32), nullable=False, server_default=""),
        sa.Column("country", sa.String(length=120), nullable=False, server_default=""),
        sa.Column("linkedin_url", sa.String(length=512), nullable=False, server_default=""),
        sa.Column("github_url", sa.String(length=512), nullable=False, server_default=""),
        sa.Column("portfolio_url", sa.String(length=512), nullable=False, server_default=""),
        sa.Column("total_experience_years", sa.Float(), nullable=False, server_default="0"),
        sa.Column("attributes_jsonb", PortableJSON, nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        if_not_exists=True,
    )

    op.create_table(
        "work_experiences",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column(
            "candidate_id",
            sa.String(length=64),
            sa.ForeignKey("candidates.candidate_id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("company_name", sa.String(length=200), nullable=False),
        sa.Column("job_title", sa.String(length=200), nullable=False),
        sa.Column("employment_type", sa.String(length=64), nullable=True),
        sa.Column("location", sa.String(length=200), nullable=True),
        sa.Column("start_month", sa.Integer(), nullable=True),
        sa.Column("start_year", sa.Integer(), nullable=True),
        sa.Column("end_month", sa.Integer(), nullable=True),
        sa.Column("end_year", sa.Integer(), nullable=True),
        sa.Column("is_current_role", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("summary_text", sa.Text(), nullable=False, server_default=""),
        sa.Column("key_skills_array", PortableJSON, nullable=False),
        if_not_exists=True,
    )
    op.create_index(
        "ix_work_experiences_candidate_id",
        "work_experiences",
        ["candidate_id"],
        if_not_exists=True,
    )

    op.create_table(
        "educations",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column(
            "candidate_id",
            sa.String(length=64),
            sa.ForeignKey("candidates.candidate_id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("institution_name", sa.String(length=255), nullable=False),
        sa.Column("degree_level", sa.String(length=120), nullable=False),
        sa.Column("specialization", sa.String(length=200), nullable=True),
        sa.Column("gpa_or_percentage", sa.String(length=32), nullable=True),
        sa.Column("start_year", sa.Integer(), nullable=True),
        sa.Column("graduation_year", sa.Integer(), nullable=True),
        if_not_exists=True,
    )
    op.create_index(
        "ix_educations_candidate_id",
        "educations",
        ["candidate_id"],
        if_not_exists=True,
    )

    op.create_table(
        "ats_domain_mappings",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column("hostname", sa.String(length=255), nullable=False),
        sa.Column("normalized_label_hash", sa.String(length=64), nullable=False),
        sa.Column("internal_schema_key", sa.String(length=120), nullable=False),
        sa.Column("is_verified", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint(
            "hostname",
            "normalized_label_hash",
            name="uq_ats_domain_host_label_hash",
        ),
        if_not_exists=True,
    )
    op.create_index(
        "ix_ats_domain_mappings_hostname",
        "ats_domain_mappings",
        ["hostname"],
        if_not_exists=True,
    )
    op.create_index(
        "ix_ats_domain_mappings_normalized_label_hash",
        "ats_domain_mappings",
        ["normalized_label_hash"],
        if_not_exists=True,
    )

    op.create_table(
        "resume_semantic_chunks",
        sa.Column("chunk_id", sa.String(length=128), primary_key=True),
        sa.Column(
            "candidate_id",
            sa.String(length=64),
            sa.ForeignKey("candidates.candidate_id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("source_section", sa.String(length=64), nullable=False),
        sa.Column("content_text", sa.Text(), nullable=False),
        sa.Column("embedding", EmbeddingVector(1024), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        if_not_exists=True,
    )
    op.create_index(
        "ix_resume_semantic_chunks_candidate_id",
        "resume_semantic_chunks",
        ["candidate_id"],
        if_not_exists=True,
    )

    op.create_table(
        "learned_qa_vectors",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column(
            "candidate_id",
            sa.String(length=64),
            sa.ForeignKey("candidates.candidate_id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("portal_domain", sa.String(length=255), nullable=False),
        sa.Column("label_text", sa.String(length=300), nullable=False),
        sa.Column("normalized_label_hash", sa.String(length=64), nullable=False),
        sa.Column("field_type", sa.String(length=32), nullable=False),
        sa.Column("answer_value", sa.Text(), nullable=False),
        sa.Column(
            "category",
            sa.String(length=32),
            nullable=False,
            server_default="REUSABLE_FACT",
        ),
        sa.Column("embedding", EmbeddingVector(1024), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        if_not_exists=True,
    )
    op.create_index(
        "ix_learned_qa_vectors_candidate_id",
        "learned_qa_vectors",
        ["candidate_id"],
        if_not_exists=True,
    )
    op.create_index(
        "ix_learned_qa_vectors_normalized_label_hash",
        "learned_qa_vectors",
        ["normalized_label_hash"],
        if_not_exists=True,
    )

    if is_postgres:
        op.execute(
            "CREATE INDEX IF NOT EXISTS ix_resume_semantic_chunks_embedding_hnsw "
            "ON resume_semantic_chunks USING hnsw (embedding vector_cosine_ops)"
        )
        op.execute(
            "CREATE INDEX IF NOT EXISTS ix_learned_qa_vectors_embedding_hnsw "
            "ON learned_qa_vectors USING hnsw (embedding vector_cosine_ops)"
        )


def downgrade() -> None:
    bind = op.get_bind()
    if bind.dialect.name == "postgresql":
        op.execute("DROP INDEX IF EXISTS ix_learned_qa_vectors_embedding_hnsw")
        op.execute("DROP INDEX IF EXISTS ix_resume_semantic_chunks_embedding_hnsw")

    op.drop_index(
        "ix_learned_qa_vectors_normalized_label_hash",
        table_name="learned_qa_vectors",
    )
    op.drop_index(
        "ix_learned_qa_vectors_candidate_id",
        table_name="learned_qa_vectors",
    )
    op.drop_table("learned_qa_vectors")

    op.drop_index(
        "ix_resume_semantic_chunks_candidate_id",
        table_name="resume_semantic_chunks",
    )
    op.drop_table("resume_semantic_chunks")

    op.drop_index(
        "ix_ats_domain_mappings_normalized_label_hash",
        table_name="ats_domain_mappings",
    )
    op.drop_index(
        "ix_ats_domain_mappings_hostname",
        table_name="ats_domain_mappings",
    )
    op.drop_table("ats_domain_mappings")

    op.drop_index("ix_educations_candidate_id", table_name="educations")
    op.drop_table("educations")

    op.drop_index(
        "ix_work_experiences_candidate_id",
        table_name="work_experiences",
    )
    op.drop_table("work_experiences")

    op.drop_table("candidates")
