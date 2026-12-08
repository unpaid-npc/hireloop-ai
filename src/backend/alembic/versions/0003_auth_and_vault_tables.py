"""Add strictly additive auth, SMTP OTP, extension linking, and document vault tables.

Revision ID: 0003_auth_and_vault_tables
Revises: 0002_phase_b_tables
Create Date: 2026-12-03 10:30:00
"""

from __future__ import annotations

import sqlalchemy as sa

from alembic import op

revision = "0003_auth_and_vault_tables"
down_revision = "0002_phase_b_tables"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "users",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column("candidate_id", sa.String(length=64), nullable=False),
        sa.Column("full_name", sa.String(length=160), nullable=False),
        sa.Column("email", sa.String(length=255), nullable=False),
        sa.Column("password_hash", sa.String(length=255), nullable=False),
        sa.Column("email_verified", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("email", name="uq_users_email"),
        sa.UniqueConstraint("candidate_id", name="uq_users_candidate_id"),
    )
    op.create_index("ix_users_email", "users", ["email"])
    op.create_index("ix_users_candidate_id", "users", ["candidate_id"])

    op.create_table(
        "email_otps",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column("email", sa.String(length=255), nullable=False),
        sa.Column("otp_salt", sa.String(length=64), nullable=False),
        sa.Column("otp_hash", sa.String(length=64), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("last_sent_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("failed_attempts", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("locked", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.UniqueConstraint("email", name="uq_email_otps_email"),
    )
    op.create_index("ix_email_otps_email", "email_otps", ["email"])

    op.create_table(
        "revoked_tokens",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column("token_hash", sa.String(length=64), nullable=False),
        sa.Column("candidate_id", sa.String(length=64), nullable=False),
        sa.Column("revoked_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("token_hash", name="uq_revoked_tokens_token_hash"),
    )
    op.create_index("ix_revoked_tokens_token_hash", "revoked_tokens", ["token_hash"])
    op.create_index("ix_revoked_tokens_candidate_id", "revoked_tokens", ["candidate_id"])

    op.create_table(
        "extension_links",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column(
            "candidate_id",
            sa.String(length=64),
            sa.ForeignKey("candidates.candidate_id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("link_code", sa.String(length=128), nullable=True),
        sa.Column("link_code_expires_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("is_linked", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("linked_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("extension_version", sa.String(length=32), nullable=True),
        sa.Column("extension_token_hash", sa.String(length=64), nullable=True),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("link_code", name="uq_extension_links_link_code"),
    )
    op.create_index("ix_extension_links_candidate_id", "extension_links", ["candidate_id"])
    op.create_index("ix_extension_links_link_code", "extension_links", ["link_code"])

    op.create_table(
        "candidate_documents",
        sa.Column("document_id", sa.String(length=64), primary_key=True),
        sa.Column(
            "candidate_id",
            sa.String(length=64),
            sa.ForeignKey("candidates.candidate_id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("filename", sa.String(length=255), nullable=False),
        sa.Column("mime_type", sa.String(length=120), nullable=False),
        sa.Column("doc_category", sa.String(length=32), nullable=False, server_default="other"),
        sa.Column("size_bytes", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("status", sa.String(length=32), nullable=False, server_default="indexed"),
        sa.Column("extracted_text", sa.Text(), nullable=False, server_default=""),
        sa.Column("uploaded_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_candidate_documents_candidate_id", "candidate_documents", ["candidate_id"])

    op.create_table(
        "candidate_facts",
        sa.Column("fact_id", sa.String(length=64), primary_key=True),
        sa.Column(
            "candidate_id",
            sa.String(length=64),
            sa.ForeignKey("candidates.candidate_id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "source_document_id",
            sa.String(length=64),
            sa.ForeignKey("candidate_documents.document_id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("source_filename", sa.String(length=255), nullable=False),
        sa.Column("fact_key", sa.String(length=128), nullable=False),
        sa.Column("fact_label", sa.String(length=160), nullable=False),
        sa.Column("fact_value", sa.Text(), nullable=False),
        sa.Column("source_excerpt", sa.String(length=320), nullable=True),
        sa.Column("confidence", sa.Float(), nullable=False, server_default="0.92"),
        sa.Column(
            "approval_status",
            sa.String(length=32),
            nullable=False,
            server_default="pending_review",
        ),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_candidate_facts_candidate_id", "candidate_facts", ["candidate_id"])
    op.create_index(
        "ix_candidate_facts_source_document_id",
        "candidate_facts",
        ["source_document_id"],
    )
    op.create_index("ix_candidate_facts_fact_key", "candidate_facts", ["fact_key"])
    op.create_index("ix_candidate_facts_approval_status", "candidate_facts", ["approval_status"])


def downgrade() -> None:
    op.drop_index("ix_candidate_facts_approval_status", table_name="candidate_facts")
    op.drop_index("ix_candidate_facts_fact_key", table_name="candidate_facts")
    op.drop_index("ix_candidate_facts_source_document_id", table_name="candidate_facts")
    op.drop_index("ix_candidate_facts_candidate_id", table_name="candidate_facts")
    op.drop_table("candidate_facts")

    op.drop_index("ix_candidate_documents_candidate_id", table_name="candidate_documents")
    op.drop_table("candidate_documents")

    op.drop_index("ix_extension_links_link_code", table_name="extension_links")
    op.drop_index("ix_extension_links_candidate_id", table_name="extension_links")
    op.drop_table("extension_links")

    op.drop_index("ix_revoked_tokens_candidate_id", table_name="revoked_tokens")
    op.drop_index("ix_revoked_tokens_token_hash", table_name="revoked_tokens")
    op.drop_table("revoked_tokens")

    op.drop_index("ix_email_otps_email", table_name="email_otps")
    op.drop_table("email_otps")

    op.drop_index("ix_users_candidate_id", table_name="users")
    op.drop_index("ix_users_email", table_name="users")
    op.drop_table("users")