# HireLoop AI

**Human-in-the-Loop Career Page Auto-Fill Assistant, Verified Personal Document Vault & Self-Learning Chrome Extension**

HireLoop AI helps job applicants fill out complex ATS and custom career application forms faster without sacrificing accuracy, privacy, or human control. The Chrome extension distills career-page DOM controls into compact field descriptors, matches local profile fields and user-approved personal document facts (with source attribution and conflict flagging), queries a FastAPI + LangGraph + `pgvector` backend for unresolved questions, and surfaces confidence-scored fills (`AUTO_FILL`, `GHOST_TEXT`, or `NEEDS_USER_INPUT`). Autofill is **100% user-initiated**, never clicks Submit, never bypasses CAPTCHAs or login walls, and only learns from explicitly confirmed user edits.

---

## Documentation & Quick Links

- **Backend Integration Guide (Start Here — Shubh):** [docs/SHUBH_HANDOFF.md](docs/SHUBH_HANDOFF.md) — Windows/PowerShell & Antigravity IDE quickstart, folder map, branch/PR workflow, live backend testing steps, and ready-to-paste Antigravity prompts.
- **Canonical OpenAPI Contract (`v1.1.0`):** [docs/openapi.yaml](docs/openapi.yaml) & [docs/CONTRACT_PARTH_SHUBH.md](docs/CONTRACT_PARTH_SHUBH.md)
- **Security, Privacy & Secret Hygiene:** [docs/SECURITY.md](docs/SECURITY.md)
- **Design Tokens & UI Spec:** [docs/DESIGN.md](docs/DESIGN.md)
- **Team Split, Checklists & Provenance Ledger:** [docs/TEAM_TASK.md](docs/TEAM_TASK.md) & [docs/WORK_ALLOCATION_AND_STATUS.md](docs/WORK_ALLOCATION_AND_STATUS.md)

> **Branch Guide (`main` vs `dev`):** Active integrated code (`src/extension/`, `src/web/`, `docs/`, and `test-data/mock-portals/`) lives on **`dev`**. Create feature branches (such as `feat/backend-integration`) from `dev` and open Pull Requests into `dev`. **`main`** is the protected demo/release branch updated via PRs from `dev` only.

---

## Current Architecture & Honest Module Status (as of Nov 24, 2026)

| Component | Branch / Ownership | Current Status | Capabilities |
| :--- | :--- | :--- | :--- |
| **Chrome Extension (`src/extension/`)** | `dev` (Parth Lalit — 32%) | `VERIFIED_ON_DEV` | Modules E1–E6 + v1.1 Modules 1, 2, 3, 5A: Normal/Advanced popup modes, OpenAPI `v1.1.0` contract adapter + offline mock, ATS adapters (Greenhouse, Workday, Lever, Ashby, SmartRecruiters, Workable, BambooHR) + Generic multi-field fallback (open Shadow DOM, same-origin iframes, ARIA `radiogroup`/`combobox`/`listbox`), non-bypass CAPTCHA/login-wall guard with Manual Copy Fallback, approved document-fact matching with Source & Conflict Review Drawer, and origin-checked `webBridge.js` |
| **Landing Page & Personal Vault (`src/web/`)** | `dev` (Priyanshu Half A 18% / Deepak Half B 18% assigned; drafted/verified by Parth & published onto `dev` for immediate backend integration) | `VERIFIED_LOCALLY_MOCK` (merged onto `dev` for Shubh integration; Priyanshu/Deepak onboarding, live QA & `$0` deploy pending) | Raycast dark UI (`docs/DESIGN.md`) + Module 4 Auth (Sign Up, 6-digit SMTP OTP with rate limiting, Login, provider-aware Google/GitHub OAuth setup flow) + Module 5B Extension Detection & 3-Gate Personal Document Vault (`.pdf`/`.docx`/`.txt` upload, pending-fact user review, cascade delete, auto-sync to extension). Verified under `Contract Mock v1.1`; Live mode awaits Shubh's v1.1 backend |
| **Backend & AI (`src/backend/`)** | `src/backend/` reserved on `dev` for Shubh's PR (`feat/backend-integration` / `feat/backend-langgraph-rag`, Shubh Yadav — 32%) | `CONTRACT_SPECIFIED_PENDING_SHUBH_V1_1` (ready for Shubh's GitHub integration) | FastAPI + 5-node LangGraph + `pgvector`/SQLite backend built on Shubh's laptop; additive OpenAPI `v1.1.0` auth, extension linking, and multi-document vault contract specified in [docs/openapi.yaml](docs/openapi.yaml) and [docs/SHUBH_HANDOFF.md](docs/SHUBH_HANDOFF.md) |

> **Scope Honesty Note:** HireLoop AI targets standard HTML/React/Angular/Shadow DOM career forms and major ATS portals, with an honest generic fallback and Manual Copy Drawer. It does **not** claim universal support across cross-origin embedded iframes, login-walled portals, or anti-bot/CAPTCHA interstitials, which it transparently flags rather than bypassing.

---

## End-to-End Architecture & Verified Linking Data Flow

```mermaid
flowchart LR
  Web["Landing Page & Vault<br/>(src/web/ · :5173)"]
  Bridge["webBridge.js<br/>(Exact Origin + Fresh Nonce)"]
  Bg["background.js<br/>(chrome.storage.local token<br/>+ apiClient.js ONLY)"]
  Content["content.js<br/>(ATS/Generic Engine +<br/>Source/Conflict Drawer)"]
  Api["FastAPI + LangGraph + pgvector<br/>(docs/openapi.yaml v1.1.0 · :8000)"]

  Web <-- "1. PING / PONG & hl_link_ code<br/>(window.postMessage, exact origin)" --> Bridge
  Bridge <-- "2. browser.runtime.sendMessage<br/>(sender.url verified)" --> Bg
  Bg <-- "3. POST /auth/extension-link/exchange<br/>GET /documents, GET /facts, POST /map-fields" --> Api
  Web <-- "Auth, OTP, OAuth & Vault REST<br/>(Authorization: Bearer JWT)" --> Api
  Bg <-- "4. Approved facts & mapped fields<br/>(zero tokens leaked to pages)" --> Content
```

```text
[Landing Page src/web/] <--(nonce + exact-origin postMessage)--> [webBridge.js]
         |                                                             |
  (Bearer Web JWT)                                       (browser.runtime.sendMessage)
         v                                                             v
[FastAPI Backend v1.1.0] <---(private extension_token)---> [background.js / apiClient.js]
  (docs/openapi.yaml)                                                  |
                                                        (approved facts + mapped fields)
                                                                       v
                                                     [content.js on Career Application Page]
```

---

## Repository Layout

```text
hireloop-ai/
├── docs/
│   ├── openapi.yaml                   # Canonical OpenAPI 3.1.0 (v1.1.0) machine-readable API contract
│   ├── SHUBH_HANDOFF.md               # Windows/PowerShell & Antigravity IDE backend integration guide for Shubh
│   ├── CONTRACT_PARTH_SHUBH.md        # Engineering contract, backward-compat rules & endpoint status
│   ├── DESIGN.md                      # Raycast dark design system & UI tokens
│   ├── SECURITY.md                    # Secret hygiene, OTP/OAuth/bridge/vault security & key rotation
│   ├── TEAM_TASK.md                   # Approved 32/32/18/18 split, checklists & repository boundaries
│   └── WORK_ALLOCATION_AND_STATUS.md  # Live allocation, completion snapshot & provenance ledger
├── src/
│   ├── web/                           # Raycast landing page, Auth & 3-Gate Document Vault (plain JS + React)
│   ├── extension/                     # WXT MV3 Chrome extension (plain JS + React, ATS/generic form engine)
│   └── backend/                       # FastAPI service, 5-node LangGraph & pgvector RAG (Shubh's ownership)
├── test-data/
│   └── mock-portals/                  # Offline Greenhouse, Workday & Generic Shadow-DOM/ARIA mock portals
├── .gitignore
└── README.md
```

---

## Tech Stack

- **Chrome Extension (`src/extension/`):** WXT Manifest V3, **JavaScript (ES2022) + React 18**, Tailwind CSS v4, Shadow DOM overlays & Review Drawer, IndexedDB PDF store, `DataTransfer` & `MutationObserver`, activeTab on-demand injection, origin-checked `webBridge.js`
- **Landing Page & Document Vault (`src/web/`):** Vite, **JavaScript (ES2022) + React 18**, Tailwind CSS v4 (Raycast dark tokens in `docs/DESIGN.md`), nonce-verified `extensionBridge.js`, OpenAPI `v1.1.0` `apiAdapter.js` (Live + Contract Mock v1.1)
- **Backend & AI (`src/backend/`):** Python 3.11+, FastAPI, SQLAlchemy 2.0 + Alembic, PostgreSQL 16 + `pgvector` (portable SQLite dev dialect), Redis/memory cache, 5-Node LangGraph + 5 Deterministic Production Guardrails, Gemini Flash / Ollama

> **Architecture Decision Note:** Frontend modules (`src/extension/` and `src/web/`) were standardized from TypeScript (in the initial synopsis) to plain JavaScript (ES2022 + React 18) for full-team maintainability and Viva readiness across all four members.

---

## `$0` Development Defaults & Free-Tier Limits

- **Zero Paid Services Required:** All extension tests (`test:contract`, `test:engine`, `test:bridge`) and web tests (`test:auth`, `test:vault`) run offline at `$0` using built-in Node assertions and deterministic `Contract Mock v1.1`.
- **Database & Cache Fallback (`src/backend/`):** Defaults to local SQLite (`aiosqlite`) + in-memory cache; optionally runs on `$0` Neon PostgreSQL + `pgvector` and Upstash Redis free tiers.
- **Email OTP Delivery (`SMTP_MODE`):** Defaults to `SMTP_MODE=console` in local backend dev (prints 6-digit OTP **strictly to backend terminal stdout** — never returned in HTTP JSON). Setting `SMTP_MODE=smtp` enables real email delivery subject to your free SMTP provider's daily cap.
- **Optional Social OAuth (Google / GitHub):** Unconfigured by default (`google_oauth: false`, `github_oauth: false`); returns HTTP `503 provider_not_configured` with setup guidance instead of fabricating logins. Free `$0` OAuth app credentials can be added locally in untracked `src/backend/.env`.
- **Personal Document Vault Caps:** Strictly `.pdf`, `.docx`, and `.txt` only; max **5 MB** (`5,242,880` bytes), max **15 pages** / **50,000 extracted characters**. Documents are used **exclusively for per-user information retrieval — never to train AI models**.

---

## Team Ownership & Workload (100% Total)

| Member | Share | Owned Paths & Responsibilities |
| :--- | :---: | :--- |
| **Parth Lalit** | **32%** | `src/extension/` (Chrome extension E1–E6 + Modules 1, 2, 3, 5A; mock portals), GitHub repository administration, PR review gatekeeper for `src/backend/` & `src/web/`, live ATS read-only tests, Dec 3 security audit, Nov 28 Milestone 1 & final release merge to `main`, 2-min backup demo video |
| **Shubh Yadav** | **32%** | `src/backend/` (FastAPI, 5-node LangGraph, `pgvector` RAG B1–B6 + additive v1.1 auth/linking/vault upgrade via `shubh-backend-v2-handoff.zip`), local device verification & GitHub push on `feat/backend-langgraph-rag`, PR into `dev`, optional `$0` Neon/Upstash check, AI accuracy & zero-hallucination evaluation on P1/D1 data, Dec 2 code freeze, backend Viva defense |
| **Priyanshu Shrivas** | **18%** | `src/web/` **Half A** (Raycast landing page scaffold, `GlassNavbar`, `HeroSection`, `InteractivePreview`, `FeatureGrid`, plus Module 4 Auth UI: `AuthContext`, `AuthModal`, `apiAdapter` auth flows & `npm run test:auth` — via `feat/web-landing-page`, PR reviewed by Parth) + Tasks P1–P4 (`docs/USER_GUIDE.md` via GitHub Web UI) |
| **Deepak Goyal** | **18%** | `src/web/` **Half B** (`GuardrailsAndBenchmarks`, `SupportedPortals`, `InstallSection`, `Footer`, plus Module 5B `extensionBridge`, 3-Gate `DocumentVaultSection`, `npm run test:vault`, `npm run lint`/`build`, responsive QA, `$0` static deploy — via `feat/web-landing-page`, PR reviewed by Parth) + Tasks D1–D4 (`docs/REFERENCES_AND_OVERVIEW.md` via GitHub Web UI) |

---

## Quick Local Prerequisites & Setup

- **Node.js 20+** (for `src/web` and `src/extension`)
- **Python 3.11+** (for `src/backend` and `verify_v1_1_contract.py`)
- **Optional:** PostgreSQL 16 (`pgvector`) and Redis (local or `$0` Neon/Upstash free tiers)

1. Copy secret-free environment templates to untracked local `.env` files:
   - `src/extension/.env.example` → `src/extension/.env`
   - `src/web/.env.example` → `src/web/.env.local` (defaults to `VITE_API_MODE=mock`; switch to `live` when Shubh's v1.1 backend runs)
   - `src/backend/.env.example` → `src/backend/.env` (backend secrets live ONLY here)
2. Review [docs/SECURITY.md](docs/SECURITY.md) — **never** commit `.env` files, **never** place secrets in client bundles, and use **100% synthetic test data only**.
