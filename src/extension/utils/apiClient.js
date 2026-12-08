import {
  createContractMockResponses,
  normalizeApprovedFacts,
  normalizeDocumentList,
  normalizeHealthResponse,
  normalizeMappedField,
} from './contractAdapter';
import {
  base64ToUint8Array,
  uint8ArrayToBase64,
  validatePdfBytes,
} from './documentStore';

export const STORAGE_KEY_API_CONFIG = 'hireloop_api_config';
export const STORAGE_KEY_QUEUED_EDITS = 'hireloop_queued_edits';
export const STORAGE_KEY_WEB_APP_ORIGIN = 'webAppOrigin';
export const STORAGE_KEY_AUTOFILL_SOURCE_MODE = 'autofillSourceMode';
export const DEFAULT_AUTOFILL_SOURCE_MODE = 'vault_plus_site_memory';
export const DEFAULT_LANDING_PAGE_URL = 'http://127.0.0.1:5174';
export const DEFAULT_PHASE_B_API_BASE_URL = 'http://127.0.0.1:8002';
export const MAX_MAP_FIELDS_BATCH_SIZE = 25;

const ALLOWED_VAULT_UPLOAD_EXTENSIONS = new Set(['.pdf', '.docx', '.txt']);
const VALID_VAULT_DOC_CATEGORIES = new Set([
  'resume',
  'cover_letter',
  'personal_record',
  'academic',
  'other',
]);
const MAX_VAULT_UPLOAD_BYTES = 5 * 1024 * 1024;

const DEFAULT_AUTH_TOKEN = 'dev-token-cand_01_aarav';
const DEFAULT_API_MODE = 'live';
const DEFAULT_TIMEOUT_MS = 8000;

function getEnvDefaultBaseUrl() {
  const configured = import.meta.env.VITE_API_BASE_URL;
  const raw =
    typeof configured === 'string' && configured.trim().length > 0
      ? configured.trim()
      : DEFAULT_PHASE_B_API_BASE_URL;
  return raw.replace(/\/+$/, '');
}

function normalizeApiMode(rawMode) {
  return rawMode === 'mock' ? 'mock' : DEFAULT_API_MODE;
}

/**
 * Strictly allows only http://127.0.0.1*, http://localhost*, or https://*
 * to prevent javascript:, file:, or insecure remote URL injection.
 * @param {string} rawUrl
 * @param {string} [label]
 * @returns {string}
 */
export function validateApiBaseUrl(rawUrl, label = 'API Base URL') {
  const trimmed = typeof rawUrl === 'string' ? rawUrl.trim() : '';
  if (!trimmed) {
    throw new Error(`${label} cannot be empty.`);
  }

  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error(`Invalid ${label} format.`);
  }

  const isHttps = parsed.protocol === 'https:';
  const isLocalHttp =
    parsed.protocol === 'http:' &&
    (parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost');

  if (!isHttps && !isLocalHttp) {
    throw new Error(
      `${label} must use https:// or http://127.0.0.1 / http://localhost.`,
    );
  }

  const normalizedPath = parsed.pathname.replace(/\/+$/, '');
  return `${parsed.origin}${normalizedPath}`.replace(/\/+$/, '');
}

export function validateLandingPageUrl(rawUrl) {
  return validateApiBaseUrl(rawUrl, 'Landing Page URL');
}

export async function getApiConfig() {
  const defaultBaseUrl = getEnvDefaultBaseUrl();
  const stored = await browser.storage.local.get([
    STORAGE_KEY_API_CONFIG,
    STORAGE_KEY_WEB_APP_ORIGIN,
  ]);
  const raw = stored[STORAGE_KEY_API_CONFIG];

  let storedWebAppOrigin = null;
  const rawWebAppOrigin = stored[STORAGE_KEY_WEB_APP_ORIGIN];
  if (typeof rawWebAppOrigin === 'string' && rawWebAppOrigin.trim().length > 0) {
    try {
      storedWebAppOrigin = validateLandingPageUrl(rawWebAppOrigin);
    } catch {
      storedWebAppOrigin = null;
    }
  }

  if (typeof raw !== 'object' || raw === null) {
    return {
      base_url: defaultBaseUrl,
      auth_token: DEFAULT_AUTH_TOKEN,
      apiMode: DEFAULT_API_MODE,
      landingPageUrl: storedWebAppOrigin || DEFAULT_LANDING_PAGE_URL,
    };
  }

  let baseUrl = defaultBaseUrl;
  if (typeof raw.base_url === 'string' && raw.base_url.trim().length > 0) {
    try {
      baseUrl = validateApiBaseUrl(raw.base_url);
    } catch {
      baseUrl = defaultBaseUrl;
    }
  }

  const authToken =
    typeof raw.auth_token === 'string' && raw.auth_token.trim().length > 0
      ? raw.auth_token.trim()
      : DEFAULT_AUTH_TOKEN;

  const apiMode = normalizeApiMode(raw.apiMode ?? raw.api_mode);

  let landingPageUrl = storedWebAppOrigin || DEFAULT_LANDING_PAGE_URL;
  const rawLanding = raw.landingPageUrl ?? raw.landing_page_url;
  if (typeof rawLanding === 'string' && rawLanding.trim().length > 0) {
    try {
      landingPageUrl = validateLandingPageUrl(rawLanding);
    } catch {
      landingPageUrl = storedWebAppOrigin || DEFAULT_LANDING_PAGE_URL;
    }
  }

  let needsPersist = false;
  if (
    storedWebAppOrigin &&
    /^http:\/\/(?:127\.0\.0\.1|localhost):5173$/i.test(landingPageUrl)
  ) {
    landingPageUrl = storedWebAppOrigin;
    needsPersist = true;
  }

  const isPhaseBOrigin =
    /^http:\/\/(?:127\.0\.0\.1|localhost):5174$/i.test(storedWebAppOrigin || '') ||
    /^http:\/\/(?:127\.0\.0\.1|localhost):5174$/i.test(landingPageUrl);

  if (
    isPhaseBOrigin &&
    /^http:\/\/(?:127\.0\.0\.1|localhost):8000$/i.test(baseUrl)
  ) {
    baseUrl = DEFAULT_PHASE_B_API_BASE_URL;
    needsPersist = true;
  }

  const config = {
    base_url: baseUrl,
    auth_token: authToken,
    apiMode,
    landingPageUrl,
  };

  if (needsPersist) {
    try {
      await browser.storage.local.set({ [STORAGE_KEY_API_CONFIG]: config });
    } catch {
      // Best-effort migration persistence
    }
  }

  return config;
}

export async function saveApiConfig(input) {
  const existing = await getApiConfig();
  const validatedBaseUrl = validateApiBaseUrl(
    input?.base_url ?? existing.base_url,
  );
  const authToken =
    typeof input?.auth_token === 'string' && input.auth_token.trim().length > 0
      ? input.auth_token.trim()
      : existing.auth_token || DEFAULT_AUTH_TOKEN;
  const apiMode = normalizeApiMode(
    input?.apiMode ?? input?.api_mode ?? existing.apiMode,
  );
  const validatedLandingUrl = validateLandingPageUrl(
    input?.landingPageUrl ??
      input?.landing_page_url ??
      existing.landingPageUrl ??
      DEFAULT_LANDING_PAGE_URL,
  );

  const config = {
    base_url: validatedBaseUrl,
    auth_token: authToken,
    apiMode,
    landingPageUrl: validatedLandingUrl,
  };

  await browser.storage.local.set({ [STORAGE_KEY_API_CONFIG]: config });
  return config;
}

async function resolveConfig(overrideConfig) {
  if (
    overrideConfig &&
    typeof overrideConfig === 'object' &&
    typeof overrideConfig.base_url === 'string'
  ) {
    const rawLanding =
      overrideConfig.landingPageUrl ?? overrideConfig.landing_page_url;
    let landingPageUrl = DEFAULT_LANDING_PAGE_URL;
    if (typeof rawLanding === 'string' && rawLanding.trim().length > 0) {
      landingPageUrl = validateLandingPageUrl(rawLanding);
    }
    return {
      base_url: validateApiBaseUrl(overrideConfig.base_url),
      auth_token:
        typeof overrideConfig.auth_token === 'string' &&
        overrideConfig.auth_token.trim().length > 0
          ? overrideConfig.auth_token.trim()
          : DEFAULT_AUTH_TOKEN,
      apiMode: normalizeApiMode(
        overrideConfig.apiMode ?? overrideConfig.api_mode,
      ),
      landingPageUrl,
    };
  }
  return getApiConfig();
}

export async function fetchWithTimeout(
  url,
  options = {},
  timeoutMs = DEFAULT_TIMEOUT_MS,
) {
  const controller = new AbortController();
  const timerId = setTimeout(() => {
    controller.abort();
  }, timeoutMs);

  try {
    return await fetch(url, {
      ...options,
      signal: controller.signal,
    });
  } catch (error) {
    if (
      (error instanceof DOMException && error.name === 'AbortError') ||
      (error && typeof error === 'object' && error.name === 'AbortError')
    ) {
      throw new Error(`Request timed out after ${timeoutMs}ms`);
    }
    throw error;
  } finally {
    clearTimeout(timerId);
  }
}

async function readErrorDetail(response) {
  try {
    const body = await response.json();
    if (typeof body?.message === 'string' && body.message.trim().length > 0) {
      return body.message.trim();
    }
    if (typeof body?.detail === 'string' && body.detail.trim().length > 0) {
      return body.detail.trim();
    }
    if (typeof body?.error === 'string' && body.error.trim().length > 0) {
      return body.error.trim();
    }
  } catch {
    // Ignore JSON parsing failure for non-JSON error bodies
  }
  return `HTTP ${response.status} ${response.statusText}`.trim();
}

export async function checkBackendHealth(overrideConfig) {
  try {
    const config = await resolveConfig(overrideConfig);
    if (config.apiMode === 'mock') {
      const mock = createContractMockResponses();
      return {
        ...normalizeHealthResponse(mock.health),
        apiMode: 'mock',
      };
    }

    const response = await fetchWithTimeout(
      `${config.base_url}/health`,
      { method: 'GET' },
      4000,
    );

    if (!response.ok) {
      return {
        reachable: false,
        api_contract_version: '1.0.0',
        capabilities: normalizeHealthResponse(null).capabilities,
        apiMode: 'live',
        error: await readErrorDetail(response),
      };
    }

    const body = await response.json();
    return {
      ...normalizeHealthResponse(body),
      apiMode: 'live',
    };
  } catch (error) {
    return {
      reachable: false,
      api_contract_version: '1.0.0',
      capabilities: normalizeHealthResponse(null).capabilities,
      apiMode: 'live',
      error:
        error instanceof Error ? error.message : 'Backend service unreachable',
    };
  }
}

export async function callMapFields(payload, overrideConfig) {
  const config = await resolveConfig(overrideConfig);
  if (config.apiMode === 'mock') {
    const mock = createContractMockResponses();
    const rawResult = mock.mapFields(payload);
    return {
      mapped_fields: rawResult.mapped_fields
        .map(normalizeMappedField)
        .filter(Boolean),
    };
  }

  const allFields = Array.isArray(payload?.fields) ? payload.fields : [];
  if (allFields.length === 0) {
    return { mapped_fields: [] };
  }

  const batches = [];
  for (let i = 0; i < allFields.length; i += MAX_MAP_FIELDS_BATCH_SIZE) {
    batches.push(allFields.slice(i, i + MAX_MAP_FIELDS_BATCH_SIZE));
  }

  const pageContextPayload =
    payload?.page_context && typeof payload.page_context === 'object'
      ? {
          job_title: String(payload.page_context.job_title || '').slice(0, 160),
          company_name: String(payload.page_context.company_name || '').slice(0, 120),
          job_description_excerpt: String(
            payload.page_context.job_description_excerpt || '',
          ).slice(0, 1200),
        }
      : undefined;

  const profileContextPayload =
    payload?.profile_context && typeof payload.profile_context === 'object'
      ? payload.profile_context
      : undefined;

  const batchPromise = Promise.all(
    batches.map(async (batchFields) => {
      const requestBody = {
        portal_domain: payload.portal_domain,
        fields: batchFields,
        use_learned_qa: payload?.use_learned_qa !== false,
      };
      if (pageContextPayload) {
        requestBody.page_context = pageContextPayload;
      }
      if (profileContextPayload) {
        requestBody.profile_context = profileContextPayload;
      }

      const response = await fetchWithTimeout(
        `${config.base_url}/api/v1/map-fields`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${config.auth_token}`,
          },
          body: JSON.stringify(requestBody),
        },
        15000,
      );

      if (!response.ok) {
        const err = new Error(await readErrorDetail(response));
        err.httpStatus = response.status;
        throw err;
      }

      const body = await response.json();
      const rawList = Array.isArray(body.mapped_fields)
        ? body.mapped_fields
        : [];
      return rawList.map(normalizeMappedField).filter(Boolean);
    }),
  );

  let capTimer = null;
  const timeoutPromise = new Promise((_, reject) => {
    capTimer = setTimeout(() => {
      reject(new Error('Request timed out after 15000ms'));
    }, 15000);
  });

  try {
    const batchResults = await Promise.race([batchPromise, timeoutPromise]);
    const mapped_fields = batchResults.flat();
    return { mapped_fields };
  } finally {
    if (capTimer) {
      clearTimeout(capTimer);
    }
  }
}

export async function callLearnEdits(payload, overrideConfig) {
  const config = await resolveConfig(overrideConfig);
  if (config.apiMode === 'mock') {
    const mock = createContractMockResponses();
    return mock.learnEdits(payload);
  }

  const allEdits = Array.isArray(payload?.edits) ? payload.edits : [];
  if (allEdits.length === 0) {
    return {
      saved_count: 0,
      skipped_sensitive_count: 0,
      updated_profile_fields: [],
    };
  }

  let totalSaved = 0;
  let totalSkipped = 0;
  const updatedProfileFields = new Set();

  for (let i = 0; i < allEdits.length; i += MAX_MAP_FIELDS_BATCH_SIZE) {
    const batchEdits = allEdits.slice(i, i + MAX_MAP_FIELDS_BATCH_SIZE);
    const response = await fetchWithTimeout(
      `${config.base_url}/api/v1/learn-edits`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${config.auth_token}`,
        },
        body: JSON.stringify({
          portal_domain: payload.portal_domain,
          edits: batchEdits,
        }),
      },
      DEFAULT_TIMEOUT_MS,
    );

    if (!response.ok) {
      const err = new Error(await readErrorDetail(response));
      err.httpStatus = response.status;
      throw err;
    }

    const body = await response.json();
    const savedCount =
      typeof body.saved_count === 'number'
        ? body.saved_count
        : typeof body.learned_count === 'number'
          ? body.learned_count
          : batchEdits.length;
    const skippedCount =
      typeof body.skipped_sensitive_count === 'number'
        ? body.skipped_sensitive_count
        : typeof body.skipped_count === 'number'
          ? body.skipped_count
          : 0;

    totalSaved += savedCount;
    totalSkipped += skippedCount;
    if (Array.isArray(body.updated_profile_fields)) {
      for (const f of body.updated_profile_fields) {
        updatedProfileFields.add(f);
      }
    }
  }

  return {
    saved_count: totalSaved,
    skipped_sensitive_count: totalSkipped,
    updated_profile_fields: Array.from(updatedProfileFields),
  };
}

/**
 * Deletes all tenant-scoped learned website Q&A rows on the backend (`DELETE /api/v1/learned-memory`).
 */
export async function callClearLearnedMemory(overrideConfig) {
  const config = await resolveConfig(overrideConfig);
  if (config.apiMode === 'mock') {
    return { ok: true, supported: true, deleted_count: 0, cleared: true };
  }

  const response = await fetchWithTimeout(
    `${config.base_url}/api/v1/learned-memory`,
    {
      method: 'DELETE',
      headers: {
        Authorization: `Bearer ${config.auth_token}`,
      },
    },
    DEFAULT_TIMEOUT_MS,
  );

  if (response.status === 404 || response.status === 501) {
    return { ok: true, supported: false, deleted_count: 0, cleared: false };
  }

  if (!response.ok) {
    throw new Error(await readErrorDetail(response));
  }

  const body = await response.json();
  return {
    ok: true,
    supported: true,
    deleted_count: Number(body?.deleted_count || 0),
    cleared: body?.cleared !== false,
  };
}

export async function callSyncProfile(overrideConfig) {
  const config = await resolveConfig(overrideConfig);
  if (config.apiMode === 'mock') {
    const mock = createContractMockResponses();
    return mock.syncProfile();
  }

  const response = await fetchWithTimeout(
    `${config.base_url}/api/v1/profile/me`,
    {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${config.auth_token}`,
      },
    },
    DEFAULT_TIMEOUT_MS,
  );

  if (!response.ok) {
    throw new Error(await readErrorDetail(response));
  }

  return response.json();
}

export async function callUploadResume(
  docType,
  fileName,
  base64Data,
  overrideConfig,
) {
  const config = await resolveConfig(overrideConfig);
  const bytes = base64ToUint8Array(base64Data);
  validatePdfBytes(bytes);

  if (config.apiMode === 'mock') {
    const mock = createContractMockResponses();
    const synced = mock.syncProfile();
    return {
      candidate_id: synced.candidate_id,
      doc_type: docType,
      parser_engine: 'pypdf',
      profile: synced.profile,
      work_experiences: synced.work_experiences,
      chunks_indexed: synced.chunks_count,
    };
  }

  const safeBytes = new Uint8Array(bytes.byteLength);
  safeBytes.set(bytes);
  const blob = new Blob([safeBytes], { type: 'application/pdf' });

  const formData = new FormData();
  formData.append('file', blob, fileName);
  formData.append('doc_type', docType);

  const response = await fetchWithTimeout(
    `${config.base_url}/api/v1/profile/resume`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${config.auth_token}`,
      },
      body: formData,
    },
    15000,
  );

  if (!response.ok) {
    throw new Error(await readErrorDetail(response));
  }

  return response.json();
}

// --- Additive v1.1 Client Functions (graceful 404/501 fallback on v1.0 servers) ---

/**
 * Exchanges a one-time web dashboard link code (`hl_link_...`) for a backend-verified
 * scoped extension token via `POST /api/v1/auth/extension-link/exchange`.
 */
export async function exchangeExtensionLinkCode(
  config,
  linkCode,
  extensionVersion = '0.1.0',
) {
  const resolved = await resolveConfig(config);

  if (resolved.apiMode === 'mock') {
    try {
      const mock = createContractMockResponses();
      const data = mock.exchangeExtensionLink(linkCode, extensionVersion);
      return {
        ok: true,
        supported: true,
        extension_token: data.extension_token,
        candidate_id: data.candidate_id,
        linked_at: data.linked_at,
      };
    } catch (error) {
      return {
        ok: false,
        supported: true,
        error:
          error instanceof Error
            ? error.message
            : 'Invalid extension link code',
      };
    }
  }

  const response = await fetchWithTimeout(
    `${resolved.base_url}/api/v1/auth/extension-link/exchange`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        link_code: linkCode,
        extension_version: extensionVersion,
      }),
    },
    DEFAULT_TIMEOUT_MS,
  );

  if (response.status === 404 || response.status === 501) {
    return {
      ok: false,
      supported: false,
      error: 'Extension linking is not supported on this v1.0 backend.',
    };
  }

  if (!response.ok) {
    return {
      ok: false,
      supported: true,
      error: await readErrorDetail(response),
    };
  }

  const body = await response.json();
  return {
    ok: true,
    supported: true,
    extension_token: body.extension_token,
    candidate_id: body.candidate_id,
    linked_at: body.linked_at,
  };
}

/**
 * Fetches candidate documents synced via the v1.1 document vault (`GET /api/v1/documents`).
 */
export async function fetchSyncedDocuments(config) {
  const resolved = await resolveConfig(config);

  if (resolved.apiMode === 'mock') {
    const mock = createContractMockResponses();
    return {
      ok: true,
      supported: true,
      documents: normalizeDocumentList(mock.documents),
    };
  }

  const response = await fetchWithTimeout(
    `${resolved.base_url}/api/v1/documents`,
    {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${resolved.auth_token}`,
      },
    },
    DEFAULT_TIMEOUT_MS,
  );

  if (response.status === 404 || response.status === 501) {
    return {
      ok: false,
      supported: false,
      documents: [],
    };
  }

  if (!response.ok) {
    throw new Error(await readErrorDetail(response));
  }

  const body = await response.json();
  return {
    ok: true,
    supported: true,
    documents: normalizeDocumentList(body),
  };
}

/**
 * Fetches user-approved personal facts for per-user autofill retrieval (`GET /api/v1/facts`).
 */
export async function fetchApprovedFacts(config) {
  const resolved = await resolveConfig(config);

  if (resolved.apiMode === 'mock') {
    const mock = createContractMockResponses();
    return {
      ok: true,
      supported: true,
      facts: normalizeApprovedFacts(mock.facts),
    };
  }

  const response = await fetchWithTimeout(
    `${resolved.base_url}/api/v1/facts`,
    {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${resolved.auth_token}`,
      },
    },
    DEFAULT_TIMEOUT_MS,
  );

  if (response.status === 404 || response.status === 501) {
    return {
      ok: false,
      supported: false,
      facts: [],
    };
  }

  if (!response.ok) {
    throw new Error(await readErrorDetail(response));
  }

  const body = await response.json();
  return {
    ok: true,
    supported: true,
    facts: normalizeApprovedFacts(body),
  };
}

function inferVaultMimeType(ext, providedMime) {
  if (typeof providedMime === 'string' && providedMime.trim().length > 0) {
    return providedMime.trim();
  }
  if (ext === '.pdf') {
    return 'application/pdf';
  }
  if (ext === '.docx') {
    return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  }
  return 'text/plain';
}

/**
 * Uploads a document (.pdf, .docx, .txt) to the Document Vault (`POST /api/v1/documents/upload`)
 * using the linked extension Bearer token so extracted facts enter review in the Vault.
 */
export async function uploadVaultDocument(
  overrideConfig,
  {
    file_name,
    mime_type = '',
    doc_category = 'personal_record',
    base64_data,
  } = {},
) {
  const resolved = await resolveConfig(overrideConfig);
  const cleanName = typeof file_name === 'string' ? file_name.trim() : '';
  const dotIdx = cleanName.lastIndexOf('.');
  const ext = dotIdx >= 0 ? cleanName.slice(dotIdx).toLowerCase() : '';

  if (!cleanName || !ALLOWED_VAULT_UPLOAD_EXTENSIONS.has(ext)) {
    throw new Error(
      'Unsupported file type. Allowed formats: .pdf, .docx, .txt.',
    );
  }

  if (typeof base64_data !== 'string' || !base64_data.trim()) {
    throw new Error('Selected file is empty (0 bytes).');
  }

  const bytes = base64ToUint8Array(base64_data);
  if (bytes.byteLength === 0) {
    throw new Error('Selected file is empty (0 bytes).');
  }
  if (bytes.byteLength > MAX_VAULT_UPLOAD_BYTES) {
    throw new Error('File exceeds the 5 MB size limit.');
  }

  if (ext === '.pdf') {
    validatePdfBytes(bytes);
  }

  const category = VALID_VAULT_DOC_CATEGORIES.has(doc_category)
    ? doc_category
    : 'personal_record';

  if (resolved.apiMode === 'mock') {
    const nowId = Date.now();
    return {
      ok: true,
      document: {
        document_id: `doc_mock_${nowId}`,
        filename: cleanName,
        mime_type: inferVaultMimeType(ext, mime_type),
        doc_category: category,
        size_bytes: bytes.byteLength,
        status: 'pending_review',
        uploaded_at: new Date().toISOString(),
        pending_facts_count: 2,
        approved_facts_count: 0,
      },
      pending_facts: [
        {
          fact_id: `fact_mock_${nowId}_1`,
          fact_key: 'document_upload',
          fact_label: 'Uploaded Document',
          fact_value: cleanName,
          approval_status: 'pending_review',
        },
        {
          fact_id: `fact_mock_${nowId}_2`,
          fact_key: 'category',
          fact_label: 'Category',
          fact_value: category,
          approval_status: 'pending_review',
        },
      ],
    };
  }

  const safeBytes = new Uint8Array(bytes.byteLength);
  safeBytes.set(bytes);
  const blob = new Blob([safeBytes], {
    type: inferVaultMimeType(ext, mime_type),
  });

  const formData = new FormData();
  formData.append('file', blob, cleanName);
  formData.append('doc_category', category);

  const response = await fetchWithTimeout(
    `${resolved.base_url}/api/v1/documents/upload`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${resolved.auth_token}`,
      },
      body: formData,
    },
    20000,
  );

  if (!response.ok) {
    const err = new Error(await readErrorDetail(response));
    err.httpStatus = response.status;
    throw err;
  }

  const body = await response.json();
  return {
    ok: true,
    document: body.document || null,
    pending_facts: Array.isArray(body.pending_facts) ? body.pending_facts : [],
  };
}

/**
 * Downloads raw bytes for a tenant-owned Vault document (`GET /api/v1/documents/{document_id}/download`).
 */
export async function downloadVaultDocument(overrideConfig, documentId) {
  const resolved = await resolveConfig(overrideConfig);
  const cleanId = typeof documentId === 'string' ? documentId.trim() : '';
  if (!cleanId) {
    return { ok: false, status: 400, error: 'Missing document_id' };
  }

  if (resolved.apiMode === 'mock') {
    return { ok: false, status: 404, error: 'Vault binary download unavailable in mock mode' };
  }

  const response = await fetchWithTimeout(
    `${resolved.base_url}/api/v1/documents/${encodeURIComponent(cleanId)}/download`,
    {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${resolved.auth_token}`,
      },
    },
    20000,
  );

  if (!response.ok) {
    return {
      ok: false,
      status: response.status,
      error: await readErrorDetail(response),
    };
  }

  const arrayBuffer = await response.arrayBuffer();
  if (
    arrayBuffer.byteLength === 0 ||
    arrayBuffer.byteLength > MAX_VAULT_UPLOAD_BYTES
  ) {
    return {
      ok: false,
      status: 422,
      error: 'Downloaded document is empty or exceeds the 5 MB limit.',
    };
  }

  const rawContentType = response.headers.get('content-type') || '';
  const mimeType = rawContentType.split(';')[0].trim() || 'application/octet-stream';
  const headerFileName = (response.headers.get('x-document-filename') || '').trim();

  return {
    ok: true,
    status: response.status,
    base64_data: uint8ArrayToBase64(new Uint8Array(arrayBuffer)),
    mime_type: mimeType,
    file_name: headerFileName || null,
    size_bytes: arrayBuffer.byteLength,
  };
}

// Descriptive aliases for ergonomic imports while preserving exact v1.0 names
export const syncProfileFromBackend = callSyncProfile;
export const uploadResumeToBackend = callUploadResume;
export const mapFieldsViaBackend = callMapFields;
export const learnEditsViaBackend = callLearnEdits;
