import {
  AlertCircle,
  Check,
  Clock,
  Eye,
  EyeOff,
  Info,
  Loader2,
  MailCheck,
  RefreshCw,
  ShieldCheck,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import { useAuth } from '../context/useAuth.js';
import {
  loginAccount,
  registerAccount,
  resendEmailOtp,
  startOAuth,
  validatePasswordStrength,
  verifyEmailOtp,
} from '../services/apiAdapter.js';

function formatCountdown(totalSeconds) {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function GoogleIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className="h-4 w-4 shrink-0"
      fill="none"
    >
      <path
        d="M21.35 11.1h-9.18v2.98h5.27c-.23 1.37-1.56 4.02-5.27 4.02-3.17 0-5.76-2.63-5.76-5.86s2.59-5.86 5.76-5.86c1.81 0 3.02.77 3.71 1.43l2.53-2.44C16.79 3.86 14.69 3 12.17 3 7.1 3 3 7.1 3 12.24s4.1 9.24 9.17 9.24c5.3 0 8.81-3.73 8.81-8.98 0-.6-.07-1.06-.15-1.4h.52Z"
        fill="currentColor"
      />
    </svg>
  );
}

function GitHubIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className="h-4 w-4 shrink-0"
      fill="currentColor"
    >
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M12 2C6.48 2 2 6.58 2 12.24c0 4.52 2.87 8.35 6.84 9.71.5.09.68-.22.68-.49 0-.24-.01-1.04-.01-1.89-2.78.62-3.37-1.2-3.37-1.2-.45-1.19-1.11-1.5-1.11-1.5-.91-.64.07-.63.07-.63 1 .07 1.53 1.06 1.53 1.06.89 1.57 2.34 1.12 2.91.85.09-.66.35-1.12.63-1.38-2.22-.26-4.56-1.14-4.56-5.08 0-1.12.39-2.04 1.03-2.76-.1-.26-.45-1.3.1-2.72 0 0 .84-.28 2.75 1.05A9.3 9.3 0 0 1 12 6.84c.85 0 1.7.12 2.5.35 1.91-1.33 2.75-1.05 2.75-1.05.55 1.42.2 2.46.1 2.72.64.72 1.03 1.64 1.03 2.76 0 3.95-2.34 4.82-4.57 5.07.36.32.68.94.68 1.9 0 1.38-.01 2.49-.01 2.83 0 .27.18.59.69.49A10.22 10.22 0 0 0 22 12.24C22 6.58 17.52 2 12 2Z"
      />
    </svg>
  );
}

export default function AuthModal() {
  const { authView } = useAuth();
  if (!authView) {
    return null;
  }
  return <AuthModalDialog key={authView} authView={authView} />;
}

function AuthModalDialog({ authView }) {
  const {
    authProviders,
    apiMode,
    apiBaseUrl,
    pendingEmail,
    otpMeta,
    callbackError,
    openAuth,
    closeAuth,
    completeAuth,
    startOtpVerification,
    updateOtpMeta,
    switchApiMode,
  } = useAuth();

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState(pendingEmail || '');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [otpCode, setOtpCode] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [resending, setResending] = useState(false);
  const [errorMessage, setErrorMessage] = useState(callbackError || null);
  const [infoMessage, setInfoMessage] = useState(null);
  const [oauthSetupNote, setOauthSetupNote] = useState(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const dialogRef = useRef(null);

  // Escape key closes modal + lock background scroll while open
  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        closeAuth();
      }
    };
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [closeAuth]);

  // Live 1s countdown ticker for OTP expiry & resend cooldown
  useEffect(() => {
    if (authView !== 'verify-otp' || !otpMeta?.issuedAtMs) {
      return undefined;
    }
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(timer);
  }, [authView, otpMeta?.issuedAtMs]);

  const passwordStrength = validatePasswordStrength(password);
  const elapsedSeconds = otpMeta?.issuedAtMs
    ? Math.max(0, Math.floor((nowMs - otpMeta.issuedAtMs) / 1000))
    : 0;
  const otpRemainingSeconds = otpMeta
    ? Math.max(0, otpMeta.expiresInSeconds - elapsedSeconds)
    : 0;
  const resendCooldownRemaining = otpMeta
    ? Math.max(0, otpMeta.resendCooldownSeconds - elapsedSeconds)
    : 0;

  const isMockMode = apiMode === 'mock';
  const modePillLabel = isMockMode
    ? 'Contract Mock v1.1'
    : `Live Backend (${apiBaseUrl.replace(/^https?:\/\//, '')})`;

  async function handleSignupSubmit(event) {
    event.preventDefault();
    setSubmitting(true);
    setErrorMessage(null);
    setInfoMessage(null);

    try {
      const res = await registerAccount(
        { fullName, email, password },
        { apiMode, apiBaseUrl },
      );
      startOtpVerification(res.email, res);
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : 'Could not create account. Please check your details.',
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function handleVerifyOtpSubmit(event) {
    event.preventDefault();
    setSubmitting(true);
    setErrorMessage(null);
    setInfoMessage(null);

    try {
      const session = await verifyEmailOtp(
        { email: pendingEmail, otpCode },
        { apiMode, apiBaseUrl },
      );
      completeAuth(
        session,
        `Email verified — signed in as ${session.user.full_name}. Welcome back to HireLoop AI.`,
      );
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : 'Verification failed. Please check the 6-digit code.',
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function handleResendOtp() {
    setResending(true);
    setErrorMessage(null);
    setInfoMessage(null);

    try {
      const res = await resendEmailOtp(
        { email: pendingEmail },
        { apiMode, apiBaseUrl },
      );
      updateOtpMeta(res);
      setOtpCode('');
      setNowMs(Date.now());
      setInfoMessage('A fresh 6-digit verification code has been issued.');
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : 'Could not resend verification code.',
      );
    } finally {
      setResending(false);
    }
  }

  async function handleLoginSubmit(event) {
    event.preventDefault();
    setSubmitting(true);
    setErrorMessage(null);
    setInfoMessage(null);

    try {
      const session = await loginAccount(
        { email, password },
        { apiMode, apiBaseUrl },
      );
      completeAuth(
        session,
        `Signed in as ${session.user.full_name || session.user.email}. Welcome back to HireLoop AI.`,
      );
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : 'Sign in failed. Please check your email and password.',
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function handleOAuthClick(provider) {
    setErrorMessage(null);
    const isConfigured =
      provider === 'google'
        ? Boolean(authProviders?.google_oauth)
        : Boolean(authProviders?.github_oauth);

    const providerLabel = provider === 'google' ? 'Google' : 'GitHub';
    const envVarName =
      provider === 'google' ? 'GOOGLE_CLIENT_ID' : 'GITHUB_CLIENT_ID';

    if (!isConfigured) {
      setOauthSetupNote((prev) =>
        prev?.provider === provider
          ? null
          : {
              provider,
              text: `${providerLabel} OAuth is not configured on this backend. Set ${envVarName} and ${envVarName.replace('_ID', '_SECRET')} in src/backend/.env (and switch to Live Backend) to enable live ${providerLabel} OAuth.`,
            },
      );
      return;
    }

    setSubmitting(true);
    setOauthSetupNote(null);
    try {
      const res = await startOAuth(provider, { apiMode, apiBaseUrl });
      if (res?.authorization_url) {
        window.location.assign(res.authorization_url);
      } else {
        setErrorMessage(
          `${providerLabel} OAuth did not return an authorization URL.`,
        );
      }
    } catch (error) {
      setOauthSetupNote({
        provider,
        text:
          error instanceof Error
            ? error.message
            : `${providerLabel} OAuth is currently unavailable.`,
      });
    } finally {
      setSubmitting(false);
    }
  }

  const headingText =
    authView === 'signup'
      ? 'Create your HireLoop AI account'
      : authView === 'verify-otp'
        ? 'Verify your email address'
        : 'Sign in to HireLoop AI';

  const subtitleText =
    authView === 'signup'
      ? 'Zero-cost account onboarding with 6-digit SMTP OTP verification.'
      : authView === 'verify-otp'
        ? `Enter the 6-digit code sent to ${pendingEmail || 'your email'}.`
        : 'Sign in to return to the landing page and unlock your Personal Document Vault.';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#040506]/82 p-4 backdrop-blur-md"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          closeAuth();
        }
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="hl-auth-title"
        className="hl-key-shadow relative max-h-[92vh] w-full max-w-[440px] overflow-y-auto rounded-[16px] bg-[#07080a] p-6 text-white"
      >
        {/* Top bar: Brand + API Mode Pill + Close */}
        <div className="flex items-center justify-between gap-2">
          <div className="inline-flex items-center gap-2">
            <span
              aria-hidden="true"
              className="flex h-6 w-6 items-center justify-center rounded-[6px] border border-white/10 bg-[#111214]"
            >
              <span className="h-2.5 w-2.5 rotate-45 rounded-[2px] bg-[#ff6363]" />
            </span>
            <span className="text-[13px] font-medium tracking-[0.008em] text-white">
              HireLoop AI
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => switchApiMode(isMockMode ? 'live' : 'mock')}
              title="Toggle between Contract Mock v1.1 and Live FastAPI Backend"
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-[6px] border border-[#2f3031] bg-[#1b1c1e] px-2 py-1 font-mono text-[10.5px] text-[#e6e6e6] transition hover:border-[#454647] hover:text-white"
            >
              <span
                aria-hidden="true"
                className={`h-1.5 w-1.5 rounded-full ${
                  isMockMode
                    ? 'bg-[#ff6363]'
                    : authProviders?.backend_reachable
                      ? 'bg-[#59d499]'
                      : 'bg-amber-400'
                }`}
              />
              <span className="max-w-[168px] truncate">{modePillLabel}</span>
            </button>

            <button
              type="button"
              onClick={closeAuth}
              aria-label="Close authentication modal"
              className="inline-flex cursor-pointer items-center justify-center rounded-[8px] border border-[#2f3031] bg-[#111214] p-1.5 text-[#9c9c9d] transition hover:border-[#454647] hover:text-white"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Heading */}
        <div className="mt-5">
          <h2
            id="hl-auth-title"
            className="text-[22px] leading-[1.2] font-medium tracking-[-0.01em] text-white"
          >
            {headingText}
          </h2>
          <p className="mt-1.5 text-[14px] leading-relaxed text-[#9c9c9d]">
            {subtitleText}
          </p>
        </div>

        {/* Live mode offline warning if backend is unreachable */}
        {!isMockMode && authProviders?.error && (
          <div className="mt-4 flex items-start gap-2 rounded-[8px] border border-amber-400/30 bg-amber-500/10 px-3 py-2.5 text-[12px] leading-snug text-amber-200">
            <Info
              className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-300"
              aria-hidden="true"
            />
            <span>
              {authProviders.error} Click the mode badge above to switch to
              Contract Mock v1.1 for offline evaluation.
            </span>
          </div>
        )}

        {/* Inline Error Alert */}
        {errorMessage && (
          <div
            role="alert"
            className="mt-4 flex items-start gap-2 rounded-[8px] border border-[#ff6363]/40 bg-[#452324]/70 px-3 py-2.5 text-[12.5px] leading-snug text-white"
          >
            <AlertCircle
              className="mt-0.5 h-4 w-4 shrink-0 text-[#ff6363]"
              aria-hidden="true"
            />
            <span>{errorMessage}</span>
          </div>
        )}

        {/* Inline Info Banner */}
        {infoMessage && (
          <div className="mt-4 flex items-start gap-2 rounded-[8px] border border-[#59d499]/35 bg-[#59d499]/10 px-3 py-2.5 text-[12.5px] leading-snug text-[#59d499]">
            <ShieldCheck
              className="mt-0.5 h-4 w-4 shrink-0"
              aria-hidden="true"
            />
            <span>{infoMessage}</span>
          </div>
        )}

        {/* VIEW 1: SIGN UP */}
        {authView === 'signup' && (
          <form onSubmit={handleSignupSubmit} className="mt-5 space-y-4">
            <div>
              <label
                htmlFor="hl-signup-name"
                className="block text-[12.5px] font-medium text-[#e6e6e6]"
              >
                Full Name
              </label>
              <input
                id="hl-signup-name"
                type="text"
                autoComplete="name"
                required
                value={fullName}
                onChange={(event) => setFullName(event.target.value)}
                placeholder="Aarav Sharma"
                className="hl-input-well mt-1.5 w-full px-3 py-2.5 text-[15px]"
              />
            </div>

            <div>
              <label
                htmlFor="hl-signup-email"
                className="block text-[12.5px] font-medium text-[#e6e6e6]"
              >
                Email Address
              </label>
              <input
                id="hl-signup-email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="aarav.sharma.synthetic@example.com"
                className="hl-input-well mt-1.5 w-full px-3 py-2.5 text-[15px]"
              />
            </div>

            <div>
              <label
                htmlFor="hl-signup-password"
                className="block text-[12.5px] font-medium text-[#e6e6e6]"
              >
                Password
              </label>
              <div className="relative mt-1.5">
                <input
                  id="hl-signup-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  required
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  placeholder="Minimum 10 chars, letter + number"
                  className="hl-input-well w-full py-2.5 pr-10 pl-3 text-[15px]"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute inset-y-0 right-2 inline-flex cursor-pointer items-center px-1.5 text-[#9c9c9d] hover:text-white"
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Eye className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
              </div>

              {/* Live minimum-requirements checklist */}
              <ul
                aria-label="Password requirements"
                className="mt-2.5 space-y-1 text-[12px]"
              >
                {[
                  {
                    met: passwordStrength.hasMinLength,
                    label: 'At least 10 characters',
                  },
                  {
                    met: passwordStrength.hasLetter,
                    label: 'Contains at least one letter (A–Z)',
                  },
                  {
                    met: passwordStrength.hasNumber,
                    label: 'Contains at least one number (0–9)',
                  },
                ].map((rule) => (
                  <li
                    key={rule.label}
                    className={`flex items-center gap-1.5 ${
                      rule.met ? 'text-[#59d499]' : 'text-[#6a6b6c]'
                    }`}
                  >
                    <Check
                      className={`h-3.5 w-3.5 ${
                        rule.met ? 'opacity-100' : 'opacity-35'
                      }`}
                      aria-hidden="true"
                    />
                    <span>{rule.label}</span>
                  </li>
                ))}
              </ul>
            </div>

            <button
              type="submit"
              disabled={submitting || !passwordStrength.isValid}
              className="hl-btn-mist flex w-full cursor-pointer items-center justify-center gap-2 px-4 py-2.5 text-[14px]"
            >
              {submitting && (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              )}
              <span>{submitting ? 'Creating Account...' : 'Create Account'}</span>
            </button>
          </form>
        )}

        {/* VIEW 2: EMAIL OTP VERIFICATION */}
        {authView === 'verify-otp' && (
          <form onSubmit={handleVerifyOtpSubmit} className="mt-5 space-y-4">
            {/* Explicitly labeled Local Dev Mock OTP banner (never present in live prod responses) */}
            {isMockMode && otpMeta?.mockDevNotice && (
              <div className="rounded-[10px] border border-[#363739] bg-[#111214] p-3">
                <div className="flex items-center gap-1.5 font-mono text-[10.5px] tracking-wider text-[#e6e6e6] uppercase">
                  <MailCheck
                    className="h-3.5 w-3.5 text-[#59d499]"
                    aria-hidden="true"
                  />
                  <span>Simulated SMTP Console (Dev Mock)</span>
                </div>
                <p className="mt-1.5 text-[12px] leading-relaxed text-[#9c9c9d]">
                  {otpMeta.mockDevNotice}
                </p>
              </div>
            )}

            <div>
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="hl-otp-code"
                  className="block text-[12.5px] font-medium text-[#e6e6e6]"
                >
                  6-Digit Verification Code
                </label>
                <span className="inline-flex items-center gap-1 font-mono text-[11px] text-[#9c9c9d]">
                  <Clock className="h-3 w-3" aria-hidden="true" />
                  <span>
                    {otpRemainingSeconds > 0
                      ? `Expires in ${formatCountdown(otpRemainingSeconds)}`
                      : 'Code expired'}
                  </span>
                </span>
              </div>

              <input
                id="hl-otp-code"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                required
                value={otpCode}
                onChange={(event) => {
                  const digitsOnly = event.target.value
                    .replace(/\D/g, '')
                    .slice(0, 6);
                  setOtpCode(digitsOnly);
                }}
                placeholder="000000"
                className="hl-input-well mt-1.5 w-full px-3 py-3 text-center font-mono text-[20px] tracking-[0.35em]"
              />
            </div>

            <button
              type="submit"
              disabled={submitting || otpCode.length !== 6}
              className="hl-btn-mist flex w-full cursor-pointer items-center justify-center gap-2 px-4 py-2.5 text-[14px]"
            >
              {submitting && (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              )}
              <span>
                {submitting
                  ? 'Verifying Code...'
                  : 'Verify & Return to HireLoop AI'}
              </span>
            </button>

            <div className="flex items-center justify-between gap-2 pt-1">
              <button
                type="button"
                onClick={handleResendOtp}
                disabled={resending || resendCooldownRemaining > 0}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-[8px] border border-[#2f3031] bg-[#111214] px-3 py-1.5 text-[12.5px] font-medium text-[#e6e6e6] transition hover:border-[#454647] hover:text-white disabled:cursor-not-allowed disabled:opacity-45"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${resending ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                <span>
                  {resendCooldownRemaining > 0
                    ? `Resend Code (${resendCooldownRemaining}s)`
                    : 'Resend Code'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => openAuth('signup')}
                className="cursor-pointer text-[12.5px] text-[#9c9c9d] hover:text-white"
              >
                Change email
              </button>
            </div>
          </form>
        )}

        {/* VIEW 3: LOGIN */}
        {authView === 'login' && (
          <form onSubmit={handleLoginSubmit} className="mt-5 space-y-4">
            <div>
              <label
                htmlFor="hl-login-email"
                className="block text-[12.5px] font-medium text-[#e6e6e6]"
              >
                Email Address
              </label>
              <input
                id="hl-login-email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="aarav.sharma.synthetic@example.com"
                className="hl-input-well mt-1.5 w-full px-3 py-2.5 text-[15px]"
              />
            </div>

            <div>
              <label
                htmlFor="hl-login-password"
                className="block text-[12.5px] font-medium text-[#e6e6e6]"
              >
                Password
              </label>
              <div className="relative mt-1.5">
                <input
                  id="hl-login-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  placeholder="Enter your password"
                  className="hl-input-well w-full py-2.5 pr-10 pl-3 text-[15px]"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute inset-y-0 right-2 inline-flex cursor-pointer items-center px-1.5 text-[#9c9c9d] hover:text-white"
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Eye className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="hl-btn-mist flex w-full cursor-pointer items-center justify-center gap-2 px-4 py-2.5 text-[14px]"
            >
              {submitting && (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              )}
              <span>{submitting ? 'Signing In...' : 'Sign In'}</span>
            </button>
          </form>
        )}

        {/* Provider-Aware OAuth Buttons (Login & Sign Up views) */}
        {(authView === 'login' || authView === 'signup') && (
          <div className="mt-5">
            <div className="relative flex items-center justify-center">
              <span className="h-px w-full bg-[#2f3031]" aria-hidden="true" />
              <span className="bg-[#07080a] px-3 font-mono text-[10.5px] tracking-wider text-[#6a6b6c] uppercase">
                or continue with
              </span>
              <span className="h-px w-full bg-[#2f3031]" aria-hidden="true" />
            </div>

            <div className="mt-4 grid grid-cols-2 gap-2.5">
              {[
                {
                  id: 'google',
                  label: 'Google',
                  enabled: Boolean(authProviders?.google_oauth),
                  Icon: GoogleIcon,
                },
                {
                  id: 'github',
                  label: 'GitHub',
                  enabled: Boolean(authProviders?.github_oauth),
                  Icon: GitHubIcon,
                },
              ].map(({ id, label, enabled, Icon }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => handleOAuthClick(id)}
                  aria-disabled={!enabled}
                  className={`flex cursor-pointer items-center justify-between gap-2 rounded-[8px] border px-3 py-2 text-[13px] font-medium transition ${
                    enabled
                      ? 'border-[#363739] bg-[#111214] text-white hover:border-[#9c9c9d] hover:bg-[#1b1c1e]'
                      : 'border-[#2f3031] bg-[#111214]/70 text-[#9c9c9d] hover:border-[#454647] hover:text-[#e6e6e6]'
                  }`}
                >
                  <span className="inline-flex items-center gap-2">
                    <Icon />
                    <span>{label}</span>
                  </span>
                  {!enabled && (
                    <span className="rounded-[6px] bg-[#1b1c1e] px-1.5 py-0.5 font-mono text-[9.5px] text-[#9c9c9d]">
                      Setup
                    </span>
                  )}
                </button>
              ))}
            </div>

            {oauthSetupNote && (
              <div className="mt-3 rounded-[8px] border border-[#363739] bg-[#111214] px-3 py-2.5 text-[12px] leading-relaxed text-[#9c9c9d]">
                {oauthSetupNote.text}
              </div>
            )}
          </div>
        )}

        {/* View switcher footer */}
        <div className="mt-6 border-t border-white/[0.08] pt-4 text-center text-[13px] text-[#9c9c9d]">
          {authView === 'signup' ? (
            <>
              Already have an account?{' '}
              <button
                type="button"
                onClick={() => openAuth('login')}
                className="cursor-pointer font-medium text-white underline-offset-4 hover:underline"
              >
                Sign in
              </button>
            </>
          ) : authView === 'login' ? (
            <>
              New to HireLoop AI?{' '}
              <button
                type="button"
                onClick={() => openAuth('signup')}
                className="cursor-pointer font-medium text-white underline-offset-4 hover:underline"
              >
                Create an account
              </button>
            </>
          ) : (
            <>
              Already verified?{' '}
              <button
                type="button"
                onClick={() => openAuth('login')}
                className="cursor-pointer font-medium text-white underline-offset-4 hover:underline"
              >
                Sign in
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
