# What We Built & Roadmap Until April/May

This document summarizes everything verified and working today on `dev`, followed by our focused 50-50 optimization and polish roadmap leading into the April/May final presentation.

---

## 1. Completed & Verified Today

### Chrome MV3 Extension (`src/extension/`)
- **Compact DOM Distillation (`<400` tokens):** Distills complex ATS and custom career pages into minimal, sanitized field descriptors.
- **Tier 1–3 Autofill Waterfall:**
  - **Tier 1:** Instant local profile and approved Document Vault fact matching.
  - **Tier 2:** Learned Q&A recall from previously confirmed user answers.
  - **Tier 3:** FastAPI + LangGraph RAG resolution for unresolved open-ended or custom application questions.
- **React & ARIA State Bypass:** Framework-safe input/select/combobox filling that triggers React controlled state and ARIA listbox updates reliably.
- **`DataTransfer` PDF Attachment:** Programmatically attaches the candidate's resume PDF to `<input type="file">` controls without manual file browsing.
- **Labeled Confidence Badges:** Visual Green (`AUTO_FILL`), Blue (`GHOST_TEXT`), and Amber (`NEEDS_USER_INPUT`) indicators with clear status labels.
- **Confirmation-Gated Self-Learning Loop:** Edits are never silently saved; clicking **`Save to Memory`** persists verified answers for instant Tier 2 recall on future applications.

### Web Workspace, Auth & Document Vault (`src/web/` + `src/backend/`)
- **Google & GitHub OAuth + JWT Tenant Isolation:** Server-derived `candidate_id` authentication across all `/api/v1/*` routes, plus hashed email OTP flows.
- **Document Vault with Raw File Storage & Vault-to-RAG Extraction:** Supports `.pdf`, `.docx`, and `.txt` uploads, stores raw files per tenant, extracts structured candidate facts for human review, and indexes chunks for RAG retrieval.
- **Secure 2-Minute Nonce Extension Pairing:** Origin-verified `window.postMessage` handshake linking the web workspace to the Chrome extension without exposing bearer tokens to web pages.

### Career Engine Bridge & Automated Verification (`:8002 -> :8001`)
- **Career Engine Gateway Proxy:** FastAPI (`:8002`) securely proxies authenticated job scanning, role-fit evaluation, tailored resume generation, and application tracking to the internal Career Engine (`:8001`) using `X-Internal-Api-Key`.
- **Automated Test & Build Suite:** Passing backend (`pytest` + `ruff`), web workspace (`vite build` + contract/vault tests), and Chrome extension (`wxt build` + engine/bridge/contract tests) checks.

---

## 2. Next Optimization Track (Now -> April/May)

### Shubh's Optimization Focus (`src/backend/` + `hireloop-career-engine`)
1. **Cut Tier 3 `/map-fields` Latency:** Profile and optimize the LangGraph + LLM pipeline to reduce Tier 3 mapping latency (currently ~10s for 12 fields) through smarter model routing, prompt trimming, and concurrent batching.
2. **Fix `GEMINI_API_KEY` Loading in Career Engine (`:8001`):** Ensure environment loading cleanly initializes Gemini so `/internal/health` reports `gemini_configured: true`.
3. **Job Board Scan Caching & Rate-Limit Resilience:** Add TTL caching per board/query, per-host rate limiting, and exponential backoff with jitter to `/internal/jobs/scan`.
4. **Strengthen Honesty Guard & Tailored PDF Formatting:** Harden `verify-cv-facts.mjs` anti-fabrication checks (`422 FACT_CHECK_BLOCKED`) and polish Playwright Chromium ATS PDF layout/page budgets.
5. **Grow Career Engine Test Suite (`9 -> 30+` tests):** Expand automated coverage across scanner caching, retry handling, repost clustering, Honesty Guard edge cases, and PDF rendering limits.
6. **Enable Live SMTP OTP Email Delivery:** Configure and verify TLS SMTP email delivery for production OTP codes (keeping console mode for `$0` local dev).
7. **Migrate SQLite to PostgreSQL 16 + `pgvector` HNSW Indexes:** Validate Alembic migrations and `pgvector` HNSW similarity indexes for multi-user deployment while keeping local SQLite dev fallback working.

### Parth's Polish Focus (`src/extension/` + `src/web/`)
1. **Draggable & Collapsible Floating Widget:** Upgrade the on-page autofill overlay so candidates can drag, collapse, and reposition it freely without blocking form controls.
2. **Live ATS Portal Edge-Case Fixes:** Resolve DOM and widget edge cases across live portals including **DemoQA**, **SpaceX**, **Workable**, **Ashby**, and **Stripe**.
3. **Indian Job Portal DOM Adapters:** Build and test targeted DOM adapters for **Naukri**, **Instahyre**, and **Wellfound**.
4. **Final UI/UX Polish:** Refine workspace transitions, Review Drawer ergonomics, empty/error states, and demo readiness for the April/May presentation.
