import { base64ToUint8Array, validatePdfBytes } from './documentStore';

export const STORAGE_KEY_API_CONFIG = 'hireloop_api_config';
export const STORAGE_KEY_QUEUED_EDITS = 'hireloop_queued_edits';

const DEFAULT_AUTH_TOKEN = 'dev-token-cand_01_aarav';
const DEFAULT_TIMEOUT_MS = 8000;

function getEnvDefaultBaseUrl() {
  const configured = import.meta.env.VITE_API_BASE_URL;
  const raw =
    typeof configured === 'string' && configured.trim().length > 0
      ? configured.trim()
      : 'http://127.0.0.1:8000';
  return raw.replace(/\/+$/, '');
}

/**
 * Strictly allows only http://127.0.0.1*, http://localhost*, or https://*
 * to prevent javascript:, file:, or insecure remote URL injection.
 * @param {string} rawUrl
 * @returns {string}
 */
export function validateApiBaseUrl(rawUrl) {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    throw new Error('API Base URL cannot be empty.');
  }

  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('Invalid API Base URL format.');
  }

  const isHttps = parsed.protocol === 'https:';
  const isLocalHttp =
    parsed.protocol === 'http:' &&
    (parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost');

  if (!isHttps && !isLocalHttp) {
    throw new Error(
      'API Base URL must use https:// or http://127.0.0.1 / http://localhost.',
    );
  }

  const normalizedPath = parsed.pathname.replace(/\/+$/, '');
  return `${parsed.origin}${normalizedPath}`.replace(/\/+$/, '');
}

export async function getApiConfig() {
  const defaultBaseUrl = getEnvDefaultBaseUrl();
  const stored = await browser.storage.local.get(STORAGE_KEY_API_CONFIG);
  const raw = stored[STORAGE_KEY_API_CONFIG];

  if (typeof raw !== 'object' || raw === null) {
    return {
      base_url: defaultBaseUrl,
      auth_token: DEFAULT_AUTH_TOKEN,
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

  return {
    base_url: baseUrl,
    auth_token: authToken,
  };
}

export async function saveApiConfig(input) {
  const validatedBaseUrl = validateApiBaseUrl(input.base_url);
  const authToken = input.auth_token.trim() || DEFAULT_AUTH_TOKEN;

  const config = {
    base_url: validatedBaseUrl,
    auth_token: authToken,
  };

  await browser.storage.local.set({ [STORAGE_KEY_API_CONFIG]: config });
  return config;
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

export async function checkBackendHealth() {
  try {
    const config = await getApiConfig();
    const response = await fetchWithTimeout(
      `${config.base_url}/health`,
      { method: 'GET' },
      4000,
    );

    if (!response.ok) {
      return {
        reachable: false,
        error: await readErrorDetail(response),
      };
    }

    const body = await response.json();
    return {
      reachable: true,
      status: typeof body.status === 'string' ? body.status : 'ok',
      postgres:
        typeof body.postgres === 'boolean' ? body.postgres : undefined,
      redis: typeof body.redis === 'boolean' ? body.redis : undefined,
      llm_provider:
        typeof body.llm_provider === 'string' ? body.llm_provider : undefined,
    };
  } catch (error) {
    return {
      reachable: false,
      error:
        error instanceof Error ? error.message : 'Backend service unreachable',
    };
  }
}

function isValidAction(value) {
  return (
    value === 'AUTO_FILL' ||
    value === 'GHOST_TEXT' ||
    value === 'NEEDS_USER_INPUT'
  );
}

export async function callMapFields(payload) {
  const config = await getApiConfig();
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

  const mapped_fields = [];
  for (const item of rawList) {
    if (typeof item !== 'object' || item === null) {
      continue;
    }
    if (typeof item.field_uid !== 'string') {
      continue;
    }

    const action = isValidAction(item.action)
      ? item.action
      : 'NEEDS_USER_INPUT';
    const confidence =
      typeof item.confidence_score === 'number' &&
      Number.isFinite(item.confidence_score)
        ? item.confidence_score
        : 0;

    mapped_fields.push({
      field_uid: item.field_uid,
      proposed_value:
        typeof item.proposed_value === 'string' ? item.proposed_value : null,
      confidence_score: confidence,
      action,
      tier_used:
        typeof item.tier_used === 'string' ? item.tier_used : undefined,
      supporting_evidence_id:
        typeof item.supporting_evidence_id === 'string' ||
        item.supporting_evidence_id === null
          ? item.supporting_evidence_id
          : undefined,
    });
  }

  return { mapped_fields };
}

export async function callLearnEdits(payload) {
  const config = await getApiConfig();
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
  };
}

export async function callSyncProfile() {
  const config = await getApiConfig();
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

export async function callUploadResume(docType, fileName, base64Data) {
  const config = await getApiConfig();
  const bytes = base64ToUint8Array(base64Data);
  validatePdfBytes(bytes);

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
