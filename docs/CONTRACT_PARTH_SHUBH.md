# 50-50 Engineering Contract (Parth & Shubh)

This contract defines ownership, API boundaries, locked local ports, and conflict-free collaboration rules across both repositories:
- **`unpaid-npc/hireloop-ai`** (Chrome Extension, Web Workspace & Document Vault, FastAPI Gateway, Mock Portals)
- **`unpaid-npc/hireloop-career-engine`** (Stateless Node.js + Playwright Chromium Career Engine microservice)

---

## 1. Explicit 50-50 Ownership Matrix

| Engineer | GitHub Handle | Ownership Share | Owned Folders & Responsibilities |
| :--- | :--- | :---: | :--- |
| **Parth Lalit** | `@unpaid-npc` | **50%** | `src/extension/`, `src/web/`, `test-data/`, UI/UX design, Chrome MV3 autofill DOM engine, ATS portal adapters, and initial Career Engine baseline |
| **Shubh Yadav** | `@shubhyadav4838` | **50%** | `src/backend/` (FastAPI gateway `:8002`, OAuth/JWT auth, Document Vault, Vault-to-RAG, LangGraph pipeline, Alembic DB migrations) and active Career Engine (`:8001`) optimization, reliability & scaling |
| **Shared (Mutual Review)** | `@unpaid-npc` & `@shubhyadav4838` | **Shared** | `docs/`, `.github/`, `README.md` — requires review/agreement from both engineers |

---

## 2. Strict Zero-Conflict Rule

1. **Stay inside your owned folders.** Never edit files inside the other engineer's directories without an agreed contract Pull Request.
2. **Contract changes come first.** If an API route, request/response payload, or header needs to change across the boundary between `src/web/` / `src/extension/` and `src/backend/`, update `docs/openapi.yaml` and `docs/CONTRACT_PARTH_SHUBH.md` in an agreed PR before changing consumers.
3. **CODEOWNERS enforcement.** `.github/CODEOWNERS` automatically assigns the right owner for review whenever files in `src/extension/`, `src/web/`, `test-data/`, `src/backend/`, `docs/`, `.github/`, or `README.md` are modified.

---

## 3. Locked Service Ports & API Boundaries

| Service | Local Address & Port | Owner | Access & Boundary Rules |
| :--- | :--- | :--- | :--- |
| **Career Engine** (`hireloop-career-engine`) | `http://127.0.0.1:8001` | Shubh (active scaling) / Parth (baseline) | **INTERNAL ONLY.** Bound to loopback. **Never** called directly from `src/web/` or `src/extension/`. Only FastAPI (`:8002`) talks to `:8001` with `X-Internal-Api-Key`. |
| **FastAPI Gateway** (`src/backend/`) | `http://127.0.0.1:8002` | Shubh Yadav (`@shubhyadav4838`) | Single authenticated backend entrypoint for the Web Workspace and Chrome Extension background worker (`Authorization: Bearer <token>`). |
| **Web Workspace & Document Vault** (`src/web/`) | `http://127.0.0.1:5174` | Parth Lalit (`@unpaid-npc`) | Vite React app for OAuth/email login, 3-gate Document Vault, extension pairing, and Career Portal UI. |
| **Local Mock Portals** (`test-data/mock-portals/`) | `http://127.0.0.1:4174` | Parth Lalit (`@unpaid-npc`) | Offline deterministic ATS/generic HTML fixtures (Greenhouse, Workday, Generic Shadow-DOM/ARIA) for safe local autofill testing. |

---

## 4. Boundary Rules Between Frontend, Extension & Backend

```text
[Chrome Extension (src/extension/)] ──▶ background.js ──▶ FastAPI Gateway (:8002) ──▶ Career Engine (:8001)
[Web Workspace (src/web/ :5174)]    ──▶ Bearer JWT    ──▶ FastAPI Gateway (:8002)
```

- **Zero Direct Browser -> Career Engine Calls:** Neither the Chrome extension nor the web app may call `:8001` directly. All Career Engine requests pass through FastAPI (`:8002`), which enforces JWT authentication, server-derived `candidate_id` tenant isolation, and rate limits.
- **Zero Backend Secrets in Client Code:** `GEMINI_API_KEY`, `JWT_SECRET`, `CAREER_OPS_INTERNAL_API_KEY`, OAuth client secrets, and SMTP credentials live strictly inside untracked local backend `.env` files.
- **OpenAPI Source of Truth:** Machine-readable REST contracts live in [openapi.yaml](openapi.yaml). Gateway-to-Career-Engine rules live in [CAREER_ENGINE_BRIDGE.md](CAREER_ENGINE_BRIDGE.md).

---

## 5. Related Documentation

- [Branching & Conflict-Free Git Rules](BRANCHING_AND_WORKFLOW.md)
- [What We Built & Roadmap Until April/May](WHAT_WE_BUILT_AND_ROADMAP.md)
- [Shubh's Start Here Guide](SHUBH_START_HERE.md)
- [Security, Privacy & Repo Hygiene](SECURITY.md)
- [Career Engine Bridge Contract](CAREER_ENGINE_BRIDGE.md)
