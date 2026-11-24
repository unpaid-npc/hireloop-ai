import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { detectPortalAdapter } from '../utils/atsAdapters.js';
import { createContractMockResponses } from '../utils/contractAdapter.js';
import { DEFAULT_SYNTHETIC_PROFILE } from '../utils/defaultSyntheticProfile.js';
import { inspectPageRestrictions } from '../utils/pageGuard.js';
import { runTier1Matching } from '../utils/tier1Heuristics.js';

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
    console.error(`         ${error instanceof Error ? error.message : String(error)}`);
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

if (process.exitCode && process.exitCode !== 0) {
  process.exit(process.exitCode);
}

console.log('\nAll 4 expanded form engine verification suites passed!');
