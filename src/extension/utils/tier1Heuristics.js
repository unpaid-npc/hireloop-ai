/**
 * Guardrail #4: Block legal attestations, signatures, compliance disclosures,
 * passwords/OTPs, government/financial identifiers, and EEO/demographic fields.
 */
export const LEGAL_AND_SENSITIVE_REGEX = new RegExp(
  [
    // Legal attestations, terms & signatures
    '\\bi\\s+certify\\b',
    '\\belectronic\\s+signature\\b',
    '\\be-?signature\\b',
    '\\bnon[-\\s]?compete\\b',
    '\\bcriminal\\s+(?:history|record|conviction)\\b',
    '\\bfelony\\b',
    '\\bbackground\\s+check\\s+consent\\b',
    '\\bconsent\\s+to\\s+(?:a\\s+)?background\\s+check\\b',
    '\\bunder\\s+penalty\\s+of\\s+perjury\\b',
    '\\bperjury\\b',
    '\\backnowledge\\s+and\\s+agree\\b',
    '\\bauthorize\\s+verification\\b',
    '\\bterms\\s+(?:and|&)\\s+conditions\\b',
    '\\bterms\\s+of\\s+(?:service|use)\\b',
    '\\bprivacy\\s+policy\\b',
    '\\bi\\s+(?:agree|accept|attest|declare)\\s+(?:to|that|the)\\b',
    '\\battestation\\b',
    // Auth & anti-bot secrets
    '\\bpassword\\b',
    '\\bpasscode\\b',
    '\\bone[-\\s]?time\\s+(?:code|password|passcode)\\b',
    '\\botp\\b',
    '\\b2fa\\b',
    '\\btwo[-\\s]?factor\\b',
    '\\bmfa\\s+code\\b',
    '\\bverification\\s*code\\b',
    '\\bsecurity\\s*code\\b',
    '\\bcaptcha\\b',
    '\\b(?:atm|card|upi|security)\\s+pin\\b',
    '\\bpin\\s+number\\b',
    // Payment cards & banking (strict Guardrail #4 priority: block any card/credit/debit/bank/routing field)
    '\\bcard\\b',
    '\\bcredit\\b',
    '\\bdebit\\b',
    '\\bcredit\\s+card\\b',
    '\\bdebit\\s+card\\b',
    '\\bpayment\\s+card\\b',
    '\\bcard\\s*(?:number|no\\.?)\\b',
    '\\bcardholder\\b',
    '\\bcc[-_\\s]?(?:num|number|exp|cvv|cvc)\\b',
    '\\bcvv\\b',
    '\\bcvc\\b',
    '\\bcsc\\b',
    '\\bcard\\s+(?:security|verification|expiration|expiry)\\b',
    '\\b(?:card\\s+)?expir(?:ation|y)(?:\\s+(?:date|month|year))?\\b',
    '\\bexp[-_\\s]?(?:date|month|year|mm|yy)\\b',
    '\\bvalid\\s+thru\\b',
    '\\bissuing\\s+bank\\b',
    '\\b(?:bank|checking|savings)\\s+account\\b',
    '\\baccount\\s+(?:number|no\\.?)\\b',
    '\\brouting\\b',
    '\\brouting\\s+number\\b',
    '\\biban\\b',
    '\\bswift\\s+code\\b',
    '\\bifsc\\b',
    '\\bsort\\s+code\\b',
    // Government IDs & financial identifiers
    '\\bsocial\\s+security\\b',
    '\\bssn\\b',
    '\\bpassport\\b',
    '\\bpassport\\s+(?:number|no\\.?|id)\\b',
    '\\bdriver[\'’]?s?\\s+licen[cs]e\\b',
    '\\bdriving\\s+licen[cs]e\\b',
    '\\bdl\\s+(?:number|no\\.?)\\b',
    '\\bgovernment\\s+id\\b',
    '\\bnational\\s+id\\b',
    '\\btax\\s+id\\b',
    '\\baadhaar\\b',
    '\\baadhar\\b',
    '\\bpan\\s+(?:number|card|no\\.?)\\b',
    // EEO & protected demographics
    '\\brace\\b',
    '\\bethnicity\\b',
    '\\bsex\\b',
    '\\bgender\\b',
    '\\bgender\\s+identity\\b',
    '\\bveteran\\s+status\\b',
    '\\bdisability\\s+status\\b',
  ].join('|'),
  'i',
);

const SENSITIVE_SECTION_REGEX =
  /\b(?:credit\s+card|debit\s+card|payment\s+card|billing\s+card|bank\s+account|payment\s+(?:details|info|information|method)|card\s+(?:details|info|information))\b/i;

/**
 * Guardrail #4 strict check across label, automation_id, placeholder, and
 * payment/card section headers. Always runs BEFORE any Tier 1 heuristic matching.
 */
export function isSensitiveField(field) {
  if (!field) {
    return false;
  }
  if (String(field.field_type || '').toLowerCase() === 'password') {
    return true;
  }
  const labelText = String(field.label_text || '');
  const automationId = String(field.automation_id || '');
  const placeholder = String(field.placeholder || '');
  const sectionHeader = String(field.section_header || '');
  return (
    LEGAL_AND_SENSITIVE_REGEX.test(labelText) ||
    LEGAL_AND_SENSITIVE_REGEX.test(automationId) ||
    LEGAL_AND_SENSITIVE_REGEX.test(placeholder) ||
    SENSITIVE_SECTION_REGEX.test(sectionHeader)
  );
}

export const AUTOFILL_SOURCE_MODES = Object.freeze({
  VAULT_ONLY: 'vault_only',
  VAULT_PLUS_SITE_MEMORY: 'vault_plus_site_memory',
});

const CONFLICT_WARNING_MESSAGE =
  'Conflicting values found across sources — choose one before submitting';

const NON_PROFILE_QUESTION_REGEX =
  /\b(?:expected\s+(?:annual\s+)?(?:ctc|salary|compensation)|current\s+(?:ctc|salary|compensation)|salary|compensation|\bctc\b|notice\s+period|years?\s+of\s+(?:production\s+)?experience|how\s+many\s+years|visa|sponsorship|work\s+authorization|authorized\s+to\s+work|citizenship|relocat(?:e|ion)|referral|referred\s+by|reference|emergency\s+contact|supervisor|manager|recruiter|how\s+did\s+you\s+hear|why\s+do\s+you|describe\s+a)\b/i;

const GENERIC_LABEL_REGEX =
  /^(?:unlabeled\s+field|url|link|profile|contact|location|address|name|phone|number|code|field|input|value|text)$/i;

const NON_SCALAR_FIELD_TYPES = new Set([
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

const ADDRESS_FIELD_TYPES = new Set([...TEXT_LIKE_TYPES, 'textarea']);

const SELECT_OR_TEXT_TYPES = new Set(['text', 'select', 'combobox']);
const SELECT_TEXT_OR_NUMBER_TYPES = new Set(['text', 'select', 'combobox', 'number']);

const COUNTRY_ANTICIPATE_WORK_GROUP_REGEX =
  /\b(?:country\s+or\s+countries(?:\s+you)?\s+(?:anticipate|plan|expect|intend)\s+working|countries\s+(?:you|where\s+you)\s+(?:anticipate|plan|expect|intend)\s+working|work\s+location\s+countr(?:y|ies))\b/i;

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
      /\b(?:portfolio|personal\s+(?:web\s*site|site|url)|web\s*site(?:\s+url)?|homepage|home\s*page|blog(?:\s+url)?)\b/i,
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
    pattern: /\b(?:(?:preferred|chosen|legal)\s+)?(?:first|given)\s*name\b|\bfname\b/i,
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
      /\b(?:street\s+address|address\s+line\s*1|current\s+(?:residential\s+)?address|mailing\s+address|home\s+address|residential\s+address|street)\b|^address$/i,
    exclude: /\b(?:e-?mail|web|ip|url|line\s*2|permanent)\b/i,
    allowedTypes: ADDRESS_FIELD_TYPES,
  },
  {
    key: 'pincode',
    pattern:
      /\b(?:pin\s*code|postal\s*code|zip\s*code|zip\s*\/?\s*postal(?:\s*code)?|post\s*code)\b|^zip(?:\s*\/\s*postal)?$/i,
    exclude: /\b(?:file|archive)\b/i,
    allowedTypes: TEXT_LIKE_TYPES,
  },
  {
    key: 'city',
    pattern:
      /^(?:city|current\s+city|city\s*\/?\s*town|town\s*\/?\s*city|location\s*\(?city\)?|city\s*\/\s*location|work\s+location|payroll\s+location)$|\b(?:current\s+city|payroll\s+location|work\s+location|where\s+do\s+you\s+plan\s+on\s+working\s+from|location\s*\(?city\)?|\bcity\b)\b/i,
    exclude: /\b(?:preferred\s+relocat|relocat|office\s+address)\b/i,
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
      /^(?:country|country\s*\/?\s*region|country\s+of\s+residence|current\s+country)\b|\b(?:please\s+select\s+the\s+country\s+where\s+you\s+currently\s+reside|country\s+where\s+you\s+currently\s+reside|country\s+of\s+residence|which\s+country\s+do\s+you\s+(?:currently\s+)?(?:reside|live))\b/i,
    exclude: /\b(?:code|dial|phone|citizenship|visa|sponsor|work\s+authorization|anticipate\s+working)\b/i,
    allowedTypes: SELECT_OR_TEXT_TYPES,
  },
  {
    key: 'current_company',
    pattern:
      /\b(?:who\s+is\s+your\s+current\s+(?:or\s+previous\s+)?employer|current\s+(?:or\s+previous|\/\s*previous|or\s+most\s+recent)?\s*(?:company|employer|organization)|most\s+recent\s+(?:company|employer)|previous\s+employer|company\s+name|employer\s+name)\b|^company$|^employer$/i,
    exclude: /\b(?:website|url|size|address|phone|why)\b/i,
    allowedTypes: TEXT_LIKE_TYPES,
  },
  {
    key: 'current_title',
    pattern:
      /\b(?:what\s+is\s+your\s+current\s+(?:or\s+previous\s+)?(?:job\s+)?title|current\s+(?:or\s+previous|\/\s*previous)?\s*(?:job\s+)?title|current\s+(?:or\s+previous\s+)?(?:role|position)|job\s+title|most\s+recent\s+(?:job\s+)?title|preferred\s+role|target\s+role)\b|^(?:position|role|job\s+title)$/i,
    exclude: /\b(?:mr|mrs|ms|salutation|prefix|courtesy)\b/i,
    allowedTypes: TEXT_LIKE_TYPES,
  },
  {
    key: 'university_name',
    pattern: /\b(?:school(?:\s+name)?|university(?:\s+name)?|college(?:\s+name)?|institution(?:\s+name)?|alma\s+mater)\b/i,
    exclude: /\b(?:high\s+school|email|address|phone|degree|gpa|major|discipline|graduation|year)\b/i,
    allowedTypes: SELECT_OR_TEXT_TYPES,
  },
  {
    key: 'highest_degree',
    pattern: /\b(?:highest\s+degree|degree(?:\s+(?:level|type|earned))?|education\s+level|level\s+of\s+education)\b/i,
    exclude: /\b(?:discipline|major|field\s+of\s+study|gpa|year|date|school|university)\b/i,
    allowedTypes: SELECT_OR_TEXT_TYPES,
  },
  {
    key: 'discipline',
    pattern: /\b(?:discipline|major|field\s+of\s+study|area\s+of\s+study|specialization|concentration|academic\s+branch)\b/i,
    exclude: /\b(?:degree\s+level|gpa|year|date)\b/i,
    allowedTypes: SELECT_OR_TEXT_TYPES,
  },
  {
    key: 'undergraduate_cgpa',
    pattern: /\b(?:undergraduate\s+c?gpa|c?gpa\s*\(?undergraduate\)?|overall\s+c?gpa|\bc?gpa\b)\b/i,
    exclude: /\b(?:high\s+school|secondary|10th|12th)\b/i,
    allowedTypes: SELECT_TEXT_OR_NUMBER_TYPES,
  },
  {
    key: 'graduation_year',
    pattern: /\b(?:graduation\s+year|year\s+of\s+graduation|expected\s+graduation(?:\s+year)?|passing\s+year|end\s+year)\b/i,
    exclude: /\b(?:birth|dob|card|expir)\b/i,
    allowedTypes: SELECT_TEXT_OR_NUMBER_TYPES,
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
  {
    canonicalKey: 'work_authorization_question',
    factKeys: new Set([
      'work_authorization',
      'work_auth',
      'employment_authorization',
      'visa_status',
    ]),
    pattern:
      /\b(?:legally\s+authorized\s+to\s+work|authorized\s+to\s+work|eligible\s+to\s+work|right\s+to\s+work)\b/i,
  },
  {
    canonicalKey: 'visa_sponsorship',
    factKeys: new Set([
      'visa_sponsorship',
      'requires_visa_sponsorship',
      'sponsorship_required',
      'work_authorization',
      'work_auth',
      'employment_authorization',
    ]),
    pattern:
      /\b(?:visa\s*sponsorship|require(?:s)?\s+(?:now\s+or\s+in\s+the\s+future\s+)?(?:visa\s+|work\s+|employment\s+)?sponsorship|will\s+you\s+(?:now\s+or\s+in\s+the\s+future\s+)?require\b[\s\S]{0,60}\bsponsorship|need\s+(?:visa\s+)?sponsorship)\b/i,
  },
  {
    canonicalKey: 'nationality',
    factKeys: new Set(['nationality', 'citizenship', 'citizenship_status']),
    pattern: /\b(?:citizenship(?:\s+status)?|nationality)\b/i,
  },
  {
    canonicalKey: 'university_name',
    factKeys: new Set([
      'university_name',
      'university',
      'school',
      'school_name',
      'college',
      'college_name',
      'institution',
      'alma_mater',
    ]),
    pattern: /\b(?:school(?:\s+name)?|university(?:\s+name)?|college(?:\s+name)?|institution(?:\s+name)?|alma\s+mater)\b/i,
  },
  {
    canonicalKey: 'highest_degree',
    factKeys: new Set([
      'highest_degree',
      'degree',
      'degree_level',
      'education_level',
    ]),
    pattern: /\b(?:highest\s+degree|degree(?:\s+(?:level|type|earned))?|education\s+level|level\s+of\s+education)\b/i,
  },
  {
    canonicalKey: 'discipline',
    factKeys: new Set([
      'discipline',
      'major',
      'field_of_study',
      'area_of_study',
      'specialization',
      'branch',
    ]),
    pattern: /\b(?:discipline|major|field\s+of\s+study|area\s+of\s+study|specialization|concentration|academic\s+branch)\b/i,
  },
  {
    canonicalKey: 'undergraduate_cgpa',
    factKeys: new Set([
      'undergraduate_cgpa',
      'undergraduate_gpa',
      'cgpa',
      'gpa',
    ]),
    pattern: /\b(?:undergraduate\s+c?gpa|c?gpa\s*\(?undergraduate\)?|overall\s+c?gpa|\bc?gpa\b)\b/i,
  },
  {
    canonicalKey: 'graduation_year',
    factKeys: new Set([
      'graduation_year',
      'year_of_graduation',
      'passing_year',
      'end_year',
    ]),
    pattern: /\b(?:graduation\s+year|year\s+of\s+graduation|expected\s+graduation(?:\s+year)?|passing\s+year)\b/i,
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

const TEN_DIGIT_PHONE_HINT_REGEX =
  /\b(?:10\s*-?\s*digits?|ten\s+digits?|mobile\s*\(?\s*10|without\s+country\s+code)\b/i;

/**
 * Strips whitespace, punctuation, and leading international/trunk prefixes
 * (+91, +1, 91, 0) and compares the trailing 10 subscriber digits so
 * "+91 98765 43210" and "98765 43210" normalize identically with zero conflict.
 */
export function normalizePhoneForComparison(raw) {
  const digits = String(raw ?? '').replace(/\D+/g, '');
  if (digits.length === 0) {
    return '';
  }
  if (digits.length >= 10) {
    return digits.slice(-10);
  }
  return digits;
}

/**
 * Formats phone values for strict 10-digit inputs (e.g. DemoQA "Mobile (10 Digits)"
 * or maxlength="10") into pure 10 digits without country code or spaces.
 */
export function formatPhoneForField(rawPhone, field = null) {
  const text = String(rawPhone ?? '').trim();
  if (!text) {
    return '';
  }
  const maxLen = Number(field?.max_length || 0);
  const descriptor = [
    field?.label_text || '',
    field?.placeholder || '',
    field?.automation_id || '',
  ].join(' ');
  const wantsTenDigits =
    (Number.isFinite(maxLen) && maxLen === 10) ||
    TEN_DIGIT_PHONE_HINT_REGEX.test(descriptor);

  if (wantsTenDigits) {
    const normalized10 = normalizePhoneForComparison(text);
    if (normalized10.length === 10) {
      return normalized10;
    }
  }
  return text;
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

function isGraduateOrDoctorateGpaLabel(text) {
  const withoutUndergrad = String(text ?? '').replace(/\bundergraduate\b/gi, '');
  return /\b(?:graduate|master'?s?|postgrad(?:uate)?|phd|ph\.d\.?|doctorate|doctoral|high\s+school|secondary|10th|12th)\b/i.test(
    withoutUndergrad,
  );
}

function matchProfileKeyForText(text, fieldType, sectionHeader = '') {
  if (!text || text.length > 150) {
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
    if (rule.key === 'undergraduate_cgpa' && isGraduateOrDoctorateGpaLabel(text)) {
      continue;
    }
    if (
      rule.key === 'graduation_year' &&
      /\bend\s+year\b/i.test(text) &&
      /\b(?:work|employ|experience|job|company)\b/i.test(sectionHeader)
    ) {
      continue;
    }
    if (rule.pattern.test(text)) {
      return rule.key;
    }
  }

  return null;
}

const DATE_VALUE_REGEX =
  /^(?:\d{1,2}\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\s+\d{2,4}|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\s+\d{1,2},?\s+\d{2,4}|\d{4}[-/]\d{1,2}[-/]\d{1,2}|\d{1,2}[-/]\d{1,2}[-/]\d{2,4}|\d{1,2}[-/]\d{4})$/i;

const DATE_FIELD_REGEX =
  /\b(?:date|dob|birth|born|start|end|graduat|availab|join|when|month|year|day|timeline|from|to)\b/i;

const EMAIL_VALUE_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const EMAIL_FIELD_REGEX = /\b(?:e-?mail|mail|contact|user\s*name|login)\b/i;

const URL_VALUE_REGEX = /^https?:\/\/\S+$/i;
const URL_FIELD_REGEX =
  /\b(?:url|link|website|site|portfolio|linkedin|github|profile|blog|homepage|social)\b/i;

/**
 * Prevents cross-type memory recall leaks (e.g. applying a date-formatted value
 * like "16 Dec 2026" onto a non-date text/autocomplete field like "Subjects").
 */
export function isValueSemanticallyCompatibleWithField(
  field,
  proposedValue,
  _sourceTypeOrTier = '',
) {
  if (typeof proposedValue !== 'string') {
    return false;
  }
  const val = proposedValue.trim();
  if (!val) {
    return false;
  }

  const fieldType = String(field?.field_type || 'text').toLowerCase();
  const label = String(field?.label_text || '').trim();
  const autoId = normalizeIdentifier(field?.automation_id || '');
  const descriptor = `${label} ${autoId}`.trim();

  if (DATE_VALUE_REGEX.test(val)) {
    if (fieldType !== 'date' && !DATE_FIELD_REGEX.test(descriptor)) {
      return false;
    }
  }

  if (EMAIL_VALUE_REGEX.test(val)) {
    if (fieldType !== 'email' && !EMAIL_FIELD_REGEX.test(descriptor)) {
      return false;
    }
  }

  if (URL_VALUE_REGEX.test(val)) {
    if (fieldType !== 'url' && !URL_FIELD_REGEX.test(descriptor)) {
      return false;
    }
  }

  if (fieldType === 'number' && !/\d/.test(val)) {
    return false;
  }

  return true;
}

const MONTH_NAMES_SHORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

const MONTH_NAMES_FULL = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const MONTH_TOKEN_MAP = {
  jan: 1,
  january: 1,
  feb: 2,
  february: 2,
  mar: 3,
  march: 3,
  apr: 4,
  april: 4,
  may: 5,
  jun: 6,
  june: 6,
  jul: 7,
  july: 7,
  aug: 8,
  august: 8,
  sep: 9,
  sept: 9,
  september: 9,
  oct: 10,
  october: 10,
  nov: 11,
  november: 11,
  dec: 12,
  december: 12,
};

function buildParsedDateObject(year, month, day) {
  if (
    !Number.isInteger(year) ||
    !Number.isInteger(month) ||
    !Number.isInteger(day) ||
    year < 1900 ||
    year > 2100 ||
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > 31
  ) {
    return null;
  }
  const dayStr = String(day);
  const dayPadded = dayStr.padStart(2, '0');
  const monthStr = String(month);
  const monthPadded = monthStr.padStart(2, '0');
  const yearStr = String(year);
  const monthShort = MONTH_NAMES_SHORT[month - 1];
  const monthFull = MONTH_NAMES_FULL[month - 1];
  return {
    day,
    month,
    year,
    dayStr,
    dayPadded,
    monthStr,
    monthPadded,
    yearStr,
    monthShort,
    monthFull,
    iso: `${yearStr}-${monthPadded}-${dayPadded}`,
    dmy: `${dayPadded}/${monthPadded}/${yearStr}`,
    mdy: `${monthPadded}/${dayPadded}/${yearStr}`,
    demoqa: `${dayPadded} ${monthShort} ${yearStr}`,
  };
}

/**
 * Parses DD/MM/YYYY, YYYY-MM-DD, MM/DD/YYYY, DD Mon YYYY, and Mon DD, YYYY
 * deterministically. When the first numeric part is > 12 (e.g. "14/08/1999"),
 * it is deterministically parsed as day=14, month=08 (August), year=1999.
 */
export function parseFlexibleDate(rawDate) {
  const text = String(rawDate ?? '').trim();
  if (!text) {
    return null;
  }

  const isoMatch = text.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
  if (isoMatch) {
    return buildParsedDateObject(
      Number.parseInt(isoMatch[1], 10),
      Number.parseInt(isoMatch[2], 10),
      Number.parseInt(isoMatch[3], 10),
    );
  }

  const dmyWordMatch = text.match(
    /^(\d{1,2})\s+([a-zA-Z]{3,9}),?\s+(\d{4})$/,
  );
  if (dmyWordMatch) {
    const mon = MONTH_TOKEN_MAP[dmyWordMatch[2].toLowerCase()];
    if (mon) {
      return buildParsedDateObject(
        Number.parseInt(dmyWordMatch[3], 10),
        mon,
        Number.parseInt(dmyWordMatch[1], 10),
      );
    }
  }

  const mdyWordMatch = text.match(
    /^([a-zA-Z]{3,9})\s+(\d{1,2}),?\s+(\d{4})$/,
  );
  if (mdyWordMatch) {
    const mon = MONTH_TOKEN_MAP[mdyWordMatch[1].toLowerCase()];
    if (mon) {
      return buildParsedDateObject(
        Number.parseInt(mdyWordMatch[3], 10),
        mon,
        Number.parseInt(mdyWordMatch[2], 10),
      );
    }
  }

  const slashMatch = text.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/);
  if (slashMatch) {
    const first = Number.parseInt(slashMatch[1], 10);
    const second = Number.parseInt(slashMatch[2], 10);
    const year = Number.parseInt(slashMatch[3], 10);

    if (first > 12 && second >= 1 && second <= 12) {
      return buildParsedDateObject(year, second, first);
    }
    if (second > 12 && first >= 1 && first <= 12) {
      return buildParsedDateObject(year, first, second);
    }
    // Default DD/MM/YYYY for ambiguous slash dates
    return buildParsedDateObject(year, second, first);
  }

  return null;
}

export function formatDateForField(parsedDate, field = null) {
  if (!parsedDate) {
    return '';
  }
  const fieldType = String(field?.field_type || 'text').toLowerCase();
  if (fieldType === 'date') {
    return parsedDate.iso;
  }

  const autoId = String(field?.automation_id || '').toLowerCase();
  const hint = [
    field?.placeholder || '',
    field?.label_text || '',
    field?.automation_id || '',
  ].join(' ');

  if (/yyyy[-/]mm[-/]dd/i.test(hint)) {
    return parsedDate.iso;
  }
  if (/mm[-/]dd[-/]yyyy/i.test(hint)) {
    return parsedDate.mdy;
  }
  if (/dd[-/]mm[-/]yyyy/i.test(hint)) {
    return parsedDate.dmy;
  }
  if (
    autoId.includes('dateofbirthinput') ||
    /dd\s+mmm\s+yyyy/i.test(hint)
  ) {
    return parsedDate.demoqa;
  }
  return parsedDate.dmy;
}

export function pickOptionForDatePart(part, parsedDate, options = []) {
  if (!parsedDate) {
    return '';
  }
  const optList = Array.isArray(options)
    ? options.map((o) => String(o || '').trim()).filter(Boolean)
    : [];

  if (part === 'month') {
    const exactCandidates = [
      parsedDate.monthFull.toLowerCase(),
      parsedDate.monthShort.toLowerCase(),
      parsedDate.monthPadded,
      parsedDate.monthStr,
    ];
    for (const candidate of exactCandidates) {
      const exact = optList.find((opt) => opt.toLowerCase() === candidate);
      if (exact) {
        return exact;
      }
    }
    const wordRegex = new RegExp(
      `\\b(?:${parsedDate.monthFull}|${parsedDate.monthShort})\\b`,
      'i',
    );
    const wordMatch = optList.find((opt) => wordRegex.test(opt));
    if (wordMatch) {
      return wordMatch;
    }
    const numMatch = optList.find((opt) => {
      const m = opt.match(/^0?(\d{1,2})\b/);
      return m && Number.parseInt(m[1], 10) === parsedDate.month;
    });
    if (numMatch) {
      return numMatch;
    }
    return parsedDate.monthPadded;
  }

  if (part === 'day') {
    const exact =
      optList.find((opt) => opt === parsedDate.dayPadded) ??
      optList.find((opt) => opt === parsedDate.dayStr) ??
      optList.find(
        (opt) => /^\d{1,2}$/.test(opt) && Number.parseInt(opt, 10) === parsedDate.day,
      );
    return exact || parsedDate.dayPadded;
  }

  if (part === 'year') {
    const exact = optList.find((opt) => opt === parsedDate.yearStr);
    return exact || parsedDate.yearStr;
  }

  return '';
}

const KNOWN_COUNTRY_NAMES = new Set([
  'india',
  'united states',
  'united states of america',
  'usa',
  'us',
  'united kingdom',
  'uk',
  'canada',
  'australia',
  'germany',
  'france',
  'singapore',
  'ireland',
  'netherlands',
  'japan',
  'united arab emirates',
  'uae',
]);

function extractCleanCityName(rawCity) {
  const text = String(rawCity ?? '').trim();
  if (!text) {
    return '';
  }
  const parts = text
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);
  return parts[0] || text;
}

/**
 * Parses combined Vault address/location facts such as:
 *   City: "Bengaluru, Karnataka, India"
 *   Permanent Address: "42 Innovation Park Road, Indiranagar, Bengaluru, Karnataka 560038"
 * into structured components: address_line_1, city, state, country, pincode, full_address.
 */
export function parseStructuredAddressAndLocation(profile, approvedFacts = []) {
  const usable = filterUsableApprovedFacts(approvedFacts);
  const getFactVal = (keys) => {
    for (const fact of usable) {
      const k = normalizeFactToken(fact.fact_key || '');
      const l = normalizeFactToken(fact.fact_label || '');
      if (keys.has(k) || keys.has(l)) {
        return String(fact.fact_value || '').trim();
      }
    }
    return '';
  };

  const rawPermanent =
    getFactVal(
      new Set(['permanent_address', 'home_permanent_address', 'registered_address']),
    ) ||
    String(profile?.permanent_address || '').trim();
  const rawCurrentAddr =
    getFactVal(new Set(['current_address', 'residential_address', 'street_address', 'address'])) ||
    String(profile?.street_address || '').trim();
  const rawCity =
    getFactVal(new Set(['city', 'current_city', 'location'])) ||
    String(profile?.city || '').trim();
  const rawState =
    getFactVal(new Set(['state', 'province'])) ||
    String(profile?.state || '').trim();
  const rawCountry =
    getFactVal(new Set(['country'])) ||
    String(profile?.country || '').trim();
  const rawPincode =
    getFactVal(new Set(['pincode', 'postal_code', 'zip', 'zip_code'])) ||
    String(profile?.pincode || '').trim();

  let parsedCity = '';
  let parsedState = '';
  let parsedCountry = '';
  let parsedPincode = '';
  let parsedLine1 = '';

  // 1. Parse combined City/Location ("Bengaluru, Karnataka, India")
  if (rawCity) {
    const cityParts = rawCity
      .split(',')
      .map((p) => p.trim())
      .filter(Boolean);
    if (cityParts.length >= 3) {
      parsedCity = cityParts[0];
      parsedState = cityParts[1];
      parsedCountry = cityParts[2];
    } else if (cityParts.length === 2) {
      parsedCity = cityParts[0];
      if (KNOWN_COUNTRY_NAMES.has(cityParts[1].toLowerCase())) {
        parsedCountry = cityParts[1];
      } else {
        parsedState = cityParts[1];
      }
    } else if (cityParts.length === 1) {
      parsedCity = cityParts[0];
    }
  }

  // 2. Parse combined Permanent / Current Address
  const fullAddress = rawPermanent || rawCurrentAddr;
  if (fullAddress) {
    const segs = fullAddress
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    if (segs.length > 0) {
      const lastSeg = segs[segs.length - 1];
      const zipMatch = lastSeg.match(/\b(\d{5,6}(?:-\d{4})?)\s*$/);
      if (zipMatch) {
        parsedPincode = zipMatch[1];
        const strippedLast = lastSeg
          .replace(/\b\d{5,6}(?:-\d{4})?\s*$/, '')
          .replace(/[-,\s]+$/, '')
          .trim();
        if (strippedLast) {
          segs[segs.length - 1] = strippedLast;
        } else {
          segs.pop();
        }
      }
    }

    if (
      segs.length >= 2 &&
      KNOWN_COUNTRY_NAMES.has(segs[segs.length - 1].toLowerCase())
    ) {
      if (!parsedCountry) {
        parsedCountry = segs[segs.length - 1];
      }
      segs.pop();
    }

    if (segs.length >= 3) {
      const candState = segs[segs.length - 1];
      const candCity = segs[segs.length - 2];
      if (!parsedState) {
        parsedState = candState;
      }
      if (!parsedCity) {
        parsedCity = candCity;
      }
      parsedLine1 = segs.slice(0, -2).join(', ').trim();
    } else if (segs.length === 2) {
      const secondLower = segs[1].toLowerCase();
      if (
        (parsedCity && secondLower === parsedCity.toLowerCase()) ||
        (parsedState && secondLower === parsedState.toLowerCase())
      ) {
        parsedLine1 = segs[0];
      } else {
        parsedLine1 = segs.join(', ');
      }
    } else if (segs.length === 1) {
      parsedLine1 = segs[0];
    }
  }

  return {
    full_address: fullAddress,
    address_line_1: parsedLine1 || rawCurrentAddr || fullAddress,
    city: parsedCity || extractCleanCityName(rawCity),
    raw_city: rawCity,
    state: rawState || parsedState,
    country: rawCountry || parsedCountry,
    pincode: rawPincode || parsedPincode,
  };
}

export function formatNoticePeriodForField(rawValue, field = null) {
  const text = String(rawValue ?? '').trim();
  if (!text) {
    return '';
  }
  const fieldType = String(field?.field_type || 'text').toLowerCase();
  const descriptor = [
    field?.label_text || '',
    field?.placeholder || '',
    field?.automation_id || '',
  ].join(' ');
  const wantsNumericDays =
    fieldType === 'number' || /\b(?:days?|in\s+days)\b/i.test(descriptor);

  if (wantsNumericDays) {
    if (/\bimmediate\b/i.test(text)) {
      return '0';
    }
    const numMatch = text.match(/\d+/);
    if (numMatch) {
      return numMatch[0];
    }
  }
  return text;
}

export function normalizeSchoolName(rawSchool) {
  const text = String(rawSchool ?? '').trim();
  if (!text) {
    return '';
  }
  if (
    /^university\s+of\s+(?:california|texas|illinois|wisconsin|massachusetts|maryland|north\s+carolina|colorado)\b/i.test(
      text,
    )
  ) {
    return text;
  }
  const commaIdx = text.indexOf(',');
  if (commaIdx > 0) {
    const beforeComma = text.slice(0, commaIdx).trim();
    if (
      /\b(?:university|institute|college|school|academy|polytechnic|iit|nit|iiit|bits)\b/i.test(
        beforeComma,
      )
    ) {
      return beforeComma;
    }
  }
  return text;
}

export function extractDisciplineFromDegree(rawDegree) {
  const text = String(rawDegree ?? '').trim();
  if (!text) {
    return '';
  }
  const inMatch = text.match(/\bin\s+([A-Za-z][A-Za-z &/\-]{2,80})$/i);
  if (inMatch) {
    return inMatch[1].replace(/[,\-|()]+$/g, '').trim();
  }
  const commaDash = text.match(/(?:,|\s+[-–—]\s+)\s*([A-Za-z][A-Za-z &/\-]{2,80})$/);
  if (commaDash) {
    return commaDash[1].replace(/[,\-|()]+$/g, '').trim();
  }
  return '';
}

const DEGREE_SYNONYM_GROUPS = [
  {
    match: /\b(?:b\.?\s?tech|b\.?\s?e\.?|b\.?\s?s\.?|b\.?\s?sc\.?|b\.?\s?a\.?|bca|bachelor(?:'s)?)\b/i,
    synonyms: [
      "Bachelor's Degree",
      'Bachelor of Technology',
      'Bachelor of Science',
      'Bachelor of Engineering',
      "Bachelor's",
      'Bachelor',
      'B.Tech',
      'BS',
      'B.S.',
    ],
  },
  {
    match: /\b(?:m\.?\s?tech|m\.?\s?e\.?|m\.?\s?s\.?|m\.?\s?sc\.?|m\.?\s?a\.?|mca|master(?:'s)?)\b/i,
    synonyms: [
      "Master's Degree",
      'Master of Technology',
      'Master of Science',
      'Master of Engineering',
      "Master's",
      'Master',
      'M.Tech',
      'MS',
      'M.S.',
    ],
  },
  {
    match: /\bmba\b/i,
    synonyms: ['Master of Business Administration', 'MBA', "Master's Degree"],
  },
  {
    match: /\b(?:ph\.?\s?d\.?|doctorate|doctoral)\b/i,
    synonyms: ['Doctorate', 'Ph.D.', 'PhD', 'Doctor of Philosophy'],
  },
];

export function buildComboboxSearchQueries(targetValue, fieldLabel = '') {
  const trimmed = String(targetValue ?? '').trim();
  if (!trimmed) {
    return [];
  }
  const queries = [];
  const pushUnique = (q) => {
    const clean = String(q ?? '').trim();
    if (!clean) return;
    if (!queries.some((existing) => existing.toLowerCase() === clean.toLowerCase())) {
      queries.push(clean);
    }
  };

  const lowerLabel = String(fieldLabel || '').toLowerCase();
  const isSchoolField = /\b(?:school|university|college|institution|alma\s+mater)\b/i.test(lowerLabel);
  const isDegreeField = /\b(?:degree|education\s+level)\b/i.test(lowerLabel);
  const isDisciplineField = /\b(?:discipline|major|field\s+of\s+study|area\s+of\s+study|specialization)\b/i.test(
    lowerLabel,
  );

  if (isSchoolField) {
    pushUnique(normalizeSchoolName(trimmed));
  }
  pushUnique(trimmed);

  if (isDegreeField || DEGREE_SYNONYM_GROUPS.some((g) => g.match.test(trimmed))) {
    for (const group of DEGREE_SYNONYM_GROUPS) {
      if (group.match.test(trimmed)) {
        for (const syn of group.synonyms) {
          pushUnique(syn);
        }
        break;
      }
    }
  }

  if (isDisciplineField || /\bcomputer\s+science\b/i.test(trimmed)) {
    if (/\bcomputer\s+science\s+(?:and|&)\s+engineering\b/i.test(trimmed)) {
      pushUnique('Computer Science');
      pushUnique('Computer Engineering');
      pushUnique('Software Engineering');
    } else if (/\binformation\s+technology\b/i.test(trimmed)) {
      pushUnique('Information Technology');
      pushUnique('Computer Science');
    } else if (/\belectronics\s+(?:and|&)\s+communication\b/i.test(trimmed)) {
      pushUnique('Electrical Engineering');
      pushUnique('Electronics');
    }
  }

  return queries;
}

export function matchDegreeOption(rawDegree, options = []) {
  const clean = String(rawDegree ?? '').trim();
  if (!clean) {
    return '';
  }
  const optList = Array.isArray(options)
    ? options.map((o) => String(o || '').trim()).filter(Boolean)
    : [];
  if (optList.length === 0) {
    return clean;
  }
  const exact = optList.find((o) => o.toLowerCase() === clean.toLowerCase());
  if (exact) {
    return exact;
  }
  for (const group of DEGREE_SYNONYM_GROUPS) {
    if (!group.match.test(clean)) {
      continue;
    }
    for (const syn of group.synonyms) {
      const synLower = syn.toLowerCase();
      const matched =
        optList.find((o) => o.toLowerCase() === synLower) ??
        optList.find((o) => o.toLowerCase().includes(synLower));
      if (matched) {
        return matched;
      }
    }
  }
  return clean;
}

export function matchDisciplineOption(rawDiscipline, options = []) {
  const clean = String(rawDiscipline ?? '').trim();
  if (!clean) {
    return '';
  }
  const optList = Array.isArray(options)
    ? options.map((o) => String(o || '').trim()).filter(Boolean)
    : [];
  if (optList.length === 0) {
    return clean;
  }
  const cleanLower = clean.toLowerCase();
  const exact = optList.find((o) => o.toLowerCase() === cleanLower);
  if (exact) {
    return exact;
  }
  const queries = buildComboboxSearchQueries(clean, 'discipline');
  for (const q of queries) {
    const qLower = q.toLowerCase();
    const hit =
      optList.find((o) => o.toLowerCase() === qLower) ??
      optList.find((o) => o.toLowerCase().includes(qLower) || qLower.includes(o.toLowerCase()));
    if (hit) {
      return hit;
    }
  }
  return clean;
}

export function formatGpaForField(rawGpa, field = null) {
  const text = String(rawGpa ?? '').trim();
  if (!text) {
    return '';
  }
  const fieldType = String(field?.field_type || 'text').toLowerCase();
  const options = Array.isArray(field?.options)
    ? field.options.map((o) => String(o || '').trim()).filter(Boolean)
    : [];

  if (fieldType === 'number') {
    const numMatch = text.match(/\d+(?:\.\d+)?/);
    return numMatch ? numMatch[0] : '';
  }

  if (options.length > 0) {
    const exact = options.find((o) => o.toLowerCase() === text.toLowerCase());
    if (exact) {
      return exact;
    }
    const nums = text.match(/\d+(?:\.\d+)?/g);
    const rawNum = nums ? Number.parseFloat(nums[0]) : NaN;
    const isTenPointScale =
      Number.isFinite(rawNum) &&
      (rawNum > 4.0 || /\/\s*10\b/.test(text));
    const optNums = options
      .flatMap((o) => (o.match(/\d+(?:\.\d+)?/g) || []).map(Number.parseFloat))
      .filter(Number.isFinite);
    const optionsAreFourScale = optNums.length > 0 && Math.max(...optNums) <= 4.3;

    if (isTenPointScale && optionsAreFourScale) {
      // Leave 4.0-scale GPA bucket dropdowns to Tier 3 / user rather than forcing an invalid /10 string
      return '';
    }
  }

  return text;
}

const COUNTRY_PATTERNS = [
  { key: 'us', regex: /\b(?:united\s+states|u\.s\.a?\.?|usa|\bus\b)\b/i },
  { key: 'uk', regex: /\b(?:united\s+kingdom|\bu\.k\.?\b|\buk\b|great\s+britain)\b/i },
  { key: 'canada', regex: /\bcanada\b/i },
  { key: 'india', regex: /\bindia\b/i },
  { key: 'australia', regex: /\baustralia\b/i },
  { key: 'singapore', regex: /\bsingapore\b/i },
  { key: 'eu', regex: /\b(?:european\s+union|\beu\b|germany|france|ireland|netherlands)\b/i },
];

function detectCountriesInText(text) {
  const found = [];
  for (const item of COUNTRY_PATTERNS) {
    if (item.regex.test(text)) {
      found.push(item.key);
    }
  }
  return found;
}

function matchYesNoOption(verdict, options = []) {
  if (!verdict) {
    return '';
  }
  const optList = Array.isArray(options)
    ? options.map((o) => String(o || '').trim()).filter(Boolean)
    : [];
  if (optList.length > 0) {
    const exact = optList.find((o) => o.toLowerCase() === verdict.toLowerCase());
    if (exact) {
      return exact;
    }
    const startsWith = optList.find((o) =>
      o.toLowerCase().startsWith(verdict.toLowerCase()),
    );
    if (startsWith) {
      return startsWith;
    }
  }
  return verdict;
}

export function inferWorkAuthorizationAnswer(rawWorkAuth, fieldLabel = '', options = []) {
  const authText = String(rawWorkAuth ?? '').trim();
  if (!authText) {
    return '';
  }
  const questionText = String(fieldLabel ?? '').trim();
  const questionCountries = detectCountriesInText(questionText);
  const authCountries = detectCountriesInText(authText);

  let verdict = '';
  if (questionCountries.length > 0) {
    const hasMatchingCountry = questionCountries.some((c) => authCountries.includes(c));
    if (hasMatchingCountry) {
      verdict = /\b(?:not\s+authorized|ineligible|no\s+authorization)\b/i.test(authText)
        ? 'No'
        : 'Yes';
    } else if (
      authCountries.length > 0 ||
      /\b(?:open\s+to\s+(?:visa\s+)?sponsorship|require(?:s)?\s+(?:visa\s+)?sponsorship|need(?:s)?\s+(?:visa\s+)?sponsorship)\b/i.test(
        authText,
      )
    ) {
      verdict = 'No';
    }
  } else if (/\b(?:not\s+authorized|ineligible|^no$|^false$)\b/i.test(authText)) {
    verdict = 'No';
  } else if (
    /\b(?:authorized\s+to\s+work|eligible\s+to\s+work|unrestricted\s+work|citizen|permanent\s+resident|^yes$|^true$)\b/i.test(
      authText,
    )
  ) {
    verdict = 'Yes';
  }

  return matchYesNoOption(verdict, options);
}

export function inferVisaSponsorshipAnswer(rawValue, options = [], fieldLabel = '') {
  const text = String(rawValue ?? '').trim();
  if (!text) {
    return '';
  }

  let verdict = '';
  if (
    /\b(?:no\s+(?:visa\s+)?sponsorship|not\s+require|do\s+not\s+require|does\s+not\s+require|without\s+(?:visa\s+)?sponsorship|sponsorship\s+not\s+required|^no$|^false$)\b/i.test(
      text,
    )
  ) {
    verdict = 'No';
  } else if (
    /\b(?:open\s+to\s+(?:visa\s+)?sponsorship|require(?:s)?\s+(?:visa\s+)?sponsorship|need(?:s)?\s+(?:visa\s+)?sponsorship|sponsorship\s+required|will\s+require\s+sponsorship|^yes$|^true$)\b/i.test(
      text,
    )
  ) {
    verdict = 'Yes';
  } else {
    const questionCountries = detectCountriesInText(String(fieldLabel ?? ''));
    const authCountries = detectCountriesInText(text);
    if (
      questionCountries.length > 0 &&
      authCountries.length > 0 &&
      !questionCountries.some((c) => authCountries.includes(c))
    ) {
      verdict = 'Yes';
    } else if (
      /\b(?:authorized\s+to\s+work|eligible\s+to\s+work|unrestricted\s+work|permanent\s+resident|citizen)\b/i.test(
        text,
      )
    ) {
      verdict = 'No';
    }
  }

  return matchYesNoOption(verdict, options);
}

const VAULT_FACT_KEY_TO_PROFILE_FIELD = Object.freeze({
  first_name: 'first_name',
  given_name: 'first_name',
  middle_name: 'middle_name',
  last_name: 'last_name',
  family_name: 'last_name',
  surname: 'last_name',
  full_name: 'full_name',
  name: 'full_name',
  candidate_name: 'full_name',
  legal_name: 'full_name',
  email: 'email',
  email_address: 'email',
  phone_code: 'phone_code',
  country_code: 'phone_code',
  street_address: 'street_address',
  address: 'street_address',
  current_address: 'street_address',
  residential_address: 'street_address',
  permanent_address: 'permanent_address',
  home_permanent_address: 'permanent_address',
  registered_address: 'permanent_address',
  city: 'city',
  current_city: 'city',
  location: 'city',
  state: 'state',
  province: 'state',
  pincode: 'pincode',
  postal_code: 'pincode',
  zip_code: 'pincode',
  zip: 'pincode',
  country: 'country',
  country_of_residence: 'country',
  nationality: 'nationality',
  citizenship: 'nationality',
  citizenship_status: 'nationality',
  linkedin_url: 'linkedin_url',
  linkedin: 'linkedin_url',
  github_url: 'github_url',
  github: 'github_url',
  portfolio_url: 'portfolio_url',
  portfolio: 'portfolio_url',
  website: 'portfolio_url',
  web_site: 'portfolio_url',
  personal_website: 'portfolio_url',
  homepage: 'portfolio_url',
  current_company: 'current_company',
  current_employer: 'current_company',
  employer: 'current_company',
  company: 'current_company',
  current_title: 'current_title',
  job_title: 'current_title',
  position: 'current_title',
  role: 'current_title',
  preferred_role: 'preferred_role',
  work_authorization: 'work_authorization',
  work_auth: 'work_authorization',
  employment_authorization: 'work_authorization',
  visa_sponsorship: 'visa_sponsorship',
  requires_visa_sponsorship: 'visa_sponsorship',
  father_name: 'father_name',
  fathers_name: 'father_name',
  mother_name: 'mother_name',
  mothers_name: 'mother_name',
  date_of_birth: 'date_of_birth',
  dob: 'date_of_birth',
  birth_date: 'date_of_birth',
  expected_ctc: 'expected_ctc',
  expected_annual_ctc: 'expected_ctc',
  expected_salary: 'expected_ctc',
  notice_period_days: 'notice_period_days',
  notice_period: 'notice_period_days',
  work_mode_preference: 'work_mode_preference',
  work_mode: 'work_mode_preference',
  total_experience_years: 'total_experience_years',
  years_of_experience: 'total_experience_years',
  university_name: 'university_name',
  university: 'university_name',
  school: 'university_name',
  school_name: 'university_name',
  college: 'university_name',
  institution: 'university_name',
  highest_degree: 'highest_degree',
  degree: 'highest_degree',
  degree_level: 'highest_degree',
  education_level: 'highest_degree',
  discipline: 'discipline',
  major: 'discipline',
  field_of_study: 'discipline',
  area_of_study: 'discipline',
  specialization: 'discipline',
  graduation_year: 'graduation_year',
  year_of_graduation: 'graduation_year',
  passing_year: 'graduation_year',
  undergraduate_cgpa: 'undergraduate_cgpa',
  undergraduate_gpa: 'undergraduate_cgpa',
  cgpa: 'undergraduate_cgpa',
  gpa: 'undergraduate_cgpa',
});

/**
 * Builds the active autofill profile STRICTLY from explicitly approved Document Vault
 * facts (`approval_status === 'approved'`). Never pulls login-account `user.full_name`
 * or `user.email` or synthetic demo fixtures. Returns null when zero approved facts exist.
 */
export function buildAutofillProfileFromApprovedFacts(
  approvedFacts = [],
  { candidateId } = {},
) {
  const usable = filterUsableApprovedFacts(approvedFacts);
  if (usable.length === 0) {
    return null;
  }

  const next = {
    is_synthetic: false,
    source: 'document_vault',
  };
  if (typeof candidateId === 'string' && candidateId.trim()) {
    next.candidate_id = candidateId.trim();
  }

  let hasExplicitFirst = false;
  let hasExplicitLast = false;

  for (const fact of usable) {
    const val = String(fact.fact_value || '').trim();
    if (!val) {
      continue;
    }
    const normKey = normalizeFactToken(fact.fact_key || fact.fact_label || '');
    if (!normKey) {
      continue;
    }

    if (
      normKey === 'phone' ||
      normKey === 'phone_number' ||
      normKey === 'mobile' ||
      normKey === 'mobile_number' ||
      normKey === 'contact_number'
    ) {
      const match = val.match(/^(\+\d{1,3})[\s-]+(.+)$/);
      if (match) {
        next.phone_code = match[1];
        next.phone_number = match[2].trim();
      } else {
        next.phone_number = val;
      }
      continue;
    }

    const targetProp = VAULT_FACT_KEY_TO_PROFILE_FIELD[normKey];
    if (targetProp) {
      next[targetProp] = val;
      if (targetProp === 'first_name') {
        hasExplicitFirst = true;
      }
      if (targetProp === 'last_name') {
        hasExplicitLast = true;
      }
      if (targetProp === 'permanent_address' && !next.street_address) {
        next.street_address = val;
      }
    }
  }

  if (typeof next.full_name === 'string' && next.full_name.trim()) {
    const parts = next.full_name.trim().split(/\s+/).filter(Boolean);
    if (!hasExplicitFirst && parts[0]) {
      next.first_name = parts[0];
    }
    if (!hasExplicitLast && parts.length > 1) {
      next.last_name = parts.slice(1).join(' ');
    }
  } else {
    const combined = [next.first_name, next.middle_name, next.last_name]
      .filter((p) => typeof p === 'string' && p.trim().length > 0)
      .map((p) => p.trim())
      .join(' ');
    if (combined) {
      next.full_name = combined;
    }
  }

  if (!next.discipline && next.highest_degree) {
    const derivedDisc = extractDisciplineFromDegree(next.highest_degree);
    if (derivedDisc) {
      next.discipline = derivedDisc;
    }
  }

  const structured = parseStructuredAddressAndLocation(next, usable);
  if (structured.city) {
    next.city = structured.city;
  }
  if (!next.state && structured.state) {
    next.state = structured.state;
  }
  if (!next.country && structured.country) {
    next.country = structured.country;
  }
  if (!next.pincode && structured.pincode) {
    next.pincode = structured.pincode;
  }
  if (!next.street_address && structured.full_address) {
    next.street_address = structured.full_address;
  }
  if (!next.current_title && next.preferred_role) {
    next.current_title = next.preferred_role;
  }

  return next;
}

const DOB_PART_EXCLUDE_REGEX =
  /\b(?:start|end|from|to|graduat|expir|card|credit|debit|work|employ|educat|notice|availab)\b/i;

function looksLikeMonthOptions(options) {
  if (!Array.isArray(options) || options.length < 6) {
    return false;
  }
  let hits = 0;
  for (const opt of options) {
    if (
      /\b(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\b/i.test(
        String(opt || ''),
      )
    ) {
      hits += 1;
    }
  }
  return hits >= 6;
}

function looksLikeDayOptions(options) {
  if (!Array.isArray(options) || options.length < 25) {
    return false;
  }
  const nums = options
    .map((o) => String(o || '').trim())
    .filter((o) => /^\d{1,2}$/.test(o))
    .map((o) => Number.parseInt(o, 10));
  return (
    nums.length >= 25 &&
    nums.includes(1) &&
    (nums.includes(25) || nums.includes(28))
  );
}

function looksLikeYearOptions(options) {
  if (!Array.isArray(options) || options.length < 10) {
    return false;
  }
  let yearHits = 0;
  for (const opt of options) {
    if (/^(?:19|20)\d{2}$/.test(String(opt || '').trim())) {
      yearHits += 1;
    }
  }
  return yearHits >= 10;
}

function resolveDobPartKey(field, formContext) {
  const fieldType = String(field?.field_type || 'text').toLowerCase();
  if (fieldType !== 'select' && fieldType !== 'text' && fieldType !== 'number') {
    return null;
  }
  const label = String(field?.label_text || '').trim();
  const autoId = normalizeIdentifier(field?.automation_id || '');
  const placeholder = String(field?.placeholder || '').trim();
  const section = String(field?.section_header || '').trim();
  const combined = `${label} ${autoId} ${placeholder} ${section}`.trim();

  if (DOB_PART_EXCLUDE_REGEX.test(combined)) {
    return null;
  }

  // Prefer full-select metadata hint detected before MAX_OPTIONS truncation
  const selectKind = String(field?.select_kind || '').toLowerCase();
  if (selectKind === 'month') {
    return 'date_of_birth_month';
  }
  if (selectKind === 'day') {
    return 'date_of_birth_day';
  }
  if (selectKind === 'year') {
    return 'date_of_birth_year';
  }

  const rawAuto = String(field?.automation_id || '').trim();
  const explicitBirth = /\b(?:birth|dob|bday)\b/i.test(combined) || /bday/i.test(rawAuto);

  if (
    /\b(?:birth\s*month|dob\s*month|month\s+of\s+birth)\b/i.test(combined) ||
    /bday[_\s-]*m(?:onth)?\b/i.test(rawAuto)
  ) {
    return 'date_of_birth_month';
  }
  if (
    /\b(?:birth\s*day|dob\s*day|day\s+of\s+birth)\b/i.test(combined) ||
    /bday[_\s-]*d(?:ay)?\b/i.test(rawAuto)
  ) {
    return 'date_of_birth_day';
  }
  if (
    /\b(?:birth\s*year|dob\s*year|year\s+of\s+birth)\b/i.test(combined) ||
    /bday[_\s-]*y(?:ear)?\b/i.test(rawAuto)
  ) {
    return 'date_of_birth_year';
  }

  // Split dropdowns sharing a "Birth Date" / "Date of Birth" label
  if (explicitBirth && fieldType === 'select') {
    if (looksLikeMonthOptions(field.options)) {
      return 'date_of_birth_month';
    }
    if (looksLikeDayOptions(field.options)) {
      return 'date_of_birth_day';
    }
    if (looksLikeYearOptions(field.options)) {
      return 'date_of_birth_year';
    }
  }

  // Separate sibling Month / Day / Year fields on forms like RoboForm
  const hasMonthDaySiblingPair =
    Boolean(formContext?.hasDobSplitGroup) || explicitBirth;
  if (hasMonthDaySiblingPair) {
    if (/^month$/i.test(label) || (fieldType === 'select' && looksLikeMonthOptions(field.options))) {
      return 'date_of_birth_month';
    }
    if (/^day$/i.test(label) || (fieldType === 'select' && looksLikeDayOptions(field.options))) {
      return 'date_of_birth_day';
    }
    if (/^year$/i.test(label) || (fieldType === 'select' && looksLikeYearOptions(field.options))) {
      return 'date_of_birth_year';
    }
  }

  return null;
}

function isSalutationDropdown(field) {
  if (field?.field_type !== 'select' || !Array.isArray(field.options)) {
    return false;
  }
  return field.options.some((opt) =>
    /^(?:mr|mrs|ms|miss|dr|prof)\.?$/i.test(String(opt || '').trim()),
  );
}

function resolveTier1ProfileKey(field) {
  if (NON_SCALAR_FIELD_TYPES.has(field.field_type)) {
    return null;
  }

  const label = String(field.label_text || '').trim();
  if (NON_PROFILE_QUESTION_REGEX.test(label)) {
    return null;
  }

  if (isSalutationDropdown(field) && /^title$/i.test(label)) {
    return null;
  }

  const automationId = String(field.automation_id || '').trim();
  const sectionHeader = String(field.section_header || '').trim();
  if (automationId.length > 0 && GENERIC_LABEL_REGEX.test(label)) {
    const normalizedId = normalizeIdentifier(automationId);
    const fromAutomationId = matchProfileKeyForText(
      normalizedId,
      field.field_type,
      sectionHeader,
    );
    if (fromAutomationId) {
      return fromAutomationId;
    }
  }

  const fromLabel = matchProfileKeyForText(label, field.field_type, sectionHeader);
  if (fromLabel) {
    return fromLabel;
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

  for (const rule of DOCUMENT_FACT_RULES) {
    if (
      rule.canonicalKey === 'undergraduate_cgpa' &&
      isGraduateOrDoctorateGpaLabel(`${label} ${automationId}`)
    ) {
      continue;
    }
    if (rule.pattern.test(label) || (automationId && rule.pattern.test(automationId))) {
      return rule;
    }
  }

  // Fallback to checking normalized token against known canonical factKeys
  const normalizedLabel = normalizeFactToken(label);
  const normalizedAuto = normalizeFactToken(automationId);
  for (const rule of DOCUMENT_FACT_RULES) {
    if (
      rule.canonicalKey === 'undergraduate_cgpa' &&
      isGraduateOrDoctorateGpaLabel(`${label} ${automationId}`)
    ) {
      continue;
    }
    if (
      rule.factKeys.has(normalizedLabel) ||
      (normalizedAuto && rule.factKeys.has(normalizedAuto))
    ) {
      return rule;
    }
  }

  return null;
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

  const PHONE_FACT_KEYS = new Set([
    'phone',
    'phone_number',
    'mobile',
    'mobile_number',
    'contact_number',
    'telephone',
  ]);
  const ROLE_FACT_KEYS = new Set([
    'preferred_role',
    'current_title',
    'job_title',
    'position',
    'role',
    'headline',
  ]);
  const WEBSITE_FACT_KEYS = new Set([
    'portfolio_url',
    'portfolio',
    'website',
    'web_site',
    'personal_website',
    'homepage',
  ]);
  const ADDRESS_FACT_KEYS = new Set([
    'current_address',
    'residential_address',
    'street_address',
    'permanent_address',
    'home_permanent_address',
    'registered_address',
    'address',
  ]);
  const PINCODE_FACT_KEYS = new Set([
    'pincode',
    'postal_code',
    'zip',
    'zip_code',
  ]);
  const CITY_FACT_KEYS = new Set(['city', 'current_city', 'location']);
  const COMPANY_FACT_KEYS = new Set([
    'current_company',
    'current_employer',
    'employer',
    'company',
    'most_recent_employer',
  ]);
  const COUNTRY_FACT_KEYS = new Set(['country', 'country_of_residence']);

  for (const fact of usableFacts) {
    const normKey = normalizeFactToken(fact.fact_key || '');
    const normFactLabel = normalizeFactToken(fact.fact_label || '');
    let isMatch = false;

    if (factRule && (factRule.factKeys.has(normKey) || factRule.factKeys.has(normFactLabel))) {
      isMatch = true;
    } else if (
      profileKey === 'phone_number' &&
      (PHONE_FACT_KEYS.has(normKey) || PHONE_FACT_KEYS.has(normFactLabel))
    ) {
      isMatch = true;
    } else if (
      profileKey === 'current_title' &&
      (ROLE_FACT_KEYS.has(normKey) || ROLE_FACT_KEYS.has(normFactLabel))
    ) {
      isMatch = true;
    } else if (
      profileKey === 'portfolio_url' &&
      (WEBSITE_FACT_KEYS.has(normKey) || WEBSITE_FACT_KEYS.has(normFactLabel))
    ) {
      isMatch = true;
    } else if (
      profileKey === 'street_address' &&
      (ADDRESS_FACT_KEYS.has(normKey) || ADDRESS_FACT_KEYS.has(normFactLabel))
    ) {
      isMatch = true;
    } else if (
      profileKey === 'pincode' &&
      (PINCODE_FACT_KEYS.has(normKey) || PINCODE_FACT_KEYS.has(normFactLabel))
    ) {
      isMatch = true;
    } else if (
      profileKey === 'city' &&
      (CITY_FACT_KEYS.has(normKey) || CITY_FACT_KEYS.has(normFactLabel))
    ) {
      isMatch = true;
    } else if (
      profileKey === 'current_company' &&
      (COMPANY_FACT_KEYS.has(normKey) || COMPANY_FACT_KEYS.has(normFactLabel))
    ) {
      isMatch = true;
    } else if (
      profileKey === 'country' &&
      (COUNTRY_FACT_KEYS.has(normKey) || COUNTRY_FACT_KEYS.has(normFactLabel))
    ) {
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

function resolveProfileValueForKey(profile, profileKey) {
  if (profileKey === 'current_title') {
    const explicitTitle =
      typeof profile?.current_title === 'string'
        ? profile.current_title.trim()
        : '';
    if (explicitTitle) {
      return explicitTitle;
    }
    const preferred =
      typeof profile?.preferred_role === 'string'
        ? profile.preferred_role.trim()
        : '';
    if (preferred) {
      return preferred;
    }
  }
  const rawValue = profile?.[profileKey];
  if (typeof rawValue === 'string' && rawValue.trim().length > 0) {
    return rawValue.trim();
  }
  if (typeof rawValue === 'number') {
    return String(rawValue);
  }
  if (profileKey === 'discipline' && typeof profile?.highest_degree === 'string') {
    const derivedDisc = extractDisciplineFromDegree(profile.highest_degree);
    if (derivedDisc) {
      return derivedDisc;
    }
  }
  if (profileKey === 'portfolio_url') {
    const githubFallback =
      typeof profile?.github_url === 'string' ? profile.github_url.trim() : '';
    if (githubFallback) {
      return githubFallback;
    }
  }
  if (profileKey === 'street_address') {
    const permFallback =
      typeof profile?.permanent_address === 'string'
        ? profile.permanent_address.trim()
        : '';
    if (permFallback) {
      return permFallback;
    }
  }
  const fullName =
    typeof profile?.full_name === 'string' ? profile.full_name.trim() : '';
  if (fullName) {
    const parts = fullName.split(/\s+/).filter(Boolean);
    if (profileKey === 'first_name' && parts[0]) {
      return parts[0];
    }
    if (profileKey === 'last_name' && parts.length > 1) {
      return parts.slice(1).join(' ');
    }
  }
  return '';
}

function buildFieldCandidates(field, profile, usableFacts, formContext) {
  const candidates = [];
  const structuredAddr = formContext?.structuredAddr || null;

  // 0. Split Date of Birth (Month / Day / Year) controls
  const dobPartKey = resolveDobPartKey(field, formContext);
  if (dobPartKey) {
    const part =
      dobPartKey === 'date_of_birth_month'
        ? 'month'
        : dobPartKey === 'date_of_birth_day'
          ? 'day'
          : 'year';

    const dobSources = [];
    if (profile && typeof profile.date_of_birth === 'string' && profile.date_of_birth.trim()) {
      dobSources.push({
        raw: profile.date_of_birth.trim(),
        source_type: 'profile',
        source_label: 'Local Profile',
        confidence: 0.96,
      });
    }
    for (const fact of usableFacts) {
      const k = normalizeFactToken(fact.fact_key || '');
      const l = normalizeFactToken(fact.fact_label || '');
      if (k === 'date_of_birth' || k === 'dob' || k === 'birth_date' || l === 'date_of_birth') {
        dobSources.push({
          raw: String(fact.fact_value || '').trim(),
          source_type: 'document_fact',
          source_label: formatDocumentFactSourceLabel(fact),
          confidence:
            typeof fact.confidence === 'number' && Number.isFinite(fact.confidence)
              ? Math.min(0.99, Math.max(0.5, fact.confidence))
              : 0.94,
          supporting_evidence_id: fact.fact_id || null,
        });
      }
    }

    for (const src of dobSources) {
      const parsed = parseFlexibleDate(src.raw);
      if (!parsed) {
        continue;
      }
      const partVal = pickOptionForDatePart(part, parsed, field.options);
      if (partVal) {
        candidates.push({
          value: partVal,
          source_type: src.source_type,
          source_label: src.source_label,
          confidence: src.confidence,
          matched_key: dobPartKey,
          supporting_evidence_id: src.supporting_evidence_id || null,
        });
      }
    }

    if (candidates.length > 0) {
      return candidates;
    }
  }

  const profileKey = resolveTier1ProfileKey(field);
  const factRule = resolveCanonicalFactKey(field);

  // Determine whether this address input wants Line 1 only vs Full Address:
  // Textareas and explicit Current/Residential Address boxes want the full address;
  // single-line Address Line 1 / Street inputs (or short Address inputs alongside Zip/State/City) want Line 1.
  const isTextareaAddress = String(field.field_type || '').toLowerCase() === 'textarea';
  const isExplicitFullAddressLabel =
    /\b(?:current\s+(?:residential\s+)?address|residential\s+address|permanent\s+(?:residential\s+)?address)\b/i.test(
      String(field.label_text || ''),
    );
  const isAddressLine1Field =
    profileKey === 'street_address' &&
    !isTextareaAddress &&
    !isExplicitFullAddressLabel &&
    (/\b(?:address\s+line\s*1|street\s+address|street)\b/i.test(
      String(field.label_text || ''),
    ) ||
      Boolean(formContext?.hasSeparateAddressParts));
  const isExplicitCurrentOrFullAddress =
    profileKey === 'street_address' &&
    (isTextareaAddress || isExplicitFullAddressLabel);

  if (profile && profileKey) {
    let proposedValue = resolveProfileValueForKey(profile, profileKey);
    if (profileKey === 'city' && proposedValue.includes(',') && formContext?.hasSeparateStateOrCountry) {
      proposedValue = extractCleanCityName(proposedValue);
    } else if (profileKey === 'university_name') {
      proposedValue = normalizeSchoolName(proposedValue);
    } else if (profileKey === 'highest_degree') {
      proposedValue = matchDegreeOption(proposedValue, field.options);
    } else if (profileKey === 'discipline') {
      proposedValue = matchDisciplineOption(proposedValue, field.options);
    } else if (profileKey === 'undergraduate_cgpa') {
      proposedValue = formatGpaForField(proposedValue, field);
    } else if (profileKey === 'street_address' && structuredAddr) {
      if (isAddressLine1Field && structuredAddr.address_line_1) {
        proposedValue = structuredAddr.address_line_1;
      } else if (
        isExplicitCurrentOrFullAddress &&
        !String(profile.street_address || '').trim() &&
        structuredAddr.full_address
      ) {
        proposedValue = structuredAddr.full_address;
      }
    }

    if (
      proposedValue.length > 0 &&
      isValueSemanticallyCompatibleWithField(field, proposedValue, 'profile')
    ) {
      candidates.push({
        value: proposedValue,
        source_type: 'profile',
        source_label: profile.source === 'document_vault' ? 'Document Vault' : 'Local Profile',
        confidence: 0.98,
        matched_key: profileKey,
      });
    }
  }

  // Also check hydrated profile values for canonical Vault fact keys (Notice Period, DOB, Visa, Work Auth, Education, etc.)
  if (profile && factRule) {
    const canonical = factRule.canonicalKey;
    const rawProfileFactVal =
      canonical === 'visa_sponsorship'
        ? resolveProfileValueForKey(profile, 'visa_sponsorship') ||
          resolveProfileValueForKey(profile, 'work_authorization')
        : canonical === 'work_authorization_question'
          ? resolveProfileValueForKey(profile, 'work_authorization')
          : resolveProfileValueForKey(profile, canonical);
    if (rawProfileFactVal) {
      let formatted = rawProfileFactVal;
      if (canonical === 'notice_period_days') {
        formatted = formatNoticePeriodForField(rawProfileFactVal, field);
      } else if (canonical === 'date_of_birth') {
        const parsed = parseFlexibleDate(rawProfileFactVal);
        if (parsed) {
          formatted = formatDateForField(parsed, field);
        }
      } else if (canonical === 'work_authorization_question') {
        formatted = inferWorkAuthorizationAnswer(
          rawProfileFactVal,
          field.label_text,
          field.options,
        );
      } else if (canonical === 'visa_sponsorship') {
        formatted = inferVisaSponsorshipAnswer(
          rawProfileFactVal,
          field.options,
          field.label_text,
        );
      } else if (canonical === 'university_name') {
        formatted = normalizeSchoolName(rawProfileFactVal);
      } else if (canonical === 'highest_degree') {
        formatted = matchDegreeOption(rawProfileFactVal, field.options);
      } else if (canonical === 'discipline') {
        formatted = matchDisciplineOption(rawProfileFactVal, field.options);
      } else if (canonical === 'undergraduate_cgpa') {
        formatted = formatGpaForField(rawProfileFactVal, field);
      }
      if (
        formatted &&
        isValueSemanticallyCompatibleWithField(field, formatted, 'profile')
      ) {
        candidates.push({
          value: formatted,
          source_type: 'profile',
          source_label: profile.source === 'document_vault' ? 'Document Vault' : 'Local Profile',
          confidence: 0.95,
          matched_key: canonical,
        });
      }
    }
  }

  const { matchedFacts, canonicalKey } = findMatchingApprovedFacts(
    field,
    usableFacts,
    profileKey,
  );

  for (const fact of matchedFacts) {
    let val = String(fact.fact_value || '').trim();
    if (!val) {
      continue;
    }

    const effectiveKey = canonicalKey || fact.fact_key || profileKey || null;
    if (effectiveKey === 'notice_period_days') {
      val = formatNoticePeriodForField(val, field);
    } else if (effectiveKey === 'date_of_birth') {
      const parsed = parseFlexibleDate(val);
      if (parsed) {
        val = formatDateForField(parsed, field);
      }
    } else if (effectiveKey === 'work_authorization_question') {
      val = inferWorkAuthorizationAnswer(val, field.label_text, field.options);
    } else if (effectiveKey === 'visa_sponsorship') {
      val = inferVisaSponsorshipAnswer(val, field.options, field.label_text);
    } else if (effectiveKey === 'university_name') {
      val = normalizeSchoolName(val);
    } else if (effectiveKey === 'highest_degree') {
      val = matchDegreeOption(val, field.options);
    } else if (effectiveKey === 'discipline') {
      val = matchDisciplineOption(val, field.options);
    } else if (effectiveKey === 'undergraduate_cgpa') {
      val = formatGpaForField(val, field);
    } else if (
      profileKey === 'city' &&
      val.includes(',') &&
      formContext?.hasSeparateStateOrCountry
    ) {
      val = extractCleanCityName(val);
    } else if (
      profileKey === 'street_address' &&
      isAddressLine1Field &&
      structuredAddr?.address_line_1
    ) {
      val = structuredAddr.address_line_1;
    }

    if (
      !val ||
      !isValueSemanticallyCompatibleWithField(field, val, 'document_fact')
    ) {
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
      matched_key: effectiveKey,
      supporting_evidence_id: fact.fact_id || null,
    });
  }

  // Fallback for Discipline -> derived from approved highest_degree fact when no separate discipline fact exists
  if (
    candidates.length === 0 &&
    (profileKey === 'discipline' || factRule?.canonicalKey === 'discipline')
  ) {
    const degreeFact = usableFacts.find((fact) => {
      const k = normalizeFactToken(fact.fact_key || '');
      return k === 'highest_degree' || k === 'degree' || k === 'degree_level';
    });
    if (degreeFact) {
      const derivedDisc = extractDisciplineFromDegree(degreeFact.fact_value);
      const matchedDisc = matchDisciplineOption(derivedDisc, field.options);
      if (
        matchedDisc &&
        isValueSemanticallyCompatibleWithField(field, matchedDisc, 'document_fact')
      ) {
        candidates.push({
          value: matchedDisc,
          source_type: 'document_fact',
          source_label: formatDocumentFactSourceLabel(degreeFact),
          confidence: 0.91,
          matched_key: 'discipline',
          supporting_evidence_id: degreeFact.fact_id || null,
        });
      }
    }
  }

  // Fallback for Web Site / Portfolio -> approved github_url fact when no portfolio_url exists
  if (candidates.length === 0 && profileKey === 'portfolio_url') {
    const githubFact = usableFacts.find((fact) => {
      const k = normalizeFactToken(fact.fact_key || '');
      return k === 'github_url' || k === 'github';
    });
    if (githubFact) {
      const val = String(githubFact.fact_value || '').trim();
      if (val && isValueSemanticallyCompatibleWithField(field, val, 'document_fact')) {
        candidates.push({
          value: val,
          source_type: 'document_fact',
          source_label: formatDocumentFactSourceLabel(githubFact),
          confidence: 0.9,
          matched_key: 'portfolio_url',
          supporting_evidence_id: githubFact.fact_id || null,
        });
      }
    }
  }

  // Fallback to structured address/location components (e.g. State, Country, Zip, Address Line 1, City parsed from combined Vault facts)
  if (candidates.length === 0 && structuredAddr && profileKey) {
    let derivedVal = '';
    if (profileKey === 'street_address') {
      derivedVal = isAddressLine1Field
        ? structuredAddr.address_line_1
        : structuredAddr.full_address;
    } else if (profileKey === 'city') {
      derivedVal = structuredAddr.city;
    } else if (profileKey === 'state') {
      derivedVal = structuredAddr.state;
    } else if (profileKey === 'country') {
      derivedVal = structuredAddr.country;
    } else if (profileKey === 'pincode') {
      derivedVal = structuredAddr.pincode;
    }

    if (
      derivedVal &&
      isValueSemanticallyCompatibleWithField(field, derivedVal, 'document_fact')
    ) {
      candidates.push({
        value: derivedVal,
        source_type: 'document_fact',
        source_label: 'Approved Vault Address',
        confidence: 0.92,
        matched_key: profileKey,
      });
    }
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

function normalizeMemoryLookupLabel(rawLabel) {
  return String(rawLabel ?? '')
    .trim()
    .toLowerCase()
    .replace(/[*?:()"'“”‘’]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 300);
}

function extractMemoryEntryValue(rawEntry) {
  if (typeof rawEntry === 'string') {
    return rawEntry.trim();
  }
  if (rawEntry && typeof rawEntry === 'object') {
    const val = rawEntry.answer_value ?? rawEntry.user_edited_value ?? rawEntry.value;
    if (typeof val === 'string') {
      return val.trim();
    }
  }
  return '';
}

function computeTokenJaccard(a, b) {
  const tokensA = new Set(a.split(' ').filter((t) => t.length > 1));
  const tokensB = new Set(b.split(' ').filter((t) => t.length > 1));
  if (tokensA.size === 0 || tokensB.size === 0) {
    return 0;
  }
  let intersection = 0;
  for (const t of tokensA) {
    if (tokensB.has(t)) {
      intersection += 1;
    }
  }
  const union = tokensA.size + tokensB.size - intersection;
  return union > 0 ? intersection / union : 0;
}

function lookupSavedDomainMemory(savedDomainMemory, labelText) {
  if (!savedDomainMemory) {
    return '';
  }
  const norm = normalizeMemoryLookupLabel(labelText);
  if (!norm) {
    return '';
  }

  const candidates = [];
  if (Array.isArray(savedDomainMemory)) {
    for (const item of savedDomainMemory) {
      if (!item || typeof item !== 'object') continue;
      const itemNorm = normalizeMemoryLookupLabel(
        item.normalized_label ?? item.field_label ?? item.label_text ?? '',
      );
      const val = extractMemoryEntryValue(item);
      if (itemNorm && val) {
        candidates.push([itemNorm, val]);
      }
    }
  } else if (savedDomainMemory instanceof Map) {
    for (const [k, v] of savedDomainMemory.entries()) {
      const itemNorm = normalizeMemoryLookupLabel(
        (v && typeof v === 'object' ? v.normalized_label || v.label_text : '') || k,
      );
      const val = extractMemoryEntryValue(v);
      if (itemNorm && val) {
        candidates.push([itemNorm, val]);
      }
    }
  } else if (typeof savedDomainMemory === 'object') {
    for (const [k, v] of Object.entries(savedDomainMemory)) {
      const itemNorm = normalizeMemoryLookupLabel(k);
      const val = extractMemoryEntryValue(v);
      if (itemNorm && val) {
        candidates.push([itemNorm, val]);
      }
    }
  }

  const exact = candidates.find(([itemNorm]) => itemNorm === norm);
  if (exact) {
    return exact[1];
  }

  let bestScore = 0;
  let bestVal = '';
  for (const [itemNorm, val] of candidates) {
    const score = computeTokenJaccard(norm, itemNorm);
    if (score >= 0.85 && score > bestScore) {
      bestScore = score;
      bestVal = val;
    }
  }
  return bestVal;
}

function resolveOptionSubsetConflict(distinctCandidates, field) {
  const fieldType = String(field?.field_type || '').toLowerCase();
  if (
    distinctCandidates.length < 2 ||
    !['radio', 'select', 'combobox'].includes(fieldType) ||
    !Array.isArray(field?.options) ||
    field.options.length === 0
  ) {
    return null;
  }

  const normalizedOptions = field.options
    .map((o) => String(o || '').trim().toLowerCase())
    .filter(Boolean);
  if (normalizedOptions.length === 0) {
    return null;
  }

  const exactOptionMatches = distinctCandidates.filter((cand) =>
    normalizedOptions.includes(String(cand.value || '').trim().toLowerCase()),
  );
  if (exactOptionMatches.length !== 1) {
    return null;
  }

  const exactWinner = exactOptionMatches[0];
  const exactLower = String(exactWinner.value || '').trim().toLowerCase();
  const escapedExact = exactLower.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const containsWordRegex = new RegExp(`\\b${escapedExact}\\b`, 'i');

  const allOthersContainExact = distinctCandidates.every(
    (cand) => cand === exactWinner || containsWordRegex.test(String(cand.value || '')),
  );
  return allOthersContainExact ? exactWinner : null;
}

/**
 * Runs <1ms local Tier 1 heuristics, approved document-fact matching,
 * same-domain saved memory precedence, cross-source conflict detection,
 * Guardrail #4 blocking, and file upload classification.
 *
 * Accepts either a full `distillResult` object or a plain `fields` array.
 *
 * @param {object | Array<object>} distillResultOrFields
 * @param {object | null} profile
 * @param {Array<object>} [approvedFacts]
 * @param {Map<string, any> | Record<string, any> | null} [savedDomainMemory]
 */
export function runTier1Matching(
  distillResultOrFields,
  profile,
  approvedFacts = [],
  savedDomainMemory = null,
  options = {},
) {
  const startMs =
    typeof performance !== 'undefined' && typeof performance.now === 'function'
      ? performance.now()
      : Date.now();

  const explicitSourceMode =
    options && typeof options.sourceMode === 'string' ? options.sourceMode : null;
  const allowSiteMemory = explicitSourceMode
    ? explicitSourceMode === AUTOFILL_SOURCE_MODES.VAULT_PLUS_SITE_MEMORY
    : Boolean(savedDomainMemory);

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
  const structuredAddr = parseStructuredAddressAndLocation(profile, usableFacts);

  // Pre-scan non-sensitive form fields for context-aware city/address/DOB splitting
  const safeFieldsForContext = fields.filter((f) => !isSensitiveField(f));
  const resolvedContextKeys = new Set(
    safeFieldsForContext.map((f) => resolveTier1ProfileKey(f)).filter(Boolean),
  );
  const hasSeparateStateOrCountry =
    resolvedContextKeys.has('state') || resolvedContextKeys.has('country');
  const hasSeparateAddressParts =
    resolvedContextKeys.has('city') ||
    resolvedContextKeys.has('state') ||
    resolvedContextKeys.has('pincode') ||
    safeFieldsForContext.some((f) =>
      /\baddress\s+line\s*2\b/i.test(String(f.label_text || '')),
    );
  const hasMonthLikeField = safeFieldsForContext.some((f) => {
    const lbl = String(f.label_text || '').trim();
    const auto = String(f.automation_id || '').trim();
    return (
      !DOB_PART_EXCLUDE_REGEX.test(`${lbl} ${auto} ${f.section_header || ''}`) &&
      (f.select_kind === 'month' ||
        /^month$/i.test(lbl) ||
        /\b(?:birth|dob|bday).*m(?:onth)?\b/i.test(`${lbl} ${auto}`) ||
        (f.field_type === 'select' && looksLikeMonthOptions(f.options)))
    );
  });
  const hasDayLikeField = safeFieldsForContext.some((f) => {
    const lbl = String(f.label_text || '').trim();
    const auto = String(f.automation_id || '').trim();
    return (
      !DOB_PART_EXCLUDE_REGEX.test(`${lbl} ${auto} ${f.section_header || ''}`) &&
      (f.select_kind === 'day' ||
        /^day$/i.test(lbl) ||
        /\b(?:birth|dob|bday).*d(?:ay)?\b/i.test(`${lbl} ${auto}`) ||
        (f.field_type === 'select' && looksLikeDayOptions(f.options)))
    );
  });

  const formContext = {
    structuredAddr,
    hasSeparateStateOrCountry,
    hasSeparateAddressParts,
    hasDobSplitGroup: hasMonthLikeField && hasDayLikeField,
  };

  const evaluated_fields = [];
  const unresolved_fields = [];

  let tier1_matched_count = 0;
  let conflict_count = 0;
  let guardrail_blocked_count = 0;
  let file_upload_count = 0;

  for (const field of fields) {
    // 1. Strict Guardrail #4 Priority: ALWAYS run before any Tier 1 heuristic matching
    if (isSensitiveField(field)) {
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

    // 2A. Country checkbox groups (e.g. "Country or countries you anticipate working in" -> check matching approved country)
    if (field.field_type === 'checkbox') {
      const groupContext = `${field.group_label || ''} ${field.section_header || ''}`.trim();
      const candidateCountry = (
        String(profile?.country || '').trim() ||
        String(structuredAddr?.country || '').trim()
      );
      if (candidateCountry && COUNTRY_ANTICIPATE_WORK_GROUP_REGEX.test(groupContext)) {
        const boxLabel = String(field.label_text || '').trim().toLowerCase();
        const targetLower = candidateCountry.toLowerCase();
        if (boxLabel === targetLower) {
          tier1_matched_count += 1;
          evaluated_fields.push({
            field,
            decision: 'TIER_1_MATCH',
            matched_key: 'country_work_checkbox',
            proposed_value: 'true',
            confidence_score: 0.94,
            action: 'AUTO_FILL',
            source_type: 'document_fact',
            source_label: 'Document Vault — Country',
            supporting_evidence_id: null,
            conflict_warning: null,
            alternatives: [],
          });
          continue;
        }
      }
    }

    // 2B. Same-Domain Saved Memory takes precedence ONLY when site memory mode is enabled
    const savedMemoryVal = allowSiteMemory
      ? lookupSavedDomainMemory(savedDomainMemory, field.label_text)
      : '';
    if (
      savedMemoryVal &&
      isValueSemanticallyCompatibleWithField(field, savedMemoryVal, 'TIER_2_VECTOR')
    ) {
      let effectiveSavedVal = savedMemoryVal;
      if (field.field_type === 'tel') {
        effectiveSavedVal = formatPhoneForField(savedMemoryVal, field);
      } else if (field.field_type === 'number') {
        effectiveSavedVal = formatNoticePeriodForField(savedMemoryVal, field);
      }
      tier1_matched_count += 1;
      evaluated_fields.push({
        field,
        decision: 'TIER_1_MATCH',
        matched_key: 'saved_domain_memory',
        proposed_value: effectiveSavedVal,
        confidence_score: 0.94,
        action: 'AUTO_FILL',
        source_type: 'learned_memory',
        source_label: 'Saved Memory (This Site)',
        supporting_evidence_id: null,
        conflict_warning: null,
        alternatives: [],
      });
      continue;
    }

    // 3. Collect all local profile + approved document fact candidates
    const candidates = buildFieldCandidates(
      field,
      profile,
      usableFacts,
      formContext,
    );

    if (candidates.length > 0) {
      const isPhoneField =
        field.field_type === 'tel' ||
        candidates.some(
          (cand) =>
            cand.matched_key === 'phone_number' || cand.matched_key === 'phone',
        );
      const isCityField = candidates.some(
        (cand) => cand.matched_key === 'city',
      );
      const isDobField = candidates.some(
        (cand) => cand.matched_key === 'date_of_birth',
      );
      const isNoticeField = candidates.some(
        (cand) => cand.matched_key === 'notice_period_days',
      );

      // Deduplicate by normalized value (phone 10-digit, clean city name, ISO date, numeric notice period)
      const uniqueByValue = new Map();
      for (const cand of candidates) {
        let key;
        if (isPhoneField) {
          key =
            normalizePhoneForComparison(cand.value) ||
            normalizeComparableValue(cand.value);
        } else if (isCityField) {
          key = normalizeComparableValue(extractCleanCityName(cand.value));
        } else if (isDobField) {
          const parsed = parseFlexibleDate(cand.value);
          key = parsed ? parsed.iso : normalizeComparableValue(cand.value);
        } else if (isNoticeField) {
          const numMatch = String(cand.value || '').match(/\d+/);
          key = numMatch ? numMatch[0] : normalizeComparableValue(cand.value);
        } else {
          key = normalizeComparableValue(cand.value);
        }
        const existing = uniqueByValue.get(key);
        if (!existing || cand.confidence > existing.confidence) {
          uniqueByValue.set(key, cand);
        }
      }

      const distinctCandidates = Array.from(uniqueByValue.values()).map((cand) =>
        isPhoneField
          ? { ...cand, value: formatPhoneForField(cand.value, field) }
          : cand,
      );

      if (distinctCandidates.length >= 2) {
        const subsetWinner = resolveOptionSubsetConflict(distinctCandidates, field);
        if (subsetWinner) {
          tier1_matched_count += 1;
          evaluated_fields.push({
            field,
            decision: 'TIER_1_MATCH',
            matched_key: subsetWinner.matched_key,
            proposed_value: subsetWinner.value,
            confidence_score: subsetWinner.confidence,
            action: 'AUTO_FILL',
            source_type: subsetWinner.source_type,
            source_label: subsetWinner.source_label,
            supporting_evidence_id: subsetWinner.supporting_evidence_id || null,
            conflict_warning: null,
            alternatives: [],
          });
          continue;
        }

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
