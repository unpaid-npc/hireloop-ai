# HireLoop AI Backend — Handoff & Viva Guide (Shubh Yadav)

Welcome to `src/backend/`! This guide walks you step-by-step through pulling the repository on your own machine, running the FastAPI + LangGraph + vector RAG backend on an 8 GB laptop (or cloud/Docker), verifying tests & benchmarks, and defending every architectural piece at the **December 7, 2026 Viva**.

---

## Provenance & Honest Attribution

| Field | Status / Attribution |
| :--- | :--- |
| **Assigned Owner** | Shubh Yadav |
| **Initial Local Implementation / Draft** | Parth Lalit (built locally on `local/shubh-handoff`, 32/32 `pytest` passed) |
| **Reviewed By** | Shubh Yadav & Parth Lalit |
| **Uploaded & Verified on GitHub** | **Pending** — Shubh must verify locally on his own device, run `ruff` & `pytest`, and push `feat/backend-langgraph-rag` from his own GitHub account |

> **Provenance Policy:** Never claim unverified work as merged or deployed. GitHub attribution for `src/backend/` completes only after Shubh independently verifies the backend on his machine, runs `ruff check` and `pytest -v`, and opens the `feat/backend-langgraph-rag` -> `dev` Pull Request from his own GitHub account.

---

## Approved Team Workload Redistribution (100% Total)

| Team Member | Share | Scope & Ownership |
| :--- | :---: | :--- |
| **Parth Lalit** | **32%** | Chrome Extension (`src/extension/`), GitHub admin, PR gatekeeper for `src/web/` & `docs/`, live ATS & Dec 3 security audit, release & demo engineering |
| **Shubh Yadav** | **32%** | FastAPI + LangGraph + `pgvector` backend (`src/backend/`), device verification & GitHub PR on `feat/backend-langgraph-rag`, optional $0 Neon/Upstash check, AI accuracy & zero-hallucination evaluation on P1/D1 data, Dec 2 code freeze, backend Viva defense |
| **Priyanshu Shrivas** | **18%** | Landing Page (`src/web/` Half A — Vite/React/TS/Tailwind v4 Raycast tokens, `GlassNavbar`, `HeroSection`, `InteractivePreview`, `FeatureGrid`) + Tasks P1–P4 |
| **Deepak Goyal** | **18%** | Landing Page (`src/web/` Half B — `GuardrailsAndBenchmarks`, `SupportedPortals`, `InstallSection`, `Footer`, build/QA, $0 static deploy) + Tasks D1–D4 |
| **Total** | **100%** | Full-stack delivery, QA, documentation, and Dec 7 Viva readiness |

---

## 1. Exact Git Workflow (Commit From Your Own GitHub Account)

Run these commands on your machine to work cleanly on your feature branch without touching `src/extension/` or `src/web/`:

```bash
# 1. Clone the repository
git clone https://github.com/unpaid-npc/hireloop-ai.git
cd hireloop-ai

# 2. Switch to the shared integration branch and pull latest
git checkout dev
git pull origin dev

# 3. Create (or switch to) your backend feature branch
git checkout -b feat/backend-langgraph-rag

# 4. (If copying src/backend/ updates locally, verify only src/backend/ changed)
git status

# 5. Run linter and full test suite before committing
cd src/backend
ruff check app tests alembic scripts
pytest -v

# 6. Commit and push from your GitHub account (NEVER stage .env or *.db files!)
cd ../..
git add src/backend/
git status
git commit -m "feat(backend): implement 5-node LangGraph RAG, guardrails, and self-learning API"
git push -u origin feat/backend-langgraph-rag
```

Then open a Pull Request on GitHub from `feat/backend-langgraph-rag` -> `dev` for Parth to review and merge.

---

## 2. Environment Setup Options

### Option A: Local 8 GB Laptop Mode (Zero Docker Required — Recommended Start)

Uses lightweight SQLite (`aiosqlite`) + in-memory cache (`memory://`) + `pypdf` + deterministic 1024-dim embeddings (or Gemini API key when set):

```bash
cd src/backend

# Create and activate Python 3.11+ virtual environment
python -m venv .venv
# Windows PowerShell:
.\.venv\Scripts\Activate.ps1
# macOS / Linux:
# source .venv/bin/activate

# Install lightweight dependencies
pip install -r requirements.txt

# Copy safe template to untracked local .env
cp .env.example .env

# Run automated test suite (32 tests)
pytest -v

# Start FastAPI server locally
uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

In a second terminal (with `.venv` activated), seed Candidate 1 (synthetic Aarav Sharma) and run the Viva benchmark:

```bash
python scripts/seed_synthetic_resume.py
python scripts/benchmark_waterfall.py
```

### Option B: $0 Cloud Free-Tier Setup (Neon PostgreSQL + Upstash Redis + Google AI Studio)

For live cloud Postgres (`pgvector` HNSW indexes) + cloud Redis + real Gemini Flash calls without running heavy local containers:

1. **Neon PostgreSQL (`pgvector`)**: Create a free database on Neon, copy its async connection URL into `src/backend/.env` as `DATABASE_URL=postgresql+asyncpg://...`, and run:
   ```bash
   alembic upgrade head
   ```
2. **Upstash Redis**: Create a free Redis database on Upstash and paste its TLS URL into `REDIS_URL=rediss://...`.
3. **Google AI Studio (Free Tier)**: Generate an API key in Google AI Studio and set in `src/backend/.env`:
   ```env
   LLM_PROVIDER=gemini
   LLM_MODEL_ID=gemini-3.5-flash-lite
   GEMINI_API_KEY=<your_local_key_never_commit>
   ```
   > `gemini-3.8-flash` and `gemini-4-hydrogen` are also valid free-tier Gemini model IDs.

### Option C: Local Docker Compose (16 GB+ Machines)

If you have Docker Desktop and 16 GB+ RAM and want local PostgreSQL 16 + `pgvector` + Redis 7 (and optional Docling + `BAAI/bge-m3`):

```bash
cd src/backend
docker compose up -d
# Update DATABASE_URL and REDIS_URL in your local .env to the localhost Postgres/Redis values
alembic upgrade head

# Optional heavy local ML models (16 GB RAM recommended):
# pip install -r requirements-ml.txt
```

---

## 3. Mandatory Security Checklist

- **Never commit `src/backend/.env`** or paste real API keys into code, issues, PRs, or screenshots (see `docs/SECURITY.md`).
- **Synthetic resumes only** during testing and free-tier Gemini usage (use `scripts/seed_synthetic_resume.py` and the synthetic personas in `test-data/` — zero real PII).
- **Server-derived identity**: Never trust `candidate_id` from a request body — every `/api/v1/*` route derives `candidate_id` strictly from `Authorization: Bearer <token>` via `app/core/auth.py` (HS256 JWT in production; `dev-token-<id>` ONLY when `APP_ENV=development`).
- **PII-safe logging**: All logs pass through `scrub_sensitive_dict()` in `app/core/logging.py` (preserving token counts while redacting `api_key`, `token`, `password`, `email`, `phone`, `ctc`, `proposed_value`, and `final_user_value`).
- **If a key ever leaks**: Revoke it immediately in Google AI Studio -> generate a replacement -> update local `src/backend/.env` -> coordinate with Parth to scrub Git history via `git filter-repo`.

---

## 4. Dec 7 Viva Architecture Cheat-Sheet

### The 5-Node LangGraph Pipeline

| Node | File | What It Does |
| :--- | :--- | :--- |
| **Node 1** (`node_1_domain_cache_and_profile`) | `app/agent/nodes_retrieval.py` | Runs Guardrail #5 sanitizer & Guardrail #4 legal/sensitive blocker, then checks Redis/memory cache + verified `ats_domain_mappings` (`is_verified=True`) against the candidate's SQL profile (`TIER_1_CACHE`, `0.95`). |
| **Node 2** (`node_2_vector_qa_and_resume_rag`) | `app/agent/nodes_retrieval.py` | Batch-embeds unresolved labels (1024-dim), queries tenant-scoped `learned_qa_vectors` (`>= 0.86`: `REUSABLE_FACT` -> `AUTO_FILL`, cross-domain `ROLE_SPECIFIC_ESSAY` -> capped `GHOST_TEXT` `0.68`), and retrieves Top-3 grounded `resume_semantic_chunks` for remaining fields. |
| **Conditional Edge** | `app/agent/graph.py` | If `unresolved_fields` is empty after Node 2, **skips Node 3 completely** (0 LLM tokens!). |
| **Node 3** (`node_3_batched_micro_llm`) | `app/agent/nodes_llm_guardrails.py` | Enforces per-candidate daily LLM call budget, builds an XML-delimited anti-injection prompt (`<candidate_evidence>` + `<untrusted_form_fields>`), executes a **single batched Micro-LLM call** (`GeminiFlashProvider` / `OllamaProvider`), validates strict Pydantic JSON, and degrades gracefully on HTTP/timeout errors. |
| **Node 4** (`node_4_production_guardrails`) | `app/agent/nodes_llm_guardrails.py` | Re-runs Guardrail #4, verifies Guardrail #1 evidence citations (`supporting_evidence_id` must exist in retrieved chunks or `candidate_profile`), runs Guardrail #3 dropdown/number/date normalization (`"6 years"` -> `"5+ years"`), and enforces Guardrail #2 confidence gates (`>= 0.80` Green, `0.50–0.79` Ghost Tab, `< 0.50` Amber). |
| **Node 5** (`node_5_self_learning_ingestion`) | `app/agent/node_self_learning.py` | Triggered only on **explicitly confirmed user edits** (`POST /api/v1/learn-edits`); screens via Guardrail #4, updates structured `attributes_jsonb` (e.g., `expected_ctc: "24 LPA"`), classifies `REUSABLE_FACT` vs `ROLE_SPECIFIC_ESSAY`, embeds 1024-dim vectors, and upserts into `learned_qa_vectors` cleanly. |

### The 5 Production Guardrails (`app/services/guardrails.py`)

1. **Guardrail #1 (Zero-Hallucination Evidence Check)**: Every Tier-3 LLM suggestion must cite a real retrieved `supporting_evidence_id`; fabricated IDs are hard-blocked (`GUARDRAIL_BLOCK`).
2. **Guardrail #2 (Confidence Threshold Gate)**: Strict thresholds — `>= 0.80` `AUTO_FILL`, `0.50–0.79` `GHOST_TEXT`, `< 0.50` or null `NEEDS_USER_INPUT`.
3. **Guardrail #3 (Dropdown & Data-Type Enforcer)**: Forces `select`/`radio`/`combobox` answers to match an allowed option (exact, Yes/No synonym, or numeric-to-range like `6 years` -> `5+ years`) and normalizes `number` & `date` fields.
4. **Guardrail #4 (Legal & Sensitive Hard Blocker)**: Blocks passwords, file inputs, OTP/CAPTCHA, legal attestations (`under penalty of perjury`, `i certify`, `non-compete`), government/financial IDs (`SSN`, `Aadhaar`, `PAN`), and EEO demographics across mapping AND self-learning.
5. **Guardrail #5 (Server-Side DOM Sanitizer)**: Strips HTML tags, zero-width Unicode, and control chars; caps labels at 300 chars and options at 25 x 120 chars.

### The 6 Database Tables (`app/db/models.py` + `alembic/versions/0001_initial_schema.py`)

1. `candidates` — Core candidate profile + `attributes_jsonb` (`expected_ctc`, `notice_period_days`, `requires_visa_sponsorship`, `willing_to_relocate`).
2. `work_experiences` — Structured employment history (`ON DELETE CASCADE`).
3. `educations` — Degrees, specializations, GPA, graduation years (`ON DELETE CASCADE`).
4. `ats_domain_mappings` — Shared portal label cache gated by `is_verified=True` (prevents single-user global cache poisoning).
5. `resume_semantic_chunks` — Context-enriched atomic resume/cover-letter chunks with 1024-dim `EmbeddingVector` (pgvector HNSW cosine index on PostgreSQL, portable JSON on SQLite).
6. `learned_qa_vectors` — Tenant-scoped self-learning Q&A memory with 1024-dim `EmbeddingVector` + `REUSABLE_FACT` / `ROLE_SPECIFIC_ESSAY` classification (`ON DELETE CASCADE`).

### Quick Viva Demo Commands

```bash
# Run full linter & 32-test suite
ruff check app tests alembic scripts
pytest -v

# Print Viva token-cost & latency comparison table
python scripts/benchmark_waterfall.py
```
