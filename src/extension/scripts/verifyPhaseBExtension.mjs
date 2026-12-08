import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  callPhaseBTailorResume,
  callPhaseBUpsertApplication,
  checkPhaseBHealth,
  validatePhaseBGatewayUrl,
} from '../utils/phaseBApiClient.js';
import { isHireLoopAppOrigin } from '../utils/webBridgeProtocol.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const extRoot = path.resolve(__dirname, '..');

function walkFiles(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (
      entry.name === 'node_modules' ||
      entry.name === '.output' ||
      entry.name === '.wxt'
    ) {
      continue;
    }
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walkFiles(full));
    else out.push(full);
  }
  return out;
}

async function run() {
  console.log('Running HireLoop AI Phase B Extension verification...');

  // 1. Gateway isolation (blocks :8001)
  assert.equal(
    validatePhaseBGatewayUrl('http://127.0.0.1:8002/'),
    'http://127.0.0.1:8002',
  );
  assert.throws(
    () => validatePhaseBGatewayUrl('http://127.0.0.1:8001'),
    /prohibited/i,
  );
  console.log('[PASS] phaseBApiClient enforces FastAPI gateway and blocks direct :8001 URLs');

  // 2. skip_fact_check rejection + 422 preservation + offline graceful health
  const skipRes = await callPhaseBTailorResume(
    { base_url: 'http://127.0.0.1:8002', auth_token: 'dev-token-cand_01_aarav' },
    { mode: 'render_payload', skip_fact_check: true },
  );
  assert.equal(skipRes.ok, false);
  assert.equal(skipRes.status, 400);

  const mockFetch = async (url, init) => {
    assert.ok(String(init.headers.Authorization).startsWith('Bearer '));
    if (url.includes('/resumes/tailor')) {
      return {
        ok: false,
        status: 422,
        json: async () => ({
          detail: {
            error_code: 'FACT_CHECK_BLOCKED',
            message: 'Fabricated metric blocked',
            details: { invented: ['500k users'] },
          },
        }),
      };
    }
    if (url.includes('/applications')) {
      return {
        ok: true,
        status: 201,
        json: async () => ({ id: 42, status: 'applied' }),
      };
    }
    throw new Error('connect ECONNREFUSED');
  };

  const healthOffline = await checkPhaseBHealth(
    { base_url: 'http://127.0.0.1:8002' },
    'fast',
    { fetchImpl: mockFetch },
  );
  assert.equal(healthOffline.available, false);
  assert.equal(healthOffline.error_code, 'GATEWAY_OFFLINE');

  const factBlock = await callPhaseBTailorResume(
    { base_url: 'http://127.0.0.1:8002', auth_token: 'dev-token-cand_01_aarav' },
    { mode: 'render_payload', candidate: { cv_markdown: '# Aarav' } },
    { fetchImpl: mockFetch },
  );
  assert.equal(factBlock.ok, false);
  assert.equal(factBlock.status, 422);
  assert.equal(factBlock.error_code, 'FACT_CHECK_BLOCKED');

  const logged = await callPhaseBUpsertApplication(
    { base_url: 'http://127.0.0.1:8002', auth_token: 'dev-token-cand_01_aarav' },
    { company: 'FinCloud', role: 'Backend', canonical_url: 'https://example.com/1' },
    { fetchImpl: mockFetch },
  );
  assert.equal(logged.ok, true);
  assert.equal(logged.data.id, 42);
  console.log('[PASS] Phase B health fallback, 422 FACT_CHECK_BLOCKED, and Tracker upsert verified');

  // 3. Manifest & architecture hygiene
  const wxtConfig = fs.readFileSync(path.join(extRoot, 'wxt.config.js'), 'utf8');
  assert.ok(wxtConfig.includes('http://127.0.0.1:8002/*'), 'wxt.config.js must include :8002');
  assert.ok(wxtConfig.includes('http://127.0.0.1:5174/*'), 'wxt.config.js must include :5174');
  assert.ok(!wxtConfig.includes('8001'), 'wxt.config.js must NEVER include :8001');

  const files = walkFiles(path.join(extRoot, 'entrypoints'));
  for (const file of files) {
    assert.ok(!/\.tsx?$/i.test(file), `TypeScript prohibited: ${file}`);
    const content = fs.readFileSync(file, 'utf8');
    if (!file.endsWith('background.js')) {
      assert.ok(
        !content.includes('phaseBApiClient'),
        `phaseBApiClient must be imported ONLY by background.js (found in ${file})`,
      );
    }
    assert.ok(!content.includes('http://127.0.0.1:8001'), `Direct :8001 prohibited in ${file}`);
  }
  assert.equal(isHireLoopAppOrigin('http://127.0.0.1:5174'), true);
  assert.equal(isHireLoopAppOrigin('http://localhost:5174'), true);
  assert.equal(isHireLoopAppOrigin('https://boards.greenhouse.io'), false);
  console.log('[PASS] Architecture hygiene & :5174 own-app guard verified');
  console.log('\nAll 3 Phase B Extension verification suites passed!');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});