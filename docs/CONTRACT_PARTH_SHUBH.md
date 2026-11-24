# Parth & Shubh Engineering Contract (v1.1)

This document is the shared technical agreement between **Parth Lalit (32% — Extension Lead, GitHub Admin & PR Gatekeeper)** and **Shubh Yadav (32% — Backend & AI Lead)**. Any breaking change to branding identifiers, folder ownership, or locked v1 API schemas requires mutual approval before merging to `dev`. For the full four-member `32% / 32% / 18% / 18%` allocation and live provenance ledger, see [docs/WORK_ALLOCATION_AND_STATUS.md](WORK_ALLOCATION_AND_STATUS.md).

> **Canonical Machine-Readable Contract:** [docs/openapi.yaml](openapi.yaml) (`OpenAPI 3.1.0`, `version: 1.1.0`) is the authoritative schema contract shared across `src/extension/`, `src/web/`, and `src/backend/`.  
> **Shubh v1.1 Handoff Pack:** Packaged externally as `shubh-backend-v2-handoff.zip` (containing `openapi.yaml`, `.env.example.v1.1`, `MIGRATION_V1_TO_V1_1.md`, `HANDOFF_SHUBH_V2.md`, `ANTIGRAVITY_PROMPT_FOR_SHUBH_V2.txt`, and stdlib-only live compatibility checker `verify_v1_1_contract.py`).

---

## Versioning & Backward Compatibility Policy (v1.0 -> v1.1)

- **Strictly Additive under `/api/v1/`:** Every v1.1 capability (SMTP OTP auth, OAuth discovery, backend-verified extension linking, multi-document `.pdf`/`.docx`/`.txt` personal vault, user-reviewed personal facts, and source/conflict attribution on `/api/v1/map-fields`) is purely additive and never alters or removes existing v1.0 request/response keys.
- **Capability Discovery & Graceful v1.0 Degradation:** Both `src/extension/` (via `utils/contractAdapter.js` + `utils/apiClient.js`, `VERIFIED_ON_DEV`) and `src/web/` (via `src/services/apiAdapter.js`, `VERIFIED_LOCALLY_MOCK` on `local/web-handoff`) MUST inspect `GET /health` (`api_contract_version` and `capabilities`) before invoking v1.1 features and MUST handle HTTP `404` / `501` responses on unimplemented v1.1 routes gracefully (returning `{ supported: false }` without breaking Tier 1 / Tier 2 / Tier 3 autofill on Shubh's v1.0 backend).
- **Live Contract Verification:** Once Shubh implements v1.1 on `src/backend/`, run `python verify_v1_1_contract.py --base-url http://127.0.0.1:8000` from `shubh-backend-v2-handoff.zip` to verify `/health`, `/api/v1/auth/providers`, unconfigured OAuth `503` handling, `401` protection on `/api/v1/documents` & `/api/v1/facts`, and invalid `hl_link_` rejection on `/api/v1/auth/extension-link/exchange`.
- **Per-User Retrieval Only (Zero Model Training):** Personal documents and user-approved facts are tenant-isolated by server-derived `candidate_id` and used strictly for per-user retrieval — never shared across candidates and never used for model training.

### Endpoint & Verification Status

| Route | Contract Version | Backend Status | Client Status (Extension / Web) | Notes |
| :--- | :---: | :--- | :--- | :--- |
| `GET /health` | v1.0 (+ v1.1 additive fields) | `VERIFIED_LOCALLY (Shubh v1.0)` | Ext `VERIFIED_ON_DEV` · Web `VERIFIED_LOCALLY_MOCK` | v1.1 adds optional `api_contract_version` & `capabilities` |
| `GET /api/v1/auth/me` | v1.0 | `VERIFIED_LOCALLY (Shubh v1.0)` | Ext `VERIFIED_ON_DEV` | Returns server-derived `candidate_id` & `auth_mode` |
| `POST /api/v1/profile/resume` | v1.0 | `VERIFIED_LOCALLY (Shubh v1.0)` | Ext `VERIFIED_ON_DEV` | 5 MB + `%PDF-` validation, Docling/`pypdf` parser |
| `GET /api/v1/profile/me` | v1.0 | `VERIFIED_LOCALLY (Shubh v1.0)` | Ext `VERIFIED_ON_DEV` | Persisted profile, work history, education, `chunks_count` |
| `DELETE /api/v1/profile/me` | v1.0 | `VERIFIED_LOCALLY (Shubh v1.0)` | Ext `VERIFIED_ON_DEV` | Cascading deletion of all candidate rows & vectors |
| `POST /api/v1/map-fields` | v1.0 (+ v1.1 additive fields) | `VERIFIED_LOCALLY (Shubh v1.0)` | Ext `VERIFIED_ON_DEV` (incl. v1.1 attribution/conflicts) | v1.1 adds optional `source_type`, `source_label`, `conflict_warning`, `alternatives` |
| `POST /api/v1/learn-edits` | v1.0 | `VERIFIED_LOCALLY (Shubh v1.0)` | Ext `VERIFIED_ON_DEV` | Confirmation-gated Node 5 ingestion (`saved_count`, `skipped_sensitive_count`) |
| `GET /api/v1/auth/providers` | v1.1 | `CONTRACT_SPECIFIED_PENDING_SHUBH_V1_1` | Web `VERIFIED_LOCALLY_MOCK` | Provider availability flags (`smtp_otp`, `smtp_dev_console_fallback`, `google_oauth`, `github_oauth`) |
| `POST /api/v1/auth/register`, `verify-otp`, `resend-otp`, `login`, `logout` | v1.1 | `CONTRACT_SPECIFIED_PENDING_SHUBH_V1_1` | Web `VERIFIED_LOCALLY_MOCK` (`test:auth` 5/5) | 6-digit hashed SMTP OTP, 5-attempt `429` lockout, 30s cooldown |
| `GET /api/v1/auth/oauth/{provider}/start`, `POST .../exchange` | v1.1 | `CONTRACT_SPECIFIED_PENDING_SHUBH_V1_1` | Web `VERIFIED_LOCALLY_MOCK` | Google & GitHub OAuth (HTTP `503 provider_not_configured` if unset) |
| `POST /api/v1/auth/extension-link/start`, `exchange`, `GET .../status`, `DELETE .../extension-link` | v1.1 | `CONTRACT_SPECIFIED_PENDING_SHUBH_V1_1` | Ext `VERIFIED_ON_DEV` (`test:bridge` 4/4) · Web `VERIFIED_LOCALLY_MOCK` (`test:vault` 5/5) | Single-use 120s `hl_link_` code exchanged privately by `background.js` |
| `GET /api/v1/documents`, `POST /api/v1/documents/upload`, `DELETE /api/v1/documents/{document_id}` | v1.1 | `CONTRACT_SPECIFIED_PENDING_SHUBH_V1_1` | Ext `VERIFIED_ON_DEV` · Web `VERIFIED_LOCALLY_MOCK` | Multi-doc vault (`.pdf`, `.docx`, `.txt`; 5 MB; 15 pages / 50k chars; cascade delete) |
| `GET/PATCH /api/v1/documents/{document_id}/facts`, `GET /api/v1/facts`, `DELETE /api/v1/facts/{fact_id}` | v1.1 | `CONTRACT_SPECIFIED_PENDING_SHUBH_V1_1` | Ext `VERIFIED_ON_DEV` (`test:engine` 4/4) · Web `VERIFIED_LOCALLY_MOCK` (`test:vault` 5/5) | Explicit `pending_review -> approved/rejected` user review workflow |

---

## 1. Official Branding & Runtime Identifiers

| Item | Locked Standard | Usage |
| :--- | :--- | :--- |
| **Product Name** | `HireLoop AI` | UI copy, manifests, docs, OpenAPI metadata |
| **DOM Attribute** | `data-hl-uid` | Unique attribute stamped by the extension on every distilled form field; sent as `field_uid` in `/api/v1/map-fields` and `/api/v1/learn-edits` |
| **Log Prefix** | `[HireLoop]` | Prefix for extension/web console logs and diagnostic messages (e.g., `[HireLoop] Distilled 18 fields on boards.greenhouse.io`) |

---

## 2. Directory Ownership

> **Architecture Decision Note:** Frontend modules (`src/extension/` and `src/web/`) were standardized from TypeScript (in the initial synopsis) to plain JavaScript (ES2022 + React 18) for full-team maintainability and Viva readiness across all four members.

| Owner | Workload Share | Owned Paths | Scope & Gatekeeping |
| :--- | :---: | :--- | :--- |
| **Parth Lalit** | **32%** | `src/extension/`, `test-data/mock-portals/`, GitHub Admin | Chrome extension (E1–E6, plain JavaScript ES2022 + React 18: `background.js`, `content.js`, `popup/App.jsx`, `utils/apiClient.js`), DOM distiller (`data-hl-uid`), autofill/ghost-text overlay, confirmation UX, live ATS read-only tests, Dec 3 security audit, releases, and **PR review gatekeeper for `src/backend/` & `src/web/`** |
| **Shubh Yadav** | **32%** | `src/backend/` | FastAPI HTTP service (B1–B6), JWT auth & server-derived `candidate_id`, Docling/`pypdf` PDF parsing, 5-node LangGraph orchestration, `pgvector` indexing & retrieval, 5 guardrails, self-learning persistence, device verification & PR (`feat/backend-langgraph-rag`), AI accuracy/zero-hallucination evaluation, Dec 2 code freeze |
| **Priyanshu Shrivas** | **18%** | `src/web/` (**Half A**) + `/docs` Web UI | Raycast landing page Half A (Vite + JavaScript ES2022 + React 18 + Tailwind v4 scaffold, `GlassNavbar.jsx`, `HeroSection.jsx`, `InteractivePreview.jsx`, `FeatureGrid.jsx`) via `feat/web-landing-page` (**Parth reviews & merges**) + Tasks P1–P4 (`docs/USER_GUIDE.md`) |
| **Deepak Goyal** | **18%** | `src/web/` (**Half B**) + `/docs` Web UI | Raycast landing page Half B (`GuardrailsAndBenchmarks.jsx`, `SupportedPortals.jsx`, `InstallSection.jsx`, `Footer.jsx`, `npm run lint` / `npm run build` / responsive QA, `$0` static deploy) via `feat/web-landing-page` (**Parth reviews & merges**) + Tasks D1–D4 (`docs/REFERENCES_AND_OVERVIEW.md`) |

**Boundary & Runtime Module Rules:**
- **API Client Isolation:** `src/extension/utils/apiClient.js` is imported **ONLY** by `src/extension/entrypoints/background.js`; `content.js` and `popup/App.jsx` communicate exclusively through `browser.runtime.sendMessage`.
- Priyanshu and Deepak are permitted to contribute code **ONLY inside `src/web/`** (PR reviewed and merged by Parth) plus approved Markdown docs in `docs/` via the GitHub Web UI. They must **NOT** edit `src/extension/` or `src/backend/`.
- Cross-folder PRs between `src/extension/` and `src/backend/` require approval from both Parth and Shubh. See [docs/WORK_ALLOCATION_AND_STATUS.md](WORK_ALLOCATION_AND_STATUS.md) for the complete provenance policy.

---

## 3. Branching Model

| Branch | Role | Notes |
| :--- | :--- | :--- |
| `main` | Protected | Release / demo-ready branch; PRs only from `dev` (merged by Parth) |
| `dev` | Integration | Primary integration branch for extension + web + backend + docs |
| `feat/web-landing-page` | Feature (Priyanshu Half A & Deepak Half B) | `src/web/` Raycast landing page; PR reviewed & merged into `dev` by Parth |
| `feat/extension-dom-distill` | Feature (Parth) | `src/extension/` DOM distillation & autofill client |
| `feat/backend-langgraph-rag` | Feature (Shubh) | `src/backend/` FastAPI, LangGraph & `pgvector` RAG pipeline |

---

## 4. Authentication & Identity Rules (Locked v1)

- `GET /health` is unauthenticated.
- **All `/api/v1/*` endpoints require** the HTTP header:
  ```http
  Authorization: Bearer <token>
  ```
- **Server-derived `candidate_id`**: The backend MUST validate the Bearer token and derive `candidate_id` strictly from the verified token claims. Clients MUST NOT be trusted to specify or spoof `candidate_id` in request bodies or query parameters.
- Missing, expired, or invalid tokens MUST return `401 Unauthorized`.

---

## 5. Locked v1 API Contracts

Base URL (local development): `http://127.0.0.1:8000` (configured via `VITE_API_BASE_URL` in `src/extension/.env`).

---

### 5.1 `GET /health`

Liveness check for the backend service.

- **Auth:** None
- **Response (`200 OK`):**

```json
{
  "status": "ok",
  "service": "hireloop-backend",
  "version": "v1"
}
```

---

### 5.2 `POST /api/v1/profile/resume`

Uploads a candidate's PDF resume, extracts structured profile data (`CandidateLocalProfile`), and indexes semantic chunks into `pgvector`.

- **Auth:** `Authorization: Bearer <token>` (server derives `candidate_id`)
- **Request:** `multipart/form-data`
  - `file` (required): PDF binary file
- **Validation Rules (enforced by backend):**
  - **Max file size:** `5 MB` (`5 * 1024 * 1024` bytes). Oversized files return `413 Payload Too Large`.
  - **PDF header validation:** File bytes MUST begin with the `%PDF-` magic header (do not rely solely on filename or `Content-Type`). Invalid files return `400 Bad Request` or `415 Unsupported Media Type`.
- **Response (`200 OK`):**

```json
{
  "candidate_id": "cand_01_aarav",
  "profile": {
    "full_name": "Aarav Sharma",
    "email": "aarav.sharma.synth@example.com",
    "phone": "+91-90000-00001",
    "location": "Bengaluru, India",
    "linkedin_url": "https://linkedin.com/in/aarav-sharma-synth",
    "github_url": "https://github.com/aarav-synth",
    "portfolio_url": "https://aarav-synth.example.dev",
    "headline": "Backend & AI Systems Engineer",
    "summary": "Synthetic candidate profile for HireLoop AI testing.",
    "total_experience_years": 4.5,
    "skills": ["Python", "FastAPI", "PostgreSQL", "pgvector", "JavaScript"],
    "work_experiences": [
      {
        "company": "Northstar Cloud Labs",
        "title": "Senior Software Engineer",
        "location": "Bengaluru, India",
        "start_date": "2023-01",
        "end_date": null,
        "is_current": true,
        "highlights": [
          "Built low-latency retrieval pipelines using FastAPI and pgvector."
        ]
      }
    ],
    "educations": [
      {
        "institution": "Indian Institute of Information Technology (Synthetic)",
        "degree": "B.Tech",
        "field_of_study": "Computer Science",
        "start_year": 2017,
        "end_year": 2021,
        "gpa": "8.7/10"
      }
    ]
  },
  "chunks_indexed": 14
}
```

> `profile` conforms to the `CandidateLocalProfile` JSON schema cached locally by the extension for fast deterministic lookups and UI display.

---

### 5.3 `GET /api/v1/profile/me`

Fetches the authenticated candidate's persisted profile, work history, and education records.

- **Auth:** `Authorization: Bearer <token>` (server derives `candidate_id`)
- **Response (`200 OK`):**

```json
{
  "candidate_id": "cand_01_aarav",
  "profile": {
    "full_name": "Aarav Sharma",
    "email": "aarav.sharma.synth@example.com",
    "phone": "+91-90000-00001",
    "location": "Bengaluru, India",
    "linkedin_url": "https://linkedin.com/in/aarav-sharma-synth",
    "github_url": "https://github.com/aarav-synth",
    "portfolio_url": "https://aarav-synth.example.dev",
    "headline": "Backend & AI Systems Engineer",
    "summary": "Synthetic candidate profile for HireLoop AI testing.",
    "total_experience_years": 4.5,
    "skills": ["Python", "FastAPI", "PostgreSQL", "pgvector", "JavaScript"]
  },
  "work_experiences": [
    {
      "id": "exp_01",
      "company": "Northstar Cloud Labs",
      "title": "Senior Software Engineer",
      "location": "Bengaluru, India",
      "start_date": "2023-01",
      "end_date": null,
      "is_current": true,
      "highlights": [
        "Built low-latency retrieval pipelines using FastAPI and pgvector."
      ]
    }
  ],
  "educations": [
    {
      "id": "edu_01",
      "institution": "Indian Institute of Information Technology (Synthetic)",
      "degree": "B.Tech",
      "field_of_study": "Computer Science",
      "start_year": 2017,
      "end_year": 2021,
      "gpa": "8.7/10"
    }
  ]
}
```

---

### 5.4 `POST /api/v1/map-fields`

Maps distilled career-page DOM fields to candidate values using tiered resolution (deterministic profile matching, `pgvector` semantic memory/RAG, and LLM synthesis).

- **Auth:** `Authorization: Bearer <token>` (server derives `candidate_id`)
- **Request (`application/json`):**

```json
{
  "portal_domain": "boards.greenhouse.io",
  "page_url": "https://boards.greenhouse.io/acme/jobs/12345",
  "fields": [
    {
      "field_uid": "hl-f-001",
      "tag": "input",
      "input_type": "email",
      "name": "email",
      "id": "applicant_email",
      "label": "Email Address",
      "placeholder": "you@example.com",
      "aria_label": "Email Address",
      "section_heading": "Personal Information",
      "required": true,
      "options": []
    },
    {
      "field_uid": "hl-f-002",
      "tag": "input",
      "input_type": "text",
      "name": "expected_ctc",
      "id": "q_expected_ctc",
      "label": "Expected Annual CTC",
      "placeholder": "e.g., 20 LPA",
      "aria_label": null,
      "section_heading": "Compensation",
      "required": true,
      "options": []
    },
    {
      "field_uid": "hl-f-003",
      "tag": "textarea",
      "input_type": "textarea",
      "name": "why_acme",
      "id": "q_why_acme",
      "label": "Why do you want to join Acme?",
      "placeholder": null,
      "aria_label": null,
      "section_heading": "Additional Questions",
      "required": false,
      "options": []
    }
  ]
}
```

> Each `field_uid` MUST match the `data-hl-uid` attribute injected onto the corresponding DOM element by `src/extension`.

- **Response (`200 OK`):**

```json
{
  "portal_domain": "boards.greenhouse.io",
  "mapped_fields": [
    {
      "field_uid": "hl-f-001",
      "proposed_value": "aarav.sharma.synth@example.com",
      "confidence_score": 0.99,
      "action": "AUTO_FILL",
      "tier_used": "TIER_1_PROFILE",
      "supporting_evidence_id": "profile:email"
    },
    {
      "field_uid": "hl-f-002",
      "proposed_value": "24 LPA",
      "confidence_score": 0.84,
      "action": "GHOST_TEXT",
      "tier_used": "TIER_2_LEARNED_MEMORY",
      "supporting_evidence_id": "mem_ctc_01"
    },
    {
      "field_uid": "hl-f-003",
      "proposed_value": null,
      "confidence_score": 0.25,
      "action": "NEEDS_USER_INPUT",
      "tier_used": "TIER_3_LLM_RAG",
      "supporting_evidence_id": null
    }
  ]
}
```

#### Action Enum Semantics

| `action` | Extension UI Behavior |
| :--- | :--- |
| `AUTO_FILL` | High-confidence fill; extension populates the field directly and marks it reviewable. |
| `GHOST_TEXT` | Medium-confidence suggestion; extension displays inline ghost-text/preview requiring explicit user acceptance. |
| `NEEDS_USER_INPUT` | Low confidence or missing evidence; extension leaves the field empty and highlights it for manual entry. |

---

### 5.5 `POST /api/v1/learn-edits`

Persists **confirmed user edits** into the candidate's self-learning memory so future applications on similar portals benefit from verified answers.

- **Auth:** `Authorization: Bearer <token>` (server derives `candidate_id`, e.g., `cand_01_aarav`)
- **Strict Learning & Exclusion Rules (enforced by BOTH extension before sending AND backend before storing):**
  1. **Confirmed edits only:** Send only values explicitly confirmed/accepted by the candidate (never unconfirmed keystrokes or blurred drafts).
  2. **Excluded sensitive categories (MUST NEVER be sent or stored):**
     - Passwords, passphrases, PINs, or account security questions (`input[type="password"]`, etc.)
     - OTPs, 2FA/MFA codes, CAPTCHA responses, or one-time verification codes
     - Legal attestations, e-signatures, NDA/terms checkboxes, or background/criminal-history disclosures
     - EEO / protected demographic fields (race, ethnicity, gender, sexual orientation, veteran status, disability status)

- **Example Request (`application/json` — `cand_01_aarav` derived from Bearer token):**

```json
{
  "portal_domain": "boards.greenhouse.io",
  "edits": [
    {
      "field_uid": "hl-f-002",
      "field_label": "Expected Annual CTC",
      "field_name": "expected_ctc",
      "section_heading": "Compensation",
      "previous_proposed_value": null,
      "confirmed_value": "24 LPA",
      "user_confirmed": true
    }
  ]
}
```

- **Example Response (`200 OK`):**

```json
{
  "candidate_id": "cand_01_aarav",
  "learned_count": 1,
  "skipped_count": 0,
  "memory_ids": ["mem_ctc_01"]
}
```
