import {
  callLearnEdits,
  callMapFields,
  callSyncProfile,
  callUploadResume,
  checkBackendHealth,
  DEFAULT_LANDING_PAGE_URL,
  exchangeExtensionLinkCode,
  fetchApprovedFacts,
  fetchSyncedDocuments,
  getApiConfig,
  saveApiConfig,
  STORAGE_KEY_QUEUED_EDITS,
  validateLandingPageUrl,
} from '@/utils/apiClient';
import {
  DEFAULT_SYNTHETIC_PROFILE,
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
  extractSafeOrigin,
  isAllowedBridgeOrigin,
  sanitizeLinkResponseForWeb,
  sanitizeMockVaultSnapshot,
} from '@/utils/webBridgeProtocol';

const STORAGE_KEY_POPUP_MODE = 'popupMode';
const STORAGE_KEY_LINK_STATE = 'hireloop_extension_link_state';
const STORAGE_KEY_MOCK_VAULT_OVERRIDE = 'hireloop_mock_vault_override';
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
    await saveApiConfig({ auth_token: exchangeRes.extension_token });

    const linkedAt = exchangeRes.linked_at || new Date().toISOString();
    const linkedCandidateId = exchangeRes.candidate_id || 'cand_01_aarav';
    await browser.storage.local.set({
      [STORAGE_KEY_LINK_STATE]: {
        extensionLinked: true,
        extensionLinkedAt: linkedAt,
        linkedCandidateId,
      },
    });

    return sanitizeLinkResponseForWeb({
      ok: true,
      linked: true,
      candidateId: linkedCandidateId,
      linkedAt,
      extensionVersion,
      apiMode: config.apiMode,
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
  await browser.storage.local.remove([
    STORAGE_KEY_LINK_STATE,
    STORAGE_KEY_MOCK_VAULT_OVERRIDE,
  ]);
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

async function sendTabMessageWithOnDemandInjection(tabId, tabUrl, payload) {
  try {
    const response = await browser.tabs.sendMessage(tabId, payload);
    if (response) {
      return response;
    }
    throw new Error('No response from content script');
  } catch (initialError) {
    if (!isMissingReceiverError(initialError)) {
      throw initialError;
    }

    if (!isInjectableHttpUrl(tabUrl)) {
      return {
        ok: false,
        restricted: true,
        error: RESTRICTED_PAGE_MESSAGE,
      };
    }

    try {
      await browser.scripting.executeScript({
        target: { tabId },
        files: [CONTENT_SCRIPT_FILE],
      });
    } catch (injectError) {
      console.warn('[HireLoop] On-demand script injection blocked:', injectError);
      return {
        ok: false,
        restricted: true,
        error:
          'Chrome blocked extension access on this page (restricted browser or store page). Open the career page directly or copy facts manually.',
      };
    }

    try {
      const retryResponse = await browser.tabs.sendMessage(tabId, payload);
      if (retryResponse) {
        return retryResponse;
      }
      return {
        ok: false,
        error:
          'HireLoop AI injected on this tab, but the page did not respond. Refresh the tab and click Auto-Fill again.',
      };
    } catch (retryError) {
      console.warn('[HireLoop] Retry after injection failed:', retryError);
      return {
        ok: false,
        error:
          'Refresh this career page tab to reconnect HireLoop AI, then click Auto-Fill again.',
      };
    }
  }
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
    const stored = await browser.storage.local.get(STORAGE_KEY_POPUP_MODE);
    const mode = stored[STORAGE_KEY_POPUP_MODE];
    if (mode !== 'normal' && mode !== 'advanced') {
      await browser.storage.local.set({ [STORAGE_KEY_POPUP_MODE]: 'normal' });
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

function normalizeBackendProfile(rawProfile, existing = null) {
  const explicitFirst = asString(rawProfile.first_name);
  const explicitLast = asString(rawProfile.last_name);
  const combinedFromParts = [explicitFirst, explicitLast]
    .filter(Boolean)
    .join(' ');
  const existingCombined = [existing?.first_name, existing?.last_name]
    .filter((p) => typeof p === 'string' && p.trim().length > 0)
    .map((p) => p.trim())
    .join(' ');

  const fullName =
    asString(rawProfile.full_name) ||
    asString(rawProfile.name) ||
    combinedFromParts ||
    asString(existing?.full_name) ||
    existingCombined ||
    DEFAULT_SYNTHETIC_PROFILE.full_name;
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
    first_name: asString(
      rawProfile.first_name,
      derivedFirst || existing?.first_name || '',
    ),
    middle_name:
      typeof rawProfile.middle_name === 'string'
        ? rawProfile.middle_name.trim()
        : existing?.middle_name,
    last_name: asString(
      rawProfile.last_name,
      derivedLast || existing?.last_name || '',
    ),
    full_name: fullName,
    email: asString(rawProfile.email, existing?.email ?? ''),
    phone_code: asString(rawProfile.phone_code, existing?.phone_code ?? '+91'),
    phone_number: rawPhone || existing?.phone_number || '',
    street_address: asString(
      rawProfile.street_address,
      existing?.street_address ?? '',
    ),
    city: asString(
      rawProfile.city,
      locationParts[0] || existing?.city || '',
    ),
    state: asString(rawProfile.state, existing?.state ?? ''),
    pincode: asString(rawProfile.pincode, existing?.pincode ?? ''),
    country: asString(
      rawProfile.country,
      locationParts[1] || existing?.country || '',
    ),
    linkedin_url: asString(
      rawProfile.linkedin_url,
      existing?.linkedin_url ?? '',
    ),
    github_url: asString(rawProfile.github_url, existing?.github_url ?? ''),
    portfolio_url: asString(
      rawProfile.portfolio_url,
      existing?.portfolio_url ?? '',
    ),
    current_company:
      asString(rawProfile.current_company) || existing?.current_company,
    current_title:
      asString(rawProfile.current_title) ||
      asString(rawProfile.headline) ||
      existing?.current_title,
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

async function persistSyncedProfile(rawProfile, rawExperiences) {
  if (!rawProfile) {
    return { profile: null, workExperiencesCount: 0 };
  }

  const stored = await browser.storage.local.get([
    STORAGE_KEY_PROFILE,
    STORAGE_KEY_WORK_EXPERIENCES,
  ]);
  const existing =
    typeof stored[STORAGE_KEY_PROFILE] === 'object' &&
    stored[STORAGE_KEY_PROFILE] !== null
      ? stored[STORAGE_KEY_PROFILE]
      : null;
  const existingWork = Array.isArray(stored[STORAGE_KEY_WORK_EXPERIENCES])
    ? stored[STORAGE_KEY_WORK_EXPERIENCES]
    : [];

  const normalizedProfile = normalizeBackendProfile(rawProfile, existing);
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
  }

  await browser.storage.local.set(updates);
  return { profile: normalizedProfile, workExperiencesCount };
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
          try {
            const factsRes = await fetchApprovedFacts(config);
            if (factsRes.ok && factsRes.supported) {
              factsCount = factsRes.facts.length;
            }
          } catch {
            // Keep document-derived approved_facts_count fallback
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
        sendResponse({
          ok: true,
          installed: true,
          version: getExtensionVersion(),
          linked: linkState.extensionLinked,
          linkedAt: linkState.extensionLinkedAt,
          candidateId: linkState.linkedCandidateId,
          apiMode: config.apiMode,
          landingPageUrl: config.landingPageUrl,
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

        try {
          if (config.apiMode === 'mock') {
            const sanitized = sanitizeMockVaultSnapshot(message.payload);
            await browser.storage.local.set({
              [STORAGE_KEY_MOCK_VAULT_OVERRIDE]: {
                documents: sanitized.documents,
                approvedFacts: sanitized.approvedFacts,
                syncedAt: new Date().toISOString(),
              },
            });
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
            fetchSyncedDocuments(config),
            fetchApprovedFacts(config),
          ]);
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
            apiMode: config.apiMode,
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
            isAllowedBridgeOrigin(tabOrigin, config.landingPageUrl)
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
            basePayload.approvedFacts = await fetchApprovedFactsSafely();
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

    if (isMessageWithType(message, 'HIRELOOP_OPEN_DOCUMENT_VAULT')) {
      (async () => {
        try {
          const config = await getApiConfig();
          const rawUrl =
            typeof message.landingPageUrl === 'string' &&
            message.landingPageUrl.trim().length > 0
              ? message.landingPageUrl
              : config.landingPageUrl || DEFAULT_LANDING_PAGE_URL;
          const validatedUrl = validateLandingPageUrl(rawUrl);
          const targetUrl = `${validatedUrl}/#documents`;
          await browser.tabs.create({ url: targetUrl });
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

    // --- FastAPI v1 Endpoints (Module E6) ---
    if (isMessageWithType(message, 'HIRELOOP_API_MAP_FIELDS')) {
      (async () => {
        try {
          const data = await callMapFields(message.payload);
          sendResponse({ ok: true, data });
        } catch (error) {
          const errorMessage =
            error instanceof Error
              ? error.message
              : 'Backend mapping request failed';
          console.warn('[HireLoop] /api/v1/map-fields offline/error:', error);
          sendResponse({ ok: false, offline: true, error: errorMessage });
        }
      })();
      return true;
    }

    if (isMessageWithType(message, 'HIRELOOP_API_LEARN_EDITS')) {
      (async () => {
        try {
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

    if (isMessageWithType(message, 'HIRELOOP_API_SYNC_PROFILE')) {
      (async () => {
        try {
          const payload = await callSyncProfile();
          const { profile, workExperiencesCount } = await persistSyncedProfile(
            payload.profile,
            payload.work_experiences,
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

    return undefined;
  });
});
