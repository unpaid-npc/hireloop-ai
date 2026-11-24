# HireLoop AI

**Human-in-the-Loop Career Page Auto-Fill Assistant & Self-Learning Chrome Extension**

HireLoop AI helps job applicants fill out complex career portal applications faster without sacrificing accuracy or control. The Chrome extension distills career-page DOM forms into structured field descriptors, maps them against a candidate's parsed resume and learned preferences via a FastAPI + LangGraph + `pgvector` backend, and surfaces confidence-scored fills (`AUTO_FILL`, `GHOST_TEXT`, or `NEEDS_USER_INPUT`). Only explicitly confirmed user edits feed back into candidate memory.

---

## Repository Layout

```text
hireloop-ai/
├── docs/                        # Architecture, design tokens, contracts, allocation & security
│   ├── CONTRACT_PARTH_SHUBH.md  # Locked v1 API & integration contract (Parth <-> Shubh)
│   ├── DESIGN.md                # Visual design system & Raycast-inspired UI tokens
│   ├── SECURITY.md              # Secret hygiene, synthetic data rules & key rotation runbook
│   ├── TEAM_TASK.md             # Approved team split, checklists, boundaries & upload protocol
│   └── WORK_ALLOCATION_AND_STATUS.md  # 32/32/18/18 allocation, completion snapshot & provenance ledger
├── src/
│   ├── web/                     # Raycast-inspired landing page (Priyanshu Half A, Deepak Half B; Parth PR reviewer)
│   ├── extension/               # Chrome extension (WXT, DOM distillation, autofill & ghost-text UI)
│   └── backend/                 # FastAPI service, LangGraph workflows & pgvector RAG memory
├── test-data/                   # Synthetic candidate resumes & QA fixtures (zero real PII)
├── .gitignore
└── README.md
```

---

## Tech Stack

- **Chrome Extension (`src/extension/`):** WXT Manifest V3, **JavaScript (ES2022) + React 18**, Tailwind CSS v4, Shadow DOM overlays, IndexedDB PDF store, `DataTransfer` & `MutationObserver`
- **Landing Page (`src/web/`):** Vite, **JavaScript (ES2022) + React 18**, Tailwind CSS v4 (Raycast dark design tokens in `docs/DESIGN.md`)
- **Backend & AI (`src/backend/`):** Python 3.11+, FastAPI, SQLAlchemy 2.0 + Alembic, PostgreSQL 16 + `pgvector` (portable SQLite dev dialect), Redis/memory cache, 5-Node LangGraph + 5 Deterministic Production Guardrails, Gemini Flash / Ollama

> **Architecture Decision Note:** Frontend modules (`src/extension/` and `src/web/`) were standardized from TypeScript (in the initial synopsis) to plain JavaScript (ES2022 + React 18) for full-team maintainability and Viva readiness across all four members.

---

## Team Ownership & Workload (100% Total)

| Member | Share | Owned Paths & Responsibilities |
| :--- | :---: | :--- |
| **Parth Lalit** | **32%** | `src/extension/` (Chrome extension E1–E6, DOM distillation, mock portals), GitHub repository administration, PR review gatekeeper for `src/backend/` & `src/web/`, live ATS read-only tests, Dec 3 security audit, Nov 28 Milestone 1 & final release merge to `main`, 2-min backup demo video |
| **Shubh Yadav** | **32%** | `src/backend/` (FastAPI, 5-node LangGraph, `pgvector` RAG B1–B6), local device verification & GitHub push on `feat/backend-langgraph-rag`, PR into `dev`, optional `$0` Neon Postgres+`pgvector` / Upstash Redis check, AI accuracy & zero-hallucination evaluation on P1/D1 data, Dec 2 code freeze, backend Viva defense |
| **Priyanshu Shrivas** | **18%** | `src/web/` **Half A** (Vite + JavaScript ES2022 + React 18 + Tailwind v4 scaffold with `docs/DESIGN.md` Raycast tokens, `GlassNavbar`, `HeroSection`, `InteractivePreview`, `FeatureGrid` — via `feat/web-landing-page`, PR reviewed & merged by Parth) + Tasks P1–P4 (ATS inventory, competitor matrix, unpacked extension QA, `docs/USER_GUIDE.md` via GitHub Web UI) |
| **Deepak Goyal** | **18%** | `src/web/` **Half B** (`GuardrailsAndBenchmarks`, `SupportedPortals`, `InstallSection`, `Footer`, `npm run lint` / `npm run build` / responsive QA, `$0` static deploy on GitHub Pages or Cloudflare Pages — via `feat/web-landing-page`, PR reviewed & merged by Parth) + Tasks D1–D4 (synthetic resumes, report/`docs/REFERENCES_AND_OVERVIEW.md` via GitHub Web UI, E2E QA, Viva deck & tracker) |

- See [docs/WORK_ALLOCATION_AND_STATUS.md](docs/WORK_ALLOCATION_AND_STATUS.md) for the approved `32% / 32% / 18% / 18%` redistribution, evidence-based completion snapshot, and master provenance ledger.
- See [docs/TEAM_TASK.md](docs/TEAM_TASK.md) for individual task checklists, repository boundaries, and attribution policy.
- See [docs/CONTRACT_PARTH_SHUBH.md](docs/CONTRACT_PARTH_SHUBH.md) for detailed interface boundaries, naming conventions (`data-hl-uid`, `[HireLoop]`), and locked v1 API schemas.

---

## Branch Workflow

We use a three-tier Git flow to keep `main` stable while enabling parallel work across web, extension, and backend:

- **`main`** — Protected branch. Always demo-ready; updated only via reviewed Pull Requests from `dev` (or approved hotfixes).
- **`dev`** — Shared integration branch where frontend, extension, backend, and documentation changes come together for end-to-end verification.
- **Feature branches** — Created off `dev` and merged back into `dev` via Pull Requests:
  - `feat/web-landing-page` (`src/web/` — Priyanshu Half A & Deepak Half B; PR reviewed & merged by Parth)
  - `feat/extension-dom-distill` (`src/extension/` — Parth)
  - `feat/backend-langgraph-rag` (`src/backend/` — Shubh)
  - `docs/*` or `qa/*` branches (including approved `/docs` edits made via the GitHub Web UI)

---

## Quick Local Prerequisites

### Required Runtimes & Services

- **Node.js 20+** (for `src/web` and `src/extension`)
- **Python 3.11+** (for `src/backend`)
- **PostgreSQL** with the `pgvector` extension enabled (for `src/backend`)
- **Redis** (for backend caching / session state)

### Local Environment Setup

1. Copy the environment templates to untracked local `.env` files:
   - `src/extension/.env.example` → `src/extension/.env`
   - `src/backend/.env.example` → `src/backend/.env`
2. Fill in your local database, Redis, JWT secret, and LLM API key values in `src/backend/.env` only.
3. Review [docs/SECURITY.md](docs/SECURITY.md) before running against any AI API — **never** commit `.env` files, **never** place API keys in client code, and use **synthetic resumes only** during testing.
