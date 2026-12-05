export const WEB_BRIDGE_CHANNEL = 'HIRELOOP_WEB_BRIDGE_V1';

const REQ_PING = 'PING';
const REQ_EXCHANGE_LINK_CODE = 'EXCHANGE_LINK_CODE';
const REQ_SYNC_VAULT_STATE = 'SYNC_VAULT_STATE';
const REQ_UNLINK_EXTENSION = 'UNLINK_EXTENSION';

const RES_PONG = 'PONG';
const RES_LINK_RESULT = 'LINK_RESULT';
const RES_SYNC_RESULT = 'SYNC_RESULT';
const RES_UNLINK_RESULT = 'UNLINK_RESULT';

const PING_TIMEOUT_MS = 1200;
const PING_MAX_ATTEMPTS = 3;
const PING_RETRY_DELAYS_MS = [350, 700];
const ACTION_TIMEOUT_MS = 5000;

function sleep(ms) {
  return new Promise((resolve) => {
    if (typeof window !== 'undefined' && typeof window.setTimeout === 'function') {
      window.setTimeout(resolve, ms);
    } else {
      setTimeout(resolve, ms);
    }
  });
}

function createBridgeNonce() {
  try {
    if (
      typeof globalThis.crypto !== 'undefined' &&
      typeof globalThis.crypto.randomUUID === 'function'
    ) {
      return `hl_${globalThis.crypto.randomUUID()}`;
    }
    if (
      typeof globalThis.crypto !== 'undefined' &&
      typeof globalThis.crypto.getRandomValues === 'function'
    ) {
      const bytes = new Uint8Array(16);
      globalThis.crypto.getRandomValues(bytes);
      const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join(
        '',
      );
      return `hl_${hex}`;
    }
  } catch {
    // Fallback below
  }
  return `hl_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`;
}

/**
 * Sends a single nonce-bound request to the HireLoop AI Chrome Extension
 * content-script bridge on the exact current origin (never wildcard).
 */
function sendBridgeRequest(
  requestType,
  expectedResponseType,
  payload = {},
  timeoutMs = ACTION_TIMEOUT_MS,
) {
  if (typeof window === 'undefined' || !window.location?.origin) {
    return Promise.resolve({
      ok: false,
      timedOut: true,
      error: 'Browser window is unavailable.',
    });
  }

  const targetOrigin = window.location.origin;
  const nonce = createBridgeNonce();

  return new Promise((resolve) => {
    let settled = false;

    const cleanup = () => {
      window.removeEventListener('message', handleMessage);
      window.clearTimeout(timerId);
    };

    const finish = (result) => {
      if (settled) {
        return;
      }
      settled = true;
      cleanup();
      resolve(result);
    };

    const handleMessage = (event) => {
      if (event.source !== window) {
        return;
      }
      if (event.origin !== targetOrigin) {
        return;
      }
      const data = event.data;
      if (
        typeof data !== 'object' ||
        data === null ||
        data.channel !== WEB_BRIDGE_CHANNEL ||
        data.type !== expectedResponseType ||
        data.nonce !== nonce
      ) {
        return;
      }

      finish({
        ok: true,
        timedOut: false,
        payload:
          typeof data.payload === 'object' && data.payload !== null
            ? data.payload
            : {},
      });
    };

    const timerId = window.setTimeout(() => {
      finish({
        ok: false,
        timedOut: true,
        error: 'Extension bridge request timed out.',
      });
    }, timeoutMs);

    window.addEventListener('message', handleMessage);

    try {
      window.postMessage(
        {
          channel: WEB_BRIDGE_CHANNEL,
          type: requestType,
          nonce,
          payload,
        },
        targetOrigin,
      );
    } catch (error) {
      finish({
        ok: false,
        timedOut: false,
        error:
          error instanceof Error
            ? error.message
            : 'Unable to post message to extension bridge.',
      });
    }
  });
}

/**
 * Performs a live nonce-verified PING -> PONG handshake with the HireLoop AI extension.
 * Automatically retries up to 3 times with backoff (350ms / 700ms) so an idle MV3
 * service worker has time to wake up across route transitions.
 * Never throws; returns `{ installed: false }` after retries are exhausted.
 */
export async function detectExtension(
  timeoutMs = PING_TIMEOUT_MS,
  {
    maxAttempts = PING_MAX_ATTEMPTS,
    retryDelaysMs = PING_RETRY_DELAYS_MS,
  } = {},
) {
  const attempts = Math.max(1, Number(maxAttempts) || 1);
  const notInstalled = {
    installed: false,
    version: null,
    linked: false,
    linkedAt: null,
    candidateId: null,
    apiMode: null,
  };

  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      const attemptTimeout =
        attempt === 0
          ? Math.min(timeoutMs, 900)
          : Math.max(timeoutMs, PING_TIMEOUT_MS);
      const res = await sendBridgeRequest(
        REQ_PING,
        RES_PONG,
        {},
        attemptTimeout,
      );
      if (res.ok && res.payload?.installed) {
        return {
          installed: true,
          version:
            typeof res.payload.version === 'string'
              ? res.payload.version
              : '0.1.0',
          linked: Boolean(res.payload.linked),
          linkedAt:
            typeof res.payload.linkedAt === 'string'
              ? res.payload.linkedAt
              : null,
          candidateId:
            typeof res.payload.candidateId === 'string'
              ? res.payload.candidateId
              : null,
          apiMode: res.payload.apiMode === 'mock' ? 'mock' : 'live',
        };
      }
    } catch {
      // Retry below unless attempts are exhausted
    }

    if (attempt < attempts - 1) {
      const delayMs =
        retryDelaysMs[attempt] ?? retryDelaysMs[retryDelaysMs.length - 1] ?? 500;
      await sleep(delayMs);
    }
  }

  return notInstalled;
}

/**
 * Delivers a short-lived one-time `hl_link_...` code to the extension's background
 * worker for backend-verified token exchange. Tokens are never returned to the web page.
 */
export async function sendLinkCodeToExtension(
  linkCode,
  timeoutMs = ACTION_TIMEOUT_MS,
) {
  const cleanCode = typeof linkCode === 'string' ? linkCode.trim() : '';
  if (!cleanCode) {
    return {
      ok: false,
      linked: false,
      candidateId: null,
      linkedAt: null,
      extensionVersion: null,
      error: 'Missing extension link code.',
    };
  }

  const res = await sendBridgeRequest(
    REQ_EXCHANGE_LINK_CODE,
    RES_LINK_RESULT,
    { linkCode: cleanCode },
    timeoutMs,
  );

  if (!res.ok) {
    return {
      ok: false,
      linked: false,
      candidateId: null,
      linkedAt: null,
      extensionVersion: null,
      error: res.timedOut
        ? 'Extension did not respond in time. Use the Manual Link Code fallback below or reload the page.'
        : res.error || 'Extension link failed.',
    };
  }

  return {
    ok: Boolean(res.payload?.ok),
    linked: Boolean(res.payload?.linked),
    candidateId:
      typeof res.payload?.candidateId === 'string'
        ? res.payload.candidateId
        : null,
    linkedAt:
      typeof res.payload?.linkedAt === 'string' ? res.payload.linkedAt : null,
    extensionVersion:
      typeof res.payload?.extensionVersion === 'string'
        ? res.payload.extensionVersion
        : '0.1.0',
    apiMode: res.payload?.apiMode === 'mock' ? 'mock' : 'live',
    error:
      typeof res.payload?.error === 'string' ? res.payload.error : null,
  };
}

/**
 * Notifies the linked extension to refresh from live backend or accept the
 * sanitized mock-mode approved facts & document summary snapshot.
 */
export async function syncVaultToExtension(
  { documents = [], approvedFacts = [] } = {},
  timeoutMs = ACTION_TIMEOUT_MS,
) {
  const res = await sendBridgeRequest(
    REQ_SYNC_VAULT_STATE,
    RES_SYNC_RESULT,
    {
      documents: Array.isArray(documents) ? documents : [],
      approvedFacts: Array.isArray(approvedFacts) ? approvedFacts : [],
    },
    timeoutMs,
  );

  if (!res.ok) {
    return {
      ok: false,
      documentsCount: 0,
      factsCount: 0,
      error: res.timedOut
        ? 'Extension sync timed out.'
        : res.error || 'Failed to sync vault with extension.',
    };
  }

  return {
    ok: Boolean(res.payload?.ok),
    documentsCount:
      typeof res.payload?.documentsCount === 'number'
        ? res.payload.documentsCount
        : 0,
    factsCount:
      typeof res.payload?.factsCount === 'number' ? res.payload.factsCount : 0,
    apiMode: res.payload?.apiMode === 'mock' ? 'mock' : 'live',
    error: typeof res.payload?.error === 'string' ? res.payload.error : null,
  };
}

/**
 * Unlinks the extension locally and clears stored scoped tokens in background.js.
 */
export async function unlinkExtensionViaBridge(timeoutMs = ACTION_TIMEOUT_MS) {
  const res = await sendBridgeRequest(
    REQ_UNLINK_EXTENSION,
    RES_UNLINK_RESULT,
    {},
    timeoutMs,
  );

  if (!res.ok) {
    return {
      ok: false,
      linked: false,
      error: res.error || 'Extension unlink timed out.',
    };
  }

  return {
    ok: Boolean(res.payload?.ok),
    linked: false,
    error: typeof res.payload?.error === 'string' ? res.payload.error : null,
  };
}
