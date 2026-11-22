# HireLoop AI — Team Task Split, Milestones & Upload Protocol

This document defines role boundaries, individual deliverable checklists, milestone deadlines, and the Git/handoff protocol for **HireLoop AI** (Human-in-the-Loop Career Page Auto-Fill Assistant & Self-Learning Chrome Extension). It aligns with [README.md](../README.md), [docs/CONTRACT_PARTH_SHUBH.md](CONTRACT_PARTH_SHUBH.md), and [docs/SECURITY.md](SECURITY.md).

---

## 1. Team Split & Governance

### 80 / 20 Ownership Split

- **Core Engineering (80% — Parth 40% + Shubh 40%)**:
  - **Parth (40%)** and **Shubh (40%)** own **100%** of system architecture, application coding (`src/web/`, `src/extension/`, `src/backend/`), database design, AI orchestration, debugging, integration testing, and CLI Git workflows (`dev` / `main` merges, conflict resolution, releases).
  - Both adhere strictly to the locked branding (`HireLoop AI`, `data-hl-uid`, `[HireLoop]`) and v1 API contract in [docs/CONTRACT_PARTH_SHUBH.md](CONTRACT_PARTH_SHUBH.md).
- **Support, Datasets, QA & Documentation (20% — Priyanshu 10% + Deepak 10%)**:
  - **Priyanshu (10%)** and **Deepak (10%)** own bounded non-coding deliverables: ATS field datasets, synthetic candidate resumes, competitor analysis matrix, QA checklists, before/after screenshots, documentation formatting, and Viva presentation slides.
  - **Strict Repository Boundary**: Priyanshu and Deepak commit **approved documentation only inside `/docs`** using the **GitHub Web UI**. They **never touch `/src`** and **never run CLI Git merges**.

### Hard Milestones

| Milestone | Date | Target / Gate Criteria |
| :--- | :--- | :--- |
| **Milestone 1 Freeze** | **Nov 28, 2026** | Feature freeze for M1 scope; Priyanshu Round 1 QA complete; `dev` integration verified |
| **Milestone 1 Demo** | **Nov 30, 2026** | Live demo gate — **Min 20% / Target 65%** end-to-end completion |
| **Code Freeze** | **Dec 2, 2026** | No new features in `/src`; bug fixes only after this date |
| **Final Submission & Viva** | **Dec 7, 2026** | Final codebase on `main`, complete `/docs`, QA evidence, and 15-slide Viva deck |

---

## 2. Individual Task Packages Table & Checklists

### Task Packages Overview

| Member | Share | Role | Owned Scope | Key Deliverables |
| :--- | :---: | :--- | :--- | :--- |
| **Parth** | 40% | Architecture, Extension, Web & Integration Lead | `src/extension/`, `src/web/`, GitHub Admin | WXT MV3 extension, DOM distillation (`<400` tokens), Tier 1 heuristics, Shadow DOM UI, repeaters, DataTransfer PDF upload, self-learning diff listener, sanitization, Raycast-style landing page |
| **Shubh** | 40% | Primary Technical & AI Lead | `src/backend/` | FastAPI v1 API, Docling PDF-to-Markdown parser, PostgreSQL 16 + `pgvector` (6 tables) + Redis, `BAAI/bge-m3` embeddings, 5-Node LangGraph + Pydantic AI pipeline, 5 guardrails, Node 5 learning, unit tests & token-cost benchmarks |
| **Priyanshu** | 10% | ATS Analysis & Verification Support | Non-coding QA & `/docs` (GitHub Web UI) | P1 (10 ATS portals / 120–150 fields), P2 (3-competitor matrix), P3 (5-page extension QA & screenshots), P4 (`/docs/USER_GUIDE.md`) |
| **Deepak** | 10% | Documentation, QA & Presentation Support | Non-coding Datasets, QA & `/docs` (GitHub Web UI) | D1 (3 synthetic resumes + Ground-Truth sheet), D2 (Synopsis, Feature Inventory, IEEE refs, `/docs/REFERENCES_AND_OVERVIEW.md`), D3 (10-step E2E QA), D4 (15-slide Viva deck & Sunday 8 PM tracker) |

---

### Parth — Architecture, Extension, Web & Integration Lead (40%)

**Owned Paths:** `src/extension/`, `src/web/`, GitHub Repository Administration

- [ ] **WXT Manifest V3 Chrome Extension**: Scaffold and maintain the MV3 extension architecture in `src/extension/` using `[HireLoop]` console logging and `VITE_API_BASE_URL` configuration.
- [ ] **DOM Distillation (`<400` tokens)**: Stamp interactive form elements with `data-hl-uid` and distill page forms into compact structured descriptors keeping payload size under 400 tokens per mapping request.
- [ ] **Tier 1 Local Heuristics**: Implement fast local matching against cached `CandidateLocalProfile` for deterministic fields before invoking backend RAG/LLM tiers.
- [ ] **React / Angular Prototype Setter + Synthetic Events**: Inject values using native HTML element property prototype setters and dispatch synthetic `input`, `change`, and `blur` events so SPA frameworks register updates cleanly.
- [ ] **Confidence-Driven Shadow DOM UI**: Render isolated Shadow DOM visual indicators matching the v1 action thresholds:
  - **Green (`>= 0.80`)**: `AUTO_FILL` (auto-populated & reviewable)
  - **Tab Ghost (`0.50 – 0.79`)**: `GHOST_TEXT` (inline ghost suggestion accepted via Tab / explicit confirmation)
  - **Amber (`< 0.50`)**: `NEEDS_USER_INPUT` (highlighted empty field prompting manual input)
- [ ] **`MutationObserver` Repeaters**: Detect dynamically added repeating form sections (e.g., multiple Work Experience / Education entries) and trigger re-distillation and mapping automatically.
- [ ] **`DataTransfer` PDF Upload**: Support automated resume file attachment on `<input type="file">` controls via the browser `DataTransfer` API.
- [ ] **Self-Learning Diff Listener**: Track only explicitly confirmed user edits (diffs against proposed values) and submit them to `POST /api/v1/learn-edits`.
- [ ] **Security Sanitization**: Enforce client-side exclusion filters so passwords, OTPs/2FA codes, legal attestations/signatures, and EEO demographic fields are never captured, logged, or transmitted.
- [ ] **GitHub Administration**: Configure `main` branch protection, review and merge PRs into `dev`/`main`, and enforce `.gitignore` / secret hygiene.
- [ ] **Raycast-Style Landing Page (`src/web/`)**: Build the HireLoop AI marketing/demo landing page following the dark Raycast-inspired design system in [docs/DESIGN.md](DESIGN.md).

---

### Shubh — Primary Technical & AI Lead (40%)

**Owned Paths:** `src/backend/`

- [ ] **FastAPI Backend (`src/backend/`)**: Implement locked v1 endpoints (`GET /health`, `POST /api/v1/profile/resume`, `GET /api/v1/profile/me`, `POST /api/v1/map-fields`, `POST /api/v1/learn-edits`) with Bearer JWT authentication and server-derived `candidate_id`.
- [ ] **Docling PDF-to-Markdown Parser**: Parse uploaded PDF resumes (enforcing 5 MB max size and `%PDF-` magic-byte header validation) into structured Markdown and `CandidateLocalProfile` JSON.
- [ ] **PostgreSQL 16 + `pgvector` (6 Tables) + Redis**: Design, migrate, and operate the 6-table relational + vector schema in PostgreSQL 16 with `pgvector`, alongside Redis caching/session support.
- [ ] **`BAAI/bge-m3` Embeddings**: Generate and index semantic embeddings for resume chunks and learned candidate memories in `pgvector`.
- [ ] **5-Node LangGraph + Pydantic AI Pipeline**: Orchestrate tiered field mapping across deterministic profile lookup, `pgvector` retrieval, LLM synthesis, confidence scoring, and strict Pydantic schema validation (`mapped_fields`).
- [ ] **5 Production Guardrails**: Enforce backend safety & reliability guardrails (file size/`%PDF-` check, JWT-derived identity isolation, strict Pydantic output validation, sensitive-field exclusion filter for passwords/OTPs/legal/EEO, and confidence threshold enforcement).
- [ ] **Node 5 Self-Learning Ingestion**: Process confirmed candidate edits in `POST /api/v1/learn-edits`, re-check sensitive exclusions server-side, embed approved answers, and upsert into episodic candidate memory.
- [ ] **Unit Tests**: Write automated unit/API tests covering auth, resume validation, mapping tiers, guardrails, and edit learning using synthetic fixtures only.
- [ ] **Token-Cost Benchmarks**: Measure and document prompt/completion token consumption and per-application API cost benchmarks for Viva defense.

---

### Priyanshu — ATS Analysis & Verification Support (10%)

**Commit Rule:** Approved docs inside `/docs` via GitHub Web UI only (never touch `/src` or run CLI Git merges).

- [ ] **P1 — Public ATS Portal Field Dataset (Reviewer: Parth)**
  - Audit **10 public ATS portals** across Greenhouse, Lever, and Ashby.
  - Record **120–150 form fields** (labels, input types, section headings, required flags, repeaters) and capture **10 blank page screenshots**.
- [ ] **P2 — Competitor Limitations Matrix (Reviewer: Shubh)**
  - Build a **3-competitor limitations matrix** comparing **Chrome Autofill**, **Simplify Copilot**, and **Skyvern / cloud browser bots** against HireLoop AI.
  - Write a concise **200-word analytical summary** highlighting HireLoop AI's human-in-the-loop and privacy advantages.
- [ ] **P3 — Unpacked Extension QA & Visual Proof (Reviewer: Parth)**
  - Execute a **5-page unpacked Chrome extension QA pass** and capture **10 Before/After screenshots** demonstrating Green / Ghost / Amber states and autofill accuracy.
  - **Round 1 Deadline:** Nov 28, 2026 | **Round 2 Deadline:** Dec 3, 2026.
- [ ] **P4 — User Guide Documentation (Reviewer: Parth)**
  - Commit approved `/docs/USER_GUIDE.md` via the **GitHub Web UI** by **Dec 4, 2026**.

---

### Deepak — Documentation, QA & Presentation Support (10%)

**Commit Rule:** Approved docs inside `/docs` via GitHub Web UI only (never touch `/src` or run CLI Git merges).

- [ ] **D1 — Synthetic Candidate Dataset & Ground Truth (Reviewer: Shubh)**
  - Author **3 synthetic resumes & cover letters** using **100% fake PII only**:
    1. **Aarav Sharma** — 6 years experience / Expected CTC `24 LPA` (`cand_01_aarav`)
    2. **Meera Patel** — 4 years experience
    3. **Rohan Verma** — 2 years experience
  - Deliver the accompanying **Ground-Truth sheet** mapping expected canonical answers for automated/manual accuracy scoring.
- [ ] **D2 — Academic & Technical Documentation (Reviewer: Shubh)**
  - Draft the **Project Synopsis**, **Feature Inventory**, and **12–15 IEEE-formatted References**.
  - Commit approved `/docs/REFERENCES_AND_OVERVIEW.md` via the **GitHub Web UI** by **Dec 4, 2026**.
- [ ] **D3 — E2E Self-Learning QA Checklist (Reviewer: Shubh & Parth)**
  - Run and document a **10-step end-to-end self-learning QA checklist** (upload synthetic resume -> autofill -> edit & confirm a value such as `24 LPA` -> verify memory persistence on a second portal) with timestamped screenshots by **Dec 3, 2026**.
- [ ] **D4 — Viva Presentation & Weekly Tracker (Reviewer: Shubh & Parth)**
  - Prepare the **15-slide Viva deck** by **Dec 5, 2026**.
  - Maintain and publish the **weekly Sunday 8:00 PM Deliverable Tracker** for the whole team.

---

## 3. Git Branch & Device Upload Protocol

### Branch Map & Permissions

| Branch | Owner / Access | Purpose & Rules |
| :--- | :--- | :--- |
| `main` | Protected (Parth merges via PR) | Production / Viva-ready branch; receives merges only from `dev` after verification |
| `dev` | Shared Integration (Parth & Shubh) | Integration branch for combining extension, web, backend, and approved docs |
| `feat/extension-dom-distill` | Parth | Chrome extension (`src/extension/`) development via local CLI Git |
| `feat/backend-langgraph-rag` | Shubh | FastAPI + LangGraph + `pgvector` (`src/backend/`) development via local CLI Git |
| `feat/web-landing-page` | Parth | Landing page (`src/web/`) development via local CLI Git |
| `/docs` Web UI commits | Priyanshu & Deepak | Upload/commit **only reviewer-approved Markdown files inside `/docs`** directly via the GitHub Web UI (targeting `dev` or a `docs/*` PR — never `/src`, never CLI merges) |

### Handoff & Verification Rule

1. **Verify before every commit or handoff**:
   - **Parth & Shubh**: Run local checks/tests, inspect `git status` and `git diff`, and confirm no unintended or ignored files are staged before pushing from local devices.
   - **Priyanshu & Deepak**: Verify Markdown rendering, links, tables, and image/file naming in the **GitHub Web UI Preview tab** (and confirm reviewer sign-off from Parth or Shubh) before clicking Commit / opening a PR in `/docs`.
2. **Zero Secrets & Zero Real PII (Non-Negotiable)**:
   - **Never commit `.env` files, API keys, JWT secrets, or database credentials** (see [docs/SECURITY.md](SECURITY.md) for secret hygiene and immediate key rotation steps).
   - **Never upload or commit real personal resumes, real phone numbers, or real applicant data** — use only the synthetic candidate personas (`Aarav Sharma`, `Meera Patel`, `Rohan Verma`) across local testing, screenshots, and QA checklists.
