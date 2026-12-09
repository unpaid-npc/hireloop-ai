# Backend Gateway & Career Engine Technical Operating Manual

**Primary Maintainer:** Shubh Yadav (`@shubhyadav4838`)
**Scope:** `src/backend/` (`:8002` FastAPI Gateway) and [`unpaid-npc/hireloop-career-engine`](https://github.com/unpaid-npc/hireloop-career-engine) (`:8001` Career Engine)

This guide documents the runtime topology, module layout, tenant isolation rules, autofill & Vault RAG pipelines, gateway-to-engine HTTP contract, safe modification rules, Windows PowerShell setup, and optimization backlog.

---

## 1. System Topology & Trust Boundaries

```text
+-------------------------------------------------------------------------+
| UNTRUSTED CLIENT BOUNDARY (Browser Contexts)                            |
|                                                                         |
|  +---------------------------------+  +------------------------------+  |
|  | Chrome Extension (MV3)          |  | Web Workspace (:5174)        |  |
|  | src/extension/                  |  | src/web/                     |  |
|  | - content.js (DOM Distiller)    |  | - OAuth / Email OTP UI       |  |
|  | - webBridge.js (2-min Nonce)    |  | - Document Vault Review UI   |  |
|  | - background.js (Bearer Token)  |  | - Job / Resume / Tracker UI  |  |
|  +----------------+----------------+  +--------------+---------------+  |
+-------------------|----------------------------------|------------------+
                    | Authorization: Bearer <JWT>      | Authorization: Bearer <JWT>
                    v                                  v
+-------------------------------------------------------------------------+
| AUTHENTICATED TENANT GATEWAY BOUNDARY (127.0.0.1:8002)                  |
|                                                                         |
|  FastAPI Gateway (src/backend/)                                         |
|  - Verifies HS256 JWT & derives `candidate_id` strictly server-side     |
|  - Enforces per-candidate rate limits & 5 autofill guardrails           |
|  - Persists Profiles, Document Vault, RAG Chunks, Learned Q&A, Tracker  |
|  - SQLite (local dev) / PostgreSQL 16 + pgvector + Redis (production)   |
+------------------------------------+------------------------------------+
                                     | Loopback HTTP JSON (127.0.0.1 only)
                                     | X-Internal-Api-Key + X-Request-Id
                                     v
+-------------------------------------------------------------------------+
| INTERNAL STATELESS COMPUTE BOUNDARY (127.0.0.1:8001 — INTERNAL ONLY)    |
|                                                                         |
|  Career Engine (unpaid-npc/hireloop-career-engine)                      |
|  - Constant-time `timingSafeEqual` key verification                     |
|  - Multi-ATS job scanner, role-fit evaluator, Honesty Guard (`422`)     |
|  - Ephemeral `os.tmpdir()` workspace + Playwright Chromium PDF render   |
|  - Zero user database, zero direct browser traffic                      |
+-------------------------------------------------------------------------+
```

### Core Boundary Invariants
1. **Browser Never Calls `:8001`:** All client traffic terminates at `:8002`. Career Engine (`:8001`) has no CORS middleware and rejects unauthenticated browser traffic.
2. **Server-Derived Identity Only:** `:8002` ignores client-supplied `candidate_id` fields on protected routes and derives tenant identity exclusively from `Authorization: Bearer <token>`.
3. **Graceful Degradation:** Core autofill (`/api/v1/map-fields`, `/api/v1/learn-edits`), profile, auth, and Document Vault routes on `:8002` continue operating normally even if `:8001` is stopped.

---

## 2. FastAPI Gateway Deep Dive (`src/backend/`, `:8002`)

### 2.1 Module Map

| Path | Responsibility |
| :--- | :--- |
| `app/main.py` | FastAPI app factory, lifespan DB/client management, CORS allowlist (`:4173`, `:4174`, `:5173`, `:5174`, `chrome-extension://[a-z]{32}`), `X-Request-ID` structured logging middleware, `GET /health`, and `GET /api/v1/auth/me`. |
| `app/core/` | `config.py` (`Settings` via `pydantic-settings`), `auth.py` (HS256 JWT creation/decoding, revocation set, `get_current_candidate_id`), `security.py` (password/OTP/token hashing, link-code generator), `logging.py` (structured JSON/key-value logger). |
| `app/routers/auth.py` | Email/password sign-up & login, hashed 6-digit email OTP verification/resend, Google & GitHub OAuth 2.0 state/callback exchange, session profile, and token logout/revocation (`/api/v1/auth/*`). |
| `app/routers/profile.py` | Structured candidate profile CRUD, work experience/education serialization, PDF resume upload & chunk management (`/api/v1/profile/*`). |
| `app/routers/ingestion.py` | Standalone multi-format ingestion pipeline (`/api/v1/upload-resume`, `/api/v1/upload-document`) using `LoaderRegistry`, `AtomicResumeChunker`, and `RecursiveDocumentChunker`. |
| `app/routers/mapping.py` | Autofill mapping (`POST /api/v1/map-fields`), confirmation-gated self-learning (`POST /api/v1/learn-edits`), and tenant memory wipe (`DELETE /api/v1/learned-memory`). |
| `app/routers/vault.py` | 2-minute extension pairing (`/api/v1/auth/extension-link/*`), Personal Document Vault CRUD (`/api/v1/documents*`), and human-reviewed candidate facts (`/api/v1/facts*`). |
| `app/routers/phase_b.py` | Authenticated Career Engine proxy routes (`/api/v1/phase-b/health`, `/jobs/scan`, `/jobs/evaluate`, `/resumes/tailor`), multi-source Resume-to-Job Matcher & Excel export routes (`/api/v1/phase-b/match/run`, `/api/v1/phase-b/match/export.xlsx`), and tenant-isolated Application Tracker CRUD (`/api/v1/phase-b/applications*`). |
| `app/services/job_matcher/` | Multi-provider job discovery (`career_engine`, `adzuna`, `theirstack`, `serpapi_google_jobs`), URL canonicalization & PII-minimized normalization, Gemini structured rubric evaluation (with zero-cost heuristic fallback), formula-safe 3-sheet `.xlsx` export (`openpyxl`), and local CLI (`cli.py`). |
| `app/agent/` | 4-node LangGraph autofill state machine (`graph.py`, `state.py`, `nodes_retrieval.py`, `nodes_llm_guardrails.py`) and confirmation-gated self-learning pipeline (`node_self_learning.py`). |
| `app/services/` | `career_ops_client.py` (`:8001` HTTP bridge), `guardrails.py` (5 deterministic autofill guardrails), `vault_extractor.py` (deterministic + enriched fact extraction & `SENSITIVE_FACT_REGEX`), `vault_rag.py` (`vault_<category>` chunk indexing), `embeddings.py` (`auto` / `bge-m3` / `gemini` / `local-hash`), `llm_provider.py` (Gemini / Ollama structured LLM adapter), `cache.py` (Redis / in-memory cache & rate limiter), `email_otp.py` (TLS SMTP / dev console OTP). |
| `app/db/` | `base.py` (async SQLAlchemy engine & session), `models.py` (ORM entities), `types.py` (`PortableJSON`, `EmbeddingVector`), `repository.py` (profile, RAG & learned Q&A queries), `phase_b_repository.py` (job postings, evaluations, applications CRUD). |
| `alembic/versions/` | Sequential schema migrations: `0001_initial_schema.py` -> `0002_phase_b_tables.py` -> `0003_auth_and_vault_tables.py` -> `0004_candidate_document_file_bytes.py`. |

### 2.2 Server-Derived `candidate_id` & `404` Cross-Tenant Protection
- `get_current_candidate_id` (`app/core/auth.py`) validates `Authorization: Bearer <token>`, checks `_revoked_token_hashes`, verifies HS256 JWT `sub` + `exp` claims (allowing `dev-token-<id>` **only** when `APP_ENV=development`), and enforces `^[a-zA-Z0-9_-]{3,64}$`.
- Every database query filters on `Model.candidate_id == candidate_id`.
- **Anti-Enumeration `404` Rule:** Resource-by-ID routes (`GET /api/v1/documents/{document_id}/download`, `/facts`, `PATCH /facts`, `POST /re-extract`, `DELETE /api/v1/documents/{document_id}`, `DELETE /api/v1/facts/{fact_id}`, and `/api/v1/phase-b/applications/{application_id}`) filter by both resource ID and `candidate_id` in SQL. Cross-tenant requests always receive **`404 Not Found`** (never `403`), preventing ID enumeration.

### 2.3 3-Tier Autofill & Self-Learning Waterfall
1. **`POST /api/v1/map-fields`** (capped at `MAX_FIELDS_PER_REQUEST=30`, rate-limited at `RATE_LIMIT_PER_MIN=60`):
   - **Node 1 (`node_1_domain_cache_and_profile`):** Resolves standard deterministic fields (Tier 1) from domain cache, structured `Candidate` / `WorkExperience` / `Education` rows, client `profile_context`, and `approved` Document Vault facts.
   - **Node 2 (`node_2_vector_qa_and_resume_rag`):** Runs semantic similarity search against confirmed `LearnedQA` answers (Tier 2, threshold `QA_SIMILARITY_THRESHOLD`) and retrieves top-K `ResumeSemanticChunk` passages (including `vault_<category>` chunks) alongside `allowed_evidence_ids_by_field`.
   - **Node 3 (`node_3_batched_micro_llm`, conditional):** Invoked **only** when `unresolved_fields` remain after Nodes 1–2. Synthesizes batched answers using `LLM_MODEL_ID` / `LLM_ESSAY_MODEL_ID`, requiring each answer to cite a valid `supporting_evidence_id`.
   - **Node 4 (`node_4_production_guardrails`):** Enforces all 5 deterministic guardrails (`app/services/guardrails.py`): strips prompt-injection/HTML/zero-width chars, blocks sensitive/credential/legal/payment/gov-ID/EEO fields, verifies `supporting_evidence_id` against allowed retrieval IDs, and assigns deterministic badges (`>= 0.80` -> `AUTO_FILL`, `0.50–0.79` -> `GHOST_TEXT`, `< 0.50` -> `NEEDS_USER_INPUT`).
2. **`POST /api/v1/learn-edits`:** Runs `run_self_learning_pipeline` (`app/agent/node_self_learning.py`) only when the user explicitly clicks **`Save to Memory`**. Hard-blocks sensitive fields (`skipped_sensitive_count`), updates canonical profile attributes where applicable, and embeds new Q&A pairs for future Tier 2 recall.
3. **`DELETE /api/v1/learned-memory`:** Deletes all `LearnedQA` entries belonging to the authenticated `candidate_id`.

### 2.4 Personal Document Vault & `vault_<category>` RAG Indexing
- **Upload (`POST /api/v1/documents/upload`):** Accepts `.pdf`, `.docx`, and `.txt` up to `5 MB` across categories `resume`, `cover_letter`, `personal_record`, `academic`, and `other`. Extracts up to `50,000` characters, persists raw `file_bytes` on `CandidateDocument` (migration `0004`), extracts `pending_review` facts via `extract_pending_facts_with_enrichment` (filtered by `SENSITIVE_FACT_REGEX`), and indexes RAG chunks.
- **Download (`GET /api/v1/documents/{document_id}/download`):** Streams tenant-owned `file_bytes` with `Cache-Control: no-store` and sanitized `Content-Disposition` headers so the Chrome extension can attach resumes via `DataTransfer`.
- **Fact Review & Re-Extraction:** `GET` / `PATCH /api/v1/documents/{document_id}/facts` transitions facts between `pending_review`, `approved`, and `rejected`. Only `approved` facts (`GET /api/v1/facts`) feed autofill. `POST /api/v1/documents/{document_id}/re-extract` backfills newly extractable facts and re-indexes chunks without overwriting existing `fact_key` decisions.
- **`vault_<category>` RAG Chunks (`app/services/vault_rag.py`):** Splits document text via `RecursiveCharacterTextSplitter` (`chunk_size=900`, `chunk_overlap=120`) into `ResumeSemanticChunk` rows with `source_section = "vault_<category>"` and `chunk_id` prefix `<candidate_id>:vault_<document_id>_`. `DELETE /api/v1/documents/{document_id}` deletes the document and purges all matching `vault_` chunks atomically.

### 2.5 SQLite-Dev vs. PostgreSQL 16 + `pgvector` Portability
- `app/db/types.py` defines two dialect-adaptive SQLAlchemy types so the exact same ORM models and tests run on both SQLite and PostgreSQL 16:
  - `PortableJSON`: `JSON()` on SQLite, `JSONB()` on PostgreSQL.
  - `EmbeddingVector(dim=1024)`: JSON-serialized `Text` on SQLite (with Python cosine similarity fallback), native `pgvector` `Vector(1024)` on PostgreSQL.
- When `DATABASE_URL` uses SQLite, `app/main.py` lifespan calls `init_db_tables()` automatically; when `DATABASE_URL` points to PostgreSQL (`postgresql+asyncpg://...`), schema state is managed strictly through `uv run alembic upgrade head`.
- `REDIS_URL=memory://` uses an in-process dictionary cache and sliding-window rate limiter for `$0` local development; `redis://` or `rediss://` activates network Redis automatically.

---

## 3. Career Engine Deep Dive (`hireloop-career-engine`, `:8001`)

Canonical specifications in the companion repository:
- [`hireloop-career-engine/docs/INTERNAL_API_CONTRACT.md`](https://github.com/unpaid-npc/hireloop-career-engine/blob/dev/docs/INTERNAL_API_CONTRACT.md)
- [`hireloop-career-engine/docs/ARCHITECTURE_AND_OPTIMIZATION.md`](https://github.com/unpaid-npc/hireloop-career-engine/blob/dev/docs/ARCHITECTURE_AND_OPTIMIZATION.md)

### Key Architectural Properties
- **Stateless Loopback Compute:** Binds exclusively to `127.0.0.1:8001`, holds zero persistent database state, and requires Node.js `^22.13.0 || >=23.4.0`.
- **Ephemeral `os.tmpdir()` Cleanup:** Any intermediate HTML or render artifacts created during resume tailoring live inside isolated per-request subdirectories under `os.tmpdir()` and are removed unconditionally in `finally` blocks.
- **`verify-cv-facts.mjs` Honesty Guard (`422 FACT_CHECK_BLOCKED`):** Before rendering any PDF, the engine cross-checks every generated employer, title, date range, credential, skill, and metric against the candidate's supplied source CV/facts. If any unsupported or invented claim is detected, rendering aborts immediately with HTTP **`422`** (`error.code = "FACT_CHECK_BLOCKED"`), returning structured mismatch details and **zero PDF bytes**.
- **Playwright Chromium PDF Rendering:** Verified ATS-friendly HTML templates are rendered to clean PDF bytes via headless Playwright Chromium within deterministic page-count and timeout budgets.

---

## 4. Repo-to-Repo API Communication (`:8002` <-> `:8001`)

Verified against `src/backend/app/routers/phase_b.py` and `src/backend/app/services/career_ops_client.py`:

### 4.1 Route Mapping Table

| Gateway Route (`:8002`) | Auth on `:8002` | Upstream Career Engine Route (`:8001`) | Timeout & Operational Behavior |
| :--- | :--- | :--- | :--- |
| `GET /health` | Public | *(None — does **NOT** call `:8001`)* | Reports `:8002` DB, Redis, LLM, SMTP, OAuth, Document Vault, and extension-linking readiness only. Never aggregates `:8001` so gateway liveness stays independent. |
| `GET /api/v1/phase-b/health?probe=fast\|deep` | Bearer JWT | `GET /internal/health?probe=fast\|deep` | Uses `CareerOpsClient.safe_health()`; timeout capped at `5.0s` (`fast`) or `20.0s` (`deep`). Always returns HTTP `200` JSON with `available: true\|false` so UI can render clean engine availability banners. |
| `POST /api/v1/phase-b/jobs/scan` | Bearer JWT | `POST /internal/jobs/scan` | Rate-limited (`phase_b_scan_rpm:<candidate_id>`). Computes deterministic SHA-256 cache key over normalized `portals_config` + `blacklist` + `options` (+ `prior_scan_history` length/hash when non-empty), strips gateway-only `options.bypass_cache`, deduplicates `jobs` by `canonical_key`, caches clean non-empty scans (`partial_failure != true`) for `600s` (10 min), and returns additive `cache_hit: true\|false` (`120.0s` default timeout; `190.0s` with `verify_liveness`). |
| `POST /api/v1/phase-b/jobs/evaluate` | Bearer JWT | `POST /internal/jobs/evaluate` | Rate-limited (`phase_b_evaluate_rpm:<candidate_id>`). Proxies posting guard + structured role-fit scoring (`45.0s` default timeout). |
| `POST /api/v1/phase-b/resumes/tailor` | Bearer JWT | `POST /internal/resumes/tailor` | Rate-limited (`phase_b_tailor_rpm:<candidate_id>`). Gateway rejects `skip_fact_check` in root body or `render_options` with `400 VALIDATION_ERROR` before calling `:8001`. |
| `POST /api/v1/phase-b/applications` | Bearer JWT | *(None — persisted in `:8002` DB)* | Upserts `JobPosting`, optional `JobEvaluation`, and tenant-scoped `Application` (`201 Created`). |
| `GET /api/v1/phase-b/applications` | Bearer JWT | *(None — queried from `:8002` DB)* | Lists authenticated candidate's tracked applications + `counts_by_status` (optional `?status=` filter). |
| `GET /api/v1/phase-b/applications/{application_id}` | Bearer JWT | *(None — queried from `:8002` DB)* | Returns single application bundle or `404 Not Found` if missing / owned by another candidate. |
| `PATCH /api/v1/phase-b/applications/{application_id}` | Bearer JWT | *(None — updated in `:8002` DB)* | Updates `status`, `applied_at`, `notes`, or `tailored_resume_id` (`404` on cross-tenant access). |
| `DELETE /api/v1/phase-b/applications/{application_id}` | Bearer JWT | *(None — deleted from `:8002` DB)* | Deletes candidate-owned application record (`404` on cross-tenant access). |
| `POST /api/v1/phase-b/match/run` | Bearer JWT | `POST /internal/jobs/scan` *(when `provider="career_engine"` and `prefetched_jobs` omitted)* | Rate-limited (`phase_b_match_rpm:<candidate_id>`). Resolves `resume_text` or tenant-owned Vault `document_id` (`404` on cross-tenant access), deduplicates postings, ranks matches against `rubric.md`, and returns `MatchRunResponse` JSON (`503` if provider unconfigured/offline; `502` on upstream failure). |
| `POST /api/v1/phase-b/match/export.xlsx` | Bearer JWT | `POST /internal/jobs/scan` *(when `provider="career_engine"` and `prefetched_jobs` omitted)* | Rate-limited (`phase_b_match_rpm:<candidate_id>`). Runs the same match workflow and streams a formula-escaped 3-sheet `.xlsx` attachment (`HireLoop_Job_Matches.xlsx`, `Cache-Control: no-store`). |

### 4.2 Internal Header Contract (`:8002` -> `:8001`)
- `X-Internal-Api-Key`: Shared secret configured as `CAREER_OPS_INTERNAL_API_KEY` in `src/backend/.env` and `INTERNAL_API_KEY` in `hireloop-career-engine/.env`. Verified on `:8001` via constant-time `crypto.timingSafeEqual`. Placeholder values starting with `replace_with_` are treated as unconfigured by `CareerOpsClient.is_configured`.
- `X-Request-Id`: Correlation ID forwarded from incoming `X-Request-ID` / `X-Request-Id` header (or fresh UUIDv4) and echoed back on responses and structured logs (logging `candidate_hash` SHA-256 prefix, never raw PII or tokens).
- `Accept: application/json` (plus `Content-Type: application/json; charset=utf-8` when sending a JSON payload).

### 4.3 Deterministic Error Translation (`CareerOpsClient`)

| Upstream / Network Condition | Gateway HTTP Status | `detail.error_code` | `retryable` | Why This Mapping Exists |
| :--- | :---: | :--- | :---: | :--- |
| `CAREER_OPS_BASE_URL` or `CAREER_OPS_INTERNAL_API_KEY` missing / `replace_with_*` | `503` | `CAREER_OPS_NOT_CONFIGURED` | `false` | Fails fast with actionable config code without crashing `:8002`. |
| Connection refused / transport `httpx.HTTPError` | `503` | `CAREER_OPS_OFFLINE` | `true` | Signals `:8001` process is not running. |
| Request exceeds `CAREER_OPS_TIMEOUT_SECONDS` (default `45.0s`) | `503` | `CAREER_OPS_TIMEOUT` | `true` | Prevents hung Playwright/LLM calls from blocking FastAPI workers. |
| Non-JSON `2xx` upstream payload | `503` | `CAREER_OPS_INVALID_RESPONSE` | `true` | Guards clients against malformed upstream payloads. |
| `/internal/health` returns `503` with `status: "degraded"` | `503` (or `200` `available: false` via `safe_health`) | `HEALTH_DEGRADED` | `true` | Preserves upstream `details` (e.g., `gemini_configured: false`). |
| Upstream `401` or `403` (`X-Internal-Api-Key` mismatch) | `503` | `CAREER_OPS_AUTH_MISCONFIGURED` | `false` | **Critical:** Never forwarded as `401` so frontend/extension clients do not mistake an internal key mismatch for an expired user JWT. |
| Upstream `502`, `503`, `504` | `503` | Upstream `error.code` or `CAREER_OPS_UNAVAILABLE` | `true` | Normalizes transient upstream errors. |
| Honesty Guard blocks unsupported resume claims | `422` | `FACT_CHECK_BLOCKED` | `false` | Propagated verbatim with `details` so UI displays exact unverified claims. |
| Other upstream `4xx` (`400`, `413`, `422`, `429`) | Same `4xx` | Upstream `error.code` or `CAREER_OPS_HTTP_<status>` | `true` on `429` | Preserves validation and `:8001` `429 UPSTREAM_RATE_LIMITED` retry semantics verbatim while 10-min gateway scan caching shields live ATS boards from repeat bursts. |

### 4.3.1 Gateway 10-Minute TTL Scan Cache & Compliant India Discovery Flow
- **Deterministic `600s` Scan Cache (`app/routers/phase_b.py`):** Reuses `get_cache_service()` (`get_json` / `set_json`) under key prefix `phase_b_scan_v1:<sha256>`. Clean multi-board or single-board scans (`partial_failure is not True` and `len(jobs) > 0`) are cached for 10 minutes after order-preserving `canonical_key` deduplication. Clients can force a fresh live scan with `options.bypass_cache: true` (stripped on `:8002` before calling `:8001` so strict upstream option validation never fails).
- **`:8001` `429` Resilience & Partial-Failure Safety:** Combined with `:8001` bounded retry/backoff on transient `429` responses, partial board failures (`partial_failure: true`) are returned non-blockingly to the UI (`"X of Y boards scanned"`) and are intentionally excluded from the 10-minute cache so subsequent requests can recover full coverage.
- **India-First Discovery & Compliant Platform Handoff (`src/web/src/features/career-portal/`):** Curated India Live ATS Packs scan verified public zero-auth career boards (`Razorpay`, `Freshworks`, `Atlassian`, `Glean`, `Databricks`, `Cohere`, `Stripe`, `CRED`) with India metro `location_filter` presets. For platforms without public unauthenticated APIs (**LinkedIn Jobs India**, **Internshala**, **Unstop**, **Instahyre**, **Naukri**), HireLoop generates 1-click official pre-filtered search URLs (zero scraping, zero login cookies) paired with a direct **Paste JD -> Check Job Fit** handoff.

### 4.3.2 Multi-Source Resume-to-Job Matcher & Excel (`.xlsx`) Export
- **Gateway Endpoints (`app/routers/phase_b.py`):**
  - `POST /api/v1/phase-b/match/run`: Evaluates either `prefetched_jobs` (from the **Find Jobs** tab) or live jobs fetched via `career_engine` (`$0` default), `adzuna`, `theirstack`, or `serpapi_google_jobs` against `resume_text` or a tenant-scoped Vault `document_id` (`404` cross-tenant isolation), redacting contact PII before LLM calls.
  - `POST /api/v1/phase-b/match/export.xlsx`: Builds and streams a 3-sheet `openpyxl` workbook (`Shortlisted Matches`, `All Evaluated`, `Summary`) with frozen headers, clickable links, formula-injection escaping (`=`, `+`, `-`, `@`), and retention of below-threshold postings.
- **Local CLI (`src/backend/`, writes to git-ignored `exports/`):**
  ```powershell
  Set-Location "$HOME\Projects\hireloop-ai\src\backend"
  uv run python -m app.services.job_matcher.cli --resume path\to\resume.txt --provider career_engine --min-score 60
  ```

### 4.4 Locked Client Consumers (Owned by `@unpaid-npc`)
Do not break response shapes consumed by these locked client adapters without an agreed `docs/openapi.yaml` contract PR:
- `src/extension/utils/apiClient.js` (Auth, Profile, Document Vault, `/api/v1/map-fields`, `/api/v1/learn-edits`, `/api/v1/learned-memory`)
- `src/extension/utils/phaseBApiClient.js` (`/api/v1/phase-b/*` extension background client)
- `src/web/src/services/apiAdapter.js` (Web Workspace auth, extension pairing, profile, and Document Vault client)
- `src/web/src/services/phaseBClient.js` (Web Workspace `/api/v1/phase-b/*` discovery, evaluation, tailoring, and tracker client)

---

## 5. Safe Modification Rules ("How Not to Break Existing Functionality")

1. **Additive-Only JSON Changes by Default:** You may add optional response fields or new internal helper modules freely, but never rename, delete, or change types of existing JSON request/response keys in `app/schemas/` or `app/routers/` without first coordinating a `docs/openapi.yaml` PR with `@unpaid-npc`.
2. **Never Weaken Tenant Scoping:** Every new router endpoint must inject `candidate_id: Annotated[str, Depends(get_current_candidate_id)]` and scope every `SELECT`, `UPDATE`, and `DELETE` by `candidate_id`. Return `404` (not `403`) when a candidate queries a missing or cross-tenant resource ID.
3. **Preserve Deterministic Safety Gates:**
   - Never weaken `SENSITIVE_FACT_REGEX` (`app/services/vault_extractor.py`) or `app/services/guardrails.py` hard-blocks on passwords, OTPs, legal attestations, financial/payment fields, government IDs, or EEO demographics.
   - Never remove or bypass the `skip_fact_check` `400` check in `app/routers/phase_b.py` or `verify-cv-facts.mjs` (`422 FACT_CHECK_BLOCKED`) in `hireloop-career-engine`.
   - Never allow `node_4_production_guardrails` to pass Tier 3 LLM suggestions that lack a verified `supporting_evidence_id`.
4. **Write Portable Alembic Migrations (`0005+`):**
   - Always use `PortableJSON` and `EmbeddingVector` from `app/db/types.py` rather than raw PostgreSQL-only column types so local SQLite tests continue passing.
   - Test `uv run alembic upgrade head` cleanly before opening a PR.
5. **Mandatory Pre-PR Verification Gate:**
   - `src/backend/`: `uv run ruff check` (0 warnings/errors) and `uv run pytest` (all tests green).
   - `hireloop-career-engine`: `npm run test:api` (all contract/API tests green).
   - `git status --short` and `git ls-files`: verify zero `.env`, `.env.*` (other than `.env.example`), local `*.db` / `*.sqlite` files, or API keys are staged or tracked.

---

## 6. Windows PowerShell Local Setup & Troubleshooting

### 6.1 Prerequisites
- **Git** (`git --version`)
- **Python 3.13+** (`python --version`) and **`uv`** (`uv --version`)
- **Node.js `^22.13.0 || >=23.4.0`** (`node -v`)
  > [!IMPORTANT]
  > **Do NOT use Node.js 20** for `hireloop-career-engine`. Career Engine requires **Node.js `^22.13.0 || >=23.4.0`**; running under Node 20 fails engine runtime/health checks on `:8001`.

### 6.2 `.env` Matching Checklist (Zero Secrets Committed)
Copy `.env.example` -> `.env` in both repositories and confirm these variables align (replace `<...>` placeholders locally; never commit `.env`):

| Variable | `hireloop-ai/src/backend/.env` | `hireloop-career-engine/.env` | Requirement |
| :--- | :--- | :--- | :--- |
| Service Port | `PORT=8002` | `PORT=8001` | Gateway runs on `:8002`; Career Engine runs on `:8001`. |
| Bridge URL | `CAREER_OPS_BASE_URL=http://127.0.0.1:8001` | *(N/A)* | Must point to loopback `:8001`. |
| Shared Internal Key | `CAREER_OPS_INTERNAL_API_KEY=<shared-secret>` | `INTERNAL_API_KEY=<shared-secret>` | **Must be byte-for-byte identical** and must NOT start with `replace_with_`. |
| Gemini API Key | `GEMINI_API_KEY=<your-gemini-key>` | `GEMINI_API_KEY=<your-gemini-key>` | Set in **both** `.env` files so Tier 3 `/map-fields` and `:8001` evaluation/tailoring both initialize Gemini. |
| JWT Signing Secret | `JWT_SECRET=<random-32-byte-hex>` | *(N/A)* | Used by `:8002` to sign/verify web and extension JWTs. |

### 6.3 Exact Install, Test & Start Commands (PowerShell)

#### Terminal 1 — Career Engine (`:8001`)
```powershell
Set-Location "$HOME\Projects\hireloop-career-engine"
npm install
npx playwright install chromium
npm run test:api
npm run start:api
```

#### Terminal 2 — FastAPI Gateway (`:8002`)
```powershell
Set-Location "$HOME\Projects\hireloop-ai\src\backend"
uv sync
uv run alembic upgrade head
uv run ruff check
uv run pytest
uv run uvicorn app.main:app --host 127.0.0.1 --port 8002 --reload
```

#### Quick Local Smoke Check
```powershell
# 1. Verify FastAPI Gateway health (:8002)
Invoke-RestMethod http://127.0.0.1:8002/health

# 2. Verify authenticated Gateway -> Career Engine bridge (:8002 -> :8001) in development mode
Invoke-RestMethod http://127.0.0.1:8002/api/v1/phase-b/health?probe=fast `
  -Headers @{ Authorization = "Bearer dev-token-local_smoke_user" }
```

### 6.4 Troubleshooting Guide

| Symptom | Root Cause | PowerShell Fix |
| :--- | :--- | :--- |
| `Address already in use` on `:8001` or `:8002` | Stale Node or `uvicorn` process still bound to the port | `Get-NetTCPConnection -LocalPort 8002 -ErrorAction SilentlyContinue \| Select-Object OwningProcess` then `Stop-Process -Id <PID> -Force` |
| Local SQLite schema drift or corrupted dev state | Outdated local SQLite tables from an older branch | Stop `:8002`, delete untracked local `*.db` file(s) in `src/backend/`, then run `uv run alembic upgrade head` and restart `uvicorn`. |
| `alembic upgrade head` reports `Target database is not up to date` or table exists | Local SQLite auto-created tables without Alembic revision stamp | Delete untracked local `*.db` file(s) in `src/backend/` and run `uv run alembic upgrade head` cleanly before first boot. |
| `/api/v1/phase-b/health` reports `gemini_configured: false` or `HEALTH_DEGRADED` | `GEMINI_API_KEY` missing, still `replace_with_*`, or `.env` not loaded in `hireloop-career-engine` | Verify `hireloop-career-engine/.env` sets a valid `GEMINI_API_KEY`, confirm Node version is `^22.13.0 \|\| >=23.4.0`, and restart with `npm run start:api`. |
| `503 CAREER_OPS_NOT_CONFIGURED` | `CAREER_OPS_INTERNAL_API_KEY` in `src/backend/.env` is empty or starts with `replace_with_` | Set a real 32-byte random hex secret in both `src/backend/.env` (`CAREER_OPS_INTERNAL_API_KEY`) and `hireloop-career-engine/.env` (`INTERNAL_API_KEY`), then restart `:8002`. |
| `503 CAREER_OPS_AUTH_MISCONFIGURED` | `CAREER_OPS_INTERNAL_API_KEY` (`:8002`) != `INTERNAL_API_KEY` (`:8001`) | Copy the exact same secret string into both `.env` files (watch for trailing spaces/quotes) and restart both services. |
| `503 CAREER_OPS_OFFLINE` | Career Engine (`:8001`) is stopped or started on the wrong port | Start Career Engine in `hireloop-career-engine` via `npm run start:api` and verify `PORT=8001`. |

---

## 7. Shubh's Optimization Playbook

Prioritized engineering targets across `src/backend/` and `hireloop-career-engine`:

1. **Cut Tier 3 `/api/v1/map-fields` Latency Below `4s`:**
   - Profile `node_2_vector_qa_and_resume_rag` and `node_3_batched_micro_llm` (currently ~10s on 12 unresolved fields).
   - Trim prompt context size, parallelize embedding + chunk lookups, route short factual fields to `gemini-3.5-flash-lite` while reserving `gemini-3.8-flash` for multi-sentence essays, and cache normalized question embeddings.
2. **Scanner Caching, Rate Limiting & Backoff (`hireloop-career-engine`):**
   - Add per-board TTL response caching, per-host concurrency caps, and exponential backoff with jitter inside `/internal/jobs/scan` to eliminate upstream ATS throttling.
3. **Honesty Guard & PDF Rendering Hardening (`hireloop-career-engine`):**
   - Harden `verify-cv-facts.mjs` entity/date/metric matching edge cases so zero fabricated facts slip through while avoiding false positives on legitimate date/format rephrasings.
   - Reuse a warm Playwright Chromium browser instance across requests instead of cold-launching per `/internal/resumes/tailor` call, and enforce strict 1–2 page ATS layout budgets.
4. **Expand Career Engine Automated Tests (`9 -> 30+` tests):**
   - Grow `npm run test:api` coverage from 9 baseline contract tests to `30+` tests covering key-mismatch `401/403`, payload size limits, scanner retry/backoff, repost deduplication, Honesty Guard `422 FACT_CHECK_BLOCKED` fixtures, and concurrent PDF renders.
5. **Production Infrastructure Readiness (`PostgreSQL 16 + pgvector + Live SMTP OTP`):**
   - Verify all Alembic migrations (`0001..0004+`) and `pgvector` HNSW cosine similarity indexes against PostgreSQL 16 + network Redis while keeping local SQLite/memory fallbacks intact.
   - Verify live TLS SMTP delivery in `app/services/email_otp.py` with dedicated app credentials (preserving dev console fallback when SMTP vars are unset).
