/**
 * Guardrail #4: Block legal attestations, signatures, compliance disclosures,
 * passwords/OTPs, government/financial identifiers, and EEO/demographic fields.
 */
export const LEGAL_AND_SENSITIVE_REGEX = new RegExp(
  [
    // Legal attestations & signatures
    '\\bi\\s+certify\\b',
    '\\belectronic\\s+signature\\b',
    '\\be-?signature\\b',
    '\\bnon[-\\s]?compete\\b',
    '\\bcriminal\\s+history\\b',
    '\\bfelony\\b',
    '\\bbackground\\s+check\\s+consent\\b',
    '\\bconsent\\s+to\\s+(?:a\\s+)?background\\s+check\\b',
    '\\bunder\\s+penalty\\s+of\\s+perjury\\b',
    '\\backnowledge\\s+and\\s+agree\\b',
    '\\bauthorize\\s+verification\\b',
    // Auth & anti-bot secrets
    '\\bpassword\\b',
    '\\bpasscode\\b',
    '\\bone[-\\s]?time\\s+(?:code|password|passcode)\\b',
    '\\botp\\b',
    '\\bcaptcha\\b',
    // Government IDs & financial identifiers
    '\\bsocial\\s+security\\b',
    '\\bssn\\b',
    '\\bpassport\\s+(?:number|no\\.?|id)\\b',
    '\\bgovernment\\s+id\\b',
    '\\baadhaar\\b',
    '\\baadhar\\b',
    '\\bpan\\s+(?:number|card|no\\.?)\\b',
    '\\bbank\\s+account\\b',
    '\\brouting\\s+number\\b',
    // EEO & protected demographics
    '\\brace\\b',
    '\\bethnicity\\b',
    '\\bgender\\s+identity\\b',
    '\\bveteran\\s+status\\b',
    '\\bdisability\\s+status\\b',
  ].join('|'),
  'i',
);

const CONFLICT_WARNING_MESSAGE =
  'Conflicting values found across sources — choose one before submitting';

const NON_PROFILE_QUESTION_REGEX =
  /\b(?:expected\s+(?:annual\s+)?(?:ctc|salary|compensation)|current\s+(?:ctc|salary|compensation)|salary|compensation|\bctc\b|notice\s+period|years?\s+of\s+(?:production\s+)?experience|how\s+many\s+years|visa|sponsorship|work\s+authorization|authorized\s+to\s+work|citizenship|relocat(?:e|ion)|referral|referred\s+by|reference|emergency\s+contact|supervisor|manager|recruiter|how\s+did\s+you\s+hear|why\s+do\s+you|describe\s+a)\b/i;

const GENERIC_LABEL_REGEX =
  /^(?:unlabeled\s+field|url|link|website|profile|contact|location|address|name|phone|number|code|field|input|value|text)$/i;

const NON_SCALAR_FIELD_TYPES = new Set([
  'textarea',
  'checkbox',
  'radio',
  'file',
]);

const TEXT_LIKE_TYPES = new Set([
  'text',
  'email',
  'tel',
  'url',
  'number',
  'combobox',
]);

const SELECT_OR_TEXT_TYPES = new Set(['text', 'select', 'combobox']);

const TIER1_RULES = [
  {
    key: 'linkedin_url',
    pattern: /\blinked\s*in\b/i,
    allowedTypes: TEXT_LIKE_TYPES,
  },
  {
    key: 'github_url',
    pattern: /\bgit\s*hub\b/i,
    allowedTypes: TEXT_LIKE_TYPES,
  },
  {
    key: 'portfolio_url',
    pattern:
      /\b(?:portfolio|personal\s+(?:website|site|url)|website(?:\s+url)?|blog(?:\s+url)?)\b/i,
    exclude: /\b(?:company|employer|linkedin|github|twitter|x\.com)\b/i,
    allowedTypes: TEXT_LIKE_TYPES,
  },
  {
    key: 'email',
    pattern:
      /^(?:e-?mail(?:\s+address)?|work\s+e-?mail|personal\s+e-?mail|contact\s+e-?mail|confirm\s+e-?mail)$|\b(?:e-?mail\s+address|applicant\s+e-?mail|e-?mail)\b/i,
    exclude: /\b(?:reference|manager|supervisor|recruiter|emergency)\b/i,
    allowedTypes: TEXT_LIKE_TYPES,
  },
  {
    key: 'first_name',
    pattern: /\b(?:first|given)\s*name\b|\bfname\b/i,
    exclude:
      /\b(?:reference|manager|supervisor|emergency|company|school|father|mother|parent|guardian|spouse)\b/i,
    allowedTypes: TEXT_LIKE_TYPES,
  },
  {
    key: 'middle_name',
    pattern: /\bmiddle\s*name\b|\bmname\b/i,
    exclude:
      /\b(?:reference|manager|supervisor|emergency|father|mother|parent|guardian)\b/i,
    allowedTypes: TEXT_LIKE_TYPES,
  },
  {
    key: 'last_name',
    pattern: /\b(?:last|family|sur)\s*name\b|\blname\b/i,
    exclude:
      /\b(?:reference|manager|supervisor|emergency|company|school|father|mother|parent|guardian|spouse)\b/i,
    allowedTypes: TEXT_LIKE_TYPES,
  },
  {
    key: 'full_name',
    pattern:
      /^(?:full\s*name|your\s*name|legal\s*name|candidate\s*name|applicant\s*name|name)$/i,
    exclude: /\b(?:father|mother|parent|guardian|spouse|company|employer)\b/i,
    allowedTypes: TEXT_LIKE_TYPES,
  },
  {
    key: 'phone_number',
    pattern:
      /\b(?:phone(?:\s+number)?|mobile(?:\s+(?:phone|number))?|cell(?:\s+(?:phone|number))?|telephone(?:\s+number)?|contact\s+number)\b/i,
    exclude:
      /\b(?:code|country\s+code|dial|ext|extension|screen|interview|emergency|reference)\b/i,
    allowedTypes: TEXT_LIKE_TYPES,
  },
  {
    key: 'street_address',
    pattern:
      /\b(?:street\s+address|address\s+line\s*1|mailing\s+address|home\s+address|residential\s+address|street)\b|^address$/i,
    exclude: /\b(?:e-?mail|web|ip|url|line\s*2|permanent)\b/i,
    allowedTypes: TEXT_LIKE_TYPES,
  },
  {
    key: 'pincode',
    pattern:
      /\b(?:pin\s*code|postal\s*code|zip\s*code|zip\s*\/?\s*postal(?:\s*code)?|post\s*code)\b/i,
    allowedTypes: TEXT_LIKE_TYPES,
  },
  {
    key: 'city',
    pattern:
      /^(?:city|current\s+city|city\s*\/?\s*town|town\s*\/?\s*city|location\s*\(?city\)?)$|\b(?:current\s+)?city\b/i,
    exclude: /\b(?:preferred|relocat|work\s+city|office)\b/i,
    allowedTypes: SELECT_OR_TEXT_TYPES,
  },
  {
    key: 'state',
    pattern:
      /^(?:state|province|state\s*\/?\s*province|state\s*\/?\s*region|region\s*\/?\s*state)$|\b(?:state\s*\/\s*province|state\s+or\s+province)\b/i,
    exclude: /\b(?:united\s+states|statement)\b/i,
    allowedTypes: SELECT_OR_TEXT_TYPES,
  },
  {
    key: 'country',
    pattern:
      /^(?:country|country\s*\/?\s*region|country\s+of\s+residence|current\s+country)$/i,
    exclude: /\b(?:code|dial|citizenship|visa|sponsor|work\s+authorization)\b/i,
    allowedTypes: SELECT_OR_TEXT_TYPES,
  },
  {
    key: 'current_company',
    pattern:
      /\b(?:current\s+(?:company|employer|organization)|most\s+recent\s+(?:company|employer)|company\s+name|employer\s+name)\b|^company$|^employer$/i,
    exclude: /\b(?:website|url|size|address|phone|why)\b/i,
    allowedTypes: TEXT_LIKE_TYPES,
  },
  {
    key: 'current_title',
    pattern:
      /\b(?:current\s+(?:job\s+)?title|current\s+role|current\s+position|job\s+title|most\s+recent\s+title)\b/i,
    exclude: /\b(?:desired|target|preferred)\b/i,
    allowedTypes: TEXT_LIKE_TYPES,
  },
];

// Canonical non-resume & supplemental fact rules matched against approved document facts
const DOCUMENT_FACT_RULES = [
  {
    canonicalKey: 'father_name',
    factKeys: new Set([
      'father_name',
      'fathers_name',
      'parent_name',
      'parents_name',
      'guardian_name',
      'father_guardian_name',
    ]),
    pattern:
      /\b(?:father(?:'?s)?(?:\s*\/\s*(?:parent|guardian)(?:'?s)?)?\s*name|parent(?:'?s)?\s*name|guardian(?:'?s)?\s*name)\b/i,
  },
  {
    canonicalKey: 'mother_name',
    factKeys: new Set(['mother_name', 'mothers_name']),
    pattern: /\bmother(?:'?s)?\s*name\b/i,
  },
  {
    canonicalKey: 'permanent_address',
    factKeys: new Set([
      'permanent_address',
      'home_permanent_address',
      'registered_address',
    ]),
    pattern: /\bpermanent\s+(?:residential\s+)?address\b/i,
  },
  {
    canonicalKey: 'expected_ctc',
    factKeys: new Set([
      'expected_ctc',
      'expected_annual_ctc',
      'expected_salary',
      'expected_compensation',
      'desired_salary',
    ]),
    pattern:
      /\b(?:expected|desired)\s+(?:annual\s+)?(?:ctc|salary|compensation|pay)\b/i,
  },
  {
    canonicalKey: 'notice_period_days',
    factKeys: new Set([
      'notice_period_days',
      'notice_period',
      'availability_days',
    ]),
    pattern: /\bnotice\s+period\b/i,
  },
  {
    canonicalKey: 'date_of_birth',
    factKeys: new Set(['date_of_birth', 'dob', 'birth_date']),
    pattern: /\b(?:date\s+of\s+birth|birth\s*date|\bdob\b)\b/i,
  },
  {
    canonicalKey: 'work_mode_preference',
    factKeys: new Set([
      'work_mode_preference',
      'work_mode',
      'preferred_work_mode',
      'work_arrangement',
    ]),
    pattern:
      /\b(?:work\s+mode(?:\s+preference)?|preferred\s+work\s+(?:mode|style|arrangement)|work\s+arrangement)\b/i,
  },
  {
    canonicalKey: 'total_experience_years',
    factKeys: new Set([
      'total_experience_years',
      'years_of_experience',
      'experience_years',
    ]),
    pattern: /\b(?:total\s+)?years?\s+of\s+(?:relevant\s+|work\s+|total\s+)?experience\b/i,
  },
];

function normalizeIdentifier(raw) {
  return String(raw ?? '')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/[-_./]+/g, ' ')
    .replace(/\b(?:input|field|box|txt|ctl)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeFactToken(raw) {
  return String(raw ?? '')
    .toLowerCase()
    .replace(/['’]s\b/g, '')
    .replace(/\([^)]*\)/g, ' ')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

function normalizeComparableValue(raw) {
  return String(raw ?? '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

function formatDocumentFactSourceLabel(fact) {
  const filename =
    typeof fact.source_filename === 'string' ? fact.source_filename.trim() : '';
  const label =
    typeof fact.fact_label === 'string' && fact.fact_label.trim().length > 0
      ? fact.fact_label.trim()
      : typeof fact.fact_key === 'string'
        ? fact.fact_key.replace(/_/g, ' ').trim()
        : '';

  if (filename && label) {
    return `${filename} — ${label}`;
  }
  if (filename) {
    return filename;
  }
  if (label) {
    return `Approved Fact — ${label}`;
  }
  return 'Approved Document Fact';
}

function matchProfileKeyForText(text, fieldType) {
  if (!text || text.length > 90) {
    return null;
  }

  if (NON_PROFILE_QUESTION_REGEX.test(text)) {
    return null;
  }

  for (const rule of TIER1_RULES) {
    if (rule.allowedTypes && !rule.allowedTypes.has(fieldType)) {
      continue;
    }
    if (rule.exclude && rule.exclude.test(text)) {
      continue;
    }
    if (rule.pattern.test(text)) {
      return rule.key;
    }
  }

  return null;
}

function resolveTier1ProfileKey(field) {
  if (NON_SCALAR_FIELD_TYPES.has(field.field_type)) {
    return null;
  }

  const label = String(field.label_text || '').trim();
  if (NON_PROFILE_QUESTION_REGEX.test(label)) {
    return null;
  }

  const fromLabel = matchProfileKeyForText(label, field.field_type);
  if (fromLabel) {
    return fromLabel;
  }

  const automationId = String(field.automation_id || '').trim();
  if (automationId.length > 0 && GENERIC_LABEL_REGEX.test(label)) {
    const normalizedId = normalizeIdentifier(automationId);
    const fromAutomationId = matchProfileKeyForText(
      normalizedId,
      field.field_type,
    );
    if (fromAutomationId) {
      return fromAutomationId;
    }
  }

  if (GENERIC_LABEL_REGEX.test(label)) {
    if (field.field_type === 'email') {
      return 'email';
    }
    if (field.field_type === 'tel') {
      return 'phone_number';
    }
  }

  return null;
}

function resolveCanonicalFactKey(field) {
  const label = String(field.label_text || '').trim();
  const automationId = normalizeIdentifier(field.automation_id || '');
  const combined = `${label} ${automationId}`.trim();

  for (const rule of DOCUMENT_FACT_RULES) {
    if (rule.pattern.test(label) || (automationId && rule.pattern.test(automationId))) {
      return rule;
    }
  }

  // Fallback to checking normalized token against known canonical factKeys
  const normalizedLabel = normalizeFactToken(label);
  const normalizedAuto = normalizeFactToken(automationId);
  for (const rule of DOCUMENT_FACT_RULES) {
    if (
      rule.factKeys.has(normalizedLabel) ||
      (normalizedAuto && rule.factKeys.has(normalizedAuto))
    ) {
      return rule;
    }
  }

  return combined ? null : null;
}

function filterUsableApprovedFacts(approvedFacts) {
  if (!Array.isArray(approvedFacts)) {
    return [];
  }
  return approvedFacts.filter((fact) => {
    if (!fact || typeof fact !== 'object') {
      return false;
    }
    const status = fact.approval_status;
    if (status && status !== 'approved') {
      return false;
    }
    const val =
      typeof fact.fact_value === 'string' ? fact.fact_value.trim() : '';
    return val.length > 0;
  });
}

function findMatchingApprovedFacts(field, usableFacts, profileKey) {
  if (usableFacts.length === 0) {
    return { matchedFacts: [], canonicalKey: profileKey };
  }

  const factRule = resolveCanonicalFactKey(field);
  const normalizedLabel = normalizeFactToken(field.label_text || '');
  const normalizedAuto = normalizeFactToken(field.automation_id || '');
  const matches = [];

  for (const fact of usableFacts) {
    const normKey = normalizeFactToken(fact.fact_key || '');
    const normFactLabel = normalizeFactToken(fact.fact_label || '');
    let isMatch = false;

    if (factRule && (factRule.factKeys.has(normKey) || factRule.factKeys.has(normFactLabel))) {
      isMatch = true;
    } else if (profileKey && normKey === normalizeFactToken(profileKey)) {
      isMatch = true;
    } else if (
      normalizedLabel.length >= 4 &&
      (normKey === normalizedLabel ||
        (normFactLabel.length >= 4 && normFactLabel === normalizedLabel))
    ) {
      isMatch = true;
    } else if (
      normalizedAuto.length >= 4 &&
      normKey === normalizedAuto &&
      GENERIC_LABEL_REGEX.test(String(field.label_text || '').trim())
    ) {
      isMatch = true;
    }

    if (isMatch) {
      matches.push(fact);
    }
  }

  return {
    matchedFacts: matches,
    canonicalKey: factRule?.canonicalKey || profileKey || normalizedLabel || null,
  };
}

function buildFieldCandidates(field, profile, usableFacts) {
  const candidates = [];
  const profileKey = profile ? resolveTier1ProfileKey(field) : null;

  if (profile && profileKey) {
    const rawValue = profile[profileKey];
    const proposedValue =
      typeof rawValue === 'string'
        ? rawValue.trim()
        : typeof rawValue === 'number'
          ? String(rawValue)
          : '';
    if (proposedValue.length > 0) {
      candidates.push({
        value: proposedValue,
        source_type: 'profile',
        source_label: 'Local Profile',
        confidence: 0.98,
        matched_key: profileKey,
      });
    }
  }

  const { matchedFacts, canonicalKey } = findMatchingApprovedFacts(
    field,
    usableFacts,
    profileKey,
  );

  for (const fact of matchedFacts) {
    const val = String(fact.fact_value || '').trim();
    if (!val) {
      continue;
    }
    const rawConf =
      typeof fact.confidence === 'number' && Number.isFinite(fact.confidence)
        ? Math.min(0.99, Math.max(0.5, fact.confidence))
        : 0.94;
    candidates.push({
      value: val,
      source_type: 'document_fact',
      source_label: formatDocumentFactSourceLabel(fact),
      confidence: rawConf,
      matched_key: canonicalKey || fact.fact_key || null,
      supporting_evidence_id: fact.fact_id || null,
    });
  }

  return candidates;
}

/**
 * Strips empty optional keys (empty automation_id, empty options array,
 * false required, empty section_header) before estimating compact token count.
 */
export function estimateCompactPayloadTokens(fields) {
  if (!Array.isArray(fields) || fields.length === 0) {
    return 0;
  }

  const compact = fields.map((field) => {
    const entry = {
      field_uid: field.field_uid,
      label_text: field.label_text,
      field_type: field.field_type,
    };

    if (String(field.section_header || '').trim().length > 0) {
      entry.section_header = field.section_header;
    }
    if (String(field.automation_id || '').trim().length > 0) {
      entry.automation_id = field.automation_id;
    }
    if (Array.isArray(field.options) && field.options.length > 0) {
      entry.options = field.options;
    }
    if (field.required) {
      entry.required = true;
    }

    return entry;
  });

  return Math.ceil(JSON.stringify(compact).length / 4);
}

/**
 * Runs <1ms local Tier 1 heuristics, approved document-fact matching,
 * cross-source conflict detection, Guardrail #4 blocking, and file upload
 * classification.
 *
 * Accepts either a full `distillResult` object or a plain `fields` array.
 *
 * @param {object | Array<object>} distillResultOrFields
 * @param {object | null} profile
 * @param {Array<object>} [approvedFacts]
 */
export function runTier1Matching(
  distillResultOrFields,
  profile,
  approvedFacts = [],
) {
  const startMs =
    typeof performance !== 'undefined' && typeof performance.now === 'function'
      ? performance.now()
      : Date.now();

  const isArrayInput = Array.isArray(distillResultOrFields);
  const fields = isArrayInput
    ? distillResultOrFields
    : Array.isArray(distillResultOrFields?.fields)
      ? distillResultOrFields.fields
      : [];
  const portal_domain = isArrayInput
    ? 'unknown'
    : distillResultOrFields?.portal_domain || 'unknown';
  const skipped_hidden_count = isArrayInput
    ? 0
    : distillResultOrFields?.skipped_hidden_count || 0;
  const skipped_sensitive_count = isArrayInput
    ? 0
    : distillResultOrFields?.skipped_sensitive_count || 0;
  const raw_estimated_tokens = isArrayInput
    ? estimateCompactPayloadTokens(fields)
    : distillResultOrFields?.estimated_tokens || 0;

  const usableFacts = filterUsableApprovedFacts(approvedFacts);
  const evaluated_fields = [];
  const unresolved_fields = [];

  let tier1_matched_count = 0;
  let conflict_count = 0;
  let guardrail_blocked_count = 0;
  let file_upload_count = 0;

  for (const field of fields) {
    const labelText = String(field.label_text || '');
    const automationId = String(field.automation_id || '');

    // 1. Guardrail #4: Passwords, OTPs, legal attestations & sensitive/EEO fields
    if (
      field.field_type === 'password' ||
      LEGAL_AND_SENSITIVE_REGEX.test(labelText) ||
      LEGAL_AND_SENSITIVE_REGEX.test(automationId)
    ) {
      guardrail_blocked_count += 1;
      evaluated_fields.push({
        field,
        decision: 'GUARDRAIL_BLOCK',
        proposed_value: null,
        confidence_score: 0,
        action: 'NEEDS_USER_INPUT',
        source_type: 'guardrail',
        source_label: 'Guardrail #4 — Legal/Sensitive Block',
        conflict_warning: null,
        alternatives: [],
        reason: 'Guardrail #4: Legal attestation or sensitive field blocked',
      });
      continue;
    }

    // 2. Local file uploads (DataTransfer in Module E5)
    if (field.field_type === 'file') {
      file_upload_count += 1;
      evaluated_fields.push({
        field,
        decision: 'FILE_UPLOAD',
        proposed_value: null,
        confidence_score: 0.95,
        action: 'FILE_UPLOAD',
        source_type: 'local_file',
        source_label: 'Local IndexedDB PDF',
        conflict_warning: null,
        alternatives: [],
        reason: 'Handled locally via DataTransfer (Module E5)',
      });
      continue;
    }

    // 3. Collect all local profile + approved document fact candidates
    const candidates = buildFieldCandidates(field, profile, usableFacts);

    if (candidates.length > 0) {
      // Deduplicate by normalized value to distinguish agreement from real conflict
      const uniqueByValue = new Map();
      for (const cand of candidates) {
        const key = normalizeComparableValue(cand.value);
        const existing = uniqueByValue.get(key);
        if (!existing || cand.confidence > existing.confidence) {
          uniqueByValue.set(key, cand);
        }
      }

      const distinctCandidates = Array.from(uniqueByValue.values());

      if (distinctCandidates.length >= 2) {
        // Real conflict across sources — NEVER silently overwrite
        conflict_count += 1;
        const primary = distinctCandidates[0];
        evaluated_fields.push({
          field,
          decision: 'TIER_1_CONFLICT',
          matched_key: primary.matched_key,
          proposed_value: primary.value,
          confidence_score: 0.65,
          action: 'ghost_text',
          source_type: primary.source_type,
          source_label: primary.source_label,
          conflict_warning: CONFLICT_WARNING_MESSAGE,
          alternatives: distinctCandidates.map((cand) => ({
            value: cand.value,
            source_label: cand.source_label,
            confidence: cand.confidence,
          })),
        });
        continue;
      }

      // Single unambiguous source match
      const winner = distinctCandidates[0];
      tier1_matched_count += 1;
      evaluated_fields.push({
        field,
        decision: 'TIER_1_MATCH',
        matched_key: winner.matched_key,
        proposed_value: winner.value,
        confidence_score: winner.confidence,
        action: 'AUTO_FILL',
        source_type: winner.source_type,
        source_label: winner.source_label,
        supporting_evidence_id: winner.supporting_evidence_id || null,
        conflict_warning: null,
        alternatives: [],
      });
      continue;
    }

    // 4. Unmatched -> never invent values; leave blank & queue for optional backend mapping
    unresolved_fields.push(field);
    evaluated_fields.push({
      field,
      decision: 'UNRESOLVED_BACKEND',
      proposed_value: null,
      confidence_score: 0,
      action: 'manual_required',
      source_type: null,
      source_label: null,
      conflict_warning: null,
      alternatives: [],
    });
  }

  const endMs =
    typeof performance !== 'undefined' && typeof performance.now === 'function'
      ? performance.now()
      : Date.now();
  const tier1_elapsed_ms = Number((endMs - startMs).toFixed(2));
  const backend_estimated_tokens =
    estimateCompactPayloadTokens(unresolved_fields);

  return {
    portal_domain,
    total_fields: fields.length,
    evaluated_fields,
    unresolved_fields,
    tier1_matched_count,
    conflict_count,
    guardrail_blocked_count,
    file_upload_count,
    unresolved_count: unresolved_fields.length,
    skipped_hidden_count,
    skipped_sensitive_count,
    raw_estimated_tokens,
    backend_estimated_tokens,
    tier1_elapsed_ms,
  };
}
