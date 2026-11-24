# HireLoop AI — Work Allocation, Completion Snapshot & Provenance Ledger

**Last Updated:** November 23, 2026  
**Project Group:** B.Tech. (CSE-DA) Group 5 — GLA University, Mathura (Supervisor: Dr. Rahul Pradhan)  
**Policy:** This document is the single source of truth for approved team workload allocation (`32% / 32% / 18% / 18%`), evidence-based project completion percentages, and honest workstream provenance. Unverified or unpushed local drafts are **never** counted as completed on GitHub.

> **Architecture Decision Note:** Frontend modules (`src/extension/` and `src/web/`) were standardized from TypeScript (in the initial synopsis) to plain JavaScript (ES2022 + React 18) for full-team maintainability and Viva readiness across all four members.

---

## 1. Approved Allocation Summary (Old % vs Approved %, Total = 100%)

Supersedes the original `80 / 20` (`40% / 40% / 10% / 10%`) split by assigning Step 3 (`src/web/` Raycast-inspired landing page in plain JavaScript ES2022 + React 18) evenly across Priyanshu (Half A) and Deepak (Half B) under Parth's PR review gate.

| Team Member | Old % | Approved % | Core Deliverables & Reserved End-Stage Ownership |
| :--- | :---: | :---: | :--- |
| **Parth Lalit** | 40% | **32%** | Chrome Extension (`src/extension/` E1–E6 in JavaScript ES2022 + React 18, mock portals), GitHub administration, PR review gatekeeper for `src/backend/` & `src/web/`, live ATS read-only tests, Dec 3 security audit, Nov 28 Milestone 1 & Final release merge to `main`, 2-minute backup demo video |
| **Shubh Yadav** | 40% | **32%** | FastAPI + LangGraph + `pgvector` backend (`src/backend/` B1–B6), local device verification & GitHub push on `feat/backend-langgraph-rag`, PR into `dev`, optional `$0` Neon Postgres+`pgvector` / Upstash Redis check, AI accuracy & zero-hallucination evaluation on P1/D1 data, Dec 2 code freeze, backend Viva defense |
| **Priyanshu Shrivas** | 10% | **18%** | Step 3 Landing Page `src/web/` **Half A** (Vite + JavaScript ES2022 + React 18 + Tailwind v4 scaffold with `docs/DESIGN.md` Raycast tokens, `GlassNavbar`, `HeroSection`, `InteractivePreview`, `FeatureGrid`) + Tasks **P1–P4** (10-portal ATS inventory, 3-competitor matrix, 5-page unpacked extension QA & 10 screenshots, `docs/USER_GUIDE.md` via GitHub Web UI) |
| **Deepak Goyal** | 10% | **18%** | Step 3 Landing Page `src/web/` **Half B** (`GuardrailsAndBenchmarks`, `SupportedPortals`, `InstallSection`, `Footer`, `npm run lint` / `npm run build` / responsive QA, `$0` static deploy on GitHub Pages or Cloudflare Pages) + Tasks **D1–D4** (3 synthetic PDF sets + Ground Truth, Synopsis/Report & `docs/REFERENCES_AND_OVERVIEW.md` via GitHub Web UI, 10-step E2E QA, 15-slide Viva deck & Sunday 8 PM tracker) |
| **Total** | **100%** | **100%** | **End-to-end Extension + Backend + Landing Page + Live QA + Academic Viva Delivery** |

### Updated Repository Boundary Rule
- **Priyanshu & Deepak** are now permitted to contribute code **ONLY inside `src/web/`** via Pull Requests on branch `feat/web-landing-page` (reviewed and merged exclusively by **Parth**), in addition to reviewer-approved Markdown commits inside `/docs` via the **GitHub Web UI**.
- **Priyanshu & Deepak** must **NOT** edit `src/extension/` or `src/backend/` and must **NOT** merge directly into `dev` or `main`.

---

## 2. Evidence-Based Completion Snapshot (as of Nov 23, 2026)

| Scope Basis | Merged on GitHub (`origin/dev`) | Verified Locally on Laptop (Not Yet on GitHub) | Combined Verified | Genuinely Remaining |
| :--- | :---: | :---: | :---: | :---: |
| **Expanded Scope (100% incl. `src/web/`)** | **31.0%** | **40.5%** | **71.5%** | **28.5%** |
| **Original Documented Scope (excl. `src/web/`)** | **36.5%** | **34.1%** | **70.6%** | **29.4%** |

> **Evidence Note:** Only commits actually pushed to `origin/dev` (`651970e`, `e9bde74`, `8a0b177`) count toward the **31.0%** GitHub-merged figure. Locally verified artifacts — specifically the backend draft on `local/shubh-handoff` (`44a4e90`, 32/32 `pytest` passed, `ruff` 0 errors), the plain-JS Raycast landing page Half A (`priyanshu-web-half-a.zip`, Chrome verified) & Half B (`local/web-handoff` `76b6231`, `0` lint errors, `vite build` 1.56s, `deepak-web-half-b.zip`), and pre-validated synthetic PDFs/templates inside `hireloop-handoffs\` — are tracked transparently under **Verified Locally (40.5%)** until each assigned owner verifies and uploads from their own device and GitHub account.

---

## 3. Master Provenance & Status Ledger

| Workstream / Task | Weight | Assigned Owner | Implemented / Drafted By | Reviewed By | Uploaded / Verified By | Real Status |
| :--- | :---: | :--- | :--- | :--- | :--- | :--- |
| **Repo Foundation & Contracts** | **5%** | Parth | Parth | Parth | Parth (`origin/dev`, `651970e` & `e9bde74`) | **4% done / 1% remaining** (collaborators, branch protection) |
| **Chrome Extension `src/extension/` E1–E6 + Mock Portals** | **30%** | Parth | Parth (converted to pure JavaScript ES2022 + React 18, verified on Greenhouse & Workday mocks) | Parth (Shubh pending) | Parth (`origin/dev`, `8a0b177`) | **27% done / 3% remaining** (live ATS check, Dec 3 security audit, `main` release) |
| **Backend `src/backend/` B1–B6** | **30%** | Shubh | Locally drafted by Parth (`local/shubh-handoff`, `44a4e90`, 32/32 `pytest`) | Shubh & Parth review pending | Upload by Shubh **PENDING** (`feat/backend-langgraph-rag`) | **0% on GitHub / 24% local verified / 6% remaining** |
| **Step 3 Raycast Landing Page `src/web/` Half A** | **7.5%** | Priyanshu | Locally drafted by Parth (`local/web-handoff`, plain JS, Chrome verified, exported `priyanshu-web-half-a.zip`) | Parth review pending | Priyanshu verification & push (`feat/web-landing-page`) **PENDING** | **0% GitHub / 6.0% local verified / 1.5% remaining** |
| **Step 3 Raycast Landing Page `src/web/` Half B** | **7.5%** | Deepak | Locally drafted by Parth (`local/web-handoff`, `76b6231`, plain JS, 0 lint errors, `vite build` 1.56s, Chrome verified, exported `deepak-web-half-b.zip`) | Parth review pending | Deepak verification, push & `$0` static deploy **PENDING** | **0% GitHub / 5.5% local verified / 2.0% remaining** |
| **Tasks P1, P2, P4** | **5%** | Priyanshu | Local templates/drafts prepared by Parth (`hireloop-handoffs\priyanshu\`) | Parth & Shubh review pending | Live P1 verification, Drive uploads, and GitHub Web UI `docs/USER_GUIDE.md` commit by Priyanshu **PENDING** | **0% uploaded / local templates drafted / live verification & uploads PENDING** |
| **Tasks D1, D2** | **5%** | Deepak | Local synthetic PDFs/drafts prepared by Parth (`hireloop-handoffs\deepak\`, 6 PDFs verified via `pypdf`) | Shubh review pending | Drive uploads, report formatting, and GitHub Web UI `docs/REFERENCES_AND_OVERVIEW.md` commit by Deepak **PENDING** | **0% uploaded / 6 PDFs & drafts verified locally / Drive, report & GitHub commit PENDING** |
| **Live QA & Viva P3, D3, D4** | **10%** | Priyanshu (P3) & Deepak (D3, D4) | Checklists & 15-slide text outline drafted by Parth | Parth & Shubh review pending | Live QA execution, screenshots, PPTX/Canva deck & rehearsal **PENDING** | **0% executed / checklists & slide script drafted / live QA, screenshots, deck & rehearsal PENDING** |

> **Ledger Reconciliation:** Workstream technical weights sum to **100.0%** (`5% + 30% + 30% + 7.5% + 7.5% + 5% + 5% + 10%`). Personal workload allocations (`32% Parth / 32% Shubh / 18% Priyanshu / 18% Deepak`) reflect cross-team PR gatekeeping, Shubh's AI accuracy/zero-hallucination evaluation on P1/D1 data, and Priyanshu/Deepak's joint Viva QA & landing-page delivery.
