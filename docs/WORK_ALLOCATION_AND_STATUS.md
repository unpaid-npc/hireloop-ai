# HireLoop AI — Work Allocation, Completion Snapshot & Provenance Ledger

**Last Updated:** November 24, 2026  
**Project Group:** B.Tech. (CSE-DA) Group 5 — GLA University, Mathura (Supervisor: Dr. Rahul Pradhan)  
**Policy:** This document is the single source of truth for approved team workload allocation (`32% / 32% / 18% / 18%`), evidence-based project completion statuses, and honest workstream provenance. Unverified, mock-only, or unpushed local work is **never** misrepresented as completed on GitHub or live-verified.

> **Architecture Decision Note:** Frontend modules (`src/extension/` and `src/web/`) were standardized from TypeScript (in the initial synopsis) to plain JavaScript (ES2022 + React 18) for full-team maintainability and Viva readiness across all four members.

---

## 1. Approved Allocation Summary (Old % vs Approved %, Total = 100%)

Supersedes the original `80 / 20` (`40% / 40% / 10% / 10%`) split by assigning Step 3 (`src/web/` Raycast landing page + Module 4 Auth + Module 5B Personal Document Vault in plain JavaScript ES2022 + React 18) evenly across Priyanshu (Half A) and Deepak (Half B) under Parth's PR review gate.

| Team Member | Old % | Approved % | Core Deliverables & Reserved End-Stage Ownership |
| :--- | :---: | :---: | :--- |
| **Parth Lalit** | 40% | **32%** | Chrome Extension (`src/extension/` E1–E6 + OpenAPI v1.1 Modules 1, 2, 3, 5A in JavaScript ES2022 + React 18; Greenhouse/Workday/Generic mock portals), GitHub administration, PR review gatekeeper for `src/backend/` & `src/web/`, live ATS read-only tests, Dec 3 security audit, Nov 28 Milestone 1 & Final release merge to `main`, 2-minute backup demo video |
| **Shubh Yadav** | 40% | **32%** | FastAPI + LangGraph + `pgvector` backend (`src/backend/` B1–B6 v1.0 + additive OpenAPI `v1.1.0` upgrade via `shubh-backend-v2-handoff.zip`), local device verification & GitHub push on `feat/backend-langgraph-rag`, PR into `dev`, optional `$0` Neon Postgres+`pgvector` / Upstash Redis check, AI accuracy & zero-hallucination evaluation on P1/D1 data, Dec 2 code freeze, backend Viva defense |
| **Priyanshu Shrivas** | 10% | **18%** | Step 3 Landing Page `src/web/` **Half A + Module 4 Auth UI** (Raycast scaffold, `GlassNavbar`, `HeroSection`, `InteractivePreview`, `FeatureGrid`, `AuthContext`, `AuthModal`, `apiAdapter` auth flows, `npm run test:auth`) + Tasks **P1–P4** (10-portal ATS inventory, 3-competitor matrix, 5-page unpacked extension QA & 10 screenshots, `docs/USER_GUIDE.md` via GitHub Web UI) |
| **Deepak Goyal** | 10% | **18%** | Step 3 Landing Page `src/web/` **Half B + Module 5B Bridge & Vault UI** (`GuardrailsAndBenchmarks`, `SupportedPortals`, `InstallSection`, `Footer`, `extensionBridge`, 3-gate `DocumentVaultSection`, `npm run test:vault`, `npm run lint`/`build`/responsive QA, `$0` static deploy) + Tasks **D1–D4** (3 synthetic PDF sets + Ground Truth, Synopsis/Report & `docs/REFERENCES_AND_OVERVIEW.md` via GitHub Web UI, 10-step E2E QA, 15-slide Viva deck & Sunday 8 PM tracker) |
| **Total** | **100%** | **100%** | **End-to-end Extension + Backend + Landing Page + Auth/Vault + Live QA + Academic Viva Delivery** |

### Updated Repository Boundary Rule
- **Priyanshu & Deepak** are permitted to contribute code **ONLY inside `src/web/`** via Pull Requests on branch `feat/web-landing-page` (reviewed and merged exclusively by **Parth**), in addition to reviewer-approved Markdown commits inside `/docs` via the **GitHub Web UI**.
- **Priyanshu & Deepak** must **NOT** edit `src/extension/` or `src/backend/` and must **NOT** merge directly into `dev` or `main`.

---

## 2. Evidence-Based Completion Snapshot (as of Nov 24, 2026)

| Status Tag | Meaning |
| :--- | :--- |
| `VERIFIED_ON_DEV` | Built, tested, and merged onto `origin/dev` on GitHub |
| `VERIFIED_LOCALLY_MOCK` | Verified locally on laptop under deterministic `Contract Mock v1.1` (not yet pushed by assigned owner or tested against live v1.1 backend) |
| `VERIFIED_LOCALLY (Shubh v1.0)` | Verified locally (`32/32` `pytest`, `ruff` 0 errors) on `local/shubh-handoff`; pending Shubh's device verification & GitHub PR |
| `HANDOFF_READY / PENDING_SHUBH_IMPLEMENTATION` | OpenAPI `v1.1.0` contract, Alembic migration guide, verifier script & prompt packaged in `shubh-backend-v2-handoff.zip`; live backend routes not yet implemented |

| Scope Basis | Merged on GitHub (`origin/dev`) | Verified Locally (Not Yet on GitHub) | Combined Verified | Genuinely Remaining |
| :--- | :---: | :---: | :---: | :---: |
| **Expanded Scope (100% incl. `src/web/` + v1.1 Extension)** | **32.0%** | **40.5%** | **72.5%** | **27.5%** |
| **Original Documented Scope (excl. `src/web/`)** | **37.5%** | **34.1%** | **71.6%** | **28.4%** |

> **Evidence Note:** Only commits merged on `origin/dev` (`651970e`, `e9bde74`, `8a0b177`, `47b91ad`, `258af6d`, `3dce371`, `24936e6`) count toward the GitHub-merged percentage. Locally verified artifacts — Shubh's v1.0 backend draft (`local/shubh-handoff`, `44a4e90`, 32/32 `pytest`), the upgraded `src/web/` Half A + Module 4 Auth & Half B + Module 5B Vault (`local/web-handoff`, `test:auth` 5/5, `test:vault` 5/5, `oxlint` 0 warnings / 0 errors, `vite build` 1.20s), and pre-validated synthetic PDFs/templates inside `hireloop-handoffs\` — remain tracked strictly under **Verified Locally** until each assigned owner verifies and pushes from their own device and GitHub account.

---

## 3. Master Provenance & Status Ledger

| Workstream / Task | Weight | Assigned Owner | Implemented / Drafted By | Reviewed By | Uploaded / Verified By | Real Status |
| :--- | :---: | :--- | :--- | :--- | :--- | :--- |
| **Repo Foundation, OpenAPI `v1.1.0` & Contracts** | **5%** | Parth | Parth (`docs/openapi.yaml`, `CONTRACT_PARTH_SHUBH.md`, `SECURITY.md`, `TEAM_TASK.md`, `WORK_ALLOCATION_AND_STATUS.md`) | Parth | Parth (`origin/dev` + `docs/v1-1-handoff-and-sync`) | `VERIFIED_ON_DEV` (**4.5% done / 0.5% remaining**: collaborators & `main` branch protection) |
| **Chrome Extension `src/extension/` E1–E6 + Modules 1, 2, 3, 5A + Mock Portals** | **30%** | Parth | Parth (pure JS ES2022 + React 18; `test:contract` 6/6, `test:engine` 4/4, `test:bridge` 4/4, `wxt build` 457.19 kB, Greenhouse/Workday/Generic mocks) | Parth (Shubh review pending) | Parth (`origin/dev`: `8a0b177`, `47b91ad`, `258af6d`, `3dce371`, `24936e6`) | `VERIFIED_ON_DEV` (**27.5% done / 2.5% remaining**: live ATS read-only tests, Dec 3 security audit, `main` release, 2-min demo video) |
| **Backend `src/backend/` v1.0 (B1–B6)** | **24%** | Shubh | Locally drafted by Parth (`local/shubh-handoff`, `44a4e90`, 32/32 `pytest`, `ruff` 0 errors) | Shubh & Parth review pending | Upload by Shubh **PENDING** (`feat/backend-langgraph-rag`) | `VERIFIED_LOCALLY (Shubh v1.0)` (**0% on GitHub / 24% local verified**) |
| **Backend `src/backend/` v1.1 Upgrade & P1/D1 AI Evaluation** | **6%** | Shubh | OpenAPI `v1.1.0` contract, Alembic guide, prompt & `verify_v1_1_contract.py` packaged by Parth (`shubh-backend-v2-handoff.zip`) | Shubh & Parth review pending | Implementation & verification by Shubh **PENDING** | `HANDOFF_READY / PENDING_SHUBH_IMPLEMENTATION` (`CONTRACT_SPECIFIED_PENDING_SHUBH_V1_1`) |
| **Step 3 Landing Page `src/web/` Half A + Module 4 Auth UI** | **7.5%** | Priyanshu | Locally drafted by Parth (`local/web-handoff`, `1e4dcd9`, `test:auth` 5/5, `oxlint` 0 warnings/errors, `vite build` ok) | Parth review pending | Priyanshu verification & push (`feat/web-landing-page`) **PENDING** | `VERIFIED_LOCALLY_MOCK` (**0% GitHub / 6.0% local verified / 1.5% remaining**) |
| **Step 3 Landing Page `src/web/` Half B + Module 5B Bridge & Vault UI** | **7.5%** | Deepak | Locally drafted by Parth (`local/web-handoff`, `test:vault` 5/5, `oxlint` 0 warnings/errors, `vite build` 1.20s) | Parth review pending | Deepak verification, push & `$0` static deploy **PENDING** | `VERIFIED_LOCALLY_MOCK` (**0% GitHub / 5.5% local verified / 2.0% remaining**) |
| **Tasks P1, P2, P4** | **5%** | Priyanshu | Local templates/drafts prepared by Parth (`hireloop-handoffs\priyanshu\`) | Parth & Shubh review pending | Live P1 verification, Drive uploads, and GitHub Web UI `docs/USER_GUIDE.md` commit by Priyanshu **PENDING** | **0% uploaded / local templates drafted / live verification & uploads PENDING** |
| **Tasks D1, D2** | **5%** | Deepak | Local synthetic PDFs/drafts prepared by Parth (`hireloop-handoffs\deepak\`, 6 PDFs verified via `pypdf`) | Shubh review pending | Drive uploads, report formatting, and GitHub Web UI `docs/REFERENCES_AND_OVERVIEW.md` commit by Deepak **PENDING** | **0% uploaded / 6 PDFs & drafts verified locally / Drive, report & GitHub commit PENDING** |
| **Live QA & Viva P3, D3, D4** | **10%** | Priyanshu (P3) & Deepak (D3, D4) | Checklists & 15-slide text outline drafted by Parth | Parth & Shubh review pending | Live QA execution, screenshots, PPTX/Canva deck & rehearsal **PENDING** | **0% executed / checklists & slide script drafted / live QA, screenshots, deck & rehearsal PENDING** |

> **Ledger Reconciliation:** Workstream technical weights sum to **100.0%** (`5% + 30% + 24% + 6% + 7.5% + 7.5% + 5% + 5% + 10%`). Personal workload allocations (**32% Parth / 32% Shubh / 18% Priyanshu / 18% Deepak**) reflect cross-team PR gatekeeping, Shubh's v1.1 backend upgrade + P1/D1 AI accuracy evaluation, and Priyanshu/Deepak's joint `src/web/` Auth/Vault delivery and Viva QA.
