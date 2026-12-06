# HireLoop AI — Engineering Contract (v2.0 — Dual-Repo 50/50 Contract)

**Effective Version:** `v2.0`  
**Repositories Covered:**
- **Repo 1:** `unpaid-npc/hireloop-ai` (Chrome MV3 Extension, Monad Web Workspace, FastAPI AI & Career Gateway, Mock Portals, Docs)
- **Repo 2:** `unpaid-npc/hireloop-career-engine` (Stateless Node.js + Playwright Chromium Career Engine Microservice)

**Core Engineering Owners (Strict 50/50 Split):**
- **Parth Lalit (`unpaid-npc`) — 50%:** Extension Lead, Web Workspace Lead, Dual-Repo Architecture, GitHub Admin & PR Reviewer
- **Shubh Yadav (`shubhyadav4838`) — 50%:** FastAPI Backend & LangGraph AI Lead, Career Engine Optimization Lead, Database/RAG & Testing Lead

> **Mutual Approval Rule:** Active engineering across both repositories operates strictly under this **50/50 dual-repo contract** between Parth and Shubh. Any breaking change to folder boundaries, ports, or locked API schemas requires mutual PR approval before merging to `dev` or `main`.

---

## 1. Official Branding & Runtime Identifiers

| Item | Locked Standard | Usage |
| :--- | :--- | :--- |
| **Product Name** | `HireLoop AI` | UI copy, manifests, docs, OpenAPI metadata |
| **DOM Attribute** | `data-hl-uid` | Unique attribute stamped by `src/extension/` on every distilled form field; sent as `field_uid` in `POST /api/v1/map-fields` |
| **Log Prefix** | `[HireLoop]` | Prefix for structured backend logs (`app/core/logging.py`), extension logs, and web diagnostics |
| **Bridge Channel** | `HIRELOOP_WEB_BRIDGE_V1` | Exact-origin, nonce-verified `window.postMessage` channel between `src/web/` and `src/extension/entrypoints/webBridge.js` |

---

## 2. Locked Folder Ownership Boundaries (Zero-Conflict Matrix)

To guarantee that parallel work on `unpaid-npc/hireloop-ai` never produces merge conflicts, directory ownership is strictly partitioned:

### Repo 1: `unpaid-npc/hireloop-ai`

| Path | Exclusive Owner | Scope & Non-Negotiable Rules |
| :--- | :--- | :--- |
| `src/extension/` | **Parth (`unpaid-npc`)** | WXT + plain JavaScript (ES2022) + React Chrome MV3 extension (`entrypoints/background.js`, `content.js`, `webBridge.js`, `popup/`, `utils/`). `utils/apiClient.js` is imported **ONLY** by `entrypoints/background.js`. Zero `innerHTML`. |
| `src/web/` | **Parth (`unpaid-npc`)** | Vite + plain JavaScript (ES2022) + React + Tailwind v4 Monad Web Workspace (`AuthPage`, `DocumentVaultSection`, `ExtensionHubPage`, `PhaseBWorkspaceSection`, `PublicPreviewPage`, `services/apiAdapter.js`, `services/phaseBClient.js`, `services/extensionBridge.js`). |
| `test-data/` | **Parth (`unpaid-npc`)** | Synthetic resumes, fixtures, and offline mock ATS portals (`test-data/mock-portals/greenhouse-mock.html`, `workday-mock.html`, `generic-career-mock.html`). |
| `src/backend/` | **Shubh (`shubhyadav4838`)** | FastAPI Gateway, Auth/OAuth/OTP (`app/routers/auth.py`), Multi-Document Vault & Linking (`app/routers/vault.py`), 5-Node LangGraph & Guardrails (`app/agent/`, `app/services/guardrails.py`), Ingestion & Vault-to-RAG (`app/services/vault_rag.py`, `app/services/ingestion/`), Career Gateway Proxy & Tracker (`app/routers/phase_b.py`, `app/services/career_ops_client.py`), Alembic migrations, and `pytest` suite (`tests/`). |
| `docs/` | **Mutual Review** | Architecture contracts, security policy, roadmap, handoff guides, and `openapi.yaml`. Changes require review/acknowledgement from both Parth and Shubh. |

### Repo 2: `unpaid-npc/hireloop-career-engine`

| Area | Primary Owner | Secondary / Review |
| :--- | :--- | :--- |
| Gateway Contract Alignment (`docs/CAREER_ENGINE_BRIDGE.md`), Extension/Web Payload Integration & E2E QA | **Parth (`unpaid-npc`)** | Shubh |
| Board Scanner Caching & Rate-Limit Resilience, Honesty Guard v2 (`verify-cv-facts.mjs`), PDF Pipeline Optimization & Test Suite Expansion (`9 → 30+` tests) | **Shubh (`shubhyadav4838`)** | Parth |

---

## 3. Active Ports & Service Boundaries

### Service Topology

```mermaid
flowchart LR
  Ext["Chrome MV3 Extension<br/>src/extension/"]
  Web["Monad Web Workspace<br/>src/web/ · :5174"]
  Mocks["Local Mock Portals<br/>test-data/mock-portals/ · :4174"]
  Gateway["FastAPI AI & Career Gateway<br/>src/backend/ · :8002"]
  Engine["Repo 2: Career Engine<br/>hireloop-career-engine · :8001<br/>(INTERNAL ONLY)"]

  Web <-->|"Exact-Origin + Nonce<br/>webBridge.js"| Ext
  Ext -->|"Bearer JWT / extension_token"| Gateway
  Web -->|"Bearer JWT"| Gateway
  Ext -.->|"Autofill QA"| Mocks
  Gateway -->|"X-Internal-Api-Key + X-Request-Id<br/>(Loopback HTTP JSON)"| Engine
```

### Locked Port Table

| Service | Local Dev Port | Exposure / Boundary Rule |
| :--- | :---: | :--- |
| **Career Engine (`hireloop-career-engine`)** | **`127.0.0.1:8001`** | **INTERNAL ONLY.** Never called directly from `src/extension/` or `src/web/`. Accepts requests exclusively from FastAPI `:8002` with matching `X-Internal-Api-Key`. |
| **FastAPI AI & Career Gateway (`src/backend/`)** | **`127.0.0.1:8002`** | Single public/local API entrypoint for Web and Extension. Enforces Bearer JWT auth, server-derived `candidate_id`, rate limiting, and CORS (`:5174`, `:5173`, `:4174`, `:4173`, `chrome-extension://[a-z]{32}`). |
| **Monad Web Workspace (`src/web/`)** | **`127.0.0.1:5174`** | Vite dev server for Auth, 3-Gate Document Vault, Extension Hub, and Career Workspace. |
| **Local Mock ATS Portals (`test-data/mock-portals/`)** | **`127.0.0.1:4174`** | Static HTTP server (`python -m http.server 4174 --bind 127.0.0.1`) for offline ATS regression testing. |

---

## 4. Locked v2 API Contracts (`http://127.0.0.1:8002`)

### 4.1 Global Authentication & Identity Rules
- `GET /health` is unauthenticated and returns service status, storage/cache mode, `api_contract_version: "1.1.0"`, and `capabilities` (`smtp_otp`, `google_oauth`, `github_oauth`, `document_vault`, `extension_linking`).
- Every `/api/v1/*` protected route requires `Authorization: Bearer <token>`.
- **Server-derived `candidate_id`:** `get_current_candidate_id` in `src/backend/app/core/auth.py` derives `candidate_id` strictly from verified token claims. Client-supplied `candidate_id` values are never trusted.
- Missing, expired, or invalid tokens return `401 Unauthorized`.

### 4.2 Auth & Social OAuth (`src/backend/app/routers/auth.py` & `app/main.py`)

| Method & Route | Auth | Contract Behavior |
| :--- | :---: | :--- |
| `GET /api/v1/auth/providers` | Public | Returns live availability flags (`smtp_otp`, `smtp_dev_console_fallback`, `google_oauth`, `github_oauth`). |
| `POST /api/v1/auth/register` | Public | Validates password strength (≥10 chars, letter + number), hashes password, generates hashed 6-digit OTP (10-min TTL). |
| `POST /api/v1/auth/verify-otp` | Public | Verifies 6-digit OTP (single-use; 5-attempt lockout returns `429`). Issues session JWT. |
| `POST /api/v1/auth/resend-otp` | Public | 30-second cooldown (`429` on spam). Console fallback prints OTP strictly to server stdout, never HTTP JSON. |
| `POST /api/v1/auth/login` | Public | Returns generic `401` on invalid credentials to prevent account enumeration. |
| `POST /api/v1/auth/logout` | Bearer | Revokes active session token. |
| `GET /api/v1/auth/me` | Bearer | Returns `{ candidate_id, auth_mode }` (`jwt` or `development`). |
| `GET /api/v1/auth/oauth/{provider}/start` | Public | Starts Google or GitHub OAuth 2.0 flow with short-lived CSRF `state`. Returns `503 provider_not_configured` if credentials are unset. |
| `GET /api/v1/auth/oauth/{provider}/callback` | Public | Handles provider redirect callback and forwards `code` + `state` to `FRONTEND_BASE_URL`. |
| `POST /api/v1/auth/oauth/{provider}/exchange` | Public | Exchanges OAuth authorization code + verified `state` for a HireLoop session JWT. |

### 4.3 Nonce Extension Linking (`src/backend/app/routers/vault.py`)

| Method & Route | Auth | Contract Behavior |
| :--- | :---: | :--- |
| `POST /api/v1/auth/extension-link/start` | Bearer (Web) | Mints a single-use `hl_link_...` pairing code with a **120-second (`2-minute`) TTL**. |
| `POST /api/v1/auth/extension-link/exchange` | Link Code | Called privately by `src/extension/entrypoints/background.js`. Exchanges valid `hl_link_...` code for a scoped `extension_token` stored only in `chrome.storage.local`. Rejects malformed/expired/reused codes with `400`/`401`. |
| `GET /api/v1/auth/extension-link/status` | Bearer | Returns live `linked` state for Gate 3 of the 3-Gate Document Vault. |
| `DELETE /api/v1/auth/extension-link` | Bearer | Immediately revokes the candidate's active extension link and token. |

### 4.4 Personal Document Vault (`src/backend/app/routers/vault.py`)

| Method & Route | Auth | Contract Behavior |
| :--- | :---: | :--- |
| `GET /api/v1/documents` | Bearer | Lists tenant-scoped uploaded documents with `pending_facts_count`, `approved_facts_count`, and status (`pending_review` / `indexed`). |
| `POST /api/v1/documents/upload` | Bearer | Accepts `.pdf`, `.docx`, `.txt` only (`415` otherwise); max 5 MB (`413` otherwise); max 15 pages / 50,000 chars. Persists raw file bytes for ATS file-input attachment, runs Vault-to-RAG chunk indexing (`app/services/vault_rag.py`), and extracts facts initialized as `pending_review` (filtered by `SENSITIVE_FACT_REGEX`). |
| `GET /api/v1/documents/{document_id}/download` | Bearer | Streams raw file bytes with `Cache-Control: no-store` and sanitized `Content-Disposition`. Strictly filters by `(document_id, candidate_id)` — returns **`404 not_found`** on any cross-tenant request. |
| `GET /api/v1/documents/{document_id}/facts` | Bearer | Lists extracted facts for the candidate's document. |
| `PATCH /api/v1/documents/{document_id}/facts` | Bearer | Explicit user review (`approved`, `rejected`, or edited values). Only `approved` facts ever enter autofill. |
| `POST /api/v1/documents/{document_id}/re-extract` | Bearer | Re-runs deterministic + LLM fact extraction and Vault-to-RAG indexing on stored raw bytes without re-uploading. |
| `DELETE /api/v1/documents/{document_id}` | Bearer | Cascading delete of raw file bytes, all associated `candidate_facts`, and indexed RAG chunks. |
| `GET /api/v1/facts` | Bearer | Returns **strictly `approval_status == "approved"`** facts for the authenticated candidate. |
| `DELETE /api/v1/facts/{fact_id}` | Bearer | Deletes a single tenant-owned fact. |

### 4.5 Autofill, Vault-Only Mode & Self-Learning (`src/backend/app/routers/mapping.py`)

| Method & Route | Auth | Contract Behavior |
| :--- | :---: | :--- |
| `POST /api/v1/map-fields` | Bearer | Maps up to `30` distilled fields (`MAX_FIELDS_PER_REQUEST`) through the 5-node LangGraph waterfall (`TIER_1_PROFILE` / `TIER_1_VAULT_FACT` → `TIER_2_LEARNED_MEMORY` → `TIER_3_LLM_RAG`) with Guardrails #1–#5. Accepts **`use_learned_qa: bool = True`**; when **`use_learned_qa: false`** (**Vault-Only Mode**), Tier 2 cross-site learned Q&A memory is completely bypassed so answers come strictly from the candidate's Document Vault and approved facts. |
| `POST /api/v1/learn-edits` | Bearer | Confirmation-gated Node 5 self-learning ingestion. Persists only explicitly confirmed edits and skips all sensitive categories (`saved_count`, `skipped_sensitive_count`). |
| `DELETE /api/v1/learned-memory` | Bearer | Hard-wipes all Tier 2 learned Q&A memory rows for the authenticated `candidate_id` (`{ deleted_count, cleared: true }`). |

### 4.6 Career Engine Gateway Proxy & Application Tracker (`src/backend/app/routers/phase_b.py`)

All Career Engine operations flow through FastAPI `/api/v1/phase-b/*` → `CareerOpsClient` (`app/services/career_ops_client.py`) → Repo 2 (`:8001/internal/*`). See [docs/CAREER_ENGINE_BRIDGE.md](CAREER_ENGINE_BRIDGE.md) for error mapping and timeouts.

| Gateway Route (`:8002`) | Upstream Engine Route (`:8001`) | Auth & Rules |
| :--- | :--- | :--- |
| `GET /api/v1/phase-b/health?probe=fast\|deep` | `GET /internal/health` | Bearer JWT. Degrades gracefully (`available: false`) without impacting core autofill. |
| `POST /api/v1/phase-b/jobs/scan` | `POST /internal/jobs/scan` | Bearer JWT + per-candidate rate limit. Zero-token multi-ATS board scan + repost clustering. |
| `POST /api/v1/phase-b/jobs/evaluate` | `POST /internal/jobs/evaluate` | Bearer JWT + per-candidate rate limit. Posting guard + structured A–H / 1–5 fit evaluation. |
| `POST /api/v1/phase-b/resumes/tailor` | `POST /internal/resumes/tailor` | Bearer JWT + per-candidate rate limit. **Rejects `skip_fact_check` with `400 VALIDATION_ERROR`.** Propagates Honesty Guard **`422 FACT_CHECK_BLOCKED`** verbatim with zero PDF emitted. |
| `POST /api/v1/phase-b/applications` | Local DB (`phase_b_repository.py`) | Bearer JWT. Upserts tenant-scoped application tracker record. |
| `GET /api/v1/phase-b/applications` | Local DB | Bearer JWT. Lists tenant-scoped applications (optional `?status=` filter). |
| `GET / PATCH / DELETE /api/v1/phase-b/applications/{application_id}` | Local DB | Bearer JWT. Strict tenant isolation (`404` on cross-tenant access). |

---

## 5. Strict `main` + `dev` Git Workflow & Repository Hygiene

Both **`unpaid-npc/hireloop-ai`** and **`unpaid-npc/hireloop-career-engine`** follow the exact same protected two-branch workflow:

```text
feature branch (feat/* or fix/*) ──PR──▶ dev ──Release PR──▶ main
```

1. **Never Push Directly to `main`:** `main` is the protected stable release branch on both repositories. Code reaches `main` **only** via reviewed Pull Requests from `dev`.
2. **All Feature Branches Branch Off `dev` and PR into `dev`:**
   - Parth: `feat/parth-*`, `fix/ext-*`, `fix/web-*`
   - Shubh: `feat/shubh-backend-*`, `feat/shubh-career-engine-*`, `fix/backend-*`
3. **PR Review Rule:**
   - Every PR into `dev` (and every release PR from `dev` into `main`) requires a clean diff check, passing automated tests (`uv run ruff check` + `uv run pytest -v` for backend; `npm run test:*` + `npm run build` for extension/web; `npm test` for Career Engine), and approval from the other lead.
   - PRs must stay within the author's owned directories unless explicitly coordinated as a joint PR.
4. **Zero-Secret & Zero-Binary Commit Policy:**
   - **Never commit:** `.env`, `.env.local`, `*.db`, `*.sqlite3`, `*.pem`, API keys, OAuth secrets, SMTP passwords, `node_modules/`, `.venv/`, `.output/`, `dist/`, `_debug/`, `_design-ref/`, `.mp4` recordings, or handoff `.zip` archives.
   - Only secret-free `.env.example` templates with obvious placeholders (`replace_with_*`) may exist in Git.
