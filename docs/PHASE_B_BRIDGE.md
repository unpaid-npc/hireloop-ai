# HireLoop AI — Phase B Career Engine Bridge (`docs/PHASE_B_BRIDGE.md`)

This document describes the server-to-server bridge connecting the HireLoop AI FastAPI backend (`hireloop-ai-phase-b`, port `:8002` in isolated Phase B dev) to the stateless Node.js Career Engine microservice (`hireloop-career-engine`, port `:8001`).

> **Demo Isolation Rule:** Existing Phase A documentation (`docs/DESIGN.md`, `docs/CONTRACT_PARTH_SHUBH.md`, `docs/openapi.yaml`, `docs/SECURITY.md`) and the frozen Phase A workspace (`C:\Users\parth\Projects\hireloop-ai`, `:8000` / `:5173` / `:4173`) remain completely unmodified.

---

## 1. Architecture & Gateway Isolation

    [Chrome Extension / Phase B Web UI (:5174)]
            |
            | Authorization: Bearer <token>  (candidate_id derived server-side)
            v
    [HireLoop FastAPI Gateway (:8002)]
      app/services/career_ops_client.py (async httpx)
            |
            | X-Internal-Api-Key + X-Request-Id (loopback HTTP JSON)
            v
    [Repo 2: hireloop-career-engine (:8001)]
      Stateless Node.js + Playwright Chromium compute engine

- **Strict Gateway Isolation:** Neither `src/web/` nor `src/extension/` may call `127.0.0.1:8001` directly. All Phase B requests enter FastAPI first so user authentication (`get_current_candidate_id`), tenant isolation, and rate limits are enforced centrally.
- **Strict Human-in-the-Loop:** The bridge only scans postings, scores fit, and generates verified tailored PDFs. It never auto-submits applications or sends automated outreach.

---

## 2. Configuration (`src/backend/app/core/config.py`)

| Env Variable | Default | Purpose |
|---|---|---|
| `CAREER_OPS_BASE_URL` | `http://127.0.0.1:8001` | Base URL for Repo 2 Career Engine microservice. |
| `CAREER_OPS_INTERNAL_API_KEY` | `""` (`replace_with_*` rejected) | Shared 256-bit secret matching Repo 2's `INTERNAL_API_KEY`. Stored only in local untracked `.env`. |
| `CAREER_OPS_TIMEOUT_SECONDS` | `45.0` | Default `httpx.AsyncClient` request timeout (can be overridden per heavy call). |

`Settings.is_career_ops_configured` returns `True` only when both `CAREER_OPS_BASE_URL` and a non-placeholder `CAREER_OPS_INTERNAL_API_KEY` are set.

---

## 3. Bridged Internal Endpoints (`CareerOpsClient`)

Aligned with `hireloop-career-engine/phase-b-docs/INTERNAL_API_CONTRACT.md`:

| Client Method | Upstream Route | Timeout Behavior | Notes |
|---|---|---|---|
| `health(probe)` / `safe_health(probe)` | `GET /internal/health?probe=fast\|deep` | Capped at `5s` (`fast`) / `20s` (`deep`) | `safe_health` catches errors and returns `{"available": false, ...}` without crashing Phase A routes. |
| `scan_jobs(payload)` | `POST /internal/jobs/scan` | Default or explicit `timeout_seconds` | Zero-token multi-ATS scan + repost clustering. |
| `evaluate_job(payload)` | `POST /internal/jobs/evaluate` | Default or explicit `timeout_seconds` | Posting guard + 1–5 / A–H structured evaluation. |
| `tailor_resume(payload)` | `POST /internal/resumes/tailor` | Default or explicit `timeout_seconds` | Deterministic ATS HTML + mandatory `verify-cv-facts.mjs` + Playwright PDF. |

---

## 4. Graceful Degradation & Error Mapping

Phase A autofill continues operating normally even if `:8001` is stopped or unconfigured:

| Condition | Exception Raised | HTTP Status | Error Code |
|---|---|---|---|
| Env vars unset or placeholder | `CareerOpsUnavailableError` | `503` | `CAREER_OPS_NOT_CONFIGURED` |
| `:8001` offline / connection error | `CareerOpsUnavailableError` | `503` | `CAREER_OPS_OFFLINE` |
| Request exceeds timeout | `CareerOpsUnavailableError` | `503` | `CAREER_OPS_TIMEOUT` |
| Upstream `401`/`403` internal key mismatch | `CareerOpsUnavailableError` | `503` | `CAREER_OPS_AUTH_MISCONFIGURED` (never confused with user JWT `401`) |
| Upstream `/internal/health` `503` degraded | `CareerOpsUnavailableError` | `503` | `HEALTH_DEGRADED` (preserves `checks` payload) |
| Upstream `502`/`503`/`504` | `CareerOpsUnavailableError` | `503` | Upstream error code or `CAREER_OPS_UNAVAILABLE` |
| Anti-fabrication block (`verify-cv-facts.mjs`) | `CareerOpsUpstreamError` | `422` | `FACT_CHECK_BLOCKED` (preserves `invented` & `unsupported_facts` details; zero PDF emitted) |
| Validation / page budget / rate limit (`400`/`413`/`422`/`429`) | `CareerOpsUpstreamError` | Upstream status | Upstream contract code preserved verbatim |

---

## 5. Logging & Secret Hygiene

`career_ops_client.py` logs exclusively via `app.core.logging.log_structured` (`hireloop.career_ops`) with `request_id`, `method`, `path`, `status_code`, `elapsed_ms`, and `error_code`. It never logs `X-Internal-Api-Key`, request headers, raw CV markdown, or candidate PII.