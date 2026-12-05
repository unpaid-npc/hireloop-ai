import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import {
  clearStoredSession,
  exchangeOAuthCode,
  getApiConfig,
  getAuthProviders,
  logoutAccount,
  readStoredSession,
  setApiModeOverride,
  writeStoredSession,
} from '../services/apiAdapter.js';
import { AuthContext } from './useAuth.js';

const DEFAULT_PROVIDERS = {
  smtp_otp: false,
  smtp_dev_console_fallback: false,
  google_oauth: false,
  github_oauth: false,
  backend_reachable: false,
  supported: false,
  api_mode: 'mock',
};

const SESSION_KEY_AUTH_RETURN_PAGE = 'hireloop_web_auth_return_page';
const PROTECTED_PAGES = new Set(['extension', 'portal', 'vault']);

function resolveAuthViewFromHash() {
  if (typeof window === 'undefined') {
    return null;
  }
  const hash = window.location.hash.toLowerCase();
  if (hash === '#login') {
    return 'login';
  }
  if (hash === '#signup' || hash === '#register') {
    return 'signup';
  }
  if (hash === '#verify-otp') {
    return 'verify-otp';
  }
  return null;
}

function resolveProtectedPageFromHash() {
  if (typeof window === 'undefined') {
    return null;
  }
  const hash = window.location.hash.toLowerCase();
  if (hash === '#extension') {
    return 'extension';
  }
  if (hash === '#portal' || hash === '#phase-b' || hash === '#workspace') {
    return 'portal';
  }
  if (hash === '#vault' || hash === '#documents' || hash === '#vault-gate') {
    return 'vault';
  }
  return null;
}

function readReturnPage() {
  try {
    if (typeof window === 'undefined') {
      return null;
    }
    const stored = window.sessionStorage.getItem(SESSION_KEY_AUTH_RETURN_PAGE);
    return stored && PROTECTED_PAGES.has(stored) ? stored : null;
  } catch {
    return null;
  }
}

function writeReturnPage(pageId) {
  try {
    if (typeof window === 'undefined') {
      return;
    }
    if (pageId && PROTECTED_PAGES.has(pageId)) {
      window.sessionStorage.setItem(SESSION_KEY_AUTH_RETURN_PAGE, pageId);
    } else {
      window.sessionStorage.removeItem(SESSION_KEY_AUTH_RETURN_PAGE);
    }
  } catch {
    // Ignore restricted sessionStorage contexts
  }
}

function setBrowserHash(nextHash, { replace = false } = {}) {
  if (typeof window === 'undefined') {
    return;
  }
  const normalized = nextHash.startsWith('#') ? nextHash : `#${nextHash}`;
  if (replace) {
    window.history.replaceState(null, '', normalized);
    window.dispatchEvent(new Event('hashchange'));
    return;
  }
  if (window.location.hash !== normalized) {
    window.location.hash = normalized;
  }
}

function scrollToPageTop() {
  if (typeof window === 'undefined') {
    return;
  }
  const prefersReduced =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  window.scrollTo({ top: 0, behavior: prefersReduced ? 'auto' : 'smooth' });
}

export function AuthProvider({ children }) {
  const initialConfig = getApiConfig();
  const initialSession = readStoredSession();

  const [apiMode, setApiMode] = useState(initialConfig.apiMode);
  const [apiBaseUrl] = useState(initialConfig.apiBaseUrl);
  const [user, setUser] = useState(initialSession?.user ?? null);
  const [accessToken, setAccessToken] = useState(
    initialSession?.access_token ?? null,
  );
  const [authProviders, setAuthProviders] = useState({
    ...DEFAULT_PROVIDERS,
    api_mode: initialConfig.apiMode,
  });
  const [isLoadingProviders, setIsLoadingProviders] = useState(true);
  const [authView, setAuthView] = useState(resolveAuthViewFromHash);
  const [pendingEmail, setPendingEmail] = useState('');
  const [otpMeta, setOtpMeta] = useState(null);
  const [returnNotice, setReturnNotice] = useState(null);
  const [callbackError, setCallbackError] = useState(null);

  const oauthHandledRef = useRef(false);

  useEffect(() => {
    if (typeof window === 'undefined') {
      return undefined;
    }
    const syncAuthHash = () => {
      setAuthView(resolveAuthViewFromHash());
    };
    window.addEventListener('hashchange', syncAuthHash);
    return () => window.removeEventListener('hashchange', syncAuthHash);
  }, []);

  const refreshProviders = useCallback(
    async (modeOverride) => {
      const targetMode = modeOverride || apiMode;
      setIsLoadingProviders(true);
      try {
        const res = await getAuthProviders({
          apiMode: targetMode,
          apiBaseUrl,
        });
        setAuthProviders(res);
      } finally {
        setIsLoadingProviders(false);
      }
    },
    [apiMode, apiBaseUrl],
  );

  useEffect(() => {
    let active = true;
    getAuthProviders({ apiMode, apiBaseUrl }).then((res) => {
      if (active) {
        setAuthProviders(res);
        setIsLoadingProviders(false);
      }
    });
    return () => {
      active = false;
    };
  }, [apiMode, apiBaseUrl]);

  const completeAuth = useCallback((session, customNotice) => {
    if (!session?.access_token || !session?.user) {
      return;
    }
    writeStoredSession(session);
    setUser(session.user);
    setAccessToken(session.access_token);
    setPendingEmail('');
    setOtpMeta(null);
    setCallbackError(null);
    setAuthView(null);
    setReturnNotice(
      customNotice ||
        `Signed in as ${session.user.full_name || session.user.email}. Returned to HireLoop AI.`,
    );

    const targetPage = readReturnPage() || 'home';
    writeReturnPage(null);
    setBrowserHash(`#${targetPage}`, { replace: true });

    if (typeof window !== 'undefined') {
      window.requestAnimationFrame(() => {
        scrollToPageTop();
      });
    }
  }, []);

  // Handle OAuth redirect callback (?oauth_provider=google|github&code=...&state=... or ?oauth_error=...)
  useEffect(() => {
    if (oauthHandledRef.current || typeof window === 'undefined') {
      return;
    }
    const params = new URLSearchParams(window.location.search);
    const provider = params.get('oauth_provider');
    const code = params.get('code');
    const state = params.get('state');
    const oauthError = params.get('oauth_error');

    if (!provider && !code && !state && !oauthError) {
      return;
    }

    oauthHandledRef.current = true;

    // Immediately strip sensitive OAuth query params from the URL bar & history
    params.delete('oauth_provider');
    params.delete('code');
    params.delete('state');
    params.delete('oauth_error');
    const remaining = params.toString();
    const cleanUrl = `${window.location.pathname}${remaining ? `?${remaining}` : ''}${window.location.hash}`;
    window.history.replaceState({}, document.title, cleanUrl);

    const providerLabel =
      provider === 'google'
        ? 'Google'
        : provider === 'github'
          ? 'GitHub'
          : 'OAuth';

    if (oauthError) {
      const friendlyError =
        oauthError === 'access_denied' || oauthError === 'oauth_cancelled'
          ? `${providerLabel} sign-in was cancelled. You can try again or sign in with email.`
          : `${providerLabel} sign-in could not be completed (${oauthError}). Please try again.`;
      Promise.resolve().then(() => {
        setCallbackError(friendlyError);
        setAuthView('login');
        setBrowserHash('#login', { replace: true });
      });
      return;
    }

    if ((provider !== 'google' && provider !== 'github') || !code || !state) {
      Promise.resolve().then(() => {
        setCallbackError(
          'Incomplete OAuth callback parameters. Please sign in again.',
        );
        setAuthView('login');
        setBrowserHash('#login', { replace: true });
      });
      return;
    }

    exchangeOAuthCode(provider, { code, state }, { apiMode, apiBaseUrl })
      .then((session) => {
        completeAuth(
          session,
          `Signed in with ${providerLabel} as ${session.user.full_name || session.user.email}.`,
        );
      })
      .catch((error) => {
        setCallbackError(
          error instanceof Error
            ? error.message
            : 'OAuth sign-in could not be completed.',
        );
        setAuthView('login');
        setBrowserHash('#login', { replace: true });
      });
  }, [apiBaseUrl, apiMode, completeAuth]);

  const openAuth = useCallback((view = 'login') => {
    const normalizedView =
      view === 'register'
        ? 'signup'
        : view === 'signup' || view === 'verify-otp'
          ? view
          : 'login';
    const currentProtected = resolveProtectedPageFromHash();
    if (currentProtected) {
      writeReturnPage(currentProtected);
    }
    setCallbackError(null);
    setAuthView(normalizedView);
    setBrowserHash(`#${normalizedView}`);
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
  }, []);

  const closeAuth = useCallback(() => {
    writeReturnPage(null);
    setAuthView(null);
    setCallbackError(null);
    setBrowserHash('#home');
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
  }, []);

  const startOtpVerification = useCallback((email, meta) => {
    setPendingEmail(email);
    setOtpMeta({
      expiresInSeconds: meta?.otp_expires_in_seconds ?? 600,
      resendCooldownSeconds: meta?.resend_cooldown_seconds ?? 30,
      mockDevOtpCode: meta?.mock_dev_otp_code ?? null,
      mockDevNotice: meta?.mock_dev_notice ?? null,
      issuedAtMs: Date.now(),
    });
    setAuthView('verify-otp');
    setBrowserHash('#verify-otp');
  }, []);

  const updateOtpMeta = useCallback((meta) => {
    setOtpMeta({
      expiresInSeconds: meta?.otp_expires_in_seconds ?? 600,
      resendCooldownSeconds: meta?.resend_cooldown_seconds ?? 30,
      mockDevOtpCode: meta?.mock_dev_otp_code ?? null,
      mockDevNotice: meta?.mock_dev_notice ?? null,
      issuedAtMs: Date.now(),
    });
  }, []);

  const switchApiMode = useCallback((nextMode) => {
    const updated = setApiModeOverride(nextMode);
    setIsLoadingProviders(true);
    setApiMode(updated.apiMode);
    setCallbackError(null);
  }, []);

  const signOut = useCallback(async () => {
    const currentToken = accessToken;
    clearStoredSession();
    setUser(null);
    setAccessToken(null);
    setPendingEmail('');
    setOtpMeta(null);
    setReturnNotice(null);
    try {
      await logoutAccount(currentToken, { apiMode, apiBaseUrl });
    } catch {
      // Session already cleared locally
    }
  }, [accessToken, apiMode, apiBaseUrl]);

  const dismissReturnNotice = useCallback(() => {
    setReturnNotice(null);
  }, []);

  const value = useMemo(
    () => ({
      user,
      accessToken,
      isAuthenticated: Boolean(user && accessToken),
      authProviders,
      isLoadingProviders,
      apiMode,
      apiBaseUrl,
      authView,
      pendingEmail,
      otpMeta,
      returnNotice,
      callbackError,
      openAuth,
      closeAuth,
      completeAuth,
      startOtpVerification,
      updateOtpMeta,
      switchApiMode,
      refreshProviders,
      signOut,
      dismissReturnNotice,
    }),
    [
      user,
      accessToken,
      authProviders,
      isLoadingProviders,
      apiMode,
      apiBaseUrl,
      authView,
      pendingEmail,
      otpMeta,
      returnNotice,
      callbackError,
      openAuth,
      closeAuth,
      completeAuth,
      startOtpVerification,
      updateOtpMeta,
      switchApiMode,
      refreshProviders,
      signOut,
      dismissReturnNotice,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
