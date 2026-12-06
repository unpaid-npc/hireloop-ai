# Branch Map & Conflict-Free Git Rules

This guide documents the exact branch topology on **`unpaid-npc/hireloop-ai`** and the Git rules that keep Parth (`@unpaid-npc`) and Shubh (`@shubhyadav4838`) 100% conflict-free through the April/May final presentation.

---

## 1. Exact 4-Branch Map (`unpaid-npc/hireloop-ai`)

| Branch | Status | Purpose & Contents | Direct Pushes Allowed? |
| :--- | :--- | :--- | :---: |
| **`main`** | **LOCKED / Read-Only** | Frozen release branch until the April/May final presentation. | **NO** |
| **`dev`** | **ACTIVE INTEGRATION** | Contains the complete working application (Parth's `src/extension/`, `src/web/`, `test-data/` + Shubh's `src/backend/`). All daily development branches off `dev` and merges back into `dev` via Pull Request. | **PR Only** |
| **`parth-part`** | **READ-ONLY 50% SNAPSHOT** | Isolated showcase of Parth's 50% only (`src/extension/`, `src/web/`, `test-data/` — intentionally omits `src/backend/`). | **NO** |
| **`shubh-part`** | **READ-ONLY 50% SNAPSHOT** | Isolated showcase of Shubh's 50% only (`src/backend/` — intentionally omits `src/extension/`, `src/web/`, `test-data/`). | **NO** |

> **WARNING — NEVER MERGE `parth-part` OR `shubh-part` INTO `dev` OR `main`!**
> Each snapshot branch intentionally omits the other engineer's half of the repository. Merging either snapshot branch into `dev` or `main` will **delete the other half of the codebase**. Keep `parth-part` and `shubh-part` strictly read-only.

---

## 2. Daily Feature Branch Workflow

All work happens on short-lived feature branches created off **`dev`** and merged back into **`dev`** via Pull Request:

```text
dev ──▶ feat/shubh-<task>  ──(Pull Request + Tests)──▶ dev
dev ──▶ feat/parth-<task>  ──(Pull Request + Tests)──▶ dev
```

### Branch Naming Conventions
- Shubh's branches: `feat/shubh-<short-topic>` or `fix/shubh-<short-topic>`
- Parth's branches: `feat/parth-<short-topic>` or `fix/parth-<short-topic>`
- Shared docs/config branches: `docs/<short-topic>` or `chore/<short-topic>`

### Golden Rules
1. **Always pull `dev` before starting a new branch:**
   ```powershell
   git checkout dev
   git pull origin dev
   git checkout -b feat/shubh-my-task
   ```
2. **Always target `base: dev` on GitHub Pull Requests** (never `main`).
3. **Never edit files outside your owned folders** (`src/backend/` for Shubh; `src/extension/`, `src/web/`, `test-data/` for Parth) unless explicitly agreed in a contract PR.
4. **Run automated checks before pushing** and confirm `git status` contains zero `.env`, `*.db`, or secret files.

---

## 3. April/May Final Release Checklist (`dev` -> `main`)

When all features, optimizations, and polish are complete for the April/May final presentation, follow this exact 4-step release procedure:

1. **Verify `dev` is 100% green:**
   - Run backend lint and tests (`uv run ruff check`, `uv run pytest -v` inside `src/backend/`).
   - Run web build and tests (`npm run build`, `npm run lint`, `npm run test:auth`, `npm run test:vault` inside `src/web/`).
   - Run extension checks and build (`npm run check`, `npm run build`, `npm run test:contract`, `npm run test:engine`, `npm run test:bridge` inside `src/extension/`).
   - Verify Career Engine tests pass (`npm test` inside `hireloop-career-engine`).
2. **Temporarily unlock `main`:**
   - Repository admin (`@unpaid-npc`) temporarily relaxes the read-only lock on `main` for the release PR.
3. **Open and merge the Release Pull Request (`dev` -> `main`):**
   - Create a PR with `base: main` <- `compare: dev`, reviewed and approved by both Parth and Shubh.
   - Merge cleanly (no force pushes).
4. **Tag & re-lock `main`:**
   - Tag the release commit as `v1.0.0` (and optionally refresh `parth-part` / `shubh-part` read-only showcase snapshots if needed for grading/demo).
   - Re-lock `main` immediately after the release merge.
