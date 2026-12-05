import { detectPortalAdapter } from '@/utils/atsAdapters';
import {
  acceptAllGhostSuggestions,
  acceptGhostSuggestionByFieldUid,
  applyFieldResolution,
  clearConfidenceUi,
  computeFormScanMetrics,
  markElementAmber,
  markElementAutoFilled,
  markElementProtected,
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
  findVisibleFileUploadContainer,
  isReactSelectInput,
  queryDeepAllByFieldUid,
  queryDeepByFieldUid,
} from '@/utils/domDistiller';
import { attachPdfToFileInput, classifyFileInput } from '@/utils/fileUploader';
import {
  aggregateFrameScanResults,
  aggregateFrameSummaries,
  shouldMountFloatingWidget,
} from '@/utils/frameCoordinator';
import { inspectPageRestrictions } from '@/utils/pageGuard';
import {
  normalizeNumericInputValue,
  setReactSafeInputValue,
} from '@/utils/reactSafeFiller';
import {
  fillAsyncCombobox,
  fillWorkExperienceRepeaters,
  isInsideWorkExperienceRepeater,
} from '@/utils/repeaterHandler';
import {
  captureFieldSnapshot,
  readControlValue,
  SelfLearningTracker,
} from '@/utils/selfLearningTracker';
import {
  AUTOFILL_SOURCE_MODES,
  isSensitiveField,
  isValueSemanticallyCompatibleWithField,
  runTier1Matching,
} from '@/utils/tier1Heuristics';
import { isHireLoopAppOrigin } from '@/utils/webBridgeProtocol';

const WIDGET_HOST_ID = 'hireloop-widget-host';
const MAP_FIELDS_BATCH_SIZE = 25;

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
    font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    background: #f6f3f1;
    color: #242424;
    border: 1px solid #cecac8;
    border-radius: 24px;
    padding: 12px 14px;
    display: flex;
    flex-direction: column;
    gap: 8px;
    min-width: 340px;
    max-width: 410px;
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
    gap: 7px;
    font-family: 'Newsreader', Georgia, Cambria, 'Times New Roman', serif;
    font-size: 16px;
    font-weight: 400;
    letter-spacing: -0.02em;
    color: #242424;
    white-space: nowrap;
  }

  .hl-diamond {
    width: 8px;
    height: 8px;
    border-radius: 9999px;
    background: #34c77b;
    flex-shrink: 0;
  }

  .hl-actions {
    display: inline-flex;
    align-items: center;
    gap: 6px;
  }

  .hl-btn {
    appearance: none;
    border-radius: 100px;
    font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    font-size: 10.5px;
    font-weight: 400;
    letter-spacing: -0.01em;
    text-transform: uppercase;
    padding: 6px 11px;
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    gap: 5px;
    transition: background-color 0.16s cubic-bezier(0.22, 1, 0.36, 1), border-color 0.16s cubic-bezier(0.22, 1, 0.36, 1), color 0.16s cubic-bezier(0.22, 1, 0.36, 1);
  }

  .hl-btn-primary {
    border: 1px solid #2b59d1;
    background: #2b59d1;
    color: #ffffff;
  }

  .hl-btn-primary:hover {
    background: #2149b3;
    border-color: #2149b3;
  }

  .hl-btn-secondary {
    border: 1px solid #cecac8;
    background: #f6f3f1;
    color: #242424;
  }

  .hl-btn-secondary:hover {
    border-color: #242424;
    background: rgba(36, 36, 36, 0.05);
    color: #242424;
  }

  .hl-btn-review-active {
    border-color: #242424;
    background: #cfdaf5;
    color: #242424;
  }

  .hl-review-badge {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 15px;
    height: 15px;
    padding: 0 4px;
    border-radius: 9999px;
    background: #242424;
    color: #f6f3f1;
    font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    font-size: 9.5px;
    font-weight: 500;
    line-height: 1;
  }

  .hl-btn-save {
    border: 1px solid #242424;
    background: #242424;
    color: #f6f3f1;
    padding: 5px 10px;
    font-size: 10px;
  }

  .hl-btn-save:hover {
    background: #3a3a3a;
    border-color: #3a3a3a;
  }

  .hl-btn-dismiss {
    border: 1px solid #cecac8;
    background: #f6f3f1;
    color: #4e4d4d;
    padding: 5px 9px;
    font-size: 10px;
  }

  .hl-btn-dismiss:hover {
    color: #242424;
    border-color: #242424;
  }

  .hl-learn-bar {
    display: none;
    flex-direction: column;
    gap: 6px;
    padding: 9px 10px;
    border-radius: 14px;
    background: rgba(207, 218, 245, 0.45);
    border: 1px solid #cecac8;
  }

  .hl-learn-bar.visible {
    display: flex;
  }

  .hl-learn-text {
    font-size: 10.5px;
    font-weight: 500;
    color: #242424;
  }

  .hl-learn-actions {
    display: flex;
    align-items: center;
    gap: 6px;
  }

  .hl-status {
    font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    font-size: 10px;
    letter-spacing: 0.02em;
    color: #797776;
    padding-top: 6px;
    border-top: 1px solid #cecac8;
  }

  ${REVIEW_DRAWER_STYLES}

  @media (prefers-reduced-motion: reduce) {
    *,
    *::before,
    *::after {
      animation-duration: 0.001ms !important;
      animation-iteration-count: 1 !important;
      transition-duration: 0.001ms !important;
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

async function fetchAutofillContextFromBackground() {
  try {
    const res = await browser.runtime.sendMessage({
      type: 'HIRELOOP_GET_AUTOFILL_CONTEXT',
    });
    if (res && res.ok) {
      return {
        profile: isCandidateLocalProfile(res.profile) ? res.profile : null,
        workExperiences: isWorkExperienceList(res.workExperiences)
          ? res.workExperiences
          : [],
        approvedFacts: Array.isArray(res.approvedFacts) ? res.approvedFacts : [],
        autofillSourceMode:
          res.autofillSourceMode === AUTOFILL_SOURCE_MODES.VAULT_PLUS_SITE_MEMORY
            ? AUTOFILL_SOURCE_MODES.VAULT_PLUS_SITE_MEMORY
            : AUTOFILL_SOURCE_MODES.VAULT_ONLY,
      };
    }
  } catch {
    // Fallback to direct local reads below
  }

  const [profile, workExperiences, approvedFacts] = await Promise.all([
    loadStoredProfile(),
    loadStoredWorkExperiences(),
    fetchApprovedFactsFromBackground(),
  ]);
  return {
    profile,
    workExperiences,
    approvedFacts,
    autofillSourceMode: AUTOFILL_SOURCE_MODES.VAULT_ONLY,
  };
}

function normalizeDomainMemoryLabel(rawLabel) {
  return String(rawLabel || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .slice(0, 300);
}

async function fetchDomainMemoryFromBackground(portalDomain) {
  try {
    const res = await browser.runtime.sendMessage({
      type: 'HIRELOOP_GET_DOMAIN_MEMORY',
      portal_domain: portalDomain,
    });
    if (res && res.ok && Array.isArray(res.entries)) {
      return res.entries;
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

function isSensitiveFieldDescriptor(field) {
  return isSensitiveField(field);
}

function extractPageContext() {
  try {
    const h1 = document.querySelector('h1');
    const h2 = document.querySelector('h2');
    const jobTitle = String(
      h1?.textContent || h2?.textContent || document.title || '',
    )
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 160);

    const ogSite =
      document
        .querySelector('meta[property="og:site_name"]')
        ?.getAttribute('content') || '';
    const companyName = String(ogSite || window.location.hostname || '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 120);

    const descChunks = [];
    const descCandidates = document.querySelectorAll(
      '[class*="description"], [class*="job-desc"], [class*="posting"], main p, article p, section p',
    );
    let collectedLen = 0;
    for (const node of Array.from(descCandidates)) {
      if (node.closest?.('[data-hireloop-ui], form')) {
        continue;
      }
      const txt = String(node.textContent || '')
        .replace(/\s+/g, ' ')
        .trim();
      if (txt.length < 25) {
        continue;
      }
      descChunks.push(txt);
      collectedLen += txt.length + 1;
      if (collectedLen >= 1200) {
        break;
      }
    }

    return {
      job_title: jobTitle,
      company_name: companyName,
      job_description_excerpt: descChunks.join(' ').slice(0, 1200).trim(),
    };
  } catch {
    return { job_title: '', company_name: '', job_description_excerpt: '' };
  }
}

async function requestBackendFieldMapping(
  portalDomain,
  fields,
  pageContext = null,
  useLearnedQa = false,
) {
  const safeFields = Array.isArray(fields)
    ? fields.filter((field) => !isSensitiveFieldDescriptor(field))
    : [];

  if (safeFields.length === 0) {
    return { ok: true, data: { mapped_fields: [] } };
  }

  const batches = [];
  for (let i = 0; i < safeFields.length; i += MAP_FIELDS_BATCH_SIZE) {
    batches.push(
      safeFields.slice(i, i + MAP_FIELDS_BATCH_SIZE).map((field) => ({
        field_uid: field.field_uid,
        label_text: field.label_text,
        section_header: field.section_header || '',
        field_type: field.field_type,
        automation_id: field.automation_id || '',
        options: Array.isArray(field.options) ? field.options : [],
        required: Boolean(field.required),
      })),
    );
  }

  const settled = await Promise.allSettled(
    batches.map((batch) => {
      const payload = {
        portal_domain: portalDomain,
        fields: batch,
        use_learned_qa: Boolean(useLearnedQa),
      };
      if (pageContext && typeof pageContext === 'object') {
        payload.page_context = pageContext;
      }
      return browser.runtime.sendMessage({
        type: 'HIRELOOP_API_MAP_FIELDS',
        payload,
      });
    }),
  );

  const allMapped = [];
  let anyBatchSucceeded = false;
  let lastError = 'Backend mapping unavailable';

  for (const result of settled) {
    if (result.status === 'fulfilled') {
      const res = result.value;
      if (res && res.ok && Array.isArray(res.data?.mapped_fields)) {
        anyBatchSucceeded = true;
        allMapped.push(...res.data.mapped_fields);
      } else if (res?.error) {
        lastError = res.error;
      }
    } else if (result.reason) {
      lastError =
        result.reason instanceof Error
          ? result.reason.message
          : 'Backend mapping unavailable';
    }
  }

  if (anyBatchSucceeded) {
    return {
      ok: true,
      data: { mapped_fields: allMapped },
    };
  }

  return {
    ok: false,
    offline: true,
    error: lastError,
  };
}

function resolveComboboxTargetValue(field, profile, experiences, isLocalhost) {
  const label = String(field.label_text || '');

  if (/\b(?:stack|tech|skill|framework|language|backend)\b/i.test(label)) {
    const mentionsPythonFastApi = experiences.some((exp) =>
      /python|fastapi/i.test(`${exp.job_title} ${exp.summary_text}`),
    );
    if (mentionsPythonFastApi || isLocalhost) {
      return 'Python & FastAPI';
    }
  }

  if (
    /\b(?:city|where\s+do\s+you\s+plan\s+on\s+working\s+from|payroll\s+location|work\s+location|location\s*\(?city\)?|select\s+city)\b/i.test(
      label,
    ) &&
    profile?.city
  ) {
    return profile.city;
  }

  if (/\b(?:state|province|select\s+state)\b/i.test(label) && profile?.state) {
    return profile.state;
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
    '*://*.workday.com/*',
    '*://*.greenhouse.io/*',
    '*://*.lever.co/*',
    '*://*.ashbyhq.com/*',
    '*://*.smartrecruiters.com/*',
    '*://*.workable.com/*',
    '*://*.bamboohr.com/*',
    'http://127.0.0.1:4173/*',
    'http://localhost:4173/*',
    'http://127.0.0.1:4174/*',
    'http://localhost:4174/*',
  ],
  allFrames: true,
  main() {
    // Never mount or run the job-form autofill engine on HireLoop AI's own web app
    if (isHireLoopAppOrigin(window.location.origin)) {
      return;
    }
    if (window.__hireloopContentInitialized) {
      return;
    }
    window.__hireloopContentInitialized = true;
    const isTopFrame = shouldMountFloatingWidget(window);
    let subframePendingCount = 0;
    let activeAutofillSourceMode = AUTOFILL_SOURCE_MODES.VAULT_ONLY;
    console.log(
      `[HireLoop] Content script attached (${isTopFrame ? 'top-frame' : 'iframe'})`,
    );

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
    let progressListeners = [];
    let lastDistilledFields = [];
    let lastSkippedSensitiveCount = 0;

    let liveCounts = {
      green: 0,
      ghost: 0,
      amber: 0,
      protectedCount: 0,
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
      scanMetrics: null,
    };

    function setWidgetStatus(text) {
      if (statusEl) {
        statusEl.textContent = text;
      }
    }

    function renderLiveCountStatus() {
      const progress = reviewState.scanMetrics?.progress;
      if (progress) {
        const parts = [`Filled ${progress.filled}`];
        if ((progress.suggestions || 0) > 0) {
          parts.push(`Suggestions ${progress.suggestions}`);
        }
        parts.push(`Remaining ${progress.remaining}`);
        if (progress.protectedSkipped > 0) {
          parts.push(`Protected ${progress.protectedSkipped}`);
        }
        if (liveCounts.files > 0) {
          parts.push(
            `${liveCounts.files} ${liveCounts.files === 1 ? 'File' : 'Files'}`,
          );
        }
        if (liveCounts.repeaters > 0) {
          parts.push(`${liveCounts.repeaters} Rep`);
        }
        setWidgetStatus(parts.join(' · '));
        return;
      }

      const parts = [
        `${liveCounts.green} filled`,
        `${liveCounts.ghost} suggested`,
        `${liveCounts.amber} needs input`,
      ];
      if (liveCounts.protectedCount > 0) {
        parts.push(`${liveCounts.protectedCount} protected`);
      }
      if (liveCounts.files > 0) {
        parts.push(
          `${liveCounts.files} ${liveCounts.files === 1 ? 'file' : 'files'}`,
        );
      }
      if (liveCounts.repeaters > 0) {
        parts.push(`${liveCounts.repeaters} rep`);
      }
      setWidgetStatus(parts.join(' · '));
    }

    function computeAttentionBadgeCount() {
      const remaining = reviewState.scanMetrics?.progress?.remaining ??
        reviewState.reviewItems.filter(
          (item) =>
            item.status === 'Conflict' ||
            item.status === 'Review / Ghost' ||
            item.status === 'Missing',
        ).length;
      const warnings = Array.isArray(reviewState.pageGuard?.warnings)
        ? reviewState.pageGuard.warnings.length
        : 0;
      const blocked = reviewState.pageGuard?.status === 'blocked' ? 1 : 0;
      return remaining + Math.max(warnings, blocked);
    }

    function stopProgressTracking() {
      for (const bound of progressListeners) {
        bound.target.removeEventListener(bound.event, bound.handler);
      }
      progressListeners = [];
    }

    function recomputeAndSyncLiveMetrics() {
      if (lastDistilledFields.length === 0) {
        return;
      }
      const nextMetrics = computeFormScanMetrics(
        lastDistilledFields,
        reviewState.reviewItems,
        lastSkippedSensitiveCount,
      );
      reviewState = {
        ...reviewState,
        scanMetrics: nextMetrics,
      };
      renderLiveCountStatus();
      syncReviewDrawerUi();
    }

    function startProgressTracking(fields) {
      stopProgressTracking();
      for (const field of fields) {
        if (isSensitiveFieldDescriptor(field)) {
          continue;
        }
        const el = queryDeepByFieldUid(field.field_uid);
        if (!el) {
          continue;
        }
        const handleProgressEvent = () => {
          const val = readControlValue(el, field.field_type).trim();
          const hasValue = val.length > 0;
          const idx = reviewState.reviewItems.findIndex(
            (item) => item.field_uid === field.field_uid,
          );
          if (idx < 0) {
            return;
          }
          const currentItem = reviewState.reviewItems[idx];
          if (
            currentItem.status === 'Protected' ||
            currentItem.status === 'Blocked'
          ) {
            return;
          }

          if (hasValue && currentItem.status !== 'Filled') {
            markElementAutoFilled(el);
            const updatedItems = [...reviewState.reviewItems];
            updatedItems[idx] = {
              ...currentItem,
              status: 'Filled',
              proposed_value: val,
              source_label: currentItem.source_label || 'User Input',
              conflict_warning: null,
              alternatives: [],
            };
            reviewState = { ...reviewState, reviewItems: updatedItems };
            recomputeAndSyncLiveMetrics();
          } else if (
            hasValue &&
            currentItem.status === 'Filled' &&
            currentItem.proposed_value !== val
          ) {
            const updatedItems = [...reviewState.reviewItems];
            updatedItems[idx] = {
              ...currentItem,
              proposed_value: val,
            };
            reviewState = { ...reviewState, reviewItems: updatedItems };
            syncReviewDrawerUi();
          } else if (!hasValue && currentItem.status === 'Filled') {
            markElementAmber(el);
            const updatedItems = [...reviewState.reviewItems];
            updatedItems[idx] = {
              ...currentItem,
              status: 'Missing',
              proposed_value: null,
            };
            reviewState = { ...reviewState, reviewItems: updatedItems };
            recomputeAndSyncLiveMetrics();
          }
        };

        const targets = [el];
        if (field.field_type === 'radio') {
          for (const radio of queryDeepAllByFieldUid(field.field_uid)) {
            if (!targets.includes(radio)) {
              targets.push(radio);
            }
          }
        }
        for (const target of targets) {
          for (const evt of ['input', 'change']) {
            target.addEventListener(evt, handleProgressEvent);
            progressListeners.push({
              target,
              event: evt,
              handler: handleProgressEvent,
            });
          }
        }
      }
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
          onFocusField: (fieldUid) => {
            const targetEl = queryDeepByFieldUid(fieldUid);
            if (!targetEl) {
              return;
            }
            const prefersReducedMotion = window.matchMedia?.(
              '(prefers-reduced-motion: reduce)',
            ).matches;
            targetEl.scrollIntoView?.({
              behavior: prefersReducedMotion ? 'auto' : 'smooth',
              block: 'center',
            });
            targetEl.focus?.({ preventScroll: true });
          },
          onAcceptSuggestion: (fieldUid, suggestedValue) => {
            const handledByGhost = acceptGhostSuggestionByFieldUid(fieldUid);
            if (handledByGhost) {
              return;
            }
            const targetEl = queryDeepByFieldUid(fieldUid);
            if (!targetEl || !suggestedValue) {
              return;
            }
            const filled = setReactSafeInputValue(targetEl, suggestedValue);
            if (!filled) {
              return;
            }
            markElementAutoFilled(targetEl);
            reviewState = {
              ...reviewState,
              reviewItems: reviewState.reviewItems.map((item) =>
                item.field_uid === fieldUid
                  ? {
                      ...item,
                      status: 'Filled',
                      proposed_value: suggestedValue,
                      conflict_warning: null,
                      alternatives: [],
                    }
                  : item,
              ),
            };
            liveCounts = {
              ...liveCounts,
              green: liveCounts.green + 1,
              ghost: Math.max(0, liveCounts.ghost - 1),
            };
            recomputeAndSyncLiveMetrics();
          },
          onAcceptAllSuggestions: () => {
            acceptAllGhostSuggestions();
            let extraFilled = 0;
            const nextItems = reviewState.reviewItems.map((item) => {
              if (item.status !== 'Review / Ghost' || !item.proposed_value) {
                return item;
              }
              const targetEl = queryDeepByFieldUid(item.field_uid);
              if (targetEl && setReactSafeInputValue(targetEl, item.proposed_value)) {
                markElementAutoFilled(targetEl);
                extraFilled += 1;
                return {
                  ...item,
                  status: 'Filled',
                  conflict_warning: null,
                  alternatives: [],
                };
              }
              return item;
            });
            if (extraFilled > 0) {
              reviewState = { ...reviewState, reviewItems: nextItems };
              liveCounts = {
                ...liveCounts,
                green: liveCounts.green + extraFilled,
                ghost: Math.max(0, liveCounts.ghost - extraFilled),
              };
              recomputeAndSyncLiveMetrics();
            }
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
            }

            recomputeAndSyncLiveMetrics();
          },
        });
      }
    }

    function updateLearnConfirmationBar(edits) {
      pendingEdits = edits;
      if (!isTopFrame) {
        browser.runtime
          .sendMessage({
            type: 'HIRELOOP_SUBFRAME_PENDING_EDITS',
            count: edits.length,
          })
          .catch(() => {});
        return;
      }
      if (!learnBarEl || !learnTextEl) {
        return;
      }

      const totalCount = edits.length + subframePendingCount;
      if (totalCount === 0) {
        learnBarEl.classList.remove('visible');
        return;
      }

      learnTextEl.textContent = `${totalCount} manual edit(s) ready to learn`;
      learnBarEl.classList.add('visible');
    }

    async function handleSavePendingEdits() {
      tracker.flushAllTrackedFields();
      const editsToSave = tracker.getPendingEdits();
      const hasSubframePending = isTopFrame && subframePendingCount > 0;
      if (editsToSave.length === 0 && !hasSubframePending) {
        updateLearnConfirmationBar([]);
        return;
      }

      if (saveMemoryBtnEl) {
        saveMemoryBtnEl.disabled = true;
        saveMemoryBtnEl.textContent = 'Saving...';
      }

      try {
        let totalSaved = 0;
        let queuedOffline = 0;

        if (editsToSave.length > 0) {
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
            totalSaved += Number(res.response?.saved_count || editsToSave.length);
          } else {
            queuedOffline += editsToSave.length;
          }
        }

        if (hasSubframePending) {
          await browser.runtime
            .sendMessage({
              type: 'HIRELOOP_COORDINATE_SUBFRAMES',
              payload: { type: 'HIRELOOP_SAVE_SUBFRAME_EDITS' },
            })
            .catch(() => {});
          totalSaved += subframePendingCount;
          subframePendingCount = 0;
          updateLearnConfirmationBar(tracker.getPendingEdits());
        }

        if (queuedOffline > 0 && totalSaved === 0) {
          setWidgetStatus(
            `Backend offline — queued ${queuedOffline} locally`,
          );
        } else {
          setWidgetStatus(`Saved ${totalSaved} to memory`);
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
      stopProgressTracking();
      lastDistilledFields = [];
      lastSkippedSensitiveCount = 0;
      updateLearnConfirmationBar([]);
      clearConfidenceUi();
      liveCounts = {
        green: 0,
        ghost: 0,
        amber: 0,
        protectedCount: 0,
        files: 0,
        repeaters: 0,
      };
      reviewState = {
        ...reviewState,
        reviewItems: [],
        scanMetrics: null,
      };
      isDrawerOpen = false;
      syncReviewDrawerUi();
      setWidgetStatus(statusText);
    }

    async function executeScanOnly(
      providedApprovedFacts = null,
      providedSourceMode = null,
    ) {
      const ctx = await fetchAutofillContextFromBackground();
      const profile = ctx.profile;
      const approvedFacts = Array.isArray(providedApprovedFacts)
        ? providedApprovedFacts
        : ctx.approvedFacts;
      const autofillSourceMode =
        providedSourceMode === AUTOFILL_SOURCE_MODES.VAULT_PLUS_SITE_MEMORY ||
        providedSourceMode === AUTOFILL_SOURCE_MODES.VAULT_ONLY
          ? providedSourceMode
          : ctx.autofillSourceMode;
      activeAutofillSourceMode = autofillSourceMode;

      const adapter = detectPortalAdapter(window.location.href, document);
      const distillResult = distillCareerPageDOM();
      const pageGuard = inspectPageRestrictions(document, distillResult);
      const manualFacts = buildManualFallbackFacts(profile, approvedFacts);
      const pipeline = runTier1Matching(
        distillResult,
        profile,
        approvedFacts,
        null,
        { sourceMode: autofillSourceMode },
      );

      lastDistilledFields = distillResult.fields;
      lastSkippedSensitiveCount = distillResult.skipped_sensitive_count || 0;

      const reviewItems = [];
      let filledCount = 0;
      let needsInputCount = 0;

      for (const evaluated of pipeline.evaluated_fields) {
        const { field, decision } = evaluated;
        const targetEl = queryDeepByFieldUid(field.field_uid);

        if (decision === 'GUARDRAIL_BLOCK' || isSensitiveFieldDescriptor(field)) {
          markElementProtected(targetEl);
          reviewItems.push({
            field_uid: field.field_uid,
            label_text: field.label_text,
            proposed_value: null,
            source_label: 'Guardrail #4 — Protected (Skipped)',
            status: 'Protected',
            conflict_warning: null,
            alternatives: [],
          });
          continue;
        }

        const currentVal = targetEl
          ? readControlValue(targetEl, field.field_type).trim()
          : '';
        if (currentVal.length > 0) {
          filledCount += 1;
          reviewItems.push({
            field_uid: field.field_uid,
            label_text: field.label_text,
            proposed_value: currentVal,
            source_label: 'Current Page Value',
            status: 'Filled',
            conflict_warning: null,
            alternatives: [],
          });
        } else {
          needsInputCount += 1;
          reviewItems.push({
            field_uid: field.field_uid,
            label_text: field.label_text,
            proposed_value: evaluated.proposed_value || null,
            source_label: evaluated.source_label || null,
            status: 'Missing',
            conflict_warning: evaluated.conflict_warning || null,
            alternatives: evaluated.alternatives || [],
          });
        }
      }

      const scanMetrics = computeFormScanMetrics(
        distillResult.fields,
        reviewItems,
        lastSkippedSensitiveCount,
      );

      liveCounts = {
        green: filledCount,
        ghost: 0,
        amber: needsInputCount,
        protectedCount: scanMetrics.progress.protectedSkipped,
        files: 0,
        repeaters: 0,
      };

      reviewState = {
        adapter,
        pageGuard,
        reviewItems,
        manualFacts,
        scanMetrics,
      };
      isDrawerOpen = true;
      startProgressTracking(distillResult.fields);
      renderLiveCountStatus();
      syncReviewDrawerUi();

      return { pipeline, scanMetrics, reviewItems };
    }

    async function executeAutoFill(
      simulateGhostOnLocalhost = false,
      providedApprovedFacts = null,
      providedSourceMode = null,
    ) {
      tracker.stopTracking();
      stopProgressTracking();
      updateLearnConfirmationBar([]);
      clearConfidenceUi();

      const portalHost = window.location.hostname || 'localhost';
      const ctx = await fetchAutofillContextFromBackground();
      const profile = ctx.profile;
      const workExperiences = ctx.workExperiences;
      const approvedFacts = Array.isArray(providedApprovedFacts)
        ? providedApprovedFacts
        : ctx.approvedFacts;
      const autofillSourceMode =
        providedSourceMode === AUTOFILL_SOURCE_MODES.VAULT_PLUS_SITE_MEMORY ||
        providedSourceMode === AUTOFILL_SOURCE_MODES.VAULT_ONLY
          ? providedSourceMode
          : ctx.autofillSourceMode;
      activeAutofillSourceMode = autofillSourceMode;
      const isVaultOnlyMode =
        autofillSourceMode === AUTOFILL_SOURCE_MODES.VAULT_ONLY;

      const domainMemoryEntries = isVaultOnlyMode
        ? []
        : await fetchDomainMemoryFromBackground(portalHost);

      const domainMemoryMap = new Map();
      if (!isVaultOnlyMode) {
        for (const mem of domainMemoryEntries) {
          if (mem?.normalized_label && mem?.answer_value) {
            domainMemoryMap.set(mem.normalized_label, mem);
          }
        }
      }

      const adapter = detectPortalAdapter(window.location.href, document);
      const distillResult = distillCareerPageDOM();
      const pageGuard = inspectPageRestrictions(document, distillResult);
      const manualFacts = buildManualFallbackFacts(profile, approvedFacts);
      lastDistilledFields = distillResult.fields;
      lastSkippedSensitiveCount = distillResult.skipped_sensitive_count || 0;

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
          scanMetrics: null,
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

      const pipeline = runTier1Matching(
        distillResult,
        profile,
        approvedFacts,
        domainMemoryMap,
        { sourceMode: autofillSourceMode },
      );

      let auto_filled_count = 0;
      let ghost_text_count = 0;
      let manual_amber_count = 0;
      let protected_skipped_count = 0;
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
          recomputeAndSyncLiveMetrics();
        } else {
          renderLiveCountStatus();
        }
      };

      // --- PHASE 1 (Immediate <50ms): Same-Domain Memory, Tier 1, Local Comboboxes, Files, Repeaters ---
      const pendingFileFields = [];
      const unresolvedForBackend = [];
      const deferredCascadingDropdowns = [];
      let filledParentDropdown = false;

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
          let outcome = 'SKIPPED';
          if (
            (field.field_type === 'combobox' ||
              (targetEl && isReactSelectInput(targetEl))) &&
            targetEl &&
            evaluated.proposed_value
          ) {
            const comboOk = await fillAsyncCombobox(
              targetEl,
              evaluated.proposed_value,
              field.label_text,
            );
            outcome = comboOk ? 'AUTO_FILL' : 'SKIPPED';
          } else {
            outcome = applyFieldResolution({
              field_uid: field.field_uid,
              proposed_value: evaluated.proposed_value ?? null,
              confidence_score: evaluated.confidence_score ?? 0.98,
              action: 'AUTO_FILL',
            });
          }

          if (outcome === 'AUTO_FILL') {
            auto_filled_count += 1;
            if (
              field.field_type === 'select' ||
              field.field_type === 'combobox'
            ) {
              filledParentDropdown = true;
            }
            upsertReviewItem({
              field_uid: field.field_uid,
              label_text: field.label_text,
              proposed_value: evaluated.proposed_value,
              source_label: evaluated.source_label || 'Local Profile',
              status: 'Filled',
              conflict_warning: null,
              alternatives: [],
            });
          } else if (
            (field.field_type === 'select' || field.field_type === 'combobox') &&
            evaluated.proposed_value
          ) {
            // Defer for Pass-2 cascading dropdown retry (e.g. City enabled after State is selected)
            deferredCascadingDropdowns.push({
              field,
              targetEl,
              proposed_value: evaluated.proposed_value,
              source_label: evaluated.source_label || 'Local Profile',
            });
          } else {
            markElementAmber(targetEl);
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
          markElementProtected(targetEl);
          protected_skipped_count += 1;
          upsertReviewItem({
            field_uid: field.field_uid,
            label_text: field.label_text,
            proposed_value: null,
            source_label: 'Guardrail #4 — Protected (Skipped)',
            status: 'Protected',
            conflict_warning: null,
            alternatives: [],
          });
          continue;
        }

        if (decision === 'FILE_UPLOAD') {
          pendingFileFields.push(field);
          continue;
        }

        // Handle local async / React-Select comboboxes before querying backend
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
              field.label_text,
            );
            if (comboboxFilled) {
              auto_filled_count += 1;
              filledParentDropdown = true;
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
            deferredCascadingDropdowns.push({
              field,
              targetEl,
              proposed_value: comboboxTarget,
              source_label: 'Local Profile / Work History',
            });
            continue;
          }
        }

        unresolvedForBackend.push(field);
      }

      // Pass-2 Cascading Dependent Dropdowns (e.g. State -> City after 350ms settle)
      if (deferredCascadingDropdowns.length > 0) {
        if (filledParentDropdown) {
          await new Promise((resolve) => setTimeout(resolve, 350));
        }
        for (const deferred of deferredCascadingDropdowns) {
          const freshEl =
            queryDeepByFieldUid(deferred.field.field_uid) || deferred.targetEl;
          let pass2Ok = false;
          if (
            freshEl &&
            (deferred.field.field_type === 'combobox' ||
              isReactSelectInput(freshEl))
          ) {
            pass2Ok = await fillAsyncCombobox(
              freshEl,
              deferred.proposed_value,
              deferred.field.label_text,
            );
          } else if (freshEl) {
            pass2Ok =
              applyFieldResolution({
                field_uid: deferred.field.field_uid,
                proposed_value: deferred.proposed_value,
                confidence_score: 0.95,
                action: 'AUTO_FILL',
              }) === 'AUTO_FILL';
          }
          if (pass2Ok) {
            auto_filled_count += 1;
            upsertReviewItem({
              field_uid: deferred.field.field_uid,
              label_text: deferred.field.label_text,
              proposed_value: deferred.proposed_value,
              source_label: deferred.source_label,
              status: 'Filled',
              conflict_warning: null,
              alternatives: [],
            });
          } else {
            unresolvedForBackend.push(deferred.field);
          }
        }
      }

      // Phase 1B: Attach Vault/staged files in parallel IMMEDIATELY (never blocked by LLM)
      if (pendingFileFields.length > 0) {
        await Promise.all(
          pendingFileFields.map(async (fileField) => {
            const fileEl = queryDeepByFieldUid(fileField.field_uid);
            if (!fileEl || fileEl.tagName !== 'INPUT') {
              return;
            }

            const visualTarget = findVisibleFileUploadContainer(fileEl) || fileEl;
            const docType = classifyFileInput(fileField);
            if (!docType) {
              markElementAmber(visualTarget, 'Upload File in Vault or Popup');
              file_pending_count += 1;
              upsertReviewItem({
                field_uid: fileField.field_uid,
                label_text: fileField.label_text,
                proposed_value: null,
                source_label: 'Document Vault',
                status: 'Missing',
                conflict_warning: null,
                alternatives: [],
              });
              return;
            }

            const storedDoc = await fetchStoredDocument(docType);
            if (!storedDoc) {
              markElementAmber(visualTarget, 'Upload File in Vault or Popup');
              file_pending_count += 1;
              upsertReviewItem({
                field_uid: fileField.field_uid,
                label_text: fileField.label_text,
                proposed_value: null,
                source_label: 'Document Vault',
                status: 'Missing',
                conflict_warning: null,
                alternatives: [],
              });
              return;
            }

            const attached = attachPdfToFileInput(
              fileEl,
              storedDoc.base64_data,
              storedDoc.file_name,
              storedDoc.mime_type,
            );
            const docSourceLabel = storedDoc.source_label || 'Document Vault';
            if (attached) {
              markFileAttached(visualTarget, storedDoc.file_name);
              files_attached_count += 1;
              upsertReviewItem({
                field_uid: fileField.field_uid,
                label_text: fileField.label_text,
                proposed_value: storedDoc.file_name,
                source_label: docSourceLabel,
                status: 'Filled',
                conflict_warning: null,
                alternatives: [],
              });
            } else {
              markElementAmber(visualTarget, 'Upload File in Vault or Popup');
              file_pending_count += 1;
              upsertReviewItem({
                field_uid: fileField.field_uid,
                label_text: fileField.label_text,
                proposed_value: null,
                source_label: docSourceLabel,
                status: 'Missing',
                conflict_warning: null,
                alternatives: [],
              });
            }
          }),
        );
      }

      // Phase 1C: Fill dynamic Work Experience repeaters + repeater domain memory immediately
      const repeaters_filled_count =
        workExperiences.length > 0
          ? await fillWorkExperienceRepeaters(workExperiences)
          : 0;

      if (domainMemoryMap.size > 0 && workExperiences.length > 0) {
        for (const field of distillResult.fields) {
          if (isSensitiveFieldDescriptor(field)) {
            continue;
          }
          const el = queryDeepByFieldUid(field.field_uid);
          if (!el || !isInsideWorkExperienceRepeater(el)) {
            continue;
          }
          const savedEntry = domainMemoryMap.get(
            normalizeDomainMemoryLabel(field.label_text),
          );
          let repeaterSavedVal = savedEntry?.answer_value || '';
          if (
            repeaterSavedVal &&
            String(field.field_type || '').toLowerCase() === 'number'
          ) {
            repeaterSavedVal = normalizeNumericInputValue(repeaterSavedVal) || '';
          }
          if (
            savedEntry &&
            repeaterSavedVal &&
            isValueSemanticallyCompatibleWithField(
              field,
              repeaterSavedVal,
              'TIER_2_VECTOR',
            )
          ) {
            const outcome = applyFieldResolution({
              field_uid: field.field_uid,
              proposed_value: repeaterSavedVal,
              confidence_score: 0.92,
              action: 'AUTO_FILL',
            });
            if (outcome === 'AUTO_FILL') {
              auto_filled_count += 1;
              upsertReviewItem({
                field_uid: field.field_uid,
                label_text: field.label_text,
                proposed_value: repeaterSavedVal,
                source_label: 'Saved Memory (This Site)',
                status: 'Filled',
                conflict_warning: null,
                alternatives: [],
              });
            }
          }
        }
      }

      // Render immediate Phase 1 feedback BEFORE Phase 2 AI mapping latency
      if (unresolvedForBackend.length > 0 && !useLocalGhostPreview) {
        const phase1Metrics = computeFormScanMetrics(
          distillResult.fields,
          reviewItems,
          lastSkippedSensitiveCount,
        );
        liveCounts = {
          green: auto_filled_count,
          ghost: ghost_text_count,
          amber: manual_amber_count,
          protectedCount: phase1Metrics.progress.protectedSkipped,
          files: files_attached_count,
          repeaters: repeaters_filled_count,
        };
        reviewState = {
          adapter,
          pageGuard,
          reviewItems: [...reviewItems],
          manualFacts,
          scanMetrics: phase1Metrics,
        };
        const fileNote =
          files_attached_count > 0
            ? ` · ${files_attached_count} ${files_attached_count === 1 ? 'File' : 'Files'}`
            : '';
        setWidgetStatus(
          `Filled ${phase1Metrics.progress.filled}${fileNote} · AI checking ${unresolvedForBackend.length} remaining...`,
        );
        syncReviewDrawerUi();
      }

      // --- PHASE 2 (Parallel Background AI): /api/v1/map-fields with Page Context ---
      if (unresolvedForBackend.length > 0 && !useLocalGhostPreview) {
        const pageContext = extractPageContext();
        const backendRes = await requestBackendFieldMapping(
          distillResult.portal_domain,
          unresolvedForBackend,
          pageContext,
          !isVaultOnlyMode,
        );

        if (backendRes.ok) {
          backend_status = 'ONLINE';
          const mappedByUid = new Map();
          for (const mapped of backendRes.data.mapped_fields) {
            mappedByUid.set(mapped.field_uid, mapped);
          }

          for (const field of unresolvedForBackend) {
            // Guardrail #4 defense-in-depth
            if (isSensitiveFieldDescriptor(field)) {
              markElementProtected(queryDeepByFieldUid(field.field_uid));
              protected_skipped_count += 1;
              upsertReviewItem({
                field_uid: field.field_uid,
                label_text: field.label_text,
                proposed_value: null,
                source_label: 'Guardrail #4 — Protected (Skipped)',
                status: 'Protected',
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

            let effectiveProposedValue = mapped.proposed_value;
            if (
              effectiveProposedValue &&
              String(field.field_type || '').toLowerCase() === 'number'
            ) {
              effectiveProposedValue = normalizeNumericInputValue(
                effectiveProposedValue,
              );
            }

            const semanticCompatible =
              !effectiveProposedValue ||
              isValueSemanticallyCompatibleWithField(
                field,
                effectiveProposedValue,
                mapped.tier_used || mapped.source_type || '',
              );

            if (!semanticCompatible || (mapped.proposed_value && !effectiveProposedValue)) {
              const outcome = applyFieldResolution({
                field_uid: field.field_uid,
                proposed_value: null,
                confidence_score: 0.2,
                action: 'NEEDS_USER_INPUT',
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

            let outcome = 'SKIPPED';
            const mappedEl = queryDeepByFieldUid(field.field_uid);
            if (
              effectiveAction === 'AUTO_FILL' &&
              effectiveConfidence >= 0.8 &&
              effectiveProposedValue &&
              mappedEl &&
              (field.field_type === 'combobox' || isReactSelectInput(mappedEl))
            ) {
              const comboFilled = await fillAsyncCombobox(
                mappedEl,
                effectiveProposedValue,
                field.label_text,
              );
              outcome = comboFilled ? 'AUTO_FILL' : 'NEEDS_USER_INPUT';
            } else {
              outcome = applyFieldResolution(
                {
                  field_uid: mapped.field_uid,
                  proposed_value: effectiveProposedValue,
                  confidence_score: effectiveConfidence,
                  action: effectiveAction,
                  conflict_warning: mapped.conflict_warning,
                },
                { onGhostAccepted: handleGhostAccepted },
              );
            }

            const sourceLabel =
              mapped.source_label || buildBackendBadgeNote(mapped);

            if (outcome === 'AUTO_FILL') {
              auto_filled_count += 1;
              backend_mapped_count += 1;
              upsertReviewItem({
                field_uid: field.field_uid,
                label_text: field.label_text,
                proposed_value: effectiveProposedValue,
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
                proposed_value: effectiveProposedValue,
                source_label: sourceLabel,
                status: hasBackendConflict ? 'Conflict' : 'Review / Ghost',
                conflict_warning: mapped.conflict_warning || null,
                alternatives: mapped.alternatives || [],
              });
            } else if (outcome === 'NEEDS_USER_INPUT') {
              if (mapped.source_type === 'guardrail') {
                markElementProtected(queryDeepByFieldUid(field.field_uid));
                protected_skipped_count += 1;
              } else {
                manual_amber_count += 1;
              }
              upsertReviewItem({
                field_uid: field.field_uid,
                label_text: field.label_text,
                proposed_value: null,
                source_label:
                  mapped.source_type === 'guardrail'
                    ? 'Guardrail #4 — Protected (Skipped)'
                    : null,
                status:
                  mapped.source_type === 'guardrail' ? 'Protected' : 'Missing',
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

      // Capture post-fill snapshot & start confirmation-gated self-learning tracker
      // ONLY when the user explicitly opted into Vault + Same-Site Memory mode.
      if (!isVaultOnlyMode) {
        const initialSnapshot = captureFieldSnapshot(distillResult.fields);
        tracker.startTracking(
          distillResult.portal_domain,
          distillResult.fields,
          initialSnapshot,
          updateLearnConfirmationBar,
        );
      } else {
        tracker.stopTracking();
        subframePendingCount = 0;
        updateLearnConfirmationBar([]);
      }

      const scanMetrics = computeFormScanMetrics(
        distillResult.fields,
        reviewItems,
        lastSkippedSensitiveCount,
      );

      liveCounts = {
        green: auto_filled_count,
        ghost: ghost_text_count,
        amber: manual_amber_count,
        protectedCount: scanMetrics.progress.protectedSkipped,
        files: files_attached_count,
        repeaters: repeaters_filled_count,
      };

      reviewState = {
        adapter,
        pageGuard,
        reviewItems,
        manualFacts,
        scanMetrics,
      };
      startProgressTracking(distillResult.fields);
      renderLiveCountStatus();

      // Auto-expand Review Drawer when cross-source conflicts or Ghost-Text suggestions need visibility
      if (conflict_count > 0 || ghost_text_count > 0) {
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
        autofill_source_mode: autofillSourceMode,
        page_guard: pageGuard,
        restriction_notice:
          pageGuard.status === 'warning' ? pageGuard.limitationMessage : null,
      };

      console.log(
        `[HireLoop] Auto-Fill complete (${adapter.label}, ${backend_status}): ${auto_filled_count} green, ${ghost_text_count} ghost, ${manual_amber_count} amber, ${files_attached_count} files, ${repeaters_filled_count} repeaters`,
      );

      return { summary, pipeline, reviewItems, scanMetrics };
    }

    function applyAggregatedStateToTopBar(aggregated) {
      if (!isTopFrame || !aggregated) {
        return;
      }
      if (aggregated.summary) {
        liveCounts = {
          green: Number(aggregated.summary.auto_filled_count || 0),
          ghost: Number(aggregated.summary.ghost_text_count || 0),
          amber: Number(aggregated.summary.manual_amber_count || 0),
          protectedCount: Number(
            aggregated.scanMetrics?.progress?.protectedSkipped || 0,
          ),
          files: Number(aggregated.summary.files_attached_count || 0),
          repeaters: Number(aggregated.summary.repeaters_filled_count || 0),
        };
      }
      reviewState = {
        ...reviewState,
        adapter: aggregated.summary?.adapter_label
          ? { ...reviewState.adapter, label: aggregated.summary.adapter_label }
          : reviewState.adapter,
        reviewItems: Array.isArray(aggregated.reviewItems)
          ? aggregated.reviewItems
          : reviewState.reviewItems,
        scanMetrics: aggregated.scanMetrics || reviewState.scanMetrics,
      };
      if (
        (aggregated.summary?.conflict_count || 0) > 0 ||
        (aggregated.summary?.ghost_text_count || 0) > 0
      ) {
        isDrawerOpen = true;
      }
      renderLiveCountStatus();
      syncReviewDrawerUi();
    }

    async function runTopFrameCoordinatedScan() {
      const [localRes, subRes] = await Promise.all([
        executeScanOnly(null),
        browser.runtime
          .sendMessage({
            type: 'HIRELOOP_COORDINATE_SUBFRAMES',
            payload: { type: 'HIRELOOP_SCAN_AND_TIER1' },
          })
          .catch(() => null),
      ]);
      if (subRes && subRes.ok && (subRes.frames_processed || 0) > 0) {
        const merged = aggregateFrameScanResults([
          {
            ok: true,
            frameId: 0,
            result: localRes.pipeline,
            reviewItems: localRes.reviewItems,
            scanMetrics: localRes.scanMetrics,
          },
          subRes,
        ]);
        applyAggregatedStateToTopBar(merged);
      }
    }

    async function runTopFrameCoordinatedAutoFill() {
      const [localRes, subRes] = await Promise.all([
        executeAutoFill(false, null),
        browser.runtime
          .sendMessage({
            type: 'HIRELOOP_COORDINATE_SUBFRAMES',
            payload: { type: 'HIRELOOP_AUTO_FILL', simulateGhostOnLocalhost: false },
          })
          .catch(() => null),
      ]);
      if (subRes && subRes.ok && subRes.summary && (subRes.frames_processed || 0) > 0) {
        const merged = aggregateFrameSummaries([
          {
            ok: true,
            frameId: 0,
            summary: localRes.summary,
            pipeline: localRes.pipeline,
            reviewItems: localRes.reviewItems,
            scanMetrics: localRes.scanMetrics,
          },
          subRes,
        ]);
        applyAggregatedStateToTopBar(merged);
      }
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

      const scanBtn = document.createElement('button');
      scanBtn.type = 'button';
      scanBtn.className = 'hl-btn hl-btn-secondary';
      scanBtn.textContent = 'Scan';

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

      scanBtn.addEventListener('click', () => {
        setWidgetStatus('Scanning form...');
        runTopFrameCoordinatedScan().catch((error) => {
          console.error('[HireLoop] Widget Scan failed:', error);
          setWidgetStatus('Scan error');
        });
      });

      autoFillBtn.addEventListener('click', () => {
        setWidgetStatus('Running Auto-Fill...');
        runTopFrameCoordinatedAutoFill().catch((error) => {
          console.error('[HireLoop] Widget Auto-Fill failed:', error);
          setWidgetStatus('Auto-Fill error');
        });
      });

      reviewBtnEl.addEventListener('click', () => {
        isDrawerOpen = !isDrawerOpen;
        syncReviewDrawerUi();
      });

      clearBtn.addEventListener('click', () => {
        subframePendingCount = 0;
        resetAllHighlightsAndTracking('Ready · Highlights cleared');
        browser.runtime
          .sendMessage({
            type: 'HIRELOOP_COORDINATE_SUBFRAMES',
            payload: { type: 'HIRELOOP_CLEAR_HIGHLIGHTS' },
          })
          .catch(() => {});
      });

      actions.appendChild(scanBtn);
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
        if (pendingEdits.length > 0 || subframePendingCount > 0) {
          tracker.clearPending();
          subframePendingCount = 0;
          updateLearnConfirmationBar([]);
          browser.runtime
            .sendMessage({
              type: 'HIRELOOP_COORDINATE_SUBFRAMES',
              payload: { type: 'HIRELOOP_DISMISS_SUBFRAME_EDITS' },
            })
            .catch(() => {});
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

    // Mount the floating assistant bar ONLY in the top window (never duplicate inside iframes)
    if (isTopFrame) {
      if (document.body) {
        mountFloatingWidget();
      } else {
        document.addEventListener('DOMContentLoaded', mountFloatingWidget, {
          once: true,
        });
      }
    }

    browser.runtime.onMessage.addListener((message, _sender, sendResponse) => {
      if (isMessageWithType(message, 'HIRELOOP_SYNC_AGGREGATED_STATE')) {
        if (isTopFrame) {
          applyAggregatedStateToTopBar({
            summary: message.summary || null,
            reviewItems: message.reviewItems || [],
            scanMetrics: message.scanMetrics || null,
          });
        }
        sendResponse({ ok: true });
        return true;
      }

      if (isMessageWithType(message, 'HIRELOOP_SUBFRAME_PENDING_EDITS_UPDATE')) {
        if (isTopFrame) {
          if (activeAutofillSourceMode === AUTOFILL_SOURCE_MODES.VAULT_ONLY) {
            subframePendingCount = 0;
            updateLearnConfirmationBar([]);
          } else {
            subframePendingCount = Math.max(0, Number(message.count || 0));
            updateLearnConfirmationBar(tracker.getPendingEdits());
          }
        }
        sendResponse({ ok: true });
        return true;
      }

      if (isMessageWithType(message, 'HIRELOOP_SAVE_SUBFRAME_EDITS')) {
        (async () => {
          try {
            await handleSavePendingEdits();
            sendResponse({ ok: true });
          } catch (error) {
            sendResponse({
              ok: false,
              error:
                error instanceof Error
                  ? error.message
                  : 'Failed to save iframe edits',
            });
          }
        })();
        return true;
      }

      if (isMessageWithType(message, 'HIRELOOP_DISMISS_SUBFRAME_EDITS')) {
        tracker.clearPending();
        sendResponse({ ok: true });
        return true;
      }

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
            const { pipeline, scanMetrics, reviewItems } = await executeScanOnly(
              Array.isArray(message.approvedFacts)
                ? message.approvedFacts
                : null,
              typeof message.autofillSourceMode === 'string'
                ? message.autofillSourceMode
                : null,
            );

            console.log(
              `[HireLoop] Tier 1 resolved ${pipeline.tier1_matched_count}/${pipeline.total_fields} in ${pipeline.tier1_elapsed_ms}ms (backend payload ~${pipeline.backend_estimated_tokens} tokens)`,
            );
            sendResponse({
              ok: true,
              result: pipeline,
              scanMetrics,
              reviewItems,
            });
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
            const { summary, pipeline, reviewItems, scanMetrics } =
              await executeAutoFill(
                Boolean(message.simulateGhostOnLocalhost),
                Array.isArray(message.approvedFacts)
                  ? message.approvedFacts
                  : null,
                typeof message.autofillSourceMode === 'string'
                  ? message.autofillSourceMode
                  : null,
              );
            sendResponse({
              ok: true,
              summary,
              pipeline,
              reviewItems,
              scanMetrics,
            });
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
        subframePendingCount = 0;
        resetAllHighlightsAndTracking('Ready · Highlights cleared');
        sendResponse({ ok: true });
        return true;
      }

      return undefined;
    });
  },
});
