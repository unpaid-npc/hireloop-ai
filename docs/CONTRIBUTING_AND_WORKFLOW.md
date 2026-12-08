# Contributing, 50-50 Ownership & Git Workflow

This document is the single source of truth for team ownership, branch topology, daily Git workflow, release procedures, and local service boundaries across both HireLoop AI repositories:
- **[`unpaid-npc/hireloop-ai`](https://github.com/unpaid-npc/hireloop-ai)** — Chrome MV3 Extension, Web Workspace & Document Vault, FastAPI Gateway, and Offline Mock Portals
- **[`unpaid-npc/hireloop-career-engine`](https://github.com/unpaid-npc/hireloop-career-engine)** — Stateless Node.js + Playwright Chromium Career Engine microservice

---

## 1. 50-50 Engineering Ownership Matrix

### Repository 1: `unpaid-npc/hireloop-ai`

| Area / Directory | Owner | GitHub Handle | Scope & Responsibilities |
| :--- | :--- | :--- | :--- |
| `src/extension/` | **Parth Lalit** | `@unpaid-npc` | Chrome MV3 extension (WXT + React), DOM distiller (`<400` tokens), Tier 1 heuristics, React/ARIA state filler, `DataTransfer` PDF attachment, confidence badges, self-learning tracker, and nonce web bridge |
| `src/web/` | **Parth Lalit** | `@unpaid-npc` | Vite + React Web Workspace, OAuth/email login UI, Document Vault review UI, extension pairing flow, and job discovery / resume tailoring / tracker workspace |
| `test-data/` | **Parth Lalit** | `@unpaid-npc` | Synthetic candidate fixtures and deterministic offline mock portals (`test-data/mock-portals/`) |
| `src/backend/` | **Shubh Yadav** | `@shubhyadav4838` | FastAPI Gateway (`:8002`), JWT/OAuth/OTP authentication, Document Vault extraction & RAG indexing, 4-node LangGraph autofill & self-learning pipeline, Career Engine HTTP client, and Alembic migrations |
| `docs/`, `.github/`, `README.md` | **Shared (Mutual Review)** | `@unpaid-npc` & `@shubhyadav4838` | OpenAPI contract (`docs/openapi.yaml`), technical documentation, PR template, and `CODEOWNERS` — requires agreement from both engineers |

### Repository 2: `unpaid-npc/hireloop-career-engine`

| Role | Engineer | GitHub Handle | Scope & Responsibilities |
| :--- | :--- | :--- | :--- |
| **Baseline Architecture** | **Parth Lalit** | `@unpaid-npc` | Initial internal HTTP API wrapper (`:8001`), contract schemas, Honesty Guard baseline, and Playwright PDF pipeline |
| **Active Optimization & Scaling** | **Shubh Yadav** | `@shubhyadav4838` | Scanner TTL caching & backoff, Gemini runtime hardening, `verify-cv-facts.mjs` Honesty Guard expansion, PDF rendering optimization, and test suite scaling (`9 -> 30+` tests) |

### Conflict-Prevention Rules
1. **Stay strictly within your owned directories.** Do not modify files in the other engineer's folders without an agreed contract Pull Request.
2. **Contract-first boundary changes.** Any non-additive change to REST routes, headers, or JSON schemas between `src/extension/` or `src/web/` and `src/backend/` must update `docs/openapi.yaml` in a mutually reviewed PR before client or server consumers change.
3. **Automated `CODEOWNERS` review.** `.github/CODEOWNERS` enforces owner review across `/src/extension/`, `/src/web/`, `/test-data/`, `/src/backend/`, `/docs/`, `/.github/`, and `/README.md`.

---

## 2. Branch Map Across Both Repositories

| Branch | Repo Presence | Status | Purpose & Rules | Direct Push? |
| :--- | :--- | :--- | :--- | :---: |
| **`main`** | Both repos | **LOCKED / Read-Only** | Frozen production release branch until the final milestone release. | **NO** |
| **`dev`** | Both repos | **ACTIVE INTEGRATION** | Complete integrated codebase. Every feature/fix branch starts from `dev` and merges back into `dev` via Pull Request. | **PR Only** |
| **`parth-part`** | `hireloop-ai` only | **READ-ONLY 50% SNAPSHOT** | Isolated showcase containing only Parth's 50% (`src/extension/`, `src/web/`, `test-data/` — intentionally omits `src/backend/`). | **NO** |
| **`shubh-part`** | `hireloop-ai` only | **READ-ONLY 50% SNAPSHOT** | Isolated showcase containing only Shubh's 50% (`src/backend/` — intentionally omits `src/extension/`, `src/web/`, `test-data/`). | **NO** |

> [!CAUTION]
> **NEVER MERGE `parth-part` OR `shubh-part` INTO `dev` OR `main`!**
> **Because each 50% showcase snapshot intentionally omits the other engineer's directories, merging either `parth-part` or `shubh-part` into `dev` or `main` will DELETE half of the repository. Keep both snapshot branches strictly read-only at all times.**

---

## 3. Conflict-Free Daily Git Loop

All day-to-day work uses short-lived feature branches created from `dev` and merged back into `dev` via Pull Request:

```text
dev ──▶ feat/<owner>-<task>  ──(Local Checks + Pull Request)──▶ dev
```

### Branch Naming
- Shubh (`@shubhyadav4838`): `feat/shubh-<task>` or `fix/shubh-<task>`
- Parth (`@unpaid-npc`): `feat/parth-<task>` or `fix/parth-<task>`
- Shared docs/config: `docs/<topic>` or `chore/<topic>`

### Step-by-Step PowerShell Workflow

```powershell
# 1. Start from an up-to-date dev branch
git checkout dev
git pull origin dev

# 2. Create a scoped feature branch
git checkout -b feat/shubh-short-task-name

# 3. Edit ONLY files inside your owned directories

# 4. Run mandatory lint, test, and build checks for touched areas
#    - src/backend/:            uv run ruff check; uv run pytest
#    - hireloop-career-engine:  npm run test:api
#    - src/web/:                npm run build; npm run lint; npm run test:auth; npm run test:vault
#    - src/extension/:          npm run check; npm run build; npm run test:contract; npm run test:engine; npm run test:bridge

# 5. Verify zero environment files, local SQLite databases, or secrets are staged
git status --short

# 6. Stage, commit, and push your feature branch
git add <owned-directory>
git commit -m "feat(scope): concise summary of change"
git push -u origin feat/shubh-short-task-name
```

7. Open a GitHub Pull Request targeting **`base: dev`** `<-` **`compare: feat/<owner>-<task>`** (never `base: main`), complete `.github/pull_request_template.md`, and request review.

---

## 4. Final Release Checklist (`dev` -> `main` -> Tag)

When promoting a verified milestone from `dev` to `main`:

1. **Full Green Verification on `dev`:**
   - `src/backend/`: `uv run ruff check` and `uv run pytest` pass 100%.
   - `hireloop-career-engine`: `npm run test:api` passes 100%.
   - `src/web/`: `npm run build`, `npm run lint`, `npm run test:auth`, and `npm run test:vault` pass 100%.
   - `src/extension/`: `npm run check`, `npm run build`, `npm run test:contract`, `npm run test:engine`, `npm run test:bridge`, and `npm audit` pass cleanly.
   - `docs/openapi.yaml`, `docs/STATUS_AND_ROADMAP.md`, and `docs/BACKEND_AND_ENGINE_GUIDE.md` match live routes and verified evidence.
2. **Unlock & Open Release PR:**
   - Repo admin (`@unpaid-npc`) temporarily lifts the read-only lock on `main`.
   - Open a Release PR (`base: main` `<-` `compare: dev`) approved by both `@unpaid-npc` and `@shubhyadav4838`.
3. **Merge, Tag & Re-Lock:**
   - Merge cleanly without force-pushing.
   - Tag the release commit (e.g., `v1.0.0`) on both repositories.
   - Re-enable the read-only branch lock on `main` immediately.

---

## 5. Locked Local Service Ports & Browser Isolation Rule

| Service | Directory / Repo | Locked Local URL | Access Policy |
| :--- | :--- | :--- | :--- |
| **Career Engine** | `unpaid-npc/hireloop-career-engine` | `http://127.0.0.1:8001` | **INTERNAL ONLY.** Loopback compute service authenticated via `X-Internal-Api-Key`. |
| **FastAPI Gateway** | `src/backend/` | `http://127.0.0.1:8002` | Authenticated REST entrypoint (`Authorization: Bearer <JWT>`) for Web Workspace and Chrome Extension. |
| **Web Workspace** | `src/web/` | `http://127.0.0.1:5174` | Candidate web app for OAuth/OTP sign-in, Document Vault, extension pairing, and job/resume workflows. |
| **Offline Mock Portals** | `test-data/mock-portals/` | `http://127.0.0.1:4174` | Deterministic local ATS HTML fixtures (Greenhouse, Workday, Generic Shadow-DOM/ARIA) for safe E2E testing. |

### Zero-Direct-Browser-to-`:8001` Rule
- Neither `src/web/` nor `src/extension/` may **ever** send HTTP requests directly to `127.0.0.1:8001`.
- Every Career Engine operation (`health`, `jobs/scan`, `jobs/evaluate`, `resumes/tailor`) must enter through the FastAPI Gateway (`127.0.0.1:8002`) under `/api/v1/phase-b/*`, where JWT verification, server-derived `candidate_id` scoping, per-tenant rate limiting, and `skip_fact_check` anti-bypass enforcement occur before `CareerOpsClient` calls `:8001`.
