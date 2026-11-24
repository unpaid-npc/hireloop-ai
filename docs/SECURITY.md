# HireLoop AI Security Policy, Privacy Controls & Secret Hygiene

This document defines mandatory security, privacy, and ethical automation rules for all contributors working on HireLoop AI (`src/web`, `src/extension`, `src/backend`, `docs`, and `test-data`).

---

## 1. Zero Secrets in Git or Client Bundles

- **Never commit secrets to Git.** This includes `.env` files, `.env.local`, LLM API keys, JWT signing secrets, SMTP passwords, OAuth client secrets (`GOOGLE_CLIENT_SECRET`, `GITHUB_CLIENT_SECRET`), database URLs with real credentials, Redis passwords, and `.pem` private keys.
- Only `.env.example` template files with non-functional dummy placeholders may be committed to version control.
- **Never place API keys or backend secrets in client bundles** (`src/web/` or `src/extension/`).
  - Anything bundled by Vite/WXT (including `VITE_*` variables) is embedded into client-side JavaScript and readable by anyone inspecting the web bundle or extension package.
  - `src/extension/.env` and `src/web/.env.local` may contain only non-sensitive configuration such as `VITE_API_BASE_URL` and `VITE_API_MODE`.
- **All secrets belong exclusively in untracked `src/backend/.env`** (or secure server environment variables in deployment). All LLM, SMTP, OAuth token-exchange, and embedding requests must flow through `src/backend`.

---

## 2. Synthetic Data Only During Testing & Free-Tier AI Usage

- Use **only synthetic candidate resumes and synthetic personal details** (e.g., `cand_01_aarav` / Aarav Sharma, Meera Patel, Rohan Verma, and fixtures under `test-data/`) during local development, QA testing, demos, and free-tier AI API usage.
- Free-tier AI provider endpoints may retain or review prompts under provider terms; **never** upload real resumes, real phone numbers, real home addresses, government IDs, or real applicant credentials during testing.
- Never transmit or store excluded sensitive form categories (passwords, OTPs/2FA codes, legal attestations/signatures, government/financial IDs, or EEO demographic responses) in logs, analytics, `candidate_facts`, or `/api/v1/learn-edits`.

---

## 3. Immediate Key Rotation Runbook

If an API key (such as `GEMINI_API_KEY`), SMTP credential, OAuth client secret, or `JWT_SECRET_KEY` is ever exposed—even briefly in a commit, PR, screenshot, or log—treat it as **permanently compromised** and execute these steps immediately:

1. **Revoke the exposed credential at the provider** (Google AI Studio, SMTP provider, Google Cloud Console, or GitHub OAuth Apps) and rotate `JWT_SECRET_KEY` / database passwords if exposed alongside it.
2. **Generate a replacement secret** with minimum required scope/quota.
3. **Update local untracked `src/backend/.env`** and restart the backend server to verify `GET /health` and authenticated requests succeed.
4. **Scrub Git history if ever committed:** coordinate with repository admin (**Parth**) to rewrite history via `git filter-repo` (or BFG Repo-Cleaner), force-push cleaned branches, prune unreachable objects (`git gc --prune=now`), and notify teammates to re-clone or hard-reset.
5. **Audit & verify:** run `git status --ignored` to verify `.env` / `.env.local` remain ignored by `.gitignore` and review provider usage logs.

---

## 4. Account & SMTP OTP Security (OpenAPI `v1.1.0`)

- **Password Policy & Hashing:** Minimum 10 characters with mixed letter and number (`validatePasswordStrength`); server-side hashing MUST use **Argon2id** (or `bcrypt` cost ≥ 12). Plaintext passwords are never logged or stored.
- **Hashed 6-Digit Email OTPs:**
  - Server stores only a cryptographic hash (`email_otp_codes.otp_hash`) with **10-minute expiry (`600s`)**, single-use consumption (`consumed_at`), **5-attempt lockout returning HTTP `429 rate_limit_exceeded`**, and a **30-second resend cooldown (`429`)**.
  - **Console Fallback Rule:** When `SMTP_MODE=console` is active in local `$0` development, the backend prints the 6-digit OTP **strictly to local server terminal stdout** and **MUST NEVER return raw OTP codes inside HTTP responses**. (The web frontend's offline `Contract Mock v1.1` mode explicitly flags its simulated console OTP banner as local-dev mock mode only.)
- **Generic Login Errors:** Failed email/password logins return a generic `401` (`"Invalid email or password."`) to prevent account enumeration.
- **Social OAuth Hygiene (Google & GitHub):**
  - Unconfigured OAuth providers MUST return HTTP `503 provider_not_configured` (never HTTP `500` and never fabricated logins).
  - Live OAuth flows validate short-lived CSRF `state` (and PKCE verifier for Google) server-side. On callback, the web client (`src/web/src/context/AuthContext.jsx`) immediately strips `?oauth_provider=...&code=...&state=...` from the URL bar via `window.history.replaceState`.

---

## 5. Origin-Checked & Nonce-Verified Extension Bridge (`webBridge.js`)

- **Exact Origin Allowlisting:** `src/extension/utils/webBridgeProtocol.js` permits ONLY exact matches against `http://127.0.0.1:5173`, `http://localhost:5173`, or a user-configured `https://` / loopback `landingPageUrl`. Arbitrary sites, lookalike domains (`http://127.0.0.1:5173.evil.com`), userinfo tricks (`@`), and `null` origins are rejected in **both** `webBridge.js` (`event.origin`) and `background.js` (`sender.url`) as defense-in-depth.
- **No Wildcard `postMessage` & No Static Globals:** Both `extensionBridge.js` (`src/web/`) and `webBridge.js` (`src/extension/`) pass an explicit `targetOrigin` (`window.location.origin` / `event.origin`) to `window.postMessage` — never `'*'`. No static `window` flag is exposed; detection requires a live cryptographic nonce (`PING` → `PONG`) verified by `background.js`.
- **Token Isolation (`extension_token` Never Crosses to Web):**
  - The web app mints a short-lived (120s), single-use `hl_link_...` code and passes only the code across the bridge.
  - `background.js` exchanges the code via `apiClient.js`, saves the scoped `extension_token` privately inside `chrome.storage.local`, and filters the bridge response through `sanitizeLinkResponseForWeb()` — strictly stripping `extension_token`, `access_token`, `bearerToken`, and `auth_token` before posting back to the landing page.
- **3-Gate Verification Before Vault Access:** The Personal Document Vault (`DocumentVaultSection.jsx`) keeps upload and management controls absent from the DOM until (1) the user is authenticated, (2) the extension answers a fresh nonce `PING`, and (3) link status (`linked === true`) is verified.

---

## 6. Personal Document Vault Privacy

- **Strict Upload Allowlist & Caps:** Only `.pdf`, `.docx`, and `.txt` files are accepted (`415` otherwise), capped at **5 MB (`5,242,880` bytes)** (`413` otherwise) and **15 pages / 50,000 extracted characters**.
- **Mandatory Explicit User Review:** Every extracted fact initializes as `approval_status = "pending_review"` and is **never** sent to career-page autofill until explicitly approved by the user (`GET /api/v1/facts` returns strictly `approved` rows).
- **Per-User Retrieval Only — Zero AI Model Training:** Uploaded documents and approved personal facts are tenant-isolated by server-derived `candidate_id` and used **strictly for per-user information retrieval** during form filling. They are never shared across users and **never used to train AI models**.
- **Cascading Deletion:** Deleting a document (`DELETE /api/v1/documents/{document_id}`) immediately cascades and deletes all associated `candidate_facts` and indexed chunks; users may also delete any individual fact (`DELETE /api/v1/facts/{fact_id}`) or revoke extension access (`DELETE /api/v1/auth/extension-link`) at any time.

---

## 7. Ethical Automation Boundary & Guardrails #4–#5

- **100% User-Initiated Only:** HireLoop AI never fills forms automatically on page load without an explicit click on **Autofill Page** or **Auto-Fill**.
- **Never Clicks Submit:** Neither `reactSafeFiller.js`, `repeaterHandler.js`, nor `content.js` ever clicks `Submit`, `Apply Now`, or multi-step `Next` buttons.
- **Never Bypasses Security Gates:** `pageGuard.js` detects anti-bot interstitials (Cloudflare Turnstile, PerimeterX, DataDome), standalone CAPTCHAs, login walls, and cross-origin embedded iframes — pausing cleanly and surfacing a transparent limitation notice plus a **Manual Fallback** one-click copy list instead of attempting any bypass.
- **Hard-Blocked Categories (Guardrail #4) & Zero Unsafe HTML:** Passwords, OTPs/2FA codes, legal/perjury attestations, e-signatures, government/financial IDs, and EEO demographics are hard-blocked client-side and server-side. Extension UI overlays and the Review Drawer are constructed exclusively via `document.createElement` and `textContent` (zero raw HTML injection).
