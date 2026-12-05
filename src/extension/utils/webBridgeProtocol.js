export const WEB_BRIDGE_CHANNEL = 'HIRELOOP_WEB_BRIDGE_V1';

export const ALLOWED_BRIDGE_ORIGINS = Object.freeze([
  'http://127.0.0.1:5173',
  'http://localhost:5173',
]);

// Page -> Extension request types
export const BRIDGE_REQ_PING = 'PING';
export const BRIDGE_REQ_EXCHANGE_LINK_CODE = 'EXCHANGE_LINK_CODE';
export const BRIDGE_REQ_SYNC_VAULT_STATE = 'SYNC_VAULT_STATE';
export const BRIDGE_REQ_UNLINK_EXTENSION = 'UNLINK_EXTENSION';

export const BRIDGE_REQUEST_TYPES = Object.freeze({
  PING: BRIDGE_REQ_PING,
  EXCHANGE_LINK_CODE: BRIDGE_REQ_EXCHANGE_LINK_CODE,
  SYNC_VAULT_STATE: BRIDGE_REQ_SYNC_VAULT_STATE,
  UNLINK_EXTENSION: BRIDGE_REQ_UNLINK_EXTENSION,
});

// Extension -> Page response types
export const BRIDGE_RES_PONG = 'PONG';
export const BRIDGE_RES_LINK_RESULT = 'LINK_RESULT';
export const BRIDGE_RES_SYNC_RESULT = 'SYNC_RESULT';
export const BRIDGE_RES_UNLINK_RESULT = 'UNLINK_RESULT';

export const BRIDGE_RESPONSE_TYPES = Object.freeze({
  PONG: BRIDGE_RES_PONG,
  LINK_RESULT: BRIDGE_RES_LINK_RESULT,
  SYNC_RESULT: BRIDGE_RES_SYNC_RESULT,
  UNLINK_RESULT: BRIDGE_RES_UNLINK_RESULT,
});

const VALID_REQUEST_TYPES = new Set(Object.values(BRIDGE_REQUEST_TYPES));
const VALID_DOC_CATEGORIES = new Set([
  'resume',
  'cover_letter',
  'personal_record',
  'academic',
  'other',
]);

const MIN_NONCE_LEN = 8;
const MAX_NONCE_LEN = 128;
const MAX_SYNC_DOCUMENTS = 50;
const MAX_SYNC_FACTS = 200;

/**
 * Extracts a safe origin string (`https://...` or loopback `http://127.0.0.1*` / `http://localhost*`).
 * Returns `null` for malformed, non-HTTP(S), or insecure remote origins.
 * @param {unknown} rawUrl
 * @returns {string | null}
 */
export function extractSafeOrigin(rawUrl) {
  if (typeof rawUrl !== 'string') {
    return null;
  }
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed === 'null') {
    return null;
  }

  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }

  const isHttps = parsed.protocol === 'https:';
  const isLoopbackHttp =
    parsed.protocol === 'http:' &&
    (parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost');

  if (!isHttps && !isLoopbackHttp) {
    return null;
  }

  return parsed.origin;
}

/**
 * Strictly validates that an origin matches either a built-in local HireLoop landing-page
 * origin (`ALLOWED_BRIDGE_ORIGINS`) or the exact origin of a user-configured `https://`
 * or loopback `landingPageUrl`. Rejects arbitrary sites, lookalike domains, and `null`.
 *
 * @param {unknown} origin
 * @param {string | null} [configuredLandingUrl]
 * @returns {boolean}
 */
export function isAllowedBridgeOrigin(origin, configuredLandingUrl = null) {
  if (typeof origin !== 'string') {
    return false;
  }
  const trimmedOrigin = origin.trim();
  if (!trimmedOrigin || trimmedOrigin === 'null') {
    return false;
  }

  let parsed;
  try {
    parsed = new URL(trimmedOrigin);
  } catch {
    return false;
  }

  // Must be a pure origin string with no path/query/hash/userinfo tricks
  if (
    parsed.origin !== trimmedOrigin ||
    parsed.username !== '' ||
    parsed.password !== ''
  ) {
    return false;
  }

  if (
    ALLOWED_BRIDGE_ORIGINS.includes(parsed.origin) ||
    HIRELOOP_APP_ORIGINS.includes(parsed.origin)
  ) {
    return true;
  }

  if (configuredLandingUrl) {
    const allowedConfiguredOrigin = extractSafeOrigin(configuredLandingUrl);
    if (allowedConfiguredOrigin && parsed.origin === allowedConfiguredOrigin) {
      return true;
    }
  }

  return false;
}

/**
 * Validates incoming Page -> Extension bridge requests.
 * Checks exact channel, valid request type, strict nonce length (8..128), and safe payload shape.
 *
 * @param {unknown} data
 * @returns {{ valid: boolean, error?: string, request?: { channel: string, type: string, nonce: string, payload: object } }}
 */
export function validateBridgeRequest(data) {
  if (typeof data !== 'object' || data === null || Array.isArray(data)) {
    return { valid: false, error: 'Bridge message must be a plain object.' };
  }

  if (data.channel !== WEB_BRIDGE_CHANNEL) {
    return { valid: false, error: 'Invalid bridge channel.' };
  }

  if (typeof data.type !== 'string' || !VALID_REQUEST_TYPES.has(data.type)) {
    return { valid: false, error: 'Unknown bridge message type.' };
  }

  if (typeof data.nonce !== 'string') {
    return { valid: false, error: 'Missing request nonce.' };
  }

  const nonce = data.nonce.trim();
  if (
    nonce.length < MIN_NONCE_LEN ||
    nonce.length > MAX_NONCE_LEN ||
    /\s/.test(nonce)
  ) {
    return {
      valid: false,
      error: `Nonce must be ${MIN_NONCE_LEN}-${MAX_NONCE_LEN} non-whitespace characters.`,
    };
  }

  const rawPayload = data.payload;
  if (
    rawPayload !== undefined &&
    rawPayload !== null &&
    (typeof rawPayload !== 'object' || Array.isArray(rawPayload))
  ) {
    return { valid: false, error: 'Bridge payload must be an object when provided.' };
  }

  const payload = rawPayload && typeof rawPayload === 'object' ? rawPayload : {};

  if (data.type === BRIDGE_REQ_EXCHANGE_LINK_CODE) {
    const linkCode =
      typeof payload.linkCode === 'string'
        ? payload.linkCode.trim()
        : typeof payload.link_code === 'string'
          ? payload.link_code.trim()
          : '';
    if (linkCode.length < 8 || linkCode.length > 128) {
      return {
        valid: false,
        error: 'EXCHANGE_LINK_CODE requires a valid linkCode string.',
      };
    }
    return {
      valid: true,
      request: {
        channel: WEB_BRIDGE_CHANNEL,
        type: data.type,
        nonce,
        payload: { linkCode },
      },
    };
  }

  if (data.type === BRIDGE_REQ_SYNC_VAULT_STATE) {
    if (
      payload.documents !== undefined &&
      !Array.isArray(payload.documents)
    ) {
      return { valid: false, error: 'SYNC_VAULT_STATE documents must be an array.' };
    }
    if (
      payload.approvedFacts !== undefined &&
      !Array.isArray(payload.approvedFacts)
    ) {
      return {
        valid: false,
        error: 'SYNC_VAULT_STATE approvedFacts must be an array.',
      };
    }
    return {
      valid: true,
      request: {
        channel: WEB_BRIDGE_CHANNEL,
        type: data.type,
        nonce,
        payload,
      },
    };
  }

  return {
    valid: true,
    request: {
      channel: WEB_BRIDGE_CHANNEL,
      type: data.type,
      nonce,
      payload,
    },
  };
}

/**
 * Strictly allowlists fields safe to return across `window.postMessage` to the web page.
 * Explicitly strips `extension_token`, `access_token`, `bearerToken`, `auth_token`,
 * and any other secret credential fields.
 *
 * @param {object | null | undefined} result
 */
export function sanitizeLinkResponseForWeb(result) {
  const safe = typeof result === 'object' && result !== null ? result : {};

  const candidateId =
    typeof safe.candidateId === 'string' && safe.candidateId.trim()
      ? safe.candidateId.trim()
      : typeof safe.candidate_id === 'string' && safe.candidate_id.trim()
        ? safe.candidate_id.trim()
        : null;

  const linkedAt =
    typeof safe.linkedAt === 'string' && safe.linkedAt.trim()
      ? safe.linkedAt.trim()
      : typeof safe.linked_at === 'string' && safe.linked_at.trim()
        ? safe.linked_at.trim()
        : null;

  const extensionVersion =
    typeof safe.extensionVersion === 'string' && safe.extensionVersion.trim()
      ? safe.extensionVersion.trim()
      : typeof safe.version === 'string' && safe.version.trim()
        ? safe.version.trim()
        : '0.1.0';

  const error =
    typeof safe.error === 'string' && safe.error.trim()
      ? safe.error.trim()
      : null;

  return {
    ok: Boolean(safe.ok),
    linked: Boolean(safe.linked),
    candidateId,
    linkedAt,
    extensionVersion,
    apiMode: safe.apiMode === 'mock' ? 'mock' : 'live',
    error,
  };
}

/**
 * Sanitizes a mock-mode document vault snapshot pushed from the linked landing page.
 * Keeps strictly `approval_status === 'approved'` facts and safe document metadata.
 *
 * @param {{ documents?: unknown[], approvedFacts?: unknown[] }} payload
 */
export function sanitizeMockVaultSnapshot(payload) {
  const rawDocs = Array.isArray(payload?.documents) ? payload.documents : [];
  const rawFacts = Array.isArray(payload?.approvedFacts)
    ? payload.approvedFacts
    : [];

  const documents = [];
  for (const item of rawDocs) {
    if (documents.length >= MAX_SYNC_DOCUMENTS) {
      break;
    }
    if (typeof item !== 'object' || item === null) {
      continue;
    }
    const document_id =
      typeof item.document_id === 'string' ? item.document_id.trim() : '';
    const filename =
      typeof item.filename === 'string' ? item.filename.trim() : '';
    if (!document_id || !filename) {
      continue;
    }

    const doc_category = VALID_DOC_CATEGORIES.has(item.doc_category)
      ? item.doc_category
      : 'other';

    documents.push({
      document_id: document_id.slice(0, 128),
      filename: filename.slice(0, 200),
      mime_type:
        typeof item.mime_type === 'string' && item.mime_type.trim()
          ? item.mime_type.trim().slice(0, 100)
          : 'application/octet-stream',
      doc_category,
      size_bytes:
        typeof item.size_bytes === 'number' && Number.isFinite(item.size_bytes)
          ? Math.max(0, Math.floor(item.size_bytes))
          : 0,
      status:
        typeof item.status === 'string' && item.status.trim()
          ? item.status.trim().slice(0, 40)
          : 'indexed',
      uploaded_at:
        typeof item.uploaded_at === 'string' ? item.uploaded_at.trim() : '',
      pending_facts_count:
        typeof item.pending_facts_count === 'number' &&
        Number.isFinite(item.pending_facts_count)
          ? Math.max(0, Math.floor(item.pending_facts_count))
          : 0,
      approved_facts_count:
        typeof item.approved_facts_count === 'number' &&
        Number.isFinite(item.approved_facts_count)
          ? Math.max(0, Math.floor(item.approved_facts_count))
          : 0,
    });
  }

  const approvedFacts = [];
  for (const item of rawFacts) {
    if (approvedFacts.length >= MAX_SYNC_FACTS) {
      break;
    }
    if (typeof item !== 'object' || item === null) {
      continue;
    }
    // Strictly exclude any non-approved fact
    if (item.approval_status !== 'approved') {
      continue;
    }
    const fact_id =
      typeof item.fact_id === 'string' ? item.fact_id.trim() : '';
    const fact_key =
      typeof item.fact_key === 'string' ? item.fact_key.trim() : '';
    const fact_value =
      typeof item.fact_value === 'string' ? item.fact_value.trim() : '';
    if (!fact_id || !fact_key || !fact_value) {
      continue;
    }

    approvedFacts.push({
      fact_id: fact_id.slice(0, 128),
      fact_key: fact_key.slice(0, 128),
      fact_label:
        typeof item.fact_label === 'string' && item.fact_label.trim()
          ? item.fact_label.trim().slice(0, 160)
          : fact_key.slice(0, 160),
      fact_value: fact_value.slice(0, 500),
      source_document_id:
        typeof item.source_document_id === 'string'
          ? item.source_document_id.trim().slice(0, 128)
          : '',
      source_filename:
        typeof item.source_filename === 'string'
          ? item.source_filename.trim().slice(0, 200)
          : '',
      source_excerpt:
        typeof item.source_excerpt === 'string'
          ? item.source_excerpt.trim().slice(0, 300)
          : null,
      confidence:
        typeof item.confidence === 'number' && Number.isFinite(item.confidence)
          ? Math.min(1, Math.max(0, item.confidence))
          : 0.95,
      approval_status: 'approved',
    });
  }

  return { documents, approvedFacts };
}

export const HIRELOOP_APP_ORIGINS = Object.freeze([
  'http://127.0.0.1:5173',
  'http://localhost:5173',
  'http://127.0.0.1:5174',
  'http://localhost:5174',
]);

/**
 * Returns true when an origin belongs to HireLoop AI's own web app (:5173 or :5174)
 * or the configured landingPageUrl. Prevents job autofill/tracker from treating
 * HireLoop's own website as an external job portal.
 */
export function isHireLoopAppOrigin(origin, configuredLandingUrl = null) {
  if (typeof origin !== 'string') {
    return false;
  }
  const safe = extractSafeOrigin(origin);
  if (!safe) {
    return false;
  }
  if (HIRELOOP_APP_ORIGINS.includes(safe)) {
    return true;
  }
  return isAllowedBridgeOrigin(safe, configuredLandingUrl);
}
