import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  ALLOWED_DOCUMENT_EXTENSIONS,
  CONTRACT_VERSION,
  createContractMockResponses,
  MAX_DOCUMENT_BYTES,
  normalizeApprovedFacts,
  normalizeDocumentList,
  normalizeHealthResponse,
  normalizeMappedField,
} from '../utils/contractAdapter.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const EXTENSION_ROOT = path.resolve(__dirname, '..');
const REPO_ROOT = path.resolve(EXTENSION_ROOT, '..', '..');
const OPENAPI_PATH = path.join(REPO_ROOT, 'docs', 'openapi.yaml');

function walkFiles(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...walkFiles(fullPath));
    } else {
      out.push(fullPath);
    }
  }
  return out;
}

function runCheck(name, fn) {
  fn();
  console.log(`  [PASS] ${name}`);
}

console.log('Running HireLoop AI v1.1 Contract Adapter verification...\n');

// 1. Verify docs/openapi.yaml structure and required v1.0 + v1.1 paths
runCheck('docs/openapi.yaml declares OpenAPI 3.1.0, version 1.1.0, and all required paths', () => {
  assert.equal(fs.existsSync(OPENAPI_PATH), true, 'docs/openapi.yaml must exist');
  const spec = fs.readFileSync(OPENAPI_PATH, 'utf8');

  assert.match(spec, /^openapi:\s*3\.1\.0/m, 'Must declare openapi: 3.1.0');
  assert.match(spec, /^\s+version:\s*1\.1\.0/m, 'Must declare info.version: 1.1.0');
  assert.match(spec, /BearerAuth:/, 'Must define BearerAuth security scheme');
  assert.match(spec, /ErrorResponse:/, 'Must define ErrorResponse schema');

  const requiredPaths = [
    '/health:',
    '/api/v1/auth/me:',
    '/api/v1/auth/providers:',
    '/api/v1/auth/register:',
    '/api/v1/auth/verify-otp:',
    '/api/v1/auth/resend-otp:',
    '/api/v1/auth/login:',
    '/api/v1/auth/logout:',
    '/api/v1/auth/oauth/{provider}/start:',
    '/api/v1/auth/oauth/{provider}/exchange:',
    '/api/v1/auth/extension-link/start:',
    '/api/v1/auth/extension-link/exchange:',
    '/api/v1/auth/extension-link/status:',
    '/api/v1/auth/extension-link:',
    '/api/v1/profile/resume:',
    '/api/v1/profile/me:',
    '/api/v1/documents:',
    '/api/v1/documents/upload:',
    '/api/v1/documents/{document_id}/facts:',
    '/api/v1/documents/{document_id}:',
    '/api/v1/facts:',
    '/api/v1/facts/{fact_id}:',
    '/api/v1/map-fields:',
    '/api/v1/learn-edits:',
  ];

  for (const requiredPath of requiredPaths) {
    assert.ok(
      spec.includes(`  ${requiredPath}`),
      `docs/openapi.yaml missing required path: ${requiredPath}`,
    );
  }

  const disallowedBrand = ('apply' + 'flow').toLowerCase();
  assert.equal(
    spec.toLowerCase().includes(disallowedBrand),
    false,
    'docs/openapi.yaml must not contain disallowed legacy brand name',
  );
});

// 2. Verify constants and normalizeHealthResponse for v1.0 and v1.1 payloads
runCheck('normalizeHealthResponse handles minimal v1.0 and full v1.1 payloads', () => {
  assert.equal(CONTRACT_VERSION, '1.1.0');
  assert.deepEqual(ALLOWED_DOCUMENT_EXTENSIONS, ['.pdf', '.docx', '.txt']);
  assert.equal(MAX_DOCUMENT_BYTES, 5 * 1024 * 1024);

  const v10 = normalizeHealthResponse({
    status: 'ok',
    postgres: false,
    redis: false,
    llm_provider: 'gemini',
  });
  assert.equal(v10.reachable, true);
  assert.equal(v10.status, 'ok');
  assert.equal(v10.api_contract_version, '1.0.0');
  assert.equal(v10.llm_provider, 'gemini');
  assert.deepEqual(v10.capabilities, {
    smtp_otp: false,
    google_oauth: false,
    github_oauth: false,
    document_vault: false,
    extension_linking: false,
  });

  const v11 = normalizeHealthResponse({
    status: 'ok',
    service: 'hireloop-ai-backend',
    version: '0.1.0',
    api_contract_version: '1.1.0',
    postgres: true,
    redis: true,
    capabilities: {
      smtp_otp: true,
      google_oauth: false,
      github_oauth: true,
      document_vault: true,
      extension_linking: true,
    },
  });
  assert.equal(v11.reachable, true);
  assert.equal(v11.api_contract_version, '1.1.0');
  assert.equal(v11.capabilities.smtp_otp, true);
  assert.equal(v11.capabilities.google_oauth, false);
  assert.equal(v11.capabilities.github_oauth, true);
  assert.equal(v11.capabilities.document_vault, true);
  assert.equal(v11.capabilities.extension_linking, true);
});

// 3. Verify normalizeMappedField for v1.0 and v1.1 payloads
runCheck('normalizeMappedField preserves v1.0 fields and v1.1 attribution/conflict metadata', () => {
  const v10Mapped = normalizeMappedField({
    field_uid: 'hl-field-1',
    proposed_value: '24 LPA',
    confidence_score: 0.91,
    action: 'AUTO_FILL',
    tier_used: 'TIER_2_VECTOR',
    supporting_evidence_id: 'mem_01',
  });
  assert.equal(v10Mapped.field_uid, 'hl-field-1');
  assert.equal(v10Mapped.proposed_value, '24 LPA');
  assert.equal(v10Mapped.confidence_score, 0.91);
  assert.equal(v10Mapped.action, 'AUTO_FILL');
  assert.equal(v10Mapped.source_type, null);
  assert.equal(v10Mapped.source_label, null);
  assert.equal(v10Mapped.conflict_warning, null);
  assert.deepEqual(v10Mapped.alternatives, []);

  const v11Mapped = normalizeMappedField({
    field_uid: 'hl-field-2',
    proposed_value: '24 LPA',
    confidence_score: 0.72,
    action: 'GHOST_TEXT',
    tier_used: 'TIER_2_LEARNED_MEMORY',
    supporting_evidence_id: 'fact_synth_ctc_01',
    source_type: 'learned_memory',
    source_label: 'Confirmed Memory (Greenhouse) vs Candidate_1_Resume.pdf',
    conflict_warning: 'Sources disagree: 24 LPA vs 22 LPA',
    alternatives: [
      { value: '24 LPA', source_label: 'Confirmed Memory', confidence: 0.92 },
      { value: '22 LPA', source_label: 'Candidate_1_Resume.pdf', confidence: 0.74 },
    ],
  });
  assert.equal(v11Mapped.source_type, 'learned_memory');
  assert.equal(
    v11Mapped.source_label,
    'Confirmed Memory (Greenhouse) vs Candidate_1_Resume.pdf',
  );
  assert.equal(v11Mapped.conflict_warning, 'Sources disagree: 24 LPA vs 22 LPA');
  assert.equal(v11Mapped.alternatives.length, 2);
  assert.equal(v11Mapped.alternatives[1].value, '22 LPA');
});

// 4. Verify deterministic synthetic mock mode
runCheck('createContractMockResponses validates link codes, documents, facts, conflicts, and Guardrail #4 blocks', () => {
  const mock = createContractMockResponses();

  const health = normalizeHealthResponse(mock.health);
  assert.equal(health.api_contract_version, '1.1.0');
  assert.equal(health.capabilities.document_vault, true);
  assert.equal(health.capabilities.extension_linking, true);
  assert.equal(health.capabilities.google_oauth, false);

  assert.throws(
    () => mock.exchangeExtensionLink('invalid-code', '0.1.0'),
    /hl_link_/,
  );

  const linked = mock.exchangeExtensionLink('hl_link_synthetic_998877', '0.1.0');
  assert.equal(linked.candidate_id, 'cand_01_aarav');
  assert.ok(linked.extension_token.length > 10);

  const docs = normalizeDocumentList({ documents: mock.documents });
  assert.ok(docs.length >= 3);
  assert.ok(
    docs.some((d) => d.filename === 'Personal_Details_Synthetic.txt'),
    'Mock documents must include synthetic personal details document',
  );

  const facts = normalizeApprovedFacts({ facts: mock.facts });
  const fatherFact = facts.find((f) => f.fact_key === 'father_name');
  assert.ok(fatherFact, 'Mock facts must include father_name');
  assert.equal(fatherFact.fact_value, 'Rajesh Sharma (Synthetic)');

  const mapped = mock.mapFields({
    portal_domain: 'boards.greenhouse.io',
    fields: [
      { field_uid: 'f1', label_text: "Father's Name", field_type: 'text' },
      { field_uid: 'f2', label_text: 'Expected Annual CTC', field_type: 'text' },
      {
        field_uid: 'f3',
        label_text: 'I certify under penalty of perjury that all info is true',
        field_type: 'checkbox',
      },
      { field_uid: 'f4', label_text: 'Portal Password', field_type: 'password' },
    ],
  });

  const byUid = new Map(mapped.mapped_fields.map((m) => [m.field_uid, m]));
  assert.equal(byUid.get('f1').proposed_value, 'Rajesh Sharma (Synthetic)');
  assert.equal(byUid.get('f1').source_type, 'document_fact');
  assert.match(byUid.get('f1').source_label, /Personal_Details_Synthetic\.txt/);

  assert.equal(byUid.get('f2').proposed_value, '24 LPA');
  assert.ok(byUid.get('f2').conflict_warning, 'Expected CTC mock must surface conflict_warning');
  assert.ok(byUid.get('f2').alternatives.length >= 2, 'Expected CTC mock must include alternatives');

  assert.equal(byUid.get('f3').proposed_value, null);
  assert.equal(byUid.get('f3').action, 'NEEDS_USER_INPUT');
  assert.equal(byUid.get('f3').source_type, 'guardrail');

  assert.equal(byUid.get('f4').proposed_value, null);
  assert.equal(byUid.get('f4').action, 'NEEDS_USER_INPUT');
  assert.equal(byUid.get('f4').source_type, 'guardrail');
});

// 5. Extension hygiene assertions
runCheck('src/extension/ hygiene: zero .ts/.tsx, zero innerHTML, zero legacy brand, apiClient imported ONLY by background.js', () => {
  const rootFiles = fs
    .readdirSync(EXTENSION_ROOT, { withFileTypes: true })
    .filter((d) => d.isFile())
    .map((d) => path.join(EXTENSION_ROOT, d.name));

  const codeFiles = [
    ...rootFiles,
    ...walkFiles(path.join(EXTENSION_ROOT, 'entrypoints')),
    ...walkFiles(path.join(EXTENSION_ROOT, 'utils')),
  ];

  const disallowedBrand = ('apply' + 'flow').toLowerCase();
  const apiClientImporters = [];

  for (const filePath of codeFiles) {
    const ext = path.extname(filePath).toLowerCase();
    assert.notEqual(ext, '.ts', `Unexpected TypeScript file: ${filePath}`);
    assert.notEqual(ext, '.tsx', `Unexpected TSX file: ${filePath}`);

    const rel = path.relative(EXTENSION_ROOT, filePath).replace(/\\/g, '/');
    const content = fs.readFileSync(filePath, 'utf8');

    assert.equal(
      content.includes('innerHTML'),
      false,
      `Forbidden innerHTML found in ${rel}`,
    );
    assert.equal(
      content.toLowerCase().includes(disallowedBrand),
      false,
      `Disallowed legacy brand found in ${rel}`,
    );

    if (
      rel !== 'utils/apiClient.js' &&
      /from\s+['"][^'"]*apiClient(?:\.js)?['"]/.test(content)
    ) {
      apiClientImporters.push(rel);
    }
  }

  assert.deepEqual(
    apiClientImporters,
    ['entrypoints/background.js'],
    `apiClient.js must be imported ONLY by entrypoints/background.js (found: ${apiClientImporters.join(', ')})`,
  );
});

// 6. Popup Normal/Advanced Mode, Reduced Motion & Isolation Check
runCheck('Popup implements Normal/Advanced mode toggle, prefers-reduced-motion, and zero apiClient imports in entrypoints/popup/', () => {
  const popupDir = path.join(EXTENSION_ROOT, 'entrypoints', 'popup');
  const popupFiles = walkFiles(popupDir);
  const popupJsx = popupFiles
    .filter((f) => f.endsWith('.jsx') || f.endsWith('.js'))
    .map((f) => ({
      rel: path.relative(EXTENSION_ROOT, f).replace(/\\/g, '/'),
      content: fs.readFileSync(f, 'utf8'),
    }));
  const popupCss = popupFiles
    .filter((f) => f.endsWith('.css'))
    .map((f) => fs.readFileSync(f, 'utf8'))
    .join('\n');

  const combinedJsx = popupJsx.map((item) => item.content).join('\n');
  assert.match(combinedJsx, /popupMode/, 'Popup must persist/track popupMode state');
  assert.match(combinedJsx, /role="tablist"/, 'Popup must render accessible Normal/Advanced segmented toggle');
  assert.match(combinedJsx, /HIRELOOP_FETCH_SYNCED_DOCUMENTS/, 'Popup must request synced documents via background.js');
  assert.match(combinedJsx, /HIRELOOP_OPEN_DOCUMENT_VAULT/, 'Popup must open landing-page vault via background.js');

  for (const item of popupJsx) {
    assert.equal(
      /apiClient/.test(item.content),
      false,
      `Popup file ${item.rel} must never import or reference apiClient directly`,
    );
  }

  assert.match(
    popupCss,
    /@media\s*\(prefers-reduced-motion:\s*reduce\)/,
    'Popup CSS must include @media (prefers-reduced-motion: reduce)',
  );
});

console.log('\nAll 6 contract, popup & hygiene verification suites passed!');
