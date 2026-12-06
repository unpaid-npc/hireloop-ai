import {
  callClearLearnedMemory,
  callLearnEdits,
  callMapFields,
  callSyncProfile,
  callUploadResume,
  checkBackendHealth,
  DEFAULT_AUTOFILL_SOURCE_MODE,
  DEFAULT_LANDING_PAGE_URL,
  DEFAULT_PHASE_B_API_BASE_URL,
  downloadVaultDocument,
  exchangeExtensionLinkCode,
  fetchApprovedFacts,
  fetchSyncedDocuments,
  getApiConfig,
  saveApiConfig,
  STORAGE_KEY_AUTOFILL_SOURCE_MODE,
  STORAGE_KEY_QUEUED_EDITS,
  STORAGE_KEY_WEB_APP_ORIGIN,
  uploadVaultDocument,
  validateLandingPageUrl,
} from '@/utils/apiClient';
import {
  STORAGE_KEY_PROFILE,
  STORAGE_KEY_WORK_EXPERIENCES,
} from '@/utils/defaultSyntheticProfile';
import {
  base64ToUint8Array,
  clearDocuments,
  getDocumentData,
  listDocumentMeta,
  saveDocument,
} from '@/utils/documentStore';
import {
  aggregateFrameScanResults,
  aggregateFrameSummaries,
} from '@/utils/frameCoordinator';
import {
  callPhaseBListApplications,
  callPhaseBTailorResume,
  callPhaseBUpsertApplication,
  checkPhaseBHealth,
} from '@/utils/phaseBApiClient';
import { normalizeNumericInputValue } from '@/utils/reactSafeFiller';
import {
  AUTOFILL_SOURCE_MODES,
  buildAutofillProfileFromApprovedFacts,
  LEGAL_AND_SENSITIVE_REGEX,
  parseStructuredAddressAndLocation,
} from '@/utils/tier1Heuristics';
import {
  extractSafeOrigin,
  isAllowedBridgeOrigin,
  isHireLoopAppOrigin,
  sanitizeLinkResponseForWeb,
  sanitizeMockVaultSnapshot,
} from '@/utils/webBridgeProtocol';

const STORAGE_KEY_POPUP_MODE = 'popupMode';
const STORAGE_KEY_LINK_STATE = 'hireloop_extension_link_state';
const STORAGE_KEY_MOCK_VAULT_OVERRIDE = 'hireloop_mock_vault_override';
const STORAGE_KEY_DOMAIN_MEMORY = 'hireloop_domain_memory_cache';
const STORAGE_KEY_SOURCE_MODE_MIGRATED_V2 = 'hireloop_source_mode_v2_migrated';
const MAX_DOMAIN_MEMORY_ENTRIES = 250;
const DEFAULT_DEV_AUTH_TOKEN = 'dev-token-cand_01_aarav';
const CONTENT_SCRIPT_FILE = 'content-scripts/content.js';
const FRIENDLY_OFFLINE_DOCS_MESSAGE =
  'Backend offline — start local FastAPI or enable Contract Mock v1.1 in Advanced Config.';
const RESTRICTED_PAGE_MESSAGE =
  'Chrome restricts extension scripts on this page. Open a standard http:// or https:// career page to use Autofill.';
const LANDING_PAGE_GUARD_MESSAGE =
  'This is the HireLoop AI landing page — open a career application page or mock ATS portal to run autofill.';

function getExtensionVersion() {
  try {
    return browser.runtime.getManifest?.()?.version || '0.1.0';
  } catch {
    return '0.1.0';
  }
}

async function readExtensionLinkState() {
  try {
    const stored = await browser.storage.local.get(STORAGE_KEY_LINK_STATE);
    const raw = stored[STORAGE_KEY_LINK_STATE];
    if (typeof raw !== 'object' || raw === null) {
      return {
        extensionLinked: false,
        extensionLinkedAt: null,
        linkedCandidateId: null,
      };
    }
    return {
      extensionLinked: Boolean(raw.extensionLinked),
      extensionLinkedAt:
        typeof raw.extensionLinkedAt === 'string' &&
        raw.extensionLinkedAt.trim().length > 0
          ? raw.extensionLinkedAt.trim()
          : null,
      linkedCandidateId:
        typeof raw.linkedCandidateId === 'string' &&
        raw.linkedCandidateId.trim().length > 0
          ? raw.linkedCandidateId.trim()
          : null,
    };
  } catch {
    return {
      extensionLinked: false,
      extensionLinkedAt: null,
      linkedCandidateId: null,
    };
  }
}

async function readMockVaultOverride() {
  try {
    const stored = await browser.storage.local.get(
      STORAGE_KEY_MOCK_VAULT_OVERRIDE,
    );
    const raw = stored[STORAGE_KEY_MOCK_VAULT_OVERRIDE];
    if (
      typeof raw === 'object' &&
      raw !== null &&
      Array.isArray(raw.documents) &&
      Array.isArray(raw.approvedFacts)
    ) {
      return raw;
    }
    return null;
  } catch {
    return null;
  }
}

async function readDomainMemoryMap() {
  try {
    const stored = await browser.storage.local.get(STORAGE_KEY_DOMAIN_MEMORY);
    const raw = stored[STORAGE_KEY_DOMAIN_MEMORY];
    return typeof raw === 'object' && raw !== null && !Array.isArray(raw)
      ? raw
      : {};
  } catch {
    return {};
  }
}

function normalizeAutofillSourceMode(rawMode) {
  return rawMode === AUTOFILL_SOURCE_MODES.VAULT_ONLY
    ? AUTOFILL_SOURCE_MODES.VAULT_ONLY
    : AUTOFILL_SOURCE_MODES.VAULT_PLUS_SITE_MEMORY;
}

async function readAutofillSourceMode() {
  try {
    const stored = await browser.storage.local.get([
      STORAGE_KEY_AUTOFILL_SOURCE_MODE,
      STORAGE_KEY_SOURCE_MODE_MIGRATED_V2,
    ]);
    if (!stored[STORAGE_KEY_SOURCE_MODE_MIGRATED_V2]) {
      const nextMode = AUTOFILL_SOURCE_MODES.VAULT_PLUS_SITE_MEMORY;
      await browser.storage.local.set({
        [STORAGE_KEY_AUTOFILL_SOURCE_MODE]: nextMode,
        [STORAGE_KEY_SOURCE_MODE_MIGRATED_V2]: true,
      });
      return nextMode;
    }
    return normalizeAutofillSourceMode(
      stored[STORAGE_KEY_AUTOFILL_SOURCE_MODE],
    );
  } catch {
    return DEFAULT_AUTOFILL_SOURCE_MODE;
  }
}

function normalizeDomainMemoryLabel(rawLabel) {
  return String(rawLabel || '')
    .trim()
    .toLowerCase()
    .replace(/[*?:()"'“”‘’]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 300);
}

async function saveDomainMemoryEntries(portalDomain, edits) {
  if (!Array.isArray(edits) || edits.length === 0) {
    return 0;
  }
  const normalizedDomain = String(portalDomain || '').trim().toLowerCase();
  if (!normalizedDomain) {
    return 0;
  }

  const linkState = await readExtensionLinkState();
  const candidateScope = linkState.linkedCandidateId || 'local';
  const existingMap = await readDomainMemoryMap();
  const nextMap = { ...existingMap };
  const nowIso = new Date().toISOString();
  let storedCount = 0;

  for (const edit of edits) {
    if (!edit || typeof edit !== 'object') {
      continue;
    }
    const labelText = String(edit.label_text || '').trim();
    const fieldType = String(edit.field_type || 'text').trim().toLowerCase();
    let answerValue = String(edit.final_user_value || '').trim();
    if (fieldType === 'number') {
      answerValue = normalizeNumericInputValue(answerValue) || '';
    }
    if (!labelText || !answerValue) {
      continue;
    }
    if (
      fieldType === 'password' ||
      fieldType === 'file' ||
      LEGAL_AND_SENSITIVE_REGEX.test(labelText)
    ) {
      continue;
    }

    const normalizedLabel = normalizeDomainMemoryLabel(labelText);
    if (!normalizedLabel) {
      continue;
    }

    const key = `${candidateScope}::${normalizedDomain}::${normalizedLabel}`;
    nextMap[key] = {
      candidate_scope: candidateScope,
      portal_domain: normalizedDomain,
      label_text: labelText.slice(0, 300),
      normalized_label: normalizedLabel,
      field_type: fieldType,
      answer_value: answerValue.slice(0, 500),
      saved_at: nowIso,
    };
    storedCount += 1;
  }

  if (storedCount > 0) {
    const entries = Object.entries(nextMap);
    if (entries.length > MAX_DOMAIN_MEMORY_ENTRIES) {
      entries.sort((a, b) =>
        String(b[1]?.saved_at || '').localeCompare(String(a[1]?.saved_at || '')),
      );
      const trimmed = Object.fromEntries(
        entries.slice(0, MAX_DOMAIN_MEMORY_ENTRIES),
      );
      await browser.storage.local.set({ [STORAGE_KEY_DOMAIN_MEMORY]: trimmed });
    } else {
      await browser.storage.local.set({ [STORAGE_KEY_DOMAIN_MEMORY]: nextMap });
    }
  }

  return storedCount;
}

async function getDomainMemoryEntries(portalDomain) {
  const normalizedDomain = String(portalDomain || '').trim().toLowerCase();
  if (!normalizedDomain) {
    return [];
  }
  const [linkState, rawMap] = await Promise.all([
    readExtensionLinkState(),
    readDomainMemoryMap(),
  ]);
  const candidateScope = linkState.linkedCandidateId || 'local';
  return Object.values(rawMap).filter(
    (entry) =>
      entry &&
      typeof entry === 'object' &&
      entry.candidate_scope === candidateScope &&
      entry.portal_domain === normalizedDomain &&
      typeof entry.normalized_label === 'string' &&
      typeof entry.answer_value === 'string' &&
      entry.answer_value.trim().length > 0,
  );
}

function isSyntheticStagedFilename(fileName) {
  return /^Candidate_\d+_(?:Resume|CoverLetter)\.pdf$/i.test(
    String(fileName || '').trim(),
  );
}

async function fetchVaultDocumentForAttachment(config, docType) {
  try {
    const docsRes = await fetchSyncedDocuments(config);
    if (
      !docsRes.ok ||
      !Array.isArray(docsRes.documents) ||
      docsRes.documents.length === 0
    ) {
      return null;
    }

    const desired = String(docType || 'resume').trim().toLowerCase();
    const docs = docsRes.documents;

    let targetDoc = null;
    if (desired === 'cover_letter') {
      targetDoc =
        docs.find((d) => d.doc_category === 'cover_letter') ||
        docs.find((d) => /cover[\s_-]*letter/i.test(String(d.filename || ''))) ||
        null;
    } else {
      targetDoc =
        docs.find((d) => d.doc_category === 'resume') ||
        docs.find(
          (d) =>
            /\b(?:resume|cv)\b/i.test(String(d.filename || '')) &&
            !/cover[\s_-]*letter/i.test(String(d.filename || '')),
        ) ||
        null;
    }

    if (!targetDoc?.document_id) {
      return null;
    }

    const downloaded = await downloadVaultDocument(
      config,
      targetDoc.document_id,
    );
    if (!downloaded.ok || !downloaded.base64_data) {
      return null;
    }

    return {
      doc_type: desired,
      document_id: targetDoc.document_id,
      file_name: targetDoc.filename || downloaded.file_name || `${desired}.pdf`,
      mime_type:
        downloaded.mime_type || targetDoc.mime_type || 'application/pdf',
      base64_data: downloaded.base64_data,
      source_label: `Document Vault (${targetDoc.filename})`,
    };
  } catch (error) {
    console.warn('[HireLoop] Vault document fetch failed:', error);
    return null;
  }
}

function isLegacy5173Origin(rawUrl) {
  return /^http:\/\/(?:127\.0\.0\.1|localhost):5173(?:\/|$)/i.test(
    String(rawUrl || '').trim(),
  );
}

function isPhaseB5174Origin(rawUrl) {
  return /^http:\/\/(?:127\.0\.0\.1|localhost):5174(?:\/|$)/i.test(
    String(rawUrl || '').trim(),
  );
}

async function readStoredWebAppOrigin() {
  try {
    const stored = await browser.storage.local.get(STORAGE_KEY_WEB_APP_ORIGIN);
    const raw = stored[STORAGE_KEY_WEB_APP_ORIGIN];
    if (typeof raw === 'string' && raw.trim().length > 0) {
      return validateLandingPageUrl(raw);
    }
    return null;
  } catch {
    return null;
  }
}

async function persistWebAppOriginFromSender(sender) {
  const senderUrl = sender?.url || sender?.tab?.url || '';
  const senderOrigin = extractSafeOrigin(senderUrl);
  if (!senderOrigin) {
    return null;
  }

  try {
    await browser.storage.local.set({
      [STORAGE_KEY_WEB_APP_ORIGIN]: senderOrigin,
    });
    const config = await getApiConfig();
    const updates = { landingPageUrl: senderOrigin };
    if (
      isPhaseB5174Origin(senderOrigin) &&
      /^http:\/\/(?:127\.0\.0\.1|localhost):8000$/i.test(config.base_url)
    ) {
      updates.base_url = DEFAULT_PHASE_B_API_BASE_URL;
    }
    await saveApiConfig(updates);
  } catch (error) {
    console.warn('[HireLoop] Failed to persist webAppOrigin:', error);
  }

  return senderOrigin;
}

async function resolveActiveWebAppOrigin(explicitUrl, config) {
  const storedOrigin = await readStoredWebAppOrigin();
  if (storedOrigin) {
    return storedOrigin;
  }

  const candidates = [explicitUrl, config?.landingPageUrl];
  for (const candidate of candidates) {
    if (
      typeof candidate === 'string' &&
      candidate.trim().length > 0 &&
      !isLegacy5173Origin(candidate)
    ) {
      try {
        return validateLandingPageUrl(candidate);
      } catch {
        // Try next candidate
      }
    }
  }

  return validateLandingPageUrl(DEFAULT_LANDING_PAGE_URL);
}

function isBridgeSenderAllowed(sender, config) {
  const senderUrl = sender?.url || sender?.tab?.url || '';
  const senderOrigin = extractSafeOrigin(senderUrl);
  if (!senderOrigin) {
    return false;
  }
  return isAllowedBridgeOrigin(senderOrigin, config.landingPageUrl);
}

async function performLinkCodeExchange(rawLinkCode) {
  const config = await getApiConfig();
  const extensionVersion = getExtensionVersion();
  const linkCode = typeof rawLinkCode === 'string' ? rawLinkCode.trim() : '';

  if (!linkCode.startsWith('hl_link_') || linkCode.length < 12) {
    return sanitizeLinkResponseForWeb({
      ok: false,
      linked: false,
      extensionVersion,
      apiMode: config.apiMode,
      error:
        'Invalid link code format. Paste the 2-minute hl_link_... code from the HireLoop AI dashboard.',
    });
  }

  try {
    const exchangeRes = await exchangeExtensionLinkCode(
      config,
      linkCode,
      extensionVersion,
    );

    if (!exchangeRes.ok || !exchangeRes.extension_token) {
      return sanitizeLinkResponseForWeb({
        ok: false,
        linked: false,
        extensionVersion,
        apiMode: config.apiMode,
        error:
          exchangeRes.error ||
          'Failed to verify link code with the HireLoop AI backend.',
      });
    }

    // Store scoped extension_token privately in chrome.storage.local — NEVER returned to web page
    const updatedConfig = await saveApiConfig({
      auth_token: exchangeRes.extension_token,
    });

    const linkedAt = exchangeRes.linked_at || new Date().toISOString();
    const linkedCandidateId = exchangeRes.candidate_id || null;
    const nextLinkState = {
      extensionLinked: true,
      extensionLinkedAt: linkedAt,
      linkedCandidateId,
    };
    await browser.storage.local.set({
      [STORAGE_KEY_LINK_STATE]: nextLinkState,
    });

    if (updatedConfig.apiMode !== 'mock') {
      await hydrateLiveProfileFromAccountAndFacts(updatedConfig, nextLinkState);
    }

    return sanitizeLinkResponseForWeb({
      ok: true,
      linked: true,
      candidateId: linkedCandidateId,
      linkedAt,
      extensionVersion,
      apiMode: updatedConfig.apiMode,
      error: null,
    });
  } catch (error) {
    return sanitizeLinkResponseForWeb({
      ok: false,
      linked: false,
      extensionVersion,
      apiMode: config.apiMode,
      error:
        error instanceof Error
          ? formatSyncedDocumentsError(error)
          : 'Unable to exchange extension link code.',
    });
  }
}

async function performUnlinkExtension() {
  const stored = await browser.storage.local.get(STORAGE_KEY_PROFILE);
  const existingProfile = stored[STORAGE_KEY_PROFILE];
  const keysToRemove = [
    STORAGE_KEY_LINK_STATE,
    STORAGE_KEY_MOCK_VAULT_OVERRIDE,
  ];
  if (
    existingProfile &&
    typeof existingProfile === 'object' &&
    !isSyntheticProfileObject(existingProfile)
  ) {
    keysToRemove.push(STORAGE_KEY_PROFILE, STORAGE_KEY_WORK_EXPERIENCES);
  }
  await browser.storage.local.remove(keysToRemove);
  await saveApiConfig({ auth_token: DEFAULT_DEV_AUTH_TOKEN });
  return { ok: true, linked: false };
}

function isInjectableHttpUrl(rawUrl) {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) {
    return false;
  }
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return false;
    }
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'chromewebstore.google.com' ||
      (host === 'chrome.google.com' &&
        parsed.pathname.toLowerCase().startsWith('/webstore')) ||
      host === 'microsoftedge.microsoft.com'
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function isMissingReceiverError(error) {
  const msg =
    error instanceof Error
      ? error.message
      : typeof error === 'string'
        ? error
        : '';
  return /receiving end does not exist|could not establish connection|message port closed/i.test(
    msg,
  );
}

async function fetchApprovedFactsSafely() {
  try {
    const config = await getApiConfig();
    if (config.apiMode === 'mock') {
      const override = await readMockVaultOverride();
      if (override && Array.isArray(override.approvedFacts)) {
        return override.approvedFacts;
      }
    }
    const res = await fetchApprovedFacts(config);
    if (res && res.ok && res.supported && Array.isArray(res.facts)) {
      return res.facts;
    }
    return [];
  } catch {
    return [];
  }
}

async function discoverAndInjectTabFrames(tabId, tabUrl, { includeTopFrame = true } = {}) {
  if (!isInjectableHttpUrl(tabUrl) && includeTopFrame) {
    return { restricted: true, frameIds: [] };
  }

  try {
    const results = await browser.scripting.executeScript({
      target: { tabId, allFrames: true },
      files: [CONTENT_SCRIPT_FILE],
    });
    const frameIds = [];
    const seen = new Set();
    for (const item of Array.isArray(results) ? results : []) {
      const fid = typeof item?.frameId === 'number' ? item.frameId : 0;
      if (!includeTopFrame && fid === 0) {
        continue;
      }
      if (!seen.has(fid)) {
        seen.add(fid);
        frameIds.push(fid);
      }
    }
    return { restricted: false, frameIds };
  } catch (injectError) {
    console.warn('[HireLoop] Multi-frame script injection warning:', injectError);
    // If allFrames failed partially or tab is restricted, try top-frame-only if requested
    if (includeTopFrame) {
      try {
        await browser.scripting.executeScript({
          target: { tabId },
          files: [CONTENT_SCRIPT_FILE],
        });
        return { restricted: false, frameIds: [0] };
      } catch {
        return { restricted: true, frameIds: [] };
      }
    }
    return { restricted: false, frameIds: [] };
  }
}

async function dispatchActionAcrossFrames(
  tabId,
  tabUrl,
  payload,
  { includeTopFrame = true } = {},
) {
  const { restricted, frameIds } = await discoverAndInjectTabFrames(
    tabId,
    tabUrl,
    { includeTopFrame },
  );

  if (restricted && frameIds.length === 0) {
    return {
      ok: false,
      restricted: true,
      error: isInjectableHttpUrl(tabUrl)
        ? 'Chrome blocked extension access on this page (restricted browser or store page). Open the career page directly or copy facts manually.'
        : RESTRICTED_PAGE_MESSAGE,
    };
  }

  const targetFrameIds =
    frameIds.length > 0 ? frameIds : includeTopFrame ? [0] : [];
  if (targetFrameIds.length === 0) {
    return {
      ok: true,
      frames_processed: 0,
      reviewItems: [],
      scanMetrics: null,
      summary: null,
    };
  }

  const targetedPayload = {
    ...payload,
    _frameTargeted: true,
  };

  const settled = await Promise.allSettled(
    targetFrameIds.map(async (frameId) => {
      const res = await browser.tabs.sendMessage(tabId, targetedPayload, {
        frameId,
      });
      return res && typeof res === 'object' ? { ...res, frameId } : null;
    }),
  );

  const validResponses = settled
    .filter((item) => item.status === 'fulfilled' && item.value)
    .map((item) => item.value);

  if (validResponses.length === 0) {
    if (!includeTopFrame) {
      return {
        ok: true,
        frames_processed: 0,
        reviewItems: [],
        scanMetrics: null,
        summary: null,
      };
    }
    return {
      ok: false,
      error:
        'Refresh this career page tab to reconnect HireLoop AI, then click Auto-Fill again.',
    };
  }

  if (payload.type === 'HIRELOOP_AUTO_FILL') {
    const aggregated = aggregateFrameSummaries(validResponses);
    if (includeTopFrame && aggregated.ok && targetFrameIds.some((id) => id !== 0)) {
      browser.tabs
        .sendMessage(
          tabId,
          {
            type: 'HIRELOOP_SYNC_AGGREGATED_STATE',
            summary: aggregated.summary,
            reviewItems: aggregated.reviewItems,
            scanMetrics: aggregated.scanMetrics,
          },
          { frameId: 0 },
        )
        .catch(() => {});
    }
    return aggregated;
  }

  if (
    payload.type === 'HIRELOOP_SCAN_AND_TIER1' ||
    payload.type === 'HIRELOOP_SCAN_DOM'
  ) {
    const aggregated = aggregateFrameScanResults(validResponses);
    if (includeTopFrame && aggregated.ok && targetFrameIds.some((id) => id !== 0)) {
      browser.tabs
        .sendMessage(
          tabId,
          {
            type: 'HIRELOOP_SYNC_AGGREGATED_STATE',
            summary: null,
            reviewItems: aggregated.reviewItems,
            scanMetrics: aggregated.scanMetrics,
          },
          { frameId: 0 },
        )
        .catch(() => {});
    }
    return aggregated;
  }

  return { ok: true, frames_processed: validResponses.length };
}

async function sendTabMessageWithOnDemandInjection(tabId, tabUrl, payload) {
  return dispatchActionAcrossFrames(tabId, tabUrl, payload, {
    includeTopFrame: true,
  });
}

function formatSyncedDocumentsError(error) {
  const rawMessage =
    error instanceof Error
      ? error.message
      : typeof error === 'string'
        ? error
        : '';
  const isNetworkError =
    error instanceof TypeError ||
    !rawMessage.trim() ||
    /failed to fetch|networkerror|load failed|timed out|abort|econnrefused|err_connection/i.test(
      rawMessage,
    );

  return isNetworkError ? FRIENDLY_OFFLINE_DOCS_MESSAGE : rawMessage.trim();
}

async function ensureDefaultPopupSettings() {
  try {
    const stored = await browser.storage.local.get([
      STORAGE_KEY_POPUP_MODE,
      STORAGE_KEY_AUTOFILL_SOURCE_MODE,
      STORAGE_KEY_SOURCE_MODE_MIGRATED_V2,
    ]);
    const updates = {};
    const mode = stored[STORAGE_KEY_POPUP_MODE];
    if (mode !== 'normal' && mode !== 'advanced') {
      updates[STORAGE_KEY_POPUP_MODE] = 'normal';
    }
    const sourceMode = stored[STORAGE_KEY_AUTOFILL_SOURCE_MODE];
    if (!stored[STORAGE_KEY_SOURCE_MODE_MIGRATED_V2]) {
      updates[STORAGE_KEY_AUTOFILL_SOURCE_MODE] =
        AUTOFILL_SOURCE_MODES.VAULT_PLUS_SITE_MEMORY;
      updates[STORAGE_KEY_SOURCE_MODE_MIGRATED_V2] = true;
    } else if (
      sourceMode !== AUTOFILL_SOURCE_MODES.VAULT_ONLY &&
      sourceMode !== AUTOFILL_SOURCE_MODES.VAULT_PLUS_SITE_MEMORY
    ) {
      updates[STORAGE_KEY_AUTOFILL_SOURCE_MODE] = DEFAULT_AUTOFILL_SOURCE_MODE;
    }
    if (Object.keys(updates).length > 0) {
      await browser.storage.local.set(updates);
    }
  } catch (error) {
    console.warn('[HireLoop] Failed to ensure default popup settings:', error);
  }
}

function isMessageWithType(message, type) {
  return (
    typeof message === 'object' &&
    message !== null &&
    'type' in message &&
    message.type === type
  );
}

function asString(value, fallback = '') {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (trimmed.length > 0) {
      return trimmed;
    }
  }
  return fallback;
}

function isSyntheticProfileObject(profile) {
  if (typeof profile !== 'object' || profile === null) {
    return false;
  }
  if (profile.is_synthetic === true) {
    return true;
  }
  const email = typeof profile.email === 'string' ? profile.email.trim().toLowerCase() : '';
  if (email === 'aarav.sharma.synthetic@example.com') {
    return true;
  }
  const fullName =
    typeof profile.full_name === 'string' ? profile.full_name.trim().toLowerCase() : '';
  const phone =
    typeof profile.phone_number === 'string' ? profile.phone_number.trim() : '';
  return fullName === 'aarav sharma' && phone === '9888000001';
}

async function clearSyntheticProfileIfPresent() {
  try {
    const stored = await browser.storage.local.get(STORAGE_KEY_PROFILE);
    if (isSyntheticProfileObject(stored[STORAGE_KEY_PROFILE])) {
      await browser.storage.local.remove([
        STORAGE_KEY_PROFILE,
        STORAGE_KEY_WORK_EXPERIENCES,
      ]);
    }
  } catch {
    // Best-effort cleanup
  }
}

function normalizeFactKeyToken(raw) {
  return String(raw ?? '')
    .toLowerCase()
    .replace(/['’]s\b/g, '')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

const FACT_KEY_TO_PROFILE_FIELD = Object.freeze({
  first_name: 'first_name',
  given_name: 'first_name',
  middle_name: 'middle_name',
  last_name: 'last_name',
  family_name: 'last_name',
  surname: 'last_name',
  full_name: 'full_name',
  name: 'full_name',
  candidate_name: 'full_name',
  email: 'email',
  email_address: 'email',
  phone_code: 'phone_code',
  country_code: 'phone_code',
  street_address: 'street_address',
  address: 'street_address',
  current_address: 'street_address',
  permanent_address: 'permanent_address',
  home_permanent_address: 'permanent_address',
  registered_address: 'permanent_address',
  city: 'city',
  current_city: 'city',
  state: 'state',
  province: 'state',
  pincode: 'pincode',
  postal_code: 'pincode',
  zip_code: 'pincode',
  zip: 'pincode',
  country: 'country',
  linkedin_url: 'linkedin_url',
  linkedin: 'linkedin_url',
  github_url: 'github_url',
  github: 'github_url',
  portfolio_url: 'portfolio_url',
  portfolio: 'portfolio_url',
  website: 'portfolio_url',
  current_company: 'current_company',
  company: 'current_company',
  current_title: 'current_title',
  job_title: 'current_title',
  position: 'current_title',
  role: 'current_title',
  preferred_role: 'preferred_role',
  web_site: 'portfolio_url',
  personal_website: 'portfolio_url',
  homepage: 'portfolio_url',
  work_authorization: 'work_authorization',
  work_auth: 'work_authorization',
  visa_sponsorship: 'visa_sponsorship',
  requires_visa_sponsorship: 'visa_sponsorship',
  father_name: 'father_name',
  fathers_name: 'father_name',
  mother_name: 'mother_name',
  mothers_name: 'mother_name',
  date_of_birth: 'date_of_birth',
  dob: 'date_of_birth',
  birth_date: 'date_of_birth',
  expected_ctc: 'expected_ctc',
  expected_annual_ctc: 'expected_ctc',
  expected_salary: 'expected_ctc',
  notice_period_days: 'notice_period_days',
  notice_period: 'notice_period_days',
  work_mode_preference: 'work_mode_preference',
  work_mode: 'work_mode_preference',
  total_experience_years: 'total_experience_years',
  years_of_experience: 'total_experience_years',
});

function applyApprovedFactsToProfile(baseProfile, approvedFacts) {
  const next = { ...(baseProfile || {}) };
  if (Array.isArray(approvedFacts)) {
    for (const fact of approvedFacts) {
      if (!fact || typeof fact !== 'object') {
        continue;
      }
      if (fact.approval_status && fact.approval_status !== 'approved') {
        continue;
      }
      const val =
        typeof fact.fact_value === 'string' ? fact.fact_value.trim() : '';
      if (!val) {
        continue;
      }
      const normKey = normalizeFactKeyToken(fact.fact_key || fact.fact_label);
      if (!normKey) {
        continue;
      }

      if (
        normKey === 'phone' ||
        normKey === 'phone_number' ||
        normKey === 'mobile' ||
        normKey === 'mobile_number'
      ) {
        const match = val.match(/^(\+\d{1,3})[\s-]+(.+)$/);
        if (match) {
          next.phone_code = match[1];
          next.phone_number = match[2].trim();
        } else {
          next.phone_number = val;
        }
        continue;
      }

      const targetProp = FACT_KEY_TO_PROFILE_FIELD[normKey];
      if (targetProp) {
        next[targetProp] = val;
        if (
          targetProp === 'permanent_address' &&
          !asString(next.street_address)
        ) {
          next.street_address = val;
        }
      }
    }
  }

  const fullName = asString(next.full_name);
  if (fullName) {
    const parts = fullName.split(/\s+/).filter(Boolean);
    if (!asString(next.first_name) && parts[0]) {
      next.first_name = parts[0];
    }
    if (!asString(next.last_name) && parts.length > 1) {
      next.last_name = parts.slice(1).join(' ');
    }
  } else {
    const combined = [next.first_name, next.middle_name, next.last_name]
      .filter((p) => typeof p === 'string' && p.trim().length > 0)
      .map((p) => p.trim())
      .join(' ');
    if (combined) {
      next.full_name = combined;
    }
  }

  const structured = parseStructuredAddressAndLocation(next, approvedFacts);
  if (structured.city) {
    next.city = structured.city;
  }
  if (!asString(next.state) && structured.state) {
    next.state = structured.state;
  }
  if (!asString(next.country) && structured.country) {
    next.country = structured.country;
  }
  if (!asString(next.pincode) && structured.pincode) {
    next.pincode = structured.pincode;
  }
  if (!asString(next.street_address) && structured.full_address) {
    next.street_address = structured.full_address;
  }
  if (!asString(next.current_title) && asString(next.preferred_role)) {
    next.current_title = asString(next.preferred_role);
  }

  return next;
}

function normalizeBackendProfile(rawProfile = {}, existing = null) {
  const safeExisting = isSyntheticProfileObject(existing) ? null : existing;
  const explicitFirst = asString(rawProfile.first_name);
  const explicitLast = asString(rawProfile.last_name);
  const combinedFromParts = [explicitFirst, explicitLast]
    .filter(Boolean)
    .join(' ');
  const existingCombined = [safeExisting?.first_name, safeExisting?.last_name]
    .filter((p) => typeof p === 'string' && p.trim().length > 0)
    .map((p) => p.trim())
    .join(' ');

  const fullName =
    asString(rawProfile.full_name) ||
    asString(rawProfile.name) ||
    combinedFromParts ||
    asString(safeExisting?.full_name) ||
    existingCombined ||
    '';
  const nameParts = fullName.split(/\s+/).filter(Boolean);
  const derivedFirst = nameParts[0] ?? '';
  const derivedLast =
    nameParts.length > 1 ? nameParts.slice(1).join(' ') : '';

  const locationStr = asString(rawProfile.location);
  const locationParts = locationStr
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);

  const rawPhone =
    asString(rawProfile.phone_number) || asString(rawProfile.phone);

  return {
    candidate_id:
      asString(rawProfile.candidate_id) ||
      asString(safeExisting?.candidate_id) ||
      undefined,
    is_synthetic: false,
    first_name: asString(
      rawProfile.first_name,
      derivedFirst || safeExisting?.first_name || '',
    ),
    middle_name:
      typeof rawProfile.middle_name === 'string'
        ? rawProfile.middle_name.trim()
        : safeExisting?.middle_name,
    last_name: asString(
      rawProfile.last_name,
      derivedLast || safeExisting?.last_name || '',
    ),
    full_name: fullName,
    email: asString(rawProfile.email, safeExisting?.email ?? ''),
    phone_code: asString(rawProfile.phone_code, safeExisting?.phone_code ?? '+91'),
    phone_number: rawPhone || safeExisting?.phone_number || '',
    street_address: asString(
      rawProfile.street_address,
      safeExisting?.street_address ?? '',
    ),
    permanent_address: asString(
      rawProfile.permanent_address,
      safeExisting?.permanent_address ?? '',
    ),
    city: asString(
      rawProfile.city,
      locationParts[0] || safeExisting?.city || '',
    ),
    state: asString(rawProfile.state, safeExisting?.state ?? ''),
    pincode: asString(rawProfile.pincode, safeExisting?.pincode ?? ''),
    country: asString(
      rawProfile.country,
      locationParts[1] || safeExisting?.country || '',
    ),
    linkedin_url: asString(
      rawProfile.linkedin_url,
      safeExisting?.linkedin_url ?? '',
    ),
    github_url: asString(rawProfile.github_url, safeExisting?.github_url ?? ''),
    portfolio_url: asString(
      rawProfile.portfolio_url,
      safeExisting?.portfolio_url ?? '',
    ),
    current_company:
      asString(rawProfile.current_company) || safeExisting?.current_company,
    current_title:
      asString(rawProfile.current_title) ||
      asString(rawProfile.headline) ||
      safeExisting?.current_title,
    father_name:
      asString(rawProfile.father_name) || safeExisting?.father_name,
    mother_name:
      asString(rawProfile.mother_name) || safeExisting?.mother_name,
    date_of_birth:
      asString(rawProfile.date_of_birth) || safeExisting?.date_of_birth,
    expected_ctc:
      asString(rawProfile.expected_ctc) || safeExisting?.expected_ctc,
    notice_period_days:
      asString(rawProfile.notice_period_days) || safeExisting?.notice_period_days,
    work_mode_preference:
      asString(rawProfile.work_mode_preference) ||
      safeExisting?.work_mode_preference,
    total_experience_years:
      rawProfile.total_experience_years ?? safeExisting?.total_experience_years,
  };
}

function normalizeWorkExperiences(rawList) {
  const results = [];
  for (const item of rawList) {
    if (typeof item !== 'object' || item === null) {
      continue;
    }
    const companyName = asString(item.company_name) || asString(item.company);
    const jobTitle = asString(item.job_title) || asString(item.title);
    if (!companyName && !jobTitle) {
      continue;
    }

    const highlights = Array.isArray(item.highlights)
      ? item.highlights.filter((h) => typeof h === 'string').join(' ')
      : '';
    const isCurrent = Boolean(item.is_current_role ?? item.is_current);

    results.push({
      company_name: companyName,
      job_title: jobTitle,
      location: asString(item.location),
      start_date: asString(item.start_date),
      end_date: asString(item.end_date, isCurrent ? 'Present' : ''),
      is_current_role: isCurrent,
      summary_text: asString(item.summary_text, highlights),
    });
  }
  return results;
}

async function persistSyncedProfile(rawProfile, rawExperiences, approvedFacts = null) {
  if (!rawProfile) {
    return { profile: null, workExperiencesCount: 0 };
  }

  const stored = await browser.storage.local.get([
    STORAGE_KEY_PROFILE,
    STORAGE_KEY_WORK_EXPERIENCES,
  ]);
  const rawExisting =
    typeof stored[STORAGE_KEY_PROFILE] === 'object' &&
    stored[STORAGE_KEY_PROFILE] !== null
      ? stored[STORAGE_KEY_PROFILE]
      : null;
  const droppedSynthetic = isSyntheticProfileObject(rawExisting);
  const existing = droppedSynthetic ? null : rawExisting;
  const existingWork =
    !droppedSynthetic && Array.isArray(stored[STORAGE_KEY_WORK_EXPERIENCES])
      ? stored[STORAGE_KEY_WORK_EXPERIENCES]
      : [];

  let normalizedProfile = normalizeBackendProfile(rawProfile, existing);
  if (Array.isArray(approvedFacts) && approvedFacts.length > 0) {
    normalizedProfile = applyApprovedFactsToProfile(
      normalizedProfile,
      approvedFacts,
    );
  }
  const updates = {
    [STORAGE_KEY_PROFILE]: normalizedProfile,
  };

  const nestedExperiences = Array.isArray(rawProfile.work_experiences)
    ? rawProfile.work_experiences
    : undefined;
  const sourceExperiences = rawExperiences ?? nestedExperiences;
  let workExperiencesCount = existingWork.length;

  if (Array.isArray(sourceExperiences)) {
    const normalizedExp = normalizeWorkExperiences(sourceExperiences);
    updates[STORAGE_KEY_WORK_EXPERIENCES] = normalizedExp;
    workExperiencesCount = normalizedExp.length;
  } else if (droppedSynthetic) {
    updates[STORAGE_KEY_WORK_EXPERIENCES] = [];
    workExperiencesCount = 0;
  }

  await browser.storage.local.set(updates);
  return { profile: normalizedProfile, workExperiencesCount };
}

async function hydrateLiveProfileFromAccountAndFacts(
  config,
  linkState,
  prefetchedFacts = null,
) {
  try {
    const stored = await browser.storage.local.get([
      STORAGE_KEY_PROFILE,
      STORAGE_KEY_WORK_EXPERIENCES,
    ]);
    const rawExisting =
      typeof stored[STORAGE_KEY_PROFILE] === 'object' &&
      stored[STORAGE_KEY_PROFILE] !== null
        ? stored[STORAGE_KEY_PROFILE]
        : null;

    if (config.apiMode === 'mock') {
      if (
        rawExisting &&
        Array.isArray(prefetchedFacts) &&
        prefetchedFacts.length > 0
      ) {
        const merged = applyApprovedFactsToProfile(rawExisting, prefetchedFacts);
        await browser.storage.local.set({ [STORAGE_KEY_PROFILE]: merged });
        return merged;
      }
      return rawExisting;
    }

    if (!linkState?.extensionLinked) {
      return rawExisting;
    }

    // Primary source: approved Document Vault facts.
    // Fallback: when Vault has 0 approved facts, preserve any locally loaded
    // synthetic or uploaded profile so autofill never dead-ends at 0 fields.
    const facts = Array.isArray(prefetchedFacts)
      ? prefetchedFacts
      : await fetchApprovedFactsSafely();

    const vaultProfile = buildAutofillProfileFromApprovedFacts(facts, {
      candidateId: linkState.linkedCandidateId || undefined,
    });

    if (!vaultProfile) {
      if (rawExisting && rawExisting.source === 'document_vault') {
        await browser.storage.local.remove([
          STORAGE_KEY_PROFILE,
          STORAGE_KEY_WORK_EXPERIENCES,
        ]);
        return null;
      }
      return rawExisting;
    }

    await browser.storage.local.set({
      [STORAGE_KEY_PROFILE]: vaultProfile,
      [STORAGE_KEY_WORK_EXPERIENCES]: [],
    });
    return vaultProfile;
  } catch (error) {
    console.warn('[HireLoop] Profile hydration failed:', error);
    return null;
  }
}

async function readQueuedEditBatches() {
  const stored = await browser.storage.local.get(STORAGE_KEY_QUEUED_EDITS);
  const raw = stored[STORAGE_KEY_QUEUED_EDITS];
  if (!Array.isArray(raw)) {
    return [];
  }
  return raw.filter(
    (b) =>
      typeof b === 'object' &&
      b !== null &&
      typeof b.portal_domain === 'string' &&
      Array.isArray(b.edits),
  );
}

async function enqueueOfflineEdits(portalDomain, newEdits) {
  const existing = await readQueuedEditBatches();
  const nowIso = new Date().toISOString();

  const existingBatchIndex = existing.findIndex(
    (b) => b.portal_domain === portalDomain,
  );

  if (existingBatchIndex >= 0) {
    const currentBatch = existing[existingBatchIndex];
    if (currentBatch) {
      const mergedByLabel = new Map();
      for (const edit of currentBatch.edits) {
        mergedByLabel.set(edit.label_text.trim().toLowerCase(), edit);
      }
      for (const edit of newEdits) {
        mergedByLabel.set(edit.label_text.trim().toLowerCase(), edit);
      }
      existing[existingBatchIndex] = {
        portal_domain: portalDomain,
        edits: Array.from(mergedByLabel.values()),
        queued_at: nowIso,
      };
    }
  } else {
    const deduped = new Map();
    for (const edit of newEdits) {
      deduped.set(edit.label_text.trim().toLowerCase(), edit);
    }
    existing.push({
      portal_domain: portalDomain,
      edits: Array.from(deduped.values()),
      queued_at: nowIso,
    });
  }

  await browser.storage.local.set({ [STORAGE_KEY_QUEUED_EDITS]: existing });
  return existing.reduce((sum, batch) => sum + batch.edits.length, 0);
}

export default defineBackground(() => {
  console.log('[HireLoop] Background service worker ready');
  ensureDefaultPopupSettings();

  browser.runtime.onMessage.addListener((message, sender, sendResponse) => {
    // --- IndexedDB Document Handlers (Module E5) ---
    if (isMessageWithType(message, 'HIRELOOP_SAVE_DOCUMENT')) {
      (async () => {
        try {
          const { doc_type, file_name, base64_data } = message.payload;
          const bytes = base64ToUint8Array(base64_data);
          const buffer = bytes.buffer.slice(
            bytes.byteOffset,
            bytes.byteOffset + bytes.byteLength,
          );
          const meta = await saveDocument(doc_type, file_name, buffer);
          sendResponse({ ok: true, meta });
        } catch (error) {
          const errorMessage =
            error instanceof Error
              ? error.message
              : 'Failed to save PDF document';
          console.error('[HireLoop] Document save error:', error);
          sendResponse({ ok: false, error: errorMessage });
        }
      })();
      return true;
    }

    if (isMessageWithType(message, 'HIRELOOP_GET_DOCUMENT_META')) {
      (async () => {
        try {
          const documents = await listDocumentMeta();
          sendResponse({ ok: true, documents });
        } catch (error) {
          const errorMessage =
            error instanceof Error
              ? error.message
              : 'Failed to list PDF documents';
          sendResponse({ ok: false, error: errorMessage });
        }
      })();
      return true;
    }

    if (isMessageWithType(message, 'HIRELOOP_GET_DOCUMENT_DATA')) {
      (async () => {
        try {
          const [config, linkState] = await Promise.all([
            getApiConfig(),
            readExtensionLinkState(),
          ]);

          if (linkState.extensionLinked && config.apiMode !== 'mock') {
            const vaultDoc = await fetchVaultDocumentForAttachment(
              config,
              message.doc_type,
            );
            if (vaultDoc) {
              sendResponse({ ok: true, document: vaultDoc });
              return;
            }

            // Linked account with empty Vault: seamlessly fall back to local IndexedDB PDFs
            // (including synthetic staged PDFs so DataTransfer attachment works immediately).
            const localDoc = await getDocumentData(message.doc_type);
            if (localDoc) {
              sendResponse({
                ok: true,
                document: {
                  ...localDoc,
                  source_label: isSyntheticStagedFilename(localDoc.file_name)
                    ? 'Local Synthetic PDF'
                    : 'Local Staged PDF',
                },
              });
              return;
            }

            sendResponse({ ok: true, document: null });
            return;
          }

          const document = await getDocumentData(message.doc_type);
          sendResponse({ ok: true, document });
        } catch (error) {
          const errorMessage =
            error instanceof Error
              ? error.message
              : 'Failed to retrieve PDF document';
          sendResponse({ ok: false, error: errorMessage });
        }
      })();
      return true;
    }

    if (isMessageWithType(message, 'HIRELOOP_CLEAR_DOCUMENTS')) {
      (async () => {
        try {
          await clearDocuments();
          sendResponse({ ok: true });
        } catch (error) {
          const errorMessage =
            error instanceof Error
              ? error.message
              : 'Failed to clear stored PDF documents';
          sendResponse({ ok: false, error: errorMessage });
        }
      })();
      return true;
    }

    // --- API Config & Health Handlers (Module E6) ---
    if (isMessageWithType(message, 'HIRELOOP_GET_API_CONFIG')) {
      (async () => {
        try {
          const config = await getApiConfig();
          sendResponse({ ok: true, config });
        } catch (error) {
          sendResponse({
            ok: false,
            error:
              error instanceof Error
                ? error.message
                : 'Failed to load API config',
          });
        }
      })();
      return true;
    }

    if (isMessageWithType(message, 'HIRELOOP_SAVE_API_CONFIG')) {
      (async () => {
        try {
          const config = await saveApiConfig(message.config);
          sendResponse({ ok: true, config });
        } catch (error) {
          sendResponse({
            ok: false,
            error:
              error instanceof Error
                ? error.message
                : 'Failed to save API config',
          });
        }
      })();
      return true;
    }

    if (isMessageWithType(message, 'HIRELOOP_CHECK_HEALTH')) {
      (async () => {
        const config = await getApiConfig();
        const health = await checkBackendHealth(config);
        sendResponse({ ok: true, health, config });
      })();
      return true;
    }

    // --- v1.1 Synced Document Vault & Landing Page Helpers (Module 2 & 5A) ---
    if (isMessageWithType(message, 'HIRELOOP_FETCH_SYNCED_DOCUMENTS')) {
      (async () => {
        const [config, linkState] = await Promise.all([
          getApiConfig(),
          readExtensionLinkState(),
        ]);

        try {
          if (config.apiMode === 'mock') {
            const override = await readMockVaultOverride();
            if (override) {
              sendResponse({
                ok: true,
                supported: true,
                apiMode: 'mock',
                linked: linkState.extensionLinked,
                extensionLinked: linkState.extensionLinked,
                linkedAt: linkState.extensionLinkedAt,
                linkedCandidateId: linkState.linkedCandidateId,
                documents: override.documents,
                factsCount: override.approvedFacts.length,
                syncedFromWebVault: true,
                error: null,
              });
              return;
            }
          }

          const docsRes = await fetchSyncedDocuments(config);
          if (!docsRes.supported) {
            sendResponse({
              ok: true,
              supported: false,
              apiMode: config.apiMode,
              linked: linkState.extensionLinked,
              extensionLinked: linkState.extensionLinked,
              linkedAt: linkState.extensionLinkedAt,
              linkedCandidateId: linkState.linkedCandidateId,
              documents: [],
              factsCount: 0,
              error:
                'Document vault requires backend v1.1 (enable Contract Mock v1.1 in Advanced Config to preview).',
            });
            return;
          }

          let factsCount = docsRes.documents.reduce(
            (sum, doc) => sum + (doc.approved_facts_count || 0),
            0,
          );
          let fetchedFacts = [];
          try {
            const factsRes = await fetchApprovedFacts(config);
            if (factsRes.ok && factsRes.supported) {
              fetchedFacts = factsRes.facts;
              factsCount = factsRes.facts.length;
            }
          } catch {
            // Keep document-derived approved_facts_count fallback
          }

          if (linkState.extensionLinked) {
            await hydrateLiveProfileFromAccountAndFacts(
              config,
              linkState,
              fetchedFacts,
            );
          }

          sendResponse({
            ok: true,
            supported: true,
            apiMode: config.apiMode,
            linked: linkState.extensionLinked,
            extensionLinked: linkState.extensionLinked,
            linkedAt: linkState.extensionLinkedAt,
            linkedCandidateId: linkState.linkedCandidateId,
            documents: docsRes.documents,
            factsCount,
            error: null,
          });
        } catch (error) {
          sendResponse({
            ok: false,
            supported: false,
            apiMode: config.apiMode,
            linked: linkState.extensionLinked,
            extensionLinked: linkState.extensionLinked,
            linkedAt: linkState.extensionLinkedAt,
            linkedCandidateId: linkState.linkedCandidateId,
            documents: [],
            factsCount: 0,
            error: formatSyncedDocumentsError(error),
          });
        }
      })();
      return true;
    }

    // --- Secure Web Bridge Handlers (Module 5A: defense-in-depth sender origin check) ---
    if (isMessageWithType(message, 'HIRELOOP_BRIDGE_PING')) {
      (async () => {
        const [config, linkState] = await Promise.all([
          getApiConfig(),
          readExtensionLinkState(),
        ]);
        if (!isBridgeSenderAllowed(sender, config)) {
          sendResponse({
            ok: false,
            installed: false,
            linked: false,
            error: 'Origin not authorized for HireLoop AI extension bridge.',
          });
          return;
        }
        await persistWebAppOriginFromSender(sender);
        const freshConfig = await getApiConfig();
        sendResponse({
          ok: true,
          installed: true,
          version: getExtensionVersion(),
          linked: linkState.extensionLinked,
          linkedAt: linkState.extensionLinkedAt,
          candidateId: linkState.linkedCandidateId,
          apiMode: freshConfig.apiMode,
          landingPageUrl: freshConfig.landingPageUrl,
        });
      })();
      return true;
    }

    if (isMessageWithType(message, 'HIRELOOP_BRIDGE_EXCHANGE_LINK')) {
      (async () => {
        const config = await getApiConfig();
        if (!isBridgeSenderAllowed(sender, config)) {
          sendResponse(
            sanitizeLinkResponseForWeb({
              ok: false,
              linked: false,
              extensionVersion: getExtensionVersion(),
              apiMode: config.apiMode,
              error: 'Origin not authorized to link HireLoop AI extension.',
            }),
          );
          return;
        }
        await persistWebAppOriginFromSender(sender);
        const result = await performLinkCodeExchange(message.linkCode);
        sendResponse(result);
      })();
      return true;
    }

    if (isMessageWithType(message, 'HIRELOOP_BRIDGE_SYNC_VAULT')) {
      (async () => {
        const [config, linkState] = await Promise.all([
          getApiConfig(),
          readExtensionLinkState(),
        ]);
        if (!isBridgeSenderAllowed(sender, config)) {
          sendResponse({
            ok: false,
            error: 'Origin not authorized to sync HireLoop AI document vault.',
          });
          return;
        }
        await persistWebAppOriginFromSender(sender);
        const freshConfig = await getApiConfig();

        try {
          if (freshConfig.apiMode === 'mock') {
            const sanitized = sanitizeMockVaultSnapshot(message.payload);
            await browser.storage.local.set({
              [STORAGE_KEY_MOCK_VAULT_OVERRIDE]: {
                documents: sanitized.documents,
                approvedFacts: sanitized.approvedFacts,
                syncedAt: new Date().toISOString(),
              },
            });
            await hydrateLiveProfileFromAccountAndFacts(
              freshConfig,
              linkState,
              sanitized.approvedFacts,
            );
            sendResponse({
              ok: true,
              apiMode: 'mock',
              linked: linkState.extensionLinked,
              documentsCount: sanitized.documents.length,
              factsCount: sanitized.approvedFacts.length,
              error: null,
            });
            return;
          }

          // Live mode: pull fresh documents and approved facts directly from FastAPI
          const [docsRes, factsRes] = await Promise.all([
            fetchSyncedDocuments(freshConfig),
            fetchApprovedFacts(freshConfig),
          ]);
          await hydrateLiveProfileFromAccountAndFacts(
            freshConfig,
            linkState,
            factsRes.ok ? factsRes.facts : [],
          );
          sendResponse({
            ok: Boolean(docsRes.ok),
            apiMode: 'live',
            linked: linkState.extensionLinked,
            documentsCount: docsRes.documents.length,
            factsCount: factsRes.ok ? factsRes.facts.length : 0,
            error: docsRes.supported
              ? null
              : 'Document vault sync requires FastAPI backend v1.1.',
          });
        } catch (error) {
          sendResponse({
            ok: false,
            apiMode: freshConfig.apiMode,
            linked: linkState.extensionLinked,
            documentsCount: 0,
            factsCount: 0,
            error: formatSyncedDocumentsError(error),
          });
        }
      })();
      return true;
    }

    if (isMessageWithType(message, 'HIRELOOP_BRIDGE_UNLINK')) {
      (async () => {
        const config = await getApiConfig();
        if (!isBridgeSenderAllowed(sender, config)) {
          sendResponse({
            ok: false,
            linked: false,
            error: 'Origin not authorized to unlink HireLoop AI extension.',
          });
          return;
        }
        const res = await performUnlinkExtension();
        sendResponse(res);
      })();
      return true;
    }

    // --- Popup Link State & Manual Link Code Fallback (Module 5A) ---
    if (isMessageWithType(message, 'HIRELOOP_GET_LINK_STATE')) {
      (async () => {
        const linkState = await readExtensionLinkState();
        sendResponse({ ok: true, linkState });
      })();
      return true;
    }

    if (isMessageWithType(message, 'HIRELOOP_MANUAL_LINK_CODE')) {
      (async () => {
        const result = await performLinkCodeExchange(message.linkCode);
        sendResponse(result);
      })();
      return true;
    }

    if (isMessageWithType(message, 'HIRELOOP_UNLINK_FROM_POPUP')) {
      (async () => {
        const res = await performUnlinkExtension();
        sendResponse(res);
      })();
      return true;
    }

    if (isMessageWithType(message, 'HIRELOOP_GET_APPROVED_FACTS')) {
      (async () => {
        const facts = await fetchApprovedFactsSafely();
        sendResponse({ ok: true, facts });
      })();
      return true;
    }

    if (isMessageWithType(message, 'HIRELOOP_GET_AUTOFILL_SOURCE_MODE')) {
      (async () => {
        const mode = await readAutofillSourceMode();
        sendResponse({ ok: true, mode });
      })();
      return true;
    }

    if (isMessageWithType(message, 'HIRELOOP_SET_AUTOFILL_SOURCE_MODE')) {
      (async () => {
        try {
          const mode = normalizeAutofillSourceMode(message.mode);
          await browser.storage.local.set({
            [STORAGE_KEY_AUTOFILL_SOURCE_MODE]: mode,
          });
          sendResponse({ ok: true, mode });
        } catch (error) {
          sendResponse({
            ok: false,
            error:
              error instanceof Error
                ? error.message
                : 'Failed to save autofill source mode',
          });
        }
      })();
      return true;
    }

    if (isMessageWithType(message, 'HIRELOOP_CLEAR_SAVED_SITE_MEMORY')) {
      (async () => {
        try {
          await browser.storage.local.remove([
            STORAGE_KEY_DOMAIN_MEMORY,
            STORAGE_KEY_QUEUED_EDITS,
          ]);
          const config = await getApiConfig();
          let backendCleared = false;
          let backendDeletedCount = 0;
          let backendError = null;
          try {
            const backendRes = await callClearLearnedMemory(config);
            backendCleared = Boolean(backendRes?.cleared ?? true);
            backendDeletedCount = Number(backendRes?.deleted_count || 0);
          } catch (err) {
            backendError =
              err instanceof Error
                ? formatSyncedDocumentsError(err)
                : 'Backend offline while clearing learned memory';
          }
          sendResponse({
            ok: true,
            local_cleared: true,
            backend_cleared: backendCleared,
            backend_deleted_count: backendDeletedCount,
            backend_error: backendError,
          });
        } catch (error) {
          sendResponse({
            ok: false,
            error:
              error instanceof Error
                ? error.message
                : 'Failed to clear saved site memory',
          });
        }
      })();
      return true;
    }

    if (isMessageWithType(message, 'HIRELOOP_GET_AUTOFILL_CONTEXT')) {
      (async () => {
        try {
          const [config, linkState, autofillSourceMode, approvedFacts] =
            await Promise.all([
              getApiConfig(),
              readExtensionLinkState(),
              readAutofillSourceMode(),
              fetchApprovedFactsSafely(),
            ]);

          const stored = await browser.storage.local.get([
            STORAGE_KEY_PROFILE,
            STORAGE_KEY_WORK_EXPERIENCES,
          ]);
          const localProfile =
            typeof stored[STORAGE_KEY_PROFILE] === 'object' &&
            stored[STORAGE_KEY_PROFILE] !== null
              ? stored[STORAGE_KEY_PROFILE]
              : null;
          const localWork = Array.isArray(stored[STORAGE_KEY_WORK_EXPERIENCES])
            ? stored[STORAGE_KEY_WORK_EXPERIENCES]
            : [];

          let profile = localProfile;
          let workExperiences = localWork;
          let activeSource = 'none';

          if (config.apiMode === 'mock') {
            activeSource = 'mock_vault';
          } else if (linkState.extensionLinked) {
            const hydrated = await hydrateLiveProfileFromAccountAndFacts(
              config,
              linkState,
              approvedFacts,
            );
            if (hydrated && hydrated.source === 'document_vault') {
              profile = hydrated;
              workExperiences = [];
              activeSource = 'live_vault';
            } else if (localProfile) {
              profile = localProfile;
              workExperiences = localWork;
              activeSource = isSyntheticProfileObject(localProfile)
                ? 'local_synthetic'
                : 'local_uploaded';
            }
          } else if (localProfile) {
            activeSource = isSyntheticProfileObject(localProfile)
              ? 'local_synthetic'
              : 'local_uploaded';
          }

          sendResponse({
            ok: true,
            approvedFacts,
            autofillSourceMode,
            profile,
            workExperiences,
            activeSource,
            linked: linkState.extensionLinked,
          });
        } catch (error) {
          sendResponse({
            ok: false,
            approvedFacts: [],
            autofillSourceMode: DEFAULT_AUTOFILL_SOURCE_MODE,
            profile: null,
            workExperiences: [],
            activeSource: 'none',
            error:
              error instanceof Error
                ? error.message
                : 'Failed to resolve autofill context',
          });
        }
      })();
      return true;
    }

    if (isMessageWithType(message, 'HIRELOOP_DISPATCH_TAB_ACTION')) {
      (async () => {
        try {
          const tabId = message.tabId;
          const tabUrl = message.tabUrl || '';
          const basePayload =
            message.payload && typeof message.payload === 'object'
              ? { ...message.payload }
              : null;

          if (typeof tabId !== 'number' || !basePayload?.type) {
            sendResponse({
              ok: false,
              error: 'No active career page tab available.',
            });
            return;
          }

          // Never inject the job-form autofill bar onto HireLoop AI's own landing page
          const config = await getApiConfig();
          const tabOrigin = extractSafeOrigin(tabUrl);
          if (
            tabOrigin &&
            isHireLoopAppOrigin(tabOrigin, config.landingPageUrl)
          ) {
            sendResponse({
              ok: false,
              isLandingPage: true,
              error: LANDING_PAGE_GUARD_MESSAGE,
            });
            return;
          }

          if (
            basePayload.type === 'HIRELOOP_AUTO_FILL' ||
            basePayload.type === 'HIRELOOP_SCAN_AND_TIER1'
          ) {
            const [linkState, approvedFacts, autofillSourceMode] =
              await Promise.all([
                readExtensionLinkState(),
                fetchApprovedFactsSafely(),
                readAutofillSourceMode(),
              ]);
            if (linkState.extensionLinked && config.apiMode !== 'mock') {
              await hydrateLiveProfileFromAccountAndFacts(
                config,
                linkState,
                approvedFacts,
              );
            }
            basePayload.approvedFacts = approvedFacts;
            basePayload.autofillSourceMode = autofillSourceMode;
          }

          const response = await sendTabMessageWithOnDemandInjection(
            tabId,
            tabUrl,
            basePayload,
          );
          sendResponse(response);
        } catch (error) {
          sendResponse({
            ok: false,
            error:
              error instanceof Error
                ? error.message
                : 'Failed to communicate with the active career page tab.',
          });
        }
      })();
      return true;
    }

    if (isMessageWithType(message, 'HIRELOOP_COORDINATE_SUBFRAMES')) {
      (async () => {
        try {
          const tabId = sender?.tab?.id;
          const tabUrl = sender?.tab?.url || '';
          const subPayload =
            message.payload && typeof message.payload === 'object'
              ? { ...message.payload }
              : null;
          if (typeof tabId !== 'number' || !subPayload?.type) {
            sendResponse({ ok: true, frames_processed: 0, reviewItems: [], scanMetrics: null });
            return;
          }
          if (
            subPayload.type === 'HIRELOOP_AUTO_FILL' ||
            subPayload.type === 'HIRELOOP_SCAN_AND_TIER1'
          ) {
            const [config, linkState, approvedFacts, autofillSourceMode] =
              await Promise.all([
                getApiConfig(),
                readExtensionLinkState(),
                fetchApprovedFactsSafely(),
                readAutofillSourceMode(),
              ]);
            if (linkState.extensionLinked && config.apiMode !== 'mock') {
              await hydrateLiveProfileFromAccountAndFacts(
                config,
                linkState,
                approvedFacts,
              );
            }
            subPayload.approvedFacts = approvedFacts;
            subPayload.autofillSourceMode = autofillSourceMode;
          }
          const response = await dispatchActionAcrossFrames(
            tabId,
            tabUrl,
            subPayload,
            { includeTopFrame: false },
          );
          sendResponse(response);
        } catch (error) {
          sendResponse({
            ok: false,
            error:
              error instanceof Error
                ? error.message
                : 'Subframe coordination failed.',
          });
        }
      })();
      return true;
    }

    if (isMessageWithType(message, 'HIRELOOP_SUBFRAME_PENDING_EDITS')) {
      const tabId = sender?.tab?.id;
      const frameId = sender?.frameId;
      if (typeof tabId === 'number' && typeof frameId === 'number' && frameId !== 0) {
        browser.tabs
          .sendMessage(
            tabId,
            {
              type: 'HIRELOOP_SUBFRAME_PENDING_EDITS_UPDATE',
              frameId,
              count: Number(message.count || 0),
            },
            { frameId: 0 },
          )
          .catch(() => {});
      }
      sendResponse({ ok: true });
      return true;
    }

    if (isMessageWithType(message, 'HIRELOOP_OPEN_DOCUMENT_VAULT')) {
      (async () => {
        try {
          const config = await getApiConfig();
          const origin = await resolveActiveWebAppOrigin(
            message.landingPageUrl,
            config,
          );
          const targetUrl = `${origin}/#vault`;

          let existingTab = null;
          try {
            const tabs = await browser.tabs.query({ url: [`${origin}/*`] });
            existingTab =
              tabs.find((t) => {
                const u = typeof t?.url === 'string' ? t.url : '';
                return u.includes('#vault') || u.includes('#documents');
              }) || null;
          } catch {
            existingTab = null;
          }

          if (existingTab?.id) {
            await browser.tabs.update(existingTab.id, {
              active: true,
              url: targetUrl,
            });
            if (existingTab.windowId != null && browser.windows?.update) {
              await browser.windows
                .update(existingTab.windowId, { focused: true })
                .catch(() => {});
            }
          } else {
            await browser.tabs.create({ url: targetUrl });
          }

          sendResponse({ ok: true, url: targetUrl });
        } catch (error) {
          sendResponse({
            ok: false,
            error:
              error instanceof Error
                ? error.message
                : 'Failed to open Document Vault tab',
          });
        }
      })();
      return true;
    }

    if (isMessageWithType(message, 'HIRELOOP_UPLOAD_VAULT_DOCUMENT')) {
      (async () => {
        const config = await getApiConfig();
        const payload = message.payload || {};
        const cleanName =
          typeof payload.file_name === 'string' ? payload.file_name.trim() : '';
        const isPdf = cleanName.toLowerCase().endsWith('.pdf');
        const docCategory = payload.doc_category || 'personal_record';

        // Always stage PDF resumes & cover letters into IndexedDB for immediate DataTransfer attachment
        let stagedLocally = false;
        if (
          isPdf &&
          (docCategory === 'resume' || docCategory === 'cover_letter') &&
          typeof payload.base64_data === 'string'
        ) {
          try {
            const bytes = base64ToUint8Array(payload.base64_data);
            const buffer = bytes.buffer.slice(
              bytes.byteOffset,
              bytes.byteOffset + bytes.byteLength,
            );
            await saveDocument(docCategory, cleanName, buffer);
            stagedLocally = true;
          } catch {
            // Best-effort IndexedDB staging
          }
        }

        try {
          const uploadRes = await uploadVaultDocument(config, payload);
          const origin = await resolveActiveWebAppOrigin(null, config);
          const vaultUrl = `${origin}/#vault`;
          const pendingFacts = Array.isArray(uploadRes.pending_facts)
            ? uploadRes.pending_facts
            : [];

          sendResponse({
            ok: true,
            mode: 'vault',
            stagedLocally,
            document: uploadRes.document,
            pending_facts: pendingFacts,
            pendingCount: pendingFacts.length,
            vaultUrl,
          });
        } catch (error) {
          // Local extraction fallback for resume PDFs when Vault upload fails or is offline
          if (isPdf && docCategory === 'resume' && typeof payload.base64_data === 'string') {
            try {
              const resumeRes = await callUploadResume(
                'resume',
                cleanName,
                payload.base64_data,
                config,
              );
              const { profile } = await persistSyncedProfile(
                resumeRes.profile,
                resumeRes.work_experiences,
              );
              if (profile) {
                sendResponse({
                  ok: true,
                  mode: 'local_fallback',
                  stagedLocally: true,
                  document: { filename: cleanName },
                  pending_facts: [],
                  pendingCount: 0,
                  vaultUrl: null,
                });
                return;
              }
            } catch {
              // Fall through to stagedLocally / error response
            }
          }

          if (stagedLocally) {
            sendResponse({
              ok: true,
              mode: 'local_fallback',
              stagedLocally: true,
              document: { filename: cleanName },
              pending_facts: [],
              pendingCount: 0,
              vaultUrl: null,
            });
            return;
          }

          sendResponse({
            ok: false,
            error:
              error instanceof Error
                ? formatSyncedDocumentsError(error)
                : 'Failed to upload document to Document Vault',
          });
        }
      })();
      return true;
    }

    // --- FastAPI v1 Endpoints (Module E6) ---
    if (isMessageWithType(message, 'HIRELOOP_API_MAP_FIELDS')) {
      (async () => {
        let timerId = null;
        try {
          const sourceMode = await readAutofillSourceMode();
          const effectivePayload = {
            ...(message.payload || {}),
          };
          if (sourceMode === AUTOFILL_SOURCE_MODES.VAULT_ONLY) {
            effectivePayload.use_learned_qa = false;
          } else if (effectivePayload.use_learned_qa === undefined) {
            effectivePayload.use_learned_qa = true;
          }
          const timeoutGuard = new Promise((_, reject) => {
            timerId = setTimeout(() => {
              reject(new Error('Background /api/v1/map-fields timed out after 15000ms'));
            }, 15000);
          });
          const data = await Promise.race([
            callMapFields(effectivePayload),
            timeoutGuard,
          ]);
          sendResponse({ ok: true, data });
        } catch (error) {
          const errorMessage =
            error instanceof Error
              ? error.message
              : 'Backend mapping request failed';
          console.warn('[HireLoop] /api/v1/map-fields offline/error:', error);
          sendResponse({ ok: false, offline: true, error: errorMessage });
        } finally {
          if (timerId) {
            clearTimeout(timerId);
          }
        }
      })();
      return true;
    }

    if (isMessageWithType(message, 'HIRELOOP_API_LEARN_EDITS')) {
      (async () => {
        try {
          await saveDomainMemoryEntries(
            message.payload?.portal_domain,
            message.payload?.edits,
          ).catch(() => {});
          const response = await callLearnEdits(message.payload);
          sendResponse({ ok: true, mode: 'SYNCED', response });
        } catch (error) {
          console.warn(
            '[HireLoop] /api/v1/learn-edits unreachable; queuing locally:',
            error,
          );
          try {
            const queued_count = await enqueueOfflineEdits(
              message.payload.portal_domain,
              message.payload.edits,
            );
            sendResponse({ ok: true, mode: 'QUEUED_OFFLINE', queued_count });
          } catch (queueError) {
            sendResponse({
              ok: false,
              error:
                queueError instanceof Error
                  ? queueError.message
                  : 'Failed to queue edits locally',
            });
          }
        }
      })();
      return true;
    }

    if (isMessageWithType(message, 'HIRELOOP_GET_DOMAIN_MEMORY')) {
      (async () => {
        try {
          const sourceMode = await readAutofillSourceMode();
          if (sourceMode === AUTOFILL_SOURCE_MODES.VAULT_ONLY) {
            sendResponse({
              ok: true,
              entries: [],
              suppressed_by_mode: AUTOFILL_SOURCE_MODES.VAULT_ONLY,
            });
            return;
          }
          const entries = await getDomainMemoryEntries(message.portal_domain);
          sendResponse({ ok: true, entries });
        } catch (error) {
          sendResponse({
            ok: false,
            entries: [],
            error:
              error instanceof Error
                ? error.message
                : 'Failed to read domain memory',
          });
        }
      })();
      return true;
    }

    if (isMessageWithType(message, 'HIRELOOP_API_SYNC_PROFILE')) {
      (async () => {
        try {
          const [config, linkState] = await Promise.all([
            getApiConfig(),
            readExtensionLinkState(),
          ]);

          // Upgrade 1: Linked live accounts sync strictly from approved Document Vault facts
          // (never pulling login account full_name/email from /api/v1/profile/me).
          if (linkState.extensionLinked && config.apiMode !== 'mock') {
            const approvedFacts = await fetchApprovedFactsSafely();
            const vaultProfile = await hydrateLiveProfileFromAccountAndFacts(
              config,
              linkState,
              approvedFacts,
            );
            if (vaultProfile && vaultProfile.source === 'document_vault') {
              sendResponse({
                ok: true,
                profile: vaultProfile,
                work_experiences_count: 0,
                source: 'document_vault',
                approved_facts_count: approvedFacts.length,
              });
              return;
            }
          }

          const payload = await callSyncProfile();
          const approvedFacts =
            config.apiMode === 'mock' ? await fetchApprovedFactsSafely() : [];
          const { profile, workExperiencesCount } = await persistSyncedProfile(
            payload.profile,
            payload.work_experiences,
            approvedFacts,
          );
          if (!profile) {
            sendResponse({
              ok: false,
              error: 'Backend returned an empty profile response',
            });
            return;
          }
          sendResponse({
            ok: true,
            profile,
            work_experiences_count: workExperiencesCount,
          });
        } catch (error) {
          sendResponse({
            ok: false,
            error:
              error instanceof Error
                ? error.message
                : 'Failed to sync profile from backend',
          });
        }
      })();
      return true;
    }

    if (isMessageWithType(message, 'HIRELOOP_API_UPLOAD_RESUME')) {
      (async () => {
        try {
          const payload = await callUploadResume(
            message.doc_type,
            message.file_name,
            message.base64_data,
          );
          const { profile } = await persistSyncedProfile(
            payload.profile,
            payload.work_experiences,
          );
          sendResponse({
            ok: true,
            candidate_id: payload.candidate_id,
            chunks_indexed: payload.chunks_indexed,
            profile_synced: profile !== null,
          });
        } catch (error) {
          sendResponse({
            ok: false,
            error:
              error instanceof Error
                ? error.message
                : 'Failed to upload resume to backend',
          });
        }
      })();
      return true;
    }

    // --- Offline Self-Learning Queue Handlers (Module E6) ---
    if (isMessageWithType(message, 'HIRELOOP_GET_QUEUED_EDITS')) {
      (async () => {
        try {
          const batches = await readQueuedEditBatches();
          sendResponse({ ok: true, batches });
        } catch (error) {
          sendResponse({
            ok: false,
            error:
              error instanceof Error
                ? error.message
                : 'Failed to read queued edits',
          });
        }
      })();
      return true;
    }

    if (isMessageWithType(message, 'HIRELOOP_FLUSH_QUEUED_EDITS')) {
      (async () => {
        try {
          const batches = await readQueuedEditBatches();
          let flushedBatches = 0;
          let savedEdits = 0;
          const remainingBatches = [];

          for (const batch of batches) {
            try {
              const res = await callLearnEdits({
                portal_domain: batch.portal_domain,
                edits: batch.edits,
              });
              flushedBatches += 1;
              savedEdits += res.saved_count;
            } catch {
              remainingBatches.push(batch);
            }
          }

          await browser.storage.local.set({
            [STORAGE_KEY_QUEUED_EDITS]: remainingBatches,
          });

          sendResponse({
            ok: true,
            flushed_batches: flushedBatches,
            saved_edits: savedEdits,
            remaining_batches: remainingBatches,
          });
        } catch (error) {
          sendResponse({
            ok: false,
            error:
              error instanceof Error
                ? error.message
                : 'Failed to flush queued edits',
          });
        }
      })();
      return true;
    }

    if (isMessageWithType(message, 'HIRELOOP_CLEAR_QUEUED_EDITS')) {
      (async () => {
        try {
          await browser.storage.local.remove(STORAGE_KEY_QUEUED_EDITS);
          sendResponse({ ok: true });
        } catch (error) {
          sendResponse({
            ok: false,
            error:
              error instanceof Error
                ? error.message
                : 'Failed to clear queued edits',
          });
        }
      })();
      return true;
    }

    // --- Phase B Career Engine Bridge & Manual Tracker Handlers (M4B) ---
    if (isMessageWithType(message, 'HIRELOOP_PHASE_B_HEALTH')) {
      (async () => {
        try {
          const config = await getApiConfig();
          const health = await checkPhaseBHealth(config, message.probe || 'fast');
          sendResponse({ ok: true, health, gatewayUrl: config.base_url });
        } catch (error) {
          sendResponse({
            ok: false,
            health: {
              available: false,
              status: 'offline',
              error_code: 'PHASE_B_CONFIG_ERROR',
              message:
                error instanceof Error
                  ? error.message
                  : 'Phase B health check failed',
            },
          });
        }
      })();
      return true;
    }

    if (isMessageWithType(message, 'HIRELOOP_PHASE_B_LOG_APPLICATION')) {
      (async () => {
        try {
          const config = await getApiConfig();
          const res = await callPhaseBUpsertApplication(config, message.payload);
          if (!res.ok) {
            sendResponse({
              ok: false,
              status: res.status,
              error_code: res.error_code,
              error: res.error,
              details: res.details,
            });
            return;
          }
          sendResponse({ ok: true, application: res.data });
        } catch (error) {
          sendResponse({
            ok: false,
            error_code: 'TRACKER_LOG_FAILED',
            error:
              error instanceof Error
                ? error.message
                : 'Failed to log application in tracker',
          });
        }
      })();
      return true;
    }

    if (isMessageWithType(message, 'HIRELOOP_PHASE_B_LIST_APPLICATIONS')) {
      (async () => {
        try {
          const config = await getApiConfig();
          const res = await callPhaseBListApplications(
            config,
            message.status || '',
          );
          if (!res.ok) {
            sendResponse({
              ok: false,
              error_code: res.error_code,
              error: res.error,
            });
            return;
          }
          sendResponse({ ok: true, data: res.data });
        } catch (error) {
          sendResponse({
            ok: false,
            error:
              error instanceof Error
                ? error.message
                : 'Failed to list tracked applications',
          });
        }
      })();
      return true;
    }

    if (isMessageWithType(message, 'HIRELOOP_PHASE_B_STAGE_TAILORED_PDF')) {
      (async () => {
        try {
          const config = await getApiConfig();
          const res = await callPhaseBTailorResume(config, message.payload);
          if (!res.ok) {
            sendResponse({
              ok: false,
              status: res.status,
              error_code: res.error_code,
              error: res.error,
              details: res.details,
            });
            return;
          }

          const pdfBase64 = res.data?.pdf_base64;
          const verdict = res.data?.fact_check?.verdict;
          if (!pdfBase64 || (verdict !== 'pass' && verdict !== 'warn')) {
            sendResponse({
              ok: false,
              status: 422,
              error_code: 'FACT_CHECK_BLOCKED',
              error:
                'Tailored PDF was not staged because anti-fabrication verification did not pass.',
            });
            return;
          }

          const bytes = base64ToUint8Array(pdfBase64);
          const buffer = bytes.buffer.slice(
            bytes.byteOffset,
            bytes.byteOffset + bytes.byteLength,
          );
          const safeCompany = String(
            message.payload?.job?.target_company || 'Target',
          ).replace(/[^a-zA-Z0-9_-]/g, '_');
          const fileName = `HireLoop_Tailored_${safeCompany}.pdf`;
          const meta = await saveDocument('resume', fileName, buffer);

          sendResponse({
            ok: true,
            staged_meta: meta,
            page_count: res.data.page_count,
            pdf_size_bytes: res.data.pdf_size_bytes,
            fact_verdict: verdict,
          });
        } catch (error) {
          sendResponse({
            ok: false,
            error_code: 'TAILOR_STAGE_FAILED',
            error:
              error instanceof Error
                ? error.message
                : 'Failed to stage tailored PDF',
          });
        }
      })();
      return true;
    }

    if (isMessageWithType(message, 'HIRELOOP_PHASE_B_OPEN_WORKSPACE')) {
      (async () => {
        try {
          const config = await getApiConfig();
          const origin = await resolveActiveWebAppOrigin(
            message.workspaceUrl,
            config,
          );
          const targetUrl = `${origin}/#portal`;
          await browser.tabs.create({ url: targetUrl });
          sendResponse({ ok: true, url: targetUrl });
        } catch (error) {
          sendResponse({
            ok: false,
            error:
              error instanceof Error
                ? error.message
                : 'Failed to open Phase B Career Ops workspace',
          });
        }
      })();
      return true;
    }

    return undefined;
  });
});
