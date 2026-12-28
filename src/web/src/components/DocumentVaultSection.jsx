import {
  AlertCircle,
  Check,
  CheckCircle2,
  ChevronDown,
  Copy,
  Download,
  FileText,
  FolderLock,
  KeyRound,
  Link2,
  Loader2,
  Lock,
  Pencil,
  Puzzle,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Unlink,
  UploadCloud,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';

import { useAuth } from '../context/useAuth.js';
import {
  confirmMockExtensionLink,
  deleteDocument,
  deleteFact,
  getDocumentFacts,
  getExtensionLinkStatus,
  listApprovedFacts,
  listDocuments,
  reExtractDocumentFacts,
  reviewDocumentFacts,
  revokeExtensionLink,
  startExtensionLink,
  uploadDocument,
  validateDocumentFile,
} from '../services/apiAdapter.js';
import {
  detectExtension,
  sendLinkCodeToExtension,
  syncVaultToExtension,
  unlinkExtensionViaBridge,
} from '../services/extensionBridge.js';

const CATEGORY_OPTIONS = [
  { value: 'resume', label: 'Resume' },
  { value: 'cover_letter', label: 'Cover Letter' },
  { value: 'personal_record', label: 'Personal Record' },
  { value: 'academic', label: 'Academic' },
  { value: 'other', label: 'Other' },
];

const CATEGORY_LABEL_MAP = {
  resume: 'Resume',
  cover_letter: 'Cover Letter',
  personal_record: 'Personal Record',
  academic: 'Academic',
  other: 'Other',
};

const FACT_STATUS_LABEL_MAP = {
  approved: 'Approved',
  pending_review: 'Pending Review',
  rejected: 'Rejected',
};

function getFactStatusTagClass(status) {
  if (status === 'approved') {
    return 'hl-meta-tag hl-meta-tag-green uppercase';
  }
  if (status === 'pending_review') {
    return 'hl-meta-tag hl-meta-tag-amber uppercase';
  }
  return 'hl-meta-tag uppercase text-[#797776]';
}

function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) {
    return '0 B';
  }
  if (bytes < 1024) {
    return `${bytes} B`;
  }
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

async function copyTextToClipboard(text) {
  try {
    if (
      navigator.clipboard &&
      typeof navigator.clipboard.writeText === 'function'
    ) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below
  }
  try {
    const el = document.createElement('textarea');
    el.value = text;
    el.setAttribute('readonly', 'true');
    el.style.position = 'fixed';
    el.style.top = '-9999px';
    document.body.appendChild(el);
    el.select();
    const ok = document.execCommand('copy');
    el.remove();
    return ok;
  } catch {
    return false;
  }
}

export default function DocumentVaultSection({ onOpenExtension } = {}) {
  const { isAuthenticated, accessToken, apiMode, apiBaseUrl, openAuth } =
    useAuth();

  const [extensionState, setExtensionState] = useState({
    checked: false,
    installed: false,
    version: null,
    linked: false,
    linkedAt: null,
    apiMode: null,
  });
  const [linkStatus, setLinkStatus] = useState({
    linked: false,
    linked_at: null,
    extension_version: null,
  });

  const [isCheckingExt, setIsCheckingExt] = useState(false);
  const [isLinking, setIsLinking] = useState(false);
  const [showManualFallback, setShowManualFallback] = useState(false);
  const [manualLinkCode, setManualLinkCode] = useState('');
  const [copiedManualCode, setCopiedManualCode] = useState(false);
  const [gateError, setGateError] = useState(null);

  // Unlocked Vault state
  const [documents, setDocuments] = useState([]);
  const [approvedFacts, setApprovedFacts] = useState([]);
  const [pendingFactsByDoc, setPendingFactsByDoc] = useState({});
  const [factDraftValues, setFactDraftValues] = useState({});
  const [inspectedDocId, setInspectedDocId] = useState(null);
  const [inspectedFacts, setInspectedFacts] = useState([]);
  const [confirmDeleteDocId, setConfirmDeleteDocId] = useState(null);

  // Upload form state
  const [selectedFile, setSelectedFile] = useState(null);
  const [docCategory, setDocCategory] = useState('personal_record');
  const [isDragging, setIsDragging] = useState(false);
  const [uploadError, setUploadError] = useState(null);
  const [vaultError, setVaultError] = useState(null);
  const [isUploading, setIsUploading] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [syncNotice, setSyncNotice] = useState(null);
  const [busyFactId, setBusyFactId] = useState(null);
  const [busyReExtractDocId, setBusyReExtractDocId] = useState(null);

  const fileInputRef = useRef(null);
  const factInputRefs = useRef({});
  const copyCodeTimerRef = useRef(null);

  useEffect(() => {
    return () => {
      if (copyCodeTimerRef.current !== null) {
        window.clearTimeout(copyCodeTimerRef.current);
      }
    };
  }, []);

  const isVaultUnlocked = Boolean(
    isAuthenticated && extensionState.installed && linkStatus.linked,
  );

  const refreshVaultData = useCallback(
    async (pushToExtension = false) => {
      if (!accessToken) {
        return null;
      }
      const [docsRes, factsRes] = await Promise.all([
        listDocuments(accessToken, { apiMode, apiBaseUrl }),
        listApprovedFacts(accessToken, { apiMode, apiBaseUrl }),
      ]);

      const nextDocs = Array.isArray(docsRes?.documents)
        ? docsRes.documents
        : [];
      const nextApproved = Array.isArray(factsRes?.facts) ? factsRes.facts : [];

      setDocuments(nextDocs);
      setApprovedFacts(nextApproved);

      const docsWithPending = nextDocs.filter(
        (doc) => doc.pending_facts_count > 0,
      );
      if (docsWithPending.length > 0) {
        const pendingEntries = await Promise.all(
          docsWithPending.map(async (doc) => {
            try {
              const res = await getDocumentFacts(accessToken, doc.document_id, {
                apiMode,
                apiBaseUrl,
              });
              const pendingOnly = (res?.facts || []).filter(
                (f) => f.approval_status === 'pending_review',
              );
              return [doc.document_id, pendingOnly];
            } catch {
              return [doc.document_id, []];
            }
          }),
        );
        const pendingMap = Object.fromEntries(
          pendingEntries.filter(([, list]) => list.length > 0),
        );
        setPendingFactsByDoc(pendingMap);
      } else {
        setPendingFactsByDoc({});
      }

      if (pushToExtension) {
        setIsSyncing(true);
        try {
          const syncRes = await syncVaultToExtension({
            documents: nextDocs,
            approvedFacts: nextApproved,
          });
          if (syncRes.ok) {
            setSyncNotice('Synced with HireLoop AI Extension');
          } else if (syncRes.error) {
            setSyncNotice(`Extension sync pending: ${syncRes.error}`);
          }
        } finally {
          setIsSyncing(false);
        }
      }

      return { documents: nextDocs, approvedFacts: nextApproved };
    },
    [accessToken, apiMode, apiBaseUrl],
  );

  useEffect(() => {
    if (!isAuthenticated || !accessToken) {
      return undefined;
    }

    let active = true;

    Promise.all([
      detectExtension(),
      getExtensionLinkStatus(accessToken, { apiMode, apiBaseUrl }).catch(
        () => ({ linked: false, linked_at: null, extension_version: null }),
      ),
    ]).then(([extRes, statusRes]) => {
      if (!active) {
        return;
      }

      let resolvedStatus = statusRes;
      if (
        apiMode === 'mock' &&
        extRes.installed &&
        extRes.linked &&
        !statusRes.linked
      ) {
        resolvedStatus = confirmMockExtensionLink(accessToken, {
          extensionVersion: extRes.version || '0.1.0',
          linkedAt: extRes.linkedAt,
        });
      }

      setExtensionState({ checked: true, ...extRes });
      setLinkStatus(resolvedStatus);

      if (extRes.installed && resolvedStatus.linked) {
        refreshVaultData(true).catch(() => {});
      }
    });

    return () => {
      active = false;
    };
  }, [isAuthenticated, accessToken, apiMode, apiBaseUrl, refreshVaultData]);

  async function handleRecheckExtension() {
    setIsCheckingExt(true);
    setGateError(null);
    try {
      const [extRes, statusRes] = await Promise.all([
        detectExtension(),
        accessToken
          ? getExtensionLinkStatus(accessToken, { apiMode, apiBaseUrl }).catch(
              () => ({
                linked: false,
                linked_at: null,
                extension_version: null,
              }),
            )
          : Promise.resolve({
              linked: false,
              linked_at: null,
              extension_version: null,
            }),
      ]);

      let resolvedStatus = statusRes;
      if (
        apiMode === 'mock' &&
        accessToken &&
        extRes.installed &&
        extRes.linked &&
        !statusRes.linked
      ) {
        resolvedStatus = confirmMockExtensionLink(accessToken, {
          extensionVersion: extRes.version || '0.1.0',
          linkedAt: extRes.linkedAt,
        });
      }

      setExtensionState({ checked: true, ...extRes });
      setLinkStatus(resolvedStatus);

      if (extRes.installed && resolvedStatus.linked) {
        await refreshVaultData(true);
      }
    } catch (error) {
      setGateError(
        error instanceof Error
          ? error.message
          : 'Could not verify extension connection.',
      );
    } finally {
      setIsCheckingExt(false);
    }
  }

  async function handleConnectAndVerifyExtension() {
    if (!accessToken) {
      return;
    }
    setIsLinking(true);
    setGateError(null);

    try {
      const startRes = await startExtensionLink(accessToken, {
        apiMode,
        apiBaseUrl,
      });
      const linkCode = startRes?.link_code;
      if (!linkCode) {
        throw new Error('Backend did not issue an extension link code.');
      }

      setManualLinkCode(linkCode);

      const bridgeRes = await sendLinkCodeToExtension(linkCode);
      if (!bridgeRes.ok || !bridgeRes.linked) {
        setShowManualFallback(true);
        throw new Error(
          bridgeRes.error ||
            'Automatic bridge handshake did not complete. Paste the manual link code in the extension Advanced Config.',
        );
      }

      if (apiMode === 'mock') {
        confirmMockExtensionLink(accessToken, {
          linkCode,
          extensionVersion: bridgeRes.extensionVersion || extensionState.version,
          linkedAt: bridgeRes.linkedAt,
        });
      }

      const verifiedStatus = await getExtensionLinkStatus(accessToken, {
        apiMode,
        apiBaseUrl,
      });
      if (!verifiedStatus.linked) {
        throw new Error(
          'Extension responded, but backend verification has not confirmed linked status yet.',
        );
      }

      setLinkStatus(verifiedStatus);
      setExtensionState((prev) => ({
        ...prev,
        installed: true,
        linked: true,
        linkedAt: verifiedStatus.linked_at,
        version: bridgeRes.extensionVersion || prev.version || '0.1.0',
      }));
      setManualLinkCode('');
      setShowManualFallback(false);

      await refreshVaultData(true);
    } catch (error) {
      setGateError(
        error instanceof Error
          ? error.message
          : 'Failed to link extension with your account.',
      );
    } finally {
      setIsLinking(false);
    }
  }

  async function handleGenerateManualCode() {
    if (!accessToken) {
      return;
    }
    setGateError(null);
    try {
      const startRes = await startExtensionLink(accessToken, {
        apiMode,
        apiBaseUrl,
      });
      setManualLinkCode(startRes.link_code);
      setShowManualFallback(true);
    } catch (error) {
      setGateError(
        error instanceof Error
          ? error.message
          : 'Could not generate a manual link code.',
      );
    }
  }

  async function handleDisconnectExtension() {
    if (!accessToken) {
      return;
    }
    setVaultError(null);
    setSyncNotice(null);
    try {
      await Promise.all([
        revokeExtensionLink(accessToken, { apiMode, apiBaseUrl }),
        unlinkExtensionViaBridge(),
      ]);
      setLinkStatus({ linked: false, linked_at: null, extension_version: null });
      setExtensionState((prev) => ({ ...prev, linked: false, linkedAt: null }));
      setDocuments([]);
      setApprovedFacts([]);
      setPendingFactsByDoc({});
      setInspectedDocId(null);
      setInspectedFacts([]);
    } catch (error) {
      setVaultError(
        error instanceof Error
          ? error.message
          : 'Could not disconnect extension cleanly.',
      );
    }
  }

  function handleSelectFile(file) {
    setUploadError(null);
    setVaultError(null);
    if (!file) {
      setSelectedFile(null);
      return;
    }
    const check = validateDocumentFile(file);
    if (!check.ok) {
      setSelectedFile(null);
      setUploadError(check.error);
      return;
    }
    setSelectedFile(file);
  }

  async function handleUploadDocument(event) {
    event.preventDefault();
    if (!accessToken || !selectedFile) {
      setUploadError('Choose a .pdf, .docx, or .txt file first.');
      return;
    }

    const check = validateDocumentFile(selectedFile);
    if (!check.ok) {
      setUploadError(check.error);
      return;
    }

    setIsUploading(true);
    setUploadError(null);
    setVaultError(null);

    try {
      const res = await uploadDocument(accessToken, selectedFile, docCategory, {
        apiMode,
        apiBaseUrl,
      });
      setSelectedFile(null);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }

      if (Array.isArray(res?.pending_facts) && res.pending_facts.length > 0) {
        setFactDraftValues((prev) => {
          const next = { ...prev };
          for (const fact of res.pending_facts) {
            next[fact.fact_id] = fact.fact_value;
          }
          return next;
        });
      }

      await refreshVaultData(true);
    } catch (error) {
      setUploadError(
        error instanceof Error ? error.message : 'Document upload failed.',
      );
    } finally {
      setIsUploading(false);
    }
  }

  async function handleReviewSingleFact(docId, fact, approvalStatus) {
    if (!accessToken) {
      return;
    }
    setBusyFactId(fact.fact_id);
    setVaultError(null);

    try {
      const editedValue = (
        factDraftValues[fact.fact_id] ?? fact.fact_value
      ).trim();

      await reviewDocumentFacts(
        accessToken,
        docId,
        [
          {
            fact_id: fact.fact_id,
            approval_status: approvalStatus,
            fact_value: editedValue || fact.fact_value,
          },
        ],
        { apiMode, apiBaseUrl },
      );

      if (inspectedDocId === docId) {
        const refreshedDocFacts = await getDocumentFacts(accessToken, docId, {
          apiMode,
          apiBaseUrl,
        });
        setInspectedFacts(refreshedDocFacts?.facts || []);
      }

      await refreshVaultData(true);
    } catch (error) {
      setVaultError(
        error instanceof Error ? error.message : 'Failed to save fact decision.',
      );
    } finally {
      setBusyFactId(null);
    }
  }

  function handleFocusFactEdit(factId) {
    const inputEl = factInputRefs.current[factId];
    if (inputEl) {
      inputEl.focus();
      inputEl.select?.();
    }
  }

  async function handleApproveAllPending() {
    if (!accessToken) {
      return;
    }
    const docEntries = Object.entries(pendingFactsByDoc).filter(
      ([, facts]) => facts.length > 0,
    );
    if (docEntries.length === 0) {
      return;
    }

    setBusyFactId('ALL');
    setVaultError(null);

    try {
      for (const [docId, facts] of docEntries) {
        const updates = facts.map((fact) => ({
          fact_id: fact.fact_id,
          approval_status: 'approved',
          fact_value:
            (factDraftValues[fact.fact_id] ?? fact.fact_value).trim() ||
            fact.fact_value,
        }));
        await reviewDocumentFacts(accessToken, docId, updates, {
          apiMode,
          apiBaseUrl,
        });
      }
      await refreshVaultData(true);
    } catch (error) {
      setVaultError(
        error instanceof Error
          ? error.message
          : 'Failed to approve pending facts.',
      );
    } finally {
      setBusyFactId(null);
    }
  }

  async function handleToggleInspectDocument(docId) {
    if (inspectedDocId === docId) {
      setInspectedDocId(null);
      setInspectedFacts([]);
      return;
    }
    if (!accessToken) {
      return;
    }
    try {
      const res = await getDocumentFacts(accessToken, docId, {
        apiMode,
        apiBaseUrl,
      });
      setInspectedDocId(docId);
      setInspectedFacts(res?.facts || []);
    } catch (error) {
      setVaultError(
        error instanceof Error ? error.message : 'Could not load document facts.',
      );
    }
  }

  async function handleReExtractDocument(docId) {
    if (!accessToken) {
      return;
    }
    setBusyReExtractDocId(docId);
    setVaultError(null);
    try {
      const res = await reExtractDocumentFacts(accessToken, docId, {
        apiMode,
        apiBaseUrl,
      });
      const newFacts = Array.isArray(res?.new_pending_facts)
        ? res.new_pending_facts
        : [];
      if (newFacts.length > 0) {
        setFactDraftValues((prev) => {
          const next = { ...prev };
          for (const fact of newFacts) {
            next[fact.fact_id] = fact.fact_value;
          }
          return next;
        });
      }
      if (inspectedDocId === docId) {
        const refreshedDocFacts = await getDocumentFacts(accessToken, docId, {
          apiMode,
          apiBaseUrl,
        });
        setInspectedFacts(refreshedDocFacts?.facts || []);
      }
      await refreshVaultData(true);
      setSyncNotice(
        newFacts.length > 0
          ? `Extracted ${newFacts.length} new fact(s) ready for your review`
          : 'Document re-scanned — all detectable facts are already captured',
      );
    } catch (error) {
      setVaultError(
        error instanceof Error
          ? error.message
          : 'Could not re-extract facts from this document.',
      );
    } finally {
      setBusyReExtractDocId(null);
    }
  }

  async function handleDeleteDocumentConfirmed(docId) {
    if (!accessToken) {
      return;
    }
    setVaultError(null);
    try {
      await deleteDocument(accessToken, docId, { apiMode, apiBaseUrl });
      if (inspectedDocId === docId) {
        setInspectedDocId(null);
        setInspectedFacts([]);
      }
      setConfirmDeleteDocId(null);
      await refreshVaultData(true);
    } catch (error) {
      setVaultError(
        error instanceof Error ? error.message : 'Failed to delete document.',
      );
    }
  }

  async function handleDeleteApprovedFact(factId) {
    if (!accessToken) {
      return;
    }
    setBusyFactId(factId);
    setVaultError(null);
    try {
      await deleteFact(accessToken, factId, { apiMode, apiBaseUrl });
      if (inspectedDocId) {
        const res = await getDocumentFacts(accessToken, inspectedDocId, {
          apiMode,
          apiBaseUrl,
        }).catch(() => ({ facts: [] }));
        setInspectedFacts(res?.facts || []);
      }
      await refreshVaultData(true);
    } catch (error) {
      setVaultError(
        error instanceof Error ? error.message : 'Failed to delete fact.',
      );
    } finally {
      setBusyFactId(null);
    }
  }

  const allPendingFacts = Object.entries(pendingFactsByDoc).flatMap(
    ([docId, list]) => list.map((fact) => ({ docId, fact })),
  );

  const isInitialProbeRunning = isAuthenticated && !extensionState.checked;

  const gateSteps = [
    {
      num: '1',
      label: 'Account',
      ok: isAuthenticated,
      checking: false,
    },
    {
      num: '2',
      label: 'Extension',
      ok: isAuthenticated && extensionState.installed,
      checking: isInitialProbeRunning || isCheckingExt,
    },
    {
      num: '3',
      label: 'Verified Link',
      ok: isVaultUnlocked,
      checking:
        isInitialProbeRunning || (extensionState.installed && isLinking),
    },
  ];

  return (
    <section
      id="documents"
      aria-labelledby="hl-vault-heading"
      className="mx-auto max-w-[1432px] scroll-mt-24 px-4 py-6 sm:px-10"
    >
      {/* Section Header + Zero-Shift 3-Gate Prerequisite Strip */}
      <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
        <div className="min-w-0">
          <span className="hl-meta-tag">PERSONAL DOCUMENT VAULT</span>
          <h2
            id="hl-vault-heading"
            className="mt-3 text-balance text-[32px] sm:text-[42px]"
          >
            Upload once. Review every fact.
          </h2>
          <p className="mt-2.5 max-w-[650px] font-mono text-[14.5px] leading-[1.52] text-[#4e4d4d]">
            Store resumes, cover letters, and personal records (such as
            parent&apos;s name or permanent address) in a private,
            extension-verified vault used strictly for per-user retrieval.
          </p>
        </div>

        {/* Calm, Zero-Shift 3-Step Prerequisite Rail */}
        <div
          aria-label="Vault unlock prerequisites"
          className="hl-portal-well inline-flex w-fit max-w-full flex-wrap items-center gap-1.5 p-1.5"
        >
          {gateSteps.map((step) => (
            <span
              key={step.num}
              className={`inline-flex items-center gap-1.5 rounded-[12px] border px-2.5 py-1.5 font-mono text-[11px] leading-none uppercase transition-colors duration-150 ${
                step.ok
                  ? 'border-[rgba(52,199,123,0.42)] bg-[#fcfbfa] text-[#125835] shadow-[inset_0_1px_0_rgba(255,255,255,0.9)]'
                  : 'border-transparent bg-transparent text-[#4e4d4d]'
              }`}
            >
              <span
                aria-hidden="true"
                className={`hl-tabular inline-flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-[5px] text-[10px] ${
                  step.ok
                    ? 'bg-[#a7fccd]/65 text-[#125835]'
                    : 'border border-[rgba(36,36,36,0.14)] bg-[#faf8f6] text-[#797776]'
                }`}
              >
                {step.ok ? (
                  <Check className="h-3 w-3" />
                ) : step.checking ? (
                  <Loader2 className="h-2.5 w-2.5 animate-spin text-[#2b59d1]" />
                ) : (
                  step.num
                )}
              </span>
              <span className="whitespace-nowrap">{step.label}</span>
            </span>
          ))}
        </div>
      </div>

      {/* GATE 1: ACCOUNT REQUIRED */}
      {!isAuthenticated && (
        <div className="hl-portal-surface mt-7 p-6 sm:p-9">
          <div className="flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex min-w-0 items-start gap-3.5 sm:gap-4">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[14px] border border-[rgba(43,89,209,0.22)] bg-[#cfdaf5]/55 text-[#1e429f] shadow-[inset_0_1px_0_rgba(255,255,255,0.8)]">
                <Lock className="h-5 w-5" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="hl-meta-tag hl-meta-tag-blue hl-tabular">
                    GATE 1 OF 3
                  </span>
                </div>
                <h3 className="mt-2 text-[22px] sm:text-[24px]">
                  Sign in to unlock your Personal Document Vault
                </h3>
                <p className="mt-2 max-w-[590px] font-mono text-[13.5px] leading-[1.52] text-[#4e4d4d]">
                  Document upload and fact management stay locked until you sign
                  in and verify your HireLoop AI Chrome Extension connection.
                  Files are used strictly for per-user information retrieval
                  &mdash; Never used to train AI models.
                </p>
              </div>
            </div>

            <div className="flex shrink-0 flex-col items-stretch gap-2.5 sm:flex-row sm:flex-wrap sm:items-center sm:gap-3">
              <button
                type="button"
                onClick={() => openAuth('login')}
                className="hl-btn-black w-full cursor-pointer px-6 py-3.5 sm:w-auto"
              >
                <span>Sign In</span>
              </button>
              <button
                type="button"
                onClick={() => openAuth('signup')}
                className="hl-btn-ghost w-full cursor-pointer px-6 py-3.5 sm:w-auto"
              >
                <span>Create Account</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* GATE 2: RELIABLE EXTENSION DETECTION */}
      {isAuthenticated && !extensionState.installed && (
        <div className="hl-portal-surface mt-7 p-6 sm:p-9">
          <div className="flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex min-w-0 items-start gap-3.5 sm:gap-4">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[14px] border border-[rgba(43,89,209,0.22)] bg-[#cfdaf5]/55 text-[#1e429f] shadow-[inset_0_1px_0_rgba(255,255,255,0.8)]">
                {!extensionState.checked ? (
                  <Loader2
                    className="h-5 w-5 animate-spin"
                    aria-hidden="true"
                  />
                ) : (
                  <Puzzle className="h-5 w-5" aria-hidden="true" />
                )}
              </span>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`hl-meta-tag hl-tabular min-w-[92px] justify-center ${
                      !extensionState.checked ? 'hl-meta-tag-blue' : ''
                    }`}
                  >
                    {!extensionState.checked ? 'CHECKING...' : 'GATE 2 OF 3'}
                  </span>
                </div>
                <h3 className="mt-2 text-[22px] sm:text-[24px]">
                  {!extensionState.checked
                    ? 'Checking for HireLoop AI Chrome Extension...'
                    : 'Install the HireLoop AI Extension to unlock Document Upload'}
                </h3>
                <p className="mt-2 max-w-[600px] font-mono text-[13.5px] leading-[1.52] text-[#4e4d4d]">
                  Connect the HireLoop Chrome extension to unlock document uploads.
                </p>
              </div>
            </div>

            <div className="flex shrink-0 flex-col items-stretch gap-2.5 sm:flex-row sm:flex-wrap sm:items-center sm:gap-3">
              <button
                type="button"
                onClick={handleRecheckExtension}
                disabled={isCheckingExt || !extensionState.checked}
                className="hl-btn-black w-full cursor-pointer px-6 py-3.5 sm:min-w-[210px] sm:w-auto"
              >
                <RefreshCw
                  className={`h-4 w-4 shrink-0 ${
                    isCheckingExt || !extensionState.checked
                      ? 'animate-spin'
                      : ''
                  }`}
                  aria-hidden="true"
                />
                <span>
                  {isCheckingExt || !extensionState.checked
                    ? 'Checking...'
                    : 'Re-check Extension'}
                </span>
              </button>
              {typeof onOpenExtension === 'function' ? (
                <button
                  type="button"
                  onClick={onOpenExtension}
                  className="hl-btn-ghost w-full cursor-pointer px-6 py-3.5 sm:w-auto"
                >
                  <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Install Guide</span>
                </button>
              ) : (
                <a
                  href="/downloads/hireloop-ai-extension.zip"
                  download="hireloop-ai-extension.zip"
                  className="hl-btn-ghost w-full px-6 py-3.5 sm:w-auto"
                >
                  <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Download Extension</span>
                </a>
              )}
            </div>
          </div>

          {gateError && (
            <div
              role="alert"
              className="hl-panel-fade mt-5 flex items-start gap-2.5 rounded-[16px] border border-[#e5484d]/50 bg-[#e5484d]/10 px-4 py-3 font-mono text-[12.5px] text-[#9b2226] [overflow-wrap:anywhere]"
            >
              <AlertCircle
                className="mt-0.5 h-4 w-4 shrink-0"
                aria-hidden="true"
              />
              <span className="min-w-0">{gateError}</span>
            </div>
          )}
        </div>
      )}

      {/* GATE 3: BACKEND-VERIFIED ACCOUNT LINKING */}
      {isAuthenticated && extensionState.installed && !linkStatus.linked && (
        <div className="hl-portal-surface mt-7 p-6 sm:p-9">
          <div className="flex flex-col gap-6 lg:flex-row lg:items-start lg:justify-between">
            <div className="flex min-w-0 items-start gap-3.5 sm:gap-4">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[14px] border border-[rgba(52,199,123,0.45)] bg-[#a7fccd]/40 text-[#125835] shadow-[inset_0_1px_0_rgba(255,255,255,0.8)]">
                <Link2 className="h-5 w-5" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="hl-meta-tag hl-tabular">GATE 3 OF 3</span>
                  <span className="hl-meta-tag hl-meta-tag-green hl-tabular">
                    DETECTED v{extensionState.version || '0.1.0'}
                  </span>
                </div>
                <h3 className="mt-2 text-[22px] sm:text-[24px]">
                  Connect &amp; Verify your Chrome Extension
                </h3>
                <p className="mt-2 max-w-[600px] font-mono text-[13.5px] leading-[1.52] text-[#4e4d4d]">
                  Pair your signed-in account with the detected HireLoop AI
                  extension using a one-time 2-minute link code. Scoped tokens
                  are stored strictly inside the extension&apos;s background
                  storage and never exposed to web pages.
                </p>
              </div>
            </div>

            <div className="flex shrink-0 flex-col items-stretch gap-2.5 sm:flex-row sm:flex-wrap sm:items-center sm:gap-3">
              <button
                type="button"
                onClick={handleConnectAndVerifyExtension}
                disabled={isLinking}
                className="hl-btn-blue w-full cursor-pointer px-6 py-3.5 sm:min-w-[264px] sm:w-auto"
              >
                {isLinking ? (
                  <Loader2
                    className="h-4 w-4 shrink-0 animate-spin"
                    aria-hidden="true"
                  />
                ) : (
                  <Link2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                )}
                <span>
                  {isLinking
                    ? 'Verifying Link...'
                    : 'Connect & Verify Extension'}
                </span>
              </button>
            </div>
          </div>

          {gateError && (
            <div
              role="alert"
              className="hl-panel-fade mt-5 flex items-start gap-2.5 rounded-[16px] border border-[#e5484d]/50 bg-[#e5484d]/10 px-4 py-3 font-mono text-[12.5px] text-[#9b2226] [overflow-wrap:anywhere]"
            >
              <AlertCircle
                className="mt-0.5 h-4 w-4 shrink-0"
                aria-hidden="true"
              />
              <span className="min-w-0">{gateError}</span>
            </div>
          )}

          {/* Interruptible Collapsible Manual Link Code Fallback */}
          <div className="mt-6 border-t border-[rgba(36,36,36,0.1)] pt-5">
            <button
              type="button"
              onClick={() => {
                if (!showManualFallback && !manualLinkCode) {
                  handleGenerateManualCode();
                } else {
                  setShowManualFallback((prev) => !prev);
                }
              }}
              aria-expanded={showManualFallback}
              aria-controls="hl-manual-link-panel"
              className="hl-press inline-flex cursor-pointer items-center gap-1.5 rounded-full py-1 font-mono text-[12px] tracking-[0.04em] text-[#4e4d4d] uppercase hover:text-[#242424]"
            >
              <KeyRound className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Manual Link Code Fallback</span>
              <ChevronDown
                className="hl-disclosure-chev h-3.5 w-3.5 shrink-0"
                aria-hidden="true"
              />
            </button>

            <div
              id="hl-manual-link-panel"
              data-open={showManualFallback ? 'true' : 'false'}
              aria-hidden={!showManualFallback}
              inert={!showManualFallback ? true : undefined}
              className="hl-disclosure"
            >
              <div className="hl-disclosure-inner">
                <div className="hl-portal-well mt-4 p-4 sm:p-5">
                  <p className="font-mono text-[13px] leading-[1.5] text-[#4e4d4d]">
                    If a browser policy blocks automatic postMessage linking,
                    copy this 2-minute code into the extension popup (
                    <span className="font-medium text-[#242424]">
                      Advanced &rarr; Config &rarr; Enter Manual Link Code
                    </span>
                    ), then click Re-check Link.
                  </p>

                  <div className="mt-4 flex flex-wrap items-center gap-2.5">
                    <code
                      title={manualLinkCode || 'Click Generate Code'}
                      className="max-w-full truncate rounded-[10px] border border-[rgba(43,89,209,0.22)] bg-[#fcfbfa] px-3.5 py-2 font-mono text-[12.5px] text-[#242424] shadow-[inset_0_1px_0_rgba(255,255,255,0.85)]"
                    >
                      {manualLinkCode || 'Click Generate Code'}
                    </code>

                    {manualLinkCode && (
                      <button
                        type="button"
                        onClick={async () => {
                          const ok = await copyTextToClipboard(manualLinkCode);
                          if (ok) {
                            setCopiedManualCode(true);
                            if (copyCodeTimerRef.current !== null) {
                              window.clearTimeout(copyCodeTimerRef.current);
                            }
                            copyCodeTimerRef.current = window.setTimeout(
                              () => setCopiedManualCode(false),
                              1500,
                            );
                          }
                        }}
                        className="hl-btn-subtle min-w-[114px] cursor-pointer px-4 py-2"
                      >
                        {copiedManualCode ? (
                          <Check
                            className="h-3.5 w-3.5 shrink-0 text-[#125835]"
                            aria-hidden="true"
                          />
                        ) : (
                          <Copy
                            className="h-3.5 w-3.5 shrink-0"
                            aria-hidden="true"
                          />
                        )}
                        <span>{copiedManualCode ? 'Copied' : 'Copy Code'}</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={handleGenerateManualCode}
                      className="hl-btn-subtle cursor-pointer px-4 py-2"
                    >
                      <RefreshCw
                        className="h-3.5 w-3.5 shrink-0"
                        aria-hidden="true"
                      />
                      <span>New Code</span>
                    </button>

                    <button
                      type="button"
                      onClick={handleRecheckExtension}
                      disabled={isCheckingExt}
                      className="hl-btn-black cursor-pointer px-4 py-2 text-[12px]"
                    >
                      <CheckCircle2
                        className="h-3.5 w-3.5 shrink-0"
                        aria-hidden="true"
                      />
                      <span>Re-check Link</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* UNLOCKED PERSONAL DOCUMENT VAULT (Rendered ONLY when ALL 3 gates pass) */}
      {isVaultUnlocked && (
        <div className="mt-7 space-y-6">
          {/* Top Connection & Privacy Well */}
          <div className="hl-portal-well flex flex-col gap-3 px-4 py-3.5 sm:px-5 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex min-w-0 flex-wrap items-center gap-2.5">
              <span className="hl-meta-tag hl-meta-tag-green hl-tabular gap-1.5 uppercase">
                <CheckCircle2
                  className="h-3.5 w-3.5 shrink-0"
                  aria-hidden="true"
                />
                <span>
                  Extension Connected (v
                  {extensionState.version ||
                    linkStatus.extension_version ||
                    '0.1.0'}
                  )
                </span>
              </span>

              <span className="inline-flex min-w-0 items-start gap-1.5 font-mono text-[12px] leading-[1.45] text-[#4e4d4d] sm:items-center">
                <ShieldCheck
                  className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#2b59d1] sm:mt-0"
                  aria-hidden="true"
                />
                <span className="min-w-0 [overflow-wrap:anywhere]">
                  Per-user retrieval only &middot; Never used to train AI models
                  &middot; Delete anytime
                </span>
              </span>
            </div>

            <div className="flex shrink-0 flex-wrap items-center gap-2">
              {syncNotice && (
                <span
                  role="status"
                  aria-live="polite"
                  className="font-mono text-[11.5px] text-[#125835] [overflow-wrap:anywhere]"
                >
                  {syncNotice}
                </span>
              )}

              <button
                type="button"
                onClick={() => refreshVaultData(true)}
                disabled={isSyncing}
                className="hl-btn-subtle min-w-[110px] cursor-pointer bg-[#faf8f6] px-3.5 py-2"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 shrink-0 ${
                    isSyncing ? 'animate-spin' : ''
                  }`}
                  aria-hidden="true"
                />
                <span>{isSyncing ? 'Syncing...' : 'Sync Now'}</span>
              </button>

              <button
                type="button"
                onClick={handleDisconnectExtension}
                className="hl-btn-danger-subtle cursor-pointer bg-[#faf8f6] px-3.5 py-2"
              >
                <Unlink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>Disconnect</span>
              </button>
            </div>
          </div>

          {vaultError && (
            <div
              role="alert"
              className="hl-panel-fade flex items-start gap-2.5 rounded-[16px] border border-[#e5484d]/50 bg-[#e5484d]/10 px-4 py-3 font-mono text-[13px] text-[#9b2226] [overflow-wrap:anywhere]"
            >
              <AlertCircle
                className="mt-0.5 h-4 w-4 shrink-0"
                aria-hidden="true"
              />
              <span className="min-w-0">{vaultError}</span>
            </div>
          )}

          {/* Pending Fact Review Panel */}
          {allPendingFacts.length > 0 && (
            <div className="hl-portal-surface border-[rgba(245,179,36,0.45)] p-6 sm:p-9">
              <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="hl-meta-tag hl-meta-tag-amber hl-tabular uppercase">
                      Review Required ({allPendingFacts.length})
                    </span>
                    <h3 className="text-[22px] sm:text-[24px]">
                      Pending Extracted Facts
                    </h3>
                  </div>
                  <p className="mt-1.5 font-mono text-[13.5px] leading-[1.5] text-[#4e4d4d]">
                    Extracted values stay inactive until you explicitly edit,
                    approve, or reject them.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={handleApproveAllPending}
                  disabled={busyFactId !== null}
                  className="hl-btn-black min-w-[138px] shrink-0 cursor-pointer px-5 py-3 text-[12.5px]"
                >
                  <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>
                    {busyFactId === 'ALL' ? 'Approving...' : 'Approve All'}
                  </span>
                </button>
              </div>

              <div className="mt-5 space-y-3">
                {allPendingFacts.map(({ docId, fact }) => {
                  const draftVal =
                    factDraftValues[fact.fact_id] ?? fact.fact_value;
                  return (
                    <div
                      key={fact.fact_id}
                      className="hl-job-row p-4 sm:p-5"
                    >
                      <div className="flex flex-col gap-3.5 lg:flex-row lg:items-end lg:justify-between">
                        <div className="min-w-0 flex-1">
                          <div className="flex min-w-0 flex-wrap items-center gap-2">
                            <span className="font-mono text-[13.5px] font-medium text-[#242424] [overflow-wrap:anywhere]">
                              {fact.fact_label}
                            </span>
                            <span className="hl-meta-tag hl-meta-tag-amber uppercase">
                              Pending Review
                            </span>
                            {fact.source_filename && (
                              <span
                                title={fact.source_filename}
                                className="hl-meta-tag max-w-[200px] truncate sm:max-w-[280px]"
                              >
                                {fact.source_filename}
                              </span>
                            )}
                          </div>
                          {fact.source_excerpt && (
                            <p
                              title={fact.source_excerpt}
                              className="mt-1 line-clamp-2 font-mono text-[11.5px] leading-[1.45] text-[#797776] [overflow-wrap:anywhere]"
                            >
                              {fact.source_excerpt}
                            </p>
                          )}
                          <input
                            ref={(node) => {
                              if (node) {
                                factInputRefs.current[fact.fact_id] = node;
                              } else {
                                delete factInputRefs.current[fact.fact_id];
                              }
                            }}
                            type="text"
                            aria-label={`Edit value for ${fact.fact_label}`}
                            value={draftVal}
                            onChange={(e) =>
                              setFactDraftValues((prev) => ({
                                ...prev,
                                [fact.fact_id]: e.target.value,
                              }))
                            }
                            className="hl-input-well mt-2.5 w-full px-3.5 py-2 font-mono text-[13px]"
                          />
                        </div>

                        <div className="flex shrink-0 flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              handleReviewSingleFact(docId, fact, 'approved')
                            }
                            disabled={busyFactId !== null}
                            className="hl-btn-approve cursor-pointer px-4 py-2"
                          >
                            <Check
                              className="h-3.5 w-3.5 shrink-0"
                              aria-hidden="true"
                            />
                            <span>Approve</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => handleFocusFactEdit(fact.fact_id)}
                            disabled={busyFactId !== null}
                            aria-label={`Focus edit input for ${fact.fact_label}`}
                            className="hl-btn-subtle cursor-pointer px-3.5 py-2"
                          >
                            <Pencil
                              className="h-3 w-3 shrink-0"
                              aria-hidden="true"
                            />
                            <span>Edit</span>
                          </button>

                          <button
                            type="button"
                            onClick={() =>
                              handleReviewSingleFact(docId, fact, 'rejected')
                            }
                            disabled={busyFactId !== null}
                            className="hl-btn-danger-subtle cursor-pointer px-3.5 py-2"
                          >
                            <X
                              className="h-3.5 w-3.5 shrink-0"
                              aria-hidden="true"
                            />
                            <span>Reject</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Main 2-Column Vault Grid */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Upload Document Card */}
            <form
              onSubmit={handleUploadDocument}
              className="hl-portal-surface flex flex-col justify-between p-6 sm:p-9 lg:col-span-5"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2.5">
                  <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] border border-[rgba(36,36,36,0.11)] bg-[#fcfbfa] text-[#242424] shadow-[inset_0_1px_0_rgba(255,255,255,0.85)]">
                    <UploadCloud className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <h3 className="text-[22px] sm:text-[24px]">
                    Upload Personal Document
                  </h3>
                </div>
                <p className="mt-2.5 font-mono text-[13.5px] leading-[1.5] text-[#4e4d4d]">
                  Upload resumes, cover letters, or plain-text personal records
                  for private per-user extraction.
                </p>

                {/* Drag & Drop / File Picker Zone */}
                <div
                  data-dragging={isDragging ? 'true' : 'false'}
                  onDragOver={(event) => {
                    event.preventDefault();
                    setIsDragging(true);
                  }}
                  onDragLeave={() => setIsDragging(false)}
                  onDrop={(event) => {
                    event.preventDefault();
                    setIsDragging(false);
                    handleSelectFile(event.dataTransfer.files?.[0] || null);
                  }}
                  className="hl-dropzone mt-5 p-5 text-center sm:p-6"
                >
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".pdf,.docx,.txt,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain"
                    onChange={(e) =>
                      handleSelectFile(e.target.files?.[0] || null)
                    }
                    className="hidden"
                  />

                  <span className="mx-auto flex h-10 w-10 items-center justify-center rounded-[12px] border border-[rgba(36,36,36,0.11)] bg-[#fcfbfa] text-[#4e4d4d] shadow-[inset_0_1px_0_rgba(255,255,255,0.85)]">
                    <FolderLock className="h-5 w-5" aria-hidden="true" />
                  </span>

                  {selectedFile ? (
                    <div className="mt-3 min-w-0">
                      <p
                        title={selectedFile.name}
                        className="mx-auto max-w-full min-w-0 truncate font-mono text-[13px] font-medium text-[#242424]"
                      >
                        {selectedFile.name}
                      </p>
                      <p className="hl-tabular mt-1 font-mono text-[11.5px] text-[#125835]">
                        {formatBytes(selectedFile.size)} &middot; Ready to
                        extract
                      </p>
                    </div>
                  ) : (
                    <p className="mt-3 font-mono text-[13px] text-[#4e4d4d]">
                      Drop a file here, or browse from your device
                    </p>
                  )}

                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="hl-btn-ghost mt-4 cursor-pointer bg-[#fcfbfa] px-5 py-2 text-[12px]"
                  >
                    <span>
                      {selectedFile ? 'Choose Another File' : 'Select File'}
                    </span>
                  </button>

                  <p className="hl-tabular mt-3 font-mono text-[11px] text-[#797776]">
                    Allowed: .pdf, .docx, .txt &middot; Max 5 MB &middot; Max 15
                    pages / 50k chars
                  </p>
                </div>

                {/* Category Selector */}
                <div className="mt-5">
                  <label htmlFor="hl-doc-category" className="hl-eyebrow block">
                    Document Category
                  </label>
                  <select
                    id="hl-doc-category"
                    value={docCategory}
                    onChange={(e) => setDocCategory(e.target.value)}
                    className="hl-input-well mt-2 w-full cursor-pointer px-4 py-3 text-[13.5px]"
                  >
                    {CATEGORY_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                {uploadError && (
                  <div
                    role="alert"
                    className="hl-panel-fade mt-4 flex items-start gap-2 rounded-[14px] border border-[#e5484d]/50 bg-[#e5484d]/10 px-3.5 py-2.5 font-mono text-[12px] text-[#9b2226] [overflow-wrap:anywhere]"
                  >
                    <AlertCircle
                      className="mt-0.5 h-3.5 w-3.5 shrink-0"
                      aria-hidden="true"
                    />
                    <span className="min-w-0">{uploadError}</span>
                  </div>
                )}
              </div>

              <button
                type="submit"
                disabled={isUploading || !selectedFile}
                className="hl-btn-blue mt-6 w-full cursor-pointer py-3.5"
              >
                {isUploading ? (
                  <Loader2
                    className="h-4 w-4 shrink-0 animate-spin"
                    aria-hidden="true"
                  />
                ) : (
                  <UploadCloud className="h-4 w-4 shrink-0" aria-hidden="true" />
                )}
                <span>
                  {isUploading
                    ? 'Extracting for Review...'
                    : 'Upload & Extract for Review'}
                </span>
              </button>
            </form>

            {/* Uploaded Documents List */}
            <div className="hl-portal-surface p-6 sm:p-9 lg:col-span-7">
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex items-center gap-2.5">
                  <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] border border-[rgba(36,36,36,0.11)] bg-[#fcfbfa] text-[#242424] shadow-[inset_0_1px_0_rgba(255,255,255,0.85)]">
                    <FileText className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <h3 className="hl-tabular text-[22px] sm:text-[24px]">
                    Uploaded Documents ({documents.length})
                  </h3>
                </div>
                <span className="hl-meta-tag hl-tabular uppercase">
                  {apiMode === 'mock' ? 'Contract Mock v1.1' : 'Live Vault'}
                </span>
              </div>

              {documents.length === 0 ? (
                <div className="hl-portal-well mt-5 p-8 text-center font-mono text-[13.5px] leading-[1.5] text-[#4e4d4d]">
                  No documents uploaded yet. Upload a .pdf, .docx, or .txt file
                  to extract personal facts for review.
                </div>
              ) : (
                <ul className="mt-5 space-y-3">
                  {documents.map((doc) => {
                    const isInspecting = inspectedDocId === doc.document_id;
                    const isConfirmingDelete =
                      confirmDeleteDocId === doc.document_id;
                    return (
                      <li
                        key={doc.document_id}
                        className="hl-job-row p-4 sm:p-5"
                      >
                        <div className="flex flex-col gap-3.5 sm:flex-row sm:items-center sm:justify-between">
                          <div className="min-w-0 flex-1">
                            <div className="flex min-w-0 flex-wrap items-center gap-2">
                              <span
                                title={doc.filename}
                                className="max-w-full min-w-0 truncate font-mono text-[14px] font-medium text-[#242424]"
                              >
                                {doc.filename}
                              </span>
                              <span className="hl-meta-tag hl-meta-tag-blue uppercase">
                                {CATEGORY_LABEL_MAP[doc.doc_category] ||
                                  'Document'}
                              </span>
                            </div>

                            <div className="hl-tabular mt-2 flex flex-wrap items-center gap-2 font-mono text-[11.5px] text-[#797776]">
                              <span>{formatBytes(doc.size_bytes)}</span>
                              <span aria-hidden="true">&middot;</span>
                              <span className="hl-meta-tag hl-meta-tag-green hl-tabular">
                                {doc.approved_facts_count} Approved
                              </span>
                              {doc.pending_facts_count > 0 && (
                                <span className="hl-meta-tag hl-meta-tag-amber hl-tabular">
                                  {doc.pending_facts_count} Pending Review
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="flex shrink-0 flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() =>
                                handleReExtractDocument(doc.document_id)
                              }
                              disabled={busyReExtractDocId !== null}
                              aria-label={`Re-extract facts from ${doc.filename}`}
                              className="hl-btn-subtle min-w-[114px] cursor-pointer px-3 py-2 text-[11.5px]"
                            >
                              <RefreshCw
                                className={`h-3 w-3 shrink-0 ${
                                  busyReExtractDocId === doc.document_id
                                    ? 'animate-spin'
                                    : ''
                                }`}
                                aria-hidden="true"
                              />
                              <span>
                                {busyReExtractDocId === doc.document_id
                                  ? 'Scanning...'
                                  : 'Re-extract'}
                              </span>
                            </button>

                            <button
                              type="button"
                              onClick={() =>
                                handleToggleInspectDocument(doc.document_id)
                              }
                              aria-expanded={isInspecting}
                              className="hl-btn-subtle min-w-[124px] cursor-pointer px-3.5 py-2 text-[11.5px]"
                            >
                              <span>
                                {isInspecting ? 'Hide Facts' : 'Inspect Facts'}
                              </span>
                              <ChevronDown
                                className="hl-disclosure-chev h-3 w-3 shrink-0"
                                aria-hidden="true"
                              />
                            </button>

                            <button
                              type="button"
                              onClick={() =>
                                setConfirmDeleteDocId(
                                  isConfirmingDelete ? null : doc.document_id,
                                )
                              }
                              aria-label={`Delete ${doc.filename}`}
                              className="hl-btn-danger-subtle cursor-pointer px-3.5 py-2 text-[11.5px]"
                            >
                              <Trash2
                                className="h-3 w-3 shrink-0"
                                aria-hidden="true"
                              />
                              <span>Delete</span>
                            </button>
                          </div>
                        </div>

                        {isConfirmingDelete && (
                          <div className="hl-panel-fade mt-3.5 flex flex-wrap items-center justify-between gap-2.5 rounded-[14px] border border-[#e5484d]/50 bg-[#e5484d]/10 px-4 py-3 font-mono text-[12px] text-[#9b2226]">
                            <span className="min-w-0">
                              Delete this document and cascade-delete all
                              associated extracted facts?
                            </span>
                            <div className="flex shrink-0 items-center gap-2">
                              <button
                                type="button"
                                onClick={() =>
                                  handleDeleteDocumentConfirmed(doc.document_id)
                                }
                                className="hl-btn-danger cursor-pointer px-3.5 py-1.5 text-[11px]"
                              >
                                <span>Confirm Delete</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteDocId(null)}
                                className="hl-btn-subtle cursor-pointer bg-[#fcfbfa] px-3.5 py-1.5 text-[11px]"
                              >
                                <span>Cancel</span>
                              </button>
                            </div>
                          </div>
                        )}

                        {isInspecting && (
                          <div className="hl-panel-fade mt-4 space-y-2 border-t border-[rgba(36,36,36,0.1)] pt-4">
                            {inspectedFacts.length === 0 ? (
                              <p className="font-mono text-[12px] text-[#797776]">
                                No facts stored for this document.
                              </p>
                            ) : (
                              inspectedFacts.map((fact) => (
                                <div
                                  key={fact.fact_id}
                                  className="hl-portal-well flex items-start justify-between gap-3 rounded-[14px] px-3.5 py-2.5 font-mono text-[12px] sm:items-center"
                                >
                                  <div
                                    title={`${fact.fact_label}: ${fact.fact_value}`}
                                    className="min-w-0 flex-1 truncate"
                                  >
                                    <span className="font-medium text-[#242424]">
                                      {fact.fact_label}:{' '}
                                    </span>
                                    <span className="text-[#4e4d4d]">
                                      {fact.fact_value}
                                    </span>
                                  </div>
                                  <span
                                    className={getFactStatusTagClass(
                                      fact.approval_status,
                                    )}
                                  >
                                    {FACT_STATUS_LABEL_MAP[
                                      fact.approval_status
                                    ] || fact.approval_status}
                                  </span>
                                </div>
                              ))
                            )}
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </div>

          {/* Saved Personal Facts Table (Approved Only) */}
          <div className="hl-portal-surface p-6 sm:p-9">
            <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <h3 className="hl-tabular text-[22px] sm:text-[24px]">
                  Saved Personal Facts &mdash; Active for Extension Autofill (
                  {approvedFacts.length})
                </h3>
                <p className="mt-1 font-mono text-[13.5px] leading-[1.5] text-[#4e4d4d]">
                  Only explicitly approved facts are retrieved by your linked
                  HireLoop AI Chrome Extension.
                </p>
              </div>
              <span className="hl-meta-tag hl-meta-tag-green w-fit gap-1.5 uppercase">
                <span
                  aria-hidden="true"
                  className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#34c77b]"
                />
                <span>Approved Only</span>
              </span>
            </div>

            {approvedFacts.length === 0 ? (
              <div className="hl-portal-well mt-5 p-6 text-center font-mono text-[13.5px] leading-[1.5] text-[#4e4d4d]">
                No approved personal facts saved yet. Upload a document and
                approve extracted facts above.
              </div>
            ) : (
              <div className="mt-5">
                <table className="block w-full border-collapse text-left font-mono text-[13px] sm:table sm:table-fixed">
                  <thead className="hidden sm:table-header-group">
                    <tr className="border-b border-[rgba(36,36,36,0.12)] text-[11px] tracking-[0.06em] text-[#797776] uppercase">
                      <th className="w-[24%] py-3 pr-4 font-normal">Fact</th>
                      <th className="w-[40%] py-3 pr-4 font-normal">
                        Approved Value
                      </th>
                      <th className="w-[22%] py-3 pr-4 font-normal">
                        Source Document
                      </th>
                      <th className="w-[14%] py-3 text-right font-normal">
                        Action
                      </th>
                    </tr>
                  </thead>
                  <tbody className="block space-y-2.5 sm:table-row-group sm:space-y-0 sm:divide-y sm:divide-[rgba(36,36,36,0.09)]">
                    {approvedFacts.map((fact) => {
                      const sourceName =
                        fact.source_filename || 'Personal Vault';
                      return (
                        <tr
                          key={fact.fact_id}
                          className="hl-job-row block p-4 sm:table-row sm:rounded-none sm:border-0 sm:bg-transparent sm:p-0 sm:shadow-none sm:hover:bg-transparent sm:hover:shadow-none"
                        >
                          <td className="block font-medium text-[#242424] [overflow-wrap:anywhere] sm:table-cell sm:py-3.5 sm:pr-4">
                            {fact.fact_label}
                          </td>
                          <td className="mt-1 block min-w-0 text-[#4e4d4d] sm:mt-0 sm:table-cell sm:py-3.5 sm:pr-4">
                            <span
                              title={fact.fact_value}
                              className="block max-w-full min-w-0 truncate"
                            >
                              {fact.fact_value}
                            </span>
                          </td>
                          <td className="mt-2.5 inline-block max-w-full align-middle sm:mt-0 sm:table-cell sm:py-3.5 sm:pr-4">
                            <span
                              title={sourceName}
                              className="hl-meta-tag max-w-[220px] truncate sm:max-w-full"
                            >
                              {sourceName}
                            </span>
                          </td>
                          <td className="mt-2.5 block text-right sm:mt-0 sm:table-cell sm:py-3.5">
                            <button
                              type="button"
                              onClick={() =>
                                handleDeleteApprovedFact(fact.fact_id)
                              }
                              disabled={busyFactId === fact.fact_id}
                              aria-label={`Delete approved fact ${fact.fact_label}`}
                              className="hl-btn-danger-subtle cursor-pointer px-3.5 py-1.5 text-[11px]"
                            >
                              <Trash2
                                className="h-3 w-3 shrink-0"
                                aria-hidden="true"
                              />
                              <span>Delete</span>
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
