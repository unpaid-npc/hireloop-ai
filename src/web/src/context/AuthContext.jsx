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

function scrollAfterAuthReturn() {
  if (typeof window === 'undefined') {
    return;
  }
  const prefersReduced =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const behavior = prefersReduced ? 'auto' : 'smooth';

  const vaultTarget =
    document.getElementById('documents') ||
    document.getElementById('vault-gate');
  if (vaultTarget) {
    vaultTarget.scrollIntoView({ behavior, block: 'start' });
    return;
  }
  window.scrollTo({ top: 0, behavior });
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
  const [authView, setAuthView] = useState(null);
  const [pendingEmail, setPendingEmail] = useState('');
  const [otpMeta, setOtpMeta] = useState(null);
  const [returnNotice, setReturnNotice] = useState(null);
  const [callbackError, setCallbackError] = useState(null);

  const oauthHandledRef = useRef(false);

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

    if (typeof window !== 'undefined') {
      window.requestAnimationFrame(() => {
        scrollAfterAuthReturn();
      });
    }
  }, []);

  // Handle OAuth redirect callback (?oauth_provider=google|github&code=...&state=...)
  useEffect(() => {
    if (oauthHandledRef.current || typeof window === 'undefined') {
      return;
    }
    const params = new URLSearchParams(window.location.search);
    const provider = params.get('oauth_provider');
    const code = params.get('code');
    const state = params.get('state');

    if (!provider && !code && !state) {
      return;
    }

    oauthHandledRef.current = true;

    // Immediately strip sensitive OAuth query params from the URL bar & history
    params.delete('oauth_provider');
    params.delete('code');
    params.delete('state');
    const remaining = params.toString();
    const cleanUrl = `${window.location.pathname}${remaining ? `?${remaining}` : ''}${window.location.hash}`;
    window.history.replaceState({}, document.title, cleanUrl);

    if ((provider !== 'google' && provider !== 'github') || !code || !state) {
      Promise.resolve().then(() => {
        setCallbackError(
          'Incomplete OAuth callback parameters. Please sign in again.',
        );
        setAuthView('login');
      });
      return;
    }

    exchangeOAuthCode(provider, { code, state })
      .then((session) => {
        completeAuth(
          session,
          `Signed in with ${provider === 'google' ? 'Google' : 'GitHub'} as ${session.user.full_name || session.user.email}.`,
        );
      })
      .catch((error) => {
        setCallbackError(
          error instanceof Error
            ? error.message
            : 'OAuth sign-in could not be completed.',
        );
        setAuthView('login');
      });
  }, [completeAuth]);

  const openAuth = useCallback((view = 'login') => {
    setCallbackError(null);
    setAuthView(view);
  }, []);

  const closeAuth = useCallback(() => {
    setAuthView(null);
    setCallbackError(null);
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
