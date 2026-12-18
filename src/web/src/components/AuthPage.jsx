import {
  AlertCircle,
  ArrowLeft,
  Check,
  Clock,
  Eye,
  EyeOff,
  Info,
  Loader2,
  MailCheck,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import { useEffect, useState } from 'react';

import { useAuth } from '../context/useAuth.js';
import {
  loginAccount,
  registerAccount,
  resendEmailOtp,
  startOAuth,
  validatePasswordStrength,
  verifyEmailOtp,
} from '../services/apiAdapter.js';
import HireLoopMark from './HireLoopMark.jsx';

function formatCountdown(totalSeconds) {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function GoogleMulticolorIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className="h-[18px] w-[18px] shrink-0"
      fill="none"
    >
      <path
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09Z"
        fill="#4285F4"
      />
      <path
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23Z"
        fill="#34A853"
      />
      <path
        d="M5.84 14.09a6.97 6.97 0 0 1 0-4.18V7.07H2.18A11 11 0 0 0 1 12c0 1.78.43 3.45 1.18 4.93l3.66-2.84Z"
        fill="#FBBC05"
      />
      <path
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53Z"
        fill="#EA4335"
      />
    </svg>
  );
}

function GitHubIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className="h-[18px] w-[18px] shrink-0"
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

export default function AuthPage({ view = 'login' }) {
  const safeView =
    view === 'signup' || view === 'verify-otp' ? view : 'login';
  return <AuthSplitScreen authView={safeView} />;
}

function AuthSplitScreen({ authView }) {
  const {
    authProviders,
    isLoadingProviders,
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

  const [prevAuthView, setPrevAuthView] = useState(authView);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState(pendingEmail || '');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [otpCode, setOtpCode] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [oauthBusyProvider, setOauthBusyProvider] = useState(null);
  const [resending, setResending] = useState(false);
  const [errorMessage, setErrorMessage] = useState(null);
  const [dismissedCallbackError, setDismissedCallbackError] = useState(false);
  const [infoMessage, setInfoMessage] = useState(null);
  const [oauthFeedback, setOauthFeedback] = useState(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  if (authView !== prevAuthView) {
    setPrevAuthView(authView);
    setPassword('');
    setShowPassword(false);
    setOtpCode('');
    setErrorMessage(null);
    setDismissedCallbackError(false);
    setInfoMessage(null);
    setOauthFeedback(null);
    if (pendingEmail) {
      setEmail(pendingEmail);
    }
  }

  useEffect(() => {
    if (typeof window === 'undefined') {
      return undefined;
    }
    const handleKeyDown = (event) => {
      if (event.key !== 'Escape' || submitting || oauthBusyProvider) {
        return;
      }
      const activeTag = document.activeElement?.tagName;
      if (activeTag === 'INPUT' || activeTag === 'TEXTAREA') {
        document.activeElement.blur();
        return;
      }
      closeAuth();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [closeAuth, oauthBusyProvider, submitting]);

  const activeErrorMessage =
    errorMessage || (dismissedCallbackError ? null : callbackError);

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

  async function handleSignupSubmit(event) {
    event.preventDefault();
    setSubmitting(true);
    setErrorMessage(null);
    setDismissedCallbackError(true);
    setInfoMessage(null);
    setOauthFeedback(null);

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
        { email: pendingEmail || email, otpCode },
        { apiMode, apiBaseUrl },
      );
      completeAuth(
        session,
        `Welcome to HireLoop AI, ${session.user.full_name}! Your email is verified and your workspace is ready.`,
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
        { email: pendingEmail || email },
        { apiMode, apiBaseUrl },
      );
      updateOtpMeta(res);
      setOtpCode('');
      setNowMs(Date.now());
      setInfoMessage(
        'A fresh 6-digit verification code has been sent to your email.',
      );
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
    setDismissedCallbackError(true);
    setInfoMessage(null);
    setOauthFeedback(null);

    try {
      const session = await loginAccount(
        { email, password },
        { apiMode, apiBaseUrl },
      );
      completeAuth(
        session,
        `Welcome back, ${session.user.full_name || session.user.email}! You are signed in to HireLoop AI.`,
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
    setDismissedCallbackError(true);
    setOauthFeedback(null);

    const isConfigured =
      provider === 'google'
        ? Boolean(authProviders?.google_oauth)
        : Boolean(authProviders?.github_oauth);
    const providerLabel = provider === 'google' ? 'Google' : 'GitHub';

    if (!isConfigured) {
      setOauthFeedback(
        isMockMode
          ? `${providerLabel} OAuth requires Live backend mode with ${providerLabel} credentials configured. Continue with email below or switch to Live.`
          : `${providerLabel} sign-in is not configured on this server yet. Please continue with your email and password.`,
      );
      return;
    }

    setOauthBusyProvider(provider);
    try {
      const res = await startOAuth(provider, { apiMode, apiBaseUrl });
      if (res?.authorization_url) {
        window.location.assign(res.authorization_url);
      } else {
        setOauthFeedback(
          `${providerLabel} sign-in could not be started right now. Please try again.`,
        );
      }
    } catch (error) {
      setOauthFeedback(
        error instanceof Error
          ? error.message
          : `${providerLabel} sign-in is currently unavailable.`,
      );
    } finally {
      setOauthBusyProvider(null);
    }
  }

  const leftHeading =
    authView === 'signup'
      ? 'Create your free account'
      : authView === 'verify-otp'
        ? 'Verify your email'
        : 'Welcome Back';

  const leftSubtitle =
    authView === 'signup'
      ? 'Sync your Document Vault, autofill career portals, and tailor verified PDF resumes.'
      : authView === 'verify-otp'
        ? `Enter the 6-digit verification code sent to ${pendingEmail || email || 'your email'}.`
        : 'Sign in to access your Document Vault, Browser Extension, and Career Job Portal.';

  const otpTargetEmail = pendingEmail || email || 'your email';

  const rightHeading =
    authView === 'login' ? 'Built for Modern Careers' : 'Why HireLoop AI';

  const oauthButtons = [
    {
      id: 'google',
      label: 'Continue with Google',
      enabled: Boolean(authProviders?.google_oauth),
      Icon: GoogleMulticolorIcon,
    },
    {
      id: 'github',
      label: 'Continue with GitHub',
      enabled: Boolean(authProviders?.github_oauth),
      Icon: GitHubIcon,
    },
  ];

  return (
    <div className="hl-backdrop-enter grid min-h-screen w-full grid-cols-1 text-[#f4efe2] lg:grid-cols-2">
      {/* LEFT PANEL (50% desktop, 100% mobile) — Obsidian Night #03110c */}
      <section className="flex min-h-screen flex-col justify-between px-4 py-6 sm:px-12 sm:py-7 lg:px-14 xl:px-20">
        {/* Top Bar: Clickable Wordmark + Back to Home + Subtle Mode Indicator */}
        <header className="mx-auto flex w-full max-w-[460px] items-center justify-between gap-2 sm:gap-3">
          <button
            type="button"
            onClick={closeAuth}
            className="hl-press inline-flex shrink-0 cursor-pointer items-center gap-2 rounded-full py-1 pr-2 text-left hover:opacity-80 sm:gap-2.5"
          >
            <HireLoopMark
              size={24}
              dotCount={16}
              dotRadius={1.35}
              ringRadius={10}
              color="#D9FE9A"
              spinning
            />
            <span className="hl-serif hl-wordmark text-[22px] leading-none tracking-[-0.03em] text-[#f4efe2] sm:text-[26px]">
              hireloop
            </span>
          </button>

          <div className="flex shrink-0 items-center gap-2 sm:gap-3">
            <button
              type="button"
              onClick={() => switchApiMode(isMockMode ? 'live' : 'mock')}
              title={
                isMockMode
                  ? 'Offline Demo Mode — click to switch to Live FastAPI backend'
                  : `Live backend (${apiBaseUrl})`
              }
              className="hl-press inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full border border-[#f4efe2]/12 px-2.5 py-1 font-mono text-[10.5px] tracking-[0.06em] text-[#f4efe2]/75 uppercase hover:border-[#f4efe2]/25 hover:text-[#f4efe2]"
            >
              <span
                aria-hidden="true"
                className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                  isMockMode
                    ? 'bg-[#D9714A]'
                    : isLoadingProviders
                      ? 'bg-[#7FB59A]/50'
                      : authProviders?.backend_reachable
                        ? 'bg-[#D9FE9A]'
                        : 'bg-[#f5b324]'
                }`}
              />
              <span>{isMockMode ? 'Demo' : 'Live'}</span>
            </button>

            <button
              type="button"
              onClick={closeAuth}
              className="hl-press inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-full px-2 py-1 text-[12.5px] whitespace-nowrap text-[#7FB59A] hover:text-[#f4efe2]"
            >
              <ArrowLeft className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Back to home</span>
            </button>
          </div>
        </header>

        {/* Main Centered Form Column */}
        <main className="hl-modal-enter mx-auto my-auto w-full max-w-[432px] py-8 sm:py-10">
          {/* Segmented Sign In / Create Account Track */}
          {authView === 'login' || authView === 'signup' ? (
            <div
              role="tablist"
              aria-label="Authentication mode"
              className="mb-7 grid grid-cols-2 rounded-full border border-[var(--line)] bg-black/25 p-1 shadow-[inset_0_1px_3px_rgba(0,0,0,0.45)]"
            >
              <button
                type="button"
                role="tab"
                aria-selected={authView === 'login'}
                onClick={() => openAuth('login')}
                className={`hl-press cursor-pointer rounded-full border py-2 text-[13.5px] font-medium tracking-[-0.011em] ${
                  authView === 'login'
                    ? 'border-transparent bg-[#f4efe214] text-[#f4efe2] shadow-[inset_0_1px_0_rgba(244,239,226,0.06)]'
                    : 'border-transparent bg-transparent text-[#f4efe2]/60 hover:text-[#f4efe2]'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={authView === 'signup'}
                onClick={() => openAuth('signup')}
                className={`hl-press cursor-pointer rounded-full border py-2 text-[13.5px] font-medium tracking-[-0.011em] ${
                  authView === 'signup'
                    ? 'border-transparent bg-[#f4efe214] text-[#f4efe2] shadow-[inset_0_1px_0_rgba(244,239,226,0.06)]'
                    : 'border-transparent bg-transparent text-[#f4efe2]/60 hover:text-[#f4efe2]'
                }`}
              >
                Create Account
              </button>
            </div>
          ) : (
            <div className="mb-4">
              <span className="hl-meta-tag hl-meta-tag-green">
                Email verification
              </span>
            </div>
          )}

          <div key={authView} className="hl-panel-fade">
            <h1 className="text-balance text-[32px] leading-[1.05] tracking-[-0.04em] text-[#f4efe2] sm:text-[40px]">
              {leftHeading}
            </h1>
            <p className="mt-2.5 text-[14.5px] leading-[1.55] text-[#f4efe2]/65">
              {authView === 'verify-otp' ? (
                <>
                  Enter the 6-digit verification code sent to{' '}
                  <span className="font-medium text-[#D9FE9A] [overflow-wrap:anywhere]">
                    {otpTargetEmail}
                  </span>
                  .
                </>
              ) : (
                leftSubtitle
              )}
            </p>

            {activeErrorMessage && (
              <div
                role="alert"
                className="hl-panel-fade mt-5 flex items-start gap-2.5 rounded-[14px] border border-[#e5484d]/45 bg-[#e5484d]/15 px-3.5 py-2.5 font-mono text-[12.5px] leading-snug text-[#fca5a5]"
              >
                <AlertCircle
                  className="mt-0.5 h-4 w-4 shrink-0"
                  aria-hidden="true"
                />
                <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                  {activeErrorMessage}
                </span>
              </div>
            )}

            {infoMessage && (
              <div
                role="status"
                className="hl-panel-fade mt-5 flex items-start gap-2.5 rounded-[14px] border border-[#34c77b]/45 bg-[#17663d]/35 px-3.5 py-2.5 font-mono text-[12.5px] leading-snug text-[#D9FE9A]"
              >
                <ShieldCheck
                  className="mt-0.5 h-4 w-4 shrink-0"
                  aria-hidden="true"
                />
                <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                  {infoMessage}
                </span>
              </div>
            )}

            {/* VIEW 1: SIGN UP */}
            {authView === 'signup' && (
              <form onSubmit={handleSignupSubmit} className="mt-6 space-y-4">
                <div>
                  <label
                    htmlFor="hl-signup-name"
                    className="block text-[12.5px] font-medium text-[#f4efe2]/60"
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
                    placeholder="Enter your full name"
                    className="hl-input-well mt-1.5 w-full px-4 py-3 text-[14px]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="hl-signup-email"
                    className="block text-[12.5px] font-medium text-[#f4efe2]/60"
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
                    placeholder="you@example.com"
                    className="hl-input-well mt-1.5 w-full px-4 py-3 text-[14px]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="hl-signup-password"
                    className="block text-[12.5px] font-medium text-[#f4efe2]/60"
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
                      placeholder="At least 10 characters with a letter & number"
                      className="hl-input-well w-full py-3 pr-11 pl-4 text-[14px]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={
                        showPassword ? 'Hide password' : 'Show password'
                      }
                      className="hl-press absolute top-1/2 right-2 inline-flex h-8 w-8 -translate-y-1/2 cursor-pointer items-center justify-center rounded-[8px] text-[#f4efe2]/55 hover:text-[#f4efe2]"
                    >
                      {showPassword ? (
                        <EyeOff className="h-4 w-4" aria-hidden="true" />
                      ) : (
                        <Eye className="h-4 w-4" aria-hidden="true" />
                      )}
                    </button>
                  </div>

                  <ul
                    aria-label="Password requirements"
                    className="mt-2.5 space-y-1 font-mono text-[12px]"
                  >
                    {[
                      {
                        met: passwordStrength.hasMinLength,
                        label: 'At least 10 characters',
                      },
                      {
                        met: passwordStrength.hasLetter,
                        label: 'Contains at least one letter (A-Z)',
                      },
                      {
                        met: passwordStrength.hasNumber,
                        label: 'Contains at least one number (0-9)',
                      },
                    ].map((rule) => (
                      <li
                        key={rule.label}
                        className={`flex items-center gap-1.5 transition-colors duration-150 ${
                          rule.met ? 'text-[#D9FE9A]' : 'text-[#f4efe2]/50'
                        }`}
                      >
                        <Check
                          className={`h-3.5 w-3.5 shrink-0 ${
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
                  className="hl-btn-blue mt-2 min-h-[46px] w-full cursor-pointer py-3.5 text-[14.5px]"
                >
                  {submitting && (
                    <Loader2
                      className="h-4 w-4 shrink-0 animate-spin"
                      aria-hidden="true"
                    />
                  )}
                  <span>
                    {submitting ? 'Creating account...' : 'Create account'}
                  </span>
                </button>
              </form>
            )}

            {/* VIEW 2: EMAIL OTP VERIFICATION */}
            {authView === 'verify-otp' && (
              <form onSubmit={handleVerifyOtpSubmit} className="mt-6 space-y-4">
                {isMockMode && otpMeta?.mockDevNotice && (
                  <div className="rounded-[16px] border border-[#7FB59A]/30 bg-[#062014] p-4">
                    <div className="flex items-center gap-1.5 font-mono text-[11px] tracking-[0.06em] text-[#D9FE9A] uppercase">
                      <MailCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>Demo Verification Code</span>
                    </div>
                    <p className="mt-1.5 font-mono text-[12.5px] leading-relaxed text-[#f4efe2]/90 [overflow-wrap:anywhere]">
                      {otpMeta.mockDevNotice}
                    </p>
                  </div>
                )}

                {!pendingEmail && (
                  <div>
                    <label
                      htmlFor="hl-otp-email"
                      className="block text-[12.5px] font-medium text-[#f4efe2]/60"
                    >
                      Email Address
                    </label>
                    <input
                      id="hl-otp-email"
                      type="email"
                      autoComplete="email"
                      required
                      value={email}
                      onChange={(event) => setEmail(event.target.value)}
                      placeholder="you@example.com"
                      className="hl-input-well mt-1.5 w-full px-4 py-3 text-[14px]"
                    />
                  </div>
                )}

                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label
                      htmlFor="hl-otp-code"
                      className="block text-[12.5px] font-medium text-[#f4efe2]/60"
                    >
                      6-Digit Verification Code
                    </label>
                    <span
                      className={`hl-meta-tag hl-tabular gap-1 ${
                        otpRemainingSeconds > 0
                          ? 'hl-meta-tag-green'
                          : 'hl-meta-tag-amber'
                      }`}
                    >
                      <Clock className="h-3 w-3 shrink-0" aria-hidden="true" />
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
                    placeholder="123456"
                    className="hl-input-well hl-tabular mt-2 w-full py-3.5 pr-3 pl-[calc(0.75rem+0.38em)] text-center font-mono text-[24px] tracking-[0.38em]"
                  />
                </div>

                <button
                  type="submit"
                  disabled={submitting || otpCode.length !== 6}
                  className="hl-btn-blue min-h-[46px] w-full cursor-pointer py-3.5 text-[14.5px]"
                >
                  {submitting && (
                    <Loader2
                      className="h-4 w-4 shrink-0 animate-spin"
                      aria-hidden="true"
                    />
                  )}
                  <span>
                    {submitting ? 'Verifying code...' : 'Verify & continue'}
                  </span>
                </button>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <button
                    type="button"
                    onClick={handleResendOtp}
                    disabled={resending || resendCooldownRemaining > 0}
                    className="hl-btn-subtle hl-tabular cursor-pointer px-4 py-2 text-[11.5px]"
                  >
                    <RefreshCw
                      className={`h-3.5 w-3.5 shrink-0 ${resending ? 'animate-spin' : ''}`}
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
                    className="hl-press cursor-pointer rounded-full px-2.5 py-1 font-mono text-[12px] text-[#7FB59A] hover:text-[#f4efe2]"
                  >
                    Change email
                  </button>
                </div>
              </form>
            )}

            {/* VIEW 3: LOGIN */}
            {authView === 'login' && (
              <form onSubmit={handleLoginSubmit} className="mt-6 space-y-4">
                <div>
                  <label
                    htmlFor="hl-login-email"
                    className="block text-[12.5px] font-medium text-[#f4efe2]/60"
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
                    placeholder="you@example.com"
                    className="hl-input-well mt-1.5 w-full px-4 py-3 text-[14px]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="hl-login-password"
                    className="block text-[12.5px] font-medium text-[#f4efe2]/60"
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
                      className="hl-input-well w-full py-3 pr-11 pl-4 text-[14px]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={
                        showPassword ? 'Hide password' : 'Show password'
                      }
                      className="hl-press absolute top-1/2 right-2 inline-flex h-8 w-8 -translate-y-1/2 cursor-pointer items-center justify-center rounded-[8px] text-[#f4efe2]/55 hover:text-[#f4efe2]"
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
                  className="hl-btn-blue mt-2 min-h-[46px] w-full cursor-pointer py-3.5 text-[14.5px]"
                >
                  {submitting && (
                    <Loader2
                      className="h-4 w-4 shrink-0 animate-spin"
                      aria-hidden="true"
                    />
                  )}
                  <span>{submitting ? 'Logging in...' : 'Log in'}</span>
                </button>
              </form>
            )}

            {/* Single-line 'or' divider + Stacked Secondary OAuth Buttons */}
            {(authView === 'login' || authView === 'signup') && (
              <div className="mt-6">
                <div className="flex items-center gap-3.5">
                  <span
                    className="h-px flex-1 bg-[#f4efe2]/12"
                    aria-hidden="true"
                  />
                  <span className="shrink-0 text-[12.5px] text-[#f4efe2]/45">
                    or continue with
                  </span>
                  <span
                    className="h-px flex-1 bg-[#f4efe2]/12"
                    aria-hidden="true"
                  />
                </div>

                <div className="mt-4 flex flex-col gap-2.5">
                  {oauthButtons.map(({ id, label, enabled, Icon }) => {
                    const isBusy = oauthBusyProvider === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => handleOAuthClick(id)}
                        disabled={Boolean(oauthBusyProvider) || submitting}
                        data-configured={
                          isLoadingProviders || enabled ? 'true' : 'false'
                        }
                        aria-disabled={
                          !isLoadingProviders && !enabled && !isBusy
                            ? 'true'
                            : undefined
                        }
                        className="hl-oauth-btn cursor-pointer"
                      >
                        {isBusy ? (
                          <Loader2
                            className="h-4 w-4 shrink-0 animate-spin"
                            aria-hidden="true"
                          />
                        ) : (
                          <Icon />
                        )}
                        <span>{isBusy ? 'Redirecting...' : label}</span>
                      </button>
                    );
                  })}
                </div>

                {oauthFeedback && (
                  <div
                    role="status"
                    className="hl-panel-fade mt-3.5 rounded-[14px] border border-[#7FB59A]/30 bg-[#f4efe2]/[0.04] px-3.5 py-2.5 text-[12.5px] leading-relaxed text-[#f4efe2]/78 [overflow-wrap:anywhere]"
                  >
                    {oauthFeedback}
                  </div>
                )}
              </div>
            )}

            {/* Calm Non-Jumping Backend Unreachable Status (below form so inputs never shift) */}
            {!isMockMode && !isLoadingProviders && authProviders?.error && (
              <div
                role="status"
                className="hl-panel-fade mt-4 flex items-start gap-2 rounded-[14px] border border-[#f5b324]/45 bg-[#f5b324]/14 px-3.5 py-2.5 font-mono text-[12px] leading-snug text-[#fde68a]"
              >
                <Info
                  className="mt-0.5 h-3.5 w-3.5 shrink-0"
                  aria-hidden="true"
                />
                <span className="min-w-0 flex-1">
                  Could not reach the HireLoop backend. Start the local FastAPI
                  server or switch to Demo mode.
                </span>
              </div>
            )}

            {/* Bottom Auth View Switch Link */}
            <p className="mt-7 text-center text-[13.5px] text-[#f4efe2]/60">
              {authView === 'signup' ? (
                <>
                  Already have an account?{' '}
                  <button
                    type="button"
                    onClick={() => openAuth('login')}
                    className="hl-press cursor-pointer font-medium text-[#f4efe2] underline decoration-[#f4efe2]/30 underline-offset-4 hover:decoration-[#f4efe2]"
                  >
                    Log in
                  </button>
                </>
              ) : authView === 'login' ? (
                <>
                  Don&apos;t have an account?{' '}
                  <button
                    type="button"
                    onClick={() => openAuth('signup')}
                    className="hl-press cursor-pointer font-medium text-[#f4efe2] underline decoration-[#f4efe2]/30 underline-offset-4 hover:decoration-[#f4efe2]"
                  >
                    Sign up
                  </button>
                </>
              ) : (
                <>
                  Already verified?{' '}
                  <button
                    type="button"
                    onClick={() => openAuth('login')}
                    className="hl-press cursor-pointer font-medium text-[#f4efe2] underline decoration-[#f4efe2]/30 underline-offset-4 hover:decoration-[#f4efe2]"
                  >
                    Log in
                  </button>
                </>
              )}
            </p>
          </div>
        </main>

        {/* Minimal Quiet Footer Line */}
        <div className="mx-auto w-full max-w-[460px] text-center text-[12px] text-[#f4efe2]/40">
          Local-first career autofill &middot; Private per-user Document Vault
        </div>
      </section>

      {/* RIGHT PANEL — editorial obsidian-emerald showcase */}
      <AuthShowcase />
    </div>
  );
}

function EmblemNode({ cx, cy, delay }) {
  return (
    <circle
      className="hl-emblem-node"
      cx={cx}
      cy={cy}
      r="3.2"
      fill="#D9FE9A"
      style={{ animationDelay: `${delay}s` }}
    />
  );
}

const EMBLEM_NODES = [
  [120, 62, 0],
  [86, 84, 0.5],
  [154, 82, 1.1],
  [70, 120, 1.6],
  [120, 108, 0.3],
  [170, 122, 2.1],
  [92, 152, 0.9],
  [148, 154, 1.8],
  [120, 182, 1.3],
];

const EMBLEM_LINKS = [
  [0, 1],
  [0, 2],
  [1, 3],
  [1, 4],
  [2, 4],
  [2, 5],
  [3, 6],
  [4, 6],
  [4, 7],
  [5, 7],
  [6, 8],
  [7, 8],
];

function NeuralEmblem() {
  return (
    <svg
      viewBox="0 0 240 240"
      role="img"
      aria-label="Glowing neural fingerprint emblem"
      className="h-full w-full"
      fill="none"
    >
      <defs>
        <radialGradient id="hl-emblem-glow" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#D9FE9A" stopOpacity="0.28" />
          <stop offset="45%" stopColor="#17663d" stopOpacity="0.28" />
          <stop offset="100%" stopColor="#17663d" stopOpacity="0" />
        </radialGradient>
      </defs>
      <circle cx="120" cy="120" r="118" fill="url(#hl-emblem-glow)" />
      {[
        { rx: 108, ry: 108, dash: '2 7', rev: false, o: 0.22 },
        { rx: 92, ry: 98, dash: '60 14 6 14', rev: true, o: 0.3 },
        { rx: 76, ry: 84, dash: '90 10', rev: false, o: 0.36 },
        { rx: 60, ry: 70, dash: '44 8 12 8', rev: true, o: 0.42 },
        { rx: 44, ry: 54, dash: '28 6', rev: false, o: 0.5 },
      ].map((ring) => (
        <ellipse
          key={`${ring.rx}-${ring.ry}`}
          className="hl-emblem-ring"
          data-rev={ring.rev}
          cx="120"
          cy="120"
          rx={ring.rx}
          ry={ring.ry}
          stroke="#7FB59A"
          strokeOpacity={ring.o}
          strokeWidth="1"
          strokeDasharray={ring.dash}
        />
      ))}
      {EMBLEM_LINKS.map(([from, to]) => (
        <line
          key={`${from}-${to}`}
          className="hl-emblem-link"
          x1={EMBLEM_NODES[from][0]}
          y1={EMBLEM_NODES[from][1]}
          x2={EMBLEM_NODES[to][0]}
          y2={EMBLEM_NODES[to][1]}
          stroke="#D9FE9A"
          strokeOpacity="0.4"
          strokeWidth="0.8"
        />
      ))}
      {EMBLEM_NODES.map(([cx, cy, delay]) => (
        <EmblemNode key={`${cx}-${cy}`} cx={cx} cy={cy} delay={delay} />
      ))}
    </svg>
  );
}

const SHOWCASE_METRICS = [
  { value: '<15ms', label: 'Tier 1 fill' },
  { value: '98.36%', label: 'token savings' },
  { value: '0', label: 'fabricated claims' },
];

function AuthShowcase() {
  return (
    <aside
      aria-label="HireLoop AI platform highlights"
      className="hl-auth-aside hidden min-h-screen flex-col justify-center px-12 py-14 text-[#f4efe2] lg:flex xl:px-20 xl:py-16"
    >
      <div className="mx-auto w-full max-w-[500px]">
        <div className="mx-auto mb-10 h-[220px] w-[220px] xl:h-[260px] xl:w-[260px]">
          <NeuralEmblem />
        </div>
        <h2 className="hl-auth-display text-[40px] xl:text-[52px]">
          <span className="block text-[#f4efe2]">Teach HireLoop once.</span>
          <span className="tone-2 block">Every portal remembers.</span>
        </h2>
        <div className="hl-auth-metrics mt-12">
          {SHOWCASE_METRICS.map((metric) => (
            <div key={metric.label}>
              <p className="hl-metric hl-tabular text-[22px] tracking-[-0.03em] text-[#f4efe2] xl:text-[26px]">
                {metric.value}
              </p>
              <p className="mt-1 text-[12.5px] text-[#f4efe2]/55">
                {metric.label}
              </p>
            </div>
          ))}
        </div>
      </div>
    </aside>
  );
}
