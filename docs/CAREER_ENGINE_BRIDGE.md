# Gateway (`:8002`) <-> Career Engine (`:8001`) Contract

This document defines the internal server-to-server contract between the **HireLoop FastAPI Gateway** (`src/backend/`, port `:8002`) and the stateless **Career Engine** microservice (`unpaid-npc/hireloop-career-engine`, port `:8001`).

---

## 1. Architecture & Isolation Boundary

```text
[Web Workspace (:5174) / Chrome Extension]
        |
        | Authorization: Bearer <JWT>  (candidate_id derived server-side)
        v
[FastAPI Gateway (:8002)]
  src/backend/app/services/career_ops_client.py
        |
        | X-Internal-Api-Key + X-Request-Id (Loopback HTTP JSON)
        v
[Career Engine (:8001) — INTERNAL ONLY]
  Stateless Node.js + Playwright Chromium compute service
```

- **Never Call `:8001` from the Browser:** Neither `src/web/` nor `src/extension/` may call `127.0.0.1:8001` directly. FastAPI (`:8002`) is the sole authenticated gateway enforcing JWT auth, `candidate_id` tenant isolation, and rate limiting.
- **Stateless Compute:** Career Engine (`:8001`) does not own user accounts or persistent application state. Application tracking (`/applications`) is persisted and tenant-isolated in FastAPI's database on `:8002`.

---

## 2. Authentication Header & Environment Variables

Every internal call from `:8002` to `:8001` must include:
- `X-Internal-Api-Key`: Shared 256-bit secret matching `CAREER_OPS_INTERNAL_API_KEY` (on `:8002`) and `INTERNAL_API_KEY` (on `:8001`).
- `X-Request-Id`: Correlation ID propagated for structured logging (without logging secrets, raw CVs, or PII).

| Variable (`src/backend/.env`) | Default | Purpose |
| :--- | :--- | :--- |
| `CAREER_OPS_BASE_URL` | `http://127.0.0.1:8001` | Loopback base URL for the Career Engine microservice. |
| `CAREER_OPS_INTERNAL_API_KEY` | `""` (`replace_with_*` rejected) | Shared internal secret matching Career Engine's `INTERNAL_API_KEY`. |
| `CAREER_OPS_TIMEOUT_SECONDS` | `45.0` | Default `httpx.AsyncClient` request timeout. |

---

## 3. Contract Endpoints

| Capability | Gateway Route (`:8002`) | Internal Career Engine Route (`:8001`) | Timeout & Behavior |
| :--- | :--- | :--- | :--- |
| **Health Probe** | `GET /health` (aggregated) | `GET /internal/health?probe=fast\|deep` | Capped at `5s` (`fast`) / `20s` (`deep`). Degrades gracefully so core autofill and Vault routes remain online even if `:8001` is stopped. |
| **Job Board Scan (`/scan`)** | Authenticated gateway scan route | `POST /internal/jobs/scan` | Default `45s` timeout (configurable). Multi-ATS job board discovery and repost clustering. |
| **Role-Fit Evaluation (`/evaluate`)** | Authenticated gateway evaluate route | `POST /internal/jobs/evaluate` | Default `45s` timeout. Posting guard + structured 1–5 / A–H role-fit scoring. |
| **Tailored Resume PDF (`/tailor`)** | Authenticated gateway tailor route | `POST /internal/resumes/tailor` | Default `45s` timeout (overridable for heavy renders). Generates deterministic ATS HTML, runs mandatory `verify-cv-facts.mjs` Honesty Guard, and renders Playwright PDF. Rejects `skip_fact_check` with `400`. |
| **Application Tracker (`/applications`)** | Authenticated CRUD routes on `:8002` | *(Persisted in FastAPI DB)* | Tenant-isolated per `candidate_id` in FastAPI (`src/backend/`), linking scanned/evaluated roles and tailored resume metadata without exposing `:8001`. |

---

## 4. Timeout & Error Mapping Rules

FastAPI (`career_ops_client.py`) translates upstream errors deterministically so client apps never receive raw stack traces or ambiguous auth failures:

| Condition | HTTP Status | Error Code | Notes |
| :--- | :---: | :--- | :--- |
| Env vars unset or placeholder | `503` | `CAREER_OPS_NOT_CONFIGURED` | Core autofill & Vault continue working normally. |
| `:8001` offline / connection refused | `503` | `CAREER_OPS_OFFLINE` | Safe degraded state. |
| Upstream request exceeds timeout | `503` | `CAREER_OPS_TIMEOUT` | Triggered after configured timeout window. |
| Upstream `401` / `403` internal key mismatch | `503` | `CAREER_OPS_AUTH_MISCONFIGURED` | Mapped to `503` so the browser never mistakes an internal key mismatch for a logged-out user JWT (`401`). |
| Upstream `/internal/health` returns `503` | `503` | `HEALTH_DEGRADED` | Preserves upstream `checks` payload (e.g., `gemini_configured`). |
| Upstream `502` / `503` / `504` | `503` | `CAREER_OPS_UNAVAILABLE` | Preserves upstream error code when available. |
| Honesty Guard detects fabricated facts | `422` | `FACT_CHECK_BLOCKED` | Propagated verbatim with `invented` and `unsupported_facts` details; zero PDF bytes emitted. |
| Upstream validation / payload / rate limit (`400`, `413`, `422`, `429`) | Upstream status | Upstream error code | Propagated verbatim to caller. |
