# HireLoop AI

**Human-in-the-Loop Career Page Autofill Assistant, Verified Personal Document Vault, Self-Learning Chrome Extension & Career Engine**

HireLoop AI helps job candidates complete complex ATS and custom career application forms quickly without sacrificing accuracy, privacy, or human control:
- **Chrome MV3 Autofill & Self-Learning (`src/extension/`):** Distills career-page DOM controls (`<400` tokens), resolves fields through a 3-tier waterfall (local profile & approved Vault facts -> learned Q&A recall -> FastAPI + LangGraph RAG), attaches resume PDFs via `DataTransfer`, renders Green/Blue/Amber confidence badges (`AUTO_FILL`, `GHOST_TEXT`, `NEEDS_USER_INPUT`), and learns edits **only** when the user clicks **`Save to Memory`**.
- **Web Workspace & Personal Document Vault (`src/web/` + `src/backend/`):** Server-derived JWT tenant isolation, Google/GitHub OAuth + email OTP, 2-minute nonce extension pairing, human-reviewed Document Vault fact extraction (`.pdf`, `.docx`, `.txt`), and `vault_<category>` RAG indexing.
- **Job Discovery, Role-Fit Scoring & Honesty-Guarded Tailored Resumes (`:8002` <-> `:8001`):** FastAPI proxies authenticated `/api/v1/phase-b/*` requests to the internal stateless Career Engine ([`unpaid-npc/hireloop-career-engine`](https://github.com/unpaid-npc/hireloop-career-engine)) for multi-ATS scanning, fit evaluation, Playwright Chromium PDF rendering gated by `verify-cv-facts.mjs` (`422 FACT_CHECK_BLOCKED` on any unverified claim), and tenant-scoped application tracking.

Autofill is **100% user-initiated**, never clicks `Submit`, and never bypasses CAPTCHAs or login walls.

---

## 4-Service Local Architecture

| Service | Location / Repository | Locked Local URL | Boundary & Owner |
| :--- | :--- | :--- | :--- |
| **Career Engine** | [`unpaid-npc/hireloop-career-engine`](https://github.com/unpaid-npc/hireloop-career-engine) | `http://127.0.0.1:8001` | **INTERNAL ONLY** (`X-Internal-Api-Key` from `:8002`; zero direct browser calls). Baseline: `@unpaid-npc`; Active optimization: `@shubhyadav4838`. |
| **FastAPI Gateway** | `src/backend/` | `http://127.0.0.1:8002` | Single authenticated REST gateway (`Authorization: Bearer <JWT>`). Owned by `@shubhyadav4838`. |
| **Web Workspace & Vault** | `src/web/` | `http://127.0.0.1:5174` | Vite + React candidate workspace, Document Vault & tracker UI. Owned by `@unpaid-npc`. |
| **Offline Mock Portals** | `test-data/mock-portals/` | `http://127.0.0.1:4174` | Deterministic local ATS HTML fixtures for safe E2E autofill testing. Owned by `@unpaid-npc`. |

*(Chrome Extension builds to `src/extension/.output/chrome-mv3` and loads unpacked via `chrome://extensions`.)*

---

## 60-Second Local Quickstart (Windows PowerShell)

**Prerequisites:** **Python 3.13+**, **`uv`**, **Node.js `^22.13.0 || >=23.4.0`** *(do NOT use Node 20 — `:8001` requires Node 22+)*, and **Git**.
Copy `.env.example` -> `.env` in `src/backend/` and `hireloop-career-engine/` (ensure `PORT=8002` on backend, `PORT=8001` on engine, `CAREER_OPS_INTERNAL_API_KEY` == `INTERNAL_API_KEY`, and `GEMINI_API_KEY` set in both). Never commit `.env` or local SQLite database files.

```powershell
# 1. Career Engine (:8001 — companion repo: unpaid-npc/hireloop-career-engine)
cd ..\hireloop-career-engine
npm install
npm run start:api

# 2. FastAPI Gateway (:8002)
cd ..\hireloop-ai\src\backend
uv sync
uv run alembic upgrade head
uv run uvicorn app.main:app --host 127.0.0.1 --port 8002 --reload

# 3. Web Workspace & Document Vault (:5174)
cd ..\web
npm install
npm run dev -- --port 5174

# 4. Chrome Extension (load src/extension/.output/chrome-mv3 in chrome://extensions)
cd ..\extension
npm install
npm run build

# 5. Offline Mock Portals (:4174)
cd ..\..\test-data\mock-portals
python -m http.server 4174 --bind 127.0.0.1
```

### Fast Verification Suite

```powershell
# Career Engine contract tests (in hireloop-career-engine)
npm run test:api

# FastAPI Gateway lint & pytest suite
cd src/backend; uv run ruff check; uv run pytest

# Web Workspace build, lint & contract/vault tests
cd src/web; npm run build; npm run lint; npm run test:auth; npm run test:vault

# Chrome Extension syntax check, MV3 build & unit/contract tests
cd src/extension; npm run check; npm run build; npm run test:contract; npm run test:engine; npm run test:bridge
```

---

## Canonical Documentation Index

### Repository 1 — `unpaid-npc/hireloop-ai` (`docs/`)

| Document | Purpose |
| :--- | :--- |
| [`docs/CONTRIBUTING_AND_WORKFLOW.md`](docs/CONTRIBUTING_AND_WORKFLOW.md) | 50-50 ownership matrix (`@unpaid-npc` & `@shubhyadav4838`), 4-branch map (`main`, `dev`, `parth-part`, `shubh-part`), conflict-free daily Git loop, release checklist, and locked ports |
| [`docs/BACKEND_AND_ENGINE_GUIDE.md`](docs/BACKEND_AND_ENGINE_GUIDE.md) | Technical operating manual for FastAPI (`:8002`) & Career Engine (`:8001`): trust boundaries, module anatomy, `:8002` <-> `:8001` route/error mapping, safe modification rules, PowerShell setup, and optimization playbook |
| [`docs/openapi.yaml`](docs/openapi.yaml) | Machine-readable OpenAPI 3.1.0 REST specification |
| [`docs/SECURITY.md`](docs/SECURITY.md) | Server-derived `candidate_id` tenant isolation, 2-minute nonce extension pairing, deterministic autofill & `SENSITIVE_FACT_REGEX` guardrails, `422 FACT_CHECK_BLOCKED` Honesty Guard, and zero-secret hygiene |
| [`docs/STATUS_AND_ROADMAP.md`](docs/STATUS_AND_ROADMAP.md) | Evidence-only capability status matrix (`Working (Local)`, `Partially Working`, `Unverified`, `Missing`) and prioritized milestone backlog |

### Repository 2 — `unpaid-npc/hireloop-career-engine`

| Document | Purpose |
| :--- | :--- |
| [`hireloop-career-engine/README.md`](https://github.com/unpaid-npc/hireloop-career-engine/blob/dev/README.md) | Stateless Career Engine overview, Node `^22.13.0 \|\| >=23.4.0` runtime setup, and `npm run start:api` / `npm run test:api` quickstart |
| [`hireloop-career-engine/docs/INTERNAL_API_CONTRACT.md`](https://github.com/unpaid-npc/hireloop-career-engine/blob/dev/docs/INTERNAL_API_CONTRACT.md) | Loopback `/internal/*` endpoint schemas, `X-Internal-Api-Key` constant-time auth, and `422 FACT_CHECK_BLOCKED` error payloads |
| [`hireloop-career-engine/docs/ARCHITECTURE_AND_OPTIMIZATION.md`](https://github.com/unpaid-npc/hireloop-career-engine/blob/dev/docs/ARCHITECTURE_AND_OPTIMIZATION.md) | Internal pipeline architecture, ephemeral `os.tmpdir()` lifecycle, Playwright Chromium PDF rendering, and scaling roadmap |
