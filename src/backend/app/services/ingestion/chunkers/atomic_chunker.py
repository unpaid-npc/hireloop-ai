from __future__ import annotations

import math

from app.schemas.ingestion import (
    AtomicChunk,
    EducationExtract,
    ParsedResumeSchema,
    ProjectExtract,
    WorkExperienceExtract,
)


def _clean_items(items: list[str]) -> list[str]:
    """Strip whitespace and remove blank entries while preserving order."""
    return [item.strip() for item in items if item and item.strip()]


def _split_achievements(achievements: list[str], max_single_chunk: int = 5) -> list[list[str]]:
    """Split >5 achievements into balanced groups of 3-4 bullets."""
    cleaned = _clean_items(achievements)
    if len(cleaned) <= max_single_chunk:
        return [cleaned]

    num_groups = math.ceil(len(cleaned) / 4)
    base_size, remainder = divmod(len(cleaned), num_groups)

    groups: list[list[str]] = []
    start = 0
    for idx in range(num_groups):
        size = base_size + (1 if idx < remainder else 0)
        groups.append(cleaned[start : start + size])
        start += size
    return groups


class AtomicResumeChunker:
    """Pure-Python deterministic chunker that converts ParsedResumeSchema into AtomicChunks."""

    def chunk(
        self,
        parsed: ParsedResumeSchema,
        candidate_id: str,
        source_file: str,
    ) -> list[AtomicChunk]:
        """Build deterministic, context-enriched atomic chunks for all resume sections."""
        candidate_name = (
            f"{parsed.profile.first_name} {parsed.profile.last_name}".strip()
            or "Unknown Candidate"
        )

        chunks: list[AtomicChunk] = []
        chunks.extend(
            self._chunk_work_experiences(
                experiences=parsed.work_experiences,
                candidate_id=candidate_id,
                candidate_name=candidate_name,
                source_file=source_file,
            )
        )
        chunks.extend(
            self._chunk_projects(
                projects=parsed.projects,
                candidate_id=candidate_id,
                candidate_name=candidate_name,
                source_file=source_file,
            )
        )
        chunks.extend(
            self._chunk_educations(
                educations=parsed.educations,
                candidate_id=candidate_id,
                candidate_name=candidate_name,
                source_file=source_file,
            )
        )

        skills_chunk = self._chunk_core_skills(
            core_skills=parsed.profile.core_skills,
            candidate_id=candidate_id,
            candidate_name=candidate_name,
            source_file=source_file,
        )
        if skills_chunk is not None:
            chunks.append(skills_chunk)

        return [
            chunk
            for chunk in chunks
            if chunk.raw_text.strip() and chunk.enriched_text.strip()
        ]

    def _chunk_work_experiences(
        self,
        experiences: list[WorkExperienceExtract],
        candidate_id: str,
        candidate_name: str,
        source_file: str,
    ) -> list[AtomicChunk]:
        chunks: list[AtomicChunk] = []
        counter = 0

        for exp_idx, exp in enumerate(experiences, start=1):
            company = exp.company_name.strip()
            title = exp.job_title.strip()
            skills = _clean_items(exp.skills)
            achievement_groups = _split_achievements(exp.achievements)

            if not company and not title and not skills and not any(achievement_groups):
                continue

            start_date = (exp.start_date or "").strip() or "N/A"
            if exp.is_current_role:
                end_date = (exp.end_date or "").strip() or "Present"
            else:
                end_date = (exp.end_date or "").strip() or "N/A"

            skills_str = ", ".join(skills) if skills else "N/A"
            total_parts = len(achievement_groups)

            for part_idx, group in enumerate(achievement_groups, start=1):
                counter += 1
                details_str = "; ".join(group) if group else "N/A"
                raw_lines = [f"{title} at {company} ({start_date} - {end_date})".strip()]
                if skills:
                    raw_lines.append(f"Skills: {skills_str}")
                raw_lines.extend(f"- {bullet}" for bullet in group)
                raw_text = "\n".join(raw_lines).strip()

                enriched_text = (
                    f"Candidate: {candidate_name} | Section: work_experience | "
                    f"Role: {title} at {company} ({start_date} - {end_date}) | "
                    f"Tech: {skills_str} | Details: {details_str}"
                )

                chunks.append(
                    AtomicChunk(
                        chunk_id=f"{candidate_id}_exp_{counter:02d}",
                        candidate_id=candidate_id,
                        section_type="work_experience",
                        source_file=source_file,
                        raw_text=raw_text,
                        enriched_text=enriched_text,
                        metadata={
                            "company_name": company,
                            "job_title": title,
                            "employment_type": exp.employment_type,
                            "location": exp.location,
                            "start_date": exp.start_date,
                            "end_date": end_date if exp.is_current_role else exp.end_date,
                            "is_current_role": exp.is_current_role,
                            "skills": skills,
                            "experience_index": exp_idx,
                            "part_index": part_idx,
                            "total_parts": total_parts,
                        },
                    )
                )

        return chunks

    def _chunk_projects(
        self,
        projects: list[ProjectExtract],
        candidate_id: str,
        candidate_name: str,
        source_file: str,
    ) -> list[AtomicChunk]:
        chunks: list[AtomicChunk] = []
        counter = 0

        for proj_idx, project in enumerate(projects, start=1):
            name = project.project_name.strip()
            tech_stack = _clean_items(project.tech_stack)
            highlights = _clean_items(project.highlights)

            if not name and not tech_stack and not highlights:
                continue

            counter += 1
            tech_str = ", ".join(tech_stack) if tech_stack else "N/A"
            details_str = "; ".join(highlights) if highlights else "N/A"

            raw_lines = [name] if name else []
            if project.role and project.role.strip():
                raw_lines.append(f"Role: {project.role.strip()}")
            if tech_stack:
                raw_lines.append(f"Tech Stack: {tech_str}")
            raw_lines.extend(f"- {item}" for item in highlights)
            raw_text = "\n".join(raw_lines).strip()

            enriched_text = (
                f"Candidate: {candidate_name} | Section: project | "
                f"Project: {name} | Tech: {tech_str} | Details: {details_str}"
            )

            chunks.append(
                AtomicChunk(
                    chunk_id=f"{candidate_id}_proj_{counter:02d}",
                    candidate_id=candidate_id,
                    section_type="project",
                    source_file=source_file,
                    raw_text=raw_text,
                    enriched_text=enriched_text,
                    metadata={
                        "project_name": name,
                        "role": project.role,
                        "tech_stack": tech_stack,
                        "project_index": proj_idx,
                    },
                )
            )

        return chunks

    def _chunk_educations(
        self,
        educations: list[EducationExtract],
        candidate_id: str,
        candidate_name: str,
        source_file: str,
    ) -> list[AtomicChunk]:
        chunks: list[AtomicChunk] = []
        counter = 0

        for edu_idx, edu in enumerate(educations, start=1):
            institution = edu.institution_name.strip()
            degree = (edu.degree_level or "").strip()
            specialization = (edu.specialization or "").strip()
            gpa = (edu.gpa_or_percentage or "").strip()

            if not institution and not degree and not specialization:
                continue

            counter += 1
            degree_parts = [part for part in (degree, specialization) if part]
            degree_str = " in ".join(degree_parts) if degree_parts else "N/A"

            if edu.start_year and edu.graduation_year:
                years_str = f"{edu.start_year} - {edu.graduation_year}"
            elif edu.graduation_year:
                years_str = str(edu.graduation_year)
            elif edu.start_year:
                years_str = f"{edu.start_year} - Present"
            else:
                years_str = "N/A"

            raw_parts = [part for part in (institution, degree_str if degree_str != "N/A" else "") if part]
            if years_str != "N/A":
                raw_parts.append(f"({years_str})")
            if gpa:
                raw_parts.append(f"GPA/Score: {gpa}")
            raw_text = " | ".join(raw_parts).strip()

            enriched_text = (
                f"Candidate: {candidate_name} | Section: education | "
                f"Institution: {institution} | Degree: {degree_str} | "
                f"Years: {years_str} | Score: {gpa or 'N/A'}"
            )

            chunks.append(
                AtomicChunk(
                    chunk_id=f"{candidate_id}_edu_{counter:02d}",
                    candidate_id=candidate_id,
                    section_type="education",
                    source_file=source_file,
                    raw_text=raw_text,
                    enriched_text=enriched_text,
                    metadata={
                        "institution_name": institution,
                        "degree_level": edu.degree_level,
                        "specialization": edu.specialization,
                        "gpa_or_percentage": edu.gpa_or_percentage,
                        "start_year": edu.start_year,
                        "graduation_year": edu.graduation_year,
                        "education_index": edu_idx,
                    },
                )
            )

        return chunks

    def _chunk_core_skills(
        self,
        core_skills: list[str],
        candidate_id: str,
        candidate_name: str,
        source_file: str,
    ) -> AtomicChunk | None:
        cleaned_skills = _clean_items(core_skills)
        if not cleaned_skills:
            return None

        skills_csv = ", ".join(cleaned_skills)
        return AtomicChunk(
            chunk_id=f"{candidate_id}_skills_01",
            candidate_id=candidate_id,
            section_type="core_skills",
            source_file=source_file,
            raw_text=skills_csv,
            enriched_text=(
                f"Candidate: {candidate_name} | Section: core_skills | Skills: {skills_csv}"
            ),
            metadata={"skills": cleaned_skills},
        )
