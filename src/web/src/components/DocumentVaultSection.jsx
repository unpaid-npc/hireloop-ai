import {
  AlertCircle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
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
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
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

export default function DocumentVaultSection() {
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

      // Load pending_review facts for any document reporting pending_facts_count > 0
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

  // Automatic live nonce-verified extension probe + link status check whenever signed in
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
      // If user linked via popup Manual Link Code in mock mode, align mock status once verified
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
      // Step 1: Mint short-lived one-time link code (120s TTL)
      const startRes = await startExtensionLink(accessToken, {
        apiMode,
        apiBaseUrl,
      });
      const linkCode = startRes?.link_code;
      if (!linkCode) {
        throw new Error('Backend did not issue an extension link code.');
      }

      setManualLinkCode(linkCode);

      // Step 2: Deliver code over origin-locked, nonce-verified bridge to extension background.js
      const bridgeRes = await sendLinkCodeToExtension(linkCode);
      if (!bridgeRes.ok || !bridgeRes.linked) {
        setShowManualFallback(true);
        throw new Error(
          bridgeRes.error ||
            'Automatic bridge handshake did not complete. Paste the manual link code in the extension Advanced Config.',
        );
      }

      // Step 3: Verify backend/adapter link status (never trust an unverified page flag alone)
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

      // Step 4: Load documents/facts and push initial vault sync to extension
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

      // Initialize editable draft values for newly extracted pending facts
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
          fact_value: (
            factDraftValues[fact.fact_id] ?? fact.fact_value
          ).trim() || fact.fact_value,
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
      className="mx-auto max-w-[1200px] scroll-mt-24 px-4 py-20"
    >
      {/* Section Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="font-mono text-[11px] tracking-[0.073em] text-[#9c9c9d] uppercase">
            Personal Document Vault
          </p>
          <h2
            id="hl-vault-heading"
            className="mt-2 text-[28px] leading-[1.15] font-medium tracking-[-0.01em] text-white sm:text-[32px]"
          >
            Upload once. Review every fact. Autofill anywhere.
          </h2>
          <p className="mt-2 max-w-[640px] text-[15px] leading-relaxed text-[#9c9c9d]">
            Store resumes, cover letters, and personal records (such as
            parent&apos;s name or permanent address) in a private,
            extension-verified vault used strictly for per-user retrieval.
          </p>
        </div>

        {/* 3-Step Verification Progress Pill */}
        <div className="flex flex-wrap items-center gap-1.5 font-mono text-[10.5px]">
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
              className={`inline-flex items-center gap-1.5 rounded-[6px] border px-2 py-1 ${
                step.ok
                  ? 'border-[#59d499]/35 bg-[#59d499]/10 text-[#59d499]'
                  : 'border-[#2f3031] bg-[#111214] text-[#9c9c9d]'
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
        <div className="hl-key-shadow mt-8 rounded-[16px] bg-[#07080a] p-6 sm:p-8">
          <div className="flex flex-col gap-6 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-4">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-[#2f3031] bg-[#111214] text-[#e6e6e6]">
                <Lock className="h-5 w-5" aria-hidden="true" />
              </span>
              <div>
                <h3 className="text-[18px] font-medium text-white">
                  Sign in to unlock your Personal Document Vault
                </h3>
                <p className="mt-1.5 max-w-[540px] text-[14px] leading-relaxed text-[#9c9c9d]">
                  Document upload and fact management stay locked until you sign
                  in and verify your HireLoop AI Chrome Extension connection.
                  Files are used strictly for per-user information retrieval —
                  never to train AI models.
                </p>
              </div>
            </div>

            <div className="flex shrink-0 flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => openAuth('login')}
                className="hl-btn-mist cursor-pointer px-4 py-2.5 text-[13.5px]"
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => openAuth('signup')}
                className="cursor-pointer rounded-[8px] border border-[#2f3031] bg-[#111214] px-4 py-2.5 text-[13.5px] font-medium text-[#e6e6e6] transition hover:border-[#454647] hover:text-white"
              >
                Create Account
              </button>
            </div>
          </div>
        </div>
      )}

      {/* GATE 2: RELIABLE EXTENSION DETECTION */}
      {isAuthenticated && !extensionState.installed && (
        <div className="hl-key-shadow mt-8 rounded-[16px] bg-[#07080a] p-6 sm:p-8">
          <div className="flex flex-col gap-6 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-4">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-[#2f3031] bg-[#111214] text-[#e6e6e6]">
                <Puzzle className="h-5 w-5" aria-hidden="true" />
              </span>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-[18px] font-medium text-white">
                    {!extensionState.checked
                      ? 'Checking for HireLoop AI Chrome Extension...'
                      : 'Install the HireLoop AI Extension to unlock Document Upload'}
                  </h3>
                  <span className="rounded-[6px] bg-[#1b1c1e] px-2 py-0.5 font-mono text-[10.5px] text-[#9c9c9d]">
                    Gate 2 of 3
                  </span>
                </div>
                <p className="mt-1.5 max-w-[580px] text-[14px] leading-relaxed text-[#9c9c9d]">
                  Document upload controls stay hidden until the live extension
                  answers a fresh cryptographic nonce handshake on this origin.
                  Load{' '}
                  <code className="rounded bg-[#111214] px-1.5 py-0.5 text-[12px] text-[#e6e6e6]">
                    src/extension/.output/chrome-mv3
                  </code>{' '}
                  in Chrome, then click Re-check Extension.
                </p>
              </div>
            </div>

            <div className="flex shrink-0 flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={handleRecheckExtension}
                disabled={isCheckingExt}
                className="hl-btn-mist inline-flex cursor-pointer items-center gap-2 px-4 py-2.5 text-[13.5px]"
              >
                <RefreshCw
                  className={`h-4 w-4 ${isCheckingExt ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                <span>
                  {isCheckingExt ? 'Checking...' : 'Re-check Extension'}
                </span>
              </button>
              <a
                href="#install"
                className="inline-flex items-center rounded-[8px] border border-[#2f3031] bg-[#111214] px-4 py-2.5 text-[13.5px] font-medium text-[#e6e6e6] transition hover:border-[#454647] hover:text-white"
              >
                Install Guide
              </a>
            </div>
          </div>

          {gateError && (
            <div
              role="alert"
              className="mt-4 flex items-start gap-2 rounded-[8px] border border-[#ff6363]/40 bg-[#452324]/70 px-3.5 py-2.5 text-[12.5px] text-white"
            >
              <AlertCircle
                className="mt-0.5 h-4 w-4 shrink-0 text-[#ff6363]"
                aria-hidden="true"
              />
              <span>{gateError}</span>
            </div>
          )}
        </div>
      )}

      {/* GATE 3: BACKEND-VERIFIED ACCOUNT LINKING */}
      {isAuthenticated && extensionState.installed && !linkStatus.linked && (
        <div className="hl-key-shadow mt-8 rounded-[16px] bg-[#07080a] p-6 sm:p-8">
          <div className="flex flex-col gap-6 sm:flex-row sm:items-start sm:justify-between">
            <div className="flex items-start gap-4">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-[#59d499]/35 bg-[#59d499]/10 text-[#59d499]">
                <Link2 className="h-5 w-5" aria-hidden="true" />
              </span>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-[18px] font-medium text-white">
                    Connect &amp; Verify your Chrome Extension
                  </h3>
                  <span className="rounded-[6px] border border-[#59d499]/30 bg-[#59d499]/10 px-2 py-0.5 font-mono text-[10.5px] text-[#59d499]">
                    Detected v{extensionState.version || '0.1.0'}
                  </span>
                </div>
                <p className="mt-1.5 max-w-[580px] text-[14px] leading-relaxed text-[#9c9c9d]">
                  Pair your signed-in account with the detected HireLoop AI
                  extension using a one-time 2-minute link code. Scoped tokens
                  are stored strictly inside the extension&apos;s background
                  storage and never exposed to web pages.
                </p>
              </div>
            </div>

            <div className="flex shrink-0 flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={handleConnectAndVerifyExtension}
                disabled={isLinking}
                className="hl-btn-mist inline-flex cursor-pointer items-center gap-2 px-4 py-2.5 text-[13.5px]"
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
              className="mt-4 flex items-start gap-2 rounded-[8px] border border-[#ff6363]/40 bg-[#452324]/70 px-3.5 py-2.5 text-[12.5px] text-white"
            >
              <AlertCircle
                className="mt-0.5 h-4 w-4 shrink-0 text-[#ff6363]"
                aria-hidden="true"
              />
              <span>{gateError}</span>
            </div>
          )}

          {/* Collapsible Manual Link Code Fallback */}
          <div className="mt-5 border-t border-white/[0.08] pt-4">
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
              className="inline-flex cursor-pointer items-center gap-1.5 font-mono text-[11.5px] text-[#9c9c9d] transition hover:text-white"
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
              <div className="mt-3 rounded-[10px] border border-[#2f3031] bg-[#111214] p-3.5">
                <p className="text-[12.5px] text-[#9c9c9d]">
                  If a browser policy blocks automatic postMessage linking, copy
                  this 2-minute code into the extension popup (
                  <span className="text-[#e6e6e6]">
                    Advanced → Config → Enter Manual Link Code
                  </span>
                  ), then click Re-check Link.
                </p>

                <div className="mt-2.5 flex flex-wrap items-center gap-2">
                  <code className="rounded-[6px] border border-[#2f3031] bg-[#07080a] px-3 py-1.5 font-mono text-[12.5px] text-white">
                    {manualLinkCode || 'Click Generate Code'}
                  </code>

                  {manualLinkCode && (
                    <button
                      type="button"
                      onClick={async () => {
                        const ok = await copyTextToClipboard(manualLinkCode);
                        if (ok) {
                          setCopiedManualCode(true);
                          window.setTimeout(() => setCopiedManualCode(false), 1500);
                        }
                      }}
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-[8px] border border-[#363739] bg-[#1b1c1e] px-3 py-1.5 text-[12px] font-medium text-[#e6e6e6] hover:border-[#9c9c9d] hover:text-white"
                    >
                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{copiedManualCode ? 'Copied' : 'Copy Code'}</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={handleGenerateManualCode}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-[8px] border border-[#2f3031] bg-[#07080a] px-3 py-1.5 text-[12px] text-[#9c9c9d] hover:border-[#454647] hover:text-white"
                  >
                    <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>New Code</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleRecheckExtension}
                    disabled={isCheckingExt}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-[8px] border border-[#59d499]/35 bg-[#59d499]/10 px-3 py-1.5 text-[12px] font-medium text-[#59d499] hover:bg-[#59d499]/20"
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
          <div className="hl-key-shadow flex flex-col gap-3 rounded-[16px] bg-[#07080a] px-5 py-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="inline-flex items-center gap-1.5 rounded-[6px] border border-[#59d499]/35 bg-[#59d499]/10 px-2.5 py-1 font-mono text-[11px] font-medium text-[#59d499]">
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>
                  Extension Connected (v
                  {extensionState.version ||
                    linkStatus.extension_version ||
                    '0.1.0'}
                  )
                </span>
              </span>

              <span className="inline-flex items-center gap-1.5 rounded-[6px] bg-[#1b1c1e] px-2.5 py-1 font-mono text-[11px] text-[#e6e6e6]">
                <ShieldCheck
                  className="h-3.5 w-3.5 text-[#59d499]"
                  aria-hidden="true"
                />
                <span>
                  Per-user retrieval only · Never used to train AI models ·
                  Delete anytime
                </span>
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {syncNotice && (
                <span className="font-mono text-[11px] text-[#59d499]">
                  {syncNotice}
                </span>
              )}

              <button
                type="button"
                onClick={() => refreshVaultData(true)}
                disabled={isSyncing}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-[8px] border border-[#2f3031] bg-[#111214] px-3 py-1.5 text-[12px] font-medium text-[#e6e6e6] transition hover:border-[#454647] hover:text-white disabled:opacity-50"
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
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-[8px] border border-[#2f3031] bg-[#111214] px-3 py-1.5 text-[12px] font-medium text-[#9c9c9d] transition hover:border-[#ff6363]/50 hover:text-white"
              >
                <Unlink className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Disconnect</span>
              </button>
            </div>
          </div>

          {vaultError && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-[8px] border border-[#ff6363]/40 bg-[#452324]/70 px-4 py-3 text-[13px] text-white"
            >
              <AlertCircle
                className="mt-0.5 h-4 w-4 shrink-0 text-[#ff6363]"
                aria-hidden="true"
              />
              <span>{vaultError}</span>
            </div>
          )}

          {/* Pending Fact Review Panel (shown whenever any document has pending_review facts) */}
          {allPendingFacts.length > 0 && (
            <div className="hl-key-shadow rounded-[16px] border border-amber-400/25 bg-[#07080a] p-6">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="rounded-[6px] border border-amber-400/35 bg-amber-500/15 px-2 py-0.5 font-mono text-[10.5px] font-medium text-amber-200">
                      Review Required ({allPendingFacts.length})
                    </span>
                    <h3 className="text-[16px] font-medium text-white">
                      Pending Extracted Facts
                    </h3>
                  </div>
                  <p className="mt-1 text-[13px] text-[#9c9c9d]">
                    Extracted values stay inactive until you explicitly edit,
                    approve, or reject them.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={handleApproveAllPending}
                  disabled={busyFactId !== null}
                  className="hl-btn-mist inline-flex shrink-0 cursor-pointer items-center gap-1.5 px-3.5 py-2 text-[12.5px]"
                >
                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>
                    {busyFactId === 'ALL' ? 'Approving...' : 'Approve All'}
                  </span>
                </button>
              </div>

              <div className="mt-4 space-y-3">
                {allPendingFacts.map(({ docId, fact }) => {
                  const draftVal =
                    factDraftValues[fact.fact_id] ?? fact.fact_value;
                  return (
                    <div
                      key={fact.fact_id}
                      className="rounded-[10px] border border-[#2f3031] bg-[#111214] p-3.5"
                    >
                      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-[13px] font-medium text-white">
                              {fact.fact_label}
                            </span>
                            <span className="rounded-[6px] bg-[#1b1c1e] px-2 py-0.5 font-mono text-[10px] text-[#9c9c9d]">
                              {fact.source_filename}
                            </span>
                          </div>
                          {fact.source_excerpt && (
                            <p className="mt-1 font-mono text-[11px] text-[#6a6b6c]">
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
                            className="hl-input-well mt-2 w-full px-3 py-1.5 font-mono text-[12.5px]"
                          />
                        </div>

                        <div className="flex shrink-0 items-center gap-2 sm:self-end">
                          <button
                            type="button"
                            onClick={() =>
                              handleReviewSingleFact(docId, fact, 'approved')
                            }
                            disabled={busyFactId !== null}
                            className="inline-flex cursor-pointer items-center gap-1 rounded-[8px] border border-[#59d499]/40 bg-[#59d499]/15 px-3 py-1.5 text-[12px] font-medium text-[#59d499] hover:bg-[#59d499]/25 disabled:opacity-50"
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
                            className="inline-flex cursor-pointer items-center gap-1 rounded-[8px] border border-[#2f3031] bg-[#07080a] px-3 py-1.5 text-[12px] font-medium text-[#9c9c9d] hover:border-[#ff6363]/50 hover:text-white disabled:opacity-50"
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

          {/* Main 2-Column Vault Grid: Upload Card + Uploaded Documents List */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Upload Document Card */}
            <form
              onSubmit={handleUploadDocument}
              className="hl-key-shadow flex flex-col justify-between rounded-[16px] bg-[#07080a] p-6 lg:col-span-5"
            >
              <div>
                <div className="flex items-center gap-2">
                  <UploadCloud
                    className="h-4 w-4 text-[#e6e6e6]"
                    aria-hidden="true"
                  />
                  <h3 className="text-[16px] font-medium text-white">
                    Upload Personal Document
                  </h3>
                </div>
                <p className="mt-1 text-[13px] text-[#9c9c9d]">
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
                  className={`mt-4 rounded-[12px] border border-dashed p-5 text-center transition ${
                    isDragging
                      ? 'border-[#e6e6e6] bg-[#1b1c1e]/70'
                      : 'border-[#363739] bg-[#111214]/80 hover:border-[#6a6b6c]'
                  }`}
                >
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".pdf,.docx,.txt,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain"
                    onChange={(e) => handleSelectFile(e.target.files?.[0] || null)}
                    className="hidden"
                  />

                  <FolderLock
                    className="mx-auto h-6 w-6 text-[#9c9c9d]"
                    aria-hidden="true"
                  />

                  {selectedFile ? (
                    <div className="mt-2">
                      <p className="truncate font-mono text-[12.5px] font-medium text-white">
                        {selectedFile.name}
                      </p>
                      <p className="mt-0.5 font-mono text-[11px] text-[#59d499]">
                        {formatBytes(selectedFile.size)} · Ready to extract
                      </p>
                    </div>
                  ) : (
                    <p className="mt-2 text-[13px] text-[#e6e6e6]">
                      Drop a file here, or browse from your device
                    </p>
                  )}

                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="mt-3 cursor-pointer rounded-[8px] border border-[#2f3031] bg-[#07080a] px-3 py-1.5 text-[12px] font-medium text-[#e6e6e6] hover:border-[#454647] hover:text-white"
                  >
                    {selectedFile ? 'Choose Another File' : 'Select File'}
                  </button>

                  <p className="mt-3 font-mono text-[10.5px] text-[#6a6b6c]">
                    Allowed: .pdf, .docx, .txt · Max 5 MB · Max 15 pages / 50k
                    chars
                  </p>
                </div>

                {/* Category Selector */}
                <div className="mt-4">
                  <label
                    htmlFor="hl-doc-category"
                    className="block font-mono text-[10.5px] tracking-wider text-[#9c9c9d] uppercase"
                  >
                    Document Category
                  </label>
                  <select
                    id="hl-doc-category"
                    value={docCategory}
                    onChange={(e) => setDocCategory(e.target.value)}
                    className="hl-input-well mt-1.5 w-full bg-[#111214] px-3 py-2 text-[13.5px] text-white"
                  >
                    {CATEGORY_OPTIONS.map((opt) => (
                      <option
                        key={opt.value}
                        value={opt.value}
                        className="bg-[#111214] text-white"
                      >
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                {uploadError && (
                  <div
                    role="alert"
                    className="mt-3 flex items-start gap-2 rounded-[8px] border border-[#ff6363]/40 bg-[#452324]/70 px-3 py-2 text-[12px] text-white"
                  >
                    <AlertCircle
                      className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#ff6363]"
                      aria-hidden="true"
                    />
                    <span>{uploadError}</span>
                  </div>
                )}
              </div>

              <button
                type="submit"
                disabled={isUploading || !selectedFile}
                className="hl-btn-mist mt-5 flex w-full cursor-pointer items-center justify-center gap-2 px-4 py-2.5 text-[13.5px]"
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
            <div className="hl-key-shadow rounded-[16px] bg-[#07080a] p-6 lg:col-span-7">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <FileText
                    className="h-4 w-4 text-[#e6e6e6]"
                    aria-hidden="true"
                  />
                  <h3 className="text-[16px] font-medium text-white">
                    Uploaded Documents ({documents.length})
                  </h3>
                </div>
                <span className="font-mono text-[11px] text-[#9c9c9d]">
                  {apiMode === 'mock' ? 'Contract Mock v1.1' : 'Live Vault'}
                </span>
              </div>

              {documents.length === 0 ? (
                <div className="mt-4 rounded-[12px] border border-dashed border-[#2f3031] bg-[#111214]/70 p-6 text-center text-[13px] text-[#9c9c9d]">
                  No documents uploaded yet. Upload a .pdf, .docx, or .txt file
                  to extract personal facts for review.
                </div>
              ) : (
                <ul className="mt-4 space-y-3">
                  {documents.map((doc) => {
                    const isInspecting = inspectedDocId === doc.document_id;
                    const isConfirmingDelete =
                      confirmDeleteDocId === doc.document_id;
                    return (
                      <li
                        key={doc.document_id}
                        className="rounded-[12px] border border-white/[0.08] bg-[#111214] p-3.5"
                      >
                        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="truncate text-[13.5px] font-medium text-white">
                                {doc.filename}
                              </span>
                              <span className="rounded-[6px] bg-[#1b1c1e] px-2 py-0.5 font-mono text-[10px] text-[#e6e6e6]">
                                {CATEGORY_LABEL_MAP[doc.doc_category] ||
                                  'Document'}
                              </span>
                            </div>

                            <div className="mt-1 flex flex-wrap items-center gap-2 font-mono text-[11px] text-[#9c9c9d]">
                              <span>{formatBytes(doc.size_bytes)}</span>
                              <span>·</span>
                              <span className="text-[#59d499]">
                                {doc.approved_facts_count} approved
                              </span>
                              {doc.pending_facts_count > 0 && (
                                <>
                                  <span>·</span>
                                  <span className="text-amber-300">
                                    {doc.pending_facts_count} pending review
                                  </span>
                                </>
                              )}
                            </div>
                          </div>

                          <div className="flex shrink-0 items-center gap-2">
                            <button
                              type="button"
                              onClick={() =>
                                handleToggleInspectDocument(doc.document_id)
                              }
                              className="inline-flex cursor-pointer items-center gap-1 rounded-[8px] border border-[#2f3031] bg-[#07080a] px-2.5 py-1.5 text-[11.5px] font-medium text-[#e6e6e6] hover:border-[#454647] hover:text-white"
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
                              className="inline-flex cursor-pointer items-center gap-1 rounded-[8px] border border-[#2f3031] bg-[#07080a] px-2.5 py-1.5 text-[11.5px] text-[#9c9c9d] hover:border-[#ff6363]/50 hover:text-[#ff6363]"
                            >
                              <Trash2 className="h-3 w-3" aria-hidden="true" />
                              <span>Delete</span>
                            </button>
                          </div>
                        </div>

                        {isConfirmingDelete && (
                          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-[8px] border border-[#ff6363]/35 bg-[#452324]/60 px-3 py-2 text-[12px] text-white">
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
                                className="cursor-pointer rounded-[6px] bg-[#ff6363] px-2.5 py-1 text-[11.5px] font-medium text-[#040506] hover:opacity-90"
                              >
                                Confirm Delete
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteDocId(null)}
                                className="cursor-pointer rounded-[6px] border border-[#2f3031] bg-[#07080a] px-2.5 py-1 text-[11.5px] text-[#e6e6e6]"
                              >
                                Cancel
                              </button>
                            </div>
                          </div>
                        )}

                        {isInspecting && (
                          <div className="mt-3 space-y-1.5 border-t border-white/[0.08] pt-3">
                            {inspectedFacts.length === 0 ? (
                              <p className="text-[12px] text-[#6a6b6c]">
                                No facts stored for this document.
                              </p>
                            ) : (
                              inspectedFacts.map((fact) => (
                                <div
                                  key={fact.fact_id}
                                  className="flex flex-wrap items-center justify-between gap-2 rounded-[8px] bg-[#07080a] px-3 py-2 text-[12px]"
                                >
                                  <div className="min-w-0">
                                    <span className="font-medium text-white">
                                      {fact.fact_label}:{' '}
                                    </span>
                                    <span className="font-mono text-[#e6e6e6]">
                                      {fact.fact_value}
                                    </span>
                                  </div>
                                  <span
                                    className={`rounded-[6px] px-1.5 py-0.5 font-mono text-[10px] ${
                                      fact.approval_status === 'approved'
                                        ? 'bg-[#59d499]/15 text-[#59d499]'
                                        : fact.approval_status === 'rejected'
                                          ? 'bg-[#1b1c1e] text-[#6a6b6c]'
                                          : 'bg-amber-500/15 text-amber-300'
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
          <div className="hl-key-shadow rounded-[16px] bg-[#07080a] p-6">
            <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h3 className="text-[16px] font-medium text-white">
                  Saved Personal Facts — Active for Extension Autofill (
                  {approvedFacts.length})
                </h3>
                <p className="mt-0.5 text-[13px] text-[#9c9c9d]">
                  Only explicitly approved facts are retrieved by your linked
                  HireLoop AI Chrome Extension.
                </p>
              </div>
              <span className="rounded-[6px] bg-[#1b1c1e] px-2.5 py-1 font-mono text-[10.5px] text-[#59d499]">
                Approved Only
              </span>
            </div>

            {approvedFacts.length === 0 ? (
              <div className="mt-4 rounded-[12px] border border-dashed border-[#2f3031] bg-[#111214]/70 p-5 text-center text-[13px] text-[#9c9c9d]">
                No approved personal facts saved yet. Upload a document and
                approve extracted facts above.
              </div>
            ) : (
              <div className="mt-4 overflow-x-auto">
                <table className="w-full border-collapse text-left text-[13px]">
                  <thead>
                    <tr className="border-b border-white/[0.08] font-mono text-[10.5px] tracking-wider text-[#9c9c9d] uppercase">
                      <th className="py-2.5 pr-4 font-medium">Fact</th>
                      <th className="py-2.5 pr-4 font-medium">Approved Value</th>
                      <th className="py-2.5 pr-4 font-medium">Source Document</th>
                      <th className="py-2.5 text-right font-medium">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.06]">
                    {approvedFacts.map((fact) => (
                      <tr key={fact.fact_id}>
                        <td className="py-3 pr-4 font-medium text-white">
                          {fact.fact_label}
                        </td>
                        <td className="py-3 pr-4 font-mono text-[12.5px] text-[#e6e6e6]">
                          {fact.fact_value}
                        </td>
                        <td className="py-3 pr-4">
                          <span className="inline-block rounded-[6px] bg-[#1b1c1e] px-2 py-0.5 font-mono text-[10.5px] text-[#9c9c9d]">
                            {fact.source_filename || 'Personal Vault'}
                          </span>
                        </td>
                        <td className="py-3 text-right">
                          <button
                            type="button"
                            onClick={() => handleDeleteApprovedFact(fact.fact_id)}
                            disabled={busyFactId === fact.fact_id}
                            className="inline-flex cursor-pointer items-center gap-1 rounded-[6px] border border-[#2f3031] bg-[#111214] px-2.5 py-1 text-[11.5px] text-[#9c9c9d] hover:border-[#ff6363]/50 hover:text-[#ff6363] disabled:opacity-45"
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
