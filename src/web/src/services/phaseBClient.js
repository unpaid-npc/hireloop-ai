export const DEFAULT_PHASE_B_GATEWAY_URL = 'http://127.0.0.1:8002';
export const DEFAULT_PHASE_B_DEV_TOKEN = 'dev-token-cand_01_aarav';

export const APPLICATION_STATUSES = Object.freeze([
  'saved',
  'applied',
  'interview',
  'offer',
  'rejected',
  'withdrawn',
]);

export class PhaseBApiError extends Error {
  constructor(status, errorCode, message, details = null, retryable = false) {
    super(message);
    this.name = 'PhaseBApiError';
    this.status = status;
    this.errorCode = errorCode;
    this.details = details;
    this.retryable = retryable;
  }
}

export function getDefaultPhaseBGatewayUrl() {
  try {
    const envUrl =
      typeof import.meta !== 'undefined' &&
      import.meta.env &&
      typeof import.meta.env.VITE_PHASE_B_API_URL === 'string'
        ? import.meta.env.VITE_PHASE_B_API_URL.trim()
        : '';
    return envUrl ? validatePhaseBGatewayUrl(envUrl) : DEFAULT_PHASE_B_GATEWAY_URL;
  } catch {
    return DEFAULT_PHASE_B_GATEWAY_URL;
  }
}

/**
 * Enforces Gateway Isolation: browser clients MUST call FastAPI (:8002 / https)
 * and NEVER call the internal Career Engine microservice (:8001) directly.
 */
export function validatePhaseBGatewayUrl(rawUrl) {
  const trimmed = typeof rawUrl === 'string' ? rawUrl.trim() : '';
  if (!trimmed) {
    throw new Error('Phase B Gateway URL cannot be empty.');
  }

  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('Invalid Phase B Gateway URL format.');
  }

  const isHttps = parsed.protocol === 'https:';
  const isLocalHttp =
    parsed.protocol === 'http:' &&
    (parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost');

  if (!isHttps && !isLocalHttp) {
    throw new Error(
      'Phase B Gateway URL must use https:// or http://127.0.0.1 / http://localhost.',
    );
  }

  if (parsed.port === '8001') {
    throw new Error(
      'Direct calls to the internal Career Engine (:8001) are prohibited. Route through FastAPI (:8002).',
    );
  }

  const normalizedPath = parsed.pathname.replace(/\/+$/, '');
  return `${parsed.origin}${normalizedPath}`.replace(/\/+$/, '');
}

function buildHeaders(authToken, hasJsonBody) {
  const token =
    typeof authToken === 'string' && authToken.trim().length > 0
      ? authToken.trim()
      : DEFAULT_PHASE_B_DEV_TOKEN;
  const headers = {
    Authorization: `Bearer ${token}`,
    Accept: 'application/json',
  };
  if (hasJsonBody) {
    headers['Content-Type'] = 'application/json; charset=utf-8';
  }
  return headers;
}

function parseErrorPayload(status, parsed) {
  const detail =
    parsed && typeof parsed === 'object' && parsed.detail !== undefined
      ? parsed.detail
      : parsed;

  if (detail && typeof detail === 'object') {
    return {
      errorCode: String(detail.error_code || detail.code || `HTTP_${status}`),
      message: String(detail.message || `Request failed with HTTP ${status}.`),
      details:
        detail.details && typeof detail.details === 'object'
          ? detail.details
          : null,
      retryable: Boolean(detail.retryable),
    };
  }

  if (typeof detail === 'string' && detail.trim()) {
    return {
      errorCode: `HTTP_${status}`,
      message: detail.trim(),
      details: null,
      retryable: status >= 500 || status === 429,
    };
  }

  return {
    errorCode: `HTTP_${status}`,
    message: `FastAPI Gateway returned HTTP ${status}.`,
    details: null,
    retryable: status >= 500 || status === 429,
  };
}

async function phaseBRequest(
  path,
  {
    method = 'GET',
    body = undefined,
    baseUrl = getDefaultPhaseBGatewayUrl(),
    authToken = DEFAULT_PHASE_B_DEV_TOKEN,
    fetchImpl = globalThis.fetch,
  } = {},
) {
  const validatedBase = validatePhaseBGatewayUrl(baseUrl);
  const url = `${validatedBase}${path}`;
  const hasBody = body !== undefined;

  let response;
  try {
    response = await fetchImpl(url, {
      method,
      headers: buildHeaders(authToken, hasBody),
      body: hasBody ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new PhaseBApiError(
      503,
      'GATEWAY_OFFLINE',
      `Could not reach FastAPI Gateway at ${validatedBase}. Start Phase B backend (:8002) and retry.`,
      null,
      true,
    );
  }

  let parsed = null;
  try {
    parsed = await response.json();
  } catch {
    parsed = null;
  }

  if (!response.ok) {
    const err = parseErrorPayload(response.status, parsed);
    throw new PhaseBApiError(
      response.status,
      err.errorCode,
      err.message,
      err.details,
      err.retryable,
    );
  }

  return parsed;
}

export async function checkPhaseBHealth({
  probe = 'fast',
  baseUrl,
  authToken,
  fetchImpl,
} = {}) {
  const safeProbe = probe === 'deep' ? 'deep' : 'fast';
  return phaseBRequest(`/api/v1/phase-b/health?probe=${safeProbe}`, {
    method: 'GET',
    baseUrl,
    authToken,
    fetchImpl,
  });
}

export async function scanPhaseBJobs(payload, opts = {}) {
  return phaseBRequest('/api/v1/phase-b/jobs/scan', {
    method: 'POST',
    body: payload,
    ...opts,
  });
}

export async function evaluatePhaseBJob(payload, opts = {}) {
  return phaseBRequest('/api/v1/phase-b/jobs/evaluate', {
    method: 'POST',
    body: payload,
    ...opts,
  });
}

export async function tailorPhaseBResume(payload, opts = {}) {
  if (
    payload &&
    typeof payload === 'object' &&
    ('skip_fact_check' in payload ||
      (payload.render_options &&
        typeof payload.render_options === 'object' &&
        'skip_fact_check' in payload.render_options))
  ) {
    throw new PhaseBApiError(
      400,
      'VALIDATION_ERROR',
      'skip_fact_check is prohibited; anti-fabrication verification is mandatory.',
      null,
      false,
    );
  }

  return phaseBRequest('/api/v1/phase-b/resumes/tailor', {
    method: 'POST',
    body: payload,
    ...opts,
  });
}

export async function listPhaseBApplications({
  status = '',
  baseUrl,
  authToken,
  fetchImpl,
} = {}) {
  const query =
    typeof status === 'string' && APPLICATION_STATUSES.includes(status)
      ? `?status=${encodeURIComponent(status)}`
      : '';
  return phaseBRequest(`/api/v1/phase-b/applications${query}`, {
    method: 'GET',
    baseUrl,
    authToken,
    fetchImpl,
  });
}

export async function upsertPhaseBApplication(payload, opts = {}) {
  return phaseBRequest('/api/v1/phase-b/applications', {
    method: 'POST',
    body: payload,
    ...opts,
  });
}

export async function updatePhaseBApplication(applicationId, payload, opts = {}) {
  return phaseBRequest(
    `/api/v1/phase-b/applications/${encodeURIComponent(String(applicationId))}`,
    {
      method: 'PATCH',
      body: payload,
      ...opts,
    },
  );
}

export async function deletePhaseBApplication(applicationId, opts = {}) {
  return phaseBRequest(
    `/api/v1/phase-b/applications/${encodeURIComponent(String(applicationId))}`,
    {
      method: 'DELETE',
      ...opts,
    },
  );
}

export async function runPhaseBJobMatch(payload, opts = {}) {
  return phaseBRequest('/api/v1/phase-b/match/run', {
    method: 'POST',
    body: payload,
    ...opts,
  });
}

export async function listPhaseBMatchProviders({
  baseUrl,
  authToken,
  fetchImpl,
} = {}) {
  return phaseBRequest('/api/v1/phase-b/match/providers', {
    method: 'GET',
    baseUrl,
    authToken,
    fetchImpl,
  });
}

export async function searchPhaseBJobsBroad(payload, opts = {}) {
  return phaseBRequest('/api/v1/phase-b/match/search', {
    method: 'POST',
    body: payload ?? {},
    ...opts,
  });
}

export async function exportPhaseBMatchesXlsx(
  payload,
  {
    baseUrl = getDefaultPhaseBGatewayUrl(),
    authToken = DEFAULT_PHASE_B_DEV_TOKEN,
    fetchImpl = globalThis.fetch,
  } = {},
) {
  const validatedBase = validatePhaseBGatewayUrl(baseUrl);
  const url = `${validatedBase}/api/v1/phase-b/match/export.xlsx`;
  const headers = {
    ...buildHeaders(authToken, true),
    Accept:
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet, application/json',
  };

  let response;
  try {
    response = await fetchImpl(url, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload ?? {}),
    });
  } catch {
    throw new PhaseBApiError(
      503,
      'GATEWAY_OFFLINE',
      `Could not reach FastAPI Gateway at ${validatedBase}. Start Phase B backend (:8002) and retry.`,
      null,
      true,
    );
  }

  if (!response.ok) {
    let parsed = null;
    try {
      parsed = await response.json();
    } catch {
      parsed = null;
    }
    const err = parseErrorPayload(response.status, parsed);
    throw new PhaseBApiError(
      response.status,
      err.errorCode,
      err.message,
      err.details,
      err.retryable,
    );
  }

  return response.blob();
}

export async function generatePhaseBDrafts(payload, opts = {}) {
  return phaseBRequest('/api/v1/phase-b/drafts/generate', {
    method: 'POST',
    body: payload ?? {},
    ...opts,
  });
}

export async function exportPhaseBDraftDocx(
  payload,
  {
    baseUrl = getDefaultPhaseBGatewayUrl(),
    authToken = DEFAULT_PHASE_B_DEV_TOKEN,
    fetchImpl = globalThis.fetch,
  } = {},
) {
  const validatedBase = validatePhaseBGatewayUrl(baseUrl);
  const url = `${validatedBase}/api/v1/phase-b/drafts/export.docx`;
  const headers = {
    ...buildHeaders(authToken, true),
    Accept:
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document, application/json',
  };

  let response;
  try {
    response = await fetchImpl(url, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload ?? {}),
    });
  } catch {
    throw new PhaseBApiError(
      503,
      'GATEWAY_OFFLINE',
      `Could not reach FastAPI Gateway at ${validatedBase}. Start Phase B backend (:8002) and retry.`,
      null,
      true,
    );
  }

  if (!response.ok) {
    let parsed = null;
    try {
      parsed = await response.json();
    } catch {
      parsed = null;
    }
    const err = parseErrorPayload(response.status, parsed);
    throw new PhaseBApiError(
      response.status,
      err.errorCode,
      err.message,
      err.details,
      err.retryable,
    );
  }

  return response.blob();
}

export async function importPhaseBLinkedInJobs(payload, opts = {}) {
  return phaseBRequest('/api/v1/phase-b/match/import-linkedin', {
    method: 'POST',
    body: payload ?? {},
    ...opts,
  });
}

export function decodeBase64ToBlob(base64String, mimeType = 'application/pdf') {
  const clean = String(base64String || '').replace(/\s+/g, '');
  const binary = globalThis.atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mimeType });
}