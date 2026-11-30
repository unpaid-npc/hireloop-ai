from __future__ import annotations

from datetime import UTC, datetime
from typing import Any

from sqlalchemy import (
    Boolean,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    String,
    Text,
    UniqueConstraint,
    false,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base
from app.db.types import EmbeddingVector, PortableJSON


def _utcnow() -> datetime:
    return datetime.now(UTC)


class Candidate(Base):
    __tablename__ = "candidates"

    candidate_id: Mapped[str] = mapped_column(String(64), primary_key=True)
    first_name: Mapped[str] = mapped_column(String(120), default="", nullable=False)
    middle_name: Mapped[str | None] = mapped_column(String(120), nullable=True)
    last_name: Mapped[str] = mapped_column(String(120), default="", nullable=False)
    email: Mapped[str] = mapped_column(String(255), default="", nullable=False)
    phone_code: Mapped[str] = mapped_column(String(16), default="+91", nullable=False)
    phone_number: Mapped[str] = mapped_column(String(40), default="", nullable=False)
    street_address: Mapped[str] = mapped_column(String(255), default="", nullable=False)
    city: Mapped[str] = mapped_column(String(120), default="", nullable=False)
    state: Mapped[str] = mapped_column(String(120), default="", nullable=False)
    pincode: Mapped[str] = mapped_column(String(32), default="", nullable=False)
    country: Mapped[str] = mapped_column(String(120), default="", nullable=False)
    linkedin_url: Mapped[str] = mapped_column(String(512), default="", nullable=False)
    github_url: Mapped[str] = mapped_column(String(512), default="", nullable=False)
    portfolio_url: Mapped[str] = mapped_column(String(512), default="", nullable=False)
    total_experience_years: Mapped[float] = mapped_column(
        Float,
        default=0.0,
        nullable=False,
    )
    attributes_jsonb: Mapped[dict[str, Any]] = mapped_column(
        PortableJSON,
        default=dict,
        nullable=False,
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=_utcnow,
        nullable=False,
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=_utcnow,
        onupdate=_utcnow,
        nullable=False,
    )

    work_experiences: Mapped[list[WorkExperience]] = relationship(
        back_populates="candidate",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )
    educations: Mapped[list[Education]] = relationship(
        back_populates="candidate",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )
    resume_semantic_chunks: Mapped[list[ResumeSemanticChunk]] = relationship(
        back_populates="candidate",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )
    learned_qa_vectors: Mapped[list[LearnedQaVector]] = relationship(
        back_populates="candidate",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )


class WorkExperience(Base):
    __tablename__ = "work_experiences"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    candidate_id: Mapped[str] = mapped_column(
        String(64),
        ForeignKey("candidates.candidate_id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    company_name: Mapped[str] = mapped_column(String(200), nullable=False)
    job_title: Mapped[str] = mapped_column(String(200), nullable=False)
    employment_type: Mapped[str | None] = mapped_column(String(64), nullable=True)
    location: Mapped[str | None] = mapped_column(String(200), nullable=True)
    start_month: Mapped[int | None] = mapped_column(Integer, nullable=True)
    start_year: Mapped[int | None] = mapped_column(Integer, nullable=True)
    end_month: Mapped[int | None] = mapped_column(Integer, nullable=True)
    end_year: Mapped[int | None] = mapped_column(Integer, nullable=True)
    is_current_role: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    summary_text: Mapped[str] = mapped_column(Text, default="", nullable=False)
    key_skills_array: Mapped[list[str]] = mapped_column(
        PortableJSON,
        default=list,
        nullable=False,
    )

    candidate: Mapped[Candidate] = relationship(back_populates="work_experiences")


class Education(Base):
    __tablename__ = "educations"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    candidate_id: Mapped[str] = mapped_column(
        String(64),
        ForeignKey("candidates.candidate_id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    institution_name: Mapped[str] = mapped_column(String(255), nullable=False)
    degree_level: Mapped[str] = mapped_column(String(120), nullable=False)
    specialization: Mapped[str | None] = mapped_column(String(200), nullable=True)
    gpa_or_percentage: Mapped[str | None] = mapped_column(String(32), nullable=True)
    start_year: Mapped[int | None] = mapped_column(Integer, nullable=True)
    graduation_year: Mapped[int | None] = mapped_column(Integer, nullable=True)

    candidate: Mapped[Candidate] = relationship(back_populates="educations")


class AtsDomainMapping(Base):
    __tablename__ = "ats_domain_mappings"
    __table_args__ = (
        UniqueConstraint(
            "hostname",
            "normalized_label_hash",
            name="uq_ats_domain_host_label_hash",
        ),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    hostname: Mapped[str] = mapped_column(String(255), index=True, nullable=False)
    normalized_label_hash: Mapped[str] = mapped_column(
        String(64),
        index=True,
        nullable=False,
    )
    internal_schema_key: Mapped[str] = mapped_column(String(120), nullable=False)
    is_verified: Mapped[bool] = mapped_column(
        Boolean,
        default=False,
        server_default=false(),
        nullable=False,
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=_utcnow,
        nullable=False,
    )


class ResumeSemanticChunk(Base):
    __tablename__ = "resume_semantic_chunks"

    chunk_id: Mapped[str] = mapped_column(String(128), primary_key=True)
    candidate_id: Mapped[str] = mapped_column(
        String(64),
        ForeignKey("candidates.candidate_id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    source_section: Mapped[str] = mapped_column(String(64), nullable=False)
    content_text: Mapped[str] = mapped_column(Text, nullable=False)
    embedding: Mapped[list[float] | None] = mapped_column(
        EmbeddingVector(1024),
        nullable=True,
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=_utcnow,
        nullable=False,
    )

    candidate: Mapped[Candidate] = relationship(back_populates="resume_semantic_chunks")


class LearnedQaVector(Base):
    __tablename__ = "learned_qa_vectors"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    candidate_id: Mapped[str] = mapped_column(
        String(64),
        ForeignKey("candidates.candidate_id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    portal_domain: Mapped[str] = mapped_column(String(255), nullable=False)
    label_text: Mapped[str] = mapped_column(String(300), nullable=False)
    normalized_label_hash: Mapped[str] = mapped_column(
        String(64),
        index=True,
        nullable=False,
    )
    field_type: Mapped[str] = mapped_column(String(32), nullable=False)
    answer_value: Mapped[str] = mapped_column(Text, nullable=False)
    category: Mapped[str] = mapped_column(
        String(32),
        default="REUSABLE_FACT",
        nullable=False,
    )
    embedding: Mapped[list[float] | None] = mapped_column(
        EmbeddingVector(1024),
        nullable=True,
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=_utcnow,
        nullable=False,
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=_utcnow,
        onupdate=_utcnow,
        nullable=False,
    )

    candidate: Mapped[Candidate] = relationship(back_populates="learned_qa_vectors")
