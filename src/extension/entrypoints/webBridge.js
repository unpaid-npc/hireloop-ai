import {
  BRIDGE_REQ_EXCHANGE_LINK_CODE,
  BRIDGE_REQ_PING,
  BRIDGE_REQ_SYNC_VAULT_STATE,
  BRIDGE_REQ_UNLINK_EXTENSION,
  BRIDGE_RES_LINK_RESULT,
  BRIDGE_RES_PONG,
  BRIDGE_RES_SYNC_RESULT,
  BRIDGE_RES_UNLINK_RESULT,
  isAllowedBridgeOrigin,
  sanitizeLinkResponseForWeb,
  validateBridgeRequest,
  WEB_BRIDGE_CHANNEL,
} from '@/utils/webBridgeProtocol';

function mapRequestToResponseType(requestType) {
  switch (requestType) {
    case BRIDGE_REQ_PING:
      return BRIDGE_RES_PONG;
    case BRIDGE_REQ_EXCHANGE_LINK_CODE:
      return BRIDGE_RES_LINK_RESULT;
    case BRIDGE_REQ_SYNC_VAULT_STATE:
      return BRIDGE_RES_SYNC_RESULT;
    case BRIDGE_REQ_UNLINK_EXTENSION:
      return BRIDGE_RES_UNLINK_RESULT;
    default:
      return null;
  }
}

async function relayToBackground(request) {
  switch (request.type) {
    case BRIDGE_REQ_PING: {
      const res = await browser.runtime.sendMessage({
        type: 'HIRELOOP_BRIDGE_PING',
      });
      return (
        res ?? {
          ok: false,
          installed: true,
          linked: false,
          error: 'Extension background worker did not respond.',
        }
      );
    }

    case BRIDGE_REQ_EXCHANGE_LINK_CODE: {
      const res = await browser.runtime.sendMessage({
        type: 'HIRELOOP_BRIDGE_EXCHANGE_LINK',
        linkCode: request.payload.linkCode,
      });
      return sanitizeLinkResponseForWeb(
        res ?? {
          ok: false,
          linked: false,
          error: 'Extension background worker did not respond.',
        },
      );
    }

    case BRIDGE_REQ_SYNC_VAULT_STATE: {
      const res = await browser.runtime.sendMessage({
        type: 'HIRELOOP_BRIDGE_SYNC_VAULT',
        payload: request.payload,
      });
      return (
        res ?? {
          ok: false,
          error: 'Extension background worker did not respond.',
        }
      );
    }

    case BRIDGE_REQ_UNLINK_EXTENSION: {
      const res = await browser.runtime.sendMessage({
        type: 'HIRELOOP_BRIDGE_UNLINK',
      });
      return (
        res ?? {
          ok: false,
          linked: false,
          error: 'Extension background worker did not respond.',
        }
      );
    }

    default:
      return { ok: false, error: 'Unsupported bridge request.' };
  }
}

let bridgeListenerBound = false;

/**
 * Scoped, silent landing-page bridge content script.
 * Injects zero visible UI and exposes zero static globals on `window`.
 * Detection and linking require a live nonce handshake with `background.js`.
 */
export default defineContentScript({
  matches: [
    'http://127.0.0.1:5173/*',
    'http://localhost:5173/*',
    'http://127.0.0.1:5174/*',
    'http://localhost:5174/*',
  ],
  runAt: 'document_start',
  main() {
    if (bridgeListenerBound) {
      return;
    }
    bridgeListenerBound = true;

    window.addEventListener('message', (event) => {
      if (event.source !== window) {
        return;
      }

      if (!isAllowedBridgeOrigin(event.origin)) {
        return;
      }

      const validation = validateBridgeRequest(event.data);
      if (!validation.valid || !validation.request) {
        return;
      }

      const { request } = validation;
      const responseType = mapRequestToResponseType(request.type);
      if (!responseType) {
        return;
      }

      const targetOrigin = event.origin;

      relayToBackground(request)
        .then((payload) => {
          window.postMessage(
            {
              channel: WEB_BRIDGE_CHANNEL,
              type: responseType,
              nonce: request.nonce,
              payload,
            },
            targetOrigin,
          );
        })
        .catch((error) => {
          const fallbackPayload =
            request.type === BRIDGE_REQ_EXCHANGE_LINK_CODE
              ? sanitizeLinkResponseForWeb({
                  ok: false,
                  linked: false,
                  error:
                    error instanceof Error
                      ? error.message
                      : 'Extension bridge request failed.',
                })
              : {
                  ok: false,
                  error:
                    error instanceof Error
                      ? error.message
                      : 'Extension bridge request failed.',
                };

          window.postMessage(
            {
              channel: WEB_BRIDGE_CHANNEL,
              type: responseType,
              nonce: request.nonce,
              payload: fallbackPayload,
            },
            targetOrigin,
          );
        });
    });
  },
});
