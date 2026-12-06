# HireLoop AI — Step-by-Step Handoff Guide for Shubh (`shubhyadav4838`)

Welcome to **HireLoop AI**! Active engineering across both repositories is split **50% Parth Lalit (`unpaid-npc`) / 50% Shubh Yadav (`shubhyadav4838`)**:
- **Repo 1:** `unpaid-npc/hireloop-ai` (you own `src/backend/`)
- **Repo 2:** `unpaid-npc/hireloop-career-engine` (you lead optimization, Honesty Guard v2, PDF speed, and tests)

---

## Golden Git Rule (`main` + `dev` Branch Workflow)

Both repositories follow the exact same simple two-branch rule:

```text
your feature branch (feat/shubh-...) ──▶ Pull Request into dev ──▶ Release PR from dev into main
```

1. **Always start your feature branch from `dev`** (never from `main`).
2. **Always open your Pull Request into `dev`** (set **`base: dev`** on GitHub).
3. **Never push directly to `main`.** Once `dev` is tested and reviewed by both of us, we merge `dev` into `main` via a release PR.

---

## Before You Start (One-Time Windows Setup)

Open **PowerShell** and confirm these tools are installed:

```powershell
git --version
uv --version
python --version   # Python 3.13+ recommended
node -v            # Node.js 20+ LTS (for hireloop-career-engine)
npm -v
```

Make sure Git commits use your GitHub identity (`shubhyadav4838`):

```powershell
git config --global user.name "Shubh Yadav"
git config --global user.email "<YOUR_GITHUB_EMAIL_FOR_SHUBHYADAV4838>"
```

---

## Part 1 — Push `src/backend/` to `dev` via PR (`unpaid-npc/hireloop-ai`)

Follow these steps in order. Each step is copy-pasteable in Windows PowerShell.

### Step 1: Clone the repo (or update your existing clone) and switch to `dev`

**If you have NOT cloned `hireloop-ai` yet:**
```powershell
mkdir C:\Users\$env:USERNAME\Projects -Force
cd C:\Users\$env:USERNAME\Projects
git clone https://github.com/unpaid-npc/hireloop-ai.git
cd hireloop-ai
git checkout dev
git pull origin dev
```

**If you ALREADY have `hireloop-ai` cloned:**
```powershell
cd C:\Users\$env:USERNAME\Projects\hireloop-ai
git fetch origin
git checkout dev
git pull origin dev
git status
```

### Step 2: Create your feature branch off `dev`

```powershell
git checkout -b feat/shubh-backend-sync
git branch --show-current
```
Confirm the output prints `feat/shubh-backend-sync`.

### Step 3: Place your backend code into `src/backend/`

If you received a handoff ZIP, extract it directly into `src\backend\` (replace `<PATH_TO_ZIP>` with the actual file path):

```powershell
New-Item -ItemType Directory -Path src\backend -Force | Out-Null
Expand-Archive -Path "<PATH_TO_ZIP>" -DestinationPath "src\backend" -Force
Get-ChildItem src\backend
```

> **Quick Check:** `src\backend\` should directly contain `app\`, `alembic\`, `tests\`, `pyproject.toml`, and `.env.example`. If extraction created an extra nested folder (like `src\backend\backend\`), move those files up one level and delete the empty extra folder. Never leave any `.zip` file inside the Git repo.

### Step 4: Create your local untracked `src\backend\.env`

```powershell
cd src\backend
Copy-Item .env.example .env
```

Open `src\backend\.env` and fill in your local-only values (**never commit `.env`**):
- `PORT=8002`
- `DATABASE_URL=sqlite+aiosqlite:///./hireloop_dev.db` (for `$0` local dev)
- `REDIS_URL=memory://`
- `LLM_PROVIDER=gemini`
- `LLM_MODEL_ID=gemini-3.5-flash-lite`
- `LLM_ESSAY_MODEL_ID=gemini-3.8-flash`
- `GEMINI_API_KEY=<your local Gemini key>`
- `JWT_SECRET=<any 32+ char random hex string>`
- `CAREER_OPS_BASE_URL=http://127.0.0.1:8001`
- `CAREER_OPS_INTERNAL_API_KEY=<shared secret matching Repo 2's INTERNAL_API_KEY>`
- `FRONTEND_BASE_URL=http://127.0.0.1:5174`
- `BACKEND_PUBLIC_URL=http://127.0.0.1:8002`

*(Leave Google/GitHub OAuth and SMTP placeholders as-is for `$0` local console OTP mode.)*

### Step 5: Install dependencies, lint, and run all tests

Still inside `src\backend\`:

```powershell
uv sync
uv run ruff check
uv run pytest -v
```

Both `uv run ruff check` and `uv run pytest -v` should pass with zero errors.

### Step 6: Quick local smoke test on port `:8002`

Start FastAPI in one terminal:
```powershell
uv run uvicorn app.main:app --host 127.0.0.1 --port 8002 --reload
```

In a second PowerShell window, check `/health`:
```powershell
Invoke-RestMethod http://127.0.0.1:8002/health
```
You should see `status: ok` and `capabilities.document_vault: True`. Press `Ctrl+C` in the first window when done.

### Step 7: Double-check no secrets are staged, commit, and push

```powershell
cd C:\Users\$env:USERNAME\Projects\hireloop-ai

# 1. Check modified files — MUST NOT list .env, *.db, .venv/, or *.zip
git status

# 2. Stage ONLY src/backend/
git add src/backend/

# 3. Review staged files
git diff --staged --stat

# 4. Commit and push your branch
git commit -m "feat(backend): sync FastAPI gateway, Document Vault RAG, OAuth, and Career Engine bridge"
git push -u origin feat/shubh-backend-sync
```

### Step 8: Open your Pull Request into `dev` on GitHub

1. Open `https://github.com/unpaid-npc/hireloop-ai/pulls`.
2. Click **Compare & pull request** (or **New pull request**).
3. **Important:** Set **`base: dev`** `<-` **`compare: feat/shubh-backend-sync`**.
4. Paste your `uv run ruff check` and `uv run pytest -v` pass summary in the description.
5. Check the **Files changed** tab to confirm only `src/backend/` files are included (zero `.env` or `.db` files).
6. Request review from **Parth (`unpaid-npc`)**.

---

## Part 2 — Work on `unpaid-npc/hireloop-career-engine` via `dev`

### Step 1: Clone and switch to `dev`

```powershell
cd C:\Users\$env:USERNAME\Projects
git clone https://github.com/unpaid-npc/hireloop-career-engine.git
cd hireloop-career-engine
git fetch origin
git checkout dev
git pull origin dev
```

### Step 2: Create your feature branch off `dev`

```powershell
git checkout -b feat/shubh-career-engine-opt
git branch --show-current
```

### Step 3: Install dependencies, create `.env`, and run baseline tests

```powershell
npm install
Copy-Item .env.example .env
```

Edit `.env` inside `hireloop-career-engine`:
- Set `PORT=8001`
- Set `INTERNAL_API_KEY` to the exact same secret you put in `hireloop-ai/src/backend/.env` (`CAREER_OPS_INTERNAL_API_KEY`).

Run the existing test suite to verify your baseline:
```powershell
npm test
```

*(Optional: run `npm start` to start `:8001` locally and test the bridge with FastAPI `:8002`.)*

### Step 4: Your 50% Optimization Checklist

See [docs/ROADMAP.md](ROADMAP.md) and [docs/WORK_ALLOCATION.md](WORK_ALLOCATION.md) for full details:

**In `unpaid-npc/hireloop-career-engine` (PR into `dev`):**
- [ ] **Board Scanner Caching & Rate-Limit Resilience:** Add TTL caching per board/query, per-host rate limiting, exponential backoff + jitter, and partial-result handling in `/internal/jobs/scan`.
- [ ] **Honesty Guard v2 (`verify-cv-facts.mjs`):** Tighten anti-fabrication checks across employers, roles, dates, and metrics while preserving strict `422 FACT_CHECK_BLOCKED` rejection with zero PDF output.
- [ ] **Playwright PDF Optimization:** Reuse browser contexts safely and enforce page/memory budgets on `/internal/resumes/tailor`.
- [ ] **Expand Automated Tests (`9 → 30+`):** Cover scanner caching, rate-limit retries, repost clustering edge cases, Honesty Guard v2 traps, `skip_fact_check` rejection, and PDF page limits.

**In `unpaid-npc/hireloop-ai` (`src/backend/`, follow-up PRs into `dev`):**
- [ ] **Tier 3 LLM Latency & Routing:** Route short fields to `gemini-3.5-flash-lite` and essay/screening prompts to `gemini-3.8-flash`.
- [ ] **Managed PostgreSQL 16 + `pgvector` HNSW Migration:** Verify Alembic migrations & HNSW indexes while keeping local SQLite dev mode green.
- [ ] **SMTP OTP Production Setup:** Harden TLS SMTP delivery without leaking OTPs to logs or responses.
- [ ] **Read-Only Application Status Email Tracker:** Optional read-only status parser feeding the Application Tracker.

### Step 5: Commit, push, and open a PR into `dev`

```powershell
cd C:\Users\$env:USERNAME\Projects\hireloop-career-engine

# Verify tests pass and no secrets are tracked
npm test
git status

git add -A
git commit -m "feat(career-engine): add scanner caching, Honesty Guard v2, PDF optimization, and expanded tests"
git push -u origin feat/shubh-career-engine-opt
```

Open a Pull Request on `https://github.com/unpaid-npc/hireloop-career-engine/pulls` with **`base: dev`** `<-` **`compare: feat/shubh-career-engine-opt`** and request review from **Parth (`unpaid-npc`)**.

---

## Part 3 — Quick Windows Troubleshooting

### 1. Port `:8001` or `:8002` already in use
```powershell
Get-NetTCPConnection -LocalPort 8002 -ErrorAction SilentlyContinue | Select-Object LocalAddress, LocalPort, State, OwningProcess
Stop-Process -Id <PID> -Force
```

### 2. Reset your local SQLite database (`src\backend\`)
```powershell
# Stop uvicorn first, then delete the untracked local .db file
Remove-Item src\backend\*.db -ErrorAction SilentlyContinue
cd src\backend
uv run uvicorn app.main:app --host 127.0.0.1 --port 8002 --reload
```

### 3. Career Engine Bridge returns `503 CAREER_OPS_OFFLINE` or `CAREER_OPS_AUTH_MISCONFIGURED`
- Make sure `npm start` is running in `hireloop-career-engine` on `127.0.0.1:8001`.
- Confirm `CAREER_OPS_INTERNAL_API_KEY` in `hireloop-ai/src/backend/.env` matches `INTERNAL_API_KEY` in `hireloop-career-engine/.env` character-for-character and does not start with `replace_with_`.
- Restart `uvicorn` after editing `.env`.

### 4. Pre-push secret hygiene check (run on either repo before `git push`)
```powershell
git ls-files | Select-String -Pattern '(\.env$|\.db$|\.sqlite|\.mp4$|\.zip$|_debug|_design-ref)'
```
This command **must print nothing**. If anything appears, run `git reset HEAD <file>` immediately before pushing.

---

## Related Docs
- [Engineering Contract & Locked APIs](CONTRACT_PARTH_SHUBH.md)
- [50/50 Work Allocation Matrix](WORK_ALLOCATION.md)
- [Security, Privacy & Guardrails](SECURITY.md)
- [Architecture Milestones & Roadmap](ROADMAP.md)
- [Career Engine Bridge Spec](CAREER_ENGINE_BRIDGE.md)
- [OpenAPI Contract](openapi.yaml)
