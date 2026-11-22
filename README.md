# HireLoop AI

**Human-in-the-Loop Career Page Auto-Fill Assistant & Self-Learning Chrome Extension**

HireLoop AI helps job applicants fill out complex career portal applications faster without sacrificing accuracy or control. The Chrome extension distills career-page DOM forms into structured field descriptors, maps them against a candidate's parsed resume and learned preferences via a FastAPI + LangGraph + `pgvector` backend, and surfaces confidence-scored fills (`AUTO_FILL`, `GHOST_TEXT`, or `NEEDS_USER_INPUT`). Only explicitly confirmed user edits feed back into candidate memory.

---

## Repository Layout

```text
hireloop-ai/
├── docs/                        # Architecture, design tokens, contracts & security policies
│   ├── CONTRACT_PARTH_SHUBH.md  # Locked v1 API & integration contract (Parth <-> Shubh)
│   ├── DESIGN.md                # Visual design system & UI tokens
│   └── SECURITY.md              # Secret hygiene, synthetic data rules & key rotation runbook
├── src/
│   ├── web/                     # Marketing landing page & web interface
│   ├── extension/               # Chrome extension (WXT, DOM distillation, autofill & ghost-text UI)
│   └── backend/                 # FastAPI service, LangGraph workflows & pgvector RAG memory
├── test-data/                   # Synthetic candidate resumes & QA fixtures (zero real PII)
├── .gitignore
└── README.md
```

---

## Team Ownership

| Member | Ownership & Responsibilities |
| :--- | :--- |
| **Parth** | `src/extension/` (Chrome extension & DOM distillation), `src/web/` (landing page & web UI), and GitHub repository administration (branch protection, merges, repo settings) |
| **Shubh** | `src/backend/` (FastAPI API, LangGraph mapping orchestration, PostgreSQL + `pgvector` RAG & learning store) |
| **Priyanshu** | Documentation, synthetic QA fixtures, and test reporting via the GitHub Web UI |
| **Deepak** | Documentation, synthetic QA fixtures, and test reporting via the GitHub Web UI |

See [docs/CONTRACT_PARTH_SHUBH.md](docs/CONTRACT_PARTH_SHUBH.md) for detailed interface boundaries, naming conventions (`data-hl-uid`, `[HireLoop]`), and locked v1 API schemas.

---

## Branch Workflow

We use a three-tier Git flow to keep `main` stable while enabling parallel work across web, extension, and backend:

- **`main`** — Protected branch. Always demo-ready; updated only via reviewed Pull Requests from `dev` (or approved hotfixes).
- **`dev`** — Shared integration branch where frontend, extension, backend, and documentation changes come together for end-to-end verification.
- **Feature branches** — Created off `dev` and merged back into `dev` via Pull Requests:
  - `feat/web-landing-page` (`src/web/`)
  - `feat/extension-dom-distill` (`src/extension/`)
  - `feat/backend-langgraph-rag` (`src/backend/`)
  - `docs/*` or `qa/*` branches (including edits made via the GitHub Web UI)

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
