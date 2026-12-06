# HireLoop AI

**Human-in-the-Loop Career Page Autofill Assistant, Verified Personal Document Vault, Self-Learning Chrome Extension & Career Engine**

HireLoop AI helps job applicants complete complex ATS and custom career application forms quickly without giving up accuracy, privacy, or human control. The Chrome MV3 extension distills career-page DOM controls (`<400` tokens), runs a Tier 1–3 autofill waterfall backed by a tenant-isolated Document Vault and FastAPI + LangGraph gateway, and surfaces clear Green/Blue/Amber confidence badges (`AUTO_FILL`, `GHOST_TEXT`, `NEEDS_USER_INPUT`). Alongside autofill, the Web Workspace and internal Career Engine ([`unpaid-npc/hireloop-career-engine`](https://github.com/unpaid-npc/hireloop-career-engine)) power multi-ATS job scanning, role-fit scoring, Honesty-Guard-verified tailored resume PDFs (`422 FACT_CHECK_BLOCKED` on any fabrication), and application tracking.

Autofill is **100% user-initiated**, never clicks Submit, never bypasses CAPTCHAs or login walls, and only learns from explicitly confirmed edits (**`Save to Memory`**).

---

## Documentation Index (`docs/`)

| Document | Purpose |
| :--- | :--- |
| [docs/CONTRACT_PARTH_SHUBH.md](docs/CONTRACT_PARTH_SHUBH.md) | 50-50 engineering ownership, zero-conflict folder rules, and locked local ports |
| [docs/BRANCHING_AND_WORKFLOW.md](docs/BRANCHING_AND_WORKFLOW.md) | Exact 4-branch map (`main`, `dev`, `parth-part`, `shubh-part`), PR rules, and April/May release checklist |
| [docs/WHAT_WE_BUILT_AND_ROADMAP.md](docs/WHAT_WE_BUILT_AND_ROADMAP.md) | Verified capabilities today and our 50-50 optimization & polish plan until April/May |
| [docs/SHUBH_START_HERE.md](docs/SHUBH_START_HERE.md) | Plain-English Windows PowerShell onboarding, `.env` setup, local boot commands, and daily Git loop |
| [docs/SECURITY.md](docs/SECURITY.md) | Server-derived tenant isolation, 2-minute nonce extension linking, 5 deterministic guardrails, Honesty Guard, and secret hygiene |
| [docs/CAREER_ENGINE_BRIDGE.md](docs/CAREER_ENGINE_BRIDGE.md) | Internal `:8002` <-> `:8001` contract, shared secret header, and timeout/error mapping |
| [docs/openapi.yaml](docs/openapi.yaml) | Machine-readable OpenAPI 3.1.0 REST specification |

---

## Architecture Summary

```mermaid
flowchart LR
  Web["Web Workspace & Document Vault<br/>(src/web/ · :5174)"]
  Bridge["webBridge.js<br/>(Origin Allowlist + 2-Min Nonce)"]
  Bg["background.js<br/>(chrome.storage.local token)"]
  Content["content.js<br/>(DOM Distiller, React/ARIA Bypass,<br/>DataTransfer PDF, Confidence Badges)"]
  Api["FastAPI Gateway<br/>(src/backend/ · :8002)"]
  Engine["Career Engine<br/>(unpaid-npc/hireloop-career-engine · :8001<br/>INTERNAL ONLY)"]

  Web <-- "Nonce PING/PONG & hl_link_ code" --> Bridge
  Bridge <-- "runtime.sendMessage" --> Bg
  Bg <-- "Token exchange, /documents, /facts, /map-fields" --> Api
  Web <-- "OAuth/JWT, Document Vault & Career Portal API" --> Api
  Api <-- "X-Internal-Api-Key (Loopback HTTP JSON)" --> Engine
  Bg <-- "Approved facts & mapped fields" --> Content
```

- **Locked Local Ports:**
  - `:8001` — Career Engine (`unpaid-npc/hireloop-career-engine`, **internal only** — never called directly from browser)
  - `:8002` — FastAPI Gateway (`src/backend/`)
  - `:5174` — Web Workspace & Document Vault (`src/web/`)
  - `:4174` — Local Mock Portals (`test-data/mock-portals/`)

---

## 50-50 Team Ownership

| Engineer | GitHub | Share | Owned Areas |
| :--- | :--- | :---: | :--- |
| **Parth Lalit** | `@unpaid-npc` | **50%** | `src/extension/`, `src/web/`, `test-data/`, UI/UX, autofill DOM engine, and initial Career Engine baseline |
| **Shubh Yadav** | `@shubhyadav4838` | **50%** | `src/backend/` (FastAPI gateway, OAuth/JWT, Document Vault, RAG, LangGraph, DB migrations) and active [`hireloop-career-engine`](https://github.com/unpaid-npc/hireloop-career-engine) optimization & scaling |
| **Shared** | `@unpaid-npc` & `@shubhyadav4838` | **Mutual Review** | `docs/`, `.github/`, `README.md` |

---

## Local Run Commands (Windows PowerShell)

Prerequisites: **Node.js 20+**, **Python 3.13+**, and **`uv`**.
Copy `.env.example` -> `.env` (or `.env.local` for `src/web/`) before starting. Never commit `.env` or `*.db` files.

```powershell
# 1. Career Engine (:8001) — in companion repo: unpaid-npc/hireloop-career-engine
npm install
npm start

# 2. FastAPI Gateway (:8002)
cd src/backend
uv sync
uv run alembic upgrade head
uv run uvicorn app.main:app --host 127.0.0.1 --port 8002 --reload

# 3. Web Workspace & Document Vault (:5174)
cd src/web
npm install
npm run dev -- --port 5174

# 4. Chrome Extension (build and load .output/chrome-mv3 in chrome://extensions)
cd src/extension
npm install
npm run build

# 5. Local Mock Portals (:4174)
cd test-data/mock-portals
python -m http.server 4174 --bind 127.0.0.1
```

### Verification Commands

```powershell
# Backend lint & tests
cd src/backend; uv run ruff check; uv run pytest

# Web build, lint & tests
cd src/web; npm run build; npm run lint; npm run test:auth; npm run test:vault

# Extension syntax check, build & tests
cd src/extension; npm run check; npm run build; npm run test:contract; npm run test:engine; npm run test:bridge
```
