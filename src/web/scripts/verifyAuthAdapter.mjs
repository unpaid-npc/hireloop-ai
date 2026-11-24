import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  ApiError,
  exchangeOAuthCode,
  getAuthProviders,
  loginAccount,
  logoutAccount,
  registerAccount,
  resendEmailOtp,
  resetMockAuthState,
  startOAuth,
  verifyEmailOtp,
} from '../src/services/apiAdapter.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const WEB_ROOT = path.resolve(__dirname, '..');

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

console.log('Running HireLoop AI Module 4 Web Auth Adapter verification...\n');

// 1. Registration validates password policy, returns verification_required: true, enforces resend cooldown
await runCheck(
  'Registration validates password policy, returns verification_required: true, and enforces resend cooldown',
  async () => {
    resetMockAuthState();
    const t0 = 1_700_000_000_000;

    // Reject weak passwords (< 10 chars, missing number, missing letter)
    await assert.rejects(
      () =>
        registerAccount(
          {
            fullName: 'Aarav Sharma',
            email: 'aarav.synth@example.com',
            password: 'short1',
          },
          { apiMode: 'mock', nowMs: t0 },
        ),
      (err) => err instanceof ApiError && err.status === 400 && err.code === 'weak_password',
    );

    await assert.rejects(
      () =>
        registerAccount(
          {
            fullName: 'Aarav Sharma',
            email: 'aarav.synth@example.com',
            password: 'OnlyLettersPassword',
          },
          { apiMode: 'mock', nowMs: t0 },
        ),
      (err) => err instanceof ApiError && err.status === 400 && err.code === 'weak_password',
    );

    // Valid registration
    const reg = await registerAccount(
      {
        fullName: 'Aarav Sharma',
        email: 'aarav.synth@example.com',
        password: 'SyntheticPassword2026',
      },
      { apiMode: 'mock', nowMs: t0 },
    );

    assert.equal(reg.verification_required, true);
    assert.equal(reg.email, 'aarav.synth@example.com');
    assert.equal(reg.otp_expires_in_seconds, 600);
    assert.equal(reg.resend_cooldown_seconds, 30);
    assert.match(reg.mock_dev_otp_code, /^[0-9]{6}$/);
    assert.match(reg.mock_dev_notice, /Local Dev Mock Mode/i);

    // Resend immediately within 30s cooldown -> 429
    await assert.rejects(
      () =>
        resendEmailOtp(
          { email: 'aarav.synth@example.com' },
          { apiMode: 'mock', nowMs: t0 + 10_000 },
        ),
      (err) => err instanceof ApiError && err.status === 429,
    );
  },
);

// 2. OTP verification rejects invalid codes, triggers 429 after 5 failed attempts, succeeds with fresh valid code
await runCheck(
  'OTP verification rejects wrong codes, triggers 429 after 5 failed attempts, and succeeds with fresh valid code',
  async () => {
    resetMockAuthState();
    const t0 = 1_700_000_000_000;

    await registerAccount(
      {
        fullName: 'Aarav Sharma',
        email: 'aarav.otp@example.com',
        password: 'SyntheticPassword2026',
      },
      { apiMode: 'mock', nowMs: t0 },
    );

    // 4 wrong attempts -> 401 invalid_otp
    for (let i = 1; i <= 4; i += 1) {
      await assert.rejects(
        () =>
          verifyEmailOtp(
            { email: 'aarav.otp@example.com', otpCode: '000000' },
            { apiMode: 'mock', nowMs: t0 + i * 1000 },
          ),
        (err) => err instanceof ApiError && err.status === 401 && err.code === 'invalid_otp',
      );
    }

    // 5th wrong attempt -> 429 rate_limit_exceeded
    await assert.rejects(
      () =>
        verifyEmailOtp(
          { email: 'aarav.otp@example.com', otpCode: '000000' },
          { apiMode: 'mock', nowMs: t0 + 5000 },
        ),
      (err) => err instanceof ApiError && err.status === 429 && err.code === 'rate_limit_exceeded',
    );

    // After 31s cooldown, resend issues a fresh valid OTP and unlocks verification
    const resent = await resendEmailOtp(
      { email: 'aarav.otp@example.com' },
      { apiMode: 'mock', nowMs: t0 + 31_000 },
    );
    assert.equal(resent.sent, true);
    assert.match(resent.mock_dev_otp_code, /^[0-9]{6}$/);

    const session = await verifyEmailOtp(
      { email: 'aarav.otp@example.com', otpCode: resent.mock_dev_otp_code },
      { apiMode: 'mock', nowMs: t0 + 32_000 },
    );
    assert.ok(session.access_token && session.access_token.length > 10);
    assert.equal(session.token_type, 'bearer');
    assert.equal(session.user.email, 'aarav.otp@example.com');
    assert.equal(session.user.full_name, 'Aarav Sharma');
    assert.equal(session.user.email_verified, true);
  },
);

// 3. Login rejects wrong passwords with safe generic error and succeeds with registered credentials
await runCheck(
  'Login rejects wrong passwords with a safe generic error and succeeds with verified credentials',
  async () => {
    resetMockAuthState();
    const t0 = 1_700_000_000_000;

    const reg = await registerAccount(
      {
        fullName: 'Meera Nair',
        email: 'meera.synth@example.com',
        password: 'ValidPassPhrase99',
      },
      { apiMode: 'mock', nowMs: t0 },
    );

    await verifyEmailOtp(
      { email: 'meera.synth@example.com', otpCode: reg.mock_dev_otp_code },
      { apiMode: 'mock', nowMs: t0 + 2000 },
    );

    // Wrong password -> safe generic error
    await assert.rejects(
      () =>
        loginAccount(
          { email: 'meera.synth@example.com', password: 'WrongPassword123' },
          { apiMode: 'mock' },
        ),
      (err) =>
        err instanceof ApiError &&
        err.status === 401 &&
        err.message === 'Invalid email or password.',
    );

    // Unknown email -> identical safe generic error (prevents account enumeration)
    await assert.rejects(
      () =>
        loginAccount(
          { email: 'nonexistent@example.com', password: 'WrongPassword123' },
          { apiMode: 'mock' },
        ),
      (err) =>
        err instanceof ApiError &&
        err.status === 401 &&
        err.message === 'Invalid email or password.',
    );

    // Valid credentials -> authenticated session
    const session = await loginAccount(
      { email: 'meera.synth@example.com', password: 'ValidPassPhrase99' },
      { apiMode: 'mock' },
    );
    assert.ok(session.access_token);
    assert.equal(session.user.full_name, 'Meera Nair');
    assert.equal(session.user.email_verified, true);

    const logoutRes = await logoutAccount(session.access_token, { apiMode: 'mock' });
    assert.equal(logoutRes.revoked, true);
  },
);

// 4. Unconfigured Google/GitHub OAuth returns provider_not_configured gracefully
await runCheck(
  'Unconfigured Google and GitHub OAuth return provider_not_configured without fabricating a login',
  async () => {
    resetMockAuthState();
    const providers = await getAuthProviders({ apiMode: 'mock' });
    assert.equal(providers.smtp_otp, true);
    assert.equal(providers.smtp_dev_console_fallback, true);
    assert.equal(providers.google_oauth, false);
    assert.equal(providers.github_oauth, false);

    for (const provider of ['google', 'github']) {
      await assert.rejects(
        () => startOAuth(provider, { apiMode: 'mock' }),
        (err) =>
          err instanceof ApiError &&
          err.status === 503 &&
          err.code === 'provider_not_configured',
      );
      await assert.rejects(
        () =>
          exchangeOAuthCode(
            provider,
            { code: 'fake_code', state: 'fake_state' },
            { apiMode: 'mock' },
          ),
        (err) =>
          err instanceof ApiError &&
          err.status === 503 &&
          err.code === 'provider_not_configured',
      );
    }
  },
);

// 5. Hygiene check: zero .ts/.tsx, .env.example exists with zero secrets, .gitignore ignores .env
await runCheck(
  'src/web/ hygiene: zero .ts/.tsx files, .env.example exists secret-free, and .gitignore ignores .env',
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

    const envExamplePath = path.join(WEB_ROOT, '.env.example');
    assert.ok(fs.existsSync(envExamplePath), 'Missing src/web/.env.example');
    const envExample = fs.readFileSync(envExamplePath, 'utf8');
    assert.match(envExample, /VITE_API_BASE_URL=http:\/\/127\.0\.0\.1:8000/);
    assert.match(envExample, /VITE_API_MODE=mock/);
    assert.equal(/SMTP_PASS=|CLIENT_SECRET=|AIza|ghp_|sk-/.test(envExample), false, 'Real secret pattern detected in .env.example');

    const gitignorePath = path.join(WEB_ROOT, '.gitignore');
    assert.ok(fs.existsSync(gitignorePath), 'Missing src/web/.gitignore');
    const gitignore = fs.readFileSync(gitignorePath, 'utf8');
    assert.match(gitignore, /^\.env$/m, 'src/web/.gitignore must ignore .env');
    assert.match(gitignore, /^\.env\.local$/m, 'src/web/.gitignore must ignore .env.local');
  },
);

if (process.exitCode && process.exitCode !== 0) {
  process.exit(process.exitCode);
}

console.log('\nAll 5 web auth adapter & hygiene verification suites passed!');
