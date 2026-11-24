import {
  createContractMockResponses,
  normalizeApprovedFacts,
  normalizeDocumentList,
  normalizeHealthResponse,
  normalizeMappedField,
} from './contractAdapter';
import { base64ToUint8Array, validatePdfBytes } from './documentStore';

export const STORAGE_KEY_API_CONFIG = 'hireloop_api_config';
export const STORAGE_KEY_QUEUED_EDITS = 'hireloop_queued_edits';
export const DEFAULT_LANDING_PAGE_URL = 'http://127.0.0.1:5173';

const DEFAULT_AUTH_TOKEN = 'dev-token-cand_01_aarav';
const DEFAULT_API_MODE = 'live';
const DEFAULT_TIMEOUT_MS = 8000;

function getEnvDefaultBaseUrl() {
  const configured = import.meta.env.VITE_API_BASE_URL;
  const raw =
    typeof configured === 'string' && configured.trim().length > 0
      ? configured.trim()
      : 'http://127.0.0.1:8000';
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
  const stored = await browser.storage.local.get(STORAGE_KEY_API_CONFIG);
  const raw = stored[STORAGE_KEY_API_CONFIG];

  if (typeof raw !== 'object' || raw === null) {
    return {
      base_url: defaultBaseUrl,
      auth_token: DEFAULT_AUTH_TOKEN,
      apiMode: DEFAULT_API_MODE,
      landingPageUrl: DEFAULT_LANDING_PAGE_URL,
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

  let landingPageUrl = DEFAULT_LANDING_PAGE_URL;
  const rawLanding = raw.landingPageUrl ?? raw.landing_page_url;
  if (typeof rawLanding === 'string' && rawLanding.trim().length > 0) {
    try {
      landingPageUrl = validateLandingPageUrl(rawLanding);
    } catch {
      landingPageUrl = DEFAULT_LANDING_PAGE_URL;
    }
  }

  return {
    base_url: baseUrl,
    auth_token: authToken,
    apiMode,
    landingPageUrl,
  };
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
    if (error instanceof DOMException && error.name === 'AbortError') {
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

  const response = await fetchWithTimeout(
    `${config.base_url}/api/v1/map-fields`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${config.auth_token}`,
      },
      body: JSON.stringify(payload),
    },
    12000,
  );

  if (!response.ok) {
    throw new Error(await readErrorDetail(response));
  }

  const body = await response.json();
  const rawList = Array.isArray(body.mapped_fields) ? body.mapped_fields : [];
  const mapped_fields = rawList.map(normalizeMappedField).filter(Boolean);

  return { mapped_fields };
}

export async function callLearnEdits(payload, overrideConfig) {
  const config = await resolveConfig(overrideConfig);
  if (config.apiMode === 'mock') {
    const mock = createContractMockResponses();
    return mock.learnEdits(payload);
  }

  const response = await fetchWithTimeout(
    `${config.base_url}/api/v1/learn-edits`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${config.auth_token}`,
      },
      body: JSON.stringify(payload),
    },
    DEFAULT_TIMEOUT_MS,
  );

  if (!response.ok) {
    throw new Error(await readErrorDetail(response));
  }

  const body = await response.json();
  const savedCount =
    typeof body.saved_count === 'number'
      ? body.saved_count
      : typeof body.learned_count === 'number'
        ? body.learned_count
        : payload.edits.length;
  const skippedCount =
    typeof body.skipped_sensitive_count === 'number'
      ? body.skipped_sensitive_count
      : typeof body.skipped_count === 'number'
        ? body.skipped_count
        : 0;

  return {
    saved_count: savedCount,
    skipped_sensitive_count: skippedCount,
    updated_profile_fields: Array.isArray(body.updated_profile_fields)
      ? body.updated_profile_fields
      : [],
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

// Descriptive aliases for ergonomic imports while preserving exact v1.0 names
export const syncProfileFromBackend = callSyncProfile;
export const uploadResumeToBackend = callUploadResume;
export const mapFieldsViaBackend = callMapFields;
export const learnEditsViaBackend = callLearnEdits;
