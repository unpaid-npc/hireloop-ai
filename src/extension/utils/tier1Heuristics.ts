import type {
  CandidateLocalProfile,
  DistilledField,
  DistillResult,
  EvaluatedField,
  FieldType,
  Tier1PipelineResult,
} from './types';

/**
 * Guardrail #4: Block legal attestations, signatures, compliance disclosures,
 * government/financial identifiers, and EEO/demographic fields from automated fill.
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

const NON_PROFILE_QUESTION_REGEX =
  /\b(?:expected\s+(?:annual\s+)?(?:ctc|salary|compensation)|current\s+(?:ctc|salary|compensation)|salary|compensation|\bctc\b|notice\s+period|years?\s+of\s+(?:production\s+)?experience|how\s+many\s+years|visa|sponsorship|work\s+authorization|authorized\s+to\s+work|citizenship|relocat(?:e|ion)|referral|referred\s+by|reference|emergency\s+contact|supervisor|manager|recruiter|how\s+did\s+you\s+hear|why\s+do\s+you|describe\s+a)\b/i;

const GENERIC_LABEL_REGEX =
  /^(?:unlabeled\s+field|url|link|website|profile|contact|location|address|name|phone|number|code|field|input|value|text)$/i;

const NON_SCALAR_FIELD_TYPES = new Set<FieldType>([
  'textarea',
  'checkbox',
  'radio',
  'file',
]);

interface Tier1Rule {
  key: keyof CandidateLocalProfile;
  pattern: RegExp;
  exclude?: RegExp;
  allowedTypes?: ReadonlySet<FieldType>;
}

const TEXT_LIKE_TYPES: ReadonlySet<FieldType> = new Set<FieldType>([
  'text',
  'email',
  'tel',
  'url',
  'number',
  'combobox',
]);

const SELECT_OR_TEXT_TYPES: ReadonlySet<FieldType> = new Set<FieldType>([
  'text',
  'select',
  'combobox',
]);

const TIER1_RULES: readonly Tier1Rule[] = [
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
    exclude: /\b(?:reference|manager|supervisor|emergency|company|school)\b/i,
    allowedTypes: TEXT_LIKE_TYPES,
  },
  {
    key: 'middle_name',
    pattern: /\bmiddle\s*name\b|\bmname\b/i,
    exclude: /\b(?:reference|manager|supervisor|emergency)\b/i,
    allowedTypes: TEXT_LIKE_TYPES,
  },
  {
    key: 'last_name',
    pattern: /\b(?:last|family|sur)\s*name\b|\blname\b/i,
    exclude: /\b(?:reference|manager|supervisor|emergency|company|school)\b/i,
    allowedTypes: TEXT_LIKE_TYPES,
  },
  {
    key: 'full_name',
    pattern:
      /^(?:full\s*name|your\s*name|legal\s*name|candidate\s*name|applicant\s*name|name)$/i,
    allowedTypes: TEXT_LIKE_TYPES,
  },
  {
    key: 'phone_number',
    pattern:
      /\b(?:phone(?:\s+number)?|mobile(?:\s+(?:phone|number))?|cell(?:\s+(?:phone|number))?|telephone(?:\s+number)?|contact\s+number)\b/i,
    exclude: /\b(?:code|country\s+code|dial|ext|extension|screen|interview|emergency|reference)\b/i,
    allowedTypes: TEXT_LIKE_TYPES,
  },
  {
    key: 'street_address',
    pattern:
      /\b(?:street\s+address|address\s+line\s*1|mailing\s+address|home\s+address|residential\s+address|street)\b|^address$/i,
    exclude: /\b(?:e-?mail|web|ip|url|line\s*2)\b/i,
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

function normalizeIdentifier(raw: string): string {
  return raw
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/[-_./]+/g, ' ')
    .replace(/\b(?:input|field|box|txt|ctl)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function matchProfileKeyForText(
  text: string,
  fieldType: FieldType,
): keyof CandidateLocalProfile | null {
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

function resolveTier1ProfileKey(
  field: DistilledField,
): keyof CandidateLocalProfile | null {
  if (NON_SCALAR_FIELD_TYPES.has(field.field_type)) {
    return null;
  }

  const label = field.label_text.trim();
  if (NON_PROFILE_QUESTION_REGEX.test(label)) {
    return null;
  }

  // Primary match on sanitized label_text
  const fromLabel = matchProfileKeyForText(label, field.field_type);
  if (fromLabel) {
    return fromLabel;
  }

  // Fallback to normalized automation_id only when label_text is generic
  if (
    field.automation_id.trim().length > 0 &&
    GENERIC_LABEL_REGEX.test(label)
  ) {
    const normalizedId = normalizeIdentifier(field.automation_id);
    const fromAutomationId = matchProfileKeyForText(
      normalizedId,
      field.field_type,
    );
    if (fromAutomationId) {
      return fromAutomationId;
    }
  }

  // Type-based fallback when label is explicitly generic (e.g., unlabeled email/tel input)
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

/**
 * Strips empty optional keys (empty automation_id, empty options array,
 * false required, empty section_header) before estimating compact token count.
 */
export function estimateCompactPayloadTokens(fields: DistilledField[]): number {
  if (fields.length === 0) {
    return 0;
  }

  const compact = fields.map((field) => {
    const entry: Record<string, unknown> = {
      field_uid: field.field_uid,
      label_text: field.label_text,
      field_type: field.field_type,
    };

    if (field.section_header.trim().length > 0) {
      entry.section_header = field.section_header;
    }
    if (field.automation_id.trim().length > 0) {
      entry.automation_id = field.automation_id;
    }
    if (field.options.length > 0) {
      entry.options = field.options;
    }
    if (field.required) {
      entry.required = true;
    }

    return entry;
  });

  return Math.ceil(JSON.stringify(compact).length / 4);
}

export function runTier1Matching(
  distillResult: DistillResult,
  profile: CandidateLocalProfile | null,
): Tier1PipelineResult {
  const startMs = performance.now();

  const evaluated_fields: EvaluatedField[] = [];
  const unresolved_fields: DistilledField[] = [];

  let tier1_matched_count = 0;
  let guardrail_blocked_count = 0;
  let file_upload_count = 0;

  for (const field of distillResult.fields) {
    // 1. Guardrail #4: Legal attestations & sensitive/EEO fields
    if (LEGAL_AND_SENSITIVE_REGEX.test(field.label_text)) {
      guardrail_blocked_count += 1;
      evaluated_fields.push({
        field,
        decision: 'GUARDRAIL_BLOCK',
        confidence_score: 0,
        action: 'NEEDS_USER_INPUT',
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
        confidence_score: 0.95,
        action: 'FILE_UPLOAD',
        reason: 'Handled locally via DataTransfer (Module E5)',
      });
      continue;
    }

    // 3. Tier 1 local heuristics against cached CandidateLocalProfile
    if (profile) {
      const matchedKey = resolveTier1ProfileKey(field);
      const rawValue = matchedKey ? profile[matchedKey] : undefined;
      const proposedValue =
        typeof rawValue === 'string' ? rawValue.trim() : '';

      if (matchedKey && proposedValue.length > 0) {
        tier1_matched_count += 1;
        evaluated_fields.push({
          field,
          decision: 'TIER_1_MATCH',
          matched_key: matchedKey,
          proposed_value: proposedValue,
          confidence_score: 0.98,
          action: 'AUTO_FILL',
        });
        continue;
      }
    }

    // 4. Unresolved -> queue for backend RAG / LLM mapping
    unresolved_fields.push(field);
    evaluated_fields.push({
      field,
      decision: 'UNRESOLVED_BACKEND',
      confidence_score: 0,
      action: 'PENDING_BACKEND',
    });
  }

  const tier1_elapsed_ms = Number((performance.now() - startMs).toFixed(2));
  const backend_estimated_tokens =
    estimateCompactPayloadTokens(unresolved_fields);

  return {
    portal_domain: distillResult.portal_domain,
    total_fields: distillResult.fields.length,
    evaluated_fields,
    unresolved_fields,
    tier1_matched_count,
    guardrail_blocked_count,
    file_upload_count,
    unresolved_count: unresolved_fields.length,
    skipped_hidden_count: distillResult.skipped_hidden_count,
    skipped_sensitive_count: distillResult.skipped_sensitive_count,
    raw_estimated_tokens: distillResult.estimated_tokens,
    backend_estimated_tokens,
    tier1_elapsed_ms,
  };
}
