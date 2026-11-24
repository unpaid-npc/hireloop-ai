import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  ALLOWED_BRIDGE_ORIGINS,
  BRIDGE_REQ_EXCHANGE_LINK_CODE,
  BRIDGE_REQ_PING,
  BRIDGE_REQ_SYNC_VAULT_STATE,
  BRIDGE_REQ_UNLINK_EXTENSION,
  isAllowedBridgeOrigin,
  sanitizeLinkResponseForWeb,
  sanitizeMockVaultSnapshot,
  validateBridgeRequest,
  WEB_BRIDGE_CHANNEL,
} from '../utils/webBridgeProtocol.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const EXTENSION_ROOT = path.resolve(__dirname, '..');
const WEB_BRIDGE_PATH = path.join(EXTENSION_ROOT, 'entrypoints', 'webBridge.js');

function runCheck(name, fn) {
  try {
    fn();
    console.log(`  [PASS] ${name}`);
  } catch (error) {
    console.error(`  [FAIL] ${name}`);
    console.error(
      `         ${error instanceof Error ? error.message : String(error)}`,
    );
    process.exitCode = 1;
  }
}

console.log('Running HireLoop AI Module 5A Extension Web Bridge verification...\n');

// 1. Origin allowlist checks
runCheck(
  'isAllowedBridgeOrigin allows localhost/127.0.0.1:5173 and rejects evil, lookalike, and null origins',
  () => {
    assert.deepEqual(ALLOWED_BRIDGE_ORIGINS, [
      'http://127.0.0.1:5173',
      'http://localhost:5173',
    ]);

    assert.equal(isAllowedBridgeOrigin('http://127.0.0.1:5173'), true);
    assert.equal(isAllowedBridgeOrigin('http://localhost:5173'), true);
    assert.equal(
      isAllowedBridgeOrigin(
        'https://hireloop.example.dev',
        'https://hireloop.example.dev/#documents',
      ),
      true,
    );

    assert.equal(isAllowedBridgeOrigin('https://evil.example.com'), false);
    assert.equal(isAllowedBridgeOrigin('http://127.0.0.1:5173.evil.com'), false);
    assert.equal(isAllowedBridgeOrigin('http://127.0.0.1:5173@evil.com'), false);
    assert.equal(isAllowedBridgeOrigin('http://127.0.0.1:5173/extra'), false);
    assert.equal(isAllowedBridgeOrigin('null'), false);
    assert.equal(isAllowedBridgeOrigin(null), false);
    assert.equal(isAllowedBridgeOrigin(''), false);
    assert.equal(isAllowedBridgeOrigin('javascript:alert(1)'), false);
  },
);

// 2. Request validator checks
runCheck(
  'validateBridgeRequest rejects missing/short nonces, wrong channels, and unknown types, and accepts valid PING / EXCHANGE_LINK_CODE',
  () => {
    assert.equal(validateBridgeRequest(null).valid, false);
    assert.equal(
      validateBridgeRequest({
        channel: 'WRONG_CHANNEL',
        type: BRIDGE_REQ_PING,
        nonce: 'nonce_12345678',
      }).valid,
      false,
    );
    assert.equal(
      validateBridgeRequest({
        channel: WEB_BRIDGE_CHANNEL,
        type: 'UNKNOWN_CMD',
        nonce: 'nonce_12345678',
      }).valid,
      false,
    );
    assert.equal(
      validateBridgeRequest({
        channel: WEB_BRIDGE_CHANNEL,
        type: BRIDGE_REQ_PING,
        nonce: 'short',
      }).valid,
      false,
    );
    assert.equal(
      validateBridgeRequest({
        channel: WEB_BRIDGE_CHANNEL,
        type: BRIDGE_REQ_PING,
      }).valid,
      false,
    );
    assert.equal(
      validateBridgeRequest({
        channel: WEB_BRIDGE_CHANNEL,
        type: BRIDGE_REQ_EXCHANGE_LINK_CODE,
        nonce: 'nonce_12345678',
        payload: { linkCode: 'bad' },
      }).valid,
      false,
    );

    const validPing = validateBridgeRequest({
      channel: WEB_BRIDGE_CHANNEL,
      type: BRIDGE_REQ_PING,
      nonce: 'nonce_abcdef123456',
    });
    assert.equal(validPing.valid, true);
    assert.equal(validPing.request.type, BRIDGE_REQ_PING);

    const validLink = validateBridgeRequest({
      channel: WEB_BRIDGE_CHANNEL,
      type: BRIDGE_REQ_EXCHANGE_LINK_CODE,
      nonce: 'nonce_link_123456',
      payload: { linkCode: 'hl_link_synth_998877' },
    });
    assert.equal(validLink.valid, true);
    assert.equal(validLink.request.payload.linkCode, 'hl_link_synth_998877');

    const validSync = validateBridgeRequest({
      channel: WEB_BRIDGE_CHANNEL,
      type: BRIDGE_REQ_SYNC_VAULT_STATE,
      nonce: 'nonce_sync_123456',
      payload: { documents: [], approvedFacts: [] },
    });
    assert.equal(validSync.valid, true);

    const validUnlink = validateBridgeRequest({
      channel: WEB_BRIDGE_CHANNEL,
      type: BRIDGE_REQ_UNLINK_EXTENSION,
      nonce: 'nonce_unlink_123456',
    });
    assert.equal(validUnlink.valid, true);
  },
);

// 3. Token-stripping sanitizer + mock vault sanitizer checks
runCheck(
  'sanitizeLinkResponseForWeb strictly strips extension_token, access_token, and bearerToken before crossing to web page',
  () => {
    const sanitized = sanitizeLinkResponseForWeb({
      ok: true,
      linked: true,
      candidate_id: 'cand_01_aarav',
      linked_at: '2026-11-24T10:00:00Z',
      extensionVersion: '0.1.0',
      apiMode: 'mock',
      extension_token: 'secret-ext-token-must-never-leak',
      access_token: 'secret-jwt-must-never-leak',
      bearerToken: 'secret-bearer-must-never-leak',
      auth_token: 'secret-auth-must-never-leak',
    });

    assert.equal(sanitized.ok, true);
    assert.equal(sanitized.linked, true);
    assert.equal(sanitized.candidateId, 'cand_01_aarav');
    assert.equal(sanitized.linkedAt, '2026-11-24T10:00:00Z');
    assert.equal(sanitized.extensionVersion, '0.1.0');
    assert.equal(sanitized.apiMode, 'mock');
    assert.equal(sanitized.error, null);
    assert.equal('extension_token' in sanitized, false);
    assert.equal('access_token' in sanitized, false);
    assert.equal('bearerToken' in sanitized, false);
    assert.equal('auth_token' in sanitized, false);

    // Also verify mock vault sanitizer drops pending/rejected facts
    const vault = sanitizeMockVaultSnapshot({
      documents: [
        {
          document_id: 'doc_1',
          filename: 'Personal_Details_Synthetic.txt',
          doc_category: 'personal_record',
          size_bytes: 512,
          approved_facts_count: 1,
        },
      ],
      approvedFacts: [
        {
          fact_id: 'f1',
          fact_key: 'father_name',
          fact_label: "Father's Name",
          fact_value: 'Rajesh Sharma (Synthetic)',
          approval_status: 'approved',
        },
        {
          fact_id: 'f2',
          fact_key: 'pending_note',
          fact_value: 'Must Not Sync',
          approval_status: 'pending_review',
        },
      ],
    });
    assert.equal(vault.documents.length, 1);
    assert.equal(vault.approvedFacts.length, 1);
    assert.equal(vault.approvedFacts[0].fact_key, 'father_name');
  },
);

// 4. Static security inspection of entrypoints/webBridge.js
runCheck(
  'entrypoints/webBridge.js uses event.origin (never wildcard in postMessage) and has zero unsafe HTML or apiClient imports',
  () => {
    assert.ok(
      fs.existsSync(WEB_BRIDGE_PATH),
      `Missing bridge content script at ${WEB_BRIDGE_PATH}`,
    );
    const source = fs.readFileSync(WEB_BRIDGE_PATH, 'utf8');
    const forbiddenHtmlProp = 'inner' + 'HTML';

    assert.match(
      source,
      /isAllowedBridgeOrigin\(\s*event\.origin\s*\)/,
      'webBridge.js must validate event.origin via isAllowedBridgeOrigin',
    );
    assert.match(
      source,
      /window\.postMessage\([\s\S]*?targetOrigin\s*,?\s*\)/,
      'webBridge.js must pass explicit targetOrigin (event.origin) to window.postMessage',
    );
    assert.equal(
      /postMessage\([^)]*['"]\*['"]/.test(source),
      false,
      'webBridge.js must NEVER use wildcard "*" in window.postMessage',
    );
    assert.equal(
      source.includes(forbiddenHtmlProp),
      false,
      'webBridge.js must never use unsafe HTML assignment',
    );
    assert.equal(
      /apiClient/.test(source),
      false,
      'webBridge.js must never import or reference apiClient directly',
    );
  },
);

if (process.exitCode && process.exitCode !== 0) {
  process.exit(process.exitCode);
}

console.log('\nAll 4 extension web bridge verification suites passed!');
