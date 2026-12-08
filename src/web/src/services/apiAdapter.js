export const DEFAULT_API_BASE_URL = 'http://127.0.0.1:8000';
export const DEFAULT_API_MODE = 'mock';

const STORAGE_KEY_API_MODE = 'hireloop_web_api_mode';
const STORAGE_KEY_API_BASE_URL = 'hireloop_web_api_base_url';
const SESSION_KEY_AUTH = 'hireloop_web_auth_session';
const SESSION_KEY_MOCK_VAULT = 'hireloop_web_mock_vault_v1';

export const ALLOWED_DOCUMENT_EXTENSIONS = Object.freeze([
  '.pdf',
  '.docx',
  '.txt',
]);

export const ALLOWED_DOCUMENT_MIME_TYPES = Object.freeze([
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'text/plain',
]);

export const MAX_DOCUMENT_BYTES = 5 * 1024 * 1024;
export const MAX_EXTRACTED_CHARS = 50000;

const VALID_DOC_CATEGORIES = new Set([
  'resume',
  'cover_letter',
  'personal_record',
  'academic',
  'other',
]);

const SENSITIVE_FACT_LINE_REGEX =
  /\b(?:password|passcode|otp|one-time|ssn|social\s+security|aadhaar|aadhar|pan\s+number|passport\s+number|bank\s+account|routing\s+number|cvv|secret\s+key)\b/i;

const KNOWN_FACT_EXTRACTORS = [
  {
    key: 'father_name',
    label: "Father's Name",
    pattern: /^(?:father(?:'?s)?(?:\s*\/\s*parent(?:'?s)?)?\s*name|parent(?:'?s)?\s*name|guardian(?:'?s)?\s*name)$/i,
  },
  {
    key: 'mother_name',
    label: "Mother's Name",
    pattern: /^mother(?:'?s)?\s*name$/i,
  },
  {
    key: 'permanent_address',
    label: 'Permanent Address',
    pattern: /^(?:permanent\s+(?:residential\s+)?address|registered\s+address)$/i,
  },
  {
    key: 'expected_ctc',
    label: 'Expected Annual CTC',
    pattern: /^(?:expected\s+(?:annual\s+)?(?:ctc|salary|compensation)|desired\s+salary)$/i,
  },
  {
    key: 'notice_period_days',
    label: 'Notice Period (Days)',
    pattern: /^notice\s+period(?:\s*\(?days\)?)?$/i,
  },
  {
    key: 'date_of_birth',
    label: 'Date of Birth',
    pattern: /^(?:date\s+of\s+birth|birth\s*date|dob)$/i,
  },
  {
    key: 'work_mode_preference',
    label: 'Work Mode Preference',
    pattern: /^(?:work\s+mode(?:\s+preference)?|preferred\s+work\s+mode|work\s+arrangement)$/i,
  },
  {
    key: 'linkedin_url',
    label: 'LinkedIn URL',
    pattern: /^linkedin(?:\s+url|\s+profile)?$/i,
  },
  {
    key: 'github_url',
    label: 'GitHub URL',
    pattern: /^github(?:\s+url|\s+profile)?$/i,
  },
];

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
 * Validates an uploaded document against OpenAPI v1.1 allowlist constraints:
 * `.pdf`, `.docx`, `.txt`, non-empty, and `<= 5 MB` (5,242,880 bytes).
 *
 * @param {{ name?: string, size?: number, type?: string } | null | undefined} file
 * @returns {{ ok: boolean, extension?: string, sizeBytes?: number, error: string | null }}
 */
export function validateDocumentFile(file) {
  if (!file || typeof file !== 'object') {
    return { ok: false, error: 'Please select a file to upload.' };
  }

  const name = typeof file.name === 'string' ? file.name.trim() : '';
  if (!name) {
    return { ok: false, error: 'Selected file must have a valid filename.' };
  }

  const lastDot = name.lastIndexOf('.');
  const extension = lastDot >= 0 ? name.slice(lastDot).toLowerCase() : '';
  if (!ALLOWED_DOCUMENT_EXTENSIONS.includes(extension)) {
    return {
      ok: false,
      error: `Unsupported file type (${extension || 'unknown'}). Allowed formats: .pdf, .docx, .txt.`,
    };
  }

  const size = typeof file.size === 'number' ? file.size : NaN;
  if (!Number.isFinite(size) || size <= 0) {
    return {
      ok: false,
      error: 'Selected file is empty (0 bytes). Choose a non-empty document.',
    };
  }

  if (size > MAX_DOCUMENT_BYTES) {
    const mb = (size / (1024 * 1024)).toFixed(2);
    return {
      ok: false,
      error: `File size (${mb} MB) exceeds the 5 MB limit.`,
    };
  }

  const mime = typeof file.type === 'string' ? file.type.trim().toLowerCase() : '';
  if (
    mime &&
    mime !== 'application/octet-stream' &&
    !ALLOWED_DOCUMENT_MIME_TYPES.includes(mime)
  ) {
    return {
      ok: false,
      error: `Disallowed MIME type (${mime}). Allowed formats: PDF, DOCX, and plain text.`,
    };
  }

  return { ok: true, extension, sizeBytes: size, error: null };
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

// --- OpenAPI v1.1 Extension Linking & Personal Document Vault (Module 5B) ---

function createSeededMockVaultState() {
  return {
    documents: [
      {
        document_id: 'doc_synth_resume_01',
        filename: 'Candidate_1_Resume.pdf',
        mime_type: 'application/pdf',
        doc_category: 'resume',
        size_bytes: 4133,
        status: 'indexed',
        uploaded_at: '2026-11-23T10:00:00Z',
        pending_facts_count: 0,
        approved_facts_count: 3,
      },
      {
        document_id: 'doc_synth_cover_01',
        filename: 'Candidate_1_CoverLetter.pdf',
        mime_type: 'application/pdf',
        doc_category: 'cover_letter',
        size_bytes: 2179,
        status: 'indexed',
        uploaded_at: '2026-11-23T10:02:00Z',
        pending_facts_count: 0,
        approved_facts_count: 1,
      },
      {
        document_id: 'doc_synth_personal_01',
        filename: 'Personal_Details_Synthetic.txt',
        mime_type: 'text/plain',
        doc_category: 'personal_record',
        size_bytes: 612,
        status: 'indexed',
        uploaded_at: '2026-11-23T10:05:00Z',
        pending_facts_count: 0,
        approved_facts_count: 3,
      },
    ],
    facts: [
      {
        fact_id: 'fact_synth_father_01',
        fact_key: 'father_name',
        fact_label: "Father's Name",
        fact_value: 'Rajesh Sharma (Synthetic)',
        source_document_id: 'doc_synth_personal_01',
        source_filename: 'Personal_Details_Synthetic.txt',
        source_excerpt: "Father's Name: Rajesh Sharma (Synthetic)",
        confidence: 0.97,
        approval_status: 'approved',
      },
      {
        fact_id: 'fact_synth_mother_01',
        fact_key: 'mother_name',
        fact_label: "Mother's Name",
        fact_value: 'Sunita Sharma (Synthetic)',
        source_document_id: 'doc_synth_personal_01',
        source_filename: 'Personal_Details_Synthetic.txt',
        source_excerpt: "Mother's Name: Sunita Sharma (Synthetic)",
        confidence: 0.97,
        approval_status: 'approved',
      },
      {
        fact_id: 'fact_synth_perm_addr_01',
        fact_key: 'permanent_address',
        fact_label: 'Permanent Address',
        fact_value: '42 Synthetic Tech Park Road, Bengaluru, Karnataka 560001',
        source_document_id: 'doc_synth_personal_01',
        source_filename: 'Personal_Details_Synthetic.txt',
        source_excerpt:
          'Permanent Address: 42 Synthetic Tech Park Road, Bengaluru, Karnataka 560001',
        confidence: 0.95,
        approval_status: 'approved',
      },
      {
        fact_id: 'fact_synth_ctc_01',
        fact_key: 'expected_ctc',
        fact_label: 'Expected Annual CTC',
        fact_value: '24 LPA',
        source_document_id: 'doc_synth_resume_01',
        source_filename: 'Candidate_1_Resume.pdf',
        source_excerpt: 'Expected CTC: 24 LPA | Notice Period: 30 Days',
        confidence: 0.92,
        approval_status: 'approved',
      },
      {
        fact_id: 'fact_synth_notice_01',
        fact_key: 'notice_period_days',
        fact_label: 'Notice Period (Days)',
        fact_value: '30',
        source_document_id: 'doc_synth_resume_01',
        source_filename: 'Candidate_1_Resume.pdf',
        source_excerpt: 'Notice Period: 30 Days',
        confidence: 0.94,
        approval_status: 'approved',
      },
      {
        fact_id: 'fact_synth_exp_years_01',
        fact_key: 'total_experience_years',
        fact_label: 'Total Years of Experience',
        fact_value: '6 years',
        source_document_id: 'doc_synth_resume_01',
        source_filename: 'Candidate_1_Resume.pdf',
        source_excerpt:
          'Senior Backend Engineer with 6 years of experience in Python and FastAPI',
        confidence: 0.93,
        approval_status: 'approved',
      },
      {
        fact_id: 'fact_synth_work_mode_01',
        fact_key: 'work_mode_preference',
        fact_label: 'Work Mode Preference',
        fact_value: 'Hybrid',
        source_document_id: 'doc_synth_cover_01',
        source_filename: 'Candidate_1_CoverLetter.pdf',
        source_excerpt: 'Preferred collaboration model: Hybrid in Bengaluru',
        confidence: 0.91,
        approval_status: 'approved',
      },
    ],
    linkStatus: {
      linked: false,
      linked_at: null,
      extension_version: null,
    },
    pendingLinkCodes: {},
    counter: 10,
  };
}

let mockVaultCache = null;

function loadMockVaultState() {
  const session = getSafeStorage('session');
  if (session) {
    try {
      const raw = session.getItem(SESSION_KEY_MOCK_VAULT);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (
          parsed &&
          Array.isArray(parsed.documents) &&
          Array.isArray(parsed.facts) &&
          parsed.linkStatus
        ) {
          mockVaultCache = parsed;
          return mockVaultCache;
        }
      }
    } catch {
      // Fall back to fresh seeded mock vault state
    }
  }

  if (!mockVaultCache) {
    mockVaultCache = createSeededMockVaultState();
    saveMockVaultState(mockVaultCache);
  }
  return mockVaultCache;
}

function saveMockVaultState(state) {
  mockVaultCache = state;
  const session = getSafeStorage('session');
  if (session) {
    try {
      session.setItem(SESSION_KEY_MOCK_VAULT, JSON.stringify(state));
    } catch {
      // Ignore storage quota errors in mock session
    }
  }
}

export function resetMockVaultState() {
  const fresh = createSeededMockVaultState();
  saveMockVaultState(fresh);
  return fresh;
}

function recalculateDocumentCounts(state) {
  for (const doc of state.documents) {
    const docFacts = state.facts.filter(
      (f) => f.source_document_id === doc.document_id,
    );
    const pendingCount = docFacts.filter(
      (f) => f.approval_status === 'pending_review',
    ).length;
    const approvedCount = docFacts.filter(
      (f) => f.approval_status === 'approved',
    ).length;
    doc.pending_facts_count = pendingCount;
    doc.approved_facts_count = approvedCount;
    doc.status = pendingCount > 0 ? 'pending_review' : 'indexed';
  }
}

function normalizeFactKeyFromLabel(rawLabel) {
  return String(rawLabel || '')
    .toLowerCase()
    .replace(/['’]s\b/g, '')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 64);
}

function extractPendingFactsFromPlainText(rawText, documentId, filename, state) {
  const capped = String(rawText || '').slice(0, MAX_EXTRACTED_CHARS);
  const lines = capped.split(/\r?\n/);
  const extracted = [];
  const seenKeys = new Set();

  for (const rawLine of lines) {
    if (extracted.length >= 25) {
      break;
    }
    const line = rawLine.trim();
    if (!line || line.startsWith('#') || !line.includes(':')) {
      continue;
    }

    const colonIdx = line.indexOf(':');
    const rawLabel = line.slice(0, colonIdx).trim();
    const rawValue = line.slice(colonIdx + 1).trim();

    if (
      rawLabel.length < 2 ||
      rawLabel.length > 80 ||
      rawValue.length < 1 ||
      rawValue.length > 400
    ) {
      continue;
    }

    if (SENSITIVE_FACT_LINE_REGEX.test(rawLabel)) {
      continue;
    }

    let factKey = null;
    let factLabel = rawLabel;
    for (const rule of KNOWN_FACT_EXTRACTORS) {
      if (rule.pattern.test(rawLabel)) {
        factKey = rule.key;
        factLabel = rule.label;
        break;
      }
    }
    if (!factKey) {
      factKey = normalizeFactKeyFromLabel(rawLabel);
    }
    if (!factKey || seenKeys.has(factKey)) {
      continue;
    }
    seenKeys.add(factKey);

    state.counter += 1;
    extracted.push({
      fact_id: `fact_mock_${state.counter}`,
      fact_key: factKey,
      fact_label: factLabel,
      fact_value: rawValue,
      source_document_id: documentId,
      source_filename: filename,
      source_excerpt: line.slice(0, 220),
      confidence: 0.92,
      approval_status: 'pending_review',
    });
  }

  return extracted;
}

function buildSimulatedBinaryFacts(documentId, filename, docCategory, state) {
  const parserNote =
    'Simulated offline preview — full server-side pypdf/python-docx extraction runs with Live Backend v1.1 (scanned image-only PDFs require manual entry).';
  const templates =
    docCategory === 'personal_record'
      ? [
          {
            fact_key: 'father_name',
            fact_label: "Father's Name",
            fact_value: 'Rajesh Sharma (Synthetic — Review & Edit)',
          },
          {
            fact_key: 'permanent_address',
            fact_label: 'Permanent Address',
            fact_value: '42 Synthetic Tech Park Road, Bengaluru 560001',
          },
        ]
      : [
          {
            fact_key: 'expected_ctc',
            fact_label: 'Expected Annual CTC',
            fact_value: '24 LPA (Simulated Preview — Edit before approving)',
          },
          {
            fact_key: 'notice_period_days',
            fact_label: 'Notice Period (Days)',
            fact_value: '30',
          },
        ];

  return templates.map((tpl) => {
    state.counter += 1;
    return {
      fact_id: `fact_mock_${state.counter}`,
      fact_key: tpl.fact_key,
      fact_label: tpl.fact_label,
      fact_value: tpl.fact_value,
      source_document_id: documentId,
      source_filename: filename,
      source_excerpt: parserNote,
      confidence: 0.82,
      approval_status: 'pending_review',
    };
  });
}

async function readTextFromFileLike(file) {
  if (typeof file?.text === 'function') {
    return file.text();
  }
  if (typeof file?.content === 'string') {
    return file.content;
  }
  if (typeof file?.arrayBuffer === 'function') {
    const buf = await file.arrayBuffer();
    return new TextDecoder('utf-8').decode(buf);
  }
  return '';
}

function requireAuthToken(token) {
  if (typeof token !== 'string' || token.trim().length === 0) {
    throw new ApiError(401, 'unauthorized', 'Authentication required.');
  }
  return token.trim();
}

/**
 * POST /api/v1/auth/extension-link/start
 */
export async function startExtensionLink(token, options = {}) {
  const authToken = requireAuthToken(token);
  const { apiMode, apiBaseUrl, nowMs } = resolveRuntimeOptions(options);

  if (apiMode === 'mock') {
    const state = loadMockVaultState();
    state.counter += 1;
    const linkCode = `hl_link_mock_${state.counter}_${(nowMs % 100000).toString(36)}`;
    state.pendingLinkCodes[linkCode] = nowMs + 120_000;
    saveMockVaultState(state);
    return {
      link_code: linkCode,
      expires_in_seconds: 120,
    };
  }

  return requestLiveJson(apiBaseUrl, '/api/v1/auth/extension-link/start', {
    method: 'POST',
    headers: { Authorization: `Bearer ${authToken}` },
  });
}

/**
 * Confirms a mock-mode link code exchange after the Chrome extension completes its
 * live bridge handshake (`EXCHANGE_LINK_CODE` -> `LINK_RESULT`).
 */
export function confirmMockExtensionLink(
  token,
  { linkCode = null, extensionVersion = '0.1.0', linkedAt = null } = {},
  options = {},
) {
  requireAuthToken(token);
  const { nowMs } = resolveRuntimeOptions(options);
  const state = loadMockVaultState();

  if (linkCode) {
    const expiresAt = state.pendingLinkCodes[linkCode];
    if (expiresAt && nowMs > expiresAt) {
      delete state.pendingLinkCodes[linkCode];
      saveMockVaultState(state);
      throw new ApiError(
        400,
        'link_code_expired',
        'Extension link code expired. Generate a fresh 2-minute code.',
      );
    }
    delete state.pendingLinkCodes[linkCode];
  }

  state.linkStatus = {
    linked: true,
    linked_at: linkedAt || new Date(nowMs).toISOString(),
    extension_version: extensionVersion || '0.1.0',
  };
  saveMockVaultState(state);
  return { ...state.linkStatus };
}

/**
 * GET /api/v1/auth/extension-link/status
 */
export async function getExtensionLinkStatus(token, options = {}) {
  const authToken = requireAuthToken(token);
  const { apiMode, apiBaseUrl } = resolveRuntimeOptions(options);

  if (apiMode === 'mock') {
    const state = loadMockVaultState();
    return {
      linked: Boolean(state.linkStatus?.linked),
      linked_at: state.linkStatus?.linked_at ?? null,
      extension_version: state.linkStatus?.extension_version ?? null,
    };
  }

  return requestLiveJson(apiBaseUrl, '/api/v1/auth/extension-link/status', {
    method: 'GET',
    headers: { Authorization: `Bearer ${authToken}` },
  });
}

/**
 * DELETE /api/v1/auth/extension-link
 */
export async function revokeExtensionLink(token, options = {}) {
  const authToken = requireAuthToken(token);
  const { apiMode, apiBaseUrl } = resolveRuntimeOptions(options);

  if (apiMode === 'mock') {
    const state = loadMockVaultState();
    state.linkStatus = {
      linked: false,
      linked_at: null,
      extension_version: null,
    };
    state.pendingLinkCodes = {};
    saveMockVaultState(state);
    return { revoked: true, linked: false };
  }

  const res = await requestLiveJson(apiBaseUrl, '/api/v1/auth/extension-link', {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${authToken}` },
  });
  return { revoked: Boolean(res?.revoked ?? true), linked: false };
}

/**
 * GET /api/v1/documents
 */
export async function listDocuments(token, options = {}) {
  const authToken = requireAuthToken(token);
  const { apiMode, apiBaseUrl } = resolveRuntimeOptions(options);

  if (apiMode === 'mock') {
    const state = loadMockVaultState();
    recalculateDocumentCounts(state);
    saveMockVaultState(state);
    return {
      documents: state.documents.map((doc) => ({ ...doc })),
    };
  }

  return requestLiveJson(apiBaseUrl, '/api/v1/documents', {
    method: 'GET',
    headers: { Authorization: `Bearer ${authToken}` },
  });
}

/**
 * POST /api/v1/documents/upload
 */
export async function uploadDocument(
  token,
  file,
  docCategory = 'personal_record',
  options = {},
) {
  const authToken = requireAuthToken(token);
  const validation = validateDocumentFile(file);
  if (!validation.ok) {
    throw new ApiError(400, 'invalid_document', validation.error);
  }

  const category = VALID_DOC_CATEGORIES.has(docCategory)
    ? docCategory
    : 'other';
  const { apiMode, apiBaseUrl, nowMs } = resolveRuntimeOptions(options);

  if (apiMode === 'mock') {
    const state = loadMockVaultState();
    state.counter += 1;
    const documentId = `doc_mock_${state.counter}`;
    const filename = file.name.trim();
    const mimeType =
      validation.extension === '.pdf'
        ? 'application/pdf'
        : validation.extension === '.docx'
          ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
          : 'text/plain';

    let pendingFacts = [];
    let mockExtractedText = '';
    if (validation.extension === '.txt') {
      const text = await readTextFromFileLike(file);
      mockExtractedText = String(text || '').slice(0, MAX_EXTRACTED_CHARS);
      pendingFacts = extractPendingFactsFromPlainText(
        text,
        documentId,
        filename,
        state,
      );
    } else {
      pendingFacts = buildSimulatedBinaryFacts(
        documentId,
        filename,
        category,
        state,
      );
    }

    const docRecord = {
      document_id: documentId,
      filename,
      mime_type: mimeType,
      doc_category: category,
      size_bytes: validation.sizeBytes,
      status: pendingFacts.length > 0 ? 'pending_review' : 'indexed',
      uploaded_at: new Date(nowMs).toISOString(),
      pending_facts_count: pendingFacts.length,
      approved_facts_count: 0,
      ...(mockExtractedText ? { extracted_text: mockExtractedText } : {}),
    };

    state.documents.unshift(docRecord);
    state.facts.push(...pendingFacts);
    recalculateDocumentCounts(state);
    saveMockVaultState(state);

    return {
      document: { ...docRecord },
      pending_facts: pendingFacts.map((f) => ({ ...f })),
    };
  }

  const formData = new FormData();
  formData.append('file', file, file.name);
  formData.append('doc_category', category);

  return requestLiveJson(apiBaseUrl, '/api/v1/documents/upload', {
    method: 'POST',
    headers: { Authorization: `Bearer ${authToken}` },
    body: formData,
  });
}

function buildMockDocumentText(doc, facts) {
  if (doc.doc_category === 'resume' || /resume|cv/i.test(doc.filename || '')) {
    return [
      '# Aarav Sharma',
      'Email: aarav.synthetic@example.com',
      '',
      '## Summary',
      'Senior Backend Engineer with 6 years of experience in Python and FastAPI microservices.',
      '',
      '## Work Experience',
      '### FinStack Labs — Bengaluru, India',
      '**Senior Backend Engineer** · Feb 2022 – Present',
      '- Built Python and FastAPI microservices in production.',
      '- Reduced API latency 40% across 12 FastAPI microservices.',
      '',
      '## Education',
      '- B.Tech Computer Science, GLA University (2020)',
      '',
      '## Skills',
      '- Backend: Python, FastAPI, PostgreSQL',
    ].join('\n');
  }

  const relatedFacts = Array.isArray(facts)
    ? facts.filter((f) => f.source_document_id === doc.document_id)
    : [];
  const lines = [`# ${doc.filename || 'Document'}`];
  for (const fact of relatedFacts) {
    lines.push(`${fact.fact_label}: ${fact.fact_value}`);
  }
  return lines.join('\n');
}

/**
 * GET /api/v1/documents/{document_id}/text
 */
export async function getDocumentText(token, documentId, options = {}) {
  const authToken = requireAuthToken(token);
  const cleanId = typeof documentId === 'string' ? documentId.trim() : '';
  if (!cleanId) {
    throw new ApiError(404, 'not_found', 'Document not found.');
  }
  const { apiMode, apiBaseUrl } = resolveRuntimeOptions(options);

  if (apiMode !== 'live') {
    const state = loadMockVaultState();
    const doc = state.documents.find((d) => d.document_id === cleanId);
    if (!doc) {
      throw new ApiError(404, 'not_found', 'Document not found.');
    }
    const extractedText =
      typeof doc.extracted_text === 'string' && doc.extracted_text.length > 0
        ? doc.extracted_text
        : buildMockDocumentText(doc, state.facts);
    return {
      document_id: doc.document_id,
      filename: doc.filename,
      doc_category: doc.doc_category,
      extracted_text: extractedText,
      char_count: extractedText.length,
    };
  }

  return requestLiveJson(
    apiBaseUrl,
    `/api/v1/documents/${encodeURIComponent(cleanId)}/text`,
    {
      method: 'GET',
      headers: { Authorization: `Bearer ${authToken}` },
    },
  );
}

/**
 * GET /api/v1/documents/{document_id}/facts
 */
export async function getDocumentFacts(token, documentId, options = {}) {
  const authToken = requireAuthToken(token);
  const { apiMode, apiBaseUrl } = resolveRuntimeOptions(options);

  if (apiMode === 'mock') {
    const state = loadMockVaultState();
    const exists = state.documents.some((d) => d.document_id === documentId);
    if (!exists) {
      throw new ApiError(404, 'not_found', 'Document not found.');
    }
    return {
      document_id: documentId,
      facts: state.facts
        .filter((f) => f.source_document_id === documentId)
        .map((f) => ({ ...f })),
    };
  }

  return requestLiveJson(
    apiBaseUrl,
    `/api/v1/documents/${encodeURIComponent(documentId)}/facts`,
    {
      method: 'GET',
      headers: { Authorization: `Bearer ${authToken}` },
    },
  );
}

/**
 * PATCH /api/v1/documents/{document_id}/facts
 */
export async function reviewDocumentFacts(
  token,
  documentId,
  updates,
  options = {},
) {
  const authToken = requireAuthToken(token);
  if (!Array.isArray(updates) || updates.length === 0) {
    throw new ApiError(
      400,
      'invalid_request',
      'At least one fact review update is required.',
    );
  }

  const { apiMode, apiBaseUrl } = resolveRuntimeOptions(options);

  if (apiMode === 'mock') {
    const state = loadMockVaultState();
    const docExists = state.documents.some((d) => d.document_id === documentId);
    if (!docExists) {
      throw new ApiError(404, 'not_found', 'Document not found.');
    }

    const validStatuses = new Set(['pending_review', 'approved', 'rejected']);
    let updatedCount = 0;

    for (const upd of updates) {
      if (!upd || typeof upd.fact_id !== 'string') {
        continue;
      }
      const target = state.facts.find(
        (f) =>
          f.fact_id === upd.fact_id && f.source_document_id === documentId,
      );
      if (!target) {
        continue;
      }
      if (validStatuses.has(upd.approval_status)) {
        target.approval_status = upd.approval_status;
      }
      if (
        typeof upd.fact_value === 'string' &&
        upd.fact_value.trim().length > 0
      ) {
        target.fact_value = upd.fact_value.trim().slice(0, 500);
      }
      if (
        typeof upd.fact_label === 'string' &&
        upd.fact_label.trim().length > 0
      ) {
        target.fact_label = upd.fact_label.trim().slice(0, 160);
      }
      updatedCount += 1;
    }

    recalculateDocumentCounts(state);
    saveMockVaultState(state);

    return {
      document_id: documentId,
      updated_count: updatedCount,
      facts: state.facts
        .filter((f) => f.source_document_id === documentId)
        .map((f) => ({ ...f })),
    };
  }

  return requestLiveJson(
    apiBaseUrl,
    `/api/v1/documents/${encodeURIComponent(documentId)}/facts`,
    {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify({ updates }),
    },
  );
}

/**
 * POST /api/v1/documents/{document_id}/re-extract
 */
export async function reExtractDocumentFacts(token, documentId, options = {}) {
  const authToken = requireAuthToken(token);
  const { apiMode, apiBaseUrl } = resolveRuntimeOptions(options);

  if (apiMode === 'mock') {
    const state = loadMockVaultState();
    const doc = state.documents.find((d) => d.document_id === documentId);
    if (!doc) {
      throw new ApiError(404, 'not_found', 'Document not found.');
    }
    const existingFacts = state.facts.filter(
      (f) => f.source_document_id === documentId,
    );
    recalculateDocumentCounts(state);
    saveMockVaultState(state);
    return {
      document: { ...doc },
      new_pending_facts: [],
      total_facts_count: existingFacts.length,
    };
  }

  return requestLiveJson(
    apiBaseUrl,
    `/api/v1/documents/${encodeURIComponent(documentId)}/re-extract`,
    {
      method: 'POST',
      headers: { Authorization: `Bearer ${authToken}` },
    },
  );
}

/**
 * DELETE /api/v1/documents/{document_id}
 */
export async function deleteDocument(token, documentId, options = {}) {
  const authToken = requireAuthToken(token);
  const { apiMode, apiBaseUrl } = resolveRuntimeOptions(options);

  if (apiMode === 'mock') {
    const state = loadMockVaultState();
    const prevLen = state.documents.length;
    state.documents = state.documents.filter(
      (d) => d.document_id !== documentId,
    );
    if (state.documents.length === prevLen) {
      throw new ApiError(404, 'not_found', 'Document not found.');
    }
    // Cascade delete all extracted facts linked to this document
    state.facts = state.facts.filter(
      (f) => f.source_document_id !== documentId,
    );
    saveMockVaultState(state);
    return { deleted: true, document_id: documentId };
  }

  return requestLiveJson(
    apiBaseUrl,
    `/api/v1/documents/${encodeURIComponent(documentId)}`,
    {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${authToken}` },
    },
  );
}

/**
 * GET /api/v1/facts (strictly approved facts only)
 */
export async function listApprovedFacts(token, options = {}) {
  const authToken = requireAuthToken(token);
  const { apiMode, apiBaseUrl } = resolveRuntimeOptions(options);

  if (apiMode === 'mock') {
    const state = loadMockVaultState();
    return {
      facts: state.facts
        .filter((f) => f.approval_status === 'approved')
        .map((f) => ({ ...f })),
    };
  }

  return requestLiveJson(apiBaseUrl, '/api/v1/facts', {
    method: 'GET',
    headers: { Authorization: `Bearer ${authToken}` },
  });
}

/**
 * DELETE /api/v1/facts/{fact_id}
 */
export async function deleteFact(token, factId, options = {}) {
  const authToken = requireAuthToken(token);
  const { apiMode, apiBaseUrl } = resolveRuntimeOptions(options);

  if (apiMode === 'mock') {
    const state = loadMockVaultState();
    const prevLen = state.facts.length;
    state.facts = state.facts.filter((f) => f.fact_id !== factId);
    if (state.facts.length === prevLen) {
      throw new ApiError(404, 'not_found', 'Fact not found.');
    }
    recalculateDocumentCounts(state);
    saveMockVaultState(state);
    return { deleted: true, fact_id: factId };
  }

  return requestLiveJson(
    apiBaseUrl,
    `/api/v1/facts/${encodeURIComponent(factId)}`,
    {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${authToken}` },
    },
  );
}
