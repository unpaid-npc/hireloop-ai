"""Add file_bytes column to candidate_documents for tenant-scoped downloads.

Revision ID: 0004_candidate_document_file_bytes
Revises: 0003_auth_and_vault_tables
Create Date: 2026-12-03 18:00:00
"""

from __future__ import annotations

import sqlalchemy as sa

from alembic import op

revision = "0004_candidate_document_file_bytes"
down_revision = "0003_auth_and_vault_tables"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "candidate_documents",
        sa.Column("file_bytes", sa.LargeBinary(), nullable=True),
    )


def downgrade() -> None:
    op.drop_column("candidate_documents", "file_bytes")
