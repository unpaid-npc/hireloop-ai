const DEFAULT_PHASE_B_TIMEOUT_MS = 20000;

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
      'Direct calls to the internal Career Engine (:8001) are prohibited. Route through FastAPI.',
    );
  }

  const normalizedPath = parsed.pathname.replace(/\/+$/, '');
  return `${parsed.origin}${normalizedPath}`.replace(/\/+$/, '');
}

function buildAuthHeaders(authToken, hasBody) {
  const token =
    typeof authToken === 'string' && authToken.trim().length > 0
      ? authToken.trim()
      : 'dev-token-cand_01_aarav';
  const headers = {
    Authorization: `Bearer ${token}`,
    Accept: 'application/json',
  };
  if (hasBody) {
    headers['Content-Type'] = 'application/json; charset=utf-8';
  }
  return headers;
}

function parseGatewayError(status, parsed) {
  const detail =
    parsed && typeof parsed === 'object' && parsed.detail !== undefined
      ? parsed.detail
      : parsed;

  if (detail && typeof detail === 'object') {
    return {
      status,
      error_code: String(detail.error_code || detail.code || `HTTP_${status}`),
      error: String(detail.message || `FastAPI Gateway returned HTTP ${status}.`),
      details:
        detail.details && typeof detail.details === 'object'
          ? detail.details
          : null,
      retryable: Boolean(detail.retryable),
    };
  }

  return {
    status,
    error_code: `HTTP_${status}`,
    error:
      typeof detail === 'string' && detail.trim()
        ? detail.trim()
        : `FastAPI Gateway returned HTTP ${status}.`,
    details: null,
    retryable: status >= 500 || status === 429,
  };
}

async function phaseBFetchJson(
  config,
  path,
  {
    method = 'GET',
    body = undefined,
    timeoutMs = DEFAULT_PHASE_B_TIMEOUT_MS,
    fetchImpl = globalThis.fetch,
  } = {},
) {
  const baseUrl = validatePhaseBGatewayUrl(config?.base_url);
  const url = `${baseUrl}${path}`;
  const hasBody = body !== undefined;

  const controller =
    typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller
    ? setTimeout(() => controller.abort(), timeoutMs)
    : null;

  let response;
  try {
    response = await fetchImpl(url, {
      method,
      headers: buildAuthHeaders(config?.auth_token, hasBody),
      body: hasBody ? JSON.stringify(body) : undefined,
      signal: controller ? controller.signal : undefined,
    });
  } catch {
    return {
      ok: false,
      status: 503,
      error_code: 'GATEWAY_OFFLINE',
      error: `FastAPI Gateway unreachable at ${baseUrl}. Start Phase B backend (:8002).`,
      details: null,
      retryable: true,
    };
  } finally {
    if (timer) {
      clearTimeout(timer);
    }
  }

  let parsed = null;
  try {
    parsed = await response.json();
  } catch {
    parsed = null;
  }

  if (!response.ok) {
    return {
      ok: false,
      ...parseGatewayError(response.status, parsed),
    };
  }

  return {
    ok: true,
    status: response.status,
    data: parsed,
  };
}

export async function checkPhaseBHealth(
  config,
  probe = 'fast',
  opts = {},
) {
  const safeProbe = probe === 'deep' ? 'deep' : 'fast';
  const res = await phaseBFetchJson(
    config,
    `/api/v1/phase-b/health?probe=${safeProbe}`,
    {
      method: 'GET',
      timeoutMs: safeProbe === 'deep' ? 20000 : 6000,
      ...opts,
    },
  );
  if (!res.ok) {
    return {
      available: false,
      status: 'offline',
      error_code: res.error_code,
      message: res.error,
      providers_count: null,
    };
  }
  return {
    available: Boolean(res.data?.available),
    status: String(res.data?.status || 'unavailable'),
    error_code: res.data?.error_code || null,
    message: res.data?.message || null,
    providers_count: res.data?.checks?.providers?.loaded_count ?? null,
  };
}

export async function callPhaseBUpsertApplication(config, payload, opts = {}) {
  return phaseBFetchJson(config, '/api/v1/phase-b/applications', {
    method: 'POST',
    body: payload,
    ...opts,
  });
}

export async function callPhaseBListApplications(
  config,
  statusFilter = '',
  opts = {},
) {
  const query = statusFilter
    ? `?status=${encodeURIComponent(String(statusFilter))}`
    : '';
  return phaseBFetchJson(config, `/api/v1/phase-b/applications${query}`, {
    method: 'GET',
    ...opts,
  });
}

export async function callPhaseBTailorResume(config, payload, opts = {}) {
  if (
    payload &&
    typeof payload === 'object' &&
    ('skip_fact_check' in payload ||
      (payload.render_options &&
        typeof payload.render_options === 'object' &&
        'skip_fact_check' in payload.render_options))
  ) {
    return {
      ok: false,
      status: 400,
      error_code: 'VALIDATION_ERROR',
      error:
        'skip_fact_check is prohibited; anti-fabrication verification is mandatory.',
      details: null,
      retryable: false,
    };
  }

  return phaseBFetchJson(config, '/api/v1/phase-b/resumes/tailor', {
    method: 'POST',
    body: payload,
    timeoutMs: 60000,
    ...opts,
  });
}