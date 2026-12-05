# HireLoop AI — Phase B 50/50 Work Allocation & Dual-Repo Ownership Matrix

**Effective Phase:** Phase B (Production Hardening & Career Engine Integration)  
**Active Engineering Split:** **50% Parth Lalit (`unpaid-npc`) / 50% Shubh Yadav (`shubhyadav4838`)**  
**Repositories:**
1. `unpaid-npc/hireloop-ai`
2. `unpaid-npc/hireloop-career-engine`

> **Historical Academic Note (Phase A Archive):** The completed Phase A academic Viva release (archived at tag **`v1.0-phase-a-viva`**) operated under a 4-member `32% / 32% / 18% / 18%` academic allocation (see historical archive `docs/WORK_ALLOCATION_AND_STATUS.md`). Starting with Phase B promotion, active engineering, repository maintenance, optimization, and deployment across both repositories are split strictly **50% Parth / 50% Shubh**.

---

## 1. Executive Ownership Split (50% / 50%)

| Engineer | GitHub Handle | Share | Primary Technical Domain |
| :--- | :--- | :---: | :--- |
| **Parth Lalit** | `unpaid-npc` | **50%** | Chrome MV3 Extension (`src/extension/`), Monad Web Workspace (`src/web/`), Mock Portals (`test-data/`), Cross-Origin ATS Iframe Worker, Live ATS Field/Widget Optimization, Indian ATS Adapters, GitHub Admin & PR Gatekeeping |
| **Shubh Yadav** | `shubhyadav4838` | **50%** | FastAPI AI & Career Gateway (`src/backend/`), Auth/OAuth/SMTP OTP, Document Vault & Vault-to-RAG Indexing, LangGraph 3-Tier LLM Routing & Guardrails, Career Engine Optimization (`hireloop-career-engine`), PostgreSQL 16 + `pgvector` HNSW Migration, Backend & Career Engine Test Suites |

---

## 2. Repo 1: `unpaid-npc/hireloop-ai` — Module-by-Module Matrix

| Module / Path | Owner | Completed in Phase B (Done) | Handoff / Push Responsibilities | Next Optimization Tasks |
| :--- | :---: | :--- | :--- | :--- |
| **Chrome MV3 Extension Core** (`src/extension/entrypoints/background.js`, `content.js`, `webBridge.js`) | **Parth** | Vault-Only mode (`use_learned_qa: false`), raw Vault file attachment via `/documents/{id}/download`, cross-origin ATS iframe worker (`frameCoordinator.js`), nonce-verified bridge (`:5174` / `:5173`), `PhaseBPanel.jsx` | Merge Phase B extension updates to `main`; keep `.output/` untracked | Draggable & collapsible floating widget (Workable cookie-banner overlap fix); `15s` batch timeout resilience for SpaceX/heavy forms |
| **ATS Adapters & Form Engine** (`src/extension/utils/atsAdapters.js`, `domDistiller.js`, `reactSafeFiller.js`, `tier1Heuristics.js`, `pageGuard.js`) | **Parth** | Expanded Guardrail #4 client hard-blocks (payment/card/SSN/ID/sex/gender), non-bypass CAPTCHA/login-wall guard, Review Drawer with source/conflict attribution | Maintain `test:contract`, `test:engine`, `test:bridge`, `test:phase-b` passing on every PR | Fix DemoQA `react-datepicker` crash; SpaceX `+91` dial code selection; Stripe/Greenhouse `Degree`/`Job Title` & checkbox grouping; Ashby/Cohere Yes/No toggle fixes; add Indian ATS adapters (**Naukri**, **Instahyre**, **Wellfound**) |
| **Monad Web Workspace** (`src/web/`) | **Parth** | Redesigned Monad dark workspace on `:5174` (`AuthPage`, `DocumentVaultSection`, `ExtensionHubPage`, `PhaseBWorkspaceSection`, `PublicPreviewPage`), Google/GitHub OAuth callback handling, 3-Gate Document Vault UI, Career Engine workspace UI | Keep `test:auth`, `test:vault`, `test:phase-b`, `lint`, `build` green on `main` | Polish Stage 4 Career Engine end-to-end UX (scan → evaluate → tailor PDF preview → tracker sync) and production environment config |
| **Mock Portals & Synthetic Test Data** (`test-data/`) | **Parth** | Local mock ATS portals (`greenhouse-mock.html`, `workday-mock.html`, `generic-career-mock.html`) served on `:4174` + synthetic candidate fixtures | Keep 100% synthetic (zero real PII) | Add regression fixtures for `react-datepicker`, `+91` dial-code dropdowns, and Ashby/Cohere Yes/No toggles |
| **Auth, OAuth & Extension Linking** (`src/backend/app/routers/auth.py`, `vault.py`, `app/core/auth.py`, `app/services/email_otp.py`) | **Shubh** | Google & GitHub OAuth 2.0 flows, JWT Bearer server-derived `candidate_id`, 6-digit hashed SMTP OTP with console fallback, 2-minute single-use `hl_link_` pairing | Extract `HireLoop_PhaseB_Shubh_Handoff.zip` into `src/backend/`, verify `uv run ruff check` & `uv run pytest -v`, commit from `shubhyadav4838`, open PR #2 into `main` | Production SMTP OTP delivery configuration (SPF/DKIM/App Password or transactional SMTP provider) & OAuth redirect URI hardening for cloud deploy |
| **Document Vault & Vault-to-RAG** (`src/backend/app/routers/vault.py`, `app/services/vault_extractor.py`, `vault_rag.py`, `app/services/ingestion/`) | **Shubh** | Multi-doc `.pdf`/`.docx`/`.txt` upload, raw byte persistence + strict tenant-isolated `/download` (404 cross-tenant), `/re-extract`, `SENSITIVE_FACT_REGEX` blocking, automatic Vault-to-RAG chunk indexing | Push & verify `test_auth_and_vault.py`, `test_ingestion_*.py` in PR #2 | Optimize chunking & semantic retrieval recall across multi-document vaults; migrate embeddings & vector search to managed **PostgreSQL 16 + `pgvector` HNSW** |
| **LangGraph Mapping, Guardrails & Memory** (`src/backend/app/agent/`, `app/routers/mapping.py`, `app/services/guardrails.py`, `llm_provider.py`) | **Shubh** | 5-node LangGraph waterfall, Vault-Only `use_learned_qa` flag, `DELETE /api/v1/learned-memory`, expanded Guardrail #1–#5 (payment/card/SSN/ID/sex/gender hard-blocks) | Push & verify `test_langgraph_*.py`, `test_node_5_self_learning.py` in PR #2 | Tier 3 LLM latency & routing optimization (`gemini-3.5-flash-lite` for fast structured fields + `gemini-3.8-flash` for essays/screening questions); batch concurrency tuning |
| **Career Gateway Proxy & Tracker** (`src/backend/app/routers/phase_b.py`, `app/services/career_ops_client.py`, `app/db/phase_b_repository.py`) | **Shubh** | Server-to-server bridge (`:8002` → `:8001`), `X-Internal-Api-Key` isolation, `skip_fact_check` prohibition (`400`), Honesty Guard `422` passthrough, Application Tracker CRUD | Push & verify `test_career_ops_client.py`, `test_phase_b_bridge.py`, `test_phase_b_tracker.py` in PR #2 | Build read-only application status email tracker (IMAP/Gmail read-only status sync into `/api/v1/phase-b/applications`) |
| **Documentation & Contracts** (`docs/`) | **Joint (50/50)** | Upgraded v2.0 Contract, Security Policy, Work Allocation Matrix, Roadmap, and Shubh Handoff Guide | Mutual PR review on any contract or schema update | Keep `docs/openapi.yaml` synchronized with Phase B `/api/v1/phase-b/*` and `/api/v1/documents/*` routes |

---

## 3. Repo 2: `unpaid-npc/hireloop-career-engine` — Module-by-Module Matrix

| Module / Capability | Owner | Current Status | Handoff / Push Responsibilities | Next Optimization Tasks |
| :--- | :---: | :--- | :--- | :--- |
| **Internal HTTP Server & Auth Gate** (`:8001`, `/internal/*`) | **Joint (Parth init / Shubh opt)** | Loopback-only Node.js server enforcing `X-Internal-Api-Key`, `GET /internal/health?probe=fast\|deep` | Parth maintains gateway contract; Shubh clones & branches `feat/shubh-career-engine-opt` | Add structured latency metrics, graceful shutdown, and memory/browser-pool guards |
| **Multi-ATS Board Scanner & Repost Clustering** (`/internal/jobs/scan`) | **Shubh** | Zero-token multi-ATS job scanning and repost clustering operational | Verify existing tests pass before edits | Add TTL response caching, per-board rate-limit resilience, exponential backoff, and retry jitter |
| **Posting Guard & Fit Evaluator** (`/internal/jobs/evaluate`) | **Shubh** | Posting guard + structured 1–5 / A–H fit scoring operational | Maintain contract compatibility with `phase_b.py` | Improve scoring rubric calibration and deterministic fallback handling on partial JDs |
| **Honesty Guard & Tailored PDF Renderer** (`/internal/resumes/tailor`, `verify-cv-facts.mjs`) | **Shubh** | Mandatory `verify-cv-facts.mjs` zero-fabrication gate (`422 FACT_CHECK_BLOCKED`) + Playwright Chromium ATS PDF renderer | Keep `skip_fact_check` permanently disallowed | **Honesty Guard v2** (tighter entity/date/metric cross-checking), Playwright browser context reuse for faster PDF rendering, and **expand test suite from `9 → 30+` automated tests** |
| **Stage 4 E2E QA & Cloud Deployment** (Both Repos) | **Joint (50/50)** | Local dev stack (`:8001` / `:8002` / `:5174` / `:4174`) wired end-to-end | Joint QA sign-off before production release | Full Stage 4 E2E QA (Extension + Web + FastAPI + Career Engine) and production cloud deployment (managed PostgreSQL 16 + `pgvector`, Redis, FastAPI, private Career Engine container, static Web deploy) |

---

## 4. Verification Ownership Before Every PR Merge

- **Parth verifies (`src/extension/` & `src/web/`):**
  - `npm --prefix src/extension run check`
  - `npm --prefix src/extension run test:contract`
  - `npm --prefix src/extension run test:engine`
  - `npm --prefix src/extension run test:bridge`
  - `npm --prefix src/extension run test:phase-b`
  - `npm --prefix src/extension run build`
  - `npm --prefix src/web run test:auth`
  - `npm --prefix src/web run test:vault`
  - `npm --prefix src/web run test:phase-b`
  - `npm --prefix src/web run lint`
  - `npm --prefix src/web run build`
- **Shubh verifies (`src/backend/` & `hireloop-career-engine`):**
  - Inside `src/backend/`: `uv run ruff check` and `uv run pytest -v`
  - Inside `hireloop-career-engine/`: `npm test` (expanding `9 → 30+` tests)
