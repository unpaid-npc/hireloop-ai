import { detectPortalAdapter } from '@/utils/atsAdapters';
import {
  applyFieldResolution,
  clearConfidenceUi,
  markElementAmber,
  markElementAutoFilled,
  markFileAttached,
  renderReviewDrawerContent,
  REVIEW_DRAWER_STYLES,
} from '@/utils/confidenceUi';
import {
  STORAGE_KEY_PROFILE,
  STORAGE_KEY_WORK_EXPERIENCES,
} from '@/utils/defaultSyntheticProfile';
import {
  distillCareerPageDOM,
  queryDeepByFieldUid,
} from '@/utils/domDistiller';
import { attachPdfToFileInput, classifyFileInput } from '@/utils/fileUploader';
import { inspectPageRestrictions } from '@/utils/pageGuard';
import { setReactSafeInputValue } from '@/utils/reactSafeFiller';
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
import { isAllowedBridgeOrigin } from '@/utils/webBridgeProtocol';

const WIDGET_HOST_ID = 'hireloop-widget-host';

const WIDGET_STYLES = `
  :host {
    all: initial;
  }

  .hl-widget-stack {
    display: flex;
    flex-direction: column;
    align-items: flex-end;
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
    min-width: 292px;
    max-width: 352px;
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
    white-space: nowrap;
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
    padding: 5px 9px;
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    gap: 5px;
    transition: background-color 0.15s ease, border-color 0.15s ease, color 0.15s ease;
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

  .hl-btn-review-active {
    border-color: rgba(230, 230, 230, 0.45);
    background: #1b1c1e;
    color: #ffffff;
  }

  .hl-review-badge {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 15px;
    height: 15px;
    padding: 0 4px;
    border-radius: 9999px;
    background: #f59e0b;
    color: #1b1c1e;
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    font-size: 9.5px;
    font-weight: 700;
    line-height: 1;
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

  ${REVIEW_DRAWER_STYLES}

  @media (prefers-reduced-motion: reduce) {
    *,
    *::before,
    *::after {
      animation-duration: 0.01ms !important;
      animation-iteration-count: 1 !important;
      transition-duration: 0.01ms !important;
      scroll-behavior: auto !important;
    }
  }
`;

function isMessageWithType(message, type) {
  return (
    typeof message === 'object' &&
    message !== null &&
    'type' in message &&
    message.type === type
  );
}

function isCandidateLocalProfile(value) {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  return (
    typeof value.full_name === 'string' ||
    typeof value.first_name === 'string' ||
    typeof value.email === 'string'
  );
}

function isWorkExperienceList(value) {
  if (!Array.isArray(value)) {
    return false;
  }
  return value.every(
    (item) =>
      typeof item === 'object' &&
      item !== null &&
      typeof item.company_name === 'string' &&
      typeof item.job_title === 'string',
  );
}

async function loadStoredProfile() {
  const stored = await browser.storage.local.get(STORAGE_KEY_PROFILE);
  const rawProfile = stored[STORAGE_KEY_PROFILE];
  return isCandidateLocalProfile(rawProfile) ? rawProfile : null;
}

async function loadStoredWorkExperiences() {
  const stored = await browser.storage.local.get(STORAGE_KEY_WORK_EXPERIENCES);
  const raw = stored[STORAGE_KEY_WORK_EXPERIENCES];
  return isWorkExperienceList(raw) ? raw : [];
}

async function fetchApprovedFactsFromBackground() {
  try {
    const res = await browser.runtime.sendMessage({
      type: 'HIRELOOP_GET_APPROVED_FACTS',
    });
    if (res && res.ok && Array.isArray(res.facts)) {
      return res.facts;
    }
    return [];
  } catch {
    return [];
  }
}

async function fetchStoredDocument(docType) {
  try {
    const res = await browser.runtime.sendMessage({
      type: 'HIRELOOP_GET_DOCUMENT_DATA',
      doc_type: docType,
    });
    if (res && res.ok) {
      return res.document;
    }
    return null;
  } catch (error) {
    console.error('[HireLoop] Failed to fetch stored document:', error);
    return null;
  }
}

async function requestBackendFieldMapping(portalDomain, fields) {
  try {
    const res = await browser.runtime.sendMessage({
      type: 'HIRELOOP_API_MAP_FIELDS',
      payload: {
        portal_domain: portalDomain,
        fields,
      },
    });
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

function resolveComboboxTargetValue(field, profile, experiences, isLocalhost) {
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

function buildBackendBadgeNote(mapped) {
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

function buildManualFallbackFacts(profile, approvedFacts) {
  const entries = [];
  const seenKeys = new Set();

  const addEntry = (label, value) => {
    const cleanVal = typeof value === 'string' ? value.trim() : '';
    const cleanLabel = typeof label === 'string' ? label.trim() : '';
    if (!cleanLabel || !cleanVal) {
      return;
    }
    const dedupeKey = `${cleanLabel.toLowerCase()}::${cleanVal.toLowerCase()}`;
    if (seenKeys.has(dedupeKey)) {
      return;
    }
    seenKeys.add(dedupeKey);
    entries.push({ label: cleanLabel, value: cleanVal });
  };

  if (profile) {
    const fullName =
      profile.full_name ||
      [profile.first_name, profile.last_name].filter(Boolean).join(' ');
    addEntry('Full Name', fullName);
    addEntry('Email', profile.email);
    addEntry(
      'Phone',
      profile.phone_number
        ? `${profile.phone_code ? `${profile.phone_code} ` : ''}${profile.phone_number}`
        : '',
    );
    addEntry('City', profile.city);
    addEntry('LinkedIn', profile.linkedin_url);
    addEntry('GitHub', profile.github_url);
    addEntry('Current Company', profile.current_company);
    addEntry('Current Title', profile.current_title);
  }

  if (Array.isArray(approvedFacts)) {
    for (const fact of approvedFacts) {
      if (fact?.approval_status && fact.approval_status !== 'approved') {
        continue;
      }
      addEntry(fact?.fact_label || fact?.fact_key || 'Document Fact', fact?.fact_value);
    }
  }

  return entries;
}

export default defineContentScript({
  matches: [
    '*://*.myworkdayjobs.com/*',
    '*://*.greenhouse.io/*',
    '*://*.lever.co/*',
    '*://*.ashbyhq.com/*',
    '*://*.smartrecruiters.com/*',
    '*://*.workable.com/*',
    '*://*.bamboohr.com/*',
    'http://127.0.0.1:4173/*',
    'http://localhost:4173/*',
  ],
  main() {
    // Never mount the job-form autofill widget on HireLoop AI's own landing page
    if (isAllowedBridgeOrigin(window.location.origin)) {
      return;
    }
    if (window.__hireloopContentInitialized) {
      return;
    }
    window.__hireloopContentInitialized = true;
    console.log('[HireLoop] Content script attached');

    const tracker = new SelfLearningTracker();
    let statusEl = null;
    let learnBarEl = null;
    let learnTextEl = null;
    let saveMemoryBtnEl = null;
    let reviewBtnEl = null;
    let reviewBadgeEl = null;
    let drawerEl = null;
    let isDrawerOpen = false;
    let pendingEdits = [];

    let liveCounts = {
      green: 0,
      ghost: 0,
      amber: 0,
      files: 0,
      repeaters: 0,
    };

    let reviewState = {
      adapter: detectPortalAdapter(window.location.href, document),
      pageGuard: {
        status: 'ok',
        reason: null,
        limitationMessage: null,
        warnings: [],
        manualFallbackRecommended: false,
        crossOriginIframeCount: 0,
        hasInlineCaptcha: false,
      },
      reviewItems: [],
      manualFacts: [],
    };

    function setWidgetStatus(text) {
      if (statusEl) {
        statusEl.textContent = text;
      }
    }

    function renderLiveCountStatus() {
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

    function computeAttentionBadgeCount() {
      const conflicts = reviewState.reviewItems.filter(
        (item) => item.status === 'Conflict',
      ).length;
      const warnings = Array.isArray(reviewState.pageGuard?.warnings)
        ? reviewState.pageGuard.warnings.length
        : 0;
      const blocked = reviewState.pageGuard?.status === 'blocked' ? 1 : 0;
      return conflicts + Math.max(warnings, blocked);
    }

    function syncReviewDrawerUi() {
      if (reviewBadgeEl) {
        const badgeCount = computeAttentionBadgeCount();
        if (badgeCount > 0) {
          reviewBadgeEl.textContent = String(badgeCount);
          reviewBadgeEl.style.display = 'inline-flex';
        } else {
          reviewBadgeEl.textContent = '';
          reviewBadgeEl.style.display = 'none';
        }
      }

      if (reviewBtnEl) {
        reviewBtnEl.classList.toggle('hl-btn-review-active', isDrawerOpen);
        reviewBtnEl.setAttribute('aria-expanded', String(isDrawerOpen));
      }

      if (drawerEl) {
        drawerEl.classList.toggle('open', isDrawerOpen);
        renderReviewDrawerContent(drawerEl, reviewState, {
          onClose: () => {
            isDrawerOpen = false;
            syncReviewDrawerUi();
          },
          onResolveConflict: (fieldUid, chosenAlt) => {
            const targetEl = queryDeepByFieldUid(fieldUid);
            if (!targetEl || !chosenAlt?.value) {
              return;
            }
            const filled = setReactSafeInputValue(targetEl, chosenAlt.value);
            if (!filled) {
              return;
            }
            markElementAutoFilled(targetEl);

            let resolvedFromConflict = false;
            reviewState = {
              ...reviewState,
              reviewItems: reviewState.reviewItems.map((item) => {
                if (item.field_uid !== fieldUid) {
                  return item;
                }
                if (item.status === 'Conflict' || item.status === 'Review / Ghost') {
                  resolvedFromConflict = true;
                }
                return {
                  ...item,
                  status: 'Filled',
                  proposed_value: chosenAlt.value,
                  source_label: chosenAlt.source_label || item.source_label,
                  conflict_warning: null,
                  alternatives: [],
                };
              }),
            };

            if (resolvedFromConflict) {
              liveCounts = {
                ...liveCounts,
                green: liveCounts.green + 1,
                ghost: Math.max(0, liveCounts.ghost - 1),
              };
              renderLiveCountStatus();
            }

            syncReviewDrawerUi();
          },
        });
      }
    }

    function updateLearnConfirmationBar(edits) {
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

    async function handleSavePendingEdits() {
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
        const res = await browser.runtime.sendMessage({
          type: 'HIRELOOP_API_LEARN_EDITS',
          payload: {
            portal_domain: tracker.getPortalDomain(),
            edits: editsToSave,
          },
        });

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

    function resetAllHighlightsAndTracking(statusText) {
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
      reviewState = {
        ...reviewState,
        reviewItems: [],
      };
      isDrawerOpen = false;
      syncReviewDrawerUi();
      setWidgetStatus(statusText);
    }

    async function executeAutoFill(
      simulateGhostOnLocalhost = false,
      providedApprovedFacts = null,
    ) {
      tracker.stopTracking();
      updateLearnConfirmationBar([]);
      clearConfidenceUi();

      const [profile, workExperiences, approvedFacts] = await Promise.all([
        loadStoredProfile(),
        loadStoredWorkExperiences(),
        Array.isArray(providedApprovedFacts)
          ? Promise.resolve(providedApprovedFacts)
          : fetchApprovedFactsFromBackground(),
      ]);

      const adapter = detectPortalAdapter(window.location.href, document);
      const distillResult = distillCareerPageDOM();
      const pageGuard = inspectPageRestrictions(document, distillResult);
      const manualFacts = buildManualFallbackFacts(profile, approvedFacts);

      // Pause cleanly without bypassing when anti-bot interstitial or login wall blocks the page
      if (pageGuard.status === 'blocked') {
        const emptyPipeline = runTier1Matching(
          { ...distillResult, fields: [] },
          profile,
          approvedFacts,
        );
        reviewState = {
          adapter,
          pageGuard,
          reviewItems: [],
          manualFacts,
        };
        isDrawerOpen = true;
        syncReviewDrawerUi();
        setWidgetStatus(
          pageGuard.reason === 'login_wall'
            ? 'Paused · Sign-in gate detected'
            : 'Paused · Verification required',
        );

        return {
          summary: {
            auto_filled_count: 0,
            ghost_text_count: 0,
            manual_amber_count: 0,
            file_pending_count: 0,
            files_attached_count: 0,
            repeaters_filled_count: 0,
            backend_status: 'PAUSED_GUARD',
            backend_mapped_count: 0,
            tier1_elapsed_ms: emptyPipeline.tier1_elapsed_ms,
            backend_estimated_tokens: 0,
            total_fields: distillResult.fields.length,
            adapter_label: adapter.label,
            page_guard: pageGuard,
            restriction_notice: pageGuard.limitationMessage,
          },
          pipeline: emptyPipeline,
        };
      }

      const pipeline = runTier1Matching(distillResult, profile, approvedFacts);

      let auto_filled_count = 0;
      let ghost_text_count = 0;
      let manual_amber_count = 0;
      let file_pending_count = 0;
      let files_attached_count = 0;
      let backend_mapped_count = 0;
      let conflict_count = 0;
      let backend_status = 'SKIPPED';

      const reviewItems = [];
      const upsertReviewItem = (entry) => {
        const existingIdx = reviewItems.findIndex(
          (item) => item.field_uid === entry.field_uid,
        );
        if (existingIdx >= 0) {
          reviewItems[existingIdx] = entry;
        } else {
          reviewItems.push(entry);
        }
      };

      const isLocalhost =
        window.location.hostname === '127.0.0.1' ||
        window.location.hostname === 'localhost';
      const useLocalGhostPreview =
        Boolean(simulateGhostOnLocalhost) && isLocalhost;

      const handleGhostAccepted = (fieldUid, acceptedValue) => {
        liveCounts = {
          ...liveCounts,
          green: liveCounts.green + 1,
          ghost: Math.max(0, liveCounts.ghost - 1),
        };
        renderLiveCountStatus();

        if (fieldUid) {
          reviewState = {
            ...reviewState,
            reviewItems: reviewState.reviewItems.map((item) =>
              item.field_uid === fieldUid
                ? {
                    ...item,
                    status: 'Filled',
                    proposed_value: acceptedValue || item.proposed_value,
                    conflict_warning: null,
                    alternatives: [],
                  }
                : item,
            ),
          };
          syncReviewDrawerUi();
        }
      };

      const pendingFileFields = [];
      const unresolvedForBackend = [];

      for (const evaluated of pipeline.evaluated_fields) {
        const { field, decision } = evaluated;
        const targetEl = queryDeepByFieldUid(field.field_uid);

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
            confidence_score: evaluated.confidence_score ?? 0.98,
            action: 'AUTO_FILL',
          });
          if (outcome === 'AUTO_FILL') {
            auto_filled_count += 1;
            upsertReviewItem({
              field_uid: field.field_uid,
              label_text: field.label_text,
              proposed_value: evaluated.proposed_value,
              source_label: evaluated.source_label || 'Local Profile',
              status: 'Filled',
              conflict_warning: null,
              alternatives: [],
            });
          } else {
            markElementAmber(targetEl, 'Review Value');
            manual_amber_count += 1;
            upsertReviewItem({
              field_uid: field.field_uid,
              label_text: field.label_text,
              proposed_value: evaluated.proposed_value,
              source_label: evaluated.source_label || 'Local Profile',
              status: 'Missing',
              conflict_warning: null,
              alternatives: [],
            });
          }
          continue;
        }

        if (decision === 'TIER_1_CONFLICT') {
          conflict_count += 1;
          const outcome = applyFieldResolution(
            {
              field_uid: field.field_uid,
              proposed_value: evaluated.proposed_value ?? null,
              confidence_score: evaluated.confidence_score ?? 0.65,
              action: 'GHOST_TEXT',
              conflict_warning: evaluated.conflict_warning,
            },
            { onGhostAccepted: handleGhostAccepted },
          );
          if (outcome === 'GHOST_TEXT') {
            ghost_text_count += 1;
          }
          upsertReviewItem({
            field_uid: field.field_uid,
            label_text: field.label_text,
            proposed_value: evaluated.proposed_value,
            source_label: evaluated.source_label || 'Multiple Sources',
            status: 'Conflict',
            conflict_warning: evaluated.conflict_warning,
            alternatives: evaluated.alternatives || [],
          });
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
          upsertReviewItem({
            field_uid: field.field_uid,
            label_text: field.label_text,
            proposed_value: null,
            source_label: 'Guardrail #4 — Blocked',
            status: 'Blocked',
            conflict_warning: null,
            alternatives: [],
          });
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
              upsertReviewItem({
                field_uid: field.field_uid,
                label_text: field.label_text,
                proposed_value: comboboxTarget,
                source_label: 'Local Profile / Work History',
                status: 'Filled',
                conflict_warning: null,
                alternatives: [],
              });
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
          const mappedByUid = new Map();
          for (const mapped of backendRes.data.mapped_fields) {
            mappedByUid.set(mapped.field_uid, mapped);
          }

          for (const field of unresolvedForBackend) {
            // Guardrail #4 defense-in-depth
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
              upsertReviewItem({
                field_uid: field.field_uid,
                label_text: field.label_text,
                proposed_value: null,
                source_label: 'Guardrail #4 — Blocked',
                status: 'Blocked',
                conflict_warning: null,
                alternatives: [],
              });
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
              upsertReviewItem({
                field_uid: field.field_uid,
                label_text: field.label_text,
                proposed_value: null,
                source_label: null,
                status: 'Missing',
                conflict_warning: null,
                alternatives: [],
              });
              continue;
            }

            const hasBackendConflict =
              Boolean(mapped.conflict_warning) &&
              Array.isArray(mapped.alternatives) &&
              mapped.alternatives.length > 0;
            const effectiveAction = hasBackendConflict
              ? 'GHOST_TEXT'
              : mapped.action;
            const effectiveConfidence = hasBackendConflict
              ? Math.min(0.75, Math.max(0.55, mapped.confidence_score || 0.65))
              : mapped.confidence_score;

            const outcome = applyFieldResolution(
              {
                field_uid: mapped.field_uid,
                proposed_value: mapped.proposed_value,
                confidence_score: effectiveConfidence,
                action: effectiveAction,
                badge_note: buildBackendBadgeNote(mapped),
                conflict_warning: mapped.conflict_warning,
              },
              { onGhostAccepted: handleGhostAccepted },
            );

            const sourceLabel =
              mapped.source_label || buildBackendBadgeNote(mapped);

            if (outcome === 'AUTO_FILL') {
              auto_filled_count += 1;
              backend_mapped_count += 1;
              upsertReviewItem({
                field_uid: field.field_uid,
                label_text: field.label_text,
                proposed_value: mapped.proposed_value,
                source_label: sourceLabel,
                status: 'Filled',
                conflict_warning: null,
                alternatives: [],
              });
            } else if (outcome === 'GHOST_TEXT') {
              ghost_text_count += 1;
              backend_mapped_count += 1;
              if (hasBackendConflict) {
                conflict_count += 1;
              }
              upsertReviewItem({
                field_uid: field.field_uid,
                label_text: field.label_text,
                proposed_value: mapped.proposed_value,
                source_label: sourceLabel,
                status: hasBackendConflict ? 'Conflict' : 'Review / Ghost',
                conflict_warning: mapped.conflict_warning || null,
                alternatives: mapped.alternatives || [],
              });
            } else if (outcome === 'NEEDS_USER_INPUT') {
              manual_amber_count += 1;
              upsertReviewItem({
                field_uid: field.field_uid,
                label_text: field.label_text,
                proposed_value: null,
                source_label:
                  mapped.source_type === 'guardrail'
                    ? sourceLabel
                    : null,
                status:
                  mapped.source_type === 'guardrail' ? 'Blocked' : 'Missing',
                conflict_warning: null,
                alternatives: [],
              });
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
            upsertReviewItem({
              field_uid: field.field_uid,
              label_text: field.label_text,
              proposed_value: null,
              source_label: null,
              status: 'Missing',
              conflict_warning: null,
              alternatives: [],
            });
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
            upsertReviewItem({
              field_uid: field.field_uid,
              label_text: field.label_text,
              proposed_value: '30',
              source_label: 'Local Demo Ghost Preview',
              status: 'Review / Ghost',
              conflict_warning: null,
              alternatives: [],
            });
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
            upsertReviewItem({
              field_uid: field.field_uid,
              label_text: field.label_text,
              proposed_value: '5+ years',
              source_label: 'Local Demo Ghost Preview',
              status: 'Review / Ghost',
              conflict_warning: null,
              alternatives: [],
            });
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
          upsertReviewItem({
            field_uid: field.field_uid,
            label_text: field.label_text,
            proposed_value: null,
            source_label: null,
            status: 'Missing',
            conflict_warning: null,
            alternatives: [],
          });
        }
      }

      // Attach PDFs to file inputs via DataTransfer from IndexedDB
      for (const fileField of pendingFileFields) {
        const fileEl = queryDeepByFieldUid(fileField.field_uid);
        if (!fileEl || fileEl.tagName !== 'INPUT') {
          continue;
        }

        const docType = classifyFileInput(fileField);
        if (!docType) {
          markElementAmber(fileEl, 'Upload PDF in Popup');
          file_pending_count += 1;
          upsertReviewItem({
            field_uid: fileField.field_uid,
            label_text: fileField.label_text,
            proposed_value: null,
            source_label: 'Local IndexedDB PDF',
            status: 'Missing',
            conflict_warning: null,
            alternatives: [],
          });
          continue;
        }

        const storedDoc = await fetchStoredDocument(docType);
        if (!storedDoc) {
          markElementAmber(fileEl, 'Upload PDF in Popup');
          file_pending_count += 1;
          upsertReviewItem({
            field_uid: fileField.field_uid,
            label_text: fileField.label_text,
            proposed_value: null,
            source_label: 'Local IndexedDB PDF',
            status: 'Missing',
            conflict_warning: null,
            alternatives: [],
          });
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
          upsertReviewItem({
            field_uid: fileField.field_uid,
            label_text: fileField.label_text,
            proposed_value: storedDoc.file_name,
            source_label: 'Local IndexedDB PDF',
            status: 'Filled',
            conflict_warning: null,
            alternatives: [],
          });
        } else {
          markElementAmber(fileEl, 'Upload PDF in Popup');
          file_pending_count += 1;
          upsertReviewItem({
            field_uid: fileField.field_uid,
            label_text: fileField.label_text,
            proposed_value: null,
            source_label: 'Local IndexedDB PDF',
            status: 'Missing',
            conflict_warning: null,
            alternatives: [],
          });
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

      reviewState = {
        adapter,
        pageGuard,
        reviewItems,
        manualFacts,
      };

      // Auto-expand Review Drawer when cross-source conflicts need explicit user selection
      if (conflict_count > 0) {
        isDrawerOpen = true;
      }
      syncReviewDrawerUi();

      const summary = {
        auto_filled_count,
        ghost_text_count,
        manual_amber_count,
        file_pending_count,
        files_attached_count,
        repeaters_filled_count,
        conflict_count,
        backend_status,
        backend_mapped_count,
        tier1_elapsed_ms: pipeline.tier1_elapsed_ms,
        backend_estimated_tokens: pipeline.backend_estimated_tokens,
        total_fields: pipeline.total_fields,
        adapter_label: adapter.label,
        page_guard: pageGuard,
        restriction_notice:
          pageGuard.status === 'warning' ? pageGuard.limitationMessage : null,
      };

      console.log(
        `[HireLoop] Auto-Fill complete (${adapter.label}, ${backend_status}): ${auto_filled_count} green, ${ghost_text_count} ghost, ${manual_amber_count} amber, ${files_attached_count} pdf, ${repeaters_filled_count} repeaters`,
      );

      return { summary, pipeline };
    }

    function mountFloatingWidget() {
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

      const stack = document.createElement('div');
      stack.className = 'hl-widget-stack';

      // Expandable Raycast-dark Review Drawer mounted above compact action bar
      drawerEl = document.createElement('aside');
      drawerEl.className = 'hl-drawer';
      drawerEl.setAttribute('aria-label', 'HireLoop AI Review Drawer');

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

      reviewBtnEl = document.createElement('button');
      reviewBtnEl.type = 'button';
      reviewBtnEl.className = 'hl-btn hl-btn-secondary';
      reviewBtnEl.setAttribute('aria-expanded', 'false');

      const reviewLabel = document.createElement('span');
      reviewLabel.textContent = 'Review';

      reviewBadgeEl = document.createElement('span');
      reviewBadgeEl.className = 'hl-review-badge';
      reviewBadgeEl.style.display = 'none';

      reviewBtnEl.appendChild(reviewLabel);
      reviewBtnEl.appendChild(reviewBadgeEl);

      const clearBtn = document.createElement('button');
      clearBtn.type = 'button';
      clearBtn.className = 'hl-btn hl-btn-secondary';
      clearBtn.textContent = 'Clear';

      autoFillBtn.addEventListener('click', () => {
        setWidgetStatus('Running Auto-Fill...');
        executeAutoFill(false, null).catch((error) => {
          console.error('[HireLoop] Widget Auto-Fill failed:', error);
          setWidgetStatus('Auto-Fill error');
        });
      });

      reviewBtnEl.addEventListener('click', () => {
        isDrawerOpen = !isDrawerOpen;
        syncReviewDrawerUi();
      });

      clearBtn.addEventListener('click', () => {
        resetAllHighlightsAndTracking('Ready · Highlights cleared');
      });

      actions.appendChild(autoFillBtn);
      actions.appendChild(reviewBtnEl);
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
        handleSavePendingEdits();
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

      const initialAdapter = detectPortalAdapter(window.location.href, document);
      statusEl = document.createElement('div');
      statusEl.className = 'hl-status';
      statusEl.textContent = `Ready · ${initialAdapter.label}`;

      card.appendChild(topRow);
      card.appendChild(learnBarEl);
      card.appendChild(statusEl);

      stack.appendChild(drawerEl);
      stack.appendChild(card);

      shadowRoot.appendChild(styleEl);
      shadowRoot.appendChild(stack);

      document.body.appendChild(host);
      syncReviewDrawerUi();
    }

    if (document.body) {
      mountFloatingWidget();
    } else {
      document.addEventListener('DOMContentLoaded', mountFloatingWidget, {
        once: true,
      });
    }

    browser.runtime.onMessage.addListener((message, _sender, sendResponse) => {
      if (isMessageWithType(message, 'HIRELOOP_SCAN_DOM')) {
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

      if (isMessageWithType(message, 'HIRELOOP_SCAN_AND_TIER1')) {
        (async () => {
          try {
            const [profile, approvedFacts] = await Promise.all([
              loadStoredProfile(),
              Array.isArray(message.approvedFacts)
                ? Promise.resolve(message.approvedFacts)
                : fetchApprovedFactsFromBackground(),
            ]);
            const distillResult = distillCareerPageDOM();
            const res = runTier1Matching(distillResult, profile, approvedFacts);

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

      if (isMessageWithType(message, 'HIRELOOP_AUTO_FILL')) {
        (async () => {
          try {
            const { summary, pipeline } = await executeAutoFill(
              Boolean(message.simulateGhostOnLocalhost),
              Array.isArray(message.approvedFacts)
                ? message.approvedFacts
                : null,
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

      if (isMessageWithType(message, 'HIRELOOP_CLEAR_HIGHLIGHTS')) {
        resetAllHighlightsAndTracking('Ready · Highlights cleared');
        sendResponse({ ok: true });
        return true;
      }

      return undefined;
    });
  },
});
