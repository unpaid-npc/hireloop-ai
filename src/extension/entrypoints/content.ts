import { STORAGE_KEY_PROFILE } from '@/utils/defaultSyntheticProfile';
import { distillCareerPageDOM } from '@/utils/domDistiller';
import { runTier1Matching } from '@/utils/tier1Heuristics';
import type {
  CandidateLocalProfile,
  RunTier1Request,
  RunTier1Response,
  ScanDomRequest,
  ScanDomResponse,
} from '@/utils/types';

function isScanDomRequest(message: unknown): message is ScanDomRequest {
  return (
    typeof message === 'object' &&
    message !== null &&
    'type' in message &&
    (message as { type?: unknown }).type === 'HIRELOOP_SCAN_DOM'
  );
}

function isRunTier1Request(message: unknown): message is RunTier1Request {
  return (
    typeof message === 'object' &&
    message !== null &&
    'type' in message &&
    (message as { type?: unknown }).type === 'HIRELOOP_SCAN_AND_TIER1'
  );
}

function isCandidateLocalProfile(
  value: unknown,
): value is CandidateLocalProfile {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate.first_name === 'string' &&
    typeof candidate.last_name === 'string' &&
    typeof candidate.email === 'string'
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
        sendResponse: (response: ScanDomResponse | RunTier1Response) => void,
      ) => {
        if (isScanDomRequest(message)) {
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
        }

        if (isRunTier1Request(message)) {
          void (async () => {
            try {
              const stored =
                await browser.storage.local.get(STORAGE_KEY_PROFILE);
              const rawProfile = stored[STORAGE_KEY_PROFILE];
              const profile = isCandidateLocalProfile(rawProfile)
                ? rawProfile
                : null;

              const distillResult = distillCareerPageDOM();
              const res = runTier1Matching(distillResult, profile);

              console.log(
                `[HireLoop] Tier 1 resolved ${res.tier1_matched_count}/${res.total_fields} in ${res.tier1_elapsed_ms}ms (backend payload ~${res.backend_estimated_tokens} tokens)`,
              );
              sendResponse({ ok: true, result: res });
            } catch (error) {
              const errorMessage =
                error instanceof Error
                  ? error.message
                  : 'Failed to run Tier 1 local heuristics';
              console.error('[HireLoop] Tier 1 pipeline failed:', error);
              sendResponse({ ok: false, error: errorMessage });
            }
          })();

          return true;
        }

        return undefined;
      },
    );
  },
});
