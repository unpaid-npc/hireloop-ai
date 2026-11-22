import {
  AlertTriangle,
  Brain,
  CheckCircle2,
  Cloud,
  CloudOff,
  Cpu,
  Eraser,
  FileCheck2,
  FileText,
  FileUp,
  Ghost,
  Layers,
  Loader2,
  RefreshCw,
  ScanSearch,
  Settings2,
  ShieldAlert,
  Sparkles,
  Trash2,
  Upload,
  UserCheck,
  UserX,
} from 'lucide-react';
import { type ChangeEvent, useEffect, useRef, useState } from 'react';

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
import type {
  ApiConfig,
  ApiSyncProfileRequest,
  ApiSyncProfileResponse,
  ApiUploadResumeRequest,
  ApiUploadResumeResponse,
  AutoFillRequest,
  AutoFillResponse,
  AutoFillSummary,
  CandidateLocalProfile,
  CheckHealthRequest,
  CheckHealthResponse,
  ClearDocumentsRequest,
  ClearDocumentsResponse,
  ClearHighlightsRequest,
  ClearHighlightsResponse,
  ClearQueuedEditsRequest,
  ClearQueuedEditsResponse,
  DocumentType,
  EvaluatedField,
  FlushQueuedEditsRequest,
  FlushQueuedEditsResponse,
  GetApiConfigRequest,
  GetApiConfigResponse,
  GetDocumentMetaRequest,
  GetDocumentMetaResponse,
  GetQueuedEditsRequest,
  GetQueuedEditsResponse,
  HealthCheckResult,
  QueuedEditBatch,
  RunTier1Request,
  RunTier1Response,
  SaveApiConfigRequest,
  SaveApiConfigResponse,
  SaveDocumentRequest,
  SaveDocumentResponse,
  StoredDocumentMeta,
  Tier1PipelineResult,
} from '@/utils/types';

const DEFAULT_API_BASE_URL = 'http://127.0.0.1:8000';
const UNSUPPORTED_PAGE_HINT =
  'Open a supported ATS page or local mock portal at http://127.0.0.1:4173';

function isRestrictedTabUrl(url?: string): boolean {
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

function isCandidateLocalProfile(
  value: unknown,
): value is CandidateLocalProfile {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate.full_name === 'string' &&
    typeof candidate.email === 'string'
  );
}

async function getSupportedActiveTabId(): Promise<number | null> {
  const tabs = await browser.tabs.query({
    active: true,
    currentWindow: true,
  });
  const activeTab = tabs[0];
  if (!activeTab?.id || isRestrictedTabUrl(activeTab.url)) {
    return null;
  }
  return activeTab.id;
}

async function sendTabMessage<TReq, TRes>(
  tabId: number,
  payload: TReq,
): Promise<TRes> {
  const response = (await browser.tabs.sendMessage(tabId, payload)) as
    | TRes
    | undefined;
  if (!response) {
    throw new Error('No response from content script');
  }
  return response;
}

async function fetchDocumentMetaList(): Promise<StoredDocumentMeta[]> {
  const req: GetDocumentMetaRequest = { type: 'HIRELOOP_GET_DOCUMENT_META' };
  const res = (await browser.runtime.sendMessage(req)) as
    | GetDocumentMetaResponse
    | undefined;
  return res && res.ok ? res.documents : [];
}

async function fetchQueuedEdits(): Promise<QueuedEditBatch[]> {
  const req: GetQueuedEditsRequest = { type: 'HIRELOOP_GET_QUEUED_EDITS' };
  const res = (await browser.runtime.sendMessage(req)) as
    | GetQueuedEditsResponse
    | undefined;
  return res && res.ok ? res.batches : [];
}

async function fetchApiConfig(): Promise<ApiConfig> {
  const req: GetApiConfigRequest = { type: 'HIRELOOP_GET_API_CONFIG' };
  const res = (await browser.runtime.sendMessage(req)) as
    | GetApiConfigResponse
    | undefined;
  if (res && res.ok) {
    return res.config;
  }
  return {
    base_url: DEFAULT_API_BASE_URL,
    auth_token: 'dev-token-cand_01_aarav',
  };
}

async function fetchHealth(): Promise<HealthCheckResult> {
  const req: CheckHealthRequest = { type: 'HIRELOOP_CHECK_HEALTH' };
  const res = (await browser.runtime.sendMessage(req)) as
    | CheckHealthResponse
    | undefined;
  return res?.health ?? { reachable: false, error: 'Background unavailable' };
}

async function savePdfViaBackground(
  docType: DocumentType,
  fileName: string,
  bytes: Uint8Array,
): Promise<SaveDocumentResponse> {
  const req: SaveDocumentRequest = {
    type: 'HIRELOOP_SAVE_DOCUMENT',
    payload: {
      doc_type: docType,
      file_name: fileName,
      mime_type: 'application/pdf',
      base64_data: uint8ArrayToBase64(bytes),
    },
  };
  const res = (await browser.runtime.sendMessage(req)) as
    | SaveDocumentResponse
    | undefined;
  return (
    res ?? { ok: false, error: 'Background service worker did not respond' }
  );
}

function formatElapsedMs(ms: number): string {
  return ms < 1 ? '<1ms' : `${ms}ms`;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) {
    return `${bytes} B`;
  }
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function getDecisionBadge(decision: EvaluatedField['decision']): {
  label: string;
  className: string;
} {
  switch (decision) {
    case 'TIER_1_MATCH':
      return {
        label: 'TIER 1',
        className: 'border-hl-success/30 bg-hl-success/15 text-hl-success',
      };
    case 'GUARDRAIL_BLOCK':
      return {
        label: 'BLOCKED',
        className: 'border-amber-400/35 bg-amber-500/15 text-amber-300',
      };
    case 'FILE_UPLOAD':
      return {
        label: 'FILE',
        className: 'border-sky-400/35 bg-sky-500/15 text-sky-300',
      };
    case 'UNRESOLVED_BACKEND':
      return {
        label: 'BACKEND',
        className: 'border-white/15 bg-hl-badge text-hl-secondary',
      };
  }
}

export default function App() {
  const [profile, setProfile] = useState<CandidateLocalProfile | null>(null);
  const [workCount, setWorkCount] = useState(0);
  const [documents, setDocuments] = useState<StoredDocumentMeta[]>([]);
  const [queuedBatches, setQueuedBatches] = useState<QueuedEditBatch[]>([]);
  const [apiConfig, setApiConfig] = useState<ApiConfig>({
    base_url: DEFAULT_API_BASE_URL,
    auth_token: 'dev-token-cand_01_aarav',
  });
  const [configDraft, setConfigDraft] = useState<ApiConfig>({
    base_url: DEFAULT_API_BASE_URL,
    auth_token: 'dev-token-cand_01_aarav',
  });
  const [showConfig, setShowConfig] = useState(false);
  const [health, setHealth] = useState<HealthCheckResult | null>(null);
  const [isCheckingHealth, setIsCheckingHealth] = useState(false);
  const [simulateGhostOnLocalhost, setSimulateGhostOnLocalhost] =
    useState(false);
  const [busyAction, setBusyAction] = useState<
    | 'autofill'
    | 'scan'
    | 'clear'
    | 'synthetic'
    | 'upload'
    | 'sync-profile'
    | 'save-config'
    | 'flush-queue'
    | null
  >(null);
  const [autoFillSummary, setAutoFillSummary] =
    useState<AutoFillSummary | null>(null);
  const [pipelineResult, setPipelineResult] =
    useState<Tier1PipelineResult | null>(null);
  const [noticeMessage, setNoticeMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const resumeInputRef = useRef<HTMLInputElement | null>(null);
  const coverLetterInputRef = useRef<HTMLInputElement | null>(null);

  async function refreshHealthStatus() {
    setIsCheckingHealth(true);
    try {
      const result = await fetchHealth();
      setHealth(result);
    } finally {
      setIsCheckingHealth(false);
    }
  }

  useEffect(() => {
    let active = true;

    void Promise.all([
      browser.storage.local.get([
        STORAGE_KEY_PROFILE,
        STORAGE_KEY_WORK_EXPERIENCES,
      ]),
      fetchDocumentMetaList(),
      fetchQueuedEdits(),
      fetchApiConfig(),
      fetchHealth(),
    ]).then(([stored, docs, batches, cfg, healthRes]) => {
      if (!active) return;
      const rawProfile = stored[STORAGE_KEY_PROFILE];
      const rawWork = stored[STORAGE_KEY_WORK_EXPERIENCES];
      setProfile(isCandidateLocalProfile(rawProfile) ? rawProfile : null);
      setWorkCount(Array.isArray(rawWork) ? rawWork.length : 0);
      setDocuments(docs);
      setQueuedBatches(batches);
      setApiConfig(cfg);
      setConfigDraft(cfg);
      setHealth(healthRes);
    });

    return () => {
      active = false;
    };
  }, []);

  async function handleSaveApiConfig() {
    setBusyAction('save-config');
    setErrorMessage(null);
    setNoticeMessage(null);

    try {
      const req: SaveApiConfigRequest = {
        type: 'HIRELOOP_SAVE_API_CONFIG',
        config: configDraft,
      };
      const res = (await browser.runtime.sendMessage(req)) as
        | SaveApiConfigResponse
        | undefined;
      if (!res || !res.ok) {
        setErrorMessage(res?.error || 'Failed to save API configuration');
        return;
      }

      setApiConfig(res.config);
      setConfigDraft(res.config);
      setShowConfig(false);
      setNoticeMessage('API settings saved');
      await refreshHealthStatus();
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : 'Failed to save API settings',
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
      const req: ApiSyncProfileRequest = { type: 'HIRELOOP_API_SYNC_PROFILE' };
      const res = (await browser.runtime.sendMessage(req)) as
        | ApiSyncProfileResponse
        | undefined;
      if (!res || !res.ok) {
        setErrorMessage(res?.error || 'Failed to sync profile from backend');
        return;
      }

      setProfile(res.profile);
      setWorkCount(res.work_experiences_count);
      setNoticeMessage(`Synced ${res.profile.full_name} from backend`);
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

      const clearReq: ClearDocumentsRequest = {
        type: 'HIRELOOP_CLEAR_DOCUMENTS',
      };
      await (browser.runtime.sendMessage(
        clearReq,
      ) as Promise<ClearDocumentsResponse>);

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

  async function handleManualPdfUpload(
    docType: DocumentType,
    event: ChangeEvent<HTMLInputElement>,
  ) {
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
        const uploadReq: ApiUploadResumeRequest = {
          type: 'HIRELOOP_API_UPLOAD_RESUME',
          doc_type: docType,
          file_name: file.name,
          base64_data: uint8ArrayToBase64(bytes),
        };
        const backendRes = (await browser.runtime.sendMessage(uploadReq)) as
          | ApiUploadResumeResponse
          | undefined;

        if (backendRes && backendRes.ok) {
          if (backendRes.profile_synced) {
            const stored = await browser.storage.local.get([
              STORAGE_KEY_PROFILE,
              STORAGE_KEY_WORK_EXPERIENCES,
            ]);
            const rawProfile = stored[STORAGE_KEY_PROFILE];
            const rawWork = stored[STORAGE_KEY_WORK_EXPERIENCES];
            if (isCandidateLocalProfile(rawProfile)) {
              setProfile(rawProfile);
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
      const req: FlushQueuedEditsRequest = {
        type: 'HIRELOOP_FLUSH_QUEUED_EDITS',
      };
      const res = (await browser.runtime.sendMessage(req)) as
        | FlushQueuedEditsResponse
        | undefined;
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
      const req: ClearQueuedEditsRequest = {
        type: 'HIRELOOP_CLEAR_QUEUED_EDITS',
      };
      await (browser.runtime.sendMessage(
        req,
      ) as Promise<ClearQueuedEditsResponse>);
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
      const tabId = await getSupportedActiveTabId();
      if (tabId === null) {
        setAutoFillSummary(null);
        setPipelineResult(null);
        setErrorMessage(UNSUPPORTED_PAGE_HINT);
        return;
      }

      const payload: AutoFillRequest = {
        type: 'HIRELOOP_AUTO_FILL',
        simulateGhostOnLocalhost,
      };
      const response = await sendTabMessage<AutoFillRequest, AutoFillResponse>(
        tabId,
        payload,
      );

      if (!response.ok) {
        setAutoFillSummary(null);
        setPipelineResult(null);
        setErrorMessage(response.error || UNSUPPORTED_PAGE_HINT);
        return;
      }

      setAutoFillSummary(response.summary);
      setPipelineResult(response.pipeline);
      setQueuedBatches(await fetchQueuedEdits());
    } catch {
      setAutoFillSummary(null);
      setPipelineResult(null);
      setErrorMessage(UNSUPPORTED_PAGE_HINT);
    } finally {
      setBusyAction(null);
    }
  }

  async function handleScanOnly() {
    setBusyAction('scan');
    setErrorMessage(null);
    setNoticeMessage(null);

    try {
      const tabId = await getSupportedActiveTabId();
      if (tabId === null) {
        setPipelineResult(null);
        setAutoFillSummary(null);
        setErrorMessage(UNSUPPORTED_PAGE_HINT);
        return;
      }

      const payload: RunTier1Request = { type: 'HIRELOOP_SCAN_AND_TIER1' };
      const response = await sendTabMessage<RunTier1Request, RunTier1Response>(
        tabId,
        payload,
      );

      if (!response.ok) {
        setPipelineResult(null);
        setAutoFillSummary(null);
        setErrorMessage(response.error || UNSUPPORTED_PAGE_HINT);
        return;
      }

      setAutoFillSummary(null);
      setPipelineResult(response.result);
    } catch {
      setPipelineResult(null);
      setAutoFillSummary(null);
      setErrorMessage(UNSUPPORTED_PAGE_HINT);
    } finally {
      setBusyAction(null);
    }
  }

  async function handleClearHighlights() {
    setBusyAction('clear');
    setErrorMessage(null);
    setNoticeMessage(null);

    try {
      const tabId = await getSupportedActiveTabId();
      if (tabId === null) {
        setErrorMessage(UNSUPPORTED_PAGE_HINT);
        return;
      }

      const payload: ClearHighlightsRequest = {
        type: 'HIRELOOP_CLEAR_HIGHLIGHTS',
      };
      await sendTabMessage<ClearHighlightsRequest, ClearHighlightsResponse>(
        tabId,
        payload,
      );
      setAutoFillSummary(null);
    } catch {
      setErrorMessage(UNSUPPORTED_PAGE_HINT);
    } finally {
      setBusyAction(null);
    }
  }

  const isBusy = busyAction !== null;
  const resumeDoc = documents.find((d) => d.doc_type === 'resume') ?? null;
  const coverLetterDoc =
    documents.find((d) => d.doc_type === 'cover_letter') ?? null;
  const queuedEditsFlat = queuedBatches.flatMap((batch) =>
    batch.edits.map((edit) => ({
      portal_domain: batch.portal_domain,
      edit,
    })),
  );
  const backendTokens =
    autoFillSummary?.backend_estimated_tokens ??
    pipelineResult?.backend_estimated_tokens ??
    null;
  const isBackendWithinBudget = backendTokens !== null && backendTokens <= 400;

  return (
    <main className="w-[340px] bg-hl-canvas p-3.5 text-white">
      <section className="rounded-2xl border border-white/10 bg-hl-surface p-3.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.06),inset_0_-1px_0_rgba(0,0,0,0.4)]">
        <header className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <span
              aria-hidden="true"
              className="flex h-7 w-7 items-center justify-center rounded-lg border border-white/10 bg-hl-recessed"
            >
              <span className="h-2.5 w-2.5 rotate-45 rounded-[2px] bg-hl-coral" />
            </span>
            <div>
              <h1 className="text-sm font-medium tracking-tight text-white">
                HireLoop AI
              </h1>
              <p className="text-[11px] text-hl-muted">
                Career Page Auto-Fill Assistant
              </p>
            </div>
          </div>

          <span className="rounded-md border border-white/10 bg-hl-badge px-2 py-0.5 font-mono text-[11px] text-hl-secondary">
            v0.1.0
          </span>
        </header>

        {/* Backend Status & API Config Card */}
        <div className="mt-3 rounded-lg border border-hl-border/80 bg-hl-recessed p-2.5">
          <div className="flex items-center justify-between gap-1.5">
            <div className="flex min-w-0 items-center gap-1.5">
              {health?.reachable ? (
                <>
                  <span
                    aria-hidden="true"
                    className="h-2 w-2 shrink-0 rounded-full bg-hl-success"
                  />
                  <span className="truncate text-[11px] font-medium text-hl-success">
                    Backend Online
                    {health.llm_provider ? ` · ${health.llm_provider}` : ''}
                  </span>
                </>
              ) : (
                <>
                  <span
                    aria-hidden="true"
                    className="h-2 w-2 shrink-0 rounded-full bg-amber-400/80"
                  />
                  <span className="truncate text-[11px] font-medium text-amber-300/90">
                    Offline · Local Tier 1 Mode
                  </span>
                </>
              )}
            </div>

            <div className="flex shrink-0 items-center gap-1">
              <button
                type="button"
                onClick={() => void refreshHealthStatus()}
                disabled={isCheckingHealth}
                title="Refresh backend health"
                aria-label="Refresh backend health"
                className="cursor-pointer rounded border border-hl-border bg-hl-badge p-1 text-hl-secondary hover:border-white/25 hover:text-white disabled:opacity-50"
              >
                <RefreshCw
                  className={`h-2.5 w-2.5 ${isCheckingHealth ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
              </button>
              <button
                type="button"
                onClick={() => setShowConfig((prev) => !prev)}
                className="flex cursor-pointer items-center gap-1 rounded border border-hl-border bg-hl-badge px-1.5 py-0.5 text-[10px] text-hl-secondary hover:border-white/25 hover:text-white"
              >
                <Settings2 className="h-2.5 w-2.5" aria-hidden="true" />
                <span>Config</span>
              </button>
            </div>
          </div>

          <div className="mt-1.5 flex items-center justify-between gap-1.5">
            <span
              title={apiConfig.base_url}
              className="truncate font-mono text-[10px] text-hl-muted"
            >
              {apiConfig.base_url}
            </span>
            <button
              type="button"
              onClick={handleSyncProfileFromBackend}
              disabled={isBusy || !health?.reachable}
              className="flex shrink-0 cursor-pointer items-center gap-1 rounded border border-hl-border bg-hl-badge px-1.5 py-0.5 text-[10px] text-hl-secondary hover:border-white/25 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
            >
              {health?.reachable ? (
                <Cloud className="h-2.5 w-2.5 text-hl-success" aria-hidden="true" />
              ) : (
                <CloudOff className="h-2.5 w-2.5" aria-hidden="true" />
              )}
              <span>
                {busyAction === 'sync-profile' ? 'Syncing...' : 'Sync Profile'}
              </span>
            </button>
          </div>

          {showConfig && (
            <div className="mt-2 space-y-1.5 border-t border-white/10 pt-2">
              <div>
                <label
                  htmlFor="hl-api-url"
                  className="block text-[9.5px] tracking-wider text-hl-muted uppercase"
                >
                  API Base URL
                </label>
                <input
                  id="hl-api-url"
                  type="text"
                  value={configDraft.base_url}
                  onChange={(e) =>
                    setConfigDraft((prev) => ({
                      ...prev,
                      base_url: e.target.value,
                    }))
                  }
                  placeholder="http://127.0.0.1:8000"
                  className="mt-0.5 w-full rounded border border-hl-border bg-hl-canvas px-2 py-1 font-mono text-[11px] text-white outline-none focus:border-white/40"
                />
              </div>

              <div>
                <label
                  htmlFor="hl-auth-token"
                  className="block text-[9.5px] tracking-wider text-hl-muted uppercase"
                >
                  Dev Bearer Token
                </label>
                <input
                  id="hl-auth-token"
                  type="password"
                  value={configDraft.auth_token}
                  onChange={(e) =>
                    setConfigDraft((prev) => ({
                      ...prev,
                      auth_token: e.target.value,
                    }))
                  }
                  placeholder="dev-token-cand_01_aarav"
                  className="mt-0.5 w-full rounded border border-hl-border bg-hl-canvas px-2 py-1 font-mono text-[11px] text-white outline-none focus:border-white/40"
                />
              </div>

              <button
                type="button"
                onClick={handleSaveApiConfig}
                disabled={isBusy}
                className="w-full cursor-pointer rounded bg-[#e6e6e6] px-2 py-1 text-[10.5px] font-medium text-[#1b1c1e] hover:bg-white disabled:opacity-50"
              >
                {busyAction === 'save-config' ? 'Saving...' : 'Save API Config'}
              </button>
            </div>
          )}
        </div>

        {/* Candidate Profile (Local) bar */}
        <div className="mt-2 rounded-lg border border-hl-border/80 bg-hl-recessed p-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-medium tracking-wider text-hl-muted uppercase">
              Candidate Profile (Local)
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={handleLoadSyntheticProfile}
                disabled={isBusy}
                className="cursor-pointer rounded-md border border-white/15 bg-hl-badge px-2 py-0.5 text-[10px] font-medium text-white transition hover:border-white/30 hover:bg-white/10 disabled:opacity-50"
              >
                {busyAction === 'synthetic' ? 'Loading...' : 'Load Synthetic'}
              </button>
              <button
                type="button"
                onClick={handleClearAllLocalData}
                disabled={isBusy || (!profile && documents.length === 0)}
                aria-label="Clear local profile and documents"
                className="flex cursor-pointer items-center gap-1 rounded-md border border-hl-border px-1.5 py-0.5 text-[10px] font-medium text-hl-secondary transition hover:border-white/25 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Trash2 className="h-2.5 w-2.5" aria-hidden="true" />
                <span>Clear</span>
              </button>
            </div>
          </div>

          <div className="mt-1.5 flex items-center justify-between gap-1.5 text-xs">
            <div className="flex min-w-0 items-center gap-1.5">
              {profile ? (
                <>
                  <UserCheck
                    className="h-3.5 w-3.5 shrink-0 text-hl-success"
                    aria-hidden="true"
                  />
                  <span className="truncate font-medium text-white">
                    {profile.full_name} (Synthetic)
                  </span>
                </>
              ) : (
                <>
                  <UserX
                    className="h-3.5 w-3.5 shrink-0 text-hl-muted"
                    aria-hidden="true"
                  />
                  <span className="text-hl-muted">No profile loaded</span>
                </>
              )}
            </div>
            {workCount > 0 && (
              <span className="shrink-0 rounded bg-white/5 px-1.5 py-0.5 font-mono text-[9.5px] text-hl-secondary">
                {workCount} roles
              </span>
            )}
          </div>
        </div>

        {/* Documents (IndexedDB) row */}
        <div className="mt-2 rounded-lg border border-hl-border/80 bg-hl-recessed p-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-1 text-[10px] font-medium tracking-wider text-hl-muted uppercase">
              <FileText
                className="h-3 w-3 text-hl-secondary"
                aria-hidden="true"
              />
              Documents (IndexedDB)
            </span>
          </div>

          <input
            ref={resumeInputRef}
            type="file"
            accept=".pdf,application/pdf"
            className="hidden"
            onChange={(e) => void handleManualPdfUpload('resume', e)}
          />
          <input
            ref={coverLetterInputRef}
            type="file"
            accept=".pdf,application/pdf"
            className="hidden"
            onChange={(e) => void handleManualPdfUpload('cover_letter', e)}
          />

          <div className="mt-1.5 space-y-1.5">
            <div className="flex items-center justify-between gap-1.5 text-[11px]">
              <div className="min-w-0 flex-1">
                <span className="text-hl-muted">Resume: </span>
                {resumeDoc ? (
                  <span
                    title={resumeDoc.file_name}
                    className="font-mono text-[10.5px] text-hl-success"
                  >
                    {resumeDoc.file_name} ({formatBytes(resumeDoc.size_bytes)})
                  </span>
                ) : (
                  <span className="text-hl-muted">None</span>
                )}
              </div>
              <button
                type="button"
                onClick={() => resumeInputRef.current?.click()}
                disabled={isBusy}
                className="flex shrink-0 cursor-pointer items-center gap-1 rounded border border-hl-border bg-hl-badge px-1.5 py-0.5 text-[10px] text-hl-secondary hover:border-white/25 hover:text-white disabled:opacity-40"
              >
                <Upload className="h-2.5 w-2.5" aria-hidden="true" />
                <span>PDF</span>
              </button>
            </div>

            <div className="flex items-center justify-between gap-1.5 text-[11px]">
              <div className="min-w-0 flex-1">
                <span className="text-hl-muted">Cover: </span>
                {coverLetterDoc ? (
                  <span
                    title={coverLetterDoc.file_name}
                    className="font-mono text-[10.5px] text-hl-success"
                  >
                    {coverLetterDoc.file_name} (
                    {formatBytes(coverLetterDoc.size_bytes)})
                  </span>
                ) : (
                  <span className="text-hl-muted">None</span>
                )}
              </div>
              <button
                type="button"
                onClick={() => coverLetterInputRef.current?.click()}
                disabled={isBusy}
                className="flex shrink-0 cursor-pointer items-center gap-1 rounded border border-hl-border bg-hl-badge px-1.5 py-0.5 text-[10px] text-hl-secondary hover:border-white/25 hover:text-white disabled:opacity-40"
              >
                <Upload className="h-2.5 w-2.5" aria-hidden="true" />
                <span>PDF</span>
              </button>
            </div>
          </div>
        </div>

        {/* Self-Learning Queue Box (shown whenever queued edits exist) */}
        {queuedEditsFlat.length > 0 && (
          <div className="mt-2 rounded-lg border border-emerald-400/30 bg-emerald-500/10 p-2.5">
            <div className="flex items-center justify-between gap-1.5">
              <span className="flex items-center gap-1 text-[10px] font-medium tracking-wider text-emerald-300 uppercase">
                <Brain className="h-3 w-3" aria-hidden="true" />
                Self-Learning Queue ({queuedEditsFlat.length})
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={handleFlushQueue}
                  disabled={isBusy}
                  className="cursor-pointer rounded border border-emerald-400/40 bg-emerald-600/30 px-1.5 py-0.5 text-[10px] font-medium text-emerald-100 hover:bg-emerald-600/50 disabled:opacity-50"
                >
                  {busyAction === 'flush-queue' ? 'Syncing...' : 'Sync Queue'}
                </button>
                <button
                  type="button"
                  onClick={handleClearQueue}
                  disabled={isBusy}
                  className="cursor-pointer rounded border border-white/15 bg-hl-recessed px-1.5 py-0.5 text-[10px] text-hl-secondary hover:text-white disabled:opacity-50"
                >
                  Clear Queue
                </button>
              </div>
            </div>

            <div className="mt-1.5 max-h-24 space-y-1 overflow-y-auto pr-0.5">
              {queuedEditsFlat.map((entry, idx) => (
                <div
                  key={`${entry.portal_domain}-${entry.edit.label_text}-${idx}`}
                  className="truncate rounded bg-hl-canvas/70 px-2 py-1 font-mono text-[10px] text-emerald-100/90"
                  title={`${entry.edit.label_text} -> ${entry.edit.final_user_value}`}
                >
                  {entry.edit.label_text} -&gt; {entry.edit.final_user_value}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Action buttons */}
        <div className="mt-3 flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleAutoFillPage}
            disabled={isBusy}
            className="flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-[#e6e6e6] px-3 py-2 text-xs font-medium text-[#1b1c1e] transition hover:bg-white disabled:cursor-wait disabled:opacity-70"
          >
            {busyAction === 'autofill' ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>
              {busyAction === 'autofill' ? 'Filling...' : 'Auto-Fill Page'}
            </span>
          </button>

          <button
            type="button"
            onClick={handleClearHighlights}
            disabled={isBusy}
            className="flex cursor-pointer items-center justify-center gap-1 rounded-lg border border-hl-border bg-hl-recessed px-2.5 py-2 text-xs font-medium text-hl-secondary transition hover:border-white/25 hover:text-white disabled:opacity-50"
          >
            <Eraser className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Clear</span>
          </button>
        </div>

        <div className="mt-2 flex items-center justify-between gap-2">
          <label className="flex cursor-pointer items-center gap-1.5 text-[10.5px] text-hl-secondary select-none">
            <input
              type="checkbox"
              checked={simulateGhostOnLocalhost}
              onChange={(event) =>
                setSimulateGhostOnLocalhost(event.target.checked)
              }
              className="h-3 w-3 rounded border-hl-border bg-hl-recessed accent-indigo-500"
            />
            <span>Preview Ghost-Text (Localhost Mock Only)</span>
          </label>
        </div>

        <button
          type="button"
          onClick={handleScanOnly}
          disabled={isBusy}
          className="mt-2 flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-hl-border/80 bg-hl-recessed px-2.5 py-1.5 text-[11px] font-medium text-hl-secondary transition hover:border-white/25 hover:text-white disabled:opacity-50"
        >
          {busyAction === 'scan' ? (
            <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
          ) : (
            <ScanSearch className="h-3 w-3" aria-hidden="true" />
          )}
          <span>{busyAction === 'scan' ? 'Scanning...' : 'Scan Only'}</span>
        </button>

        {noticeMessage && (
          <div className="mt-2.5 rounded-lg border border-hl-success/30 bg-hl-success/10 px-2.5 py-1.5 text-[11px] text-hl-success">
            {noticeMessage}
          </div>
        )}

        {errorMessage && (
          <div
            role="alert"
            className="mt-2.5 flex items-start gap-2 rounded-lg border border-amber-400/30 bg-amber-500/10 p-2.5 text-[11px] leading-relaxed text-amber-200"
          >
            <AlertTriangle
              className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400"
              aria-hidden="true"
            />
            <span>{errorMessage}</span>
          </div>
        )}

        {/* Auto-Fill summary */}
        {autoFillSummary && (
          <div className="mt-3 space-y-1.5">
            <div className="grid grid-cols-2 gap-1.5">
              <div className="rounded-lg border border-hl-success/30 bg-hl-success/10 px-2.5 py-1.5">
                <div className="flex items-center justify-between gap-1">
                  <span className="flex items-center gap-1 text-[10px] font-medium text-hl-success uppercase">
                    <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                    Green Filled
                  </span>
                  <span className="font-mono text-[10px] text-hl-success/90">
                    {formatElapsedMs(autoFillSummary.tier1_elapsed_ms)}
                  </span>
                </div>
                <span className="mt-0.5 block font-mono text-sm font-semibold text-hl-success">
                  {autoFillSummary.auto_filled_count}
                </span>
              </div>

              <div className="rounded-lg border border-indigo-400/35 bg-indigo-500/15 px-2.5 py-1.5">
                <span className="flex items-center gap-1 text-[10px] font-medium text-indigo-300 uppercase">
                  <Ghost className="h-3 w-3" aria-hidden="true" />
                  Ghost Tab
                </span>
                <span className="mt-0.5 block font-mono text-sm font-semibold text-indigo-200">
                  {autoFillSummary.ghost_text_count}
                </span>
              </div>

              <div className="rounded-lg border border-amber-400/30 bg-amber-500/10 px-2.5 py-1.5">
                <span className="flex items-center gap-1 text-[10px] font-medium text-amber-300 uppercase">
                  <ShieldAlert className="h-3 w-3" aria-hidden="true" />
                  Amber Manual
                </span>
                <span className="mt-0.5 block font-mono text-sm font-semibold text-amber-300">
                  {autoFillSummary.manual_amber_count}
                </span>
              </div>

              <div className="rounded-lg border border-sky-400/30 bg-sky-500/10 px-2.5 py-1.5">
                <div className="flex items-center justify-between gap-1">
                  <span className="flex items-center gap-1 text-[10px] font-medium text-sky-300 uppercase">
                    <FileCheck2 className="h-3 w-3" aria-hidden="true" />
                    Files Attached
                  </span>
                  {autoFillSummary.file_pending_count > 0 && (
                    <span className="font-mono text-[9.5px] text-amber-300">
                      +{autoFillSummary.file_pending_count} pending
                    </span>
                  )}
                </div>
                <span className="mt-0.5 block font-mono text-sm font-semibold text-sky-200">
                  {autoFillSummary.files_attached_count}
                </span>
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 rounded-lg border border-emerald-400/25 bg-emerald-500/10 px-2.5 py-1.5">
              <span className="flex items-center gap-1.5 text-[10px] font-medium text-emerald-300 uppercase">
                <Layers className="h-3 w-3" aria-hidden="true" />
                Repeaters: {autoFillSummary.repeaters_filled_count}
              </span>
              <span className="font-mono text-[10px] text-hl-secondary">
                API: {autoFillSummary.backend_status}
                {autoFillSummary.backend_mapped_count > 0
                  ? ` (${autoFillSummary.backend_mapped_count})`
                  : ''}
              </span>
            </div>
          </div>
        )}

        {/* Scan-only summary */}
        {!autoFillSummary && pipelineResult && (
          <div className="mt-3 grid grid-cols-2 gap-1.5">
            <div className="rounded-lg border border-hl-success/30 bg-hl-success/10 px-2.5 py-2">
              <div className="flex items-center justify-between gap-1">
                <span className="flex items-center gap-1 text-[10px] font-medium text-hl-success uppercase">
                  <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                  Tier 1
                </span>
                <span className="font-mono text-[10px] text-hl-success/90">
                  {formatElapsedMs(pipelineResult.tier1_elapsed_ms)}
                </span>
              </div>
              <span className="mt-0.5 block font-mono text-sm font-semibold text-hl-success">
                {pipelineResult.tier1_matched_count}
                <span className="text-[11px] font-normal text-hl-success/75">
                  /{pipelineResult.total_fields}
                </span>
              </span>
            </div>

            <div className="rounded-lg border border-amber-400/30 bg-amber-500/10 px-2.5 py-2">
              <span className="flex items-center gap-1 text-[10px] font-medium text-amber-300 uppercase">
                <ShieldAlert className="h-3 w-3" aria-hidden="true" />
                Blocked
              </span>
              <span className="mt-0.5 block font-mono text-sm font-semibold text-amber-300">
                {pipelineResult.guardrail_blocked_count}
              </span>
            </div>

            <div className="rounded-lg border border-sky-400/30 bg-sky-500/10 px-2.5 py-2">
              <span className="flex items-center gap-1 text-[10px] font-medium text-sky-300 uppercase">
                <FileUp className="h-3 w-3" aria-hidden="true" />
                Files
              </span>
              <span className="mt-0.5 block font-mono text-sm font-semibold text-sky-300">
                {pipelineResult.file_upload_count}
              </span>
            </div>

            <div className="rounded-lg border border-hl-border/80 bg-hl-recessed px-2.5 py-2">
              <div className="flex items-center justify-between gap-1">
                <span className="flex items-center gap-1 text-[10px] font-medium text-hl-secondary uppercase">
                  <Cpu className="h-3 w-3" aria-hidden="true" />
                  Backend
                </span>
                <span
                  className={`rounded px-1 py-0.5 font-mono text-[9px] font-medium ${
                    isBackendWithinBudget
                      ? 'bg-hl-success/15 text-hl-success'
                      : 'bg-amber-500/15 text-amber-300'
                  }`}
                >
                  ~{pipelineResult.backend_estimated_tokens} tok
                </span>
              </div>
              <span className="mt-0.5 block font-mono text-sm font-semibold text-white">
                {pipelineResult.unresolved_count}
              </span>
            </div>
          </div>
        )}

        {pipelineResult && (
          <div className="mt-2.5 space-y-2">
            <div className="flex items-center justify-between px-0.5 font-mono text-[10px] text-hl-muted">
              <span>{pipelineResult.portal_domain}</span>
              <span className="flex items-center gap-1.5">
                {backendTokens !== null && (
                  <span
                    className={`rounded px-1 py-0.5 ${
                      isBackendWithinBudget
                        ? 'bg-hl-success/15 text-hl-success'
                        : 'bg-amber-500/15 text-amber-300'
                    }`}
                  >
                    ~{backendTokens} tok
                  </span>
                )}
                <span>
                  H:{pipelineResult.skipped_hidden_count} S:
                  {pipelineResult.skipped_sensitive_count}
                </span>
              </span>
            </div>

            {pipelineResult.evaluated_fields.length === 0 ? (
              <p className="rounded-lg border border-hl-border/70 bg-hl-recessed p-3 text-center text-xs text-hl-muted">
                No visible form fields detected on this page.
              </p>
            ) : (
              <div className="max-h-44 space-y-1.5 overflow-y-auto pr-0.5">
                {pipelineResult.evaluated_fields.map((item) => {
                  const badge = getDecisionBadge(item.decision);
                  return (
                    <article
                      key={item.field.field_uid}
                      className="rounded-lg border border-hl-border/80 bg-hl-recessed p-2"
                    >
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="font-mono text-[10px] text-hl-muted">
                          {item.field.field_uid} · {item.field.field_type}
                        </span>
                        <span
                          className={`rounded border px-1.5 py-0.5 font-mono text-[9px] font-medium ${badge.className}`}
                        >
                          {badge.label}
                        </span>
                      </div>

                      <p
                        title={item.field.label_text}
                        className="mt-1 line-clamp-2 text-xs leading-snug text-white/95"
                      >
                        {item.field.label_text}
                      </p>

                      {item.decision === 'TIER_1_MATCH' &&
                        item.proposed_value && (
                          <p
                            title={item.proposed_value}
                            className="mt-1 truncate font-mono text-[11px] text-hl-success"
                          >
                            -&gt; {item.proposed_value}
                          </p>
                        )}

                      {item.decision === 'GUARDRAIL_BLOCK' && item.reason && (
                        <p className="mt-1 truncate text-[10px] text-amber-300/90">
                          {item.reason}
                        </p>
                      )}
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </section>
    </main>
  );
}
