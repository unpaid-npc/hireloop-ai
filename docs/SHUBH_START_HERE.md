# Shubh's Start Here Guide (`@shubhyadav4838`)

Welcome! This plain-English guide gives you copy-pasteable Windows PowerShell commands to clone both repositories on `dev`, configure your local `.env` files, run tests, boot all 4 local services, and follow our conflict-free daily Git loop.

---

## 1. Prerequisites (One-Time Check)

Open **Windows PowerShell** and verify these tools are installed:

```powershell
git --version
uv --version
python --version   # Python 3.13+ recommended
node -v            # Node.js 20+ LTS
npm -v
```

Confirm your Git identity uses your GitHub account (`@shubhyadav4838`):

```powershell
git config --global user.name "Shubh Yadav"
git config --global user.email "<your-github-email>"
```

---

## 2. Clone `dev` of BOTH Repositories

Create a `Projects` folder and clone the `dev` branch of both **`hireloop-ai`** and **`hireloop-career-engine`**:

```powershell
New-Item -ItemType Directory -Path "$HOME\Projects" -Force | Out-Null
Set-Location "$HOME\Projects"

git clone -b dev https://github.com/unpaid-npc/hireloop-ai.git
git clone -b dev https://github.com/unpaid-npc/hireloop-career-engine.git
```

> **Important:** Always work off **`dev`**. Never push to `main`, and **never** merge `parth-part` or `shubh-part` into `dev` or `main`. See [BRANCHING_AND_WORKFLOW.md](BRANCHING_AND_WORKFLOW.md).

---

## 3. Configure Local `.env` Files (Never Commit Secrets)

Copy the `.env.example` templates into untracked local `.env` files:

```powershell
# 1. FastAPI Gateway (src/backend/)
Copy-Item "$HOME\Projects\hireloop-ai\src\backend\.env.example" "$HOME\Projects\hireloop-ai\src\backend\.env"

# 2. Career Engine (hireloop-career-engine)
Copy-Item "$HOME\Projects\hireloop-career-engine\.env.example" "$HOME\Projects\hireloop-career-engine\.env"
```

Ask **Parth (`@unpaid-npc`) out-of-band** (WhatsApp/Discord/DM — never via GitHub) for private API and OAuth keys (`GEMINI_API_KEY`, Google/GitHub OAuth credentials, or SMTP keys).

Make sure these key values match across both `.env` files:
- In `hireloop-ai/src/backend/.env`:
  - `PORT=8002`
  - `CAREER_OPS_BASE_URL=http://127.0.0.1:8001`
  - `CAREER_OPS_INTERNAL_API_KEY=<shared-secret>`
- In `hireloop-career-engine/.env`:
  - `PORT=8001`
  - `INTERNAL_API_KEY=<exact-same-shared-secret>`

> **Zero-Secret Rule:** Never commit `.env`, `.env.local`, or any `*.db` / `*.sqlite` database files.

---

## 4. Install Dependencies, Run Migrations, Lint & Test

### FastAPI Gateway (`src/backend/`)

```powershell
Set-Location "$HOME\Projects\hireloop-ai\src\backend"

uv sync
uv run alembic upgrade head
uv run ruff check
uv run pytest
```

### Career Engine (`hireloop-career-engine`)

```powershell
Set-Location "$HOME\Projects\hireloop-career-engine"

npm install
npm test
```

---

## 5. Boot All 4 Local Services

Open separate PowerShell tabs for each service you want running locally:

| Service | Port | PowerShell Commands |
| :--- | :---: | :--- |
| **Career Engine** (`hireloop-career-engine`) | `:8001` | `Set-Location "$HOME\Projects\hireloop-career-engine"; npm start` |
| **FastAPI Gateway** (`src/backend/`) | `:8002` | `Set-Location "$HOME\Projects\hireloop-ai\src\backend"; uv run uvicorn app.main:app --host 127.0.0.1 --port 8002 --reload` |
| **Web Workspace & Vault** (`src/web/`) | `:5174` | `Set-Location "$HOME\Projects\hireloop-ai\src\web"; npm install; npm run dev -- --port 5174` |
| **Local Mock Portals** (`test-data/mock-portals/`) | `:4174` | `Set-Location "$HOME\Projects\hireloop-ai\test-data\mock-portals"; python -m http.server 4174 --bind 127.0.0.1` |

Quick health check in another PowerShell window:

```powershell
Invoke-RestMethod http://127.0.0.1:8002/health
```

---

## 6. Daily Conflict-Free Git Loop

Follow this exact loop every time you start a new task in either repository:

```powershell
# 1. Sync latest dev
git checkout dev
git pull origin dev

# 2. Create a short feature branch off dev
git checkout -b feat/shubh-<task-name>

# 3. Make edits ONLY inside your owned folders (src/backend/ or hireloop-career-engine)

# 4. Run tests & lint before committing
#    In hireloop-ai/src/backend: uv run ruff check; uv run pytest
#    In hireloop-career-engine:  npm test

# 5. Confirm zero secrets or .db files are staged
git status

# 6. Commit & push your feature branch
git add src/backend/
git commit -m "feat(backend): short description of change"
git push -u origin feat/shubh-<task-name>
```

7. Open a Pull Request on GitHub with **`base: dev`** `<-` **`compare: feat/shubh-<task-name>`**, complete the PR checklist, and request review from `@unpaid-npc`.

---

## 7. Quick Troubleshooting

- **Port already in use (`:8001` or `:8002`):**
  ```powershell
  Get-NetTCPConnection -LocalPort 8002 -ErrorAction SilentlyContinue | Select-Object LocalAddress, LocalPort, State, OwningProcess
  Stop-Process -Id <PID> -Force
  ```
- **Check no secrets or DB files are tracked before pushing:**
  ```powershell
  git ls-files | Select-String -Pattern '(\.env$|\.db$|\.sqlite|\.zip$)'
  ```
  *(Must return empty output.)*
