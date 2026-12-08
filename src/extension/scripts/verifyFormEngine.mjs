import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { detectPortalAdapter } from '../utils/atsAdapters.js';
import { createContractMockResponses } from '../utils/contractAdapter.js';
import { DEFAULT_SYNTHETIC_PROFILE } from '../utils/defaultSyntheticProfile.js';
import {
  detectSelectKindFromAllOptions,
  distillCareerPageDOM,
  findVisibleFileUploadContainer,
} from '../utils/domDistiller.js';
import { classifyFileInput } from '../utils/fileUploader.js';
import {
  aggregateFrameScanResults,
  aggregateFrameSummaries,
  shouldMountFloatingWidget,
} from '../utils/frameCoordinator.js';
import { inspectPageRestrictions } from '../utils/pageGuard.js';
import {
  normalizeDateInputValue,
  normalizeNumericInputValue,
  setReactSafeInputValue,
} from '../utils/reactSafeFiller.js';
import { readControlValue } from '../utils/selfLearningTracker.js';
import {
  AUTOFILL_SOURCE_MODES,
  buildAutofillProfileFromApprovedFacts,
  buildComboboxSearchQueries,
  formatDateForField,
  formatPhoneForField,
  inferVisaSponsorshipAnswer,
  inferWorkAuthorizationAnswer,
  isValueSemanticallyCompatibleWithField,
  LEGAL_AND_SENSITIVE_REGEX,
  normalizePhoneForComparison,
  normalizeSchoolName,
  parseFlexibleDate,
  parseStructuredAddressAndLocation,
  runTier1Matching,
} from '../utils/tier1Heuristics.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const EXTENSION_ROOT = path.resolve(__dirname, '..');
const REPO_ROOT = path.resolve(EXTENSION_ROOT, '..', '..');
const GENERIC_MOCK_PATH = path.join(
  REPO_ROOT,
  'test-data',
  'mock-portals',
  'generic-career-mock.html',
);

function runCheck(name, fn) {
  try {
    fn();
    console.log(`  [PASS] ${name}`);
  } catch (error) {
    console.error(`  [FAIL] ${name}`);
    console.error(`         ${error instanceof Error ? error.stack || error.message : String(error)}`);
    process.exitCode = 1;
  }
}

function createMockDoc({
  title = '',
  bodyText = '',
  selectorCounts = {},
  iframes = [],
  buttons = [],
} = {}) {
  return {
    title,
    body: { textContent: bodyText },
    querySelector(selector) {
      const list = this.querySelectorAll(selector);
      return list[0] || null;
    },
    querySelectorAll(selector) {
      if (selector === 'iframe') {
        return iframes;
      }
      if (selector.includes('button')) {
        return buttons;
      }
      for (const [key, count] of Object.entries(selectorCounts)) {
        if (selector.includes(key) && count > 0) {
          return Array.from({ length: count }, () => ({
            hasAttribute: () => false,
            getAttribute: () => '',
            hidden: false,
          }));
        }
      }
      return [];
    },
  };
}

console.log('Running HireLoop AI Module 3 Expanded Form Engine verification...\n');

// 1. detectPortalAdapter classification + multi-step wizard detection
runCheck('detectPortalAdapter classifies Greenhouse, Workday, Lever, Ashby, SmartRecruiters, and generic non-ATS URLs', () => {
  const cases = [
    ['https://boards.greenhouse.io/fintechcorp/jobs/12345', 'greenhouse', false],
    ['https://acme.wd5.myworkdayjobs.com/en-US/Careers/job/Bengaluru/apply', 'workday', false],
    ['https://jobs.lever.co/cloudsys/abcd-1234/apply', 'lever', false],
    ['https://jobs.ashbyhq.com/novagrid/role-42/application', 'ashby', false],
    ['https://jobs.smartrecruiters.com/NovaGrid/74399912345', 'smartrecruiters', false],
    ['https://careers.novagrid-example.com/jobs/platform-engineer', 'generic', true],
    ['http://127.0.0.1:4173/generic-career-mock.html', 'generic', true],
  ];

  for (const [url, expectedId, expectedGeneric] of cases) {
    const adapter = detectPortalAdapter(url);
    assert.equal(adapter.id, expectedId, `Expected ${url} -> ${expectedId}, got ${adapter.id}`);
    assert.equal(adapter.isGenericFallback, expectedGeneric);
    assert.ok(adapter.label.length > 0);
    assert.ok(Array.isArray(adapter.repeaterButtonKeywords) && adapter.repeaterButtonKeywords.length > 0);
    assert.ok(Array.isArray(adapter.stepNavigationHints) && adapter.stepNavigationHints.length > 0);
    assert.ok(Array.isArray(adapter.customControlSelectors) && adapter.customControlSelectors.length >= 4);
  }

  const wizardDoc = createMockDoc({
    bodyText: 'Application Form — Step 1 of 3',
  });
  const wizardAdapter = detectPortalAdapter('https://careers.example.com/apply', wizardDoc);
  assert.equal(wizardAdapter.id, 'generic');
  assert.equal(wizardAdapter.isMultiStepWizard, true);
  assert.ok(wizardAdapter.multiStepNotice && wizardAdapter.multiStepNotice.length > 0);
});

// 2. tier1Heuristics: approved document facts, conflict detection, blank missing fields, Guardrail #4
runCheck('tier1Heuristics matches approved facts with attribution, flags conflicts, leaves missing blank, and blocks sensitive fields', () => {
  const mock = createContractMockResponses();

  // Also verify mock total-facts consistency across the 3 mock documents
  const docFactsSum = mock.documents.reduce(
    (sum, doc) => sum + doc.approved_facts_count,
    0,
  );
  assert.equal(
    mock.facts.length,
    docFactsSum,
    `Mock facts length (${mock.facts.length}) must equal sum of document approved_facts_count (${docFactsSum})`,
  );

  const factsWithConflicts = [
    ...mock.facts,
    // Conflicting document fact against Local Profile city ("Bengaluru" vs "Mumbai")
    {
      fact_id: 'fact_conflict_city',
      fact_key: 'city',
      fact_label: 'Current City',
      fact_value: 'Mumbai',
      source_document_id: 'doc_synth_personal_01',
      source_filename: 'Personal_Details_Synthetic.txt',
      confidence: 0.91,
      approval_status: 'approved',
    },
    // Second conflicting document fact for expected_ctc ("24 LPA" vs "22 LPA")
    {
      fact_id: 'fact_conflict_ctc',
      fact_key: 'expected_ctc',
      fact_label: 'Expected Annual CTC',
      fact_value: '22 LPA',
      source_document_id: 'doc_synth_cover_01',
      source_filename: 'Candidate_1_CoverLetter.pdf',
      confidence: 0.84,
      approval_status: 'approved',
    },
  ];

  const fields = [
    { field_uid: 'f1', label_text: 'Full Name', field_type: 'text', section_header: '', automation_id: 'full_name', options: [], required: true },
    { field_uid: 'f2', label_text: "Father's Name / Parent's Name", field_type: 'text', section_header: '', automation_id: 'father_name', options: [], required: false },
    { field_uid: 'f3', label_text: 'Permanent Address', field_type: 'textarea', section_header: '', automation_id: 'permanent_address', options: [], required: false },
    { field_uid: 'f4', label_text: 'Work Mode Preference', field_type: 'radio', section_header: '', automation_id: 'work_mode', options: ['Hybrid', 'Remote', 'Onsite'], required: false },
    { field_uid: 'f5', label_text: 'Current City', field_type: 'text', section_header: '', automation_id: 'city', options: [], required: true },
    { field_uid: 'f6', label_text: 'Expected Annual CTC', field_type: 'text', section_header: '', automation_id: 'expected_ctc', options: [], required: false },
    { field_uid: 'f7', label_text: 'Preferred Start Quarter (Unknown)', field_type: 'text', section_header: '', automation_id: 'start_q', options: [], required: false },
    { field_uid: 'f8', label_text: 'Candidate Portal Password', field_type: 'password', section_header: '', automation_id: 'password', options: [], required: false },
    { field_uid: 'f9', label_text: 'I certify under penalty of perjury that all info is accurate', field_type: 'checkbox', section_header: '', automation_id: 'perjury', options: [], required: true },
  ];

  const result = runTier1Matching(fields, DEFAULT_SYNTHETIC_PROFILE, factsWithConflicts);
  const byUid = new Map(result.evaluated_fields.map((item) => [item.field.field_uid, item]));

  // Profile match
  assert.equal(byUid.get('f1').decision, 'TIER_1_MATCH');
  assert.equal(byUid.get('f1').proposed_value, 'Aarav Sharma');
  assert.equal(byUid.get('f1').source_type, 'profile');
  assert.equal(byUid.get('f1').source_label, 'Local Profile');

  // Non-resume approved document fact match (Father's Name)
  assert.equal(byUid.get('f2').decision, 'TIER_1_MATCH');
  assert.equal(byUid.get('f2').proposed_value, 'Rajesh Sharma (Synthetic)');
  assert.equal(byUid.get('f2').source_type, 'document_fact');
  assert.equal(byUid.get('f2').source_label, "Personal_Details_Synthetic.txt — Father's Name");

  // Permanent Address match on textarea
  assert.equal(byUid.get('f3').decision, 'TIER_1_MATCH');
  assert.match(byUid.get('f3').proposed_value, /42 Synthetic Tech Park Road/);
  assert.equal(byUid.get('f3').source_type, 'document_fact');

  // Work Mode Preference match on custom ARIA radiogroup
  assert.equal(byUid.get('f4').decision, 'TIER_1_MATCH');
  assert.equal(byUid.get('f4').proposed_value, 'Hybrid');
  assert.equal(byUid.get('f4').source_type, 'document_fact');

  // Conflict between profile and document fact (City: Bengaluru vs Mumbai)
  const cityConflict = byUid.get('f5');
  assert.equal(cityConflict.decision, 'TIER_1_CONFLICT');
  assert.equal(cityConflict.action, 'ghost_text');
  assert.equal(cityConflict.confidence_score, 0.65);
  assert.ok(cityConflict.conflict_warning.includes('Conflicting values'));
  assert.equal(cityConflict.alternatives.length, 2);

  // Conflict between two approved document facts (CTC: 24 LPA vs 22 LPA)
  const ctcConflict = byUid.get('f6');
  assert.equal(ctcConflict.decision, 'TIER_1_CONFLICT');
  assert.equal(ctcConflict.action, 'ghost_text');
  assert.equal(ctcConflict.confidence_score, 0.65);
  assert.equal(ctcConflict.alternatives.length, 2);

  // Unmatched field left blank (never invented)
  const missing = byUid.get('f7');
  assert.equal(missing.proposed_value, null);
  assert.equal(missing.action, 'manual_required');

  // Password & legal attestation hard-blocked
  assert.equal(byUid.get('f8').decision, 'GUARDRAIL_BLOCK');
  assert.equal(byUid.get('f8').proposed_value, null);
  assert.equal(byUid.get('f9').decision, 'GUARDRAIL_BLOCK');
  assert.equal(byUid.get('f9').proposed_value, null);
});

// 3. inspectPageRestrictions: anti-bot interstitial, login wall, inline CAPTCHA warning, cross-origin iframe
runCheck('inspectPageRestrictions detects blocking anti-bot/login walls and non-blocking inline CAPTCHA/iframe warnings', () => {
  // 3A. Blocking Cloudflare / Turnstile interstitial
  const cfDoc = createMockDoc({
    title: 'Just a moment...',
    bodyText: 'Checking your browser before accessing this site.',
    selectorCounts: { '.cf-turnstile': 1 },
  });
  const cfRes = inspectPageRestrictions(cfDoc, []);
  assert.equal(cfRes.status, 'blocked');
  assert.equal(cfRes.manualFallbackRecommended, true);

  // 3B. Standalone CAPTCHA with < 2 fillable fields
  const standaloneCaptchaDoc = createMockDoc({
    title: 'Verify Access',
    selectorCounts: { '.g-recaptcha': 1 },
  });
  const standaloneRes = inspectPageRestrictions(standaloneCaptchaDoc, [
    { field_uid: 'f1', label_text: 'Email', field_type: 'email' },
  ]);
  assert.equal(standaloneRes.status, 'blocked');
  assert.equal(standaloneRes.manualFallbackRecommended, true);

  // 3C. Login-only wall (password input + < 2 non-auth fields)
  const loginDoc = createMockDoc({
    title: 'Candidate Sign In',
    selectorCounts: { 'input[type="password"]': 1 },
  });
  const loginRes = inspectPageRestrictions(loginDoc, [
    { field_uid: 'f1', label_text: 'Email', field_type: 'email' },
    { field_uid: 'f2', label_text: 'Remember me', field_type: 'checkbox' },
  ]);
  assert.equal(loginRes.status, 'blocked');
  assert.equal(loginRes.reason, 'login_wall');
  assert.equal(loginRes.manualFallbackRecommended, true);

  // 3D. Inline CAPTCHA alongside real application fields -> non-blocking warning
  const inlineCaptchaDoc = createMockDoc({
    title: 'Platform Engineer Application',
    selectorCounts: { '.g-recaptcha': 1, 'input[type="password"]': 1 },
  });
  const inlineRes = inspectPageRestrictions(inlineCaptchaDoc, [
    { field_uid: 'f1', label_text: 'Full Name', field_type: 'text' },
    { field_uid: 'f2', label_text: 'Email', field_type: 'email' },
    { field_uid: 'f3', label_text: 'City', field_type: 'text' },
  ]);
  assert.equal(inlineRes.status, 'warning');
  assert.equal(inlineRes.manualFallbackRecommended, false);
  assert.equal(inlineRes.hasInlineCaptcha, true);
  assert.ok(inlineRes.warnings.length >= 1);

  // 3E. Cross-origin application iframe warning
  const iframeDoc = createMockDoc({
    title: 'Company Careers',
    iframes: [
      {
        getAttribute(attr) {
          if (attr === 'src') return 'https://boards.greenhouse.io/embed/job_app?for=acme';
          if (attr === 'title') return 'Job Application Form';
          return '';
        },
        get contentDocument() {
          throw new Error('SecurityError: cross-origin frame');
        },
      },
    ],
  });
  const iframeRes = inspectPageRestrictions(iframeDoc, [
    { field_uid: 'f1', label_text: 'Full Name', field_type: 'text' },
    { field_uid: 'f2', label_text: 'Email', field_type: 'email' },
  ]);
  assert.equal(iframeRes.status, 'warning');
  assert.equal(iframeRes.crossOriginIframeCount, 1);
  assert.ok(iframeRes.warnings.some((w) => /cross-origin/i.test(w)));
});

// 4. Generic non-ATS mock portal fixture check
runCheck('test-data/mock-portals/generic-career-mock.html contains Shadow DOM, ARIA radiogroup, parent name, and CAPTCHA marker', () => {
  assert.ok(
    fs.existsSync(GENERIC_MOCK_PATH),
    `Missing generic mock portal at ${GENERIC_MOCK_PATH}`,
  );
  const html = fs.readFileSync(GENERIC_MOCK_PATH, 'utf8');
  assert.match(html, /<custom-career-field\b/i, 'Missing <custom-career-field> web component');
  assert.match(html, /attachShadow\(\{\s*mode:\s*['"]open['"]\s*\}\)/, 'Missing open Shadow DOM attachment');
  assert.match(html, /Expected Annual CTC/i, 'Missing Expected Annual CTC Shadow DOM field');
  assert.match(html, /role="radiogroup"/, 'Missing ARIA role="radiogroup"');
  assert.match(html, /Work Mode Preference/i, 'Missing Work Mode Preference radiogroup');
  assert.match(html, /Father's Name/i, "Missing Father's Name / Parent's Name field");
  assert.match(html, /Permanent Address/i, 'Missing Permanent Address field');
  assert.match(html, /class="g-recaptcha\b/, 'Missing .g-recaptcha non-blocking CAPTCHA marker');
  assert.match(html, /penalty of perjury/i, 'Missing legal perjury checkbox');
  assert.match(html, /type="password"/, 'Missing password input');
  assert.match(html, /Submit Application/i, 'Missing Submit Application button');
});

// 5. Phase B Guardrail #4 tightened sensitive blocking, DemoQA split-name, and cross-type recall guard
runCheck('Phase B: tightened Guardrail #4, split-name precision, and cross-type recall guard', () => {
  const blockedSamples = [
    { field_uid: 's1', label_text: 'Credit Card Number', field_type: 'text', automation_id: 'cc_number' },
    { field_uid: 's2', label_text: 'CVV', field_type: 'text', automation_id: 'cvc' },
    { field_uid: 's3', label_text: 'Card Expiration Date', field_type: 'text', automation_id: 'cc_exp' },
    { field_uid: 's4', label_text: 'Bank Account Number', field_type: 'text', automation_id: 'bank_acc' },
    { field_uid: 's5', label_text: 'Routing Number', field_type: 'text', automation_id: 'routing' },
    { field_uid: 's6', label_text: 'Social Security Number (SSN)', field_type: 'text', automation_id: 'ssn' },
    { field_uid: 's7', label_text: 'Aadhaar Number', field_type: 'text', automation_id: 'aadhaar' },
    { field_uid: 's8', label_text: 'PAN Card Number', field_type: 'text', automation_id: 'pan_no' },
    { field_uid: 's9', label_text: "Driver's License Number", field_type: 'text', automation_id: 'dl' },
    { field_uid: 's10', label_text: 'Passport Number', field_type: 'text', automation_id: 'passport' },
    { field_uid: 's11', label_text: 'I agree to the Terms and Conditions', field_type: 'checkbox', automation_id: 'tos' },
    { field_uid: 's12', label_text: 'One-Time Verification Code (OTP)', field_type: 'text', automation_id: 'otp' },
  ];

  const guardRes = runTier1Matching(blockedSamples, DEFAULT_SYNTHETIC_PROFILE, []);
  assert.equal(guardRes.guardrail_blocked_count, blockedSamples.length);
  for (const item of guardRes.evaluated_fields) {
    assert.equal(item.decision, 'GUARDRAIL_BLOCK', `Expected GUARDRAIL_BLOCK for ${item.field.label_text}`);
    assert.equal(item.proposed_value, null);
  }

  // Must NOT false-positive on Pin Code or Years of Experience
  assert.equal(LEGAL_AND_SENSITIVE_REGEX.test('Pin Code'), false);
  assert.equal(LEGAL_AND_SENSITIVE_REGEX.test('Years of Experience'), false);

  // DemoQA split-name: generic "Name" row label with specific automation_id cues
  const splitNameFields = [
    { field_uid: 'n1', label_text: 'Name', field_type: 'text', section_header: '', automation_id: 'firstName', options: [], required: true },
    { field_uid: 'n2', label_text: 'Name', field_type: 'text', section_header: '', automation_id: 'lastName', options: [], required: true },
  ];
  const splitRes = runTier1Matching(splitNameFields, DEFAULT_SYNTHETIC_PROFILE, []);
  const splitByUid = new Map(splitRes.evaluated_fields.map((e) => [e.field.field_uid, e]));
  assert.equal(splitByUid.get('n1').proposed_value, 'Aarav');
  assert.equal(splitByUid.get('n2').proposed_value, 'Sharma');

  // Cross-type memory recall guard: date value must NOT apply to non-date "Subjects" field
  assert.equal(
    isValueSemanticallyCompatibleWithField(
      { label_text: 'Subjects', field_type: 'text', automation_id: 'subjectsInput' },
      '16 Dec 2026',
      'TIER_2_VECTOR',
    ),
    false,
  );
  assert.equal(
    isValueSemanticallyCompatibleWithField(
      { label_text: 'Date of Birth', field_type: 'text', automation_id: 'dateOfBirthInput' },
      '16 Dec 2026',
      'TIER_2_VECTOR',
    ),
    true,
  );
});

// 6. QA Audit Regression Suite: Phone normalization, RoboForm card Guardrail #4, DD/MM/YYYY splitting, structured address & Vault aliases
runCheck('QA Regression: phone normalization & 10-digit format, RoboForm card Guardrail #4, DD/MM/YYYY date splitting, structured address & Tier 1 aliases', () => {
  // 6A. Phone normalization eliminates false conflict (+91 98765 43210 vs 98765 43210) & formats 10-digit inputs
  assert.equal(normalizePhoneForComparison('+91 98765 43210'), '9876543210');
  assert.equal(normalizePhoneForComparison('98765 43210'), '9876543210');
  assert.equal(
    formatPhoneForField('+91 98765 43210', {
      label_text: 'Mobile (10 Digits)',
      max_length: 10,
    }),
    '9876543210',
  );

  const liveProfile = {
    full_name: 'Aarav Sharma',
    first_name: 'Aarav',
    last_name: 'Sharma',
    email: 'aarav.real@example.com',
    phone_code: '+91',
    phone_number: '98765 43210',
    city: 'Bengaluru, Karnataka, India',
    permanent_address:
      '42 Innovation Park Road, Indiranagar, Bengaluru, Karnataka 560038',
    github_url: 'https://github.com/aarav-real',
    preferred_role: 'Senior Backend Engineer',
  };

  const approvedVaultFacts = [
    {
      fact_id: 'f_phone',
      fact_key: 'phone',
      fact_label: 'Phone',
      fact_value: '+91 98765 43210',
      approval_status: 'approved',
    },
    {
      fact_id: 'f_dob',
      fact_key: 'date_of_birth',
      fact_label: 'Date of Birth',
      fact_value: '14/08/1999',
      approval_status: 'approved',
    },
    {
      fact_id: 'f_city',
      fact_key: 'city',
      fact_label: 'City',
      fact_value: 'Bengaluru, Karnataka, India',
      approval_status: 'approved',
    },
    {
      fact_id: 'f_addr',
      fact_key: 'permanent_address',
      fact_label: 'Permanent Address',
      fact_value:
        '42 Innovation Park Road, Indiranagar, Bengaluru, Karnataka 560038',
      approval_status: 'approved',
    },
    {
      fact_id: 'f_notice',
      fact_key: 'notice_period_days',
      fact_label: 'Notice Period',
      fact_value: '30 Days',
      approval_status: 'approved',
    },
    {
      fact_id: 'f_work_auth',
      fact_key: 'work_authorization',
      fact_label: 'Work Authorization',
      fact_value: 'Authorized to work in India (No visa sponsorship required)',
      approval_status: 'approved',
    },
  ];

  // 6B. Guardrail #4 blocks RoboForm Card Customer Service Phone, Card User Name, Card Expiration Date, Issuing Bank BEFORE Tier 1
  const roboCardFields = [
    { field_uid: 'c1', label_text: 'Card Customer Service Phone', field_type: 'tel', automation_id: 'cc_phone' },
    { field_uid: 'c2', label_text: 'Card User Name', field_type: 'text', automation_id: 'cc_user' },
    { field_uid: 'c3', label_text: 'Card Expiration Date', field_type: 'text', automation_id: 'cc_exp_date' },
    { field_uid: 'c4', label_text: 'Issuing Bank', field_type: 'text', automation_id: 'bank_name' },
  ];
  const cardRes = runTier1Matching(roboCardFields, liveProfile, approvedVaultFacts);
  assert.equal(cardRes.guardrail_blocked_count, roboCardFields.length);
  for (const ev of cardRes.evaluated_fields) {
    assert.equal(ev.decision, 'GUARDRAIL_BLOCK', `Expected GUARDRAIL_BLOCK for ${ev.field.label_text}`);
    assert.equal(ev.proposed_value, null);
  }

  // 6C. DD/MM/YYYY date parsing & split Month/Day/Year dropdowns (14/08/1999 -> Month 08/August, Day 14, Year 1999)
  const parsedDob = parseFlexibleDate('14/08/1999');
  assert.ok(parsedDob);
  assert.equal(parsedDob.day, 14);
  assert.equal(parsedDob.month, 8);
  assert.equal(parsedDob.year, 1999);
  assert.equal(parsedDob.monthPadded, '08');
  assert.equal(
    formatDateForField(parsedDob, { label_text: 'Date of Birth', field_type: 'text', automation_id: 'dateOfBirthInput' }),
    '14 Aug 1999',
  );
  assert.equal(
    formatDateForField(parsedDob, { label_text: 'Date of Birth', field_type: 'date' }),
    '1999-08-14',
  );

  // 6D. Structured address parser
  const parsedAddr = parseStructuredAddressAndLocation(liveProfile, approvedVaultFacts);
  assert.equal(parsedAddr.address_line_1, '42 Innovation Park Road, Indiranagar');
  assert.equal(parsedAddr.city, 'Bengaluru');
  assert.equal(parsedAddr.state, 'Karnataka');
  assert.equal(parsedAddr.country, 'India');
  assert.equal(parsedAddr.pincode, '560038');
  assert.equal(
    inferVisaSponsorshipAnswer('Authorized to work in India', ['Yes', 'No']),
    'No',
  );

  // 6E. End-to-end Tier 1 form run covering RoboForm + DemoQA + Greenhouse fields together
  const universalFields = [
    { field_uid: 'u_phone_std', label_text: 'Phone Number', field_type: 'tel', automation_id: 'phone' },
    { field_uid: 'u_phone_10', label_text: 'Mobile (10 Digits)', field_type: 'text', automation_id: 'userNumber', max_length: 10 },
    { field_uid: 'u_addr1', label_text: 'Address Line 1', field_type: 'text', automation_id: 'addr1' },
    { field_uid: 'u_cur_addr', label_text: 'Current Address', field_type: 'textarea', automation_id: 'currentAddress' },
    { field_uid: 'u_city', label_text: 'City', field_type: 'text', automation_id: 'city' },
    { field_uid: 'u_state', label_text: 'State', field_type: 'text', automation_id: 'state' },
    { field_uid: 'u_country', label_text: 'Country', field_type: 'text', automation_id: 'country' },
    { field_uid: 'u_zip', label_text: 'Zip', field_type: 'text', automation_id: 'zip' },
    { field_uid: 'u_notice', label_text: 'Current Notice Period (Days)', field_type: 'number', automation_id: 'gh-notice' },
    { field_uid: 'u_website', label_text: 'Web Site', field_type: 'url', automation_id: 'website' },
    { field_uid: 'u_pos', label_text: 'Position', field_type: 'text', automation_id: 'position' },
    { field_uid: 'u_visa', label_text: 'Do you require visa sponsorship?', field_type: 'radio', automation_id: 'visa', options: ['Yes', 'No'] },
    {
      field_uid: 'u_dob_m',
      label_text: 'Month',
      field_type: 'select',
      automation_id: '67bday_m',
      options: ['01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '11', '12'],
    },
    {
      field_uid: 'u_dob_d',
      label_text: 'Day',
      field_type: 'select',
      automation_id: '66bday_d',
      options: Array.from({ length: 31 }, (_, i) => String(i + 1).padStart(2, '0')),
    },
    {
      field_uid: 'u_dob_y',
      label_text: 'Year',
      field_type: 'select',
      automation_id: '68bday_y',
      options: ['1998', '1999', '2000'],
    },
    { field_uid: 'u_dob_single', label_text: 'Date of Birth', field_type: 'text', automation_id: 'dateOfBirthInput' },
  ];

  const uniRes = runTier1Matching(universalFields, liveProfile, approvedVaultFacts);
  const uById = new Map(uniRes.evaluated_fields.map((e) => [e.field.field_uid, e]));

  assert.equal(uById.get('u_phone_std').decision, 'TIER_1_MATCH', 'Phone must NOT false-conflict between +91 and local format');
  assert.equal(uById.get('u_phone_10').decision, 'TIER_1_MATCH');
  assert.equal(uById.get('u_phone_10').proposed_value, '9876543210');

  assert.equal(uById.get('u_addr1').proposed_value, '42 Innovation Park Road, Indiranagar');
  assert.equal(
    uById.get('u_cur_addr').proposed_value,
    '42 Innovation Park Road, Indiranagar, Bengaluru, Karnataka 560038',
  );
  assert.equal(uById.get('u_city').proposed_value, 'Bengaluru');
  assert.equal(uById.get('u_state').proposed_value, 'Karnataka');
  assert.equal(uById.get('u_country').proposed_value, 'India');
  assert.equal(uById.get('u_zip').proposed_value, '560038');

  assert.equal(uById.get('u_notice').decision, 'TIER_1_MATCH');
  assert.equal(uById.get('u_notice').proposed_value, '30');
  assert.equal(uById.get('u_website').proposed_value, 'https://github.com/aarav-real');
  assert.equal(uById.get('u_pos').proposed_value, 'Senior Backend Engineer');
  assert.equal(uById.get('u_visa').proposed_value, 'No');

  assert.equal(uById.get('u_dob_m').proposed_value, '08');
  assert.equal(uById.get('u_dob_d').proposed_value, '14');
  assert.equal(uById.get('u_dob_y').proposed_value, '1999');
  assert.equal(uById.get('u_dob_single').proposed_value, '14 Aug 1999');
});

// 7. Type-safe DOM writer normalization for <input type="number"> and <input type="date">
runCheck('reactSafeFiller normalizes number ("30 Days" -> "30", "Immediate" -> "0", bounds) and date ("14/08/1999" -> "1999-08-14") before assignment', () => {
  const createMockInput = ({ type = 'text', min = '', max = '', initialValue = '' } = {}) => ({
    tagName: 'INPUT',
    type,
    min,
    max,
    value: initialValue,
    nodeType: 1,
    textContent: '',
    hasAttribute: () => false,
    getAttribute: (name) => {
      if (name === 'type') return type;
      if (name === 'min') return min;
      if (name === 'max') return max;
      return '';
    },
    dispatchEvent: () => true,
  });

  // 7A. "30 Days" -> "30"
  const numInput = createMockInput({ type: 'number', min: '0', max: '180' });
  assert.equal(setReactSafeInputValue(numInput, '30 Days'), true);
  assert.equal(numInput.value, '30');

  // 7B. "Immediate" -> "0"
  const immInput = createMockInput({ type: 'number', min: '0', max: '180' });
  assert.equal(setReactSafeInputValue(immInput, 'Immediate'), true);
  assert.equal(immInput.value, '0');

  // 7C. "5+ years", "28.5 LPA", "1,200"
  assert.equal(normalizeNumericInputValue('5+ years'), '5');
  assert.equal(normalizeNumericInputValue('28.5 LPA'), '28.5');
  assert.equal(normalizeNumericInputValue('1,200'), '1200');

  // 7D. Non-numeric ("Negotiable") & out-of-range ("250" or "-5") return false without touching value
  const invalidTextInput = createMockInput({ type: 'number', min: '0', max: '180', initialValue: '' });
  assert.equal(setReactSafeInputValue(invalidTextInput, 'Negotiable'), false);
  assert.equal(invalidTextInput.value, '');

  const outOfRangeHigh = createMockInput({ type: 'number', min: '0', max: '180', initialValue: '' });
  assert.equal(setReactSafeInputValue(outOfRangeHigh, '250 Days'), false);
  assert.equal(outOfRangeHigh.value, '');

  const outOfRangeLow = createMockInput({ type: 'number', min: '0', max: '180', initialValue: '' });
  assert.equal(setReactSafeInputValue(outOfRangeLow, '-5'), false);
  assert.equal(outOfRangeLow.value, '');

  // 7E. "14/08/1999" -> "1999-08-14" on <input type="date">
  const dateInput = createMockInput({ type: 'date' });
  assert.equal(setReactSafeInputValue(dateInput, '14/08/1999'), true);
  assert.equal(dateInput.value, '1999-08-14');
  assert.equal(normalizeDateInputValue('14 Aug 1999'), '1999-08-14');
  assert.equal(normalizeDateInputValue('08/14/1999'), '1999-08-14');
  assert.equal(setReactSafeInputValue(createMockInput({ type: 'date' }), 'not-a-date'), false);
});

// 8. Live-ATS QA upgrades: RoboForm 31-day select_kind, standalone Sex/Gender guardrail,
//    same-domain memory precedence over conflict, Ashby Yes/No button toggle group, and multi-frame coordinator
runCheck('Live-ATS upgrades: 31-day select_kind, Sex/Gender guardrail, memory precedence, Ashby toggles, and frame coordinator', () => {
  // 8A. Day <select> with 31 options (01..31) detected BEFORE 25-option cap & maps 14/08/1999 -> Day "14"
  const fullDayOptions = Array.from({ length: 31 }, (_, i) => String(i + 1).padStart(2, '0'));
  const cappedDayOptions = fullDayOptions.slice(0, 25);
  assert.equal(detectSelectKindFromAllOptions(fullDayOptions), 'day');
  assert.equal(
    detectSelectKindFromAllOptions(['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']),
    'month',
  );
  assert.equal(
    detectSelectKindFromAllOptions(['1990', '1991', '1992', '1993', '1994', '1995', '1996', '1997', '1998', '1999', '2000']),
    'year',
  );

  const dobProfile = { full_name: 'Aarav Real', email: 'aarav.real@example.com' };
  const dobFacts = [
    { fact_key: 'date_of_birth', fact_value: '14/08/1999', status: 'approved', source_document: 'id.pdf' },
  ];
  const roboDobFields = [
    {
      field_uid: 'rf_day_capped',
      label_text: 'Date of Birth',
      field_type: 'select',
      automation_id: '66bday_d',
      options: cappedDayOptions,
      select_kind: 'day',
    },
    {
      field_uid: 'rf_day_fallback_no_kind',
      label_text: 'Birth Date',
      field_type: 'select',
      automation_id: 'bday_select',
      options: cappedDayOptions,
    },
    {
      field_uid: 'rf_month',
      label_text: 'Birth Month',
      field_type: 'select',
      automation_id: '67bday_m',
      options: ['01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '11', '12'],
      select_kind: 'month',
    },
  ];
  const roboRes = runTier1Matching(roboDobFields, dobProfile, dobFacts);
  const roboMap = new Map(roboRes.evaluated_fields.map((e) => [e.field.field_uid, e]));
  assert.equal(roboMap.get('rf_day_capped').proposed_value, '14', 'Day select with select_kind="day" must fill 14, not 08');
  assert.equal(roboMap.get('rf_day_fallback_no_kind').proposed_value, '14', 'Capped 01..25 Day select fallback must fill 14, not 08');
  assert.equal(roboMap.get('rf_month').proposed_value, '08');

  // 8B. Standalone Sex / Gender fields are hard-blocked by Guardrail #4
  const genderRes = runTier1Matching(
    [
      { field_uid: 'g_sex', label_text: 'Sex', field_type: 'select', options: ['Male', 'Female'] },
      { field_uid: 'g_gender', label_text: 'Gender', field_type: 'radio', options: ['Male', 'Female', 'Other'] },
    ],
    dobProfile,
    [
      { fact_key: 'sex', fact_value: 'Male', status: 'approved' },
      { fact_key: 'gender', fact_value: 'Male', status: 'approved' },
    ],
  );
  const gMap = new Map(genderRes.evaluated_fields.map((e) => [e.field.field_uid, e]));
  assert.equal(gMap.get('g_sex').decision, 'GUARDRAIL_BLOCK');
  assert.equal(gMap.get('g_sex').proposed_value, null);
  assert.equal(gMap.get('g_gender').decision, 'GUARDRAIL_BLOCK');
  assert.equal(gMap.get('g_gender').proposed_value, null);

  // 8C. Same-domain saved memory overrides TIER_1_CONFLICT, and subset radio values resolve cleanly
  const conflictingWorkModeFacts = [
    { fact_key: 'work_mode_preference', fact_value: 'Hybrid', status: 'approved', source_document: 'resume_a.pdf' },
    { fact_key: 'work_mode_preference', fact_value: 'Remote', status: 'approved', source_document: 'resume_b.pdf' },
  ];
  const savedDomainMemory = [
    {
      field_label: 'Work Mode Preference',
      user_edited_value: 'Hybrid',
      portal_domain: '127.0.0.1:4174',
    },
  ];
  const memPrecedenceRes = runTier1Matching(
    [
      {
        field_uid: 'wm_mem',
        label_text: 'Work Mode Preference',
        field_type: 'radio',
        options: ['Remote', 'Hybrid', 'On-site'],
      },
    ],
    dobProfile,
    conflictingWorkModeFacts,
    savedDomainMemory,
  );
  assert.equal(memPrecedenceRes.evaluated_fields[0].decision, 'TIER_1_MATCH');
  assert.equal(memPrecedenceRes.evaluated_fields[0].proposed_value, 'Hybrid');
  assert.equal(memPrecedenceRes.evaluated_fields[0].source_label, 'Saved Memory (This Site)');

  const subsetConflictFacts = [
    { fact_key: 'work_mode_preference', fact_value: 'Hybrid', status: 'approved', source_document: 'resume_a.pdf' },
    { fact_key: 'work_mode_preference', fact_value: 'Hybrid or Remote', status: 'approved', source_document: 'resume_b.pdf' },
  ];
  const subsetRes = runTier1Matching(
    [
      {
        field_uid: 'wm_subset',
        label_text: 'Work Mode Preference',
        field_type: 'radio',
        options: ['Remote', 'Hybrid', 'On-site'],
      },
    ],
    dobProfile,
    subsetConflictFacts,
  );
  assert.equal(subsetRes.evaluated_fields[0].decision, 'TIER_1_MATCH');
  assert.equal(subsetRes.evaluated_fields[0].proposed_value, 'Hybrid');

  // 8D. Ashby paired <button>Yes</button> <button>No</button> toggle group:
  //     distill -> fill via reactSafeFiller -> readControlValue verifies selected option
  const makeMockNode = (tagName, { text = '', attrs = {}, parent = null } = {}) => {
    const attrMap = new Map(Object.entries(attrs));
    const node = {
      nodeType: 1,
      tagName: tagName.toUpperCase(),
      parentElement: parent,
      children: [],
      childNodes: text ? [{ nodeType: 3, textContent: text }] : [],
      textContent: text,
      previousElementSibling: null,
      disabled: false,
      hidden: false,
      isConnected: true,
      clickedCount: 0,
      hasAttribute: (k) => attrMap.has(k),
      getAttribute: (k) => (attrMap.has(k) ? attrMap.get(k) : null),
      setAttribute: (k, v) => attrMap.set(k, String(v)),
      matches: () => false,
      closest: () => null,
      getRootNode: () => null,
      getBoundingClientRect: () => ({ width: 80, height: 32 }),
      dispatchEvent: () => true,
      click() {
        this.clickedCount += 1;
        this.setAttribute('aria-pressed', 'true');
      },
      querySelector: () => null,
      querySelectorAll(sel) {
        if (sel === 'button') {
          const out = [];
          const walk = (n) => {
            for (const c of n.children || []) {
              if (c.tagName === 'BUTTON') out.push(c);
              walk(c);
            }
          };
          walk(this);
          return out;
        }
        return [];
      },
    };
    return node;
  };

  const mockBody = makeMockNode('BODY');
  const questionWrapper = makeMockNode('DIV', { parent: mockBody });
  const promptLabel = makeMockNode('LABEL', {
    text: 'Will you now or in the future require sponsorship for employment visa status?',
    parent: questionWrapper,
  });
  const toggleContainer = makeMockNode('DIV', { parent: questionWrapper });
  toggleContainer.previousElementSibling = promptLabel;
  const yesBtn = makeMockNode('BUTTON', { text: 'Yes', attrs: { type: 'button' }, parent: toggleContainer });
  const noBtn = makeMockNode('BUTTON', { text: 'No', attrs: { type: 'button' }, parent: toggleContainer });
  toggleContainer.children.push(yesBtn, noBtn);
  questionWrapper.children.push(promptLabel, toggleContainer);
  mockBody.children.push(questionWrapper);

  const mockDoc = {
    nodeType: 9,
    body: mockBody,
    documentElement: mockBody,
    location: { hostname: 'jobs.ashbyhq.com' },
    querySelector: () => null,
    querySelectorAll: (sel) => mockBody.querySelectorAll(sel),
  };

  const distilledAshby = distillCareerPageDOM(mockDoc);
  assert.equal(distilledAshby.fields.length, 1);
  assert.equal(distilledAshby.fields[0].field_type, 'radio');
  assert.equal(distilledAshby.fields[0].control_kind, 'button_toggle');
  assert.deepEqual(distilledAshby.fields[0].options, ['Yes', 'No']);
  assert.equal(toggleContainer.getAttribute('data-hl-control'), 'button-toggle-group');

  assert.equal(setReactSafeInputValue(toggleContainer, 'No'), true);
  assert.equal(noBtn.clickedCount, 1);
  assert.equal(yesBtn.clickedCount, 0);
  assert.equal(readControlValue(toggleContainer, 'radio'), 'No');

  // 8E. Cross-origin frameCoordinator: top-frame-only widget mount & multi-frame aggregation
  const topWin = {};
  topWin.top = topWin;
  const iframeWin = { top: topWin };
  assert.equal(shouldMountFloatingWidget(topWin), true);
  assert.equal(shouldMountFloatingWidget(iframeWin), false);

  const aggregated = aggregateFrameSummaries([
    {
      ok: true,
      frameId: 0,
      summary: {
        auto_filled_count: 0,
        ghost_text_count: 0,
        manual_amber_count: 0,
        file_pending_count: 0,
        files_attached_count: 0,
        repeaters_filled_count: 0,
        conflict_count: 0,
        backend_status: 'SKIPPED',
        backend_mapped_count: 0,
        tier1_elapsed_ms: 1.2,
        backend_estimated_tokens: 0,
        total_fields: 0,
        adapter_label: 'Generic Career Page',
      },
      reviewItems: [],
      scanMetrics: {
        breakdown: { shortText: 0, dropdowns: 0, paragraphs: 0, choicesFiles: 0 },
        progress: { filled: 0, suggestions: 0, needsInput: 0, remaining: 0, protectedSkipped: 0, totalActionable: 0 },
        totalDetected: 0,
      },
    },
    {
      ok: true,
      frameId: 7,
      summary: {
        auto_filled_count: 8,
        ghost_text_count: 1,
        manual_amber_count: 1,
        file_pending_count: 0,
        files_attached_count: 1,
        repeaters_filled_count: 0,
        conflict_count: 0,
        backend_status: 'ONLINE',
        backend_mapped_count: 2,
        tier1_elapsed_ms: 4.5,
        backend_estimated_tokens: 180,
        total_fields: 11,
        adapter_label: 'Greenhouse',
      },
      reviewItems: [
        { field_uid: 'hl-field-1', label_text: 'First Name', status: 'AUTO_FILLED' },
      ],
      scanMetrics: {
        breakdown: { shortText: 6, dropdowns: 2, paragraphs: 1, choicesFiles: 2 },
        progress: { filled: 8, suggestions: 1, needsInput: 1, remaining: 0, protectedSkipped: 1, totalActionable: 10 },
        totalDetected: 11,
      },
    },
  ]);

  assert.equal(aggregated.ok, true);
  assert.equal(aggregated.summary.total_fields, 11);
  assert.equal(aggregated.summary.auto_filled_count, 8);
  assert.equal(aggregated.summary.files_attached_count, 1);
  assert.equal(aggregated.summary.adapter_label, 'Greenhouse');
  assert.equal(aggregated.summary.backend_status, 'ONLINE');
  assert.equal(aggregated.summary.frames_processed, 2);
  assert.equal(aggregated.reviewItems[0].frame_id, 7);
  assert.equal(aggregated.scanMetrics.totalDetected, 11);

  const aggregatedScan = aggregateFrameScanResults([
    { ok: true, frameId: 0, result: { total_fields: 0, tier1_matched_count: 0, fields: [] } },
    { ok: true, frameId: 7, result: { total_fields: 5, tier1_matched_count: 4, fields: [{ field_uid: 'hl-field-1' }] } },
  ]);
  assert.equal(aggregatedScan.ok, true);
  assert.equal(aggregatedScan.result.total_fields, 5);
  assert.equal(aggregatedScan.result.tier1_matched_count, 4);
});

// 9. QA Audit Upgrades 1-5: Vault-Only source of truth, global ATS Tier 1 heuristics,
//    hidden Attach file inputs, React-Select queries & DemoQA controls, and ad-iframe filtering
runCheck('QA Audit Upgrades 1-5: Vault-Only mode, global ATS heuristics, hidden Attach files, DemoQA controls, and ad-iframe filtering', () => {
  // 9A. Vault-Only profile builder never leaks login account name & ignores site memory
  assert.equal(buildAutofillProfileFromApprovedFacts([]), null);
  assert.equal(
    buildAutofillProfileFromApprovedFacts([
      { fact_key: 'full_name', fact_value: 'Pending User', approval_status: 'pending_review' },
    ]),
    null,
  );

  const vaultApprovedFacts = [
    { fact_key: 'full_name', fact_label: 'Full Name', fact_value: 'Aarav Sharma', approval_status: 'approved', source_filename: '01_Resume_Aarav_Sharma.pdf' },
    { fact_key: 'email', fact_label: 'Email', fact_value: 'aarav.sharma@example.com', approval_status: 'approved', source_filename: '01_Resume_Aarav_Sharma.pdf' },
    { fact_key: 'current_company', fact_label: 'Current Company', fact_value: 'FinStack Labs', approval_status: 'approved', source_filename: '01_Resume_Aarav_Sharma.pdf' },
    { fact_key: 'current_title', fact_label: 'Current Title', fact_value: 'Senior Backend Engineer', approval_status: 'approved', source_filename: '01_Resume_Aarav_Sharma.pdf' },
    { fact_key: 'university_name', fact_label: 'University', fact_value: 'GLA University, Mathura', approval_status: 'approved', source_filename: '01_Resume_Aarav_Sharma.pdf' },
    { fact_key: 'highest_degree', fact_label: 'Highest Degree', fact_value: 'B.Tech in Computer Science and Engineering', approval_status: 'approved', source_filename: '01_Resume_Aarav_Sharma.pdf' },
    { fact_key: 'discipline', fact_label: 'Discipline', fact_value: 'Computer Science and Engineering', approval_status: 'approved', source_filename: '01_Resume_Aarav_Sharma.pdf' },
    { fact_key: 'undergraduate_cgpa', fact_label: 'Undergraduate CGPA', fact_value: '8.7 / 10', approval_status: 'approved', source_filename: '01_Resume_Aarav_Sharma.pdf' },
    { fact_key: 'graduation_year', fact_label: 'Graduation Year', fact_value: '2023', approval_status: 'approved', source_filename: '01_Resume_Aarav_Sharma.pdf' },
    { fact_key: 'country', fact_label: 'Country', fact_value: 'India', approval_status: 'approved', source_filename: '01_Resume_Aarav_Sharma.pdf' },
    { fact_key: 'nationality', fact_label: 'Nationality', fact_value: 'Indian', approval_status: 'approved', source_filename: '03_Personal_Record.txt' },
    { fact_key: 'work_authorization', fact_label: 'Work Authorization', fact_value: 'Authorized to work in India; open to sponsorship', approval_status: 'approved', source_filename: '03_Personal_Record.txt' },
  ];

  const vaultProfile = buildAutofillProfileFromApprovedFacts(vaultApprovedFacts, {
    candidateId: 'cand_real_parth',
  });
  assert.ok(vaultProfile);
  assert.equal(vaultProfile.first_name, 'Aarav');
  assert.equal(vaultProfile.last_name, 'Sharma');
  assert.equal(vaultProfile.full_name, 'Aarav Sharma');
  assert.equal(vaultProfile.university_name, 'GLA University, Mathura');
  assert.equal(vaultProfile.discipline, 'Computer Science and Engineering');

  const pollutedSiteMemory = [
    { field_label: 'First Name', user_edited_value: 'PARTH', portal_domain: 'www.roboform.com' },
    { field_label: 'Favorite Nickname', user_edited_value: 'parth123', portal_domain: 'www.roboform.com' },
  ];

  const vaultOnlyRes = runTier1Matching(
    [
      { field_uid: 'vo_fn', label_text: 'First Name', field_type: 'text' },
      { field_uid: 'vo_ln', label_text: 'Last Name', field_type: 'text' },
      { field_uid: 'vo_nick', label_text: 'Favorite Nickname', field_type: 'text' },
    ],
    vaultProfile,
    vaultApprovedFacts,
    pollutedSiteMemory,
    { sourceMode: AUTOFILL_SOURCE_MODES.VAULT_ONLY },
  );
  const voMap = new Map(vaultOnlyRes.evaluated_fields.map((e) => [e.field.field_uid, e]));
  assert.equal(voMap.get('vo_fn').proposed_value, 'Aarav', 'Vault-Only must use Aarav, never polluted PARTH');
  assert.equal(voMap.get('vo_ln').proposed_value, 'Sharma');
  assert.equal(voMap.get('vo_nick').decision, 'UNRESOLVED_BACKEND', 'Vault-Only must ignore saved site memory');
  assert.equal(voMap.get('vo_nick').proposed_value, null);

  const siteMemRes = runTier1Matching(
    [{ field_uid: 'sm_nick', label_text: 'Favorite Nickname', field_type: 'text' }],
    vaultProfile,
    vaultApprovedFacts,
    pollutedSiteMemory,
    { sourceMode: AUTOFILL_SOURCE_MODES.VAULT_PLUS_SITE_MEMORY },
  );
  assert.equal(siteMemRes.evaluated_fields[0].proposed_value, 'parth123');

  // 9B. Global ATS Tier 1 rules (Stripe / Airbnb / SpaceX / Greenhouse)
  assert.equal(normalizeSchoolName('GLA University, Mathura'), 'GLA University');
  assert.equal(
    inferWorkAuthorizationAnswer(
      'Authorized to work in India; open to sponsorship',
      'Are you legally authorized to work in the United States?',
      ['Yes', 'No'],
    ),
    'No',
  );
  assert.equal(
    inferWorkAuthorizationAnswer(
      'Authorized to work in India; open to sponsorship',
      'Are you legally authorized to work in India?',
      ['Yes', 'No'],
    ),
    'Yes',
  );
  assert.equal(
    inferVisaSponsorshipAnswer(
      'Authorized to work in India; open to sponsorship',
      ['Yes', 'No'],
      'Will you now or in the future require sponsorship for employment visa status?',
    ),
    'Yes',
  );

  const globalAtsFields = [
    { field_uid: 'ats_emp', label_text: 'Who is your current or previous employer?', field_type: 'text' },
    { field_uid: 'ats_title', label_text: 'What is your current or previous job title?', field_type: 'text' },
    { field_uid: 'ats_pref_fn', label_text: 'Preferred First Name', field_type: 'text' },
    { field_uid: 'ats_school', label_text: 'School', field_type: 'combobox' },
    {
      field_uid: 'ats_degree',
      label_text: 'Degree',
      field_type: 'select',
      options: ['High School', "Associate's Degree", "Bachelor's Degree", "Master's Degree"],
    },
    {
      field_uid: 'ats_disc',
      label_text: 'Discipline',
      field_type: 'select',
      options: ['Computer Science', 'Electrical Engineering', 'Mathematics'],
    },
    { field_uid: 'ats_ug_gpa', label_text: 'GPA (Undergraduate)', field_type: 'text' },
    { field_uid: 'ats_grad_gpa', label_text: 'GPA (Graduate)', field_type: 'text' },
    { field_uid: 'ats_grad_yr', label_text: 'Graduation Year', field_type: 'text' },
    { field_uid: 'ats_country', label_text: 'Please select the country where you currently reside', field_type: 'combobox' },
    {
      field_uid: 'ats_cb_in',
      label_text: 'India',
      group_label: 'Country or countries you anticipate working in',
      field_type: 'checkbox',
    },
    {
      field_uid: 'ats_cb_us',
      label_text: 'United States',
      group_label: 'Country or countries you anticipate working in',
      field_type: 'checkbox',
    },
    {
      field_uid: 'ats_us_auth',
      label_text: 'Are you legally authorized to work in the United States?',
      field_type: 'select',
      options: ['Yes', 'No'],
    },
    {
      field_uid: 'ats_spon',
      label_text: 'Will you now or in the future require sponsorship for employment visa status?',
      field_type: 'select',
      options: ['Yes', 'No'],
    },
    { field_uid: 'ats_cit', label_text: 'Citizenship Status', field_type: 'text' },
  ];

  const atsRes = runTier1Matching(globalAtsFields, vaultProfile, vaultApprovedFacts, null, {
    sourceMode: AUTOFILL_SOURCE_MODES.VAULT_ONLY,
  });
  const atsMap = new Map(atsRes.evaluated_fields.map((e) => [e.field.field_uid, e]));
  assert.equal(atsMap.get('ats_emp').proposed_value, 'FinStack Labs');
  assert.equal(atsMap.get('ats_title').proposed_value, 'Senior Backend Engineer');
  assert.equal(atsMap.get('ats_pref_fn').proposed_value, 'Aarav');
  assert.equal(atsMap.get('ats_school').proposed_value, 'GLA University');
  assert.equal(atsMap.get('ats_degree').proposed_value, "Bachelor's Degree");
  assert.equal(atsMap.get('ats_disc').proposed_value, 'Computer Science');
  assert.equal(atsMap.get('ats_ug_gpa').proposed_value, '8.7 / 10');
  assert.equal(atsMap.get('ats_grad_gpa').decision, 'UNRESOLVED_BACKEND', 'Graduate GPA must not be polluted by Undergraduate GPA');
  assert.equal(atsMap.get('ats_grad_yr').proposed_value, '2023');
  assert.equal(atsMap.get('ats_country').proposed_value, 'India');
  assert.equal(atsMap.get('ats_cb_in').proposed_value, 'true');
  assert.equal(atsMap.get('ats_cb_us').decision, 'UNRESOLVED_BACKEND');
  assert.equal(atsMap.get('ats_us_auth').proposed_value, 'No');
  assert.equal(atsMap.get('ats_spon').proposed_value, 'Yes');
  assert.equal(atsMap.get('ats_cit').proposed_value, 'Indian');

  // 9C. Hidden <input type="file"> inside visible Greenhouse "Attach" containers
  const makeFileMockNode = (
    tagName,
    { text = '', attrs = {}, parent = null, hidden = false, rect = { width: 120, height: 36 } } = {},
  ) => {
    const attrMap = new Map(Object.entries(attrs));
    const node = {
      nodeType: 1,
      tagName: tagName.toUpperCase(),
      type: attrs.type || '',
      parentElement: parent,
      children: [],
      childNodes: text ? [{ nodeType: 3, textContent: text }] : [],
      textContent: text,
      previousElementSibling: null,
      disabled: false,
      hidden,
      isConnected: true,
      hasAttribute: (k) => (k === 'hidden' ? hidden : attrMap.has(k)),
      getAttribute: (k) => (attrMap.has(k) ? attrMap.get(k) : null),
      setAttribute: (k, v) => attrMap.set(k, String(v)),
      matches(sel) {
        if (sel.includes('input') && this.tagName === 'INPUT') return true;
        if (sel.includes('button') && this.tagName === 'BUTTON') return true;
        return false;
      },
      closest: () => null,
      getRootNode: () => null,
      getBoundingClientRect: () => rect,
      querySelector: () => null,
      querySelectorAll(sel) {
        const out = [];
        const walk = (n) => {
          for (const c of n.children || []) {
            if (
              (sel.includes('button') && c.tagName === 'BUTTON') ||
              (sel.includes('h4') && c.tagName === 'H4') ||
              (sel.includes('label') && c.tagName === 'LABEL')
            ) {
              out.push(c);
            }
            walk(c);
          }
        };
        walk(this);
        return out;
      },
    };
    return node;
  };

  const ghBody = makeFileMockNode('BODY');
  // Visible Resume container with hidden <input type="file">
  const resumeWrap = makeFileMockNode('DIV', { parent: ghBody, attrs: { class: 'file-upload' } });
  const resumeHeading = makeFileMockNode('H4', { text: 'Resume/CV', parent: resumeWrap });
  const resumeBtn = makeFileMockNode('BUTTON', { text: 'Attach', attrs: { type: 'button' }, parent: resumeWrap });
  const resumeFileInput = makeFileMockNode('INPUT', {
    attrs: { type: 'file', id: 'resume_file' },
    parent: resumeWrap,
    rect: { width: 0, height: 0 },
  });
  resumeWrap.children.push(resumeHeading, resumeBtn, resumeFileInput);

  // Visible Cover Letter container with hidden <input type="file">
  const coverWrap = makeFileMockNode('DIV', { parent: ghBody, attrs: { class: 'file-upload' } });
  const coverHeading = makeFileMockNode('H4', { text: 'Portfolio or Cover Letter', parent: coverWrap });
  const coverBtn = makeFileMockNode('BUTTON', { text: 'Attach', attrs: { type: 'button' }, parent: coverWrap });
  const coverFileInput = makeFileMockNode('INPUT', {
    attrs: { type: 'file', id: 'cover_file' },
    parent: coverWrap,
    rect: { width: 0, height: 0 },
  });
  coverWrap.children.push(coverHeading, coverBtn, coverFileInput);

  // Truly hidden modal container -> must stay skipped
  const hiddenModal = makeFileMockNode('DIV', { parent: ghBody, hidden: true });
  const hiddenFileInput = makeFileMockNode('INPUT', {
    attrs: { type: 'file', id: 'modal_hidden_file' },
    parent: hiddenModal,
    rect: { width: 0, height: 0 },
  });
  hiddenModal.children.push(hiddenFileInput);
  ghBody.children.push(resumeWrap, coverWrap, hiddenModal);

  assert.equal(findVisibleFileUploadContainer(resumeFileInput), resumeWrap);
  assert.equal(findVisibleFileUploadContainer(hiddenFileInput), null);

  const ghDistilled = distillCareerPageDOM({
    nodeType: 9,
    body: ghBody,
    documentElement: ghBody,
    querySelector: () => null,
    querySelectorAll: (sel) => ghBody.querySelectorAll(sel),
  });
  assert.equal(ghDistilled.fields.length, 2, 'Should distill both hidden file inputs inside visible Attach wrappers');
  assert.equal(classifyFileInput(ghDistilled.fields[0]), 'resume');
  assert.equal(classifyFileInput(ghDistilled.fields[1]), 'cover_letter');

  // 9D. Combobox synonym queries, DemoQA datepicker Escape dismissal & multi-chip readControlValue
  const schoolQueries = buildComboboxSearchQueries('GLA University, Mathura', 'School');
  assert.ok(schoolQueries.includes('GLA University'));
  const degreeQueries = buildComboboxSearchQueries('B.Tech in Computer Science and Engineering', 'Degree');
  assert.ok(degreeQueries.includes("Bachelor's Degree"));

  const dispatchedEvents = [];
  let blurCalled = false;
  const mockDobInput = {
    tagName: 'INPUT',
    type: 'text',
    value: '',
    nodeType: 1,
    hasAttribute: () => false,
    getAttribute: (k) => (k === 'id' ? 'dateOfBirthInput' : ''),
    closest: () => null,
    dispatchEvent(evt) {
      dispatchedEvents.push(evt.type + (evt.key ? `:${evt.key}` : ''));
      return true;
    },
    blur() {
      blurCalled = true;
    },
  };
  assert.equal(setReactSafeInputValue(mockDobInput, '14 Aug 1999'), true);
  assert.equal(mockDobInput.value, '14 Aug 1999');
  assert.ok(dispatchedEvents.some((e) => e.startsWith('keydown')), 'Datepicker input should dispatch Escape keydown');
  assert.equal(blurCalled, true, 'Datepicker input should blur to dismiss calendar overlay');

  // skipBlur suppresses blur event (for React-Select typing)
  const rsEvents = [];
  const mockRsInput = {
    tagName: 'INPUT',
    type: 'text',
    value: '',
    nodeType: 1,
    hasAttribute: () => false,
    getAttribute: (k) => (k === 'id' ? 'react-select-2-input' : ''),
    closest: () => null,
    dispatchEvent(evt) {
      rsEvents.push(evt.type);
      return true;
    },
  };
  assert.equal(setReactSafeInputValue(mockRsInput, 'India', { skipBlur: true }), true);
  assert.ok(!rsEvents.includes('blur'), 'skipBlur=true must not dispatch premature blur');

  // Multi-chip readControlValue on DemoQA Subjects input with empty input.value
  const mockSubjectsContainer = {
    querySelectorAll(sel) {
      if (sel.includes('multi-value__label')) {
        return [{ textContent: 'Computer Science' }, { textContent: 'Maths' }];
      }
      return [];
    },
    querySelector: () => null,
  };
  const mockSubjectsInput = {
    tagName: 'INPUT',
    type: 'text',
    value: '',
    closest: () => mockSubjectsContainer,
  };
  assert.equal(readControlValue(mockSubjectsInput, 'combobox'), 'Computer Science, Maths');

  // 9E. Ad-network iframes (DemoQA / RoboForm) must NOT trigger cross-origin iframe warning
  const adFramesDoc = createMockDoc({
    title: 'DEMOQA Practice Form',
    bodyText: 'Student Registration Form',
    iframes: [
      {
        getAttribute: (k) =>
          ({
            src: 'https://tpc.googlesyndication.com/safeframe/1-0-40/html/container.html',
            id: 'google_ads_iframe_1',
          })[k] || '',
        hasAttribute: () => false,
        contentDocument: null,
        getBoundingClientRect: () => ({ width: 728, height: 90 }),
      },
      {
        getAttribute: (k) =>
          ({
            src: 'https://gum.criteo.com/syncframe',
            id: 'aswift_0',
          })[k] || '',
        hasAttribute: () => false,
        contentDocument: null,
        getBoundingClientRect: () => ({ width: 300, height: 250 }),
      },
      {
        getAttribute: (k) => ({ src: 'about:srcdoc', title: '3rd party ad content' })[k] || '',
        hasAttribute: (k) => k === 'srcdoc',
        contentDocument: null,
        getBoundingClientRect: () => ({ width: 300, height: 250 }),
      },
    ],
  });
  const adGuard = inspectPageRestrictions(adFramesDoc, [
    { field_uid: 'f1', label_text: 'First Name', field_type: 'text' },
    { field_uid: 'f2', label_text: 'Last Name', field_type: 'text' },
  ]);
  assert.equal(adGuard.status, 'ok', 'Ad iframes must NOT raise cross-origin warning');
  assert.equal(adGuard.crossOriginIframeCount, 0);

  // Genuine cross-origin ATS iframe still warns cleanly
  const realAtsFrameDoc = createMockDoc({
    title: 'Careers — Embedded Greenhouse',
    bodyText: 'Apply below',
    iframes: [
      {
        getAttribute: (k) =>
          ({
            src: 'https://boards.greenhouse.io/embed/job_app?for=acme',
            title: 'Greenhouse Job Application',
          })[k] || '',
        hasAttribute: () => false,
        contentDocument: null,
        getBoundingClientRect: () => ({ width: 800, height: 900 }),
      },
    ],
  });
  const realGuard = inspectPageRestrictions(realAtsFrameDoc, [
    { field_uid: 'f1', label_text: 'First Name', field_type: 'text' },
    { field_uid: 'f2', label_text: 'Last Name', field_type: 'text' },
  ]);
  assert.equal(realGuard.status, 'warning');
  assert.equal(realGuard.crossOriginIframeCount, 1);
});

if (process.exitCode && process.exitCode !== 0) {
  process.exit(process.exitCode);
}

console.log('\nAll 9 expanded form engine verification suites passed!');
