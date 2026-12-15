import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  EXPERIENCE_LEVELS,
  INDIA_ATS_PACKS,
  INDIA_CITY_OPTIONS,
  buildIndianPlatformLinks,
  buildLocationFilterForCity,
  extractResumeKeywordHints,
} from '../src/features/career-portal/indiaDiscoveryConfig.js';
import {
  PhaseBApiError,
  checkPhaseBHealth,
  exportPhaseBMatchesXlsx,
  listPhaseBApplications,
  listPhaseBMatchProviders,
  searchPhaseBJobsBroad,
  tailorPhaseBResume,
  upsertPhaseBApplication,
  validatePhaseBGatewayUrl,
} from '../src/services/phaseBClient.js';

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
  console.log(
    '[PASS] Gateway isolation enforces FastAPI (:8002) and blocks direct :8001 URLs',
  );

  // 2. skip_fact_check client-side rejection
  await assert.rejects(
    () =>
      tailorPhaseBResume({
        mode: 'render_payload',
        skip_fact_check: true,
      }),
    (err) =>
      err instanceof PhaseBApiError && err.errorCode === 'VALIDATION_ERROR',
  );
  console.log(
    '[PASS] tailorPhaseBResume rejects skip_fact_check before network call',
  );

  // 3. Health + Match Providers + Broad Search + XLSX Export + 422 FACT_CHECK_BLOCKED + Tracker CRUD
  const seenUrls = [];
  let lastBroadSearchBody = null;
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
    if (
      url.includes('/api/v1/phase-b/match/providers') &&
      init.method === 'GET'
    ) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          default_provider: 'serpapi_google_jobs',
          providers: [
            {
              id: 'serpapi_google_jobs',
              configured: true,
              covers_linkedin: true,
              covers_all_india: true,
            },
            {
              id: 'career_engine',
              configured: true,
              covers_linkedin: false,
              covers_all_india: false,
            },
          ],
        }),
      };
    }
    if (
      url.includes('/api/v1/phase-b/match/search') &&
      init.method === 'POST'
    ) {
      lastBroadSearchBody = JSON.parse(init.body);
      return {
        ok: true,
        status: 200,
        json: async () => ({
          provider: 'serpapi_google_jobs',
          cache_hit: false,
          total_found: 1,
          jobs: [
            {
              provider: 'serpapi_google_jobs',
              provider_job_id: 'li_1',
              title: 'Software Engineer',
              company: 'Razorpay',
              location: 'Bengaluru, Karnataka, India',
              work_arrangement: 'hybrid',
              job_url: 'https://www.linkedin.com/jobs/view/123',
              application_url: 'https://www.linkedin.com/jobs/view/123',
              description: 'Python and FastAPI backend services.',
              source_metadata: { via: 'via LinkedIn' },
            },
          ],
          warnings: [],
        }),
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
    if (
      url.includes('/api/v1/phase-b/match/export.xlsx') &&
      init.method === 'POST'
    ) {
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
      json: async () => ({
        total: 1,
        counts_by_status: { saved: 1 },
        items: [{ id: 1 }],
      }),
    };
  };

  const health = await checkPhaseBHealth({
    baseUrl: 'http://127.0.0.1:8002',
    fetchImpl: mockFetch,
  });
  assert.equal(health.available, true);

  const providers = await listPhaseBMatchProviders({
    baseUrl: 'http://127.0.0.1:8002',
    fetchImpl: mockFetch,
  });
  assert.equal(providers.default_provider, 'serpapi_google_jobs');
  assert.equal(providers.providers[0].configured, true);

  const searchRes = await searchPhaseBJobsBroad(
    {
      provider: 'auto',
      criteria: {
        titles: ['Software Engineer'],
        keywords: ['Python'],
        location: 'Bengaluru',
        country_code: 'in',
      },
    },
    { baseUrl: 'http://127.0.0.1:8002', fetchImpl: mockFetch },
  );
  assert.equal(lastBroadSearchBody.provider, 'auto');
  assert.equal(searchRes.total_found, 1);
  assert.equal(searchRes.jobs[0].company, 'Razorpay');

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
    {
      company: 'Razorpay',
      role: 'Backend Engineer',
      canonical_url: 'https://example.com/job/1',
    },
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
      prefetched_jobs: [
        {
          title: 'Backend Engineer',
          company: 'Razorpay',
          url: 'https://example.com/1',
        },
      ],
      resume_text: 'Python FastAPI Backend Engineer',
      min_score: 60,
    },
    { baseUrl: 'http://127.0.0.1:8002', fetchImpl: mockFetch },
  );
  assert.ok(xlsxBlob instanceof Blob && xlsxBlob.size > 0);
  assert.ok(seenUrls.every((u) => !u.includes(':8001')));
  console.log(
    '[PASS] Phase B health, match providers, broad search, XLSX export, 422 FACT_CHECK_BLOCKED, and Tracker CRUD verified',
  );

  // 4. India Discovery Config & URL Builders
  const packTitles = INDIA_ATS_PACKS.map((p) => p.title);
  assert.deepEqual(packTitles, [
    'All Top India Companies',
    'Fintech',
    'Tech & SaaS',
  ]);

  const cityLabels = INDIA_CITY_OPTIONS.map((c) => c.label);
  assert.deepEqual(cityLabels, [
    'All India',
    'Bengaluru',
    'Delhi NCR',
    'Hyderabad',
    'Pune',
    'Mumbai',
    'Remote',
  ]);

  const allIndiaFilter = buildLocationFilterForCity('all_india');
  for (const expectedKw of [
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
    assert.ok(
      allIndiaFilter.allow.includes(expectedKw),
      `All India location filter missing ${expectedKw}`,
    );
  }

  const hints = extractResumeKeywordHints(
    'Senior Backend Engineer building Python and FastAPI microservices on PostgreSQL.',
  );
  assert.deepEqual(hints, ['Python Developer']);

  const launchLinks = buildIndianPlatformLinks({
    experienceLevel: 'fresher',
    keywords: 'Software Engineer, Python',
    city: 'bengaluru',
  });
  assert.deepEqual(
    launchLinks.map((l) => l.platform),
    ['LinkedIn India', 'Internshala', 'Unstop', 'Naukri', 'Instahyre'],
  );
  for (const link of launchLinks) {
    const parsed = new URL(link.url);
    assert.equal(parsed.protocol, 'https:');
  }
  console.log(
    '[PASS] India discovery packs, expanded All India cities, practical resume keywords, and 5 external portal URLs verified',
  );

  // 5. Decluttered consumer portal defaults & copy checks
  const workspaceSrc = fs.readFileSync(
    path.join(webRoot, 'src', 'components', 'PhaseBWorkspaceSection.jsx'),
    'utf8',
  );
  assert.match(workspaceSrc, /useState\('scanner'\)/);
  assert.match(
    workspaceSrc,
    /const\s+\[showOnboardingGuide,\s*setShowOnboardingGuide\]\s*=\s*useState\(false\)/,
  );
  assert.ok(
    !workspaceSrc.includes('FinCloud'),
    'PhaseBWorkspaceSection must not pre-fill fake FinCloud defaults',
  );
  assert.ok(
    !workspaceSrc.includes('How this works:'),
    'PhaseBWorkspaceSection must not contain blue How this works info banners',
  );
  assert.ok(
    workspaceSrc.includes(
      "This site doesn't allow automatic reading. Open the job link, copy the description, and paste it above.",
    ),
    'PhaseBWorkspaceSection must translate --jd-text / known ATS API errors into plain English',
  );

  const findJobsSrc = fs.readFileSync(
    path.join(webRoot, 'src', 'features', 'career-portal', 'FindJobsTab.jsx'),
    'utf8',
  );
  for (const bannedJargon of [
    'zero-auth',
    'rate limits',
    'cached for 10 minutes',
    'unauthorized scraping',
  ]) {
    assert.ok(
      !findJobsSrc.toLowerCase().includes(bannedJargon),
      `FindJobsTab must not include developer jargon: ${bannedJargon}`,
    );
  }
  assert.ok(
    !workspaceSrc.includes('Everything stays under your review'),
    'PhaseBWorkspaceSection must use compact 1-line Career Job Portal header without long subtitle paragraph',
  );
  assert.ok(workspaceSrc.includes('Career Job Portal'));
  assert.ok(
    !findJobsSrc.includes('Export ranked job matches matched against'),
    'FindJobsTab must not render separate top Excel banner card',
  );
  assert.ok(
    !findJobsSrc.includes('Also search live on:'),
    'FindJobsTab must not render separate bottom external links strip',
  );
  assert.ok(findJobsSrc.includes('All India (Google Jobs)'));
  assert.ok(findJobsSrc.includes('LinkedIn Direct (Apify)'));
  assert.ok(findJobsSrc.includes('Top Company Pages'));
  assert.ok(findJobsSrc.includes('Custom Company URL'));
  assert.ok(findJobsSrc.includes('Open Portal'));
  assert.ok(findJobsSrc.includes('All Portals'));
  assert.ok(findJobsSrc.includes('Export Excel (.xlsx)'));
  assert.ok(findJobsSrc.includes('Show all open roles in this city'));
  assert.ok(
    findJobsSrc.includes('Fetching live LinkedIn jobs (usually 30-75s)...'),
    'FindJobsTab must show calm inline progress status during direct Apify LinkedIn search',
  );
  assert.ok(
    findJobsSrc.includes(
      'Loading extra direct LinkedIn roles in background...',
    ) && findJobsSrc.includes("provider: 'fast_portals'"),
    'FindJobsTab must use progressive two-stage fast_portals + background LinkedIn enrichment for all_portals',
  );
  assert.ok(
    findJobsSrc.includes('useState(50)'),
    'FindJobsTab must default minScore to 50 when Fresher / Intern is active',
  );
  assert.ok(
    findJobsSrc.includes('experience_level:'),
    'FindJobsTab must send experience_level in search & export criteria',
  );

  const fresherTrack = EXPERIENCE_LEVELS.find((lvl) => lvl.id === 'fresher');
  for (const negKw of [
    'Senior',
    'Principal',
    'Staff',
    'Manager',
    'Director',
    'Lead',
    'Head of',
  ]) {
    assert.ok(
      fresherTrack.negativeKeywords.includes(negKw),
      `Fresher experience level missing negative keyword: ${negKw}`,
    );
  }

  assert.ok(
    workspaceSrc.includes("hidden={activeTab !== 'scanner'}") &&
      workspaceSrc.includes('broadResult'),
    'PhaseBWorkspaceSection must preserve FindJobsTab results across tab switches',
  );
  assert.ok(
    workspaceSrc.includes("onNavigate('vault')") &&
      workspaceSrc.includes("window.location.hash = '#vault'"),
    'PhaseBWorkspaceSection Resume pill must navigate smoothly to #vault via SPA routing',
  );

  const extHubSrc = fs.readFileSync(
    path.join(webRoot, 'src', 'components', 'ExtensionHubPage.jsx'),
    'utf8',
  );
  assert.equal(
    (extHubSrc.match(/Refresh Status<\/span>/g) || []).length,
    1,
    'ExtensionHubPage must render Refresh Status button exactly once',
  );
  assert.equal(
    (extHubSrc.match(/Install Extension<\/span>/g) || []).length,
    1,
    'ExtensionHubPage must render Install Extension button exactly once',
  );
  assert.equal(
    (extHubSrc.match(/Download Extension \(\.zip\)<\/span>/g) || []).length,
    1,
    'ExtensionHubPage must render Download Extension (.zip) button exactly once',
  );

  const vaultSrc = fs.readFileSync(
    path.join(webRoot, 'src', 'components', 'DocumentVaultSection.jsx'),
    'utf8',
  );
  assert.ok(
    !vaultSrc.includes('fresh cryptographic nonce handshake'),
    'DocumentVaultSection must not contain cryptographic nonce jargon',
  );
  assert.ok(
    vaultSrc.includes(
      'Connect the HireLoop Chrome extension to unlock document uploads.',
    ),
  );
  console.log(
    '[PASS] Decluttered consumer defaults verified across Career Portal, Extension Hub, and Document Vault',
  );

  // 6. Plain-JS & security hygiene across src/web/src/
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
  console.log(
    '[PASS] Hygiene verified: zero .ts/.tsx, zero innerHTML, zero direct :8001 calls',
  );
  console.log('\nAll 6 Phase B Web UI verification suites passed!');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
