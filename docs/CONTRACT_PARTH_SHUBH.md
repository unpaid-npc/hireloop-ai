# Parth & Shubh Engineering Contract (v1)

This document is the shared technical agreement between **Parth** (Web + Extension + GitHub Admin) and **Shubh** (Backend + LangGraph + `pgvector`). Any breaking change to branding identifiers, folder ownership, or locked v1 API schemas requires mutual approval before merging to `dev`.

---

## 1. Official Branding & Runtime Identifiers

| Item | Locked Standard | Usage |
| :--- | :--- | :--- |
| **Product Name** | `HireLoop AI` | UI copy, manifests, docs, OpenAPI metadata |
| **DOM Attribute** | `data-hl-uid` | Unique attribute stamped by the extension on every distilled form field; sent as `field_uid` in `/api/v1/map-fields` and `/api/v1/learn-edits` |
| **Log Prefix** | `[HireLoop]` | Prefix for extension/web console logs and diagnostic messages (e.g., `[HireLoop] Distilled 18 fields on boards.greenhouse.io`) |

---

## 2. Folder Ownership

| Owner | Owned Paths | Scope |
| :--- | :--- | :--- |
| **Parth** | `src/web/`, `src/extension/` | Landing page, web UI, Chrome extension, DOM distiller (`data-hl-uid`), autofill/ghost-text overlay, confirmation UX, GitHub repo administration |
| **Shubh** | `src/backend/` | FastAPI HTTP service, JWT auth & candidate identity derivation, PDF parsing, LangGraph orchestration, `pgvector` indexing & retrieval, edit-learning persistence |

Cross-folder PRs require review from the owning engineer. Shared documentation in `docs/` may be updated by either engineer (or by Priyanshu & Deepak for docs/QA) via Pull Requests into `dev`.

---

## 3. Branching Model

| Branch | Role | Notes |
| :--- | :--- | :--- |
| `main` | Protected | Release / demo-ready branch; PRs only from `dev` |
| `dev` | Integration | Primary integration branch for extension + web + backend |
| `feat/web-landing-page` | Feature (Parth) | `src/web/` landing page implementation |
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
    "skills": ["Python", "FastAPI", "PostgreSQL", "pgvector", "TypeScript"],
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
    "skills": ["Python", "FastAPI", "PostgreSQL", "pgvector", "TypeScript"]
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
