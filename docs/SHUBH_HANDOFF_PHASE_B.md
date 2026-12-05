# HireLoop AI — Phase B Step-by-Step Handoff Guide for Shubh (`shubhyadav4838`)

Welcome to **Phase B** of **HireLoop AI** (strict **50% Parth (`unpaid-npc`) / 50% Shubh (`shubhyadav4838`)** split across both `unpaid-npc/hireloop-ai` and `unpaid-npc/hireloop-career-engine`).

This guide gives you exact **Windows PowerShell** commands to:
- **Part A:** Sync `unpaid-npc/hireloop-ai`, extract `HireLoop_PhaseB_Shubh_Handoff.zip` into `src/backend/`, verify linting & tests with `uv`, commit under `shubhyadav4838`, and open **PR #2** into `main`.
- **Part B:** Clone `unpaid-npc/hireloop-career-engine`, branch `feat/shubh-career-engine-opt`, verify existing tests, execute your 50% optimization checklist, and open PRs into `main`.
- **Part C:** Troubleshoot ports (`:8001` / `:8002`), SQLite resets, and secret hygiene on Windows.

> **Reference Contracts:** Read [CONTRACT_PARTH_SHUBH.md](CONTRACT_PARTH_SHUBH.md), [WORK_ALLOCATION.md](WORK_ALLOCATION.md), [SECURITY.md](SECURITY.md), and [PHASE_DEVELOPMENT_AND_ROADMAP.md](PHASE_DEVELOPMENT_AND_ROADMAP.md) before making breaking schema changes.

---

## Prerequisites (Windows)

Confirm these tools are installed in PowerShell before starting:

```powershell
git --version
uv --version
python --version   # Python 3.13+ recommended (matches src/backend/pyproject.toml)
node -v            # Node.js 20+ LTS (for Repo 2: hireloop-career-engine)
npm -v
```

Verify your Git author identity is set to your GitHub account (`shubhyadav4838`):

```powershell
git config --global user.name "Shubh Yadav"
git config --global user.email "<YOUR_GITHUB_EMAIL_FOR_SHUBHYADAV4838>"
```

---

## Part A — Repo 1: `unpaid-npc/hireloop-ai` (`src/backend/` → PR #2 into `main`)

### Step A.1 — Clone or Pull Latest `main`

If you have **not** cloned `hireloop-ai` yet:

```powershell
mkdir C:\Users\$env:USERNAME\Projects -Force
cd C:\Users\$env:USERNAME\Projects
git clone https://github.com/unpaid-npc/hireloop-ai.git
cd hireloop-ai
```

If you **already** have a local clone:

```powershell
cd C:\Users\$env:USERNAME\Projects\hireloop-ai
git fetch origin
git checkout main
git pull origin main
git status
```

### Step A.2 — Create Your Feature Branch (`feat/phase-b-shubh-backend`)

Always branch off the latest `main`:

```powershell
git checkout -b feat/phase-b-shubh-backend
git branch --show-current
```

### Step A.3 — Extract `HireLoop_PhaseB_Shubh_Handoff.zip` into `src/backend/`

Replace `<PATH_TO_ZIP>` with the actual location of `HireLoop_PhaseB_Shubh_Handoff.zip` (for example, `C:\Users\$env:USERNAME\Downloads\HireLoop_PhaseB_Shubh_Handoff.zip`):

```powershell
# Ensure target folder exists
New-Item -ItemType Directory -Path src\backend -Force | Out-Null

# Extract handoff archive into src/backend/
Expand-Archive -Path "<PATH_TO_ZIP>\HireLoop_PhaseB_Shubh_Handoff.zip" -DestinationPath "src\backend" -Force

# Verify key backend files are in place (app/, alembic/, tests/, pyproject.toml, .env.example)
Get-ChildItem src\backend
```

> **Note:** If the ZIP extracts a nested folder (e.g., `src\backend\backend\...` or `src\backend\src\backend\...`), move its contents up so `pyproject.toml`, `app/`, `alembic/`, `tests/`, and `.env.example` sit directly inside `src\backend\`. Never leave the `.zip` file inside the Git repo.

### Step A.4 — Configure Local Untracked `src\backend\.env`

```powershell
cd src\backend
Copy-Item .env.example .env
```

Open `src\backend\.env` in your editor and configure your **local-only** values (never commit `.env`):
- `PORT=8002`
- `DATABASE_URL=sqlite+aiosqlite:///./hireloop_phase_b.db` (for local `$0` dev)
- `REDIS_URL=memory://`
- `LLM_PROVIDER=gemini`
- `LLM_MODEL_ID=gemini-3.5-flash-lite`
- `LLM_ESSAY_MODEL_ID=gemini-3.8-flash`
- `GEMINI_API_KEY=<your local Gemini key>`
- `JWT_SECRET=<your local 32-byte random hex string>`
- `CAREER_OPS_BASE_URL=http://127.0.0.1:8001`
- `CAREER_OPS_INTERNAL_API_KEY=<shared 256-bit secret matching Repo 2's INTERNAL_API_KEY>`
- `FRONTEND_BASE_URL=http://127.0.0.1:5174`
- `BACKEND_PUBLIC_URL=http://127.0.0.1:8002`

*(Leave Google/GitHub OAuth and SMTP placeholders as-is if testing `$0` local console OTP mode — unconfigured OAuth returns `503 provider_not_configured` cleanly.)*

### Step A.5 — Install Dependencies, Lint & Run Full `pytest` Suite

Inside `src\backend\`:

```powershell
# 1. Sync Python environment from pyproject.toml / uv.lock
uv sync

# 2. Run Ruff linter (must exit with 0 errors)
uv run ruff check

# 3. Run the complete backend test suite
uv run pytest -v
```

### Step A.6 — Smoke-Test the FastAPI Gateway on `:8002`

Start the server locally (keep it in a separate terminal tab if running live integration checks):

```powershell
uv run uvicorn app.main:app --host 127.0.0.1 --port 8002 --reload
```

In another PowerShell window, verify `/health` and `/api/v1/auth/providers`:

```powershell
Invoke-RestMethod http://127.0.0.1:8002/health
Invoke-RestMethod http://127.0.0.1:8002/api/v1/auth/providers
```

Expected: `status: "ok"`, `api_contract_version: "1.1.0"`, and `capabilities.document_vault: true`.

### Step A.7 — Verify Secret Hygiene, Commit from `shubhyadav4838`, Push & Open PR #2

Return to the repository root (`hireloop-ai`):

```powershell
cd C:\Users\$env:USERNAME\Projects\hireloop-ai

# Check untracked/modified files — MUST NOT include .env, *.db, .venv/, __pycache__/, or *.zip
git status

# Stage strictly src/backend/
git add src/backend/

# Double-check staged file list before committing
git diff --staged --stat

# Commit under shubhyadav4838
git commit -m "feat(backend): promote Phase B FastAPI gateway, vault-to-RAG, OAuth, and career bridge"

# Push branch to GitHub
git push -u origin feat/phase-b-shubh-backend
```

**Open PR #2 on GitHub:**
1. Navigate to `https://github.com/unpaid-npc/hireloop-ai/pulls`.
2. Click **Compare & pull request** (or **New pull request**).
3. Set **`base: main`** `<-` **`compare: feat/phase-b-shubh-backend`**.
4. In the PR description, paste your `uv run ruff check` and `uv run pytest -v` pass summary.
5. Inspect the **Files changed** tab to confirm zero `.env`, `*.db`, or edits outside `src/backend/`.
6. Request review from **Parth (`unpaid-npc`)** to merge PR #2 into `main`.

---

## Part B — Repo 2: `unpaid-npc/hireloop-career-engine` (`feat/shubh-career-engine-opt`)

### Step B.1 — Clone & Create Your Optimization Branch

```powershell
cd C:\Users\$env:USERNAME\Projects
git clone https://github.com/unpaid-npc/hireloop-career-engine.git
cd hireloop-career-engine

# Verify clean main branch
git checkout main
git pull origin main

# Create your Phase B optimization branch
git checkout -b feat/shubh-career-engine-opt
```

### Step B.2 — Configure Local `.env`, Install Dependencies & Run Existing Tests

```powershell
# 1. Install Node dependencies (and Playwright Chromium if not already cached)
npm install

# 2. Copy secret-free template to local untracked .env
Copy-Item .env.example .env
```

Edit `.env` inside `hireloop-career-engine` so `PORT=8001` and `INTERNAL_API_KEY` matches `CAREER_OPS_INTERNAL_API_KEY` in `hireloop-ai/src/backend/.env`.

Run the existing test suite to establish your clean baseline:

```powershell
npm test
```

*(Optionally start the internal Career Engine on `:8001` to test live gateway bridging with FastAPI `:8002`:)*

```powershell
npm start
```

Verify internal health (fast probe):

```powershell
Invoke-RestMethod "http://127.0.0.1:8001/internal/health?probe=fast" -Headers @{ "X-Internal-Api-Key" = "<YOUR_LOCAL_INTERNAL_KEY>" }
```

### Step B.3 — Shubh's 50% Optimization Checklist

Work through these deliverables in clean, reviewable commits/PRs (see [PHASE_DEVELOPMENT_AND_ROADMAP.md](PHASE_DEVELOPMENT_AND_ROADMAP.md) for acceptance criteria):

**In `unpaid-npc/hireloop-career-engine` (`feat/shubh-career-engine-opt`):**
- [ ] **Board Scanner Caching & Rate-Limit Resilience:** Add TTL caching per ATS board/query, per-host rate limiting, exponential backoff + jitter, and graceful partial-result handling in `/internal/jobs/scan`.
- [ ] **Honesty Guard v2 (`verify-cv-facts.mjs`):** Tighten anti-fabrication checks across employers, roles, date ranges, and numeric metrics while preserving strict `422 FACT_CHECK_BLOCKED` rejection with zero PDF output.
- [ ] **Playwright PDF Optimization:** Reuse browser contexts safely and enforce page/memory budgets for lower tail latency on `/internal/resumes/tailor`.
- [ ] **Expand Automated Test Suite (`9 → 30+` tests):** Cover scanner caching, rate-limit retries, repost clustering edge cases, Honesty Guard v2 fabrication traps, `skip_fact_check` rejection, and Playwright PDF budget limits.

**In `unpaid-npc/hireloop-ai` (`src/backend/`, follow-up PRs after PR #2):**
- [ ] **Tier 3 LLM Latency & Routing Optimization:** Route structured fields to `gemini-3.5-flash-lite` and essay/screening prompts to `gemini-3.8-flash` with concurrency/latency benchmarks.
- [ ] **Managed PostgreSQL 16 + `pgvector` HNSW Migration:** Verify Alembic migrations and HNSW vector indexes against PostgreSQL 16 + `pgvector` while keeping SQLite dev mode green.
- [ ] **SMTP OTP Production Setup:** Harden TLS SMTP delivery for cloud deployment without leaking OTPs to logs or responses.
- [ ] **Read-Only Application Status Email Tracker:** Implement read-only status parsing feeding `/api/v1/phase-b/applications`.

### Step B.4 — Push & Open PR into `main` (`hireloop-career-engine`)

```powershell
cd C:\Users\$env:USERNAME\Projects\hireloop-career-engine

# Verify clean tests & zero secret/binary files
npm test
git status

# Commit and push
git add -A
git commit -m "feat(career-engine): add scanner caching, Honesty Guard v2, PDF optimization, and 30+ tests"
git push -u origin feat/shubh-career-engine-opt
```

Open a Pull Request on `https://github.com/unpaid-npc/hireloop-career-engine` targeting **`base: main`** and request review from **Parth (`unpaid-npc`)**.

---

## Part C — Windows PowerShell Troubleshooting Tips

### 1. Port `:8001` or `:8002` Already in Use (`WinError 10048` / `EADDRINUSE`)
Find and stop the process holding the port:

```powershell
# Check which PID owns port 8002 (or 8001)
Get-NetTCPConnection -LocalPort 8002 -ErrorAction SilentlyContinue | Select-Object LocalAddress, LocalPort, State, OwningProcess

# Stop the process by PID (replace <PID>)
Stop-Process -Id <PID> -Force
```

### 2. Clean Local SQLite Database Reset (`src\backend\`)
If schema changes or local test data leave your dev SQLite database in an inconsistent state:

```powershell
# Stop uvicorn first, then delete the local untracked .db file
Remove-Item src\backend\hireloop_phase_b.db -ErrorAction SilentlyContinue
Remove-Item src\backend\hireloop_dev.db -ErrorAction SilentlyContinue

# Restart FastAPI — SQLite dev lifespan auto-recreates tables cleanly
cd src\backend
uv run uvicorn app.main:app --host 127.0.0.1 --port 8002 --reload
```

### 3. Career Engine Bridge Returns `503 CAREER_OPS_AUTH_MISCONFIGURED` or `CAREER_OPS_OFFLINE`
- Confirm Repo 2 is running on `http://127.0.0.1:8001` (`npm start` inside `hireloop-career-engine`).
- Confirm `CAREER_OPS_INTERNAL_API_KEY` in `hireloop-ai/src/backend/.env` matches `INTERNAL_API_KEY` in `hireloop-career-engine/.env` character-for-character and does **not** start with `replace_with_`.
- Restart `uvicorn` after editing `.env` so `pydantic-settings` reloads the new value.

### 4. `uv` or Python Virtual Environment Issues on Windows
If PowerShell blocks script activation or `uv` picks an older Python version:

```powershell
cd src\backend
uv python install 3.13
uv sync --reinstall
uv run pytest -v
```

### 5. Pre-Push Secret & Binary Hygiene Check
Before every `git push` on either repo, run:

```powershell
git status --short
git ls-files | Select-String -Pattern '(\.env$|\.db$|\.sqlite|\.mp4$|\.zip$|_debug|_design-ref)'
```

The second command **must return zero lines**. If anything matches, unstage it immediately with `git reset HEAD <file>` and never push secrets or local databases.
