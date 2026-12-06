# HireLoop AI

**Human-in-the-Loop Career Page Auto-Fill Assistant, Verified Personal Document Vault, Self-Learning Chrome Extension & Career Engine**

HireLoop AI helps job applicants fill out complex ATS and custom career application forms faster without sacrificing accuracy, privacy, or human control. The Chrome extension distills career-page DOM controls into compact field descriptors, matches local profile fields and user-approved personal document facts (with source attribution and conflict flagging), queries a FastAPI + LangGraph + `pgvector` gateway for unresolved questions, and surfaces confidence-scored fills (`AUTO_FILL`, `GHOST_TEXT`, or `NEEDS_USER_INPUT`). Alongside autofill, the Monad Web Workspace and stateless Career Engine (`unpaid-npc/hireloop-career-engine`) support multi-ATS job scanning, role-fit evaluation, Honesty-Guard-verified tailored resume PDFs (`422 FACT_CHECK_BLOCKED` on any fabrication), and application tracking.

Autofill is **100% user-initiated**, never clicks Submit, never bypasses CAPTCHAs or login walls, and only learns from explicitly confirmed user edits.

---

## Documentation & Quick Links

- **Shubh's Backend & Career Engine Handoff (Start Here):** [docs/SHUBH_HANDOFF.md](docs/SHUBH_HANDOFF.md) — Beginner-friendly Windows PowerShell steps to push `src/backend/` to `dev` via PR and work on `hireloop-career-engine` via `dev`.
- **Engineering Contract & Locked Ports/APIs (`v2.0`):** [docs/CONTRACT_PARTH_SHUBH.md](docs/CONTRACT_PARTH_SHUBH.md) & [docs/openapi.yaml](docs/openapi.yaml)
- **50/50 Work Allocation Matrix:** [docs/WORK_ALLOCATION.md](docs/WORK_ALLOCATION.md)
- **Security, Privacy & Guardrails Architecture:** [docs/SECURITY.md](docs/SECURITY.md)
- **Career Engine Bridge Specification:** [docs/CAREER_ENGINE_BRIDGE.md](docs/CAREER_ENGINE_BRIDGE.md)
- **Architecture Milestones & Optimization Roadmap:** [docs/ROADMAP.md](docs/ROADMAP.md)

---

## Strict `main` + `dev` Branch Workflow

Both **`unpaid-npc/hireloop-ai`** and **`unpaid-npc/hireloop-career-engine`** use the same protected two-branch workflow:

```text
feature branch (feat/* or fix/*) ──PR──▶ dev ──Release PR──▶ main
```

- **All feature branches** branch off **`dev`** and open Pull Requests into **`dev`**.
- **`dev`** is promoted into **`main`** via reviewed release Pull Requests only.
- **Never push directly to `main`.**

---

## Dual-Repo 50/50 Ownership

Engineering across both **`unpaid-npc/hireloop-ai`** and **`unpaid-npc/hireloop-career-engine`** is split strictly **50/50**:

| Engineer | GitHub Handle | Share | Owned Repositories & Domains |
| :--- | :--- | :---: | :--- |
| **Parth Lalit** | `unpaid-npc` | **50%** | `src/extension/` (Chrome MV3 Extension & ATS Adapters), `src/web/` (Monad Web Workspace), `test-data/` (Mock Portals & Synthetic Fixtures), Dual-Repo Architecture, GitHub Admin & PR Reviews |
| **Shubh Yadav** | `shubhyadav4838` | **50%** | `src/backend/` (FastAPI AI & Career Gateway, Auth/OAuth/OTP, Document Vault & Vault-to-RAG, 5-Node LangGraph & Guardrails, PostgreSQL + `pgvector`), `unpaid-npc/hireloop-career-engine` (Board Scanner Caching, Honesty Guard v2, Playwright PDF Optimization & Test Suite) |

See [docs/WORK_ALLOCATION.md](docs/WORK_ALLOCATION.md) for the complete module-by-module matrix.

---

## End-to-End Architecture & Service Topology

```mermaid
flowchart LR
  Web["Monad Web Workspace<br/>(src/web/ · :5174)"]
  Bridge["webBridge.js<br/>(Exact Origin + Fresh Nonce)"]
  Bg["background.js<br/>(chrome.storage.local token<br/>+ apiClient.js ONLY)"]
  Content["content.js<br/>(ATS/Generic Engine +<br/>Source/Conflict Drawer)"]
  Api["FastAPI AI & Career Gateway<br/>(src/backend/ · :8002)"]
  Engine["Repo 2: Career Engine<br/>(hireloop-career-engine · :8001<br/>INTERNAL ONLY)"]

  Web <-- "1. PING / PONG & hl_link_ code<br/>(window.postMessage, exact origin)" --> Bridge
  Bridge <-- "2. browser.runtime.sendMessage<br/>(sender.url verified)" --> Bg
  Bg <-- "3. Extension token exchange,<br/>GET /documents, GET /facts, POST /map-fields" --> Api
  Web <-- "Auth, OTP, OAuth, Vault & Career API<br/>(Authorization: Bearer JWT)" --> Api
  Api <-- "X-Internal-Api-Key + X-Request-Id<br/>(Loopback HTTP JSON)" --> Engine
  Bg <-- "4. Approved facts & mapped fields<br/>(zero tokens leaked to pages)" --> Content
```

> **Scope Honesty Note:** HireLoop AI targets standard HTML/React/Angular/Shadow DOM career forms and major ATS portals, with an honest generic fallback and Manual Copy Drawer. It does **not** claim universal support across login-walled portals or anti-bot/CAPTCHA interstitials, which it transparently flags rather than bypassing.

---

## Repository Layout

```text
hireloop-ai/
├── docs/
│   ├── CONTRACT_PARTH_SHUBH.md   # Dual-repo 50/50 contract, ports, APIs & branch rules
│   ├── WORK_ALLOCATION.md        # 50/50 module-by-module ownership matrix
│   ├── SECURITY.md               # Tenant isolation, OAuth/OTP, guardrails & secret hygiene
│   ├── ROADMAP.md                # Shipped baseline & 50/50 optimization backlog
│   ├── SHUBH_HANDOFF.md          # Step-by-step PowerShell PR guide for Shubh (dev workflow)
│   ├── CAREER_ENGINE_BRIDGE.md   # FastAPI (:8002) <-> Career Engine (:8001) bridge spec
│   └── openapi.yaml              # Machine-readable OpenAPI 3.1.0 API contract
├── src/
│   ├── web/                      # Monad Web Workspace: Auth, 3-Gate Vault & Career Portal (:5174)
│   ├── extension/                # WXT MV3 Chrome extension (plain JS + React, ATS/generic engine)
│   └── backend/                  # FastAPI Gateway, 5-node LangGraph & Vault-to-RAG (:8002)
├── test-data/
│   └── mock-portals/             # Offline Greenhouse, Workday & Generic Shadow-DOM/ARIA mocks (:4174)
├── .gitignore
└── README.md
```

---

## Tech Stack

- **Chrome Extension (`src/extension/`):** WXT Manifest V3, **JavaScript (ES2022) + React 18**, Tailwind CSS v4, Shadow DOM overlays & Review Drawer, Cross-Origin ATS Iframe Coordinator, `DataTransfer` & `MutationObserver`, activeTab on-demand injection, origin-checked `webBridge.js`
- **Monad Web Workspace (`src/web/`):** Vite, **JavaScript (ES2022) + React 18**, Tailwind CSS v4, nonce-verified `extensionBridge.js`, `apiAdapter.js` (Live + Contract Mock), Career Engine client
- **Backend & AI Gateway (`src/backend/`):** Python 3.13+, `uv`, FastAPI, SQLAlchemy 2.0 + Alembic, PostgreSQL 16 + `pgvector` (portable SQLite dev dialect), Redis/memory cache, 5-Node LangGraph + 5 Deterministic Guardrails, Gemini Flash / Ollama
- **Career Engine (`unpaid-npc/hireloop-career-engine`):** Stateless Node.js 20+ + Playwright Chromium internal microservice (`:8001`) with mandatory `verify-cv-facts.mjs` Honesty Guard

---

## `$0` Development Defaults & Free-Tier Limits

- **Zero Paid Services Required:** Extension tests (`test:contract`, `test:engine`, `test:bridge`, `test:phase-b`) and web tests (`test:auth`, `test:vault`, `test:phase-b`) run offline at `$0`.
- **Database & Cache Fallback (`src/backend/`):** Defaults to local SQLite (`aiosqlite`) + in-memory cache; supports managed PostgreSQL 16 + `pgvector` and Redis.
- **Email OTP Delivery (`SMTP_MODE`):** Defaults to `SMTP_MODE=console` in local backend dev (prints 6-digit OTP **strictly to backend terminal stdout** — never returned in HTTP JSON).
- **Optional Social OAuth (Google / GitHub):** Unconfigured by default; returns HTTP `503 provider_not_configured` cleanly instead of fabricating logins.
- **Personal Document Vault Caps:** Strictly `.pdf`, `.docx`, and `.txt` only; max **5 MB** (`5,242,880` bytes), max **15 pages** / **50,000 extracted characters**. Documents are used **exclusively for per-user retrieval — never to train AI models**.

---

## Quick Local Prerequisites & Setup

- **Node.js 20+** (for `src/web`, `src/extension`, and `hireloop-career-engine`)
- **Python 3.13+ & `uv`** (for `src/backend`)

1. Copy secret-free environment templates to untracked local `.env` files:
   - `src/extension/.env.example` → `src/extension/.env`
   - `src/web/.env.example` → `src/web/.env.local`
   - `src/backend/.env.example` → `src/backend/.env` (backend secrets live ONLY here)
2. Review [docs/SECURITY.md](docs/SECURITY.md) — **never** commit `.env` files, `*.db` files, or secrets, and use **100% synthetic test data only**.
