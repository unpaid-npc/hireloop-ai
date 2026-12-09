import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  PhaseBApiError,
  checkPhaseBHealth,
  exportPhaseBMatchesXlsx,
  listPhaseBApplications,
  tailorPhaseBResume,
  upsertPhaseBApplication,
  validatePhaseBGatewayUrl,
} from '../src/services/phaseBClient.js';
import {
  buildIndianPlatformLinks,
  buildLocationFilterForCity,
} from '../src/features/career-portal/indiaDiscoveryConfig.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const webRoot = path.resolve(__dirname, '..');

function walkFiles(dir) {
  const results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === 'dist') {
      continue;
    }
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkFiles(full));
    } else {
      results.push(full);
    }
  }
  return results;
}

async function run() {
  console.log('Running HireLoop AI Phase B Web UI verification...');

  // 1. Gateway isolation URL validation
  assert.equal(
    validatePhaseBGatewayUrl('http://127.0.0.1:8002/'),
    'http://127.0.0.1:8002',
  );
  assert.throws(
    () => validatePhaseBGatewayUrl('http://127.0.0.1:8001'),
    /prohibited/i,
  );
  assert.throws(
    () => validatePhaseBGatewayUrl('javascript:alert(1)'),
    /must use https/i,
  );
  console.log('[PASS] Gateway isolation enforces FastAPI (:8002) and blocks direct :8001 URLs');

  // 2. skip_fact_check client-side rejection
  await assert.rejects(
    () =>
      tailorPhaseBResume({
        mode: 'render_payload',
        skip_fact_check: true,
      }),
    (err) => err instanceof PhaseBApiError && err.errorCode === 'VALIDATION_ERROR',
  );
  console.log('[PASS] tailorPhaseBResume rejects skip_fact_check before network call');

  // 3. Health + 422 FACT_CHECK_BLOCKED + Tracker CRUD via mocked fetch
  const seenUrls = [];
  const mockFetch = async (url, init) => {
    seenUrls.push(`${init.method} ${url}`);
    assert.ok(
      String(init.headers.Authorization || '').startsWith('Bearer '),
      'Bearer header required',
    );
    if (url.includes('/api/v1/phase-b/health')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({ available: true, status: 'ok' }),
      };
    }
    if (url.includes('/api/v1/phase-b/resumes/tailor')) {
      return {
        ok: false,
        status: 422,
        json: async () => ({
          detail: {
            error_code: 'FACT_CHECK_BLOCKED',
            message: 'Fabricated metric blocked',
            details: { invented: ['999%'] },
            retryable: false,
          },
        }),
      };
    }
    if (url.includes('/api/v1/phase-b/match/export.xlsx') && init.method === 'POST') {
      return {
        ok: true,
        status: 200,
        blob: async () =>
          new Blob(['PK-mock-xlsx'], {
            type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          }),
      };
    }
    if (url.includes('/api/v1/phase-b/applications') && init.method === 'POST') {
      return {
        ok: true,
        status: 201,
        json: async () => ({ id: 1, status: 'saved' }),
      };
    }
    return {
      ok: true,
      status: 200,
      json: async () => ({ total: 1, counts_by_status: { saved: 1 }, items: [{ id: 1 }] }),
    };
  };

  const health = await checkPhaseBHealth({
    baseUrl: 'http://127.0.0.1:8002',
    fetchImpl: mockFetch,
  });
  assert.equal(health.available, true);

  await assert.rejects(
    () =>
      tailorPhaseBResume(
        { mode: 'render_payload', candidate: { cv_markdown: '# Aarav' } },
        { baseUrl: 'http://127.0.0.1:8002', fetchImpl: mockFetch },
      ),
    (err) =>
      err instanceof PhaseBApiError &&
      err.status === 422 &&
      err.errorCode === 'FACT_CHECK_BLOCKED' &&
      err.details?.invented?.[0] === '999%',
  );

  const created = await upsertPhaseBApplication(
    { company: 'FinCloud', role: 'Backend', canonical_url: 'https://example.com/job/1' },
    { baseUrl: 'http://127.0.0.1:8002', fetchImpl: mockFetch },
  );
  assert.equal(created.id, 1);

  const listed = await listPhaseBApplications({
    baseUrl: 'http://127.0.0.1:8002',
    fetchImpl: mockFetch,
  });
  assert.equal(listed.total, 1);

  const xlsxBlob = await exportPhaseBMatchesXlsx(
    {
      prefetched_jobs: [{ title: 'Backend Engineer', company: 'Razorpay', url: 'https://example.com/1' }],
      resume_text: 'Python FastAPI Backend Engineer',
      min_score: 60,
    },
    { baseUrl: 'http://127.0.0.1:8002', fetchImpl: mockFetch },
  );
  assert.ok(xlsxBlob instanceof Blob && xlsxBlob.size > 0);
  assert.ok(seenUrls.every((u) => !u.includes(':8001')));
  console.log('[PASS] Phase B health, 422 FACT_CHECK_BLOCKED parsing, and Tracker CRUD verified');

  // 4. Plain-JS & security hygiene across src/web/src/
  const srcFiles = walkFiles(path.join(webRoot, 'src'));
  for (const file of srcFiles) {
    assert.ok(!/\.tsx?$/i.test(file), `TypeScript file prohibited: ${file}`);
    const content = fs.readFileSync(file, 'utf8');
    assert.ok(!content.includes('innerHTML'), `innerHTML prohibited in ${file}`);
    assert.ok(
      !content.includes('http://127.0.0.1:8001'),
      `Direct :8001 URL prohibited in ${file}`,
    );
  }
  console.log('[PASS] Hygiene verified: zero .ts/.tsx, zero innerHTML, zero direct :8001 calls');

  // 5. Simple India UI config & copy
  const allIndia = buildLocationFilterForCity('all_india');
  for (const city of [
    'India',
    'Bengaluru',
    'Bangalore',
    'Hyderabad',
    'Pune',
    'Mumbai',
    'Delhi',
    'Gurgaon',
    'Gurugram',
    'Noida',
    'Chennai',
    'Remote',
  ]) {
    assert.ok(allIndia.allow.includes(city), `All India must allow ${city}`);
  }
  const portalLinks = buildIndianPlatformLinks({
    experienceLevel: 'fresher',
    keywords: 'Python',
    city: 'bengaluru',
  });
  assert.deepEqual(
    portalLinks.map((l) => l.platform),
    ['LinkedIn India', 'Internshala', 'Unstop', 'Naukri', 'Instahyre'],
  );
  assert.equal(
    portalLinks[1].url,
    'https://internshala.com/internships/python-internship-in-bangalore/',
  );
  const workspaceSrc = fs.readFileSync(
    path.join(webRoot, 'src', 'components', 'PhaseBWorkspaceSection.jsx'),
    'utf8',
  );
  assert.match(workspaceSrc, /useState\('scanner'\)/);
  assert.match(workspaceSrc, /setShowOnboardingGuide\] = useState\(false\)/);
  assert.ok(!workspaceSrc.includes('FinCloud'), 'No fake FinCloud prefill');
  const vaultSrc = fs.readFileSync(
    path.join(webRoot, 'src', 'components', 'DocumentVaultSection.jsx'),
    'utf8',
  );
  assert.ok(!/cryptographic nonce handshake/i.test(vaultSrc));
  assert.match(vaultSrc, /Connect the HireLoop Chrome extension to unlock document/);
  console.log('[PASS] Simple India UI: location filter, portal links, default tab, copy');
  console.log('\nAll 5 Phase B Web UI verification suites passed!');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});