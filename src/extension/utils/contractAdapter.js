/**
 * HireLoop AI OpenAPI v1.1 Contract Adapter & Deterministic Synthetic Mock.
 *
 * Pure ES2022 module with ZERO chrome.* / browser.* / DOM dependencies so it runs
 * identically inside the Chrome MV3 extension bundle and Node.js contract tests.
 */

export const CONTRACT_VERSION = '1.1.0';
export const ALLOWED_DOCUMENT_EXTENSIONS = ['.pdf', '.docx', '.txt'];
export const MAX_DOCUMENT_BYTES = 5 * 1024 * 1024;

const DEFAULT_CAPABILITIES = {
  smtp_otp: false,
  google_oauth: false,
  github_oauth: false,
  document_vault: false,
  extension_linking: false,
};

const VALID_ACTIONS = new Set([
  'AUTO_FILL',
  'GHOST_TEXT',
  'NEEDS_USER_INPUT',
]);

const VALID_SOURCE_TYPES = new Set([
  'profile',
  'document_fact',
  'learned_memory',
  'resume_chunk',
  'guardrail',
]);

const VALID_DOC_CATEGORIES = new Set([
  'resume',
  'cover_letter',
  'personal_record',
  'academic',
  'other',
]);

const VALID_APPROVAL_STATUSES = new Set([
  'pending_review',
  'approved',
  'rejected',
]);

const MOCK_SENSITIVE_BLOCK_REGEX =
  /\b(?:password|passcode|otp|one-time|verification\s*code|security\s*code|captcha|2fa|two-factor|mfa\s*code|(?:atm|card|upi|security)\s+pin|pin\s+number|i\s+certify|under\s+penalty\s+of\s+perjury|perjury|electronic\s+signature|e-?signature|non[-\s]?compete|criminal\s+(?:history|record|conviction)|felony|background\s+check\s+consent|consent\s+to\s+(?:a\s+)?background\s+check|acknowledge\s+and\s+agree|authorize\s+verification|terms\s+(?:and|&)\s+conditions|terms\s+of\s+(?:service|use)|privacy\s+policy|attestation|card|credit|debit|credit\s+card|debit\s+card|payment\s+card|card\s*(?:number|no\.?)|cardholder|cc[-_\s]?(?:num|number|exp|cvv|cvc)|cvv|cvc|csc|expir(?:ation|y)(?:\s+(?:date|month|year))?|valid\s+thru|issuing\s+bank|social\s+security|ssn|passport(?:\s+(?:number|no\.?|id))?|driver['’]?s?\s+licen[cs]e|driving\s+licen[cs]e|government\s+id|national\s+id|tax\s+id|aadhaar|aadhar|pan\s+(?:number|card|no\.?)|(?:bank|checking|savings)\s+account|account\s+(?:number|no\.?)|routing(?:\s+number)?|iban|swift\s+code|ifsc|sort\s+code|race|ethnicity|sex|gender(?:\s+identity)?|veteran\s+status|disability\s+status)\b/i;

function asTrimmedString(value, fallback = '') {
  return typeof value === 'string' ? value.trim() : fallback;
}

function asNullableString(value) {
  if (typeof value !== 'string') {
    return null;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function asFiniteNumber(value, fallback = 0) {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function clampConfidence(value) {
  const num = asFiniteNumber(value, 0);
  if (num < 0) return 0;
  if (num > 1) return 1;
  return num;
}

/**
 * Normalizes a `/health` payload from either a v1.0 or v1.1 backend into a
 * consistent shape with safe capability defaults.
 * @param {unknown} raw
 */
export function normalizeHealthResponse(raw) {
  if (typeof raw !== 'object' || raw === null) {
    return {
      reachable: false,
      status: 'unreachable',
      api_contract_version: '1.0.0',
      capabilities: { ...DEFAULT_CAPABILITIES },
    };
  }

  const rawCaps =
    typeof raw.capabilities === 'object' && raw.capabilities !== null
      ? raw.capabilities
      : {};

  const capabilities = {
    smtp_otp: Boolean(rawCaps.smtp_otp),
    google_oauth: Boolean(rawCaps.google_oauth),
    github_oauth: Boolean(rawCaps.github_oauth),
    document_vault: Boolean(rawCaps.document_vault),
    extension_linking: Boolean(rawCaps.extension_linking),
  };

  return {
    reachable: true,
    status: asTrimmedString(raw.status, 'ok'),
    service: asNullableString(raw.service) ?? undefined,
    version: asNullableString(raw.version) ?? undefined,
    postgres: typeof raw.postgres === 'boolean' ? raw.postgres : undefined,
    redis: typeof raw.redis === 'boolean' ? raw.redis : undefined,
    db_connected:
      typeof raw.db_connected === 'boolean' ? raw.db_connected : undefined,
    storage_mode: asNullableString(raw.storage_mode) ?? undefined,
    cache_mode: asNullableString(raw.cache_mode) ?? undefined,
    llm_provider: asNullableString(raw.llm_provider) ?? undefined,
    llm_configured:
      typeof raw.llm_configured === 'boolean' ? raw.llm_configured : undefined,
    api_contract_version: asTrimmedString(raw.api_contract_version, '1.0.0'),
    capabilities,
  };
}

/**
 * Normalizes a single mapped field entry from `/api/v1/map-fields` across both
 * v1.0 (no attribution fields) and v1.1 (source_type, source_label, conflicts, alternatives).
 * @param {unknown} raw
 */
export function normalizeMappedField(raw) {
  if (typeof raw !== 'object' || raw === null) {
    return null;
  }

  const fieldUid = asTrimmedString(raw.field_uid);
  if (!fieldUid) {
    return null;
  }

  const action = VALID_ACTIONS.has(raw.action)
    ? raw.action
    : 'NEEDS_USER_INPUT';

  const sourceType = VALID_SOURCE_TYPES.has(raw.source_type)
    ? raw.source_type
    : null;

  const rawAlternatives = Array.isArray(raw.alternatives)
    ? raw.alternatives
    : [];

  const alternatives = [];
  for (const alt of rawAlternatives) {
    if (typeof alt !== 'object' || alt === null) {
      continue;
    }
    const val = asTrimmedString(alt.value);
    if (!val) {
      continue;
    }
    alternatives.push({
      value: val,
      source_label: asTrimmedString(alt.source_label, 'Candidate record'),
      confidence: clampConfidence(alt.confidence),
    });
  }

  return {
    field_uid: fieldUid,
    proposed_value:
      typeof raw.proposed_value === 'string' ? raw.proposed_value : null,
    confidence_score: clampConfidence(raw.confidence_score),
    action,
    tier_used: asNullableString(raw.tier_used) ?? undefined,
    supporting_evidence_id:
      typeof raw.supporting_evidence_id === 'string' ||
      raw.supporting_evidence_id === null
        ? raw.supporting_evidence_id
        : null,
    source_type: sourceType,
    source_label: asNullableString(raw.source_label),
    conflict_warning: asNullableString(raw.conflict_warning),
    alternatives,
  };
}

/**
 * Normalizes a `/api/v1/documents` payload (array or `{ documents: [...] }`).
 * @param {unknown} raw
 */
export function normalizeDocumentList(raw) {
  const sourceList = Array.isArray(raw)
    ? raw
    : typeof raw === 'object' && raw !== null && Array.isArray(raw.documents)
      ? raw.documents
      : [];

  const normalized = [];
  for (const item of sourceList) {
    if (typeof item !== 'object' || item === null) {
      continue;
    }
    const documentId = asTrimmedString(item.document_id);
    const filename = asTrimmedString(item.filename);
    if (!documentId || !filename) {
      continue;
    }
    const docCategory = VALID_DOC_CATEGORIES.has(item.doc_category)
      ? item.doc_category
      : 'other';

    normalized.push({
      document_id: documentId,
      filename,
      mime_type: asTrimmedString(item.mime_type, 'application/octet-stream'),
      doc_category: docCategory,
      size_bytes: Math.max(0, Math.floor(asFiniteNumber(item.size_bytes, 0))),
      status: asTrimmedString(item.status, 'indexed'),
      uploaded_at: asTrimmedString(item.uploaded_at, ''),
      pending_facts_count: Math.max(
        0,
        Math.floor(asFiniteNumber(item.pending_facts_count, 0)),
      ),
      approved_facts_count: Math.max(
        0,
        Math.floor(asFiniteNumber(item.approved_facts_count, 0)),
      ),
    });
  }

  return normalized;
}

/**
 * Normalizes a `/api/v1/facts` or document facts payload into clean fact records.
 * @param {unknown} raw
 */
export function normalizeApprovedFacts(raw) {
  const sourceList = Array.isArray(raw)
    ? raw
    : typeof raw === 'object' && raw !== null && Array.isArray(raw.facts)
      ? raw.facts
      : [];

  const normalized = [];
  for (const item of sourceList) {
    if (typeof item !== 'object' || item === null) {
      continue;
    }
    const factId = asTrimmedString(item.fact_id);
    const factKey = asTrimmedString(item.fact_key);
    const factValue = asTrimmedString(item.fact_value);
    if (!factId || !factKey || !factValue) {
      continue;
    }

    const approvalStatus = VALID_APPROVAL_STATUSES.has(item.approval_status)
      ? item.approval_status
      : 'approved';

    normalized.push({
      fact_id: factId,
      fact_key: factKey,
      fact_label: asTrimmedString(item.fact_label, factKey),
      fact_value: factValue,
      source_document_id: asTrimmedString(item.source_document_id, ''),
      source_filename: asTrimmedString(item.source_filename, ''),
      source_excerpt: asNullableString(item.source_excerpt),
      confidence: clampConfidence(item.confidence),
      approval_status: approvalStatus,
    });
  }

  return normalized;
}

/**
 * Deterministic, 100% synthetic-data-only v1.1 contract mock responses
 * (`Aarav Sharma` / `cand_01_aarav`, zero real PII).
 */
export function createContractMockResponses() {
  const health = {
    status: 'ok',
    service: 'hireloop-ai-backend',
    version: '0.1.0',
    postgres: true,
    redis: true,
    db_connected: true,
    storage_mode: 'mock-contract',
    cache_mode: 'memory-dev',
    llm_provider: 'gemini-mock',
    llm_configured: true,
    api_contract_version: CONTRACT_VERSION,
    capabilities: {
      smtp_otp: true,
      google_oauth: false,
      github_oauth: false,
      document_vault: true,
      extension_linking: true,
    },
  };

  const documents = [
    {
      document_id: 'doc_synth_resume_01',
      filename: 'Candidate_1_Resume.pdf',
      mime_type: 'application/pdf',
      doc_category: 'resume',
      size_bytes: 4133,
      status: 'indexed',
      uploaded_at: '2026-11-23T10:00:00Z',
      pending_facts_count: 0,
      approved_facts_count: 3,
    },
    {
      document_id: 'doc_synth_cover_01',
      filename: 'Candidate_1_CoverLetter.pdf',
      mime_type: 'application/pdf',
      doc_category: 'cover_letter',
      size_bytes: 2179,
      status: 'indexed',
      uploaded_at: '2026-11-23T10:02:00Z',
      pending_facts_count: 0,
      approved_facts_count: 1,
    },
    {
      document_id: 'doc_synth_personal_01',
      filename: 'Personal_Details_Synthetic.txt',
      mime_type: 'text/plain',
      doc_category: 'personal_record',
      size_bytes: 612,
      status: 'indexed',
      uploaded_at: '2026-11-23T10:05:00Z',
      pending_facts_count: 0,
      approved_facts_count: 3,
    },
  ];

  const facts = [
    {
      fact_id: 'fact_synth_father_01',
      fact_key: 'father_name',
      fact_label: "Father's Name",
      fact_value: 'Rajesh Sharma (Synthetic)',
      source_document_id: 'doc_synth_personal_01',
      source_filename: 'Personal_Details_Synthetic.txt',
      source_excerpt: "Father's Name: Rajesh Sharma (Synthetic)",
      confidence: 0.97,
      approval_status: 'approved',
    },
    {
      fact_id: 'fact_synth_mother_01',
      fact_key: 'mother_name',
      fact_label: "Mother's Name",
      fact_value: 'Sunita Sharma (Synthetic)',
      source_document_id: 'doc_synth_personal_01',
      source_filename: 'Personal_Details_Synthetic.txt',
      source_excerpt: "Mother's Name: Sunita Sharma (Synthetic)",
      confidence: 0.97,
      approval_status: 'approved',
    },
    {
      fact_id: 'fact_synth_perm_addr_01',
      fact_key: 'permanent_address',
      fact_label: 'Permanent Address',
      fact_value: '42 Synthetic Tech Park Road, Bengaluru, Karnataka 560001',
      source_document_id: 'doc_synth_personal_01',
      source_filename: 'Personal_Details_Synthetic.txt',
      source_excerpt:
        'Permanent Address: 42 Synthetic Tech Park Road, Bengaluru, Karnataka 560001',
      confidence: 0.95,
      approval_status: 'approved',
    },
    {
      fact_id: 'fact_synth_ctc_01',
      fact_key: 'expected_ctc',
      fact_label: 'Expected Annual CTC',
      fact_value: '24 LPA',
      source_document_id: 'doc_synth_resume_01',
      source_filename: 'Candidate_1_Resume.pdf',
      source_excerpt: 'Expected CTC: 24 LPA | Notice Period: 30 Days',
      confidence: 0.92,
      approval_status: 'approved',
    },
    {
      fact_id: 'fact_synth_notice_01',
      fact_key: 'notice_period_days',
      fact_label: 'Notice Period (Days)',
      fact_value: '30',
      source_document_id: 'doc_synth_resume_01',
      source_filename: 'Candidate_1_Resume.pdf',
      source_excerpt: 'Notice Period: 30 Days',
      confidence: 0.94,
      approval_status: 'approved',
    },
    {
      fact_id: 'fact_synth_exp_years_01',
      fact_key: 'total_experience_years',
      fact_label: 'Total Years of Experience',
      fact_value: '6 years',
      source_document_id: 'doc_synth_resume_01',
      source_filename: 'Candidate_1_Resume.pdf',
      source_excerpt: 'Senior Backend Engineer with 6 years of experience in Python and FastAPI',
      confidence: 0.93,
      approval_status: 'approved',
    },
    {
      fact_id: 'fact_synth_work_mode_01',
      fact_key: 'work_mode_preference',
      fact_label: 'Work Mode Preference',
      fact_value: 'Hybrid',
      source_document_id: 'doc_synth_cover_01',
      source_filename: 'Candidate_1_CoverLetter.pdf',
      source_excerpt: 'Preferred collaboration model: Hybrid in Bengaluru',
      confidence: 0.91,
      approval_status: 'approved',
    },
  ];

  function exchangeExtensionLink(linkCode, extensionVersion = '0.1.0') {
    const cleanedCode = asTrimmedString(linkCode);
    if (!cleanedCode.startsWith('hl_link_') || cleanedCode.length < 12) {
      const err = new Error(
        'Invalid extension link code. Expected a one-time code starting with hl_link_.',
      );
      err.code = 'invalid_link_code';
      throw err;
    }

    return {
      extension_token: 'mock-ext-token-cand_01_aarav',
      candidate_id: 'cand_01_aarav',
      linked_at: '2026-11-23T10:10:00Z',
      extension_version: asTrimmedString(extensionVersion, '0.1.0'),
    };
  }

  function mapFields(request) {
    const inputFields = Array.isArray(request?.fields) ? request.fields : [];
    const mapped_fields = [];

    for (const field of inputFields) {
      if (typeof field !== 'object' || field === null) {
        continue;
      }
      const fieldUid = asTrimmedString(field.field_uid);
      const label = asTrimmedString(field.label_text);
      const fieldType = asTrimmedString(field.field_type, 'text').toLowerCase();
      if (!fieldUid) {
        continue;
      }

      // Guardrail #4: always hard-block password, OTP, legal attestation, gov ID, and EEO fields
      if (
        fieldType === 'password' ||
        MOCK_SENSITIVE_BLOCK_REGEX.test(label) ||
        MOCK_SENSITIVE_BLOCK_REGEX.test(asTrimmedString(field.automation_id))
      ) {
        mapped_fields.push(
          normalizeMappedField({
            field_uid: fieldUid,
            proposed_value: null,
            confidence_score: 0,
            action: 'NEEDS_USER_INPUT',
            tier_used: 'GUARDRAIL_BLOCK',
            supporting_evidence_id: null,
            source_type: 'guardrail',
            source_label: 'Guardrail #4 — Legal/Sensitive Hard Block',
            conflict_warning: null,
            alternatives: [],
          }),
        );
        continue;
      }

      if (/father(?:'s)?\s*name/i.test(label)) {
        mapped_fields.push(
          normalizeMappedField({
            field_uid: fieldUid,
            proposed_value: 'Rajesh Sharma (Synthetic)',
            confidence_score: 0.97,
            action: 'AUTO_FILL',
            tier_used: 'TIER_2_DOCUMENT_FACT',
            supporting_evidence_id: 'fact_synth_father_01',
            source_type: 'document_fact',
            source_label: "Personal_Details_Synthetic.txt — Father's Name",
            conflict_warning: null,
            alternatives: [],
          }),
        );
        continue;
      }

      if (/mother(?:'s)?\s*name/i.test(label)) {
        mapped_fields.push(
          normalizeMappedField({
            field_uid: fieldUid,
            proposed_value: 'Sunita Sharma (Synthetic)',
            confidence_score: 0.97,
            action: 'AUTO_FILL',
            tier_used: 'TIER_2_DOCUMENT_FACT',
            supporting_evidence_id: 'fact_synth_mother_01',
            source_type: 'document_fact',
            source_label: "Personal_Details_Synthetic.txt — Mother's Name",
            conflict_warning: null,
            alternatives: [],
          }),
        );
        continue;
      }

      if (/expected.*(?:ctc|salary|compensation)/i.test(label)) {
        mapped_fields.push(
          normalizeMappedField({
            field_uid: fieldUid,
            proposed_value: '24 LPA',
            confidence_score: 0.72,
            action: 'GHOST_TEXT',
            tier_used: 'TIER_2_LEARNED_MEMORY',
            supporting_evidence_id: 'fact_synth_ctc_01',
            source_type: 'learned_memory',
            source_label: 'Confirmed Memory (Greenhouse) vs Candidate_1_Resume.pdf',
            conflict_warning:
              'Two candidate sources disagree on Expected Annual CTC (24 LPA vs 22 LPA). Review before accepting.',
            alternatives: [
              {
                value: '24 LPA',
                source_label: 'Confirmed Memory — Greenhouse',
                confidence: 0.92,
              },
              {
                value: '22 LPA',
                source_label: 'Candidate_1_Resume.pdf — Summary',
                confidence: 0.74,
              },
            ],
          }),
        );
        continue;
      }

      if (/notice\s*period/i.test(label)) {
        mapped_fields.push(
          normalizeMappedField({
            field_uid: fieldUid,
            proposed_value: '30',
            confidence_score: 0.68,
            action: 'GHOST_TEXT',
            tier_used: 'TIER_2_DOCUMENT_FACT',
            supporting_evidence_id: 'fact_synth_notice_01',
            source_type: 'document_fact',
            source_label: 'Candidate_1_Resume.pdf — Notice Period',
            conflict_warning: null,
            alternatives: [
              {
                value: '30',
                source_label: 'Candidate_1_Resume.pdf — Notice Period',
                confidence: 0.68,
              },
            ],
          }),
        );
        continue;
      }

      if (/python.*fastapi|years?\s+of\s+.*experience/i.test(label)) {
        const options = Array.isArray(field.options) ? field.options : [];
        const matchedOpt =
          options.find((opt) => /5\+/i.test(String(opt))) || '5+ years';
        mapped_fields.push(
          normalizeMappedField({
            field_uid: fieldUid,
            proposed_value: matchedOpt,
            confidence_score: 0.89,
            action: 'AUTO_FILL',
            tier_used: 'TIER_3_LLM_RAG',
            supporting_evidence_id: 'cand_01_aarav:chunk_exp_01',
            source_type: 'resume_chunk',
            source_label: 'Candidate_1_Resume.pdf — FinTech Corp (6 yrs)',
            conflict_warning: null,
            alternatives: [],
          }),
        );
        continue;
      }

      mapped_fields.push(
        normalizeMappedField({
          field_uid: fieldUid,
          proposed_value: null,
          confidence_score: 0.2,
          action: 'NEEDS_USER_INPUT',
          tier_used: 'TIER_3_LLM_RAG',
          supporting_evidence_id: null,
          source_type: 'resume_chunk',
          source_label: null,
          conflict_warning: null,
          alternatives: [],
        }),
      );
    }

    return { mapped_fields };
  }

  function syncProfile() {
    return {
      candidate_id: 'cand_01_aarav',
      profile: {
        first_name: 'Aarav',
        last_name: 'Sharma',
        full_name: 'Aarav Sharma',
        email: 'aarav.sharma.synthetic@example.com',
        phone_code: '+91',
        phone_number: '9888000001',
        street_address: '42 Synthetic Tech Park Road',
        city: 'Bengaluru',
        state: 'Karnataka',
        pincode: '560001',
        country: 'India',
        linkedin_url: 'https://linkedin.com/in/aarav-sharma-synthetic',
        github_url: 'https://github.com/aarav-sharma-synthetic',
        portfolio_url: 'https://aarav-synthetic.example.dev',
        current_company: 'FinTech Corp',
        current_title: 'Senior Backend Engineer',
        total_experience_years: 6,
      },
      work_experiences: [
        {
          company_name: 'FinTech Corp',
          job_title: 'Senior Backend Engineer',
          location: 'Bengaluru, India',
          start_date: '01/2023',
          end_date: 'Present',
          is_current_role: true,
          summary_text:
            'Built Python FastAPI microservices and pgvector search pipelines serving 2M+ requests/day.',
        },
        {
          company_name: 'CloudSys',
          job_title: 'Backend Software Engineer',
          location: 'Bengaluru, India',
          start_date: '06/2020',
          end_date: '12/2022',
          is_current_role: false,
          summary_text:
            'Designed PostgreSQL data models, Redis caching layers, and CI/CD automation pipelines.',
        },
      ],
      chunks_count: 7,
    };
  }

  function learnEdits(payload) {
    const edits = Array.isArray(payload?.edits) ? payload.edits : [];
    let saved = 0;
    let skipped = 0;
    for (const edit of edits) {
      const label = asTrimmedString(edit?.label_text);
      if (!label || MOCK_SENSITIVE_BLOCK_REGEX.test(label)) {
        skipped += 1;
      } else {
        saved += 1;
      }
    }
    return {
      saved_count: saved,
      skipped_sensitive_count: skipped,
      updated_profile_fields: [],
    };
  }

  return {
    health,
    documents,
    facts,
    exchangeExtensionLink,
    mapFields,
    syncProfile,
    learnEdits,
  };
}
