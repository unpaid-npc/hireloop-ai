# Security, Privacy & Repo Hygiene Rules

This document defines the mandatory security controls, tenant isolation boundaries, autofill guardrails, Career Engine honesty gates, and repository hygiene rules across **`unpaid-npc/hireloop-ai`** and **`unpaid-npc/hireloop-career-engine`**.

---

## 1. Strict Tenant Isolation (Server-Derived `candidate_id`)

- **Zero Client Trust:** Every protected `/api/v1/*` route requires `Authorization: Bearer <token>`. The FastAPI backend cryptographically verifies the JWT and derives `candidate_id` strictly on the server — clients can never spoof or override `candidate_id` via request body, query params, or headers.
- **Scoped Database Queries:** All queries across documents, extracted facts, RAG chunks, learned Q&A memory, extension links, and application records filter strictly by `candidate_id == <authenticated_candidate_id>`.
- **404 Cross-Tenant Document Protection:** Raw file downloads (`GET /api/v1/documents/{document_id}/download`) query `WHERE document_id = :document_id AND candidate_id = :candidate_id`. Any cross-tenant access attempt returns **`404 Not Found`** (never `403`, preventing resource existence enumeration), enforces `Cache-Control: no-store`, and sanitizes `Content-Disposition` filenames.
- **Per-User Retrieval Only:** Uploaded Vault documents (`.pdf`, `.docx`, `.txt`, capped at 5 MB / 15 pages / 50,000 chars) are used strictly for that candidate's retrieval and are never used to train AI models. Deleting a document cascades immediately across raw bytes, extracted facts, and indexed RAG chunks.

---

## 2. 2-Minute Nonce Extension Linking & Origin Allowlist

- **Exact Origin Allowlist:** `webBridge.js` and `background.js` validate exact allowed origins (`http://127.0.0.1:5174`, `http://localhost:5174`, or explicitly configured `https://` origins). Lookalike domains, `null` origins, and wildcard `'*'` `postMessage` targets are rejected.
- **Cryptographic Nonce Handshake:** Extension detection uses a fresh cryptographic nonce `PING`/`PONG` rather than exposing global `window` properties.
- **2-Minute Single-Use Pairing Code:**
  1. Authenticated web workspace calls `POST /api/v1/auth/extension-link/start` to mint a single-use `hl_link_...` code that expires in **2 minutes (`120s`)**.
  2. Only the short-lived pairing code crosses `window.postMessage` to the extension.
  3. `background.js` exchanges the code privately with FastAPI (`POST /api/v1/auth/extension-link/exchange`), stores the scoped `extension_token` in `chrome.storage.local`, and strips all token fields before replying to the web page.

---

## 3. Five Deterministic Autofill Guardrails

Enforced server-side in `src/backend/app/services/guardrails.py` and mirrored client-side in `src/extension/`:

1. **Evidence ID Verification Gate:** Every Tier 3 LLM suggestion must cite a verified `supporting_evidence_id` from the candidate's retrieved Vault/resume context. Unverified or hallucinated citations are rejected and downgraded to `NEEDS_USER_INPUT`.
2. **Deterministic Confidence Tiers:**
   - `>= 0.80` -> `AUTO_FILL` (Green badge)
   - `0.50 – 0.79` -> `GHOST_TEXT` (Blue badge, requires explicit user confirmation)
   - `< 0.50` or empty -> `NEEDS_USER_INPUT` (Amber badge, field left empty)
3. **DOM Sanitization & Prompt-Injection Defense:** Strips HTML tags, invisible/zero-width Unicode directional characters, and control characters; caps field labels, section headers, and option lists before any text reaches an LLM prompt.
4. **Sensitive, Password, OTP, Payment, Legal & EEO Hard-Blocks:** Hard-blocks text autofill and learned-memory persistence on `password`/`file` inputs and any field matching credentials (`password`, `passcode`, `otp`, `2fa`, `mfa`, `pin`), legal/attestations (`i certify`, `e-signature`, `perjury`, `non-compete`, `criminal history`, `background check consent`), payment/financial (`credit/debit card`, `cvv`, `bank account`, `routing`, `iban`, `ifsc`), government IDs (`ssn`, `passport`, `aadhaar`, `pan`, `driver's license`), or EEO demographics (`race`, `ethnicity`, `gender`, `veteran`, `disability`).
5. **Strict Human-in-the-Loop (Never Auto-Submits or Bypasses CAPTCHAs):** Autofill is 100% user-initiated, never clicks `Submit` / `Apply` / `Next`, never silently learns unconfirmed edits, and never attempts to bypass CAPTCHAs, anti-bot interstitials, or login walls (pausing cleanly with a transparent manual fallback banner).

---

## 4. Career Engine Honesty Guard (`422 FACT_CHECK_BLOCKED`)

- **Internal-Only Loopback Boundary:** Career Engine (`:8001`) binds strictly to `127.0.0.1:8001` and accepts requests only from FastAPI (`:8002`) carrying a valid `X-Internal-Api-Key`.
- **Mandatory Zero-Fabrication Gate:** Every tailored resume request passes through `verify-cv-facts.mjs` before Playwright Chromium renders a PDF.
- **Anti-Bypass & Hard Block:** Any request attempting to pass `skip_fact_check` is rejected with `400 VALIDATION_ERROR`. If any employer, role, date, skill, or metric cannot be verified against the candidate's source facts, the Career Engine aborts rendering and returns **`422 FACT_CHECK_BLOCKED`** with structured mismatch details and **zero PDF bytes**.

---

## 5. Zero-Secret & Zero-DB Commit Policy

Never commit, push, or package any of the following into Git:
- Environment files containing real secrets: `.env`, `.env.local`, `.env.*` (only secret-free `.env.example` templates with placeholder values may be committed).
- Local database files: `*.db`, `*.sqlite`, `*.sqlite3`.
- Private keys, tokens, or credentials: `GEMINI_API_KEY`, `JWT_SECRET`, `CAREER_OPS_INTERNAL_API_KEY`, `GOOGLE_CLIENT_SECRET`, `GITHUB_CLIENT_SECRET`, `SMTP_PASSWORD`, `*.pem`.
- Local build/debug artifacts: `.venv/`, `node_modules/`, `dist/`, `.output/`, `_debug/`, `*.zip`, `*.mp4`.
- **Synthetic Data Only:** Use 100% synthetic resumes and candidate profiles for automated tests, fixtures, and demos.

If a secret is ever accidentally committed, revoke and rotate it immediately at the provider and coordinate with `@unpaid-npc` to scrub Git history.
