# HireLoop AI — Shubh Backend Integration & Repository Handoff Guide

Welcome to the shared **HireLoop AI** repository. This guide is written specifically for **Windows (PowerShell)** and **Antigravity IDE** so you can clone the repository, run the Chrome extension and web dashboard locally, understand how Git branches work safely, and connect your FastAPI + LangGraph backend inside `src/backend/` without guesswork or merge headaches.

> **Honesty Note:** We have **not** inspected your local backend files or local Antigravity IDE chats on your laptop. Everything in this guide is verified strictly against the files currently in this repository (`docs/openapi.yaml`, `src/extension/`, `src/web/`, and `test-data/mock-portals/`). Never copy real API keys, SMTP passwords, OAuth client secrets, or real personal data into Git commits, Pull Requests, or issue reports.

---

## 1. What HireLoop AI Does & Current Repo Status

HireLoop AI is a **human-in-the-loop career application autofill assistant** made of three cooperating pieces:

1. **Web Landing Page & Personal Document Vault (`src/web/`):** Account sign-up with 6-digit SMTP OTP verification, login, optional Google/GitHub OAuth setup, nonce-verified Chrome extension pairing, and a 3-gate Personal Document Vault (`.pdf`, `.docx`, `.txt`) where users review and approve extracted personal facts before any autofill can use them.
2. **Chrome MV3 Extension (`src/extension/`):** Normal and Advanced popup modes, ATS adapters + a generic multi-field form engine (including open Shadow DOM, same-origin iframes, and ARIA widgets), a non-bypass CAPTCHA/login-wall guard with Manual Copy Fallback, a Source & Conflict Review Drawer, confirmation-gated self-learning, and an origin-checked web bridge (`webBridge.js`).
3. **FastAPI + LangGraph + `pgvector`/SQLite Backend (`src/backend/`):** Authentication, extension link-code exchange, document parsing & fact storage, 5-node LangGraph field mapping waterfall with 5 deterministic guardrails, and tenant-scoped self-learning persistence.

### Honest Repository Status (Verified on `dev`, Nov 24, 2026)

| Component | Location | Current Status in Repo | What Works Today |
| :--- | :--- | :--- | :--- |
| **OpenAPI Contract & Policies** | `docs/openapi.yaml` (`v1.1.0`) | `VERIFIED_ON_DEV` | Canonical OpenAPI 3.1.0 spec (`v1.0` core + additive `v1.1` auth, linking, and document vault routes), security policy, and contract docs |
| **Chrome Extension** | `src/extension/` | `VERIFIED_ON_DEV` | Plain JS (ES2022) + React WXT MV3 extension; passes `test:contract`, `test:engine`, `test:bridge`, and `npm run build` (`.output/chrome-mv3`); supports both `Contract Mock v1.1` and `Live Backend` |
| **Landing Page & Vault UI** | `src/web/` | `VERIFIED_LOCALLY_MOCK` (published onto `dev` for backend integration) | Plain JS (ES2022) + React Vite app; passes `test:auth`, `test:vault`, `npm run lint`, and `npm run build` under `Contract Mock v1.1`; **Live mode awaits your v1.1 backend** |
| **Offline Mock Career Portals** | `test-data/mock-portals/` | `VERIFIED_ON_DEV` | Local `greenhouse-mock.html`, `workday-mock.html`, and `generic-career-mock.html` (Shadow DOM, ARIA controls, CAPTCHA/login notice test cases) |
| **Backend & AI Service** | `src/backend/` | Reserved for Shubh (`CONTRACT_SPECIFIED_PENDING_SHUBH_V1_1`) | Currently contains only `src/backend/.env.example` on `dev`; ready for your FastAPI + LangGraph backend PR |

> **Scope Honesty Note:** HireLoop AI targets standard HTML/React/Angular/open Shadow DOM career forms and major ATS layouts with an honest generic fallback and Manual Copy Drawer. It does **not** claim universal support across cross-origin embedded iframes, login-walled portals, or anti-bot/CAPTCHA interstitials, which it transparently flags rather than bypassing.

---

## 2. Team Ownership & Honest Provenance

Workload is split **32% Parth / 32% Shubh / 18% Priyanshu / 18% Deepak**. To keep academic and Viva attribution 100% honest, this table separates **Assigned Owner** from who drafted/verified the code currently in the repo:

| Team Member | Share | Assigned Scope | Current Implementation & Upload Provenance |
| :--- | :---: | :--- | :--- |
| **Parth Lalit** | **32%** | Chrome Extension (`src/extension/` — Modules 1, 2, 3, 5A), OpenAPI `v1.1.0` contract (`docs/openapi.yaml`), mock ATS portals (`test-data/mock-portals/`), GitHub admin & integration architecture | Implemented, verified, and merged onto `dev` by Parth |
| **Shubh Yadav** | **32%** | FastAPI + LangGraph + `pgvector`/SQLite backend (`src/backend/`) — v1.0 core + additive v1.1 endpoints, AI accuracy evaluation, backend Viva defense | Built on Shubh's laptop; ready for GitHub integration into `src/backend/` via a feature branch PR into `dev` |
| **Priyanshu Shrivas** | **18%** (assigned) | Landing Page **Half A** (`src/web/` core layout + Module 4 Auth UI) & QA/User Guide tasks (`P1–P4`, `docs/USER_GUIDE.md`) | `src/web/` was **drafted and verified locally by Parth** (`Contract Mock v1.1`) and published onto `dev` so Shubh can integrate immediately; **Priyanshu's own GitHub onboarding, live QA, and docs upload remain PENDING** |
| **Deepak Goyal** | **18%** (assigned) | Landing Page **Half B** (`src/web/` guardrails/benchmarks/install + Module 5B Bridge & Personal Document Vault UI) & Synopsis/Viva/`$0` Static Deploy tasks (`D1–D4`, `docs/REFERENCES_AND_OVERVIEW.md`) | `src/web/` was **drafted and verified locally by Parth** (`Contract Mock v1.1`) and published onto `dev` so Shubh can integrate immediately; **Deepak's own GitHub onboarding, live QA, and `$0` static deploy remain PENDING** |

> **Architecture Decision Note:** Frontend modules (`src/extension/` and `src/web/`) were standardized from TypeScript (in the initial synopsis) to plain JavaScript (ES2022 + React 18) for full-team maintainability and Viva readiness across all four members.

---

## 3. Repository Folder & File Map

```text
hireloop-ai/
├── .gitignore                              # Ignores .env, .env.*, .venv/, node_modules/, dist/, .output/, *.db, *.sqlite3
├── README.md                               # Project overview, architecture diagram, and quick links
├── docs/
│   ├── openapi.yaml                        # ★ SHARED CONTRACT: Canonical OpenAPI 3.1.0 (v1.1.0) API spec
│   ├── CONTRACT_PARTH_SHUBH.md             # Shared v1.0/v1.1 API contract, compatibility policy & endpoint status
│   ├── SHUBH_HANDOFF.md                    # This guide
│   ├── SECURITY.md                         # Secret hygiene, OTP/OAuth/bridge/vault security & key rotation
│   ├── DESIGN.md                           # Raycast dark theme tokens used by src/web/ and extension popup
│   ├── TEAM_TASK.md                        # Approved 32/32/18/18 task breakdown and milestone dates
│   └── WORK_ALLOCATION_AND_STATUS.md       # Honest provenance ledger and completion snapshot
├── src/
│   ├── backend/                            # ★ SHUBH'S INTEGRATION TARGET
│   │   └── .env.example                    # Secret-free env template (keep your real .env local & untracked)
│   ├── extension/                          # Chrome MV3 extension (WXT + plain JS ES2022 + React)
│   │   ├── .env.example                    # Non-secret VITE_API_BASE_URL=http://127.0.0.1:8000
│   │   ├── package.json                    # Scripts: build, check, test:contract, test:engine, test:bridge
│   │   ├── wxt.config.js                   # MV3 permissions & host permissions
│   │   ├── entrypoints/
│   │   │   ├── background.js               # Service worker — ONLY file allowed to import utils/apiClient.js
│   │   │   ├── content.js                  # On-demand career page distiller, autofill runner & Review Drawer
│   │   │   ├── webBridge.js                # Exact-origin, nonce-verified bridge between src/web/ & background.js
│   │   │   └── popup/                      # Normal & Advanced popup UI (App.jsx, NormalModeView.jsx, AdvancedModeView.jsx)
│   │   ├── utils/
│   │   │   ├── apiClient.js                # ★ SHARED INTEGRATION: Extension HTTP client (imported ONLY by background.js)
│   │   │   ├── contractAdapter.js          # ★ SHARED INTEGRATION: v1.0/v1.1 normalization & Contract Mock v1.1
│   │   │   ├── atsAdapters.js              # Greenhouse, Workday, Lever, Ashby, SmartRecruiters, Workable, BambooHR
│   │   │   ├── domDistiller.js             # Open Shadow DOM, same-origin iframe, ARIA & standard field extraction
│   │   │   ├── tier1Heuristics.js          # Local profile + approved document-fact matching & conflict detection
│   │   │   ├── reactSafeFiller.js          # Framework-safe input/select/ARIA setter (never clicks Submit)
│   │   │   ├── repeaterHandler.js          # Repeater section helper
│   │   │   ├── pageGuard.js                # Non-bypass CAPTCHA, anti-bot, login-wall & cross-origin iframe detector
│   │   │   ├── confidenceUi.js             # Shadow DOM highlights, Ghost-Text preview & Source/Conflict Drawer
│   │   │   ├── documentStore.js            # IndexedDB local PDF cache
│   │   │   ├── fileUploader.js             # DataTransfer file input helper
│   │   │   ├── selfLearningTracker.js      # Confirmation-gated user edit queue
│   │   │   ├── defaultSyntheticProfile.js  # Built-in Aarav Sharma (Synthetic) fallback profile
│   │   │   └── webBridgeProtocol.js        # Exact origin allowlist & token-stripping sanitizer
│   │   └── scripts/                        # verifyContractAdapter.mjs, verifyFormEngine.mjs, verifyWebBridge.mjs
│   └── web/                                # Landing Page, Auth & 3-Gate Personal Document Vault (Vite + plain JS + React)
│       ├── .env.example                    # Non-secret VITE_API_BASE_URL & VITE_API_MODE (mock | live)
│       ├── package.json                    # Scripts: dev, build, lint, test:auth, test:vault
│       ├── src/
│       │   ├── services/
│       │   │   ├── apiAdapter.js           # ★ SHARED INTEGRATION: Web HTTP client (Live FastAPI + Contract Mock v1.1)
│       │   │   └── extensionBridge.js      # Nonce-verified PING/PONG & hl_link_ bridge to webBridge.js
│       │   ├── context/                    # AuthContext.jsx, useAuth.js
│       │   ├── components/                 # AuthModal.jsx, DocumentVaultSection.jsx, GlassNavbar.jsx, HeroSection.jsx, etc.
│       │   ├── App.jsx
│       │   └── main.jsx
│       └── scripts/                        # verifyAuthAdapter.mjs, verifyDocumentVault.mjs
└── test-data/
    └── mock-portals/
        ├── greenhouse-mock.html            # Local Greenhouse test form
        ├── workday-mock.html               # Local Workday test form
        └── generic-career-mock.html        # Local Generic career form (Shadow DOM, ARIA, CAPTCHA/login guard tests)
```

### Key Shared Integration Files

- **`docs/openapi.yaml`**: Single source of truth for request/response JSON shapes, HTTP status codes, and capability flags.
- **`src/web/src/services/apiAdapter.js`**: Every REST call made by the landing page (`AuthModal`, `AuthContext`, `DocumentVaultSection`) lives here.
- **`src/extension/utils/apiClient.js`** & **`src/extension/utils/contractAdapter.js`**: Every REST call and v1.0/v1.1 response normalizer used by the Chrome extension lives here. **`apiClient.js` must remain imported ONLY by `src/extension/entrypoints/background.js`** (enforced automatically by `npm run test:contract`).

---

## 4. Branches vs. Folders (Beginner Guide)

If you are new to Git branches on Windows, keep one simple mental model in mind:

> **A Git branch is NOT a second folder on your hard drive.**
> You only clone **one** folder on Windows (for example, `C:\Users\<YOUR_WINDOWS_USER>\Projects\hireloop-ai`). Branches are parallel timeline snapshots stored inside that single folder's hidden `.git` database. When you run `git checkout dev` or `git checkout -b feat/backend-integration`, Git updates the files inside that same folder in place so you can work safely without breaking anyone else's timeline.

**Never** copy-paste the whole folder into `hireloop-ai-copy2` to create a branch — always create a branch with `git checkout -b <YOUR_BRANCH_NAME>`.

### Active Repository Branches

| Branch | Purpose | Who Pushes Here? | Merge Rule |
| :--- | :--- | :--- | :--- |
| `main` | Protected demo / release branch | **Nobody pushes directly** | Receives verified milestones **via Pull Request from `dev` only** (merged by Parth) |
| `dev` | Shared integration branch containing `src/extension/`, `src/web/`, `docs/`, and `test-data/` | Merged via Pull Requests | Feature branches branch off `dev` and merge back into `dev` via PR |
| `feat/backend-integration` (or `feat/backend-langgraph-rag`) | Your working feature branch for `src/backend/` | **Shubh** | Create from latest `dev`, push your commits, and open a PR into `dev` |
| `feat/*` & `docs/*` | Short-lived feature or documentation branches | Feature owner | Opened as PRs into `dev` |

---

## 5. What Shubh's Backend Must Do & How It Connects

### End-to-End Architecture

```mermaid
flowchart LR
  Web["Landing Page & Vault<br/>src/web/ · http://127.0.0.1:5173"]
  Bridge["webBridge.js<br/>Exact Origin + Fresh Nonce"]
  Bg["background.js + apiClient.js<br/>chrome.storage.local token"]
  Content["content.js<br/>ATS/Generic Engine + Review Drawer"]
  Api["Shubh's FastAPI + LangGraph Backend<br/>src/backend/ · http://127.0.0.1:8000"]

  Web <-- "1. PING/PONG + single-use hl_link_ code<br/>(window.postMessage, exact origin)" --> Bridge
  Bridge <-- "2. runtime.sendMessage<br/>(sender.url verified)" --> Bg
  Bg <-- "3. /auth/extension-link/exchange,<br/>/documents, /facts, /map-fields, /learn-edits" --> Api
  Web <-- "Auth, SMTP OTP, OAuth & Vault REST<br/>(Authorization: Bearer JWT)" --> Api
  Bg <-- "4. Approved facts & mapped fields<br/>(zero tokens sent to pages)" --> Content
```

```text
[Landing Page src/web/ :5173] <--(exact-origin postMessage + nonce)--> [webBridge.js]
             |                                                               |
    (Bearer Web JWT)                                             (runtime.sendMessage)
             v                                                               v
[FastAPI Backend src/backend/ :8000] <--(private extension_token)--> [background.js / apiClient.js]
    (docs/openapi.yaml v1.1.0)                                               |
                                                               (approved facts & fills)
                                                                             v
                                                            [content.js on Career Page]
```

### Required Contract Summary (See [docs/openapi.yaml](openapi.yaml) & [docs/CONTRACT_PARTH_SHUBH.md](CONTRACT_PARTH_SHUBH.md))

All v1.1 endpoints are **strictly additive under `/api/v1/`** so existing v1.0 routes keep working without breaking changes. Every authenticated endpoint MUST derive `candidate_id` strictly from the server-validated `Authorization: Bearer <token>` header.

#### A. Preserved v1.0 Core Endpoints
- `GET /health` — Unauthenticated liveness check. In v1.1, add optional `api_contract_version: "1.1.0"` and `capabilities` (`smtp_otp`, `google_oauth`, `github_oauth`, `document_vault`, `extension_linking`).
- `GET /api/v1/auth/me` — Returns `{ candidate_id, auth_mode }` from the verified Bearer token.
- `POST /api/v1/profile/resume`, `GET /api/v1/profile/me`, `DELETE /api/v1/profile/me` — Legacy synthetic PDF resume upload (5 MB max, `%PDF-` header validation), structured profile fetch, and cascading candidate delete.
- `POST /api/v1/map-fields` — Runs the 5-node LangGraph waterfall (`AUTO_FILL`, `GHOST_TEXT`, `NEEDS_USER_INPUT`) with 5 deterministic guardrails (blocking passwords, OTPs/2FA, legal attestations, government/financial IDs, and EEO demographics). In v1.1, optionally include additive `source_type`, `source_label`, `conflict_warning`, and `alternatives` on mapped fields.
- `POST /api/v1/learn-edits` — Confirmation-gated self-learning (`user_confirmed: true` only; skips excluded sensitive categories).

#### B. Additive v1.1 Endpoints
- **Email + SMTP OTP Auth:**
  - `GET /api/v1/auth/providers` — Returns `{ smtp_otp, smtp_dev_console_fallback, google_oauth, github_oauth }` booleans so `src/web/` renders accurate availability.
  - `POST /api/v1/auth/register`, `POST /api/v1/auth/verify-otp`, `POST /api/v1/auth/resend-otp`, `POST /api/v1/auth/login`, `POST /api/v1/auth/logout`.
  - Rules: Argon2id/bcrypt password hashing (min 10 chars with letter + number), hashed 6-digit OTPs, 10-minute expiry (`600s`), 5-attempt lockout returning HTTP `429 rate_limit_exceeded`, 30-second resend cooldown (`429`), generic `401` on invalid email/password, and **`$0` `SMTP_MODE=console` fallback** that prints the OTP **only to the local uvicorn terminal stdout** (never inside HTTP JSON responses).
- **Optional Google & GitHub OAuth:**
  - `GET /api/v1/auth/oauth/{provider}/start` and `POST /api/v1/auth/oauth/{provider}/exchange`.
  - When OAuth client credentials are unset in `src/backend/.env`, MUST return HTTP **`503`** with `{ "code": "provider_not_configured", "message": "..." }` (never HTTP `500` and never a fake login).
- **Backend-Verified Extension Linking:**
  - `POST /api/v1/auth/extension-link/start` — Web user mints a short-lived (`120s`), single-use `hl_link_...` code.
  - `POST /api/v1/auth/extension-link/exchange` — Extension `background.js` exchanges the code for a scoped `extension_token` stored privately in `chrome.storage.local` (never exposed to web pages). Invalid/expired codes return `400`/`401`.
  - `GET /api/v1/auth/extension-link/status` and `DELETE /api/v1/auth/extension-link` — Check verified link status or revoke the extension token.
- **Multi-Document Personal Vault & User-Reviewed Facts:**
  - `GET /api/v1/documents`, `POST /api/v1/documents/upload`, `DELETE /api/v1/documents/{document_id}` (cascades associated facts & chunks).
  - `GET /api/v1/documents/{document_id}/facts`, `PATCH /api/v1/documents/{document_id}/facts` (approve/edit/reject extracted facts), `GET /api/v1/facts` (returns **strictly `approval_status == "approved"`** rows), `DELETE /api/v1/facts/{fact_id}`.
  - Rules: Allowlist **`.pdf`, `.docx`, `.txt` only** (`415` otherwise); max **5 MB (`5,242,880` bytes)** and **15 pages / 50,000 extracted chars** (`413` otherwise); every newly extracted fact MUST initialize as `approval_status: "pending_review"`; documents and facts are **tenant-isolated for per-user retrieval only — zero AI model training**.

> **Graceful Degradation:** Both `src/extension/` and `src/web/` inspect `GET /health` (`api_contract_version` and `capabilities`) and handle HTTP `404`/`501` cleanly. You can integrate your v1.0 routes first, verify Tier 1/2/3 autofill live, and then layer in v1.1 routes incrementally.

---

## 6. Windows & Antigravity IDE Quickstart (Clone, Open & Run)

### Step 6.1 — Prerequisites

Install these on your Windows machine before cloning:
- **Git for Windows** (`git --version`)
- **Node.js 20+ LTS** (`node -v` and `npm -v`)
- **Python 3.12+** (or Python 3.11+ matching your backend environment; `python --version`)
- **Google Chrome**
- **Antigravity IDE**
- **GitHub Access:** Open your email or GitHub Notifications and **accept Parth's collaborator invite** for `unpaid-npc/hireloop-ai` so you can push branches and open Pull Requests.

### Step 6.2 — Clone the Repo & Switch to `dev` (PowerShell)

Replace `<YOUR_PROJECTS_DIR>` with where you keep code (for example `C:\Users\shubh\Projects`). Here `<REPOSITORY_URL>` is `https://github.com/unpaid-npc/hireloop-ai.git`:

```powershell
# 1. Go to your local projects folder (create it if it does not exist)
mkdir <YOUR_PROJECTS_DIR> -Force
cd <YOUR_PROJECTS_DIR>

# 2. Download the repository into a new hireloop-ai folder
git clone https://github.com/unpaid-npc/hireloop-ai.git

# 3. Enter the repository folder
cd hireloop-ai

# 4. Switch from main to the active integration branch (dev)
git checkout dev

# 5. Pull the latest commits on dev
git pull origin dev

# 6. Confirm you are on dev with a clean working tree
git branch --show-current
git status
```

### Step 6.3 — Open in Antigravity IDE & Verify Key Files

1. Open **Antigravity IDE** -> click **File -> Open Folder...** -> select `<YOUR_PROJECTS_DIR>\hireloop-ai`.
2. In the Explorer sidebar, verify you see:
   - `docs\openapi.yaml`
   - `docs\SHUBH_HANDOFF.md`
   - `src\extension\package.json`
   - `src\web\package.json`
   - `src\backend\.env.example`
   - `test-data\mock-portals\greenhouse-mock.html`

### Step 6.4 — Verify & Build the Chrome Extension (`src\extension`)

Open a PowerShell terminal in Antigravity IDE (`Ctrl + ~`) at the repo root:

```powershell
# 1. Move into the Chrome extension package
cd src\extension

# 2. Install Node dependencies (also runs wxt prepare automatically)
npm install

# 3. Run all three offline verification suites (each should exit 0)
npm run test:contract
npm run test:engine
npm run test:bridge

# 4. Build the unpacked Chrome MV3 extension bundle
npm run build
```

**Load the built extension into Google Chrome:**
1. Open Chrome and navigate to `chrome://extensions`.
2. Toggle **Developer mode** ON (top-right corner).
3. Click **Load unpacked** and select `<YOUR_PROJECTS_DIR>\hireloop-ai\src\extension\.output\chrome-mv3`.
4. Pin **HireLoop AI** to your Chrome toolbar so you can open the popup easily.

### Step 6.5 — Verify & Run the Landing Page (`src\web`)

Open a **second** PowerShell terminal at the repo root:

```powershell
# 1. Move into the web landing page & dashboard package
cd src\web

# 2. Install Node dependencies
npm install

# 3. Run offline auth tests, vault tests, and oxlint (each should exit 0)
npm run test:auth
npm run test:vault
npm run lint

# 4. Start the Vite dev server on http://127.0.0.1:5173
npm run dev -- --host 127.0.0.1 --port 5173
```

Open **`http://127.0.0.1:5173`** in Chrome. By default it starts in `Contract Mock v1.1` mode so you can inspect the full Auth + Extension Bridge + 3-Gate Document Vault UI immediately before even starting your backend.

### Step 6.6 — Serve the Offline Mock Career Portals (`test-data\mock-portals`)

Open a **third** PowerShell terminal at the repo root:

```powershell
# 1. Move into the mock career portals folder
cd test-data\mock-portals

# 2. Start Python's built-in static file server on port 4173 (loopback only)
python -m http.server 4173 --bind 127.0.0.1
```

Test pages available in Chrome:
- `http://127.0.0.1:4173/greenhouse-mock.html`
- `http://127.0.0.1:4173/workday-mock.html`
- `http://127.0.0.1:4173/generic-career-mock.html`

---

## 7. Safe Git & Pull Request Workflow (Step-by-Step)

Always work on your own feature branch created from the latest `dev`. Replace `<YOUR_BRANCH_NAME>` with a descriptive name such as `feat/backend-integration` (or `feat/backend-langgraph-rag`).

### Step 7.1 — Create Your Feature Branch from Latest `dev`

```powershell
# Make sure you are at the repository root (hireloop-ai)
git checkout dev
git pull origin dev
git checkout -b <YOUR_BRANCH_NAME>
```

### Step 7.2 — Place/Edit Your Backend Code Inside `src\backend\` & Check Status

```powershell
# Check exactly which files are modified or untracked
git status
```

> **CRITICAL SECRET CHECK:** Before staging anything, verify `git status` does **NOT** show `.env`, `.env.local`, `.venv/`, `__pycache__/`, `*.db`, `*.sqlite3`, `*.pem`, or real resumes. The root `.gitignore` already excludes these, so if any secret file ever appears in `git status`, stop and fix it before running `git add`.

### Step 7.3 — Stage Safely, Review & Commit

```powershell
# Stage ONLY intended backend files (avoid blind "git add ." when unsure)
git add src/backend/

# Review exactly what is staged before committing
git status
git diff --staged --stat

# Commit with a clear message
git commit -m "feat(backend): integrate FastAPI LangGraph backend aligned with OpenAPI v1.1"
```

### Step 7.4 — Sync Latest `dev` & Push Your Branch

```powershell
# Fetch the latest changes from GitHub without modifying your files yet
git fetch origin

# Merge any new commits from origin/dev into your feature branch
git merge origin/dev

# Push your feature branch to GitHub and link upstream tracking
git push -u origin <YOUR_BRANCH_NAME>
```

### Step 7.5 — Open & Merge a Pull Request Safely on GitHub

1. Open `https://github.com/unpaid-npc/hireloop-ai` in your browser and click **Compare & pull request** (or **Pull requests -> New pull request**).
2. Set **`base: dev`** `<-` **`compare: <YOUR_BRANCH_NAME>`** (NEVER target `main` directly from a feature branch).
3. Add a brief summary of what routes/tests you verified (e.g., `pytest`, `ruff check`, live `/health` check).
4. Click the **Files changed** tab and do a quick sanity check that no `.env` files, keys, or unintended edits outside `src/backend/` slipped in.
5. Assign **Parth** as reviewer. Once reviewed and green, the PR merges cleanly into `dev`.
6. **How `main` gets updated:** After a milestone is verified end-to-end on `dev`, Parth opens a separate `dev -> main` Pull Request to promote verified demo releases to `main`.

---

## 8. Connecting & Testing Shubh's Backend Against the Frontend & Extension

### Step 8.1 — Backend Local Configuration Checklist (`src\backend\.env`)

1. Keep your real secrets strictly inside untracked **`src\backend\.env`** (never commit it).
2. **CORS Configuration (Required for `src/web/` + Chrome Extension):**
   - Allow origins `http://127.0.0.1:5173` and `http://localhost:5173` (plus `allow_origin_regex=r"^chrome-extension://.*$"` so extension `background.js` fetch calls succeed cleanly).
   - Allow methods `GET, POST, PATCH, PUT, DELETE, OPTIONS` and headers `Authorization, Content-Type`.
3. **`$0` Local Dev Defaults:**
   - Set `SMTP_MODE=console` so 6-digit registration OTPs print **only to your local backend terminal stdout** (never returned in HTTP JSON).
   - Leave `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GITHUB_CLIENT_ID`, and `GITHUB_CLIENT_SECRET` blank unless you create free local OAuth credentials — your backend should return HTTP `503 provider_not_configured` gracefully.
   - Local SQLite (`aiosqlite`) + in-memory cache are completely fine for `$0` dev (PostgreSQL 16 + `pgvector` and Redis remain optional).
4. Start your FastAPI server on **`http://127.0.0.1:8000`** (for example, inside `src\backend` with your `.venv` activated: `uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload` — use whichever ASGI module path your backend defines).

### Step 8.2 — Switch `src/web/` from `Contract Mock v1.1` to `Live Backend`

You have two options:

- **Option A (Quick UI Toggle — no restart needed):**
  1. Open `http://127.0.0.1:5173` and click **Sign Up** or **Sign In** in the top navbar.
  2. Click the API mode pill in the modal's top bar (`Contract Mock v1.1`) to switch it to **`Live Backend (127.0.0.1:8000)`**.
- **Option B (Persistent Local Config):**
  1. Copy `src\web\.env.example` to untracked `src\web\.env.local`:
     ```powershell
     Copy-Item src\web\.env.example src\web\.env.local
     ```
  2. Edit `src\web\.env.local` so it contains:
     ```dotenv
     VITE_API_BASE_URL=http://127.0.0.1:8000
     VITE_API_MODE=live
     ```
  3. Restart `npm run dev -- --host 127.0.0.1 --port 5173` inside `src\web`.

### Step 8.3 — Switch the Chrome Extension Popup to `Live Backend`

1. Click the **HireLoop AI** icon in Chrome's toolbar.
2. Switch the popup toggle from **Normal** to **Advanced**.
3. Click **Config** on the top Backend card.
4. Change **API Mode** from `Contract Mock v1.1 (Offline Preview)` to **`Live Backend (FastAPI)`**.
5. Confirm **API Base URL** is `http://127.0.0.1:8000` and click **Save** (leave **Bearer Token** blank if you are testing the v1.1 web linking flow, or paste a dev JWT if testing v1.0 routes directly).
6. Click the refresh icon next to **Config** — the badge should turn green and show **`Backend Online · v1.1.0`** (or `v1.0.0` if testing v1.0 routes first).

### Step 8.4 — End-to-End Compatibility Verification Checklist

Run through these checks in order (use **100% synthetic data only**, such as `Aarav Sharma` / `aarav.synth@example.com`):

- [ ] **1. Health & Capabilities:** Open `http://127.0.0.1:8000/health` (or run `Invoke-RestMethod http://127.0.0.1:8000/health` in PowerShell) -> returns `status: "ok"`, `api_contract_version: "1.1.0"`, and the 5 `capabilities` booleans.
- [ ] **2. Auth Providers:** `Invoke-RestMethod http://127.0.0.1:8000/api/v1/auth/providers` -> returns `smtp_otp`, `smtp_dev_console_fallback`, `google_oauth`, and `github_oauth`. Clicking an unconfigured Google/GitHub OAuth button shows setup instructions cleanly (backend returns `503`, never `500`).
- [ ] **3. Registration & SMTP OTP:** In `src/web/` (Live mode), sign up with a synthetic email and password (10+ chars with letter + number), read the 6-digit OTP from your local FastAPI terminal stdout (`SMTP_MODE=console`), verify it, and confirm session login succeeds.
- [ ] **4. Extension Linking Handshake:** Scroll to the **Personal Document Vault** section on `http://127.0.0.1:5173`. Verify Gate 1 (Authenticated) passes, Gate 2 (Extension Detected via fresh nonce `PING -> PONG`) passes, and clicking **Link Extension** completes Gate 3 (`hl_link_` code exchanged privately by `background.js` -> popup shows **Linked** badge).
- [ ] **5. Document Vault Upload, Review & Sync:** Upload a small synthetic `.txt` or `.pdf` file -> confirm extracted facts appear as **`pending_review`** -> approve/edit facts -> click **Refresh Synced Docs** in the extension popup -> confirm approved facts sync, and test deleting a document cascades cleanly.
- [ ] **6. Career Portal Autofill:** Open `http://127.0.0.1:4173/greenhouse-mock.html`, `workday-mock.html`, and `generic-career-mock.html`. Click **Autofill Page** in the extension popup and verify:
  - Tier 1/2/3 fields populate with confidence states (`AUTO_FILL`, `GHOST_TEXT`, `NEEDS_USER_INPUT`).
  - Source attribution and conflict warnings open cleanly in the Review Drawer.
  - Sensitive fields (passwords, OTPs, legal attestations, EEO) stay blocked.
  - The extension **never** clicks Submit or attempts to bypass the CAPTCHA/login-wall notice on `generic-career-mock.html`.

---

## 9. When Backend Integration Needs Frontend/Extension Changes + Reporting Issues

Normally, your PR should stay inside `src/backend/`. If connecting your live backend reveals a genuine contract mismatch or adapter bug in `src/web/` or `src/extension/`, follow these safe collaboration rules:

1. **Stay Inside the Client Adapter Boundary:**
   - Web changes belong in `src/web/src/services/apiAdapter.js` (and `src/web/scripts/verify*.mjs` if adding a regression check).
   - Extension changes belong in `src/extension/utils/apiClient.js` and `src/extension/utils/contractAdapter.js`.
   - Schema changes to `docs/openapi.yaml` should be strictly additive and discussed with Parth in the PR description.
2. **Respect Non-Negotiable Architecture Rules:**
   - Plain JavaScript (ES2022) + React ONLY — **zero `.ts`/`.tsx` files** and **zero new npm dependencies**.
   - `src/extension/utils/apiClient.js` MUST remain imported **ONLY by `src/extension/entrypoints/background.js`**.
   - **Zero `innerHTML`** anywhere in `src/extension/`.
   - **Never** send `extension_token` or bearer tokens back to a web page via `window.postMessage`.
3. **Run Every Frontend & Extension Verification Check Before Pushing:**
   ```powershell
   npm --prefix src/extension run test:contract
   npm --prefix src/extension run test:engine
   npm --prefix src/extension run test:bridge
   npm --prefix src/extension run build
   npm --prefix src/web run test:auth
   npm --prefix src/web run test:vault
   npm --prefix src/web run lint
   npm --prefix src/web run build
   ```
4. **Keep It Reviewable:** Put any client adapter tweaks in a clean, well-explained PR targeting `dev` (or a separate small PR) so Parth can review the diff without overwriting existing work.

### Issue / Conflict Report Template

If you hit a blocker, contract mismatch, or merge conflict, open a GitHub Issue (or send Parth a message) using this short template. **Redact all `.env` keys, JWT/extension tokens, SMTP passwords, and any personal data first.**

```markdown
**Branch:** <e.g., feat/backend-integration>
**Command Run:** <exact PowerShell command>
**API Endpoint / Page URL:** <e.g., POST /api/v1/auth/extension-link/exchange or http://127.0.0.1:4173/workday-mock.html>
**Expected Behavior:** <what docs/openapi.yaml or the UI expected>
**Actual Behavior:** <what happened instead>
**Exact Error Output (secrets redacted):**
<paste console / uvicorn / browser DevTools error here>
**Screenshot (optional, secrets/PII redacted):** <attach if UI-related>
```

---

## 10. Ready-to-Paste Antigravity IDE Prompts for Shubh

You can paste the three prompts below directly into **Antigravity IDE chat** on your own laptop. Replace any `<PLACEHOLDER>` values with your actual local path or branch name before sending.

### Prompt A — Compare Shubh's Local Backend Against `docs/openapi.yaml` (Read-Only Gap Audit)

```text
Perform a strictly READ-ONLY gap audit comparing my local backend folder at <PATH_TO_YOUR_LOCAL_BACKEND_FOLDER> against the canonical API contract in docs/openapi.yaml (version 1.1.0) and docs/CONTRACT_PARTH_SHUBH.md inside this HireLoop AI repository.

STRICT RULES:
- Do NOT edit, create, move, delete, commit, or push ANY files during this audit.
- Do NOT read or print the contents of any .env file, API key, SMTP password, OAuth secret, or JWT secret.

Produce a concise structured Markdown audit covering:
1. Inventory of all existing routes, schemas, Alembic migrations, and tests in my local backend folder.
2. Route-by-route comparison against docs/openapi.yaml v1.1.0:
   - v1.0 preserved routes (/health, /api/v1/auth/me, /api/v1/profile/resume, /api/v1/profile/me, /api/v1/map-fields, /api/v1/learn-edits)
   - v1.1 additive routes (/api/v1/auth/providers, /register, /verify-otp, /resend-otp, /login, /logout, /oauth/{provider}/start & /exchange, /auth/extension-link/*, /api/v1/documents/*, /api/v1/facts/*)
   - Additive fields on GET /health (api_contract_version, capabilities) and POST /api/v1/map-fields (source_type, source_label, conflict_warning, alternatives)
3. Exact mismatches (field names, HTTP status codes such as 401/413/415/429/503, CORS origins for http://127.0.0.1:5173 & chrome-extension://, or missing tables/columns).
4. A prioritized, additive implementation plan that preserves all my existing passing tests with zero destructive schema changes.
```

### Prompt B — Integrate & Align Backend Inside `src/backend/`

```text
I am on my feature branch <YOUR_BRANCH_NAME> (branched from dev) inside the HireLoop AI repository.
Integrate and align my local FastAPI + LangGraph backend from <PATH_TO_YOUR_LOCAL_BACKEND_FOLDER> cleanly into src/backend/, following docs/openapi.yaml (v1.1.0), docs/CONTRACT_PARTH_SHUBH.md, and docs/SECURITY.md.

CRITICAL CONSTRAINTS:
- Work ONLY inside src/backend/ — do NOT modify src/extension/, src/web/, docs/, or test-data/.
- Do NOT run git commit or git push until I review the diff.
- NEVER copy or commit .env, .venv/, __pycache__/, *.db, *.sqlite3, API keys, SMTP passwords, or OAuth secrets. Keep src/backend/.env.example secret-free with clear $0 local dev defaults (SMTP_MODE=console, SQLite fallback, blank optional OAuth vars).
- Keep all v1.0 routes and existing pytest tests 100% passing (strictly additive Alembic migrations only).

Requirements to implement and verify:
1. Place my backend code cleanly in src/backend/ and ensure CORS allows http://127.0.0.1:5173, http://localhost:5173, and chrome-extension:// origins with Authorization and Content-Type headers.
2. Add api_contract_version: "1.1.0" and capabilities booleans to GET /health.
3. Align additive v1.1 endpoints with docs/openapi.yaml:
   - Auth & SMTP OTP (hashed 6-digit OTP, 10-min TTL, 5-attempt 429 lockout, 30s resend cooldown, SMTP_MODE=console prints ONLY to server terminal stdout — never in HTTP responses)
   - Google/GitHub OAuth returning HTTP 503 provider_not_configured when credentials are unset
   - Single-use 120s hl_link_ extension linking (/start, /exchange, /status, DELETE)
   - Multi-document vault (.pdf/.docx/.txt allowlist, 5 MB / 15-page / 50,000-char caps, mandatory pending_review state, cascading delete, per-user retrieval only — zero AI model training)
4. Run ruff check, pytest -v, and a live startup smoke test against GET /health and GET /api/v1/auth/providers on http://127.0.0.1:8000, then run git status --short and report exact results.
```

### Prompt C — Propose Reviewable Frontend/Extension Adapter Updates (Only If Needed)

```text
While testing my live FastAPI backend at http://127.0.0.1:8000 against src/web/ and src/extension/, I encountered this specific contract or adapter issue:
<DESCRIBE_THE_EXACT_ENDPOINT_AND_ERROR_HERE>

Read docs/openapi.yaml, src/web/src/services/apiAdapter.js, src/extension/utils/apiClient.js, and src/extension/utils/contractAdapter.js first.

CRITICAL CONSTRAINTS:
- Do NOT run git commit or git push.
- Keep edits minimal and strictly inside the client adapter boundary (src/web/src/services/apiAdapter.js, src/extension/utils/apiClient.js, src/extension/utils/contractAdapter.js, and additive-only updates to docs/openapi.yaml if genuinely required).
- Plain JavaScript (ES2022) + React ONLY — zero .ts/.tsx files, zero new npm dependencies, zero innerHTML, and apiClient.js MUST remain imported ONLY by src/extension/entrypoints/background.js.
- Never leak extension_token or bearer tokens via window.postMessage.
- Preserve Contract Mock v1.1 offline mode and graceful v1.0 degradation.

After applying the minimal fix:
1. Run all verification checks and confirm every command exits 0:
   - npm --prefix src/extension run test:contract
   - npm --prefix src/extension run test:engine
   - npm --prefix src/extension run test:bridge
   - npm --prefix src/extension run build
   - npm --prefix src/web run test:auth
   - npm --prefix src/web run test:vault
   - npm --prefix src/web run lint
   - npm --prefix src/web run build
2. Run git status --short and git diff --stat and summarize the exact changes so Parth can review them cleanly in a Pull Request.
```
