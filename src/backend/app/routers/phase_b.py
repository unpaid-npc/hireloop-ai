from __future__ import annotations

import hashlib
import json
import logging
import re
from typing import Annotated, Any, NoReturn

from fastapi import APIRouter, Body, Depends, HTTPException, Query, Request, status
from fastapi.responses import Response
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.auth import get_current_candidate_id
from app.core.config import get_settings
from app.core.logging import get_logger, log_structured
from app.db.base import get_db_session
from app.db.models import CandidateDocument
from app.db.phase_b_repository import (
    delete_application_for_candidate,
    get_application_for_candidate,
    list_applications_for_candidate,
    update_application_for_candidate,
    upsert_application_entry,
)
from app.schemas.phase_b import (
    ApplicationCreateRequest,
    ApplicationDeleteResponse,
    ApplicationItemResponse,
    ApplicationListResponse,
    ApplicationStatus,
    ApplicationUpdateRequest,
    EvaluationSummary,
    JobPostingSummary,
)
from app.services.cache import get_cache_service
from app.services.career_ops_client import (
    CareerOpsClient,
    CareerOpsError,
    HealthProbe,
    get_career_ops_client,
)
from app.services.job_matcher.drafting import (
    generate_application_drafts,
    generate_cover_letter_draft,
    generate_outreach_draft,
    resolve_candidate_display_name,
)
from app.services.job_matcher.exporter import build_match_workbook_bytes
from app.services.job_matcher.exporters import (
    build_application_brief_docx_bytes,
    build_cover_letter_docx_bytes,
)
from app.services.job_matcher.orchestrator import (
    run_job_match_workflow,
    run_job_search_workflow,
)
from app.services.job_matcher.schemas import (
    DraftDocxExportRequest,
    DraftGenerateRequest,
    DraftGenerateResponse,
    LinkedInImportRequest,
    MatchRunRequest,
    MatchRunResponse,
    MatchSearchRequest,
    MatchSearchResponse,
)
from app.services.job_matcher.sources import (
    JobSourceError,
    LinkedInImportError,
    list_configured_job_sources,
    parse_linkedin_jobs_payload,
    resolve_default_broad_provider,
)

logger = get_logger("hireloop.phase_b")

SCAN_CACHE_TTL_SECONDS = 600

router = APIRouter(prefix="/api/v1/phase-b", tags=["phase-b"])


def get_career_ops_client_dep() -> CareerOpsClient:
    return get_career_ops_client()


def _candidate_hash(candidate_id: str) -> str:
    return hashlib.sha256(candidate_id.encode("utf-8")).hexdigest()[:12]


def _extract_request_id(request: Request) -> str | None:
    raw = request.headers.get("X-Request-ID") or request.headers.get("X-Request-Id")
    return raw.strip() if raw and raw.strip() else None


async def _enforce_phase_b_rate_limit(candidate_id: str, action: str) -> None:
    settings = get_settings()
    cache = get_cache_service()
    allowed, _remaining = await cache.check_rate_limit(
        f"phase_b_{action}_rpm:{candidate_id}",
        max_requests=settings.rate_limit_per_min,
        window_seconds=60,
    )
    if not allowed:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail={
                "error_code": "RATE_LIMIT_EXCEEDED",
                "message": "Rate limit exceeded. Please wait before retrying.",
                "retryable": True,
            },
        )


def _raise_career_ops_http(exc: CareerOpsError) -> None:
    raise HTTPException(
        status_code=exc.status_code,
        detail=exc.to_response_dict(),
    ) from exc


def _resolve_upstream_timeout(
    payload: dict[str, Any],
    default_seconds: float,
    max_seconds: float,
) -> float:
    """Resolve upstream Career Engine timeout with HTTP buffer, clamped to [10.0, max_seconds]."""
    raw_timeout_ms: Any = None
    for key in ("options", "render_options"):
        container = payload.get(key)
        if isinstance(container, dict) and container.get("timeout_ms") is not None:
            raw_timeout_ms = container.get("timeout_ms")
            break

    resolved = default_seconds
    if (
        isinstance(raw_timeout_ms, (int, float))
        and not isinstance(raw_timeout_ms, bool)
        and raw_timeout_ms > 0
    ):
        resolved = (float(raw_timeout_ms) / 1000.0) + 10.0

    return max(10.0, min(max_seconds, resolved))


def _serialize_application_bundle(bundle: dict[str, Any]) -> ApplicationItemResponse:
    app_row = bundle["application"]
    job = bundle["job"]
    ev = bundle["evaluation"]
    return ApplicationItemResponse(
        id=app_row.id,
        candidate_id=app_row.candidate_id,
        job_id=app_row.job_id,
        tailored_resume_id=app_row.tailored_resume_id,
        status=app_row.status,
        applied_at=app_row.applied_at,
        notes=app_row.notes,
        created_at=app_row.created_at,
        updated_at=app_row.updated_at,
        job=JobPostingSummary(
            id=job.id,
            company=job.company,
            role=job.role,
            ats_provider=job.ats_provider,
            canonical_url=job.canonical_url,
            location=job.location,
            workplace_type=job.workplace_type,
            salary_text=job.salary_text,
            is_repost_flag=job.is_repost_flag,
            discovered_at=job.discovered_at,
        ),
        evaluation=(
            EvaluationSummary(
                id=ev.id,
                global_score=ev.global_score,
                grade=ev.grade,
                final_decision=ev.final_decision,
                blocks_json=ev.blocks_json or {},
                updated_at=ev.updated_at,
            )
            if ev is not None
            else None
        ),
    )


@router.get("/health")
async def phase_b_health(
    request: Request,
    candidate_id: Annotated[str, Depends(get_current_candidate_id)],
    client: Annotated[CareerOpsClient, Depends(get_career_ops_client_dep)],
    probe: Annotated[HealthProbe, Query()] = "fast",
) -> dict[str, Any]:
    req_id = _extract_request_id(request)
    result = await client.safe_health(probe=probe, request_id=req_id)
    log_structured(
        logger,
        logging.INFO,
        "[HireLoop] Phase B health checked",
        candidate_hash=_candidate_hash(candidate_id),
        probe=probe,
        available=result.get("available", False),
    )
    return result


def _prepare_upstream_scan_payload(
    payload: dict[str, Any],
) -> tuple[dict[str, Any], bool]:
    """Strip gateway-only `options.bypass_cache` before forwarding to :8001."""
    raw_options = payload.get("options")
    bypass_cache = isinstance(raw_options, dict) and raw_options.get("bypass_cache") is True

    upstream_payload = dict(payload)
    if isinstance(raw_options, dict) and "bypass_cache" in raw_options:
        cleaned_options = {
            k: v for k, v in raw_options.items() if k != "bypass_cache"
        }
        upstream_payload["options"] = cleaned_options
    return upstream_payload, bypass_cache


def _canonical_json(value: Any) -> str:
    return json.dumps(
        value,
        sort_keys=True,
        separators=(",", ":"),
        ensure_ascii=False,
        default=str,
    )


def _normalize_scan_section(value: Any) -> Any:
    if isinstance(value, dict):
        return {
            str(k): _normalize_scan_section(v)
            for k, v in sorted(value.items(), key=lambda item: str(item[0]))
            if v is not None
        }
    if isinstance(value, list):
        return [_normalize_scan_section(item) for item in value]
    if isinstance(value, str):
        return value.strip()
    return value


def _build_scan_cache_key(upstream_payload: dict[str, Any]) -> str:
    """Build deterministic SHA-256 key from normalized portals_config, blacklist, options, and non-empty prior_scan_history."""
    key_material: dict[str, Any] = {
        "portals_config": _normalize_scan_section(
            upstream_payload.get("portals_config") or {}
        ),
        "blacklist": _normalize_scan_section(upstream_payload.get("blacklist") or []),
        "options": _normalize_scan_section(upstream_payload.get("options") or {}),
    }

    prior_history = upstream_payload.get("prior_scan_history")
    if isinstance(prior_history, list) and len(prior_history) > 0:
        history_digest = hashlib.sha256(
            _canonical_json(_normalize_scan_section(prior_history)).encode("utf-8")
        ).hexdigest()
        key_material["prior_scan_history"] = {
            "length": len(prior_history),
            "sha256": history_digest,
        }

    digest = hashlib.sha256(
        _canonical_json(key_material).encode("utf-8")
    ).hexdigest()
    return f"phase_b_scan_v1:{digest}"


def _deduplicate_scanned_jobs(jobs: Any) -> list[Any]:
    """Deduplicate scanned job dicts by canonical_key (or url fallback) while preserving order."""
    if not isinstance(jobs, list):
        return []
    deduped: list[Any] = []
    seen_keys: set[str] = set()
    for item in jobs:
        if not isinstance(item, dict):
            deduped.append(item)
            continue
        raw_key = item.get("canonical_key") or item.get("url")
        key = raw_key.strip() if isinstance(raw_key, str) else ""
        if key:
            if key in seen_keys:
                continue
            seen_keys.add(key)
        deduped.append(item)
    return deduped


@router.post("/jobs/scan")
async def phase_b_scan_jobs(
    request: Request,
    payload: Annotated[dict[str, Any], Body(...)],
    candidate_id: Annotated[str, Depends(get_current_candidate_id)],
    client: Annotated[CareerOpsClient, Depends(get_career_ops_client_dep)],
) -> dict[str, Any]:
    await _enforce_phase_b_rate_limit(candidate_id, "scan")
    req_id = _extract_request_id(request)
    upstream_payload, bypass_cache = _prepare_upstream_scan_payload(payload)
    cache = get_cache_service()
    cache_key = _build_scan_cache_key(upstream_payload)

    if not bypass_cache:
        cached = await cache.get_json(cache_key)
        if isinstance(cached, dict):
            cached_jobs = cached.get("jobs")
            log_structured(
                logger,
                logging.INFO,
                "[HireLoop] Phase B job scan cache hit",
                candidate_hash=_candidate_hash(candidate_id),
                cache_hit=True,
                jobs_count=len(cached_jobs) if isinstance(cached_jobs, list) else 0,
            )
            return {**cached, "cache_hit": True}

    options = upstream_payload.get("options")
    verify_liveness = isinstance(options, dict) and bool(options.get("verify_liveness"))
    timeout_seconds = _resolve_upstream_timeout(
        upstream_payload,
        190.0 if verify_liveness else 120.0,
        250.0,
    )
    try:
        result = await client.scan_jobs(
            upstream_payload,
            request_id=req_id,
            timeout_seconds=timeout_seconds,
        )
    except CareerOpsError as exc:
        _raise_career_ops_http(exc)

    deduped_result = dict(result)
    if isinstance(deduped_result.get("jobs"), list):
        deduped_result["jobs"] = _deduplicate_scanned_jobs(deduped_result["jobs"])

    jobs_list = deduped_result.get("jobs")
    jobs_count = len(jobs_list) if isinstance(jobs_list, list) else 0
    should_cache = (
        deduped_result.get("partial_failure") is not True and jobs_count > 0
    )
    if should_cache:
        await cache.set_json(
            cache_key,
            deduped_result,
            ttl_seconds=SCAN_CACHE_TTL_SECONDS,
        )

    log_structured(
        logger,
        logging.INFO,
        "[HireLoop] Phase B job scan completed",
        candidate_hash=_candidate_hash(candidate_id),
        cache_hit=False,
        bypass_cache=bypass_cache,
        jobs_count=jobs_count,
    )
    return {**deduped_result, "cache_hit": False}


@router.post("/jobs/evaluate")
async def phase_b_evaluate_job(
    request: Request,
    payload: Annotated[dict[str, Any], Body(...)],
    candidate_id: Annotated[str, Depends(get_current_candidate_id)],
    client: Annotated[CareerOpsClient, Depends(get_career_ops_client_dep)],
) -> dict[str, Any]:
    await _enforce_phase_b_rate_limit(candidate_id, "evaluate")
    req_id = _extract_request_id(request)
    timeout_seconds = _resolve_upstream_timeout(payload, 95.0, 190.0)
    try:
        result = await client.evaluate_job(
            payload,
            request_id=req_id,
            timeout_seconds=timeout_seconds,
        )
    except CareerOpsError as exc:
        _raise_career_ops_http(exc)

    log_structured(
        logger,
        logging.INFO,
        "[HireLoop] Phase B job evaluation completed",
        candidate_hash=_candidate_hash(candidate_id),
        eval_status=result.get("status"),
        score=result.get("score"),
    )
    return result


@router.post("/resumes/tailor")
async def phase_b_tailor_resume(
    request: Request,
    payload: Annotated[dict[str, Any], Body(...)],
    candidate_id: Annotated[str, Depends(get_current_candidate_id)],
    client: Annotated[CareerOpsClient, Depends(get_career_ops_client_dep)],
) -> dict[str, Any]:
    await _enforce_phase_b_rate_limit(candidate_id, "tailor")

    render_opts = payload.get("render_options")
    if "skip_fact_check" in payload or (
        isinstance(render_opts, dict) and "skip_fact_check" in render_opts
    ):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={
                "error_code": "VALIDATION_ERROR",
                "message": "skip_fact_check is prohibited; anti-fabrication verification is mandatory.",
                "retryable": False,
            },
        )

    req_id = _extract_request_id(request)
    default_timeout = 125.0 if payload.get("mode") == "tailor_and_render" else 45.0
    timeout_seconds = _resolve_upstream_timeout(payload, default_timeout, 190.0)
    try:
        result = await client.tailor_resume(
            payload,
            request_id=req_id,
            timeout_seconds=timeout_seconds,
        )
    except CareerOpsError as exc:
        _raise_career_ops_http(exc)

    log_structured(
        logger,
        logging.INFO,
        "[HireLoop] Phase B resume tailored",
        candidate_hash=_candidate_hash(candidate_id),
        page_count=result.get("page_count"),
        fact_verdict=(
            result.get("fact_check", {}).get("verdict")
            if isinstance(result.get("fact_check"), dict)
            else None
        ),
    )
    return result


@router.post(
    "/applications",
    response_model=ApplicationItemResponse,
    status_code=status.HTTP_201_CREATED,
)
async def create_or_upsert_application(
    body: ApplicationCreateRequest,
    candidate_id: Annotated[str, Depends(get_current_candidate_id)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
) -> ApplicationItemResponse:
    try:
        bundle = await upsert_application_entry(
            session,
            candidate_id=candidate_id,
            canonical_url=body.canonical_url,
            company=body.company,
            role=body.role,
            ats_provider=body.ats_provider,
            location=body.location,
            workplace_type=body.workplace_type,
            salary_text=body.salary_text,
            is_repost_flag=body.is_repost_flag,
            raw_jd_text=body.raw_jd_text,
            status=body.status,
            applied_at=body.applied_at,
            notes=body.notes,
            tailored_resume_id=body.tailored_resume_id,
            global_score=body.global_score,
            grade=body.grade,
            final_decision=body.final_decision,
            blocks_json=body.blocks_json,
        )
    except PermissionError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(exc),
        ) from exc

    log_structured(
        logger,
        logging.INFO,
        "[HireLoop] Phase B application upserted",
        candidate_hash=_candidate_hash(candidate_id),
        application_id=bundle["application"].id,
        status=bundle["application"].status,
    )
    return _serialize_application_bundle(bundle)


@router.get("/applications", response_model=ApplicationListResponse)
async def list_applications(
    candidate_id: Annotated[str, Depends(get_current_candidate_id)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
    status_filter: Annotated[ApplicationStatus | None, Query(alias="status")] = None,
) -> ApplicationListResponse:
    bundles, counts = await list_applications_for_candidate(
        session,
        candidate_id=candidate_id,
        status_filter=status_filter,
    )
    items = [_serialize_application_bundle(b) for b in bundles]
    return ApplicationListResponse(
        total=len(items),
        counts_by_status=counts,
        items=items,
    )


@router.get("/applications/{application_id}", response_model=ApplicationItemResponse)
async def get_application(
    application_id: int,
    candidate_id: Annotated[str, Depends(get_current_candidate_id)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
) -> ApplicationItemResponse:
    bundle = await get_application_for_candidate(
        session,
        candidate_id=candidate_id,
        application_id=application_id,
    )
    if bundle is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Application not found",
        )
    return _serialize_application_bundle(bundle)


@router.patch("/applications/{application_id}", response_model=ApplicationItemResponse)
async def update_application(
    application_id: int,
    body: ApplicationUpdateRequest,
    candidate_id: Annotated[str, Depends(get_current_candidate_id)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
) -> ApplicationItemResponse:
    try:
        bundle = await update_application_for_candidate(
            session,
            candidate_id=candidate_id,
            application_id=application_id,
            status=body.status,
            applied_at=body.applied_at,
            notes=body.notes,
            tailored_resume_id=body.tailored_resume_id,
        )
    except PermissionError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(exc),
        ) from exc

    if bundle is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Application not found",
        )
    return _serialize_application_bundle(bundle)


@router.delete("/applications/{application_id}", response_model=ApplicationDeleteResponse)
async def delete_application(
    application_id: int,
    candidate_id: Annotated[str, Depends(get_current_candidate_id)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
) -> ApplicationDeleteResponse:
    deleted = await delete_application_for_candidate(
        session,
        candidate_id=candidate_id,
        application_id=application_id,
    )
    if not deleted:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Application not found",
        )
    return ApplicationDeleteResponse(deleted=True, application_id=application_id)


async def _resolve_matcher_resume_text(
    req: MatchRunRequest | DraftGenerateRequest | DraftDocxExportRequest,
    candidate_id: str,
    session: AsyncSession,
) -> str:
    if req.resume_text and req.resume_text.strip():
        return req.resume_text.strip()

    if req.document_id and req.document_id.strip():
        doc_id = req.document_id.strip()
        res = await session.execute(
            select(CandidateDocument).where(
                CandidateDocument.document_id == doc_id,
                CandidateDocument.candidate_id == candidate_id,
            )
        )
        doc = res.scalar_one_or_none()
        if doc is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail={
                    "error_code": "DOCUMENT_NOT_FOUND",
                    "message": "Document not found.",
                    "retryable": False,
                },
            )
        extracted = (doc.extracted_text or "").strip()
        if not extracted:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail={
                    "error_code": "EMPTY_DOCUMENT_TEXT",
                    "message": "Selected Vault document has no extracted resume text.",
                    "retryable": False,
                },
            )
        return extracted

    raise HTTPException(
        status_code=status.HTTP_400_BAD_REQUEST,
        detail={
            "error_code": "RESUME_REQUIRED",
            "message": "Provide either resume_text or document_id.",
            "retryable": False,
        },
    )


def _raise_job_source_http(exc: JobSourceError) -> NoReturn:
    is_service_unavailable = (
        exc.code in {"PROVIDER_NOT_CONFIGURED", "HEALTH_DEGRADED"}
        or exc.code.startswith("CAREER_OPS_")
    )
    http_status = (
        status.HTTP_503_SERVICE_UNAVAILABLE
        if is_service_unavailable
        else status.HTTP_502_BAD_GATEWAY
    )
    raise HTTPException(
        status_code=http_status,
        detail={
            "error_code": exc.code,
            "message": str(exc),
            "retryable": exc.retryable,
        },
    ) from exc


@router.get("/match/providers")
async def phase_b_list_match_providers(
    candidate_id: Annotated[str, Depends(get_current_candidate_id)],
) -> dict[str, Any]:
    default_provider = resolve_default_broad_provider()
    providers = list_configured_job_sources()
    log_structured(
        logger,
        logging.INFO,
        "[HireLoop] Phase B match providers checked",
        candidate_hash=_candidate_hash(candidate_id),
        default_provider=default_provider,
    )
    return {
        "default_provider": default_provider,
        "providers": providers,
    }


@router.post("/match/search", response_model=MatchSearchResponse)
async def phase_b_search_jobs(
    body: MatchSearchRequest,
    candidate_id: Annotated[str, Depends(get_current_candidate_id)],
) -> MatchSearchResponse:
    await _enforce_phase_b_rate_limit(candidate_id, "match_search")
    effective_body = (
        body.model_copy(update={"provider": resolve_default_broad_provider()})
        if body.provider == "auto"
        else body
    )
    try:
        result = await run_job_search_workflow(effective_body)
    except JobSourceError as exc:
        _raise_job_source_http(exc)

    log_structured(
        logger,
        logging.INFO,
        "[HireLoop] Phase B fast job search completed",
        candidate_hash=_candidate_hash(candidate_id),
        provider=result.provider,
        total_found=result.total_found,
        cache_hit=result.cache_hit,
    )
    return result


@router.post("/match/run", response_model=MatchRunResponse)
async def phase_b_run_job_match(
    body: MatchRunRequest,
    candidate_id: Annotated[str, Depends(get_current_candidate_id)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
) -> MatchRunResponse:
    await _enforce_phase_b_rate_limit(candidate_id, "match")
    effective_body = (
        body.model_copy(update={"provider": resolve_default_broad_provider()})
        if body.provider == "auto"
        else body
    )
    resume_text = await _resolve_matcher_resume_text(effective_body, candidate_id, session)
    try:
        result = await run_job_match_workflow(effective_body, resume_text=resume_text)
    except JobSourceError as exc:
        _raise_job_source_http(exc)

    log_structured(
        logger,
        logging.INFO,
        "[HireLoop] Phase B job match completed",
        candidate_hash=_candidate_hash(candidate_id),
        provider=result.provider,
        total_evaluated=result.total_evaluated,
        shortlisted_count=result.shortlisted_count,
    )
    return result


@router.post("/match/export.xlsx")
async def phase_b_export_job_matches_xlsx(
    body: MatchRunRequest,
    candidate_id: Annotated[str, Depends(get_current_candidate_id)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
) -> Response:
    await _enforce_phase_b_rate_limit(candidate_id, "match")
    effective_body = (
        body.model_copy(update={"provider": resolve_default_broad_provider()})
        if body.provider == "auto"
        else body
    )
    resume_text = await _resolve_matcher_resume_text(effective_body, candidate_id, session)
    try:
        result = await run_job_match_workflow(effective_body, resume_text=resume_text)
    except JobSourceError as exc:
        _raise_job_source_http(exc)

    xlsx_bytes = build_match_workbook_bytes(result)
    log_structured(
        logger,
        logging.INFO,
        "[HireLoop] Phase B job match workbook exported",
        candidate_hash=_candidate_hash(candidate_id),
        provider=result.provider,
        total_evaluated=result.total_evaluated,
        shortlisted_count=result.shortlisted_count,
        xlsx_size_bytes=len(xlsx_bytes),
    )
    return Response(
        content=xlsx_bytes,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={
            "Content-Disposition": 'attachment; filename="HireLoop_Job_Matches.xlsx"',
            "Cache-Control": "no-store",
        },
    )


def _sanitize_filename_slug(raw: str | None, *, max_len: int = 36) -> str:
    cleaned = re.sub(r"[^A-Za-z0-9]+", "_", str(raw or "").strip())
    cleaned = re.sub(r"_+", "_", cleaned).strip("_")
    return cleaned[:max_len].rstrip("_")


def _build_safe_docx_filename(
    company: str,
    job_title: str,
    export_kind: str,
) -> str:
    prefix = (
        "HireLoop_Application_Brief"
        if export_kind == "application_brief"
        else "HireLoop_Cover_Letter"
    )
    parts = [prefix]
    company_slug = _sanitize_filename_slug(company, max_len=32)
    title_slug = _sanitize_filename_slug(job_title, max_len=36)
    if company_slug:
        parts.append(company_slug)
    if title_slug:
        parts.append(title_slug)
    return f"{'_'.join(parts)}.docx"


def _raise_linkedin_import_http(exc: LinkedInImportError) -> NoReturn:
    http_status = (
        status.HTTP_413_CONTENT_TOO_LARGE
        if exc.code == "IMPORT_PAYLOAD_TOO_LARGE"
        else status.HTTP_400_BAD_REQUEST
    )
    raise HTTPException(
        status_code=http_status,
        detail={
            "error_code": exc.code,
            "message": str(exc),
            "retryable": False,
        },
    ) from exc


@router.post("/drafts/generate", response_model=DraftGenerateResponse)
async def phase_b_generate_drafts(
    body: DraftGenerateRequest,
    candidate_id: Annotated[str, Depends(get_current_candidate_id)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
) -> DraftGenerateResponse:
    await _enforce_phase_b_rate_limit(candidate_id, "drafts_generate")
    resume_text = await _resolve_matcher_resume_text(body, candidate_id, session)
    result = await generate_application_drafts(body, resume_text=resume_text)
    log_structured(
        logger,
        logging.INFO,
        "[HireLoop] Phase B application drafts generated",
        candidate_hash=_candidate_hash(candidate_id),
        tone=result.tone,
        cover_letter_mode=result.cover_letter.generation_mode,
        outreach_mode=result.outreach.generation_mode,
    )
    return result


@router.post("/drafts/export.docx")
async def phase_b_export_draft_docx(
    body: DraftDocxExportRequest,
    candidate_id: Annotated[str, Depends(get_current_candidate_id)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
) -> Response:
    await _enforce_phase_b_rate_limit(candidate_id, "drafts_export")

    has_resume_input = bool(
        (body.resume_text and body.resume_text.strip())
        or (body.document_id and body.document_id.strip())
    )
    needs_cover_letter = body.cover_letter is None
    needs_outreach = (
        body.export_kind == "application_brief" and body.outreach is None
    ) or (
        body.cover_letter is None and body.include_outreach and body.outreach is None
    )

    resume_text = ""
    if has_resume_input or needs_cover_letter or needs_outreach:
        resume_text = await _resolve_matcher_resume_text(body, candidate_id, session)

    cover_letter = body.cover_letter
    outreach = body.outreach
    reused_passed_draft = not needs_cover_letter and not needs_outreach

    if needs_cover_letter and needs_outreach:
        generated = await generate_application_drafts(
            DraftGenerateRequest(
                job_title=body.job_title,
                company=body.company,
                location=body.location,
                jd_text=body.jd_text,
                job_url=body.job_url,
                resume_text=resume_text,
                candidate_name=body.candidate_name,
                tone=body.tone,
            ),
            resume_text=resume_text,
        )
        cover_letter = generated.cover_letter
        outreach = generated.outreach
    else:
        if cover_letter is None:
            cover_letter = await generate_cover_letter_draft(
                resume_text=resume_text,
                job_title=body.job_title,
                company=body.company,
                location=body.location,
                jd_text=body.jd_text,
                candidate_name=body.candidate_name,
                tone=body.tone,
            )
        if needs_outreach and outreach is None:
            outreach = await generate_outreach_draft(
                resume_text=resume_text,
                job_title=body.job_title,
                company=body.company,
                location=body.location,
                jd_text=body.jd_text,
                candidate_name=body.candidate_name,
                tone=body.tone,
            )

    display_name = resolve_candidate_display_name(body.candidate_name, resume_text)
    if body.export_kind == "application_brief":
        if outreach is None:  # pragma: no cover - defensive guard
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail={
                    "error_code": "OUTREACH_REQUIRED",
                    "message": "Outreach draft is required for application_brief export.",
                    "retryable": False,
                },
            )
        docx_bytes = build_application_brief_docx_bytes(
            display_name,
            resume_text,
            body.job_title,
            body.company,
            cover_letter,
            outreach,
            location=body.location,
        )
    else:
        docx_bytes = build_cover_letter_docx_bytes(
            display_name,
            body.job_title,
            body.company,
            body.location,
            cover_letter,
            outreach,
            include_outreach=body.include_outreach,
        )

    filename = _build_safe_docx_filename(
        body.company,
        body.job_title,
        body.export_kind,
    )
    log_structured(
        logger,
        logging.INFO,
        "[HireLoop] Phase B draft Word document exported",
        candidate_hash=_candidate_hash(candidate_id),
        export_kind=body.export_kind,
        reused_passed_draft=reused_passed_draft,
        docx_size_bytes=len(docx_bytes),
    )
    return Response(
        content=docx_bytes,
        media_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        headers={
            "Content-Disposition": f'attachment; filename="{filename}"',
            "Cache-Control": "no-store",
        },
    )


@router.post("/match/import-linkedin", response_model=MatchSearchResponse)
async def phase_b_import_linkedin_jobs(
    body: LinkedInImportRequest,
    candidate_id: Annotated[str, Depends(get_current_candidate_id)],
) -> MatchSearchResponse:
    await _enforce_phase_b_rate_limit(candidate_id, "match_import")
    try:
        jobs, warnings = parse_linkedin_jobs_payload(
            body.raw_text,
            file_format=body.file_format,
            max_rows=body.max_rows,
        )
    except LinkedInImportError as exc:
        _raise_linkedin_import_http(exc)

    log_structured(
        logger,
        logging.INFO,
        "[HireLoop] Phase B LinkedIn jobs imported",
        candidate_hash=_candidate_hash(candidate_id),
        file_format=body.file_format,
        total_found=len(jobs),
    )
    return MatchSearchResponse(
        provider="linkedin_import",
        cache_hit=False,
        total_found=len(jobs),
        jobs=jobs,
        warnings=warnings,
    )
