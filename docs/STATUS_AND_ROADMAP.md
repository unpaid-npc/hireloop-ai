# Verified Project Status & Milestone Roadmap

**Last Updated:** December 9, 2026
**Active Integration Branch:** `dev` (across `unpaid-npc/hireloop-ai` and `unpaid-npc/hireloop-career-engine`)

This document records **evidence-only** system status grounded strictly in observed automated checks, builds, and local verification runs, followed by our prioritized engineering roadmap.

---

## 1. Evidence-Only Capability Status Matrix

Status definitions:
- **`Working (Local)`** — Directly verified by passing automated test suites, clean production builds, or reproducible local E2E runs.
- **`Partially Working`** — Core code and contract tests pass, but live runtime integration or specific real-world inputs require follow-up fixes/hardening.
- **`Unverified`** — Implemented or scaffolded in code, awaiting live external portal/provider E2E testing.
- **`Missing`** — Planned capability not yet built.

| Subsystem / Capability | Status | Observed Evidence & Current Boundary |
| :--- | :---: | :--- |
| **FastAPI Gateway, Auth, Vault, LangGraph & Tracker Suite (`src/backend/`, `:8002`)** | **`Working (Local)`** | `pytest` suite passing and `ruff check` clean across JWT/dev-token auth, OAuth state/exchange unit coverage, 2-minute extension linking, Document Vault upload/download/facts/RAG indexing, 4-node `/api/v1/map-fields` pipeline, `/api/v1/learn-edits`, `CareerOpsClient` error translation, 10-minute (`600s`) SHA-256 TTL scan caching + `canonical_key` deduplication (`bypass_cache` stripping), and `/api/v1/phase-b/applications*` CRUD on local SQLite. |
| **Career Engine HTTP Contract & Honesty Guard (`hireloop-career-engine`, `:8001`)** | **`Working (Local)`** | `npm run test:api` contract tests passing on Node 22+, covering `X-Internal-Api-Key` constant-time auth, health probe shapes, validation envelopes, `:8001` `429` retry/backoff resilience, 8 verified live zero-auth India-hiring ATS boards (`Razorpay`, `Freshworks`, `Atlassian`, `Glean`, `Databricks`, `Cohere`, `Stripe`, `CRED`), and `verify-cv-facts.mjs` (`422 FACT_CHECK_BLOCKED`) anti-fabrication blocking. |
| **Web Workspace, India-First Job Discovery & Document Vault Build (`src/web/`, `:5174`)** | **`Working (Local)`** | Clean `vite build`, `oxlint`, and contract/auth/vault/phase-b tests (`npm run test:auth`, `npm run test:vault`, `npm run test:phase-b`), including curated India Live ATS Packs, Vault-resume keyword auto-fill, India metro `location_filter` presets, and compliant 1-click search handoff for **LinkedIn Jobs India**, **Internshala**, **Unstop**, **Instahyre**, and **Naukri** -> `Check Job Fit`. |
| **Chrome MV3 Extension Build, Audit & Offline Mock Portal E2E (`src/extension/`, `:4174`)** | **`Working (Local)`** | Clean `wxt build` (`.output/chrome-mv3`), `0` `npm audit` vulnerabilities, passing syntax/contract/engine/bridge tests, and verified local mock-portal E2E autofill (`<400`-token DOM distillation, React/ARIA state updates, `DataTransfer` PDF attachment, Green/Blue/Amber confidence badges, and **`Save to Memory`** Tier 2 recall). |
| **Live `:8002` <-> `:8001` Gemini Runtime QA (`scan` / `evaluate` / `tailor`)** | **`Partially Working`** | Gateway proxy and contract tests pass (`9/9`), but live end-to-end Gemini execution on `:8001` (ensuring `.env` `GEMINI_API_KEY` loads cleanly with `gemini_configured: true` under Node 22+ and completing live Stage 4 scan/evaluate/tailor QA) is still pending verification. |
| **Real-World Multi-Layout Document Vault E2E** | **`Partially Working`** | Synthetic/fixture `.pdf`, `.docx`, and `.txt` Vault uploads, fact review, and `vault_<category>` RAG retrieval pass automated tests; hardening against noisy multi-column real-world PDFs/DOCX resumes and scanned layouts is still in progress. |
| **Tier 3 `/api/v1/map-fields` LLM Latency** | **`Partially Working`** | Functional and guardrail-verified, but cold batched LLM resolution currently takes ~`10s` for ~12 unresolved fields (target: `<4s`). |
| **Live Public ATS Portals (Greenhouse, Lever, Workday, Ashby, Workable, Stripe, SpaceX, DemoQA)** | **`Unverified`** | Generic + ATS adapter heuristics exist in `src/extension/utils/atsAdapters.js`, but systematic live-portal E2E verification and widget collision fixes have not yet been signed off. |
| **PostgreSQL 16 + `pgvector` + Redis + Live TLS SMTP OTP** | **`Unverified`** | Portable ORM types (`PortableJSON`, `EmbeddingVector`), Alembic migrations `0001..0004`, Redis client, and TLS SMTP code paths exist, but live cloud/container PostgreSQL 16 + `pgvector`, network Redis, and live SMTP delivery remain unverified (local dev runs on SQLite + in-memory cache + dev OTP fallback). |
| **Resume-to-Auto-Discover Pipeline & Excel (`.xlsx`) Tracker Export** | **`Partially Working`** | Desktop India-first ATS discovery packs, Vault-resume keyword auto-fill (`extractResumeKeywordHints`), and compliant Indian platform deep-link launchpad are working locally in `src/web/src/features/career-portal/`; `.xlsx` spreadsheet export from the Application Tracker remains planned. |
| **Draggable/Collapsible Floating Extension Widget & Indian Job Portal Adapters** | **`Missing`** | Draggable/collapsible on-page widget positioning and dedicated DOM adapters for **Naukri**, **Instahyre**, and **Wellfound** are not yet implemented. |
| **Cloud Hosting & Production Deployment** | **`Missing`** | System currently runs 100% locally on `:8001`, `:8002`, `:5174`, and `:4174`; production hosting and CI/CD deployment are deferred to the final milestone. |

---

## 2. Prioritized Milestone Backlog

### Milestone 1 — Unblock Live Career Engine & Complete Stage 4 Live QA
- **Owners:** Shubh (`@shubhyadav4838`) & Parth (`@unpaid-npc`)
- Verify Node `^22.13.0 || >=23.4.0` + `.env` `GEMINI_API_KEY` loading in `hireloop-career-engine` so `GET /api/v1/phase-b/health?probe=deep` reports `available: true` and `gemini_configured: true`.
- Execute live end-to-end QA across `POST /api/v1/phase-b/jobs/scan`, `POST /api/v1/phase-b/jobs/evaluate`, `POST /api/v1/phase-b/resumes/tailor` (including both clean Playwright PDF generation and `422 FACT_CHECK_BLOCKED` rejection), and `/api/v1/phase-b/applications*` persistence from the Web Workspace (`:5174`).

### Milestone 2 — Resume-to-Auto-Discover & Excel (`.xlsx`) Tracker Export
- **Owners:** Parth (`src/web/`) & Shubh (`src/backend/` + `hireloop-career-engine`)
- **Delivered (India-First Discovery Wave):** Curated India Live ATS Packs (Razorpay, Freshworks, Atlassian, Glean, Databricks, Cohere, Stripe, CRED), candidate audience tracks (`College Fresher / Intern`, `Indian Tech Pro`, `Global / Custom ATS`), Vault-resume keyword auto-fill, compliant 1-click LinkedIn/Internshala/Unstop/Instahyre/Naukri search launchpad -> Paste-to-Fit handoff, and `:8002` 10-minute TTL scan caching.
- **Next:** Add structured Excel (`.xlsx`) export for tracked applications (company, role, canonical URL, status, fit score/grade, applied timestamp, and notes).

### Milestone 3 — Real-Document Vault Hardening & `<4s` Tier 3 Autofill Latency
- **Owner:** Shubh (`@shubhyadav4838`)
- Harden PDF/DOCX text normalization, section chunking, and deterministic + enriched fact extraction across diverse real-world resume layouts while preserving `SENSITIVE_FACT_REGEX` and human approval gates.
- Cut `POST /api/v1/map-fields` Tier 3 latency below `4s` via prompt compaction, concurrent embedding/RAG retrieval, and fast-model routing (`gemini-3.5-flash-lite` for short inputs, `gemini-3.8-flash` for essays).

### Milestone 4 — Draggable Widget, Live Global ATS QA & Indian Portal Adapters
- **Owner:** Parth (`@unpaid-npc`)
- Make the on-page extension floating widget draggable and collapsible so it never obscures underlying form inputs or action buttons.
- Complete live DOM E2E passes and edge-case fixes across **DemoQA**, **SpaceX**, **Workable**, **Ashby**, **Stripe**, **Greenhouse**, **Lever**, and **Workday**.
- Build and verify dedicated DOM adapters for **Naukri**, **Instahyre**, and **Wellfound**.

### Milestone 5 — Engine Scaling, Production Build & Cloud Readiness
- **Owners:** Shubh (`@shubhyadav4838`) & Parth (`@unpaid-npc`)
- Expand `hireloop-career-engine` `npm run test:api` coverage from `9` to `30+` tests, add scanner TTL caching + exponential backoff, and reuse warm Playwright Chromium instances.
- Validate PostgreSQL 16 + `pgvector` HNSW indexes, network Redis rate limiting, and live TLS SMTP OTP delivery.
- Package reproducible production builds, finalize deployment/hosting architecture, and execute the Release PR checklist (`dev` -> `main` -> tag).
