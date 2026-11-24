# HireLoop AI — Team Task Split, Milestones & Upload Protocol

This document defines role boundaries, individual deliverable checklists, milestone deadlines, attribution standards, and the Git/handoff protocol for **HireLoop AI** (Human-in-the-Loop Career Page Auto-Fill Assistant & Self-Learning Chrome Extension). It aligns with [README.md](../README.md), [docs/CONTRACT_PARTH_SHUBH.md](CONTRACT_PARTH_SHUBH.md), [docs/WORK_ALLOCATION_AND_STATUS.md](WORK_ALLOCATION_AND_STATUS.md), and [docs/SECURITY.md](SECURITY.md).

> **Architecture Decision Note:** Frontend modules (`src/extension/` and `src/web/`) were standardized from TypeScript (in the initial synopsis) to plain JavaScript (ES2022 + React 18) for full-team maintainability and Viva readiness across all four members.

---

## 1. Team Split, Boundaries & Attribution Policy

### Approved Workload Redistribution (32% / 32% / 18% / 18% — Total 100%)

> **Change Log (Nov 22–23, 2026):** Supersedes the original `80 / 20` (`40% Parth / 40% Shubh / 10% Priyanshu / 10% Deepak`) baseline. Step 3 (`src/web/` Raycast-inspired landing page in plain JavaScript ES2022 + React 18) has been redistributed evenly into **Half A (Priyanshu)** and **Half B (Deepak)** under Parth's PR review gate so all four team members carry balanced technical, QA, and delivery ownership. See [docs/WORK_ALLOCATION_AND_STATUS.md](WORK_ALLOCATION_AND_STATUS.md) for the live provenance ledger and completion metrics.

- **Core Extension & Backend Engineering (64% — Parth 32% + Shubh 32%)**:
  - **Parth Lalit (32%)** owns the Chrome Extension (`src/extension/` E1–E6 + OpenAPI v1.1 Modules 1, 2, 3, 5A in JavaScript ES2022 + React 18; mock portals including `generic-career-mock.html`), GitHub repository administration, PR review gatekeeping for `src/backend/` & `src/web/`, live ATS read-only tests, Dec 3 security audit, Nov 28 Milestone 1 & final release merges to `main`, and the 2-minute backup demo video.
  - **Shubh Yadav (32%)** owns the FastAPI + LangGraph + `pgvector` backend (`src/backend/` B1–B6 v1.0 + additive OpenAPI `v1.1.0` upgrade via `shubh-backend-v2-handoff.zip`), local device verification & GitHub push on `feat/backend-langgraph-rag`, PR into `dev`, optional `$0` Neon Postgres+`pgvector` / Upstash Redis cloud check, AI accuracy & zero-hallucination evaluation on P1/D1 data, Dec 2 code freeze, and backend Viva defense.
  - Both adhere strictly to the locked branding (`HireLoop AI`, `data-hl-uid`, `[HireLoop]`), [docs/openapi.yaml](openapi.yaml), and [docs/CONTRACT_PARTH_SHUBH.md](CONTRACT_PARTH_SHUBH.md).
- **Landing Page (`src/web/`), Auth, Vault UI, Datasets, QA & Documentation (36% — Priyanshu 18% + Deepak 18%)**:
  - **Priyanshu Shrivas (18%)** owns Step 3 Landing Page `src/web/` **Half A + Module 4 Auth UI** (Vite + JavaScript ES2022 + React 18 + Tailwind v4 scaffold with `docs/DESIGN.md` Raycast tokens, `GlassNavbar`, `HeroSection`, `InteractivePreview`, `FeatureGrid`, `.env.example`, `apiAdapter.js` auth flows, `AuthContext.jsx`, `useAuth.js`, `AuthModal.jsx`, `npm run test:auth`) plus Tasks **P1–P4** (ATS form dataset, competitor matrix, unpacked extension QA, `docs/USER_GUIDE.md`).
  - **Deepak Goyal (18%)** owns Step 3 Landing Page `src/web/` **Half B + Module 5B Bridge & Vault UI** (`GuardrailsAndBenchmarks`, `SupportedPortals`, `InstallSection`, `Footer`, `extensionBridge.js`, `apiAdapter.js` v1.1 vault endpoints, 3-gate `DocumentVaultSection.jsx`, `npm run test:vault`, `npm run lint` / `npm run build` / responsive QA, `$0` static deploy on GitHub Pages or Cloudflare Pages) plus Tasks **D1–D4** (synthetic candidate PDFs & ground truth, synopsis/report & `docs/REFERENCES_AND_OVERVIEW.md`, 10-step E2E QA, 15-slide Viva deck & Sunday tracker).

### Updated Repository Boundary Rule

- **Permitted for Priyanshu & Deepak**:
  1. Code contributions **ONLY inside `src/web/`** via Pull Requests from `feat/web-landing-page` -> `dev`, reviewed and merged exclusively by **Parth**.
  2. Reviewer-approved Markdown documentation commits inside **`/docs`** via the **GitHub Web UI** (`docs/USER_GUIDE.md` for Priyanshu; `docs/REFERENCES_AND_OVERVIEW.md` for Deepak).
- **Strictly Prohibited for Priyanshu & Deepak**:
  - Must **NOT** edit or commit any files inside **`src/extension/`** or **`src/backend/`**.
  - Must **NOT** merge directly into `dev` or `main` (Parth is the sole merge gatekeeper).

### Attribution & Provenance Policy (Mandatory)

To maintain academic honesty and clear auditability across GitHub, Google Drive, and Viva grading, every tracker and handoff record MUST explicitly distinguish five separate fields:

1. **Assigned Owner** — The team member responsible for verifying, owning, and defending the deliverable.
2. **Implemented / Drafted By** — Who authored the initial local implementation, template, or draft.
3. **Reviewed By** — Who inspected code/docs/QA artifacts against project contracts and security rules.
4. **Uploaded / Verified By** — Who executed live verification on their own device and pushed/uploaded to GitHub or Drive from their own account.
5. **Real Status** — Honest, evidence-backed state (`Merged on GitHub`, `Verified Locally / Pending GitHub Push`, `Draft Prepared / Pending Live Verification`, `Not Started`). **Never claim locally drafted, unverified, or unpushed work is completed on GitHub.**

### Hard Milestones

| Milestone | Date | Target / Gate Criteria |
| :--- | :--- | :--- |
| **Milestone 1 Freeze** | **Nov 28, 2026** | Feature freeze for M1 scope; Priyanshu Round 1 QA complete; Shubh backend PR & `dev` integration verified |
| **Milestone 1 Demo** | **Nov 30, 2026** | Live demo gate — **Min 20% / Target 65%** end-to-end completion |
| **Code Freeze** | **Dec 2, 2026** | No new features in `/src` (including `src/web/` Half A & B); bug fixes only after this date |
| **Security & Live QA Audit** | **Dec 3, 2026** | Parth security audit + live ATS check; Priyanshu Round 2 QA (P3) & Deepak E2E QA (D3) completed |
| **Final Submission & Viva** | **Dec 7, 2026** | Final codebase on `main`, complete `/docs`, `$0` static landing page live, QA evidence, backup video, and 15-slide Viva deck |

---

## 2. Individual Task Packages Table & Checklists

### Task Packages Overview

| Member | Share | Role | Owned Scope | Key Deliverables |
| :--- | :---: | :--- | :--- | :--- |
| **Parth Lalit** | **32%** | Extension Lead, GitHub Admin & PR Gatekeeper | `src/extension/`, `test-data/mock-portals/`, GitHub admin, PR gatekeeper (`src/backend/`, `src/web/`) | WXT MV3 extension (E1–E6 + Modules 1, 2, 3, 5A in JavaScript ES2022 + React 18): OpenAPI v1.1 adapter & offline mock, Normal/Advanced popup, ATS + Generic Shadow DOM/ARIA form engine, non-bypass CAPTCHA/login guard, Source & Conflict Review Drawer, origin-checked `webBridge.js`, live ATS read-only tests, Dec 3 security audit, M1 & final `main` release, 2-min backup demo video |
| **Shubh Yadav** | **32%** | Backend & AI Systems Lead | `src/backend/` | FastAPI v1.0 API (B1–B6: Docling/`pypdf`, 6-table Alembic/`pgvector` + SQLite, 5-node LangGraph, 5 guardrails, 32 `pytest` tests) + additive OpenAPI `v1.1.0` upgrade (`shubh-backend-v2-handoff.zip`: SMTP OTP auth, optional OAuth, `hl_link_` extension linking, multi-doc vault & fact review, `verify_v1_1_contract.py`), GitHub PR (`feat/backend-langgraph-rag`), optional `$0` Neon/Upstash check, P1/D1 accuracy eval, Dec 2 code freeze, backend Viva defense |
| **Priyanshu Shrivas** | **18%** | Landing Page (Half A + Auth UI), ATS Analysis & QA | `src/web/` Half A (PR reviewed by Parth) + QA & `/docs` | **W1** (`src/web/` Half A: Raycast landing scaffold, `GlassNavbar`, `HeroSection`, `InteractivePreview`, `FeatureGrid`, plus **Module 4 Auth UI**: `AuthContext`, `AuthModal`, `apiAdapter` auth flows, `.env.example`, `npm run test:auth`), **P1** (10 ATS portals / 120–150 fields), **P2** (3-competitor matrix), **P3** (5-page extension QA & 10 screenshots), **P4** (`docs/USER_GUIDE.md` via GitHub Web UI) |
| **Deepak Goyal** | **18%** | Landing Page (Half B + Vault UI), Docs, QA & Viva | `src/web/` Half B (PR reviewed by Parth) + Datasets, QA & `/docs` | **W2** (`src/web/` Half B: `GuardrailsAndBenchmarks`, `SupportedPortals`, `InstallSection`, `Footer`, plus **Module 5B Bridge & Vault UI**: `extensionBridge`, 3-gate `DocumentVaultSection`, `npm run test:vault`, `npm run lint`/`build`, responsive QA, `$0` static deploy), **D1** (3 synthetic PDF sets + Ground Truth), **D2** (Synopsis, report, `docs/REFERENCES_AND_OVERVIEW.md` via GitHub Web UI), **D3** (10-step E2E QA), **D4** (15-slide Viva deck & Sunday 8 PM tracker) |

---

### Parth Lalit — Extension Lead, GitHub Admin & PR Gatekeeper (32%)

**Owned Paths:** `src/extension/`, `test-data/mock-portals/`, GitHub Repository Administration, PR Gatekeeper for `src/backend/` & `src/web/`

- [x] **WXT Manifest V3 Chrome Extension (E1–E6 + Modules 1, 2, 3, 5A — Pure JavaScript ES2022 + React 18)**: Verified and merged to `origin/dev` (`8a0b177`, `47b91ad`, `258af6d`, `3dce371`, `24936e6`) — OpenAPI `v1.1.0` contract adapter & offline mock (`test:contract` 6/6), Normal/Advanced popup with synced documents & manual link code fallback, ATS + Generic Shadow DOM/ARIA form engine + non-bypass CAPTCHA/login guard + Source & Conflict Review Drawer (`test:engine` 4/4, `generic-career-mock.html`), and origin/nonce-verified `webBridge.js` (`test:bridge` 4/4).
- [ ] **GitHub Administration**: Add collaborators, configure `main` branch protection, and enforce `.gitignore` / secret hygiene.
- [ ] **PR Review Gatekeeper**: Review and merge Shubh's `feat/backend-langgraph-rag` PR (v1.0 & v1.1) and Priyanshu/Deepak's `feat/web-landing-page` PRs into `dev`.
- [ ] **Live ATS Read-Only Tests**: Validate unpacked extension behavior safely on live public Greenhouse, Lever, and Ashby career pages (zero form submissions).
- [ ] **Dec 3 Security Audit**: Audit repository history, `.gitignore`, logs, API key hygiene, and Guardrail #4/#5 coverage ahead of final freeze.
- [ ] **Releases & Backup Demo Video**: Execute Nov 28 Milestone 1 freeze, final release merge (`dev` -> `main`), and record a 2-minute backup demo video before Viva.

---

### Shubh Yadav — Backend & AI Systems Lead (32%)

**Owned Paths:** `src/backend/`

- [ ] **v1.0 Device Verification & GitHub PR (`feat/backend-langgraph-rag`)**: Verify the locally drafted `src/backend/` B1–B6 codebase (`32/32` `pytest`, `ruff` 0 errors) on Shubh's own device, push `feat/backend-langgraph-rag` from Shubh's GitHub account, and open a PR into `dev`.
- [ ] **v1.1 Backend Upgrade (`shubh-backend-v2-handoff.zip` — OpenAPI `v1.1.0`)**: Apply the strictly additive 6-table Alembic migration (`MIGRATION_V1_TO_V1_1.md`), implement Auth + SMTP OTP (`SMTP_MODE=console` default), optional Google/GitHub OAuth (`503` when unset), `hl_link_` extension linking, multi-document vault (`.pdf`/`.docx`/`.txt`, `pending_review` facts, cascade delete), and additive `/api/v1/map-fields` provenance/conflict metadata while keeping all 32 v1.0 tests green. Verify with `python verify_v1_1_contract.py`.
- [ ] **Optional `$0` Cloud Verification**: Optionally validate PostgreSQL 16 + `pgvector` HNSW indexes on Neon free tier and TLS caching on Upstash Redis free tier (plus Google AI Studio free tier).
- [ ] **AI Accuracy & Zero-Hallucination Evaluation**: Evaluate Tier 1 / Tier 2 / Tier 3 mapping accuracy and Guardrail #1–#5 blocking behavior against Priyanshu's P1 ATS field inventory and Deepak's D1 synthetic candidate ground-truth dataset.
- [ ] **Dec 2 Code Freeze & Backend Viva Defense**: Coordinate Dec 2 `/src` code freeze with Parth and lead the Dec 7 Viva technical defense for LangGraph orchestration, `pgvector` retrieval, guardrails, and token benchmarks.

---

### Priyanshu Shrivas — Landing Page (Half A + Auth UI), ATS Analysis & QA (18%)

**Repository Boundary:** Code PRs **ONLY inside `src/web/`** via `feat/web-landing-page` (Parth reviews & merges) + approved `docs/USER_GUIDE.md` via GitHub Web UI. **Never edit `src/extension/` or `src/backend/`.**

- [ ] **W1 — Step 3 Raycast Landing Page `src/web/` Half A + Module 4 Auth UI (Reviewer: Parth — Due before Dec 2 Code Freeze)**
  - Verify the plain JavaScript (ES2022 + React 18) Half-A components (`GlassNavbar.jsx`, `HeroSection.jsx`, `InteractivePreview.jsx`, `FeatureGrid.jsx`) **plus Module 4 Auth layer** (`.env.example`, `src/services/apiAdapter.js` auth flows, `src/context/AuthContext.jsx`, `src/context/useAuth.js`, `src/components/AuthModal.jsx`, and `scripts/verifyAuthAdapter.mjs`) inside `src/web/`.
  - Run `npm install`, `npm run test:auth`, `npm run lint`, and `npm run build`, verify locally at `http://127.0.0.1:5173` (Sign Up, 6-digit Mock SMTP OTP + rate limit, Login, OAuth setup notice), push to `feat/web-landing-page` from Priyanshu's GitHub account, and coordinate cleanly with Deepak for Half B.
- [ ] **P1 — Public ATS Portal Field Dataset (Reviewer: Parth — Nov 26–28)**
  - Verify **10 real public ATS portals** (4 Greenhouse, 3 Lever, 3 Ashby; 120–150 fields) against the pre-populated template and capture **10 blank page screenshots** (`Portal_01_Blank.png`–`Portal_10_Blank.png`).
- [ ] **P2 — Competitor Limitations Matrix (Reviewer: Shubh — Nov 26–28)**
  - Review and submit the **3-competitor limitations matrix** (Chrome Autofill, Simplify Copilot, Skyvern / cloud browser bots vs HireLoop AI) + 200-word summary to Shubh.
- [ ] **P3 — Unpacked Extension QA & Visual Proof (Reviewer: Parth — Round 1: Nov 28 | Round 2: Dec 3)**
  - Execute the **5-page unpacked Chrome extension QA pass** (`TC-01`–`TC-05`, covering Normal/Advanced popup modes, `generic-career-mock.html` Shadow DOM/ARIA/CAPTCHA notice, and Review Drawer) and capture **10 Before/After screenshots** demonstrating Green / Ghost / Amber confidence states.
- [ ] **P4 — User Guide Documentation (Reviewer: Parth — Dec 4)**
  - Commit approved `docs/USER_GUIDE.md` via the **GitHub Web UI** from Priyanshu's own GitHub account.

---

### Deepak Goyal — Landing Page (Half B + Vault UI), Docs, QA & Viva (18%)

**Repository Boundary:** Code PRs **ONLY inside `src/web/`** via `feat/web-landing-page` (Parth reviews & merges) + approved `docs/REFERENCES_AND_OVERVIEW.md` via GitHub Web UI. **Never edit `src/extension/` or `src/backend/`.**

- [ ] **W2 — Step 3 Raycast Landing Page `src/web/` Half B + Module 5B Bridge & Vault UI + `$0` Deploy (Reviewer: Parth — Due before Dec 2 Code Freeze)**
  - Pull Priyanshu's Half-A commits on `feat/web-landing-page` and verify the plain JavaScript (ES2022 + React 18) Half-B components (`GuardrailsAndBenchmarks.jsx`, `SupportedPortals.jsx`, `InstallSection.jsx`, `Footer.jsx`, `DEPLOY_STATIC.md`) **plus Module 5B Bridge & Personal Document Vault** (`src/services/extensionBridge.js`, `src/services/apiAdapter.js` v1.1 vault endpoints, 3-gate `src/components/DocumentVaultSection.jsx`, updated `App.jsx`, and `scripts/verifyDocumentVault.mjs`).
  - Run `npm run test:auth`, `npm run test:vault`, `npm run lint`, production `npm run build`, and desktop/mobile responsive QA in Chrome (verifying the 3-Step Extension Gate, `.txt` pending-fact review, approve/edit/reject, cascade delete, and extension sync); push to `feat/web-landing-page` and open the PR into `dev` for Parth's review & merge.
  - Deploy the verified static `src/web/dist/` build on a **`$0` static host** (Cloudflare Pages or GitHub Pages) following `src/web/DEPLOY_STATIC.md` and verify live URL.
- [ ] **D1 — Synthetic Candidate Dataset & Ground Truth (Reviewer: Shubh — Nov 26–28)**
  - Review and upload all **6 pre-validated synthetic PDFs** (`Aarav Sharma`, `Meera Patel`, `Rohan Verma` — 100% fake PII) to Google Drive and import the Ground-Truth CSV into Google Sheets.
- [ ] **D2 — Academic & Technical Documentation (Reviewer: Shubh — Dec 4)**
  - Format the **Project Synopsis**, **Feature Inventory**, and **14 IEEE References** into the college report template, and commit approved `docs/REFERENCES_AND_OVERVIEW.md` via the **GitHub Web UI** from Deepak's GitHub account.
- [ ] **D3 — 10-Step E2E Self-Learning QA Checklist (Reviewers: Shubh & Parth — Dec 3)**
  - Execute live 10-step E2E QA (upload synthetic resume -> autofill -> edit & confirm `24 LPA` -> verify Tier 2 persistence on Portal #2) and upload timestamped screenshots.
- [ ] **D4 — 15-Slide Viva Presentation & Weekly Tracker (Reviewers: Shubh & Parth — Deck: Dec 5 | Tracker: Sun 8 PM)**
  - Build the **15-slide Viva deck** in Canva/PowerPoint (embedding real P3/D3/W2 screenshots), coordinate team rehearsal, and update the **Sunday 8:00 PM Deliverable Tracker** with honest provenance columns.

---

## 3. Git Branch & Device Upload Protocol

### Branch Map & Permissions

| Branch | Owner / Access | Purpose & Rules |
| :--- | :--- | :--- |
| `main` | Protected (Parth merges via PR) | Production / Viva-ready branch; receives merges only from `dev` after verification |
| `dev` | Shared Integration (Parth merges PRs; Shubh integrates backend) | Integration branch combining `src/extension/`, `src/backend/`, `src/web/`, and `/docs` |
| `feat/extension-dom-distill` | Parth | Chrome extension (`src/extension/`) development via local CLI Git |
| `feat/backend-langgraph-rag` | Shubh | FastAPI + LangGraph + `pgvector` (`src/backend/`) verification & PR via local CLI Git |
| `feat/web-landing-page` | Priyanshu (Half A) & Deepak (Half B) — **Parth reviews & merges** | Raycast landing page (`src/web/` ONLY — zero edits to `src/extension/` or `src/backend/`) |
| `/docs` Web UI commits | Priyanshu & Deepak | Upload/commit **only reviewer-approved Markdown files inside `/docs`** via the GitHub Web UI from each member's own account |

### Handoff & Verification Rule

1. **Verify before every commit or handoff**:
   - **Parth & Shubh**: Run local builds/linters/tests (`npm run check`, `npm run build` / `wxt build`, `ruff check`, `pytest -v`), inspect `git status` and `git diff`, and confirm no untracked `.env` or `*.db` files are staged before pushing.
   - **Priyanshu & Deepak (`src/web/` PRs)**: Verify `git status` touches ONLY `src/web/`, run `npm run lint` and `npm run build` cleanly, verify in Chrome, and open a PR into `dev` for Parth to review & merge.
   - **Priyanshu & Deepak (`/docs` Web UI commits)**: Verify Markdown rendering in the **GitHub Web UI Preview tab** and confirm reviewer sign-off before committing.
2. **Zero Secrets & Zero Real PII (Non-Negotiable)**:
   - **Never commit `.env` files, API keys, JWT secrets, or database credentials** (see [docs/SECURITY.md](SECURITY.md) for secret hygiene and immediate key rotation steps).
   - **Never upload or commit real personal resumes, real phone numbers, or real applicant data** — use only the synthetic candidate personas (`Aarav Sharma`, `Meera Patel`, `Rohan Verma`) across local testing, screenshots, and QA checklists.
