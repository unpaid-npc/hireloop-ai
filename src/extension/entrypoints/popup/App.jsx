import { Eraser, Loader2, Sparkles } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import {
  DEFAULT_SYNTHETIC_PROFILE,
  DEFAULT_SYNTHETIC_WORK_EXPERIENCES,
  STORAGE_KEY_PROFILE,
  STORAGE_KEY_WORK_EXPERIENCES,
} from '@/utils/defaultSyntheticProfile';
import {
  createSyntheticPdfBytes,
  uint8ArrayToBase64,
} from '@/utils/documentStore';

import './App.css';
import AdvancedModeView from './components/AdvancedModeView.jsx';
import NormalModeView from './components/NormalModeView.jsx';

const STORAGE_KEY_POPUP_MODE = 'popupMode';
const DEFAULT_API_BASE_URL = 'http://127.0.0.1:8000';
const DEFAULT_LANDING_PAGE_URL = 'http://127.0.0.1:5173';
const FRIENDLY_OFFLINE_DOCS_MESSAGE =
  'Backend offline — start local FastAPI or enable Contract Mock v1.1 in Advanced Config.';
const UNSUPPORTED_PAGE_HINT =
  'Open a supported ATS page or local mock portal at http://127.0.0.1:4173';
const RECONNECT_TAB_HINT =
  'Refresh this career page tab to reconnect HireLoop AI, or open a supported ATS / mock portal.';

function getProfileDisplayName(profile) {
  if (!profile || typeof profile !== 'object') {
    return '';
  }
  const fullName =
    typeof profile.full_name === 'string' ? profile.full_name.trim() : '';
  if (fullName) {
    return fullName;
  }
  const combined = [profile.first_name, profile.middle_name, profile.last_name]
    .filter((part) => typeof part === 'string' && part.trim().length > 0)
    .map((part) => part.trim())
    .join(' ');
  if (combined) {
    return combined;
  }
  const fallbackName =
    typeof profile.name === 'string' ? profile.name.trim() : '';
  if (fallbackName) {
    return fallbackName;
  }
  return typeof profile.email === 'string' ? profile.email.trim() : '';
}

function normalizeLocalProfile(value) {
  if (typeof value !== 'object' || value === null) {
    return null;
  }
  const displayName = getProfileDisplayName(value);
  const email = typeof value.email === 'string' ? value.email.trim() : '';
  if (!displayName && !email) {
    return null;
  }
  return {
    ...value,
    full_name: displayName || DEFAULT_SYNTHETIC_PROFILE.full_name,
  };
}

function sanitizeSyncedError(error) {
  if (typeof error !== 'string' || !error.trim()) {
    return null;
  }
  if (
    /failed to fetch|networkerror|load failed|timed out|abort|econnrefused|err_connection/i.test(
      error,
    )
  ) {
    return FRIENDLY_OFFLINE_DOCS_MESSAGE;
  }
  return error.trim();
}

function isRestrictedTabUrl(url) {
  if (!url) {
    return true;
  }
  return (
    url.startsWith('chrome://') ||
    url.startsWith('chrome-extension://') ||
    url.startsWith('edge://') ||
    url.startsWith('about:') ||
    url.startsWith('devtools://')
  );
}

async function getSupportedActiveTab() {
  const tabs = await browser.tabs.query({
    active: true,
    currentWindow: true,
  });
  const activeTab = tabs[0];
  if (!activeTab?.id || isRestrictedTabUrl(activeTab.url)) {
    return null;
  }
  return { id: activeTab.id, url: activeTab.url || '' };
}

async function sendTabActionViaBackground(tab, payload) {
  const response = await browser.runtime.sendMessage({
    type: 'HIRELOOP_DISPATCH_TAB_ACTION',
    tabId: tab.id,
    tabUrl: tab.url,
    payload,
  });
  if (!response) {
    throw new Error('No response from background service worker');
  }
  return response;
}

async function fetchDocumentMetaList() {
  const res = await browser.runtime.sendMessage({
    type: 'HIRELOOP_GET_DOCUMENT_META',
  });
  return res && res.ok ? res.documents : [];
}

async function fetchQueuedEdits() {
  const res = await browser.runtime.sendMessage({
    type: 'HIRELOOP_GET_QUEUED_EDITS',
  });
  return res && res.ok ? res.batches : [];
}

async function fetchApiConfig() {
  const res = await browser.runtime.sendMessage({
    type: 'HIRELOOP_GET_API_CONFIG',
  });
  if (res && res.ok) {
    return res.config;
  }
  return {
    base_url: DEFAULT_API_BASE_URL,
    auth_token: 'dev-token-cand_01_aarav',
    apiMode: 'live',
    landingPageUrl: DEFAULT_LANDING_PAGE_URL,
  };
}

async function fetchHealth() {
  const res = await browser.runtime.sendMessage({
    type: 'HIRELOOP_CHECK_HEALTH',
  });
  return res?.health ?? { reachable: false, error: 'Background unavailable' };
}

async function fetchSyncedDocumentsFromBg() {
  try {
    const res = await browser.runtime.sendMessage({
      type: 'HIRELOOP_FETCH_SYNCED_DOCUMENTS',
    });
    if (!res) {
      return {
        ok: false,
        supported: false,
        apiMode: 'live',
        linked: false,
        documents: [],
        factsCount: 0,
        error: FRIENDLY_OFFLINE_DOCS_MESSAGE,
      };
    }
    return {
      ...res,
      error: sanitizeSyncedError(res.error),
    };
  } catch {
    return {
      ok: false,
      supported: false,
      apiMode: 'live',
      linked: false,
      documents: [],
      factsCount: 0,
      error: FRIENDLY_OFFLINE_DOCS_MESSAGE,
    };
  }
}

async function savePdfViaBackground(docType, fileName, bytes) {
  const res = await browser.runtime.sendMessage({
    type: 'HIRELOOP_SAVE_DOCUMENT',
    payload: {
      doc_type: docType,
      file_name: fileName,
      mime_type: 'application/pdf',
      base64_data: uint8ArrayToBase64(bytes),
    },
  });
  return (
    res ?? { ok: false, error: 'Background service worker did not respond' }
  );
}

export default function App() {
  const [popupMode, setPopupMode] = useState('normal');
  const [profile, setProfile] = useState(null);
  const [workCount, setWorkCount] = useState(0);
  const [documents, setDocuments] = useState([]);
  const [syncedState, setSyncedState] = useState({
    ok: false,
    supported: false,
    apiMode: 'live',
    linked: false,
    documents: [],
    factsCount: 0,
    error: null,
  });
  const [isRefreshingDocs, setIsRefreshingDocs] = useState(false);
  const [queuedBatches, setQueuedBatches] = useState([]);
  const [apiConfig, setApiConfig] = useState({
    base_url: DEFAULT_API_BASE_URL,
    auth_token: 'dev-token-cand_01_aarav',
    apiMode: 'live',
    landingPageUrl: DEFAULT_LANDING_PAGE_URL,
  });
  const [configDraft, setConfigDraft] = useState({
    base_url: DEFAULT_API_BASE_URL,
    auth_token: 'dev-token-cand_01_aarav',
    apiMode: 'live',
    landingPageUrl: DEFAULT_LANDING_PAGE_URL,
  });
  const [showConfig, setShowConfig] = useState(false);
  const [manualLinkCode, setManualLinkCode] = useState('');
  const [health, setHealth] = useState(null);
  const [isCheckingHealth, setIsCheckingHealth] = useState(false);
  const [simulateGhostOnLocalhost, setSimulateGhostOnLocalhost] =
    useState(false);
  const [busyAction, setBusyAction] = useState(null);
  const [autoFillSummary, setAutoFillSummary] = useState(null);
  const [pipelineResult, setPipelineResult] = useState(null);
  const [noticeMessage, setNoticeMessage] = useState(null);
  const [errorMessage, setErrorMessage] = useState(null);

  const resumeInputRef = useRef(null);
  const coverLetterInputRef = useRef(null);
  const normalTabRef = useRef(null);
  const advancedTabRef = useRef(null);

  async function refreshHealthStatus() {
    setIsCheckingHealth(true);
    try {
      const result = await fetchHealth();
      setHealth(result);
    } finally {
      setIsCheckingHealth(false);
    }
  }

  async function refreshSyncedDocuments() {
    setIsRefreshingDocs(true);
    try {
      const synced = await fetchSyncedDocumentsFromBg();
      setSyncedState(synced);
    } finally {
      setIsRefreshingDocs(false);
    }
  }

  useEffect(() => {
    let active = true;

    Promise.all([
      browser.storage.local.get([
        STORAGE_KEY_PROFILE,
        STORAGE_KEY_WORK_EXPERIENCES,
        STORAGE_KEY_POPUP_MODE,
      ]),
      fetchDocumentMetaList(),
      fetchQueuedEdits(),
      fetchApiConfig(),
      fetchHealth(),
      fetchSyncedDocumentsFromBg(),
    ]).then(([stored, docs, batches, cfg, healthRes, syncedRes]) => {
      if (!active) return;
      const rawProfile = stored[STORAGE_KEY_PROFILE];
      const rawWork = stored[STORAGE_KEY_WORK_EXPERIENCES];
      const savedMode = stored[STORAGE_KEY_POPUP_MODE];
      const normalizedProfile = normalizeLocalProfile(rawProfile);
      setPopupMode(savedMode === 'advanced' ? 'advanced' : 'normal');
      setProfile(normalizedProfile);
      setWorkCount(
        Array.isArray(rawWork)
          ? rawWork.length
          : Array.isArray(rawProfile?.work_experiences)
            ? rawProfile.work_experiences.length
            : 0,
      );
      setDocuments(docs);
      setQueuedBatches(batches);
      setApiConfig(cfg);
      setConfigDraft(cfg);
      setHealth(healthRes);
      setSyncedState(syncedRes);
    });

    return () => {
      active = false;
    };
  }, []);

  function handleSelectPopupMode(nextMode) {
    const normalized = nextMode === 'advanced' ? 'advanced' : 'normal';
    setPopupMode(normalized);
    browser.storage.local.set({ [STORAGE_KEY_POPUP_MODE]: normalized });
  }

  function handleModeKeyDown(event) {
    if (
      event.key === 'ArrowRight' ||
      event.key === 'ArrowLeft' ||
      event.key === 'Home' ||
      event.key === 'End'
    ) {
      event.preventDefault();
      let nextMode = popupMode === 'normal' ? 'advanced' : 'normal';
      if (event.key === 'Home') {
        nextMode = 'normal';
      } else if (event.key === 'End') {
        nextMode = 'advanced';
      }
      handleSelectPopupMode(nextMode);
      const nextRef = nextMode === 'normal' ? normalTabRef : advancedTabRef;
      nextRef.current?.focus();
    }
  }

  async function handleOpenDocumentVault() {
    setErrorMessage(null);
    setNoticeMessage(null);
    try {
      const res = await browser.runtime.sendMessage({
        type: 'HIRELOOP_OPEN_DOCUMENT_VAULT',
        landingPageUrl: apiConfig.landingPageUrl,
      });
      if (!res || !res.ok) {
        setErrorMessage(res?.error || 'Could not open Document Vault tab');
      }
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : 'Could not open Document Vault tab',
      );
    }
  }

  async function handleSaveApiConfig() {
    setBusyAction('save-config');
    setErrorMessage(null);
    setNoticeMessage(null);

    try {
      const res = await browser.runtime.sendMessage({
        type: 'HIRELOOP_SAVE_API_CONFIG',
        config: configDraft,
      });
      if (!res || !res.ok) {
        setErrorMessage(res?.error || 'Failed to save API configuration');
        return;
      }

      setApiConfig(res.config);
      setConfigDraft(res.config);
      setShowConfig(false);
      setNoticeMessage(
        res.config.apiMode === 'mock'
          ? 'Switched to Contract Mock v1.1'
          : 'API settings saved',
      );
      await Promise.all([refreshHealthStatus(), refreshSyncedDocuments()]);
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : 'Failed to save API settings',
      );
    } finally {
      setBusyAction(null);
    }
  }

  async function handleManualLinkCode() {
    const trimmed = manualLinkCode.trim();
    if (!trimmed) {
      setErrorMessage('Paste a 2-minute hl_link_... code from the landing page.');
      return;
    }

    setBusyAction('manual-link');
    setErrorMessage(null);
    setNoticeMessage(null);

    try {
      const res = await browser.runtime.sendMessage({
        type: 'HIRELOOP_MANUAL_LINK_CODE',
        linkCode: trimmed,
      });
      if (!res || !res.ok || !res.linked) {
        setErrorMessage(res?.error || 'Could not verify manual link code.');
        return;
      }

      setManualLinkCode('');
      setNoticeMessage('Extension linked to your HireLoop AI account.');
      const [freshConfig] = await Promise.all([
        fetchApiConfig(),
        refreshHealthStatus(),
        refreshSyncedDocuments(),
      ]);
      setApiConfig(freshConfig);
      setConfigDraft(freshConfig);
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : 'Manual link failed.',
      );
    } finally {
      setBusyAction(null);
    }
  }

  async function handleUnlinkExtension() {
    setBusyAction('unlink');
    setErrorMessage(null);
    setNoticeMessage(null);

    try {
      await browser.runtime.sendMessage({
        type: 'HIRELOOP_UNLINK_FROM_POPUP',
      });
      setNoticeMessage('Extension unlinked from web account.');
      const [freshConfig] = await Promise.all([
        fetchApiConfig(),
        refreshHealthStatus(),
        refreshSyncedDocuments(),
      ]);
      setApiConfig(freshConfig);
      setConfigDraft(freshConfig);
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : 'Could not unlink extension.',
      );
    } finally {
      setBusyAction(null);
    }
  }

  async function handleSyncProfileFromBackend() {
    setBusyAction('sync-profile');
    setErrorMessage(null);
    setNoticeMessage(null);

    try {
      const res = await browser.runtime.sendMessage({
        type: 'HIRELOOP_API_SYNC_PROFILE',
      });
      if (!res || !res.ok) {
        setErrorMessage(res?.error || 'Failed to sync profile from backend');
        return;
      }

      const syncedProfile = normalizeLocalProfile(res.profile);
      setProfile(syncedProfile);
      if (typeof res.work_experiences_count === 'number') {
        setWorkCount(res.work_experiences_count);
      }
      setNoticeMessage(
        `Synced ${getProfileDisplayName(syncedProfile) || 'candidate profile'} from backend`,
      );
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : 'Profile sync failed',
      );
    } finally {
      setBusyAction(null);
    }
  }

  async function handleLoadSyntheticProfile() {
    setBusyAction('synthetic');
    setErrorMessage(null);
    setNoticeMessage(null);

    try {
      await browser.storage.local.set({
        [STORAGE_KEY_PROFILE]: DEFAULT_SYNTHETIC_PROFILE,
        [STORAGE_KEY_WORK_EXPERIENCES]: DEFAULT_SYNTHETIC_WORK_EXPERIENCES,
      });

      const resumeBytes = createSyntheticPdfBytes(
        'Aarav Sharma - Senior Backend Engineer (Synthetic Resume)',
        [
          'Email: aarav.sharma.synthetic@example.com | Phone: +91 9888000001 | Bengaluru, India',
          'LinkedIn: https://linkedin.com/in/aarav-sharma-synthetic',
          'GitHub: https://github.com/aarav-sharma-synthetic',
          '',
          'SUMMARY',
          'Senior Backend Engineer with 6 years of experience in Python, FastAPI, PostgreSQL, pgvector, and Redis.',
          'Expected CTC: 24 LPA | Notice Period: 30 Days',
          '',
          'WORK EXPERIENCE',
          'FinTech Corp - Senior Backend Engineer (Bengaluru, India | 01/2023 - Present)',
          '- Built Python FastAPI microservices and pgvector search pipelines serving 2M+ requests/day.',
          '',
          'CloudSys - Backend Software Engineer (Bengaluru, India | 06/2020 - 12/2022)',
          '- Designed PostgreSQL data models, Redis caching layers, and CI/CD automation pipelines.',
          '',
          'Note: 100% synthetic candidate document generated locally for HireLoop AI testing.',
        ],
      );

      const coverLetterBytes = createSyntheticPdfBytes(
        'Aarav Sharma - Cover Letter (Synthetic)',
        [
          'Date: November 2026 | Candidate ID: cand_01_aarav',
          '',
          'Dear Hiring Team,',
          '',
          'I am excited to apply for the Senior Backend Engineer role. Over the past 6 years,',
          'I have architected high-throughput Python and FastAPI services backed by PostgreSQL,',
          'pgvector, and Redis at FinTech Corp and CloudSys.',
          '',
          'Thank you for considering my application.',
          '',
          'Sincerely,',
          'Aarav Sharma (Synthetic Test Candidate)',
        ],
      );

      const [resumeSave, coverSave] = await Promise.all([
        savePdfViaBackground('resume', 'Candidate_1_Resume.pdf', resumeBytes),
        savePdfViaBackground(
          'cover_letter',
          'Candidate_1_CoverLetter.pdf',
          coverLetterBytes,
        ),
      ]);

      if (!resumeSave.ok) {
        setErrorMessage(resumeSave.error);
      } else if (!coverSave.ok) {
        setErrorMessage(coverSave.error);
      }

      setProfile(DEFAULT_SYNTHETIC_PROFILE);
      setWorkCount(DEFAULT_SYNTHETIC_WORK_EXPERIENCES.length);
      setDocuments(await fetchDocumentMetaList());
      setNoticeMessage('Synthetic profile, 2 roles & 2 PDFs ready locally');
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : 'Failed to load synthetic profile and documents',
      );
    } finally {
      setBusyAction(null);
    }
  }

  async function handleClearAllLocalData() {
    setBusyAction('clear');
    setErrorMessage(null);
    setNoticeMessage(null);

    try {
      await browser.storage.local.remove([
        STORAGE_KEY_PROFILE,
        STORAGE_KEY_WORK_EXPERIENCES,
      ]);

      await browser.runtime.sendMessage({
        type: 'HIRELOOP_CLEAR_DOCUMENTS',
      });

      setProfile(null);
      setWorkCount(0);
      setDocuments([]);
      setNoticeMessage('Cleared local profile and PDFs');
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : 'Failed to clear local data',
      );
    } finally {
      setBusyAction(null);
    }
  }

  async function handleManualPdfUpload(docType, event) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) {
      return;
    }

    setBusyAction('upload');
    setErrorMessage(null);
    setNoticeMessage(null);

    try {
      const buffer = await file.arrayBuffer();
      const bytes = new Uint8Array(buffer);
      const localRes = await savePdfViaBackground(docType, file.name, bytes);
      if (!localRes.ok) {
        setErrorMessage(localRes.error);
        return;
      }

      setDocuments(await fetchDocumentMetaList());

      if (health?.reachable) {
        const backendRes = await browser.runtime.sendMessage({
          type: 'HIRELOOP_API_UPLOAD_RESUME',
          doc_type: docType,
          file_name: file.name,
          base64_data: uint8ArrayToBase64(bytes),
        });

        if (backendRes && backendRes.ok) {
          if (backendRes.profile_synced) {
            const stored = await browser.storage.local.get([
              STORAGE_KEY_PROFILE,
              STORAGE_KEY_WORK_EXPERIENCES,
            ]);
            const rawProfile = stored[STORAGE_KEY_PROFILE];
            const rawWork = stored[STORAGE_KEY_WORK_EXPERIENCES];
            const normalized = normalizeLocalProfile(rawProfile);
            if (normalized) {
              setProfile(normalized);
            }
            if (Array.isArray(rawWork)) {
              setWorkCount(rawWork.length);
            }
          }
          setNoticeMessage(
            `Saved locally & indexed on backend (${backendRes.chunks_indexed ?? 0} chunks)`,
          );
        } else {
          setNoticeMessage(
            `Saved ${file.name} locally (backend upload skipped)`,
          );
        }
      } else {
        setNoticeMessage(`Saved ${file.name} to IndexedDB`);
      }
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : 'Failed to upload PDF file',
      );
    } finally {
      setBusyAction(null);
    }
  }

  async function handleFlushQueue() {
    setBusyAction('flush-queue');
    setErrorMessage(null);
    setNoticeMessage(null);

    try {
      const res = await browser.runtime.sendMessage({
        type: 'HIRELOOP_FLUSH_QUEUED_EDITS',
      });
      if (!res || !res.ok) {
        setErrorMessage(res?.error || 'Failed to sync self-learning queue');
        return;
      }

      setQueuedBatches(res.remaining_batches);
      if (res.flushed_batches > 0) {
        setNoticeMessage(
          `Synced ${res.saved_edits} learned edit(s) to backend`,
        );
      } else {
        setErrorMessage('Backend offline — edits remain queued locally');
      }
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : 'Queue sync failed',
      );
    } finally {
      setBusyAction(null);
    }
  }

  async function handleClearQueue() {
    setBusyAction('clear');
    setErrorMessage(null);
    setNoticeMessage(null);

    try {
      await browser.runtime.sendMessage({
        type: 'HIRELOOP_CLEAR_QUEUED_EDITS',
      });
      setQueuedBatches([]);
      setNoticeMessage('Self-learning queue cleared');
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : 'Failed to clear queue',
      );
    } finally {
      setBusyAction(null);
    }
  }

  async function handleAutoFillPage() {
    setBusyAction('autofill');
    setErrorMessage(null);
    setNoticeMessage(null);

    try {
      const tab = await getSupportedActiveTab();
      if (!tab) {
        setAutoFillSummary(null);
        setPipelineResult(null);
        setErrorMessage(UNSUPPORTED_PAGE_HINT);
        return;
      }

      const response = await sendTabActionViaBackground(tab, {
        type: 'HIRELOOP_AUTO_FILL',
        simulateGhostOnLocalhost,
      });

      if (!response.ok) {
        setAutoFillSummary(null);
        setPipelineResult(null);
        setErrorMessage(response.error || RECONNECT_TAB_HINT);
        return;
      }

      setAutoFillSummary(response.summary);
      setPipelineResult(response.pipeline);
      if (response.summary?.restriction_notice) {
        setErrorMessage(response.summary.restriction_notice);
      }
      setQueuedBatches(await fetchQueuedEdits());
    } catch {
      setAutoFillSummary(null);
      setPipelineResult(null);
      setErrorMessage(RECONNECT_TAB_HINT);
    } finally {
      setBusyAction(null);
    }
  }

  async function handleScanOnly() {
    setBusyAction('scan');
    setErrorMessage(null);
    setNoticeMessage(null);

    try {
      const tab = await getSupportedActiveTab();
      if (!tab) {
        setPipelineResult(null);
        setAutoFillSummary(null);
        setErrorMessage(UNSUPPORTED_PAGE_HINT);
        return;
      }

      const response = await sendTabActionViaBackground(tab, {
        type: 'HIRELOOP_SCAN_AND_TIER1',
      });

      if (!response.ok) {
        setPipelineResult(null);
        setAutoFillSummary(null);
        setErrorMessage(response.error || RECONNECT_TAB_HINT);
        return;
      }

      setAutoFillSummary(null);
      setPipelineResult(response.result);
    } catch {
      setPipelineResult(null);
      setAutoFillSummary(null);
      setErrorMessage(RECONNECT_TAB_HINT);
    } finally {
      setBusyAction(null);
    }
  }

  async function handleClearHighlights() {
    setBusyAction('clear');
    setErrorMessage(null);
    setNoticeMessage(null);

    try {
      const tab = await getSupportedActiveTab();
      if (!tab) {
        setErrorMessage(UNSUPPORTED_PAGE_HINT);
        return;
      }

      const response = await sendTabActionViaBackground(tab, {
        type: 'HIRELOOP_CLEAR_HIGHLIGHTS',
      });
      if (!response.ok) {
        setErrorMessage(response.error || RECONNECT_TAB_HINT);
        return;
      }
      setAutoFillSummary(null);
      setNoticeMessage('Cleared page highlights');
    } catch {
      setErrorMessage(RECONNECT_TAB_HINT);
    } finally {
      setBusyAction(null);
    }
  }

  const isBusy = busyAction !== null;
  const queuedEditsFlat = queuedBatches.flatMap((batch) =>
    batch.edits.map((edit) => ({
      portal_domain: batch.portal_domain,
      edit,
    })),
  );

  const isMock = apiConfig.apiMode === 'mock';
  const statusDotClass = isMock
    ? 'bg-indigo-400'
    : health?.reachable
      ? 'bg-hl-success'
      : 'bg-amber-400';
  const statusLabel = isMock
    ? 'Mock'
    : health?.reachable
      ? 'Online'
      : 'Offline';

  return (
    <div className="hl-popup-shell">
      {/* Pinned Compact Header */}
      <header className="shrink-0 border-b border-white/[0.08] bg-hl-surface px-3.5 py-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2.5">
            <span
              aria-hidden="true"
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[7px] border border-white/10 bg-hl-recessed"
            >
              <span className="h-2.5 w-2.5 rotate-45 rounded-[2px] bg-hl-coral" />
            </span>

            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="truncate text-[14px] font-medium tracking-tight text-white">
                  HireLoop AI
                </h1>
                <span
                  title={`Backend status: ${statusLabel}`}
                  className="inline-flex items-center gap-1 rounded-[6px] bg-hl-badge px-1.5 py-0.5 font-mono text-[10px] text-hl-mist"
                >
                  <span
                    aria-hidden="true"
                    className={`h-1.5 w-1.5 rounded-full ${statusDotClass}`}
                  />
                  <span>{statusLabel}</span>
                </span>
              </div>
            </div>
          </div>

          {/* Accessible Normal / Advanced Segmented Toggle */}
          <div
            role="tablist"
            aria-label="Popup view mode"
            onKeyDown={handleModeKeyDown}
            className="inline-flex shrink-0 rounded-[8px] border border-hl-border bg-hl-recessed p-0.5"
          >
            <button
              ref={normalTabRef}
              id="hl-tab-normal"
              type="button"
              role="tab"
              aria-selected={popupMode === 'normal'}
              aria-controls="hl-popup-tabpanel"
              tabIndex={popupMode === 'normal' ? 0 : -1}
              onClick={() => handleSelectPopupMode('normal')}
              className={`cursor-pointer rounded-[6px] px-2.5 py-1 text-[11px] font-medium ${
                popupMode === 'normal'
                  ? 'bg-hl-mist text-hl-iron'
                  : 'text-hl-secondary hover:text-white'
              }`}
            >
              Normal
            </button>
            <button
              ref={advancedTabRef}
              id="hl-tab-advanced"
              type="button"
              role="tab"
              aria-selected={popupMode === 'advanced'}
              aria-controls="hl-popup-tabpanel"
              tabIndex={popupMode === 'advanced' ? 0 : -1}
              onClick={() => handleSelectPopupMode('advanced')}
              className={`cursor-pointer rounded-[6px] px-2.5 py-1 text-[11px] font-medium ${
                popupMode === 'advanced'
                  ? 'bg-hl-mist text-hl-iron'
                  : 'text-hl-secondary hover:text-white'
              }`}
            >
              Advanced
            </button>
          </div>
        </div>
      </header>

      {/* Independently Scrollable Body */}
      <main
        id="hl-popup-tabpanel"
        role="tabpanel"
        aria-labelledby={
          popupMode === 'normal' ? 'hl-tab-normal' : 'hl-tab-advanced'
        }
        className="hl-scroll min-h-0 flex-1 overflow-y-auto px-3.5 py-3"
      >
        {popupMode === 'normal' ? (
          <NormalModeView
            health={health}
            syncedState={syncedState}
            localPdfCount={documents.length}
            isRefreshingDocs={isRefreshingDocs}
            autoFillSummary={autoFillSummary}
            noticeMessage={noticeMessage}
            errorMessage={errorMessage}
            onOpenVault={handleOpenDocumentVault}
            onRefreshSyncedDocs={refreshSyncedDocuments}
          />
        ) : (
          <AdvancedModeView
            health={health}
            isCheckingHealth={isCheckingHealth}
            apiConfig={apiConfig}
            configDraft={configDraft}
            setConfigDraft={setConfigDraft}
            showConfig={showConfig}
            setShowConfig={setShowConfig}
            profile={profile}
            workCount={workCount}
            documents={documents}
            syncedState={syncedState}
            isRefreshingDocs={isRefreshingDocs}
            queuedEditsFlat={queuedEditsFlat}
            simulateGhostOnLocalhost={simulateGhostOnLocalhost}
            setSimulateGhostOnLocalhost={setSimulateGhostOnLocalhost}
            busyAction={busyAction}
            isBusy={isBusy}
            autoFillSummary={autoFillSummary}
            pipelineResult={pipelineResult}
            noticeMessage={noticeMessage}
            errorMessage={errorMessage}
            resumeInputRef={resumeInputRef}
            coverLetterInputRef={coverLetterInputRef}
            onRefreshHealth={refreshHealthStatus}
            onSaveApiConfig={handleSaveApiConfig}
            manualLinkCode={manualLinkCode}
            setManualLinkCode={setManualLinkCode}
            onManualLink={handleManualLinkCode}
            onUnlinkExtension={handleUnlinkExtension}
            onSyncProfile={handleSyncProfileFromBackend}
            onLoadSynthetic={handleLoadSyntheticProfile}
            onClearAllLocalData={handleClearAllLocalData}
            onManualPdfUpload={handleManualPdfUpload}
            onRefreshSyncedDocs={refreshSyncedDocuments}
            onOpenVault={handleOpenDocumentVault}
            onFlushQueue={handleFlushQueue}
            onClearQueue={handleClearQueue}
            onScanOnly={handleScanOnly}
          />
        )}
      </main>

      {/* Pinned Footer Action Bar (Primary Autofill always reachable) */}
      <footer className="shrink-0 border-t border-white/[0.08] bg-hl-surface px-3.5 py-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleAutoFillPage}
            disabled={isBusy}
            className="hl-btn-mist flex flex-1 cursor-pointer items-center justify-center gap-1.5 px-3 py-2 text-[13px] disabled:cursor-wait disabled:opacity-70"
          >
            {busyAction === 'autofill' ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <Sparkles className="h-4 w-4" aria-hidden="true" />
            )}
            <span>
              {busyAction === 'autofill' ? 'Filling Page...' : 'Autofill Page'}
            </span>
          </button>

          <button
            type="button"
            onClick={handleClearHighlights}
            disabled={isBusy}
            className="flex cursor-pointer items-center justify-center gap-1.5 rounded-[8px] border border-hl-border bg-hl-recessed px-3 py-2 text-[13px] font-medium text-hl-secondary hover:border-white/25 hover:text-white disabled:opacity-50"
          >
            <Eraser className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Clear</span>
          </button>
        </div>
      </footer>
    </div>
  );
}
