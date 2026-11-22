import {
  applyFieldResolution,
  clearConfidenceUi,
} from '@/utils/confidenceUi';
import { STORAGE_KEY_PROFILE } from '@/utils/defaultSyntheticProfile';
import { distillCareerPageDOM } from '@/utils/domDistiller';
import { runTier1Matching } from '@/utils/tier1Heuristics';
import type {
  AutoFillRequest,
  AutoFillResponse,
  AutoFillSummary,
  CandidateLocalProfile,
  ClearHighlightsRequest,
  ClearHighlightsResponse,
  RunTier1Request,
  RunTier1Response,
  ScanDomRequest,
  ScanDomResponse,
  Tier1PipelineResult,
} from '@/utils/types';

const WIDGET_HOST_ID = 'hireloop-widget-host';

const WIDGET_STYLES = `
  :host {
    all: initial;
  }

  .hl-widget {
    font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Inter, Roboto, sans-serif;
    background: #07080a;
    color: #ffffff;
    border: 1px solid rgba(255, 255, 255, 0.14);
    border-radius: 12px;
    padding: 10px 12px;
    box-shadow:
      0 12px 32px rgba(0, 0, 0, 0.45),
      inset 0 1px 0 rgba(255, 255, 255, 0.08);
    display: flex;
    flex-direction: column;
    gap: 8px;
    min-width: 224px;
  }

  .hl-widget-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }

  .hl-brand {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-size: 12px;
    font-weight: 600;
    letter-spacing: -0.01em;
    color: #ffffff;
  }

  .hl-diamond {
    width: 8px;
    height: 8px;
    border-radius: 2px;
    background: #ff6363;
    transform: rotate(45deg);
    flex-shrink: 0;
  }

  .hl-actions {
    display: inline-flex;
    align-items: center;
    gap: 6px;
  }

  .hl-btn {
    appearance: none;
    border-radius: 7px;
    font-size: 11px;
    font-weight: 600;
    padding: 5px 10px;
    cursor: pointer;
    transition: background-color 0.15s ease, border-color 0.15s ease;
  }

  .hl-btn-primary {
    border: 1px solid #e6e6e6;
    background: #e6e6e6;
    color: #1b1c1e;
  }

  .hl-btn-primary:hover {
    background: #ffffff;
  }

  .hl-btn-secondary {
    border: 1px solid #2f3031;
    background: #111214;
    color: #9c9c9d;
  }

  .hl-btn-secondary:hover {
    border-color: #454647;
    color: #ffffff;
  }

  .hl-status {
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    font-size: 10.5px;
    color: #9c9c9d;
    padding-top: 4px;
    border-top: 1px solid rgba(255, 255, 255, 0.08);
  }
`;

function isMessageWithType(
  message: unknown,
  type: string,
): message is { type: string } {
  return (
    typeof message === 'object' &&
    message !== null &&
    'type' in message &&
    (message as { type?: unknown }).type === type
  );
}

function isScanDomRequest(message: unknown): message is ScanDomRequest {
  return isMessageWithType(message, 'HIRELOOP_SCAN_DOM');
}

function isRunTier1Request(message: unknown): message is RunTier1Request {
  return isMessageWithType(message, 'HIRELOOP_SCAN_AND_TIER1');
}

function isAutoFillRequest(message: unknown): message is AutoFillRequest {
  return isMessageWithType(message, 'HIRELOOP_AUTO_FILL');
}

function isClearHighlightsRequest(
  message: unknown,
): message is ClearHighlightsRequest {
  return isMessageWithType(message, 'HIRELOOP_CLEAR_HIGHLIGHTS');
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

async function loadStoredProfile(): Promise<CandidateLocalProfile | null> {
  const stored = await browser.storage.local.get(STORAGE_KEY_PROFILE);
  const rawProfile = stored[STORAGE_KEY_PROFILE];
  return isCandidateLocalProfile(rawProfile) ? rawProfile : null;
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

    let statusEl: HTMLDivElement | null = null;
    let liveCounts = { green: 0, ghost: 0, amber: 0 };

    function setWidgetStatus(text: string): void {
      if (statusEl) {
        statusEl.textContent = text;
      }
    }

    function renderLiveCountStatus(): void {
      setWidgetStatus(
        `${liveCounts.green} green · ${liveCounts.ghost} ghost · ${liveCounts.amber} amber`,
      );
    }

    async function executeAutoFill(
      simulateGhostOnLocalhost = false,
    ): Promise<{ summary: AutoFillSummary; pipeline: Tier1PipelineResult }> {
      clearConfidenceUi();

      const profile = await loadStoredProfile();
      const distillResult = distillCareerPageDOM();
      const pipeline = runTier1Matching(distillResult, profile);

      let auto_filled_count = 0;
      let ghost_text_count = 0;
      let manual_amber_count = 0;
      let file_pending_count = 0;

      const isLocalhost =
        window.location.hostname === '127.0.0.1' ||
        window.location.hostname === 'localhost';

      const handleGhostAccepted = () => {
        liveCounts = {
          ...liveCounts,
          green: liveCounts.green + 1,
          ghost: Math.max(0, liveCounts.ghost - 1),
        };
        renderLiveCountStatus();
      };

      for (const evaluated of pipeline.evaluated_fields) {
        const { field, decision } = evaluated;

        if (decision === 'TIER_1_MATCH') {
          const outcome = applyFieldResolution({
            field_uid: field.field_uid,
            proposed_value: evaluated.proposed_value ?? null,
            confidence_score: 0.98,
            action: 'AUTO_FILL',
          });
          if (outcome === 'AUTO_FILL') {
            auto_filled_count += 1;
          }
          continue;
        }

        if (decision === 'GUARDRAIL_BLOCK') {
          const outcome = applyFieldResolution({
            field_uid: field.field_uid,
            proposed_value: null,
            confidence_score: 0,
            action: 'NEEDS_USER_INPUT',
            badge_note: 'Blocked: Legal/Sensitive',
          });
          if (outcome === 'NEEDS_USER_INPUT') {
            manual_amber_count += 1;
          }
          continue;
        }

        if (decision === 'FILE_UPLOAD') {
          file_pending_count += 1;
          continue;
        }

        // UNRESOLVED_BACKEND
        if (simulateGhostOnLocalhost && isLocalhost) {
          if (/notice period/i.test(field.label_text)) {
            const outcome = applyFieldResolution(
              {
                field_uid: field.field_uid,
                proposed_value: '30',
                confidence_score: 0.68,
                action: 'GHOST_TEXT',
                badge_note: 'Local Demo 0.68',
              },
              { onGhostAccepted: handleGhostAccepted },
            );
            if (outcome === 'GHOST_TEXT') {
              ghost_text_count += 1;
            }
            continue;
          }

          if (/python.*fastapi/i.test(field.label_text)) {
            const outcome = applyFieldResolution(
              {
                field_uid: field.field_uid,
                proposed_value: '5+ years',
                confidence_score: 0.72,
                action: 'GHOST_TEXT',
                badge_note: 'Local Demo 0.72',
              },
              { onGhostAccepted: handleGhostAccepted },
            );
            if (outcome === 'GHOST_TEXT') {
              ghost_text_count += 1;
            }
            continue;
          }
        }

        const outcome = applyFieldResolution({
          field_uid: field.field_uid,
          proposed_value: null,
          confidence_score: 0.2,
          action: 'NEEDS_USER_INPUT',
          badge_note: 'Manual / Backend Pending',
        });
        if (outcome === 'NEEDS_USER_INPUT') {
          manual_amber_count += 1;
        }
      }

      liveCounts = {
        green: auto_filled_count,
        ghost: ghost_text_count,
        amber: manual_amber_count,
      };
      renderLiveCountStatus();

      const summary: AutoFillSummary = {
        auto_filled_count,
        ghost_text_count,
        manual_amber_count,
        file_pending_count,
        tier1_elapsed_ms: pipeline.tier1_elapsed_ms,
        backend_estimated_tokens: pipeline.backend_estimated_tokens,
        total_fields: pipeline.total_fields,
      };

      console.log(
        `[HireLoop] Auto-Fill complete: ${auto_filled_count} green, ${ghost_text_count} ghost, ${manual_amber_count} amber, ${file_pending_count} files`,
      );

      return { summary, pipeline };
    }

    function mountFloatingWidget(): void {
      if (!document.body || document.getElementById(WIDGET_HOST_ID)) {
        return;
      }

      const host = document.createElement('div');
      host.id = WIDGET_HOST_ID;
      host.setAttribute('data-hireloop-ui', 'true');
      host.style.position = 'fixed';
      host.style.bottom = '18px';
      host.style.right = '18px';
      host.style.zIndex = '2147483646';

      const shadowRoot = host.attachShadow({ mode: 'open' });

      const styleEl = document.createElement('style');
      styleEl.textContent = WIDGET_STYLES;

      const card = document.createElement('div');
      card.className = 'hl-widget';

      const topRow = document.createElement('div');
      topRow.className = 'hl-widget-row';

      const brand = document.createElement('div');
      brand.className = 'hl-brand';

      const diamond = document.createElement('span');
      diamond.className = 'hl-diamond';
      diamond.setAttribute('aria-hidden', 'true');

      const brandText = document.createElement('span');
      brandText.textContent = 'HireLoop AI';

      brand.appendChild(diamond);
      brand.appendChild(brandText);

      const actions = document.createElement('div');
      actions.className = 'hl-actions';

      const autoFillBtn = document.createElement('button');
      autoFillBtn.type = 'button';
      autoFillBtn.className = 'hl-btn hl-btn-primary';
      autoFillBtn.textContent = 'Auto-Fill';

      const clearBtn = document.createElement('button');
      clearBtn.type = 'button';
      clearBtn.className = 'hl-btn hl-btn-secondary';
      clearBtn.textContent = 'Clear';

      autoFillBtn.addEventListener('click', () => {
        setWidgetStatus('Running Auto-Fill...');
        void executeAutoFill(false).catch((error) => {
          console.error('[HireLoop] Widget Auto-Fill failed:', error);
          setWidgetStatus('Auto-Fill error');
        });
      });

      clearBtn.addEventListener('click', () => {
        clearConfidenceUi();
        liveCounts = { green: 0, ghost: 0, amber: 0 };
        setWidgetStatus('Ready · Highlights cleared');
      });

      actions.appendChild(autoFillBtn);
      actions.appendChild(clearBtn);

      topRow.appendChild(brand);
      topRow.appendChild(actions);

      statusEl = document.createElement('div');
      statusEl.className = 'hl-status';
      statusEl.textContent = 'Ready · Module E4';

      card.appendChild(topRow);
      card.appendChild(statusEl);

      shadowRoot.appendChild(styleEl);
      shadowRoot.appendChild(card);

      document.body.appendChild(host);
    }

    if (document.body) {
      mountFloatingWidget();
    } else {
      document.addEventListener('DOMContentLoaded', mountFloatingWidget, {
        once: true,
      });
    }

    browser.runtime.onMessage.addListener(
      (
        message: unknown,
        _sender: Browser.runtime.MessageSender,
        sendResponse: (
          response:
            | ScanDomResponse
            | RunTier1Response
            | AutoFillResponse
            | ClearHighlightsResponse,
        ) => void,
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
              const profile = await loadStoredProfile();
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

        if (isAutoFillRequest(message)) {
          void (async () => {
            try {
              const { summary, pipeline } = await executeAutoFill(
                Boolean(message.simulateGhostOnLocalhost),
              );
              sendResponse({ ok: true, summary, pipeline });
            } catch (error) {
              const errorMessage =
                error instanceof Error
                  ? error.message
                  : 'Failed to run Auto-Fill';
              console.error('[HireLoop] Auto-Fill failed:', error);
              sendResponse({ ok: false, error: errorMessage });
            }
          })();

          return true;
        }

        if (isClearHighlightsRequest(message)) {
          clearConfidenceUi();
          liveCounts = { green: 0, ghost: 0, amber: 0 };
          setWidgetStatus('Ready · Highlights cleared');
          sendResponse({ ok: true });
          return true;
        }

        return undefined;
      },
    );
  },
});
