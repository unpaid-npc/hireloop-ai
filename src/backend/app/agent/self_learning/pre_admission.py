from __future__ import annotations

from app.schemas.field_mapping import DistilledField
from app.schemas.learning import (
    PreAdmissionDecision,
    SanitizedEdit,
    UserFieldEdit,
)
from app.services.guardrails import is_sensitive_or_legal_field, sanitize_dom_text

# Strictly mutable string columns on `Candidate` (app/db/models.py).
# NEVER include primary keys, `candidate_id`, `email`, auth fields, or timestamps.
ALLOWED_CORE_PROFILE_COLUMNS: frozenset[str] = frozenset(
    {
        "first_name",
        "middle_name",
        "last_name",
        "phone_code",
        "phone_number",
        "street_address",
        "city",
        "state",
        "pincode",
        "country",
        "linkedin_url",
        "github_url",
        "portfolio_url",
    }
)

# Strictly mutable keys permitted inside `Candidate.attributes_jsonb`.
ALLOWED_CORE_ATTRIBUTES_KEYS: frozenset[str] = frozenset(
    {
        "expected_ctc",
        "current_ctc",
        "notice_period",
        "notice_period_days",
        "willing_to_relocate",
        "work_authorization",
        "years_of_experience",
        "preferred_locations",
        "visa_sponsorship",
        "requires_visa_sponsorship",
        "current_title",
        "location",
    }
)

EMPTY_EDIT_REJECT_REASON = "Empty label or edit value"
UNCHANGED_EDIT_REJECT_REASON = "Unchanged from originally proposed value"
SENSITIVE_EDIT_REJECT_REASON = "Blocked sensitive/legal field from long-term memory"


def run_pre_admission_gate(
    edits: list[UserFieldEdit],
    max_label_length: int = 300,
    max_value_length: int = 2000,
) -> list[PreAdmissionDecision]:
    """Deterministically sanitize and filter user edits before LLM classification or storage."""
    decisions: list[PreAdmissionDecision] = []

    for edit in edits:
        clean_label = sanitize_dom_text(edit.label, max_label_length)
        clean_value = sanitize_dom_text(edit.user_final_value, max_value_length)
        clean_field_type = sanitize_dom_text(edit.field_type, 32).lower() or "text"
        clean_section_hint = (
            sanitize_dom_text(edit.section_hint, 120) or None
            if edit.section_hint is not None
            else None
        )

        if not clean_label or not clean_value:
            decisions.append(
                PreAdmissionDecision(
                    field_uid=edit.field_uid,
                    accepted=False,
                    rejection_reason=EMPTY_EDIT_REJECT_REASON,
                )
            )
            continue

        clean_original: str | None = None
        if edit.original_proposed_value is not None:
            clean_original = sanitize_dom_text(
                edit.original_proposed_value,
                max_value_length,
            )
            if clean_original and clean_original.lower() == clean_value.lower():
                decisions.append(
                    PreAdmissionDecision(
                        field_uid=edit.field_uid,
                        accepted=False,
                        rejection_reason=UNCHANGED_EDIT_REJECT_REASON,
                    )
                )
                continue
            if not clean_original:
                clean_original = None

        distilled = DistilledField(
            field_uid=edit.field_uid,
            label=clean_label[:1000],
            field_type=clean_field_type,
            options=list(edit.options),
            section_hint=clean_section_hint,
        )
        is_sensitive, _block_reason = is_sensitive_or_legal_field(distilled)
        if is_sensitive:
            decisions.append(
                PreAdmissionDecision(
                    field_uid=edit.field_uid,
                    accepted=False,
                    rejection_reason=SENSITIVE_EDIT_REJECT_REASON,
                )
            )
            continue

        decisions.append(
            PreAdmissionDecision(
                field_uid=edit.field_uid,
                accepted=True,
                sanitized_edit=SanitizedEdit(
                    field_uid=edit.field_uid,
                    label=clean_label,
                    field_type=clean_field_type,
                    original_proposed_value=clean_original,
                    user_final_value=clean_value,
                    section_hint=clean_section_hint,
                ),
            )
        )

    return decisions
