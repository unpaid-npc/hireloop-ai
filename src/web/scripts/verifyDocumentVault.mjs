import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  confirmMockExtensionLink,
  deleteDocument,
  deleteFact,
  getDocumentFacts,
  getExtensionLinkStatus,
  listApprovedFacts,
  listDocuments,
  MAX_DOCUMENT_BYTES,
  resetMockVaultState,
  reviewDocumentFacts,
  revokeExtensionLink,
  startExtensionLink,
  uploadDocument,
  validateDocumentFile,
} from '../src/services/apiAdapter.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const WEB_ROOT = path.resolve(__dirname, '..');

const MOCK_TOKEN = 'mock_v1_1_token_verify_suite';

function walkFiles(dir) {
  const results = [];
  if (!fs.existsSync(dir)) {
    return results;
  }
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

async function runCheck(name, fn) {
  try {
    await fn();
    console.log(`  [PASS] ${name}`);
  } catch (error) {
    console.error(`  [FAIL] ${name}`);
    console.error(
      `         ${error instanceof Error ? error.message : String(error)}`,
    );
    process.exitCode = 1;
  }
}

console.log('Running HireLoop AI Module 5B Document Vault & Linking verification...\n');

// 1. validateDocumentFile allowlist & size checks
await runCheck(
  'validateDocumentFile accepts .pdf, .docx, .txt <= 5 MB and rejects .exe, .png, empty, and > 5 MB files',
  async () => {
    assert.equal(
      validateDocumentFile({
        name: 'Resume.pdf',
        size: 1024,
        type: 'application/pdf',
      }).ok,
      true,
    );
    assert.equal(
      validateDocumentFile({
        name: 'Profile.docx',
        size: 2048,
        type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      }).ok,
      true,
    );
    assert.equal(
      validateDocumentFile({
        name: 'Personal_Details.txt',
        size: 512,
        type: 'text/plain',
      }).ok,
      true,
    );

    assert.equal(
      validateDocumentFile({
        name: 'installer.exe',
        size: 1024,
        type: 'application/x-msdownload',
      }).ok,
      false,
    );
    assert.equal(
      validateDocumentFile({
        name: 'scan.png',
        size: 1024,
        type: 'image/png',
      }).ok,
      false,
    );
    assert.equal(
      validateDocumentFile({
        name: 'empty.txt',
        size: 0,
        type: 'text/plain',
      }).ok,
      false,
    );
    assert.equal(
      validateDocumentFile({
        name: 'huge.pdf',
        size: MAX_DOCUMENT_BYTES + 1,
        type: 'application/pdf',
      }).ok,
      false,
    );
  },
);

// 2. Uploading a .txt file extracts facts in pending_review status (NOT auto-approved)
await runCheck(
  'Uploading a .txt file extracts Father/Mother name facts in pending_review status (not auto-approved)',
  async () => {
    resetMockVaultState();
    const content = [
      "Father's Name: Suresh Sharma (Synthetic)",
      "Mother's Name: Kavita Sharma (Synthetic)",
    ].join('\n');

    const mockTxtFile = {
      name: 'Family_Details_Synthetic.txt',
      size: Buffer.byteLength(content, 'utf8'),
      type: 'text/plain',
      async text() {
        return content;
      },
    };

    const beforeApproved = await listApprovedFacts(MOCK_TOKEN, {
      apiMode: 'mock',
    });

    const uploaded = await uploadDocument(
      MOCK_TOKEN,
      mockTxtFile,
      'personal_record',
      { apiMode: 'mock' },
    );

    assert.equal(uploaded.document.filename, 'Family_Details_Synthetic.txt');
    assert.equal(uploaded.document.pending_facts_count, 2);
    assert.equal(uploaded.document.approved_facts_count, 0);
    assert.equal(uploaded.pending_facts.length, 2);

    const fatherFact = uploaded.pending_facts.find(
      (f) => f.fact_key === 'father_name',
    );
    const motherFact = uploaded.pending_facts.find(
      (f) => f.fact_key === 'mother_name',
    );
    assert.ok(fatherFact, 'Must extract father_name');
    assert.ok(motherFact, 'Must extract mother_name');
    assert.equal(fatherFact.fact_value, 'Suresh Sharma (Synthetic)');
    assert.equal(motherFact.fact_value, 'Kavita Sharma (Synthetic)');
    assert.equal(fatherFact.approval_status, 'pending_review');
    assert.equal(motherFact.approval_status, 'pending_review');

    // Confirm pending facts are NOT in listApprovedFacts before explicit user approval
    const afterUploadApproved = await listApprovedFacts(MOCK_TOKEN, {
      apiMode: 'mock',
    });
    assert.equal(
      afterUploadApproved.facts.length,
      beforeApproved.facts.length,
      'Pending facts must NOT be auto-approved before user review',
    );
  },
);

// 3. Approving/editing moves to listApprovedFacts, rejecting excludes, deleting document cascades
await runCheck(
  'Approving/editing moves fact to listApprovedFacts, rejecting excludes it, and deleting document cascades all facts',
  async () => {
    resetMockVaultState();
    const content = [
      "Father's Name: Suresh Sharma (Synthetic)",
      "Mother's Name: Kavita Sharma (Synthetic)",
    ].join('\n');

    const uploaded = await uploadDocument(
      MOCK_TOKEN,
      {
        name: 'Family_Review_Test.txt',
        size: Buffer.byteLength(content, 'utf8'),
        type: 'text/plain',
        async text() {
          return content;
        },
      },
      'personal_record',
      { apiMode: 'mock' },
    );

    const docId = uploaded.document.document_id;
    const fatherFact = uploaded.pending_facts.find(
      (f) => f.fact_key === 'father_name',
    );
    const motherFact = uploaded.pending_facts.find(
      (f) => f.fact_key === 'mother_name',
    );

    // Approve & edit father_name; reject mother_name
    const reviewRes = await reviewDocumentFacts(
      MOCK_TOKEN,
      docId,
      [
        {
          fact_id: fatherFact.fact_id,
          approval_status: 'approved',
          fact_value: 'Suresh K. Sharma (Synthetic)',
        },
        {
          fact_id: motherFact.fact_id,
          approval_status: 'rejected',
        },
      ],
      { apiMode: 'mock' },
    );
    assert.equal(reviewRes.updated_count, 2);

    const approvedList = await listApprovedFacts(MOCK_TOKEN, {
      apiMode: 'mock',
    });
    const approvedFather = approvedList.facts.find(
      (f) => f.fact_id === fatherFact.fact_id,
    );
    const rejectedMother = approvedList.facts.find(
      (f) => f.fact_id === motherFact.fact_id,
    );
    assert.ok(approvedFather, 'Approved fact must appear in listApprovedFacts');
    assert.equal(approvedFather.fact_value, 'Suresh K. Sharma (Synthetic)');
    assert.equal(rejectedMother, undefined, 'Rejected fact must be excluded');

    // Individual deleteFact works cleanly on another fact
    const docFactsBefore = await getDocumentFacts(MOCK_TOKEN, docId, {
      apiMode: 'mock',
    });
    assert.equal(docFactsBefore.facts.length, 2);

    // Deleting the document cascades and removes all associated facts
    const delRes = await deleteDocument(MOCK_TOKEN, docId, { apiMode: 'mock' });
    assert.equal(delRes.deleted, true);

    const approvedAfterDelete = await listApprovedFacts(MOCK_TOKEN, {
      apiMode: 'mock',
    });
    assert.equal(
      approvedAfterDelete.facts.some((f) => f.source_document_id === docId),
      false,
      'Deleting a document must cascade-delete all associated facts',
    );

    // Also test standalone deleteFact on a seeded approved fact
    const docsList = await listDocuments(MOCK_TOKEN, { apiMode: 'mock' });
    assert.ok(docsList.documents.length >= 3);
    const seededFact = approvedAfterDelete.facts[0];
    const delFactRes = await deleteFact(MOCK_TOKEN, seededFact.fact_id, {
      apiMode: 'mock',
    });
    assert.equal(delFactRes.deleted, true);
  },
);

// 4. Extension linking lifecycle (startExtensionLink -> hl_link_ -> status -> revoke)
await runCheck(
  'Extension linking lifecycle (startExtensionLink -> hl_link_ -> getExtensionLinkStatus -> revokeExtensionLink) works cleanly',
  async () => {
    resetMockVaultState();

    const initialStatus = await getExtensionLinkStatus(MOCK_TOKEN, {
      apiMode: 'mock',
    });
    assert.equal(initialStatus.linked, false);

    const started = await startExtensionLink(MOCK_TOKEN, { apiMode: 'mock' });
    assert.match(started.link_code, /^hl_link_/);
    assert.equal(started.expires_in_seconds, 120);

    // Confirm mock bridge exchange
    confirmMockExtensionLink(MOCK_TOKEN, {
      linkCode: started.link_code,
      extensionVersion: '0.1.0',
    });

    const linkedStatus = await getExtensionLinkStatus(MOCK_TOKEN, {
      apiMode: 'mock',
    });
    assert.equal(linkedStatus.linked, true);
    assert.equal(linkedStatus.extension_version, '0.1.0');
    assert.ok(linkedStatus.linked_at);

    const revoked = await revokeExtensionLink(MOCK_TOKEN, { apiMode: 'mock' });
    assert.equal(revoked.linked, false);

    const finalStatus = await getExtensionLinkStatus(MOCK_TOKEN, {
      apiMode: 'mock',
    });
    assert.equal(finalStatus.linked, false);
  },
);

// 5. Security & honesty hygiene checks
await runCheck(
  'Security & hygiene: extensionBridge uses window.location.origin (never wildcard), zero .ts/.tsx, DocumentVaultSection gates upload behind all 3 checks',
  async () => {
    const files = walkFiles(WEB_ROOT);
    const disallowedBrand = ('apply' + 'flow').toLowerCase();

    for (const filePath of files) {
      const ext = path.extname(filePath).toLowerCase();
      assert.notEqual(ext, '.ts', `Unexpected TypeScript file: ${filePath}`);
      assert.notEqual(ext, '.tsx', `Unexpected TSX file: ${filePath}`);

      if (['.js', '.jsx', '.mjs', '.css', '.html', '.md'].includes(ext)) {
        const text = fs.readFileSync(filePath, 'utf8');
        assert.equal(
          text.toLowerCase().includes(disallowedBrand),
          false,
          `Disallowed legacy brand found in ${path.relative(WEB_ROOT, filePath)}`,
        );
      }
    }

    const bridgePath = path.join(WEB_ROOT, 'src', 'services', 'extensionBridge.js');
    const bridgeSrc = fs.readFileSync(bridgePath, 'utf8');
    assert.match(bridgeSrc, /window\.location\.origin/);
    assert.equal(
      /postMessage\([^)]*['"]\*['"]/.test(bridgeSrc),
      false,
      'extensionBridge.js must NEVER pass wildcard "*" to window.postMessage',
    );

    const vaultPath = path.join(
      WEB_ROOT,
      'src',
      'components',
      'DocumentVaultSection.jsx',
    );
    const vaultSrc = fs.readFileSync(vaultPath, 'utf8');
    assert.match(
      vaultSrc,
      /isAuthenticated\s*&&\s*extensionState\.installed\s*&&\s*linkStatus\.linked/,
      'DocumentVaultSection must strictly gate vault controls behind auth + detected extension + verified link',
    );
    assert.match(
      vaultSrc,
      /Never used to train AI models/i,
      'DocumentVaultSection must explicitly state documents are never used to train AI models',
    );
  },
);

if (process.exitCode && process.exitCode !== 0) {
  process.exit(process.exitCode);
}

console.log('\nAll 5 web document vault & linking verification suites passed!');
