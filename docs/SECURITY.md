# HireLoop AI — Phase B Security, Privacy & Guardrails Architecture

This document defines the mandatory security architecture, tenant isolation guarantees, privacy controls, AI guardrails, and repository hygiene rules across both **`unpaid-npc/hireloop-ai`** (`src/extension/`, `src/web/`, `src/backend/`, `docs/`, `test-data/`) and **`unpaid-npc/hireloop-career-engine`**.

---

## 1. Identity, OAuth 2.0 & Strict Tenant Isolation

### 1.1 Server-Derived `candidate_id` (Zero Client Trust)
- Every protected route under `/api/v1/*` requires `Authorization: Bearer <token>`.
- `get_current_candidate_id` (`src/backend/app/core/auth.py`) cryptographically verifies the signed JWT (or dev token in local development) and derives `candidate_id` **exclusively on the server**.
- Clients can never override or spoof `candidate_id` via request payloads, headers, or query parameters. Missing, malformed, or expired tokens return `401 Unauthorized`.

### 1.2 Cross-Tenant Enforcement (Including Document `/download`)
- Every database query across `CandidateDocument`, `CandidateFact`, `ResumeChunk`, `LearnedQA`, `ExtensionLink`, and `ApplicationRecord` filters strictly by `candidate_id == <authenticated_candidate_id>`.
- **Raw Document Download (`GET /api/v1/documents/{document_id}/download`):**
  - Queries `WHERE document_id == :document_id AND candidate_id == :candidate_id`.
  - Any cross-tenant request returns **`404 not_found`** (never `403` and never leaks whether a `document_id` exists for another user).
  - Responses enforce `Cache-Control: no-store` and sanitize `Content-Disposition` filenames against header injection (`["\\\r\n]`).

### 1.3 Account Auth, SMTP OTP & Google/GitHub OAuth 2.0
- **Password Policy & Hashing:** Minimum 10 characters with mixed letter and number; server-side password hashing never stores or logs plaintext passwords. Failed email/password logins return a generic `401` to prevent account enumeration.
- **Hashed 6-Digit SMTP OTPs:** Stored only as cryptographic hashes with **10-minute (`600s`) TTL**, single-use consumption, **5-attempt lockout (`429 rate_limit_exceeded`)**, and a **30-second resend cooldown (`429`)**. In local dev fallback mode, OTPs print **strictly to local server stdout** and are never returned inside HTTP JSON responses.
- **Google & GitHub OAuth 2.0:**
  - Server validates short-lived CSRF `state` on `/api/v1/auth/oauth/{provider}/callback` and `/exchange`.
  - Unconfigured OAuth providers return HTTP **`503 provider_not_configured`** (never `500` and never fabricated sessions).
  - On callback, `src/web/src/context/AuthContext.jsx` immediately strips `?oauth_provider=...&code=...&state=...` from the browser URL via `window.history.replaceState`.

---

## 2. 2-Minute Nonce Extension Linking & Origin Allowlist (`webBridge.js`)

### 2.1 Exact Origin Allowlisting (Defense-in-Depth)
- `src/extension/entrypoints/webBridge.js` and `src/extension/utils/webBridgeProtocol.js` enforce exact origin matching (`http://127.0.0.1:5174`, `http://localhost:5174`, `http://127.0.0.1:5173`, `http://localhost:5173`, or an explicitly configured `https://` / loopback origin).
- Lookalike domains (e.g., `http://127.0.0.1:5174.evil.com`), userinfo tricks (`@`), insecure remote `http://`, and `null` origins are rejected in **both** `webBridge.js` (`event.origin`) and `background.js` (`sender.url`).
- Neither `extensionBridge.js` nor `webBridge.js` ever uses wildcard `'*'` as `targetOrigin` in `window.postMessage`.

### 2.2 Cryptographic Nonce Handshake & 2-Minute Single-Use Pairing Code
- No static global `window` property is exposed for extension detection; the web workspace sends a fresh cryptographic nonce `PING` (`8–128` chars) and verifies the matching `PONG` from `background.js`.
- **Token Isolation (`extension_token` Never Touches the Web DOM):**
  1. Authenticated web workspace calls `POST /api/v1/auth/extension-link/start` to mint a single-use `hl_link_...` code with a **2-minute (`120s`) expiry**.
  2. Only the short-lived `hl_link_...` code crosses `window.postMessage` to `webBridge.js`.
  3. `background.js` privately calls `POST /api/v1/auth/extension-link/exchange` via `utils/apiClient.js`, saves the scoped `extension_token` inside `chrome.storage.local`, and strips all token fields (`extension_token`, `access_token`, `bearerToken`, `auth_token`) via `sanitizeLinkResponseForWeb()` before replying to the page.
- **3-Gate Vault Access:** `DocumentVaultSection.jsx` keeps vault upload and management controls locked until (1) user is authenticated, (2) extension responds to a fresh nonce `PING`, and (3) backend link status (`GET /api/v1/auth/extension-link/status`) returns `linked === true`.

---

## 3. Document Vault-Only Source of Truth & Privacy Controls

### 3.1 Zero Login-Account Name Pollution & Zero Silent Cross-Site Leakage
- **Document Vault Only Source of Truth:** Autofill identity values (such as `full_name`, `email`, `phone_number`, education, and work history) come strictly from the candidate's uploaded Vault documents and explicitly approved `candidate_facts` — **never** polluted by OAuth/login account display names or unverified signup metadata.
- **Vault-Only Mode (`use_learned_qa: false`):** When Vault-Only mode is enabled, `POST /api/v1/map-fields` passes `use_learned_qa: false`, completely bypassing Tier 2 learned Q&A memory so answers from one employer portal cannot silently leak onto another portal.
- **Hard Memory Wipe:** Candidates can clear all Tier 2 learned Q&A entries at any time via `DELETE /api/v1/learned-memory` (`{ deleted_count, cleared: true }`).
- **Per-User Retrieval Only — Zero AI Model Training:** Uploaded documents, raw file bytes, and approved facts are tenant-isolated and used solely for per-user retrieval. Deleting a document (`DELETE /api/v1/documents/{document_id}`) immediately cascades and deletes all associated `candidate_facts`, raw bytes, and indexed RAG chunks.

### 3.2 Upload Caps & `SENSITIVE_FACT_REGEX` Extraction Blocking
- **Strict Allowlist & Limits:** Only `.pdf`, `.docx`, and `.txt` files are accepted (`415` otherwise), capped at **5 MB (`5,242,880` bytes)** (`413` otherwise) and **15 pages / 50,000 extracted characters**.
- **Mandatory Review Gate:** Every newly extracted fact initializes as `approval_status = "pending_review"` and is excluded from `GET /api/v1/facts` and autofill until explicitly approved by the user.
- **`SENSITIVE_FACT_REGEX` (`src/backend/app/services/vault_extractor.py`):** During document fact extraction and `/re-extract`, any candidate key/value matching sensitive credential or financial/government-ID patterns (`password`, `passcode`, `otp`, `one-time`, `ssn`, `social security`, `bank account`, `routing number`, `cvv`, `cvc`, `secret key`, `pin number`, `credit card`, `debit card`, `card number`, `aadhaar`/`aadhar`, `pan number/card`, `passport number`) is **hard-dropped before persistence** and never stored as a fact.

---

## 4. Deterministic AI Guardrails (#1–#5) & Ethical Automation Boundary

Enforced server-side in `src/backend/app/services/guardrails.py` and mirrored client-side in `src/extension/utils/pageGuard.js`, `domDistiller.js`, and `reactSafeFiller.js`:

| Guardrail | Enforcement Point | Exact Security / Accuracy Rule |
| :--- | :--- | :--- |
| **Guardrail #1 — Zero-Hallucination Evidence Verification** | `is_valid_evidence_id()` | Every Tier 3 LLM suggestion MUST cite a verified `supporting_evidence_id` present in the candidate's retrieved Vault/resume context. Unverified citations are rejected and downgraded to `NEEDS_USER_INPUT`. |
| **Guardrail #2 — Confidence Threshold Gating** | `gate_confidence()` | Strict deterministic bands: `>= 0.80` → `AUTO_FILL`, `0.50 – 0.79` → `GHOST_TEXT` (explicit user acceptance required), `< 0.50` or empty → `NEEDS_USER_INPUT` (field left empty). |
| **Guardrail #3 — Option & Type Integrity** | `enforce_option_and_type()` | Enforces allowed `select`/`radio`/`combobox` option lists (including boolean synonyms and numeric ranges), normalizes `number` and `date` formats, and caps values at `500` characters (`MAX_VALUE_LENGTH`). |
| **Guardrail #4 — Expanded Sensitive, Payment, Gov-ID & EEO Hard-Block** | `is_blocked_legal_or_sensitive()` (`LEGAL_AND_SENSITIVE_PATTERN`) | Hard-blocks `password` and `file` field types for text fill, plus regex-matched fields for: **credentials/auth** (`password`, `passcode`, `otp`, `2fa`, `mfa`, `captcha`, `pin`), **legal/attestations** (`i certify`, `e-signature`, `perjury`, `non-compete`, `criminal history`, `felony`, `background check consent`, `terms`, `privacy policy`, `attestation`), **payment/financial** (`card`, `credit`, `debit`, `cardholder`, `cvv`, `cvc`, `csc`, `expiration/expiry`, `valid thru`, `issuing bank`, `bank/checking/savings account`, `routing`, `iban`, `swift`, `ifsc`, `sort code`), **government IDs** (`ssn`, `social security`, `passport`, `driver's license`, `government/national/tax id`, `aadhaar`/`aadhar`, `pan`), and **EEO demographics** (`race`, `ethnicity`, `sex`, `gender`, `veteran`, `disability`). Blocked fields are never auto-filled and never persisted by `POST /api/v1/learn-edits`. |
| **Guardrail #5 — DOM Sanitization & Prompt-Injection Defense** | `sanitize_dom_text()` & `sanitize_field_descriptor()` | Strips HTML tags, invisible Unicode directional/zero-width characters (`\u200B-\u200F`, `\u202A-\u202E`, `\u2060-\u206F`, `\uFEFF`), and control characters; caps `label_text` (`300` chars), `section_header` (`120` chars), `automation_id` (`120` chars), and `options` (`25` max × `120` chars). |

### Ethical Automation & Non-Bypass Guarantees
- **100% User-Initiated:** Never autofills on page load without an explicit click on **Autofill Page**.
- **Never Clicks Submit:** Neither `reactSafeFiller.js`, `repeaterHandler.js`, nor `content.js` ever clicks `Submit`, `Apply Now`, or multi-step `Next` buttons.
- **Zero Bypass of CAPTCHAs or Login Walls:** `pageGuard.js` detects anti-bot interstitials (Cloudflare Turnstile, PerimeterX, DataDome), CAPTCHAs, and login walls — pausing cleanly and surfacing a transparent limitation banner with a **Manual Fallback** one-click copy list instead of attempting any bypass.
- **Zero Unsafe HTML:** Extension overlays and the Review Drawer use exclusively `document.createElement` and `textContent` (zero `innerHTML`).

---

## 5. Career Engine Isolation & Honesty Guard (`422 FACT_CHECK_BLOCKED`)

### 5.1 Internal-Only Gateway Boundary
- Repo 2 (`hireloop-career-engine`, port `:8001`) binds strictly to loopback (`127.0.0.1:8001`) and is **never** directly callable from `src/web/` or `src/extension/`.
- All Career Engine traffic enters FastAPI (`:8002/api/v1/phase-b/*`), which enforces user JWT auth, per-candidate rate limits, and server-to-server `X-Internal-Api-Key` authentication via `app/services/career_ops_client.py`.
- `career_ops_client.py` logs only structured metadata (`request_id`, `method`, `path`, `status_code`, `elapsed_ms`, `error_code`) and **never** logs `X-Internal-Api-Key`, raw CV markdown, or candidate PII.

### 5.2 Mandatory Zero-Fabrication PDF Gate (`422 FACT_CHECK_BLOCKED`)
- Every resume tailoring request (`POST /api/v1/phase-b/resumes/tailor` → `POST /internal/resumes/tailor`) MUST pass `verify-cv-facts.mjs` before Playwright Chromium renders a PDF.
- **Anti-Bypass Enforcement:** FastAPI (`src/backend/app/routers/phase_b.py`) explicitly rejects any request containing `skip_fact_check` (top-level or inside `render_options`) with HTTP **`400 VALIDATION_ERROR`**.
- **Zero-Fabrication Block:** If `verify-cv-facts.mjs` detects any invented employer, title, date, skill, or unsupported metric, the Career Engine aborts rendering and returns HTTP **`422 FACT_CHECK_BLOCKED`** (with structured `invented` and `unsupported_facts` details), which FastAPI propagates verbatim — **zero PDF bytes are emitted**.

---

## 6. Strict Repository Hygiene & Key Rotation Runbook

### 6.1 Never Commit or Ship in Handoff ZIPs
The following files and artifacts MUST **never** be committed to Git, pushed in PRs, or packaged inside handoff `.zip` archives:
- Environment & secret files: `.env`, `.env.local`, `.env.*` (except secret-free `.env.example` with `replace_with_*` placeholders)
- Local databases: `*.db`, `*.sqlite`, `*.sqlite3` (e.g., `hireloop_dev.db`, `hireloop_phase_b.db`)
- Debug, design-reference, and media artifacts: `_debug/`, `_design-ref/`, `*.mp4`, `*.mov`, `*.zip`, screenshots containing real PII
- Build/dependency directories: `.venv/`, `__pycache__/`, `node_modules/`, `dist/`, `.output/`
- Credentials: `GEMINI_API_KEY`, `JWT_SECRET`, `CAREER_OPS_INTERNAL_API_KEY`, `GOOGLE_CLIENT_SECRET`, `GITHUB_CLIENT_SECRET`, `SMTP_PASSWORD`, database URLs with real passwords, `.pem` keys

### 6.2 Client Bundle Rule & Synthetic Test Data
- Never place API keys or backend secrets inside `src/web/` or `src/extension/` (`VITE_*` variables are embedded in readable client JS).
- Use **100% synthetic candidate profiles and resumes** during local dev, automated testing, and free-tier LLM calls.

### 6.3 Immediate Key Rotation Runbook
If any secret or API key is ever exposed in a commit, PR, log, or screenshot:
1. **Revoke immediately** at the provider (Google AI Studio, Google Cloud Console, GitHub OAuth Apps, SMTP provider) and rotate `JWT_SECRET` / `CAREER_OPS_INTERNAL_API_KEY`.
2. **Generate a replacement secret** with minimum required scope and update untracked local `.env` files.
3. **Scrub Git history** if ever committed (coordinate with `unpaid-npc` to run `git filter-repo`, force-push cleaned branches, and prune unreachable objects with `git gc --prune=now`).
4. **Verify hygiene** with `git status --ignored` before resuming work.
