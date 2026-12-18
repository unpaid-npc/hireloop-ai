import {
  AlertCircle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  FileText,
  FolderLock,
  KeyRound,
  Link2,
  Loader2,
  Lock,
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

  return (
    <section
      id="documents"
      aria-labelledby="hl-vault-heading"
      className="mx-auto max-w-[1432px] scroll-mt-24 px-5 py-6 sm:px-10"
    >
      {/* Section Header */}
      <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="hl-eyebrow">PERSONAL DOCUMENT VAULT</p>
          <h2 id="hl-vault-heading" className="mt-3 text-[34px] text-[#f4efe2] sm:text-[44px]">
            Upload once. Review every fact.
          </h2>
          <p className="mt-3 max-w-[660px] font-mono text-[15px] leading-[1.5] text-[#f4efe2]/72">
            Store resumes, cover letters, and personal records (such as
            parent&apos;s name or permanent address) in a private,
            extension-verified vault used strictly for per-user retrieval.
          </p>
        </div>

        {/* 3-Step Verification Progress Pills */}
        <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] uppercase">
          {[
            { num: '1', label: 'Account', ok: isAuthenticated },
            {
              num: '2',
              label: 'Extension',
              ok: isAuthenticated && extensionState.installed,
            },
            { num: '3', label: 'Verified Link', ok: isVaultUnlocked },
          ].map((step) => (
            <span
              key={step.num}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 ${
                step.ok
                  ? 'border-[#f4efe2]/14 bg-[#f4efe2]/[0.05] text-[#D9FE9A]'
                  : 'border-[#f4efe2]/14 bg-[#f4efe2]/[0.04] text-[#f4efe2]/60'
              }`}
            >
              {step.ok ? (
                <Check className="h-3 w-3" aria-hidden="true" />
              ) : (
                <span>{step.num}.</span>
              )}
              <span>{step.label}</span>
            </span>
          ))}
        </div>
      </div>

      {/* GATE 1: ACCOUNT REQUIRED */}
      {!isAuthenticated && (
        <div className="hl-card mt-8 p-7 sm:p-10">
          <div className="flex flex-col gap-6 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-4">
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full border border-[#D9FE9A]/30 bg-[#f4efe2]/[0.05] text-[#D9FE9A]">
                <Lock className="h-5 w-5" aria-hidden="true" />
              </span>
              <div>
                <h3 className="text-[24px] text-[#f4efe2]">
                  Sign in to unlock your Personal Document Vault
                </h3>
                <p className="mt-2 max-w-[580px] font-mono text-[14px] leading-[1.5] text-[#f4efe2]/72">
                  Document upload and fact management stay locked until you sign
                  in and verify your HireLoop AI Chrome Extension connection.
                  Files are used strictly for per-user information retrieval —
                  Never used to train AI models.
                </p>
              </div>
            </div>

            <div className="flex shrink-0 flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => openAuth('login')}
                className="hl-btn-blue cursor-pointer px-6 py-3.5"
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => openAuth('signup')}
                className="hl-btn-ghost cursor-pointer px-6 py-3.5"
              >
                Create Account
              </button>
            </div>
          </div>
        </div>
      )}

      {/* GATE 2: RELIABLE EXTENSION DETECTION */}
      {isAuthenticated && !extensionState.installed && (
        <div className="hl-card mt-8 p-7 sm:p-10">
          <div className="flex flex-col gap-6 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-4">
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full border border-[#D9FE9A]/30 bg-[#f4efe2]/[0.05] text-[#D9FE9A]">
                <Puzzle className="h-5 w-5" aria-hidden="true" />
              </span>
              <div>
                <div className="flex flex-wrap items-center gap-2.5">
                  <h3 className="text-[24px] text-[#f4efe2]">
                    {!extensionState.checked
                      ? 'Checking for HireLoop AI Chrome Extension...'
                      : 'Install the HireLoop AI Extension to unlock Document Upload'}
                  </h3>
                  <span className="rounded-full border border-[#f4efe2]/16 bg-[#f4efe2]/[0.03] px-3 py-0.5 font-mono text-[10.5px] text-[#7FB59A] uppercase">
                    Gate 2 of 3
                  </span>
                </div>
                <p className="mt-2 max-w-[600px] font-mono text-[14px] leading-[1.5] text-[#f4efe2]/72">
                  Connect the HireLoop Chrome extension to unlock document uploads.
                </p>
              </div>
            </div>

            <div className="flex shrink-0 flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={handleRecheckExtension}
                disabled={isCheckingExt}
                className="hl-btn-black cursor-pointer px-6 py-3.5"
              >
                <RefreshCw
                  className={`h-4 w-4 ${isCheckingExt ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                <span>
                  {isCheckingExt ? 'Checking...' : 'Re-check Extension'}
                </span>
              </button>
              {typeof onOpenExtension === 'function' ? (
                <button
                  type="button"
                  onClick={onOpenExtension}
                  className="hl-btn-ghost cursor-pointer px-6 py-3.5"
                >
                  <Download className="h-4 w-4" aria-hidden="true" />
                  <span>Install Guide</span>
                </button>
              ) : (
                <a
                  href="/downloads/hireloop-ai-extension.zip"
                  download="hireloop-ai-extension.zip"
                  className="hl-btn-ghost px-6 py-3.5"
                >
                  <Download className="h-4 w-4" aria-hidden="true" />
                  <span>Download Extension</span>
                </a>
              )}
            </div>
          </div>

          {gateError && (
            <div
              role="alert"
              className="mt-5 flex items-start gap-2 rounded-[16px] border border-[#e5484d]/45 bg-[#e5484d]/15 px-4 py-3 font-mono text-[12.5px] text-[#fca5a5]"
            >
              <AlertCircle
                className="mt-0.5 h-4 w-4 shrink-0"
                aria-hidden="true"
              />
              <span>{gateError}</span>
            </div>
          )}
        </div>
      )}

      {/* GATE 3: BACKEND-VERIFIED ACCOUNT LINKING */}
      {isAuthenticated && extensionState.installed && !linkStatus.linked && (
        <div className="hl-card mt-8 p-7 sm:p-10">
          <div className="flex flex-col gap-6 sm:flex-row sm:items-start sm:justify-between">
            <div className="flex items-start gap-4">
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full border border-[#f4efe2]/14 bg-[#f4efe2]/[0.05] text-[#D9FE9A]">
                <Link2 className="h-5 w-5" aria-hidden="true" />
              </span>
              <div>
                <div className="flex flex-wrap items-center gap-2.5">
                  <h3 className="text-[24px] text-[#f4efe2]">
                    Connect &amp; Verify your Chrome Extension
                  </h3>
                  <span className="rounded-full border border-[#f4efe2]/14 bg-[#f4efe2]/[0.05] px-3 py-0.5 font-mono text-[11px] text-[#D9FE9A]">
                    Detected v{extensionState.version || '0.1.0'}
                  </span>
                </div>
                <p className="mt-2 max-w-[600px] font-mono text-[14px] leading-[1.5] text-[#f4efe2]/72">
                  Pair your signed-in account with the detected HireLoop AI
                  extension using a one-time 2-minute link code. Scoped tokens
                  are stored strictly inside the extension&apos;s background
                  storage and never exposed to web pages.
                </p>
              </div>
            </div>

            <div className="flex shrink-0 flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={handleConnectAndVerifyExtension}
                disabled={isLinking}
                className="hl-btn-blue cursor-pointer px-6 py-3.5"
              >
                {isLinking ? (
                  <Loader2
                    className="h-4 w-4 animate-spin"
                    aria-hidden="true"
                  />
                ) : (
                  <Link2 className="h-4 w-4" aria-hidden="true" />
                )}
                <span>
                  {isLinking ? 'Verifying Link...' : 'Connect & Verify Extension'}
                </span>
              </button>
            </div>
          </div>

          {gateError && (
            <div
              role="alert"
              className="mt-5 flex items-start gap-2 rounded-[16px] border border-[#e5484d]/45 bg-[#e5484d]/15 px-4 py-3 font-mono text-[12.5px] text-[#fca5a5]"
            >
              <AlertCircle
                className="mt-0.5 h-4 w-4 shrink-0"
                aria-hidden="true"
              />
              <span>{gateError}</span>
            </div>
          )}

          {/* Collapsible Manual Link Code Fallback */}
          <div className="mt-6 border-t border-[#f4efe2]/12 pt-5">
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
              className="inline-flex cursor-pointer items-center gap-1.5 font-mono text-[12px] tracking-[0.04em] text-[#7FB59A] uppercase transition-colors hover:text-[#f4efe2]"
            >
              <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Manual Link Code Fallback</span>
              {showManualFallback ? (
                <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
              )}
            </button>

            {showManualFallback && (
              <div className="hl-card-compact mt-4 p-5">
                <p className="font-mono text-[13px] leading-[1.5] text-[#f4efe2]/72">
                  If a browser policy blocks automatic postMessage linking, copy
                  this 2-minute code into the extension popup (
                  <span className="font-medium text-[#f4efe2]">
                    Advanced &rarr; Config &rarr; Enter Manual Link Code
                  </span>
                  ), then click Re-check Link.
                </p>

                <div className="mt-4 flex flex-wrap items-center gap-2.5">
                  <code className="rounded-full border border-[#D9FE9A]/30 bg-[#f4efe2]/[0.03] px-4 py-2 font-mono text-[12.5px] text-[#D9FE9A]">
                    {manualLinkCode || 'Click Generate Code'}
                  </code>

                  {manualLinkCode && (
                    <button
                      type="button"
                      onClick={async () => {
                        const ok = await copyTextToClipboard(manualLinkCode);
                        if (ok) {
                          setCopiedManualCode(true);
                          window.setTimeout(
                            () => setCopiedManualCode(false),
                            1500,
                          );
                        }
                      }}
                      className="hl-btn-subtle cursor-pointer px-4 py-2"
                    >
                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{copiedManualCode ? 'Copied' : 'Copy Code'}</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={handleGenerateManualCode}
                    className="hl-btn-subtle cursor-pointer px-4 py-2"
                  >
                    <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>New Code</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleRecheckExtension}
                    disabled={isCheckingExt}
                    className="hl-btn-black cursor-pointer px-4 py-2 text-[12px]"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Re-check Link</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* UNLOCKED PERSONAL DOCUMENT VAULT (Rendered ONLY when ALL 3 gates pass) */}
      {isVaultUnlocked && (
        <div className="mt-8 space-y-6">
          {/* Top Connection & Privacy Strip */}
          <div className="hl-status-strip lg:justify-between">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
              <span className="inline-flex items-center gap-2 font-medium text-[#f4efe2]">
                <span className="hl-status-dot" aria-hidden="true" />
                <span>
                  Extension Connected (v
                  {extensionState.version ||
                    linkStatus.extension_version ||
                    '0.1.0'}
                  )
                </span>
              </span>

              <span className="inline-flex items-center gap-1.5 text-[13px] text-[#f4efe2]/60">
                <ShieldCheck
                  className="h-3.5 w-3.5 text-[#7FB59A]"
                  aria-hidden="true"
                />
                <span>
                  Per-user retrieval only &middot; Never used to train AI models
                  &middot; Delete anytime
                </span>
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {syncNotice && (
                <span className="text-[12.5px] text-[#f4efe2]/70">
                  {syncNotice}
                </span>
              )}

              <button
                type="button"
                onClick={() => refreshVaultData(true)}
                disabled={isSyncing}
                className="hl-btn-subtle cursor-pointer px-4 py-2"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${isSyncing ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                <span>{isSyncing ? 'Syncing...' : 'Sync Now'}</span>
              </button>

              <button
                type="button"
                onClick={handleDisconnectExtension}
                className="hl-btn-subtle cursor-pointer px-4 py-2 text-[#f4efe2]/75 hover:border-[#e5484d] hover:text-[#fca5a5]"
              >
                <Unlink className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Disconnect</span>
              </button>
            </div>
          </div>

          {vaultError && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-[16px] border border-[#e5484d]/45 bg-[#e5484d]/15 px-4 py-3 font-mono text-[13px] text-[#fca5a5]"
            >
              <AlertCircle
                className="mt-0.5 h-4 w-4 shrink-0"
                aria-hidden="true"
              />
              <span>{vaultError}</span>
            </div>
          )}

          {/* Pending Fact Review Panel */}
          {allPendingFacts.length > 0 && (
            <div className="hl-card border-[#f5b324]/45 p-7 sm:p-9">
              <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="rounded-full border border-[#f5b324]/45 bg-[#f5b324]/15 px-3 py-0.5 font-mono text-[11px] font-medium text-[#fde68a] uppercase">
                      Review Required ({allPendingFacts.length})
                    </span>
                    <h3 className="text-[24px] text-[#f4efe2]">
                      Pending Extracted Facts
                    </h3>
                  </div>
                  <p className="mt-1.5 font-mono text-[13.5px] text-[#f4efe2]/72">
                    Extracted values stay inactive until you explicitly edit,
                    approve, or reject them.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={handleApproveAllPending}
                  disabled={busyFactId !== null}
                  className="hl-btn-black shrink-0 cursor-pointer px-5 py-3 text-[12.5px]"
                >
                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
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
                    <div key={fact.fact_id} className="hl-card-compact p-5">
                      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-[13.5px] font-medium text-[#f4efe2]">
                              {fact.fact_label}
                            </span>
                            <span className="rounded-full border border-[#f4efe2]/15 bg-[#f4efe2]/[0.03] px-2.5 py-0.5 font-mono text-[10.5px] text-[#7FB59A]">
                              {fact.source_filename}
                            </span>
                          </div>
                          {fact.source_excerpt && (
                            <p className="mt-1 font-mono text-[11.5px] text-[#f4efe2]/55">
                              {fact.source_excerpt}
                            </p>
                          )}
                          <input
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

                        <div className="flex shrink-0 items-center gap-2 sm:self-end">
                          <button
                            type="button"
                            onClick={() =>
                              handleReviewSingleFact(docId, fact, 'approved')
                            }
                            disabled={busyFactId !== null}
                            className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-[#f4efe2]/14 bg-[#f4efe2]/[0.05] px-4 py-2 font-mono text-[12px] font-medium text-[#D9FE9A] uppercase transition-colors hover:bg-[#f4efe2]/[0.07] disabled:opacity-50"
                          >
                            <Check className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Approve</span>
                          </button>

                          <button
                            type="button"
                            onClick={() =>
                              handleReviewSingleFact(docId, fact, 'rejected')
                            }
                            disabled={busyFactId !== null}
                            className="hl-btn-subtle cursor-pointer px-4 py-2 text-[#f4efe2]/75 hover:border-[#e5484d] hover:text-[#fca5a5]"
                          >
                            <X className="h-3.5 w-3.5" aria-hidden="true" />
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
              className="hl-card flex flex-col justify-between p-7 sm:p-9 lg:col-span-5"
            >
              <div>
                <div className="flex items-center gap-2.5">
                  <UploadCloud
                    className="h-5 w-5 text-[#D9FE9A]"
                    aria-hidden="true"
                  />
                  <h3 className="text-[24px] text-[#f4efe2]">
                    Upload Personal Document
                  </h3>
                </div>
                <p className="mt-2 font-mono text-[13.5px] leading-[1.5] text-[#f4efe2]/72">
                  Upload resumes, cover letters, or plain-text personal records
                  for private per-user extraction.
                </p>

                {/* Drag & Drop / File Picker Zone */}
                <div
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
                  className={`mt-5 rounded-[24px] border border-dashed p-6 text-center transition-colors ${
                    isDragging
                      ? 'border-[#D9FE9A] bg-[#f4efe2]/[0.05]'
                      : 'border-[#f4efe2]/18 bg-[#f4efe2]/[0.03] hover:border-[#f4efe2]/30'
                  }`}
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

                  <FolderLock
                    className="mx-auto h-6 w-6 text-[#7FB59A]"
                    aria-hidden="true"
                  />

                  {selectedFile ? (
                    <div className="mt-2.5">
                      <p className="truncate font-mono text-[13px] font-medium text-[#f4efe2]">
                        {selectedFile.name}
                      </p>
                      <p className="mt-0.5 font-mono text-[11.5px] text-[#D9FE9A]">
                        {formatBytes(selectedFile.size)} &middot; Ready to
                        extract
                      </p>
                    </div>
                  ) : (
                    <p className="mt-2.5 font-mono text-[13px] text-[#f4efe2]/72">
                      Drop a file here, or browse from your device
                    </p>
                  )}

                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="hl-btn-ghost mt-4 cursor-pointer px-5 py-2 text-[12px]"
                  >
                    {selectedFile ? 'Choose Another File' : 'Select File'}
                  </button>

                  <p className="mt-3 font-mono text-[11px] text-[#f4efe2]/50">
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
                    className="hl-input-well mt-2 w-full px-4 py-3 text-[13.5px]"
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
                    className="mt-4 flex items-start gap-2 rounded-[16px] border border-[#e5484d]/45 bg-[#e5484d]/15 px-3.5 py-2.5 font-mono text-[12px] text-[#fca5a5]"
                  >
                    <AlertCircle
                      className="mt-0.5 h-3.5 w-3.5 shrink-0"
                      aria-hidden="true"
                    />
                    <span>{uploadError}</span>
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
                    className="h-4 w-4 animate-spin"
                    aria-hidden="true"
                  />
                ) : (
                  <UploadCloud className="h-4 w-4" aria-hidden="true" />
                )}
                <span>
                  {isUploading
                    ? 'Extracting for Review...'
                    : 'Upload & Extract for Review'}
                </span>
              </button>
            </form>

            {/* Uploaded Documents List */}
            <div className="hl-card p-7 sm:p-9 lg:col-span-7">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <FileText
                    className="h-5 w-5 text-[#D9FE9A]"
                    aria-hidden="true"
                  />
                  <h3 className="text-[24px] text-[#f4efe2]">
                    Uploaded Documents ({documents.length})
                  </h3>
                </div>
                <span className="rounded-full border border-[#f4efe2]/15 bg-[#f4efe2]/[0.03] px-3 py-1 font-mono text-[11px] text-[#7FB59A] uppercase">
                  {apiMode === 'mock' ? 'Contract Mock v1.1' : 'Live Vault'}
                </span>
              </div>

              {documents.length === 0 ? (
                <div className="mt-5 rounded-[24px] border border-dashed border-[#f4efe2]/16 bg-transparent p-8 text-center font-mono text-[13.5px] text-[#f4efe2]/68">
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
                        className="hl-card-compact p-5"
                      >
                        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="truncate font-mono text-[14px] font-medium text-[#f4efe2]">
                                {doc.filename}
                              </span>
                              <span className="rounded-full border border-[#7FB59A]/30 bg-[#f4efe2]/[0.05] px-2.5 py-0.5 font-mono text-[10.5px] text-[#D9FE9A] uppercase">
                                {CATEGORY_LABEL_MAP[doc.doc_category] ||
                                  'Document'}
                              </span>
                            </div>

                            <div className="mt-1.5 flex flex-wrap items-center gap-2 font-mono text-[11.5px] text-[#f4efe2]/55">
                              <span>{formatBytes(doc.size_bytes)}</span>
                              <span>&middot;</span>
                              <span className="text-[#D9FE9A]">
                                {doc.approved_facts_count} approved
                              </span>
                              {doc.pending_facts_count > 0 && (
                                <>
                                  <span>&middot;</span>
                                  <span className="text-[#fde68a]">
                                    {doc.pending_facts_count} pending review
                                  </span>
                                </>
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
                              className="hl-btn-subtle cursor-pointer px-3 py-2 text-[11.5px] disabled:opacity-50"
                            >
                              <RefreshCw
                                className={`h-3 w-3 ${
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
                              className="hl-btn-subtle cursor-pointer px-3.5 py-2 text-[11.5px]"
                            >
                              <span>
                                {isInspecting ? 'Hide Facts' : 'Inspect Facts'}
                              </span>
                              {isInspecting ? (
                                <ChevronUp
                                  className="h-3 w-3"
                                  aria-hidden="true"
                                />
                              ) : (
                                <ChevronDown
                                  className="h-3 w-3"
                                  aria-hidden="true"
                                />
                              )}
                            </button>

                            <button
                              type="button"
                              onClick={() =>
                                setConfirmDeleteDocId(
                                  isConfirmingDelete ? null : doc.document_id,
                                )
                              }
                              aria-label={`Delete ${doc.filename}`}
                              className="hl-btn-subtle cursor-pointer px-3.5 py-2 text-[11.5px] text-[#f4efe2]/75 hover:border-[#e5484d] hover:text-[#fca5a5]"
                            >
                              <Trash2 className="h-3 w-3" aria-hidden="true" />
                              <span>Delete</span>
                            </button>
                          </div>
                        </div>

                        {isConfirmingDelete && (
                          <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2 rounded-[16px] border border-[#e5484d]/45 bg-[#e5484d]/15 px-4 py-3 font-mono text-[12px] text-[#fca5a5]">
                            <span>
                              Delete this document and cascade-delete all
                              associated extracted facts?
                            </span>
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() =>
                                  handleDeleteDocumentConfirmed(doc.document_id)
                                }
                                className="cursor-pointer rounded-full bg-[#e5484d] px-3.5 py-1.5 font-mono text-[11px] text-[#ffffff] uppercase hover:opacity-90"
                              >
                                Confirm Delete
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteDocId(null)}
                                className="hl-btn-subtle cursor-pointer px-3.5 py-1.5 text-[11px]"
                              >
                                Cancel
                              </button>
                            </div>
                          </div>
                        )}

                        {isInspecting && (
                          <div className="mt-4 space-y-2 border-t border-[#f4efe2]/12 pt-4">
                            {inspectedFacts.length === 0 ? (
                              <p className="font-mono text-[12px] text-[#f4efe2]/55">
                                No facts stored for this document.
                              </p>
                            ) : (
                              inspectedFacts.map((fact) => (
                                <div
                                  key={fact.fact_id}
                                  className="flex flex-wrap items-center justify-between gap-2 rounded-[14px] border border-[#f4efe2]/10 bg-[#f4efe2]/[0.03] px-3.5 py-2.5 font-mono text-[12px]"
                                >
                                  <div className="min-w-0">
                                    <span className="font-medium text-[#f4efe2]">
                                      {fact.fact_label}:{' '}
                                    </span>
                                    <span className="text-[#f4efe2]/72">
                                      {fact.fact_value}
                                    </span>
                                  </div>
                                  <span
                                    className={`rounded-full px-2.5 py-0.5 font-mono text-[10px] uppercase ${
                                      fact.approval_status === 'approved'
                                        ? 'bg-[#f4efe2]/[0.05] text-[#D9FE9A]'
                                        : fact.approval_status === 'rejected'
                                          ? 'bg-[#f4efe2]/10 text-[#f4efe2]/55'
                                          : 'bg-[#f5b324]/15 text-[#fde68a]'
                                    }`}
                                  >
                                    {fact.approval_status}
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
          <div className="hl-card p-7 sm:p-9">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h3 className="text-[24px] text-[#f4efe2]">
                  Saved Personal Facts &mdash; Active for Extension Autofill (
                  {approvedFacts.length})
                </h3>
                <p className="mt-1 font-mono text-[13.5px] text-[#f4efe2]/72">
                  Only explicitly approved facts are retrieved by your linked
                  HireLoop AI Chrome Extension.
                </p>
              </div>
              <span className="inline-flex w-fit items-center gap-1.5 rounded-full border border-[#f4efe2]/14 bg-[#f4efe2]/[0.05] px-3.5 py-1 font-mono text-[11px] text-[#D9FE9A] uppercase">
                <span className="h-1.5 w-1.5 rounded-full bg-[#D9FE9A]" />
                <span>Approved Only</span>
              </span>
            </div>

            {approvedFacts.length === 0 ? (
              <div className="mt-5 rounded-[24px] border border-dashed border-[#f4efe2]/16 bg-transparent p-6 text-center font-mono text-[13.5px] text-[#f4efe2]/68">
                No approved personal facts saved yet. Upload a document and
                approve extracted facts above.
              </div>
            ) : (
              <div className="mt-5 overflow-x-auto">
                <table className="w-full border-collapse text-left font-mono text-[13px]">
                  <thead>
                    <tr className="border-b border-[#f4efe2]/12 text-[11px] tracking-[0.06em] text-[#7FB59A] uppercase">
                      <th className="py-3 pr-4 font-normal">Fact</th>
                      <th className="py-3 pr-4 font-normal">Approved Value</th>
                      <th className="py-3 pr-4 font-normal">Source Document</th>
                      <th className="py-3 text-right font-normal">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#f4efe2]/10">
                    {approvedFacts.map((fact) => (
                      <tr key={fact.fact_id}>
                        <td className="py-3.5 pr-4 font-medium text-[#f4efe2]">
                          {fact.fact_label}
                        </td>
                        <td className="py-3.5 pr-4 text-[#f4efe2]/75">
                          {fact.fact_value}
                        </td>
                        <td className="py-3.5 pr-4">
                          <span className="inline-block rounded-full border border-[#f4efe2]/14 bg-[#f4efe2]/[0.03] px-3 py-0.5 text-[11px] text-[#f4efe2]/75">
                            {fact.source_filename || 'Personal Vault'}
                          </span>
                        </td>
                        <td className="py-3.5 text-right">
                          <button
                            type="button"
                            onClick={() =>
                              handleDeleteApprovedFact(fact.fact_id)
                            }
                            disabled={busyFactId === fact.fact_id}
                            className="hl-btn-subtle cursor-pointer px-3.5 py-1.5 text-[11px] text-[#f4efe2]/75 hover:border-[#e5484d] hover:text-[#fca5a5]"
                          >
                            <Trash2 className="h-3 w-3" aria-hidden="true" />
                            <span>Delete</span>
                          </button>
                        </td>
                      </tr>
                    ))}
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
