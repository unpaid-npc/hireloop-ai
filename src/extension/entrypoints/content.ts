import { distillCareerPageDOM } from '@/utils/domDistiller';
import type { ScanDomRequest, ScanDomResponse } from '@/utils/types';

function isScanDomRequest(message: unknown): message is ScanDomRequest {
  return (
    typeof message === 'object' &&
    message !== null &&
    'type' in message &&
    (message as { type?: unknown }).type === 'HIRELOOP_SCAN_DOM'
  );
}

export default defineContentScript({
  matches: [
    '*://*.myworkdayjobs.com/*',
    '*://*.greenhouse.io/*',
    '*://*.lever.co/*',
    '*://*.ashbyhq.com/*',
    'http://127.0.0.1:4173/*',
    'http://localhost:4173/*',
  ],
  main() {
    console.log('[HireLoop] Content script attached');

    browser.runtime.onMessage.addListener(
      (
        message: unknown,
        _sender: Browser.runtime.MessageSender,
        sendResponse: (response: ScanDomResponse) => void,
      ) => {
        if (!isScanDomRequest(message)) {
          return undefined;
        }

        try {
          const result = distillCareerPageDOM();
          console.log(
            `[HireLoop] Distilled ${result.fields.length} fields (~${result.estimated_tokens} tokens)`,
          );
          sendResponse({ ok: true, result });
        } catch (error) {
          const errorMessage =
            error instanceof Error
              ? error.message
              : 'Failed to distill career page DOM';
          console.error('[HireLoop] DOM distillation failed:', error);
          sendResponse({ ok: false, error: errorMessage });
        }

        return true;
      },
    );
  },
});
