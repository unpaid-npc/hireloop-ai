# HireLoop AI Security Policy & Secret Hygiene

This document defines mandatory security rules for all contributors working on HireLoop AI (`src/web`, `src/extension`, `src/backend`, `docs`, and `test-data`).

---

## 1. Zero Secrets in Git or Client Bundles

- **Never commit secrets to Git.** This includes `.env` files, LLM API keys, JWT signing secrets, database URLs with real credentials, Redis passwords, OAuth client secrets, and `.pem` private keys.
- Only `.env.example` template files with non-functional dummy placeholders may be committed to version control.
- **Never place API keys or backend secrets in client bundles** (`src/web/` or `src/extension/`).
  - Anything bundled by Vite/WXT (including `VITE_*` variables) is embedded into client-side JavaScript and can be extracted by anyone inspecting the web app or Chrome extension package.
  - `src/extension/.env` may contain only non-sensitive client configuration such as `VITE_API_BASE_URL`.
- **AI API keys belong exclusively in `src/backend/.env`** (untracked locally or injected via secure server environment variables in deployment). All LLM and embedding requests must flow through `src/backend`.

---

## 2. Synthetic Data Only During Testing & Free-Tier AI Usage

- Use **only synthetic candidate resumes and synthetic personal details** (e.g., `cand_01_aarav` and test fixtures under `test-data/`) during local development, QA testing, demos, and any free-tier AI API usage.
- Free-tier AI provider endpoints may retain or review prompts under provider terms; **never** upload real resumes, real phone numbers, real home addresses, government IDs, or real applicant credentials to local dev or free-tier models.
- Never transmit or store excluded sensitive form categories (passwords, OTPs/2FA codes, legal attestations/signatures, or EEO demographic responses) in logs, analytics, or `/api/v1/learn-edits`.

---

## 3. Immediate Key Rotation Runbook

If an API key (such as `GEMINI_API_KEY`) or other secret is ever exposed—even briefly in a commit, PR, screenshot, or log—treat it as **permanently compromised** and execute these steps immediately:

1. **Revoke the exposed key in Google AI Studio**
   - Sign in to [Google AI Studio](https://aistudio.google.com/), open **API Keys**, locate the exposed key, and immediately **delete/revoke** it.
   - If other secrets (such as `JWT_SECRET` or database credentials) were exposed alongside it, rotate those immediately as well.
2. **Generate a replacement key**
   - Create a fresh API key in Google AI Studio with the minimum required scope/quota.
3. **Update your local `src/backend/.env`**
   - Replace `GEMINI_API_KEY` (and any other rotated secrets) in your local, untracked `src/backend/.env`.
   - Restart the local backend server and verify `GET /health` and authenticated requests succeed with the new key.
4. **Scrub Git history if the secret was ever committed**
   - A follow-up commit that deletes the secret is **not** sufficient because the secret remains readable in Git commit history.
   - Coordinate with the GitHub repository admin (**Parth**) to rewrite history using `git filter-repo` (or BFG Repo-Cleaner), remove the secret from all commits/tags, force-push cleaned branches, and prune unreachable objects (`git gc --prune=now`).
   - Notify all teammates to re-clone or hard-reset their local branches so old commits containing the secret are not pushed back.
5. **Audit & verify**
   - Run `git status --ignored` to confirm `.env` files remain ignored by `.gitignore`.
   - Check Google AI Studio usage/quota logs for any unexpected traffic before revocation.
