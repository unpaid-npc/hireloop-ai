export const DEFAULT_API_BASE_URL = 'http://127.0.0.1:8000';
export const DEFAULT_API_MODE = 'mock';

const STORAGE_KEY_API_MODE = 'hireloop_web_api_mode';
const STORAGE_KEY_API_BASE_URL = 'hireloop_web_api_base_url';
const SESSION_KEY_AUTH = 'hireloop_web_auth_session';

const OTP_EXPIRY_SECONDS = 600;
const RESEND_COOLDOWN_SECONDS = 30;
const MAX_OTP_ATTEMPTS = 5;
const REQUEST_TIMEOUT_MS = 8000;

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const OTP_SIX_DIGIT_REGEX = /^[0-9]{6}$/;

const MOCK_OTP_SEQUENCE = [
  '482910',
  '739104',
  '615829',
  '294716',
  '851302',
];

/**
 * Structured API error aligned with OpenAPI v1.1 `ErrorResponse` (`code`, `message`, `details`).
 */
export class ApiError extends Error {
  constructor(status, code, message, details = null) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

function getSafeStorage(kind) {
  try {
    if (typeof window === 'undefined') {
      return null;
    }
    return kind === 'session' ? window.sessionStorage : window.localStorage;
  } catch {
    return null;
  }
}

function getEnvVar(key) {
  try {
    if (typeof import.meta !== 'undefined' && import.meta.env) {
      const value = import.meta.env[key];
      return typeof value === 'string' ? value.trim() : '';
    }
  } catch {
    // Ignore outside Vite runtime
  }
  return '';
}

function normalizeMode(raw) {
  return raw === 'live' ? 'live' : 'mock';
}

function normalizeBaseUrl(raw) {
  const cleaned = typeof raw === 'string' ? raw.trim() : '';
  if (!cleaned) {
    return DEFAULT_API_BASE_URL;
  }
  try {
    const parsed = new URL(cleaned);
    if (
      parsed.protocol === 'https:' ||
      (parsed.protocol === 'http:' &&
        (parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost'))
    ) {
      return `${parsed.origin}${parsed.pathname}`.replace(/\/+$/, '');
    }
  } catch {
    // Fall back to default local backend URL
  }
  return DEFAULT_API_BASE_URL;
}

/**
 * Resolves effective API mode (`mock` | `live`) and base URL, honoring user-selected
 * localStorage overrides over Vite build-time env defaults.
 */
export function getApiConfig() {
  const local = getSafeStorage('local');
  const envMode = getEnvVar('VITE_API_MODE');
  const envBaseUrl = getEnvVar('VITE_API_BASE_URL');

  const storedMode = local?.getItem(STORAGE_KEY_API_MODE);
  const storedBaseUrl = local?.getItem(STORAGE_KEY_API_BASE_URL);

  const apiMode = normalizeMode(storedMode || envMode || DEFAULT_API_MODE);
  const apiBaseUrl = normalizeBaseUrl(
    storedBaseUrl || envBaseUrl || DEFAULT_API_BASE_URL,
  );

  return { apiMode, apiBaseUrl };
}

export function setApiModeOverride(mode) {
  const normalized = normalizeMode(mode);
  const local = getSafeStorage('local');
  local?.setItem(STORAGE_KEY_API_MODE, normalized);
  return getApiConfig();
}

export function setApiBaseUrlOverride(rawUrl) {
  const normalized = normalizeBaseUrl(rawUrl);
  const local = getSafeStorage('local');
  local?.setItem(STORAGE_KEY_API_BASE_URL, normalized);
  return getApiConfig();
}

/**
 * Reads authenticated session metadata from sessionStorage (never hardcoded credentials).
 */
export function readStoredSession() {
  const session = getSafeStorage('session');
  if (!session) {
    return null;
  }
  try {
    const raw = session.getItem(SESSION_KEY_AUTH);
    if (!raw) {
      return null;
    }
    const parsed = JSON.parse(raw);
    if (
      parsed &&
      typeof parsed.access_token === 'string' &&
      parsed.access_token.length > 0 &&
      parsed.user &&
      typeof parsed.user.email === 'string'
    ) {
      return parsed;
    }
  } catch {
    // Ignore corrupt sessionStorage entries
  }
  return null;
}

export function writeStoredSession(sessionPayload) {
  const session = getSafeStorage('session');
  if (!session || !sessionPayload) {
    return;
  }
  session.setItem(SESSION_KEY_AUTH, JSON.stringify(sessionPayload));
}

export function clearStoredSession() {
  const session = getSafeStorage('session');
  session?.removeItem(SESSION_KEY_AUTH);
}

/**
 * Evaluates password policy: minimum 10 characters, at least one letter and one number.
 */
export function validatePasswordStrength(password) {
  const value = typeof password === 'string' ? password : '';
  const hasMinLength = value.length >= 10;
  const hasLetter = /[A-Za-z]/.test(value);
  const hasNumber = /[0-9]/.test(value);
  const withinMaxLength = value.length <= 128;

  return {
    hasMinLength,
    hasLetter,
    hasNumber,
    withinMaxLength,
    isValid: hasMinLength && hasLetter && hasNumber && withinMaxLength,
  };
}

// --- Deterministic Offline Contract Mock v1.1 Runtime ---

function createInitialMockState() {
  return {
    accountsByEmail: new Map(),
    revokedTokens: new Set(),
    otpCounter: 0,
    sessionCounter: 0,
    providers: {
      smtp_otp: true,
      smtp_dev_console_fallback: true,
      google_oauth: false,
      github_oauth: false,
    },
  };
}

let mockState = createInitialMockState();

export function resetMockAuthState() {
  mockState = createInitialMockState();
}

function nextMockOtp() {
  const code = MOCK_OTP_SEQUENCE[mockState.otpCounter % MOCK_OTP_SEQUENCE.length];
  mockState.otpCounter += 1;
  return code;
}

function buildMockDevOtpNotice(otpCode) {
  return `Local Dev Mock Mode — simulated SMTP console OTP: ${otpCode}; in production, OTP is delivered strictly via SMTP and never returned in HTTP responses.`;
}

function buildMockSessionForRecord(record) {
  mockState.sessionCounter += 1;
  const token = `mock_v1_1_token_${record.candidate_id}_${mockState.sessionCounter}`;
  return {
    access_token: token,
    token_type: 'bearer',
    expires_in_seconds: 3600,
    user: {
      candidate_id: record.candidate_id,
      email: record.email,
      full_name: record.full_name,
      email_verified: true,
    },
  };
}

function normalizeEmail(rawEmail) {
  return typeof rawEmail === 'string' ? rawEmail.trim().toLowerCase() : '';
}

function resolveRuntimeOptions(options = {}) {
  const current = getApiConfig();
  return {
    apiMode: options.apiMode ? normalizeMode(options.apiMode) : current.apiMode,
    apiBaseUrl: options.apiBaseUrl
      ? normalizeBaseUrl(options.apiBaseUrl)
      : current.apiBaseUrl,
    nowMs: typeof options.nowMs === 'number' ? options.nowMs : Date.now(),
  };
}

async function requestLiveJson(baseUrl, path, init = {}) {
  const controller = new AbortController();
  const timerId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const response = await fetch(`${baseUrl}${path}`, {
      ...init,
      signal: controller.signal,
    });

    let body = null;
    try {
      body = await response.json();
    } catch {
      body = null;
    }

    if (!response.ok) {
      const code =
        typeof body?.code === 'string'
          ? body.code
          : response.status === 429
            ? 'rate_limit_exceeded'
            : response.status === 503
              ? 'provider_not_configured'
              : `http_${response.status}`;
      const message =
        typeof body?.message === 'string'
          ? body.message
          : typeof body?.detail === 'string'
            ? body.detail
            : `Request failed with HTTP ${response.status}`;
      throw new ApiError(response.status, code, message, body?.details ?? null);
    }

    return body;
  } catch (error) {
    if (error instanceof ApiError) {
      throw error;
    }
    if (error instanceof DOMException && error.name === 'AbortError') {
      throw new ApiError(
        504,
        'request_timeout',
        'Backend did not respond in time. Start local FastAPI or switch to Contract Mock v1.1.',
      );
    }
    throw new ApiError(
      0,
      'backend_unreachable',
      'Backend offline — start local FastAPI (http://127.0.0.1:8000) or switch to Contract Mock v1.1.',
    );
  } finally {
    clearTimeout(timerId);
  }
}

/**
 * GET /api/v1/auth/providers
 * Gracefully degrades on v1.0/offline backends without claiming unconfigured providers are live.
 */
export async function getAuthProviders(options = {}) {
  const { apiMode, apiBaseUrl } = resolveRuntimeOptions(options);

  if (apiMode === 'mock') {
    return {
      ...mockState.providers,
      backend_reachable: true,
      supported: true,
      api_mode: 'mock',
      api_base_url: apiBaseUrl,
    };
  }

  try {
    const body = await requestLiveJson(apiBaseUrl, '/api/v1/auth/providers', {
      method: 'GET',
    });
    return {
      smtp_otp: Boolean(body?.smtp_otp),
      smtp_dev_console_fallback: Boolean(body?.smtp_dev_console_fallback),
      google_oauth: Boolean(body?.google_oauth),
      github_oauth: Boolean(body?.github_oauth),
      backend_reachable: true,
      supported: true,
      api_mode: 'live',
      api_base_url: apiBaseUrl,
    };
  } catch (error) {
    const isUnsupported =
      error instanceof ApiError && (error.status === 404 || error.status === 501);
    return {
      smtp_otp: false,
      smtp_dev_console_fallback: false,
      google_oauth: false,
      github_oauth: false,
      backend_reachable: isUnsupported,
      supported: false,
      api_mode: 'live',
      api_base_url: apiBaseUrl,
      error: isUnsupported
        ? 'Connected backend is v1.0 (auth endpoints require backend v1.1).'
        : error instanceof Error
          ? error.message
          : 'Unable to reach auth provider discovery endpoint.',
    };
  }
}

/**
 * POST /api/v1/auth/register
 */
export async function registerAccount({ fullName, email, password }, options = {}) {
  const cleanName = typeof fullName === 'string' ? fullName.trim() : '';
  const cleanEmail = normalizeEmail(email);
  const strength = validatePasswordStrength(password);

  if (cleanName.length < 2 || cleanName.length > 160) {
    throw new ApiError(
      400,
      'invalid_full_name',
      'Please enter your full name (at least 2 characters).',
    );
  }
  if (!EMAIL_REGEX.test(cleanEmail)) {
    throw new ApiError(
      400,
      'invalid_email',
      'Please enter a valid email address.',
    );
  }
  if (!strength.isValid) {
    throw new ApiError(
      400,
      'weak_password',
      'Password must be at least 10 characters and include both a letter and a number.',
    );
  }

  const { apiMode, apiBaseUrl, nowMs } = resolveRuntimeOptions(options);

  if (apiMode === 'mock') {
    const existing = mockState.accountsByEmail.get(cleanEmail);
    if (existing && existing.email_verified) {
      throw new ApiError(
        409,
        'email_already_registered',
        'An account with this email is already registered. Please sign in instead.',
      );
    }

    const otpCode = nextMockOtp();
    const candidateId =
      existing?.candidate_id ||
      `cand_${cleanEmail.replace(/[^a-z0-9]/g, '').slice(0, 12) || 'user'}_${mockState.accountsByEmail.size + 1}`;

    mockState.accountsByEmail.set(cleanEmail, {
      candidate_id: candidateId,
      full_name: cleanName,
      email: cleanEmail,
      password,
      email_verified: false,
      otp_code: otpCode,
      otp_expires_at_ms: nowMs + OTP_EXPIRY_SECONDS * 1000,
      last_otp_sent_at_ms: nowMs,
      failed_otp_attempts: 0,
      otp_locked: false,
    });

    return {
      verification_required: true,
      email: cleanEmail,
      otp_expires_in_seconds: OTP_EXPIRY_SECONDS,
      resend_cooldown_seconds: RESEND_COOLDOWN_SECONDS,
      mock_dev_otp_code: otpCode,
      mock_dev_notice: buildMockDevOtpNotice(otpCode),
    };
  }

  return requestLiveJson(apiBaseUrl, '/api/v1/auth/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      full_name: cleanName,
      email: cleanEmail,
      password,
    }),
  });
}

/**
 * POST /api/v1/auth/verify-otp
 */
export async function verifyEmailOtp({ email, otpCode }, options = {}) {
  const cleanEmail = normalizeEmail(email);
  const cleanOtp = typeof otpCode === 'string' ? otpCode.trim() : '';

  if (!EMAIL_REGEX.test(cleanEmail)) {
    throw new ApiError(400, 'invalid_email', 'A valid email address is required.');
  }
  if (!OTP_SIX_DIGIT_REGEX.test(cleanOtp)) {
    throw new ApiError(
      400,
      'invalid_otp_format',
      'Enter the 6-digit numeric verification code.',
    );
  }

  const { apiMode, apiBaseUrl, nowMs } = resolveRuntimeOptions(options);

  if (apiMode === 'mock') {
    const record = mockState.accountsByEmail.get(cleanEmail);
    if (!record || !record.otp_code) {
      throw new ApiError(
        401,
        'invalid_otp',
        'No pending verification code found for this email. Please sign up or request a new code.',
      );
    }

    if (record.otp_locked || record.failed_otp_attempts >= MAX_OTP_ATTEMPTS) {
      throw new ApiError(
        429,
        'rate_limit_exceeded',
        'Too many failed verification attempts (5/5). Request a fresh verification code after cooldown.',
        { max_attempts: MAX_OTP_ATTEMPTS },
      );
    }

    if (nowMs > record.otp_expires_at_ms) {
      throw new ApiError(
        401,
        'otp_expired',
        'Verification code has expired. Click Resend Code to receive a new 6-digit code.',
      );
    }

    if (cleanOtp !== record.otp_code) {
      record.failed_otp_attempts += 1;
      const remaining = Math.max(0, MAX_OTP_ATTEMPTS - record.failed_otp_attempts);
      if (record.failed_otp_attempts >= MAX_OTP_ATTEMPTS) {
        record.otp_locked = true;
        throw new ApiError(
          429,
          'rate_limit_exceeded',
          'Too many failed verification attempts (5/5). OTP verification is locked — request a new code.',
          { remaining_attempts: 0, max_attempts: MAX_OTP_ATTEMPTS },
        );
      }

      throw new ApiError(
        401,
        'invalid_otp',
        `Incorrect verification code. ${remaining} attempt${remaining === 1 ? '' : 's'} remaining.`,
        { remaining_attempts: remaining, max_attempts: MAX_OTP_ATTEMPTS },
      );
    }

    record.email_verified = true;
    record.otp_code = null;
    record.failed_otp_attempts = 0;
    record.otp_locked = false;

    return buildMockSessionForRecord(record);
  }

  return requestLiveJson(apiBaseUrl, '/api/v1/auth/verify-otp', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: cleanEmail,
      otp_code: cleanOtp,
    }),
  });
}

/**
 * POST /api/v1/auth/resend-otp
 */
export async function resendEmailOtp({ email }, options = {}) {
  const cleanEmail = normalizeEmail(email);
  if (!EMAIL_REGEX.test(cleanEmail)) {
    throw new ApiError(400, 'invalid_email', 'A valid email address is required.');
  }

  const { apiMode, apiBaseUrl, nowMs } = resolveRuntimeOptions(options);

  if (apiMode === 'mock') {
    const record = mockState.accountsByEmail.get(cleanEmail);
    if (!record) {
      throw new ApiError(
        400,
        'account_not_found',
        'No pending registration found for this email. Please create an account first.',
      );
    }

    const elapsedSeconds = Math.floor(
      (nowMs - record.last_otp_sent_at_ms) / 1000,
    );
    if (elapsedSeconds < RESEND_COOLDOWN_SECONDS) {
      const retryAfter = RESEND_COOLDOWN_SECONDS - elapsedSeconds;
      throw new ApiError(
        429,
        'rate_limit_exceeded',
        `Please wait ${retryAfter}s before requesting another verification code.`,
        { retry_after_seconds: retryAfter },
      );
    }

    const freshOtp = nextMockOtp();
    record.otp_code = freshOtp;
    record.otp_expires_at_ms = nowMs + OTP_EXPIRY_SECONDS * 1000;
    record.last_otp_sent_at_ms = nowMs;
    record.failed_otp_attempts = 0;
    record.otp_locked = false;

    return {
      sent: true,
      email: cleanEmail,
      otp_expires_in_seconds: OTP_EXPIRY_SECONDS,
      resend_cooldown_seconds: RESEND_COOLDOWN_SECONDS,
      mock_dev_otp_code: freshOtp,
      mock_dev_notice: buildMockDevOtpNotice(freshOtp),
    };
  }

  return requestLiveJson(apiBaseUrl, '/api/v1/auth/resend-otp', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: cleanEmail }),
  });
}

/**
 * POST /api/v1/auth/login
 */
export async function loginAccount({ email, password }, options = {}) {
  const cleanEmail = normalizeEmail(email);
  if (!EMAIL_REGEX.test(cleanEmail) || typeof password !== 'string' || password.length === 0) {
    throw new ApiError(
      400,
      'invalid_request',
      'Please enter both your email address and password.',
    );
  }

  const { apiMode, apiBaseUrl } = resolveRuntimeOptions(options);

  if (apiMode === 'mock') {
    const record = mockState.accountsByEmail.get(cleanEmail);
    if (!record || record.password !== password) {
      throw new ApiError(
        401,
        'invalid_credentials',
        'Invalid email or password.',
      );
    }
    if (!record.email_verified) {
      throw new ApiError(
        403,
        'email_not_verified',
        'Please verify your email address with the 6-digit code before signing in.',
      );
    }
    return buildMockSessionForRecord(record);
  }

  return requestLiveJson(apiBaseUrl, '/api/v1/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: cleanEmail, password }),
  });
}

/**
 * POST /api/v1/auth/logout
 */
export async function logoutAccount(token, options = {}) {
  const { apiMode, apiBaseUrl } = resolveRuntimeOptions(options);

  if (apiMode === 'mock') {
    if (typeof token === 'string' && token.length > 0) {
      mockState.revokedTokens.add(token);
    }
    return { revoked: true };
  }

  if (!token) {
    return { revoked: true };
  }

  try {
    return await requestLiveJson(apiBaseUrl, '/api/v1/auth/logout', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
      },
    });
  } catch {
    return { revoked: true };
  }
}

function buildUnconfiguredOAuthError(provider) {
  const isGoogle = provider === 'google';
  const label = isGoogle ? 'Google' : 'GitHub';
  const envVars = isGoogle
    ? 'GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET'
    : 'GITHUB_CLIENT_ID and GITHUB_CLIENT_SECRET';
  return new ApiError(
    503,
    'provider_not_configured',
    `${label} OAuth is not configured on this backend. Set ${envVars} in src/backend/.env to enable live ${label} sign-in.`,
    { provider, required_env: isGoogle ? ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET'] : ['GITHUB_CLIENT_ID', 'GITHUB_CLIENT_SECRET'] },
  );
}

/**
 * GET /api/v1/auth/oauth/{provider}/start
 */
export async function startOAuth(provider, options = {}) {
  if (provider !== 'google' && provider !== 'github') {
    throw new ApiError(
      400,
      'invalid_provider',
      'Supported OAuth providers are google and github.',
    );
  }

  const { apiMode, apiBaseUrl } = resolveRuntimeOptions(options);

  if (apiMode === 'mock') {
    const enabled =
      provider === 'google'
        ? mockState.providers.google_oauth
        : mockState.providers.github_oauth;
    if (!enabled) {
      throw buildUnconfiguredOAuthError(provider);
    }
  }

  try {
    return await requestLiveJson(
      apiBaseUrl,
      `/api/v1/auth/oauth/${provider}/start`,
      { method: 'GET' },
    );
  } catch (error) {
    if (
      error instanceof ApiError &&
      (error.status === 503 || error.code === 'provider_not_configured')
    ) {
      throw buildUnconfiguredOAuthError(provider);
    }
    throw error;
  }
}

/**
 * POST /api/v1/auth/oauth/{provider}/exchange
 */
export async function exchangeOAuthCode(provider, { code, state }, options = {}) {
  if (provider !== 'google' && provider !== 'github') {
    throw new ApiError(
      400,
      'invalid_provider',
      'Supported OAuth providers are google and github.',
    );
  }
  if (!code || !state) {
    throw new ApiError(
      400,
      'invalid_oauth_callback',
      'Missing OAuth authorization code or state parameter.',
    );
  }

  const { apiMode, apiBaseUrl } = resolveRuntimeOptions(options);

  if (apiMode === 'mock') {
    throw buildUnconfiguredOAuthError(provider);
  }

  try {
    return await requestLiveJson(
      apiBaseUrl,
      `/api/v1/auth/oauth/${provider}/exchange`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code, state }),
      },
    );
  } catch (error) {
    if (
      error instanceof ApiError &&
      (error.status === 503 || error.code === 'provider_not_configured')
    ) {
      throw buildUnconfiguredOAuthError(provider);
    }
    throw error;
  }
}
