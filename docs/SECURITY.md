# Security, Privacy & Repository Hygiene

This specification defines the mandatory security boundaries, tenant-isolation rules, deterministic autofill & Document Vault guardrails, Career Engine Honesty Guard, ethical non-bypass principles, and secret-hygiene controls across **`unpaid-npc/hireloop-ai`** and **`unpaid-npc/hireloop-career-engine`**.

---

## 1. Server-Derived Tenant Isolation (`candidate_id`)

- **Zero Client Trust:** Every protected `/api/v1/*` endpoint requires `Authorization: Bearer <token>`. `app/core/auth.py` verifies the HS256 JWT (checking revocation state and `sub`/`exp` claims; permitting `dev-token-<id>` exclusively when `APP_ENV=development`) and derives `candidate_id` strictly server-side. Clients cannot spoof or override `candidate_id` via request bodies, query strings, or headers.
- **Tenant-Scoped Queries:** Every SQL query across profiles, Document Vault files, extracted candidate facts, `ResumeSemanticChunk` RAG vectors, `LearnedQA` memory, extension links, and `/api/v1/phase-b/applications*` filters by `candidate_id == <authenticated_candidate_id>`.
- **Anti-Enumeration `404` Protection:** Cross-tenant lookups on resource-by-ID routes (`GET /api/v1/documents/{document_id}/download`, `/facts`, `PATCH /facts`, `POST /re-extract`, `DELETE /api/v1/documents/{document_id}`, `DELETE /api/v1/facts/{fact_id}`, and `/api/v1/phase-b/applications/{application_id}`) return **`404 Not Found`** (never `403`). Raw downloads enforce `Cache-Control: no-store` and sanitize `Content-Disposition` filenames.
- **Scoped Per-User Retrieval & Cascading Deletion:** Vault uploads (`.pdf`, `.docx`, `.txt`, capped at `5 MB` and `50,000` extracted characters) are used strictly for that candidate's retrieval and never for model training. Deleting a Vault document immediately removes its raw `file_bytes`, candidate facts, and `vault_<category>` RAG chunks.

---

## 2. 2-Minute Nonce Extension Pairing & Origin Allowlist

- **Strict Origin Allowlist:** `webBridge.js` and `background.js` accept messages only from exact allowlisted origins (`http://127.0.0.1:5174`, `http://localhost:5174`, or explicitly configured `https://` origins), rejecting lookalike domains, `null` origins, and wildcard `'*'` `postMessage` targets.
- **Cryptographic Nonce Handshake:** Extension discovery uses a per-request cryptographic nonce `PING`/`PONG` without polluting `window` globals.
- **Single-Use 2-Minute Link Code:**
  1. Authenticated web session calls `POST /api/v1/auth/extension-link/start` to issue a single-use `hl_link_...` code expiring in **`120s` (2 minutes)**.
  2. Only the short-lived `hl_link_...` code traverses `window.postMessage`.
  3. `background.js` exchanges the code privately via `POST /api/v1/auth/extension-link/exchange`, stores the scoped `extension_token` inside `chrome.storage.local` (and SHA-256 hash in `ExtensionLink`), and strips token material before acknowledging the web page. Revocation (`DELETE /api/v1/auth/extension-link`) immediately invalidates the token hash in `RevokedToken`.

---

## 3. Deterministic Autofill & Document Vault Guardrails

Enforced server-side in `src/backend/app/services/guardrails.py` and `src/backend/app/services/vault_extractor.py`, and mirrored client-side in `src/extension/`:

1. **Evidence ID Verification Gate:** Every Tier 3 LLM suggestion must cite a verified `supporting_evidence_id` present in that field's retrieved Vault/resume context. Uncited or hallucinated IDs are downgraded to `NEEDS_USER_INPUT`.
2. **Deterministic Confidence Tiers:**
   - `>= 0.80` -> `AUTO_FILL` (Green badge)
   - `0.50 – 0.79` -> `GHOST_TEXT` (Blue badge — requires explicit user confirmation)
   - `< 0.50` or empty -> `NEEDS_USER_INPUT` (Amber badge — field left untouched)
3. **DOM Sanitization & Prompt-Injection Defense:** Strips HTML tags, zero-width/directional Unicode characters, and control characters, and enforces strict length caps on labels, section headers, and option lists before LLM prompt assembly.
4. **Sensitive Field & `SENSITIVE_FACT_REGEX` Hard-Blocks:**
   - Autofill and `POST /api/v1/learn-edits` hard-block `password`/`file` text injection and any field matching credentials (`password`, `passcode`, `otp`, `2fa`, `mfa`, `pin`), legal attestations (`i certify`, `e-signature`, `perjury`, `non-compete`, `criminal history`, `background check consent`), financial/payment data (`credit/debit card`, `cvv`, `cvc`, `bank account`, `routing`, `iban`, `ifsc`), government IDs (`ssn`, `social security`, `passport`, `aadhaar`, `pan`, `driver's license`), or EEO demographics (`race`, `ethnicity`, `gender`, `veteran`, `disability`).
   - Document Vault extraction (`SENSITIVE_FACT_REGEX` + `is_blocked_legal_or_sensitive`) filters out sensitive credentials, payment numbers, SSNs, Aadhaar, PAN, and passport numbers before storing `CandidateFact` rows, and requires explicit human approval (`approval_status == "approved"`) before any extracted fact enters autofill.
5. **Strict Human-in-the-Loop & Ethical Non-Bypass:**
   - Autofill is **100% user-initiated**, never clicks `Submit` / `Apply` / `Next`, and only learns edits when the user explicitly clicks **`Save to Memory`**.
   - Never bypasses, solves, or circumvents CAPTCHAs, anti-bot challenges, proof-of-work gates, or authentication/login walls — pausing cleanly with a transparent manual fallback notice.

---

## 4. Career Engine Boundary & Honesty Guard (`422 FACT_CHECK_BLOCKED`)

- **Loopback Internal-Only Service:** Career Engine binds strictly to `127.0.0.1:8001`, is never called directly from browser or extension contexts, and verifies `X-Internal-Api-Key` from FastAPI (`:8002`) via constant-time `crypto.timingSafeEqual`.
- **Mandatory Zero-Fabrication Honesty Guard:**
  - FastAPI (`POST /api/v1/phase-b/resumes/tailor`) rejects any payload or `render_options` containing `skip_fact_check` with `400 VALIDATION_ERROR`.
  - Career Engine runs `verify-cv-facts.mjs` on every tailored resume before invoking Playwright Chromium. Any employer, role, date, skill, or metric unsupported by the candidate's source facts triggers **`422 FACT_CHECK_BLOCKED`** with structured mismatch details and **zero PDF bytes** emitted.

---

## 5. Zero-Secret & Zero-Database Commit Hygiene

Never stage, commit, push, or bundle any of the following:
- Local environment files: `.env`, `.env.local`, `.env.*` (only placeholder-only `.env.example` templates are permitted).
- Local database files: `*.db`, `*.sqlite`, `*.sqlite3`.
- Secrets, keys, or tokens: `GEMINI_API_KEY`, `JWT_SECRET`, `CAREER_OPS_INTERNAL_API_KEY`, `INTERNAL_API_KEY`, `GOOGLE_CLIENT_SECRET`, `GITHUB_CLIENT_SECRET`, `SMTP_PASSWORD`, `*.pem`.
- Build/runtime artifacts or real PII: `.venv/`, `node_modules/`, `dist/`, `.output/`, `_debug/`, `*.zip`, `*.mp4`, or real personal identity documents (use 100% synthetic test fixtures).

If a credential is ever exposed, revoke and rotate it immediately at the provider and coordinate history scrubbing with `@unpaid-npc`.
