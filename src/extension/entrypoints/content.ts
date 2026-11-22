import {
  applyFieldResolution,
  clearConfidenceUi,
  markElementAmber,
  markFileAttached,
} from '@/utils/confidenceUi';
import {
  STORAGE_KEY_PROFILE,
  STORAGE_KEY_WORK_EXPERIENCES,
} from '@/utils/defaultSyntheticProfile';
import { distillCareerPageDOM } from '@/utils/domDistiller';
import { attachPdfToFileInput, classifyFileInput } from '@/utils/fileUploader';
import {
  fillAsyncCombobox,
  fillWorkExperienceRepeaters,
  isInsideWorkExperienceRepeater,
} from '@/utils/repeaterHandler';
import {
  captureFieldSnapshot,
  SelfLearningTracker,
} from '@/utils/selfLearningTracker';
import {
  LEGAL_AND_SENSITIVE_REGEX,
  runTier1Matching,
} from '@/utils/tier1Heuristics';
import type {
  ApiLearnEditsRequest,
  ApiLearnEditsResponse,
  ApiMapFieldsRequest,
  ApiMapFieldsResponse,
  AutoFillRequest,
  AutoFillResponse,
  AutoFillSummary,
  BackendMappedField,
  CandidateLocalProfile,
  ClearHighlightsRequest,
  ClearHighlightsResponse,
  DistilledField,
  DocumentType,
  GetDocumentDataRequest,
  GetDocumentDataResponse,
  LearnedEditItem,
  RunTier1Request,
  RunTier1Response,
  ScanDomRequest,
  ScanDomResponse,
  StoredDocumentPayload,
  Tier1PipelineResult,
  WorkExperienceItem,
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
    min-width: 256px;
    max-width: 310px;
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

  .hl-btn-save {
    border: 1px solid #10b981;
    background: #065f46;
    color: #ecfdf5;
    padding: 4px 8px;
    font-size: 10.5px;
  }

  .hl-btn-save:hover {
    background: #047857;
  }

  .hl-btn-dismiss {
    border: 1px solid #2f3031;
    background: #111214;
    color: #9c9c9d;
    padding: 4px 7px;
    font-size: 10.5px;
  }

  .hl-btn-dismiss:hover {
    color: #ffffff;
    border-color: #454647;
  }

  .hl-learn-bar {
    display: none;
    flex-direction: column;
    gap: 6px;
    padding: 8px;
    border-radius: 8px;
    background: #0d1914;
    border: 1px solid rgba(16, 185, 129, 0.35);
  }

  .hl-learn-bar.visible {
    display: flex;
  }

  .hl-learn-text {
    font-size: 11px;
    font-weight: 500;
    color: #a7f3d0;
  }

  .hl-learn-actions {
    display: flex;
    align-items: center;
    gap: 6px;
  }

  .hl-status {
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    font-size: 10.5px;
    color: #9c9c9d;
    padding-top: 4px;
    border-top: 1px solid rgba(255, 255, 255, 0.08);
  }
`;

function escapeCssValue(value: string): string {
  if (typeof CSS !== 'undefined' && typeof CSS.escape === 'function') {
    return CSS.escape(value);
  }
  return value.replace(/([!"#$%&'()*+,./:;<=>?@[\\\]^`{|}~])/g, '\\$1');
}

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

function isWorkExperienceList(value: unknown): value is WorkExperienceItem[] {
  if (!Array.isArray(value)) {
    return false;
  }
  return value.every(
    (item) =>
      typeof item === 'object' &&
      item !== null &&
      typeof (item as Record<string, unknown>).company_name === 'string' &&
      typeof (item as Record<string, unknown>).job_title === 'string',
  );
}

async function loadStoredProfile(): Promise<CandidateLocalProfile | null> {
  const stored = await browser.storage.local.get(STORAGE_KEY_PROFILE);
  const rawProfile = stored[STORAGE_KEY_PROFILE];
  return isCandidateLocalProfile(rawProfile) ? rawProfile : null;
}

async function loadStoredWorkExperiences(): Promise<WorkExperienceItem[]> {
  const stored = await browser.storage.local.get(STORAGE_KEY_WORK_EXPERIENCES);
  const raw = stored[STORAGE_KEY_WORK_EXPERIENCES];
  return isWorkExperienceList(raw) ? raw : [];
}

async function fetchStoredDocument(
  docType: DocumentType,
): Promise<StoredDocumentPayload | null> {
  try {
    const req: GetDocumentDataRequest = {
      type: 'HIRELOOP_GET_DOCUMENT_DATA',
      doc_type: docType,
    };
    const res = (await browser.runtime.sendMessage(req)) as
      | GetDocumentDataResponse
      | undefined;
    if (res && res.ok) {
      return res.document;
    }
    return null;
  } catch (error) {
    console.error('[HireLoop] Failed to fetch stored document:', error);
    return null;
  }
}

async function requestBackendFieldMapping(
  portalDomain: string,
  fields: DistilledField[],
): Promise<ApiMapFieldsResponse> {
  try {
    const req: ApiMapFieldsRequest = {
      type: 'HIRELOOP_API_MAP_FIELDS',
      payload: {
        portal_domain: portalDomain,
        fields,
      },
    };
    const res = (await browser.runtime.sendMessage(req)) as
      | ApiMapFieldsResponse
      | undefined;
    return (
      res ?? {
        ok: false,
        offline: true,
        error: 'No response from background service worker',
      }
    );
  } catch (error) {
    return {
      ok: false,
      offline: true,
      error:
        error instanceof Error ? error.message : 'Backend mapping unavailable',
    };
  }
}

function resolveComboboxTargetValue(
  field: DistilledField,
  profile: CandidateLocalProfile | null,
  experiences: WorkExperienceItem[],
  isLocalhost: boolean,
): string | null {
  const label = field.label_text;

  if (/\b(?:stack|tech|skill|framework|language|backend)\b/i.test(label)) {
    const mentionsPythonFastApi = experiences.some((exp) =>
      /python|fastapi/i.test(`${exp.job_title} ${exp.summary_text}`),
    );
    if (mentionsPythonFastApi || isLocalhost) {
      return 'Python & FastAPI';
    }
  }

  if (/\bcity\b/i.test(label) && profile?.city) {
    return profile.city;
  }

  if (/\bcountry\b/i.test(label) && profile?.country) {
    return profile.country;
  }

  return null;
}

function buildBackendBadgeNote(mapped: BackendMappedField): string {
  const pct = Math.round(mapped.confidence_score * 100);
  if (mapped.action === 'NEEDS_USER_INPUT') {
    return mapped.tier_used
      ? `Manual Needed (${mapped.tier_used})`
      : 'Manual Input Needed';
  }
  return mapped.tier_used
    ? `${mapped.tier_used} · ${pct}%`
    : `Backend ${pct}%`;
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

    const tracker = new SelfLearningTracker();
    let statusEl: HTMLDivElement | null = null;
    let learnBarEl: HTMLDivElement | null = null;
    let learnTextEl: HTMLDivElement | null = null;
    let saveMemoryBtnEl: HTMLButtonElement | null = null;
    let pendingEdits: LearnedEditItem[] = [];

    let liveCounts = {
      green: 0,
      ghost: 0,
      amber: 0,
      files: 0,
      repeaters: 0,
    };

    function setWidgetStatus(text: string): void {
      if (statusEl) {
        statusEl.textContent = text;
      }
    }

    function renderLiveCountStatus(): void {
      const parts = [
        `${liveCounts.green} green`,
        `${liveCounts.ghost} ghost`,
        `${liveCounts.amber} amber`,
      ];
      if (liveCounts.files > 0) {
        parts.push(`${liveCounts.files} pdf`);
      }
      if (liveCounts.repeaters > 0) {
        parts.push(`${liveCounts.repeaters} rep`);
      }
      setWidgetStatus(parts.join(' · '));
    }

    function updateLearnConfirmationBar(edits: LearnedEditItem[]): void {
      pendingEdits = edits;
      if (!learnBarEl || !learnTextEl) {
        return;
      }

      if (edits.length === 0) {
        learnBarEl.classList.remove('visible');
        return;
      }

      learnTextEl.textContent = `${edits.length} manual edit(s) ready to learn`;
      learnBarEl.classList.add('visible');
    }

    async function handleSavePendingEdits(): Promise<void> {
      const editsToSave = tracker.getPendingEdits();
      if (editsToSave.length === 0) {
        updateLearnConfirmationBar([]);
        return;
      }

      if (saveMemoryBtnEl) {
        saveMemoryBtnEl.disabled = true;
        saveMemoryBtnEl.textContent = 'Saving...';
      }

      try {
        const req: ApiLearnEditsRequest = {
          type: 'HIRELOOP_API_LEARN_EDITS',
          payload: {
            portal_domain: tracker.getPortalDomain(),
            edits: editsToSave,
          },
        };
        const res = (await browser.runtime.sendMessage(req)) as
          | ApiLearnEditsResponse
          | undefined;

        if (!res || !res.ok) {
          setWidgetStatus(res?.error || 'Failed to save edits');
          return;
        }

        tracker.clearPending();

        if (res.mode === 'SYNCED') {
          setWidgetStatus(`Saved ${res.response.saved_count} to memory`);
        } else {
          setWidgetStatus(
            `Backend offline — queued ${editsToSave.length} locally`,
          );
        }
      } catch (error) {
        console.error('[HireLoop] Save to Memory failed:', error);
        setWidgetStatus('Failed to save edits');
      } finally {
        if (saveMemoryBtnEl) {
          saveMemoryBtnEl.disabled = false;
          saveMemoryBtnEl.textContent = 'Save to Memory';
        }
      }
    }

    function resetAllHighlightsAndTracking(statusText: string): void {
      tracker.stopTracking();
      updateLearnConfirmationBar([]);
      clearConfidenceUi();
      liveCounts = {
        green: 0,
        ghost: 0,
        amber: 0,
        files: 0,
        repeaters: 0,
      };
      setWidgetStatus(statusText);
    }

    async function executeAutoFill(
      simulateGhostOnLocalhost = false,
    ): Promise<{ summary: AutoFillSummary; pipeline: Tier1PipelineResult }> {
      tracker.stopTracking();
      updateLearnConfirmationBar([]);
      clearConfidenceUi();

      const [profile, workExperiences] = await Promise.all([
        loadStoredProfile(),
        loadStoredWorkExperiences(),
      ]);

      const distillResult = distillCareerPageDOM();
      const pipeline = runTier1Matching(distillResult, profile);

      let auto_filled_count = 0;
      let ghost_text_count = 0;
      let manual_amber_count = 0;
      let file_pending_count = 0;
      let files_attached_count = 0;
      let backend_mapped_count = 0;
      let backend_status: 'ONLINE' | 'OFFLINE' | 'SKIPPED' = 'SKIPPED';

      const isLocalhost =
        window.location.hostname === '127.0.0.1' ||
        window.location.hostname === 'localhost';
      const useLocalGhostPreview =
        Boolean(simulateGhostOnLocalhost) && isLocalhost;

      const handleGhostAccepted = () => {
        liveCounts = {
          ...liveCounts,
          green: liveCounts.green + 1,
          ghost: Math.max(0, liveCounts.ghost - 1),
        };
        renderLiveCountStatus();
      };

      const pendingFileFields: DistilledField[] = [];
      const unresolvedForBackend: DistilledField[] = [];

      for (const evaluated of pipeline.evaluated_fields) {
        const { field, decision } = evaluated;
        const targetEl = document.querySelector<HTMLElement>(
          `[data-hl-uid="${escapeCssValue(field.field_uid)}"]`,
        );

        // Defer work-experience repeater controls to fillWorkExperienceRepeaters
        if (
          workExperiences.length > 0 &&
          targetEl &&
          isInsideWorkExperienceRepeater(targetEl)
        ) {
          continue;
        }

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
          pendingFileFields.push(field);
          continue;
        }

        // Handle local async comboboxes before querying backend
        if (field.field_type === 'combobox' && targetEl) {
          const comboboxTarget = resolveComboboxTargetValue(
            field,
            profile,
            workExperiences,
            isLocalhost,
          );
          if (comboboxTarget) {
            const comboboxFilled = await fillAsyncCombobox(
              targetEl,
              comboboxTarget,
            );
            if (comboboxFilled) {
              auto_filled_count += 1;
              continue;
            }
          }
        }

        unresolvedForBackend.push(field);
      }

      // Query FastAPI /api/v1/map-fields for unresolved fields (unless localhost Ghost preview is enabled)
      if (unresolvedForBackend.length > 0 && !useLocalGhostPreview) {
        const backendRes = await requestBackendFieldMapping(
          distillResult.portal_domain,
          unresolvedForBackend,
        );

        if (backendRes.ok) {
          backend_status = 'ONLINE';
          const mappedByUid = new Map<string, BackendMappedField>();
          for (const mapped of backendRes.data.mapped_fields) {
            mappedByUid.set(mapped.field_uid, mapped);
          }

          for (const field of unresolvedForBackend) {
            // Guardrail #4 defense-in-depth: never auto-fill a blocked field even if backend returns it
            if (LEGAL_AND_SENSITIVE_REGEX.test(field.label_text)) {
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

            const mapped = mappedByUid.get(field.field_uid);
            if (!mapped) {
              const outcome = applyFieldResolution({
                field_uid: field.field_uid,
                proposed_value: null,
                confidence_score: 0.2,
                action: 'NEEDS_USER_INPUT',
                badge_note: 'Manual Input Needed',
              });
              if (outcome === 'NEEDS_USER_INPUT') {
                manual_amber_count += 1;
              }
              continue;
            }

            const outcome = applyFieldResolution(
              {
                field_uid: mapped.field_uid,
                proposed_value: mapped.proposed_value,
                confidence_score: mapped.confidence_score,
                action: mapped.action,
                badge_note: buildBackendBadgeNote(mapped),
              },
              { onGhostAccepted: handleGhostAccepted },
            );

            if (outcome === 'AUTO_FILL') {
              auto_filled_count += 1;
              backend_mapped_count += 1;
            } else if (outcome === 'GHOST_TEXT') {
              ghost_text_count += 1;
              backend_mapped_count += 1;
            } else if (outcome === 'NEEDS_USER_INPUT') {
              manual_amber_count += 1;
            }
          }
        } else {
          // Graceful offline degradation
          backend_status = 'OFFLINE';
          for (const field of unresolvedForBackend) {
            const outcome = applyFieldResolution({
              field_uid: field.field_uid,
              proposed_value: null,
              confidence_score: 0.2,
              action: 'NEEDS_USER_INPUT',
              badge_note: 'Manual / Backend Offline',
            });
            if (outcome === 'NEEDS_USER_INPUT') {
              manual_amber_count += 1;
            }
          }
        }
      } else if (unresolvedForBackend.length > 0 && useLocalGhostPreview) {
        backend_status = 'SKIPPED';
        for (const field of unresolvedForBackend) {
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
      }

      // Attach PDFs to file inputs via DataTransfer from IndexedDB
      for (const fileField of pendingFileFields) {
        const fileEl = document.querySelector<HTMLElement>(
          `[data-hl-uid="${escapeCssValue(fileField.field_uid)}"]`,
        );
        if (!(fileEl instanceof HTMLInputElement)) {
          continue;
        }

        const docType = classifyFileInput(fileField);
        if (!docType) {
          markElementAmber(fileEl, 'Upload PDF in Popup');
          file_pending_count += 1;
          continue;
        }

        const storedDoc = await fetchStoredDocument(docType);
        if (!storedDoc) {
          markElementAmber(fileEl, 'Upload PDF in Popup');
          file_pending_count += 1;
          continue;
        }

        const attached = attachPdfToFileInput(
          fileEl,
          storedDoc.base64_data,
          storedDoc.file_name,
        );
        if (attached) {
          markFileAttached(fileEl, storedDoc.file_name);
          files_attached_count += 1;
        } else {
          markElementAmber(fileEl, 'Upload PDF in Popup');
          file_pending_count += 1;
        }
      }

      // Fill dynamic Work Experience repeaters using MutationObserver
      const repeaters_filled_count =
        workExperiences.length > 0
          ? await fillWorkExperienceRepeaters(workExperiences)
          : 0;

      // Capture post-fill snapshot & start confirmation-gated self-learning tracker
      const initialSnapshot = captureFieldSnapshot(distillResult.fields);
      tracker.startTracking(
        distillResult.portal_domain,
        distillResult.fields,
        initialSnapshot,
        updateLearnConfirmationBar,
      );

      liveCounts = {
        green: auto_filled_count,
        ghost: ghost_text_count,
        amber: manual_amber_count,
        files: files_attached_count,
        repeaters: repeaters_filled_count,
      };
      renderLiveCountStatus();

      const summary: AutoFillSummary = {
        auto_filled_count,
        ghost_text_count,
        manual_amber_count,
        file_pending_count,
        files_attached_count,
        repeaters_filled_count,
        backend_status,
        backend_mapped_count,
        tier1_elapsed_ms: pipeline.tier1_elapsed_ms,
        backend_estimated_tokens: pipeline.backend_estimated_tokens,
        total_fields: pipeline.total_fields,
      };

      console.log(
        `[HireLoop] Auto-Fill complete (${backend_status}): ${auto_filled_count} green, ${ghost_text_count} ghost, ${manual_amber_count} amber, ${files_attached_count} pdf, ${repeaters_filled_count} repeaters`,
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
        resetAllHighlightsAndTracking('Ready · Highlights cleared');
      });

      actions.appendChild(autoFillBtn);
      actions.appendChild(clearBtn);

      topRow.appendChild(brand);
      topRow.appendChild(actions);

      // Confirmation-gated self-learning bar (hidden until pendingEdits.length > 0)
      learnBarEl = document.createElement('div');
      learnBarEl.className = 'hl-learn-bar';

      learnTextEl = document.createElement('div');
      learnTextEl.className = 'hl-learn-text';
      learnTextEl.textContent = '';

      const learnActions = document.createElement('div');
      learnActions.className = 'hl-learn-actions';

      saveMemoryBtnEl = document.createElement('button');
      saveMemoryBtnEl.type = 'button';
      saveMemoryBtnEl.className = 'hl-btn hl-btn-save';
      saveMemoryBtnEl.textContent = 'Save to Memory';
      saveMemoryBtnEl.addEventListener('click', () => {
        void handleSavePendingEdits();
      });

      const dismissBtn = document.createElement('button');
      dismissBtn.type = 'button';
      dismissBtn.className = 'hl-btn hl-btn-dismiss';
      dismissBtn.textContent = 'Dismiss';
      dismissBtn.addEventListener('click', () => {
        if (pendingEdits.length > 0) {
          tracker.clearPending();
          setWidgetStatus('Manual edits dismissed');
        }
      });

      learnActions.appendChild(saveMemoryBtnEl);
      learnActions.appendChild(dismissBtn);

      learnBarEl.appendChild(learnTextEl);
      learnBarEl.appendChild(learnActions);

      statusEl = document.createElement('div');
      statusEl.className = 'hl-status';
      statusEl.textContent = 'Ready · Module E6';

      card.appendChild(topRow);
      card.appendChild(learnBarEl);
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
          resetAllHighlightsAndTracking('Ready · Highlights cleared');
          sendResponse({ ok: true });
          return true;
        }

        return undefined;
      },
    );
  },
});
