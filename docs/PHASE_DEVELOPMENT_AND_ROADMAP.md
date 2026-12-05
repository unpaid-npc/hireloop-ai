# HireLoop AI — Phase Development History & Optimization Roadmap

This document tracks HireLoop AI from its archived **Phase A Viva baseline**, through **completed Phase B production upgrades**, into the **immediate 50/50 optimization backlog** split between **Parth Lalit (`unpaid-npc`)** and **Shubh Yadav (`shubhyadav4838`)** across both `unpaid-npc/hireloop-ai` and `unpaid-npc/hireloop-career-engine`.

---

## 1. Archived Phase A Baseline (`v1.0-phase-a-viva`)

**Status:** **COMPLETED & ARCHIVED** (Dec 5 Academic Viva Baseline, tag `v1.0-phase-a-viva`)

- **Core Delivery:**
  - Local 3-Tier field-mapping waterfall (`TIER_1_PROFILE` → `TIER_2_LEARNED_MEMORY` → `TIER_3_LLM_RAG`) orchestrated by 5-node LangGraph with Guardrails #1–#5.
  - Chrome MV3 extension (WXT + plain JavaScript ES2022 + React) with DOM distillation (`data-hl-uid`), confidence badges (`AUTO_FILL`, `GHOST_TEXT`, `NEEDS_USER_INPUT`), Review Drawer, and confirmation-gated self-learning.
  - Offline mock ATS portals (`greenhouse-mock.html`, `workday-mock.html`, `generic-career-mock.html`) and synthetic candidate profiles.
  - **53 passing automated tests** across backend `pytest` and extension/web verification scripts.
- **Governance Note:** Phase A operated under the academic `32% / 32% / 18% / 18%` allocation. The frozen Viva snapshot remains preserved at `v1.0-phase-a-viva` and is not modified by Phase B work.

---

## 2. Completed in Phase B (Current Production Baseline)

**Active Phase B Topology:** Career Engine `:8001` (internal only) ← FastAPI Gateway `:8002` ← Monad Web Workspace `:5174` & Chrome MV3 Extension (with Local Mock Portals on `:4174`).

| Pillar | What Was Shipped in Phase B |
| :--- | :--- |
| **Auth & Social OAuth** | Full email/password + 6-digit hashed SMTP OTP registration/login, plus **Google & GitHub OAuth 2.0** (`/api/v1/auth/oauth/{provider}/start`, `/callback`, `/exchange`) with strict JWT Bearer server-derived `candidate_id` tenant isolation. |
| **3-Gate Personal Document Vault** | Multi-document `.pdf`/`.docx`/`.txt` vault (`GET/POST/DELETE /api/v1/documents/*`), raw file byte storage + tenant-isolated **`GET /api/v1/documents/{id}/download`** (`404` cross-tenant) for direct ATS `<input type="file">` resume attachment, **`/re-extract`**, `SENSITIVE_FACT_REGEX` blocking, explicit `pending_review → approved` review flow, and automatic **Vault-to-RAG chunk indexing** (`app/services/vault_rag.py`). |
| **Vault-Only Mode & Clean Memory Controls** | `use_learned_qa` flag on `POST /api/v1/map-fields` (`false` in Vault-Only mode to prevent cross-site memory leakage), zero login-account name pollution, and **`DELETE /api/v1/learned-memory`** for one-click learned memory wipes. |
| **Expanded Guardrails (#1–#5)** | Hardened `LEGAL_AND_SENSITIVE_PATTERN` covering payment/credit/debit cards, CVV/expiry, bank/routing/IBAN/IFSC, SSN/Passport/Aadhaar/PAN/Driver's License, and `sex`/`gender` EEO fields alongside CAPTCHA/login-wall non-bypass. |
| **Monad Web Workspace (`:5174`)** | Complete dark-mode Monad UI (`AuthPage`, `DocumentVaultSection`, `ExtensionHubPage`, `PhaseBWorkspaceSection`, `PublicPreviewPage`) with 2-minute nonce extension linking (`webBridge.js`). |
| **Career Engine Bridge & Gateway (`:8001` ↔ `:8002`)** | Stateless Node.js + Playwright Chromium Career Engine (`hireloop-career-engine`) bridged behind FastAPI `/api/v1/phase-b/*` (`CareerOpsClient` + `X-Internal-Api-Key`), supporting multi-ATS job scanning, posting guard + 1–5 / A–H fit evaluation, mandatory Honesty Guard (`422 FACT_CHECK_BLOCKED`) tailored PDF rendering, and tenant-scoped Application Tracker CRUD. |
| **Cross-Origin ATS Iframe Worker** | `frameCoordinator.js` + `content.js` support for distilling and filling embedded ATS frames cleanly without breaking top-frame coordination. |

---

## 3. Immediate Optimization Backlog (What's Left — Split 50/50)

### Track A — Parth Lalit (`unpaid-npc`, 50%: Extension, Web & Live ATS Hardening)

| Priority | Task | Target Area | Acceptance Criteria |
| :---: | :--- | :--- | :--- |
| **P1** | **Draggable & Collapsible Floating Widget (Workable Cookie Fix)** | `src/extension/utils/confidenceUi.js`, `content.js` | Floating HireLoop widget can be dragged to any viewport corner and collapsed to a compact pill so it never obscures Workable/ATS cookie consent banners or bottom action bars. |
| **P1** | **DemoQA `react-datepicker` Crash Fix** | `src/extension/utils/reactSafeFiller.js` | Prevent `react-datepicker` controlled-input crashes when filling date fields; dispatch framework-safe input/change/blur events without invalid intermediate date states. |
| **P1** | **SpaceX `+91` Dial Code & `15s` Batch Timeout Fix** | `src/extension/utils/atsAdapters.js`, `apiClient.js`, `content.js` | Correctly resolve international phone country-code selectors (`+91` / India) on SpaceX/Greenhouse forms and handle heavy forms cleanly with chunked batching / `15s` timeout resilience. |
| **P1** | **Stripe / Greenhouse `Degree`, `Job Title` & Checkbox Grouping Fixes** | `src/extension/utils/domDistiller.js`, `atsAdapters.js`, `tier1Heuristics.js` | Accurately distinguish `Degree` vs. `Discipline` vs. `Job Title` comboboxes on Stripe/Greenhouse and group multi-checkbox fieldsets under their parent question label. |
| **P2** | **Ashby / Cohere Yes/No Toggle Fixes** | `src/extension/utils/reactSafeFiller.js`, `atsAdapters.js` | Reliably detect and toggle custom button-group / ARIA `Yes` / `No` controls used on Ashby and Cohere career pages. |
| **P2** | **Indian ATS Adapters** | `src/extension/utils/atsAdapters.js` | Add dedicated field-distillation and fill adapters for **Naukri**, **Instahyre**, and **Wellfound** (preserving zero auto-submit and non-bypass guardrails). |

### Track B — Shubh Yadav (`shubhyadav4838`, 50%: Backend AI, Career Engine & Cloud Data)

| Priority | Task | Target Area | Acceptance Criteria |
| :---: | :--- | :--- | :--- |
| **P1** | **Phase B Backend Handoff & PR #2 Merge** | `unpaid-npc/hireloop-ai` (`src/backend/`) | Extract `HireLoop_PhaseB_Shubh_Handoff.zip`, verify `uv run ruff check` & `uv run pytest -v`, commit from `shubhyadav4838` on `feat/phase-b-shubh-backend`, and merge PR #2 into `main`. |
| **P1** | **Tier 3 LLM Latency & Model Routing Optimization** | `src/backend/app/services/llm_provider.py`, `app/agent/nodes_llm_guardrails.py` | Route structured short-form fields to **`gemini-3.5-flash-lite`** and long-form essay/screening prompts to **`gemini-3.8-flash`** with parallelized batching and reduced p95 latency. |
| **P1** | **Career Engine Board Scanner Caching & Rate-Limit Resilience** | `unpaid-npc/hireloop-career-engine` (`/internal/jobs/scan`) | Add TTL cache layer per board/query, per-ATS rate-limit handling, exponential backoff with jitter, and graceful partial-result reporting. |
| **P1** | **Honesty Guard v2, PDF Optimization & Test Expansion (`9 → 30+`)** | `unpaid-npc/hireloop-career-engine` (`verify-cv-facts.mjs`, PDF renderer, tests) | Strengthen entity/date/metric anti-fabrication checks (Honesty Guard v2), reuse Playwright browser contexts for faster PDF generation, and expand automated tests from **`9` to `30+`**. |
| **P2** | **Managed PostgreSQL 16 + `pgvector` HNSW Migration** | `src/backend/alembic/`, `app/db/` | Validate Alembic migrations and HNSW vector index creation on managed PostgreSQL 16 + `pgvector` (e.g., Neon) with zero SQLite regressions for local dev. |
| **P2** | **SMTP OTP Production Setup** | `src/backend/app/services/email_otp.py`, `.env.example` | Configure production TLS SMTP delivery (dedicated sender domain / app password, retry & error logging without leaking OTPs) for cloud deployment. |
| **P3** | **Read-Only Application Status Email Tracker** | `src/backend/app/routers/phase_b.py`, `app/services/` | Optional read-only email status parser (strictly read-only scopes; never sends emails) that updates Application Tracker statuses (`applied → interview / offer / rejected`). |

### Track C — Joint Milestone (Parth + Shubh, 50/50)

| Milestone | Scope | Exit Criteria |
| :--- | :--- | :--- |
| **Stage 4 Career Engine End-to-End QA** | Full loop across Extension + Monad Web Workspace (`:5174`) + FastAPI Gateway (`:8002`) + Career Engine (`:8001`) | Scan live/mock ATS boards → evaluate fit (1–5 / A–H) → tailor resume PDF (verifying both PASS render and `422 FACT_CHECK_BLOCKED` rejection) → attach/autofill via extension → track in Application Tracker with zero tenant leakage. |
| **Production Cloud Deployment** | Managed PostgreSQL 16 + `pgvector`, Redis, FastAPI Gateway, private-network Career Engine container, static Web deploy, Chrome Extension release bundle | HTTPS endpoints live, OAuth redirect URIs & CORS locked to production domains, SMTP OTP verified, zero secrets in Git, and monitoring/health checks green. |
