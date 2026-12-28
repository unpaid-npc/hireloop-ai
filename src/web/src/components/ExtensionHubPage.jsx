import {
  AlertCircle,
  CheckCircle2,
  Download,
  ExternalLink,
  FolderLock,
  Link2,
  Loader2,
  Puzzle,
  RefreshCw,
  ShieldCheck,
  Unlink,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';

import { useAuth } from '../context/useAuth.js';
import {
  confirmMockExtensionLink,
  getExtensionLinkStatus,
  listApprovedFacts,
  listDocuments,
  revokeExtensionLink,
  startExtensionLink,
} from '../services/apiAdapter.js';
import {
  detectExtension,
  sendLinkCodeToExtension,
  syncVaultToExtension,
  unlinkExtensionViaBridge,
} from '../services/extensionBridge.js';
import ExtensionInstallGuide from './ExtensionInstallGuide.jsx';
import WireframeEllipsoid from './WireframeEllipsoid.jsx';

const EVERYDAY_STEPS = [
  {
    tag: '01 · OPEN',
    title: 'Visit any career portal',
    body: 'Open a Greenhouse, Workday, Lever, Ashby, or custom company application form in Chrome.',
  },
  {
    tag: '02 · FILL',
    title: 'Click Autofill Page',
    body: 'Open the HireLoop AI popup to fill verified fields and attach your resume PDF automatically.',
  },
  {
    tag: '03 · REVIEW',
    title: 'Verify & Save to Tracker',
    body: 'Review every field yourself, submit manually, and log the job into your Career Job Portal in one click.',
  },
];

export default function ExtensionHubPage({ onNavigate }) {
  const { accessToken, apiMode, apiBaseUrl } = useAuth();

  const [extState, setExtState] = useState({
    checking: true,
    installed: false,
    version: null,
  });
  const [linkStatus, setLinkStatus] = useState({
    linked: false,
    linked_at: null,
  });
  const [vaultStats, setVaultStats] = useState({
    documents: [],
    factsCount: 0,
  });
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(null);

  const loadStatus = useCallback(async () => {
    setExtState((p) => ({ ...p, checking: true }));
    const [pingRes, statusRes, docsRes, factsRes] = await Promise.all([
      detectExtension().catch(() => ({ installed: false })),
      getExtensionLinkStatus(accessToken, { apiMode, apiBaseUrl }).catch(() => ({
        linked: false,
      })),
      listDocuments(accessToken, { apiMode, apiBaseUrl }).catch(() => ({
        documents: [],
      })),
      listApprovedFacts(accessToken, { apiMode, apiBaseUrl }).catch(() => ({
        facts: [],
      })),
    ]);

    setExtState({
      checking: false,
      installed: Boolean(pingRes?.installed),
      version: pingRes?.version || null,
    });
    setLinkStatus({
      linked: Boolean(statusRes?.linked || pingRes?.linked),
      linked_at: statusRes?.linked_at || pingRes?.linkedAt || null,
    });
    setVaultStats({
      documents: Array.isArray(docsRes?.documents) ? docsRes.documents : [],
      factsCount: Array.isArray(factsRes?.facts) ? factsRes.facts.length : 0,
    });
  }, [accessToken, apiMode, apiBaseUrl]);

  useEffect(() => {
    let active = true;
    Promise.all([
      detectExtension().catch(() => ({ installed: false })),
      getExtensionLinkStatus(accessToken, { apiMode, apiBaseUrl }).catch(() => ({
        linked: false,
      })),
      listDocuments(accessToken, { apiMode, apiBaseUrl }).catch(() => ({
        documents: [],
      })),
      listApprovedFacts(accessToken, { apiMode, apiBaseUrl }).catch(() => ({
        facts: [],
      })),
    ]).then(([pingRes, statusRes, docsRes, factsRes]) => {
      if (!active) return;
      setExtState({
        checking: false,
        installed: Boolean(pingRes?.installed),
        version: pingRes?.version || null,
      });
      setLinkStatus({
        linked: Boolean(statusRes?.linked || pingRes?.linked),
        linked_at: statusRes?.linked_at || pingRes?.linkedAt || null,
      });
      setVaultStats({
        documents: Array.isArray(docsRes?.documents) ? docsRes.documents : [],
        factsCount: Array.isArray(factsRes?.facts) ? factsRes.facts.length : 0,
      });
    });
    return () => {
      active = false;
    };
  }, [accessToken, apiMode, apiBaseUrl]);

  async function handleConnectExtension() {
    setBusy(true);
    setMessage(null);
    try {
      const started = await startExtensionLink(accessToken, {
        apiMode,
        apiBaseUrl,
      });
      const exchange = await sendLinkCodeToExtension(started.link_code);
      if (!exchange?.ok || !exchange?.linked) {
        setMessage({
          kind: 'error',
          text:
            exchange?.error ||
            'Could not reach the Chrome Extension. Download and load the extension below, then click Refresh Status.',
        });
        return;
      }
      if (apiMode === 'mock') {
        confirmMockExtensionLink(accessToken, {
          linkCode: started.link_code,
          extensionVersion: exchange.extensionVersion,
          linkedAt: exchange.linkedAt,
        });
      }
      const [docsRes, factsRes] = await Promise.all([
        listDocuments(accessToken, { apiMode, apiBaseUrl }).catch(() => ({
          documents: [],
        })),
        listApprovedFacts(accessToken, { apiMode, apiBaseUrl }).catch(() => ({
          facts: [],
        })),
      ]);
      await syncVaultToExtension({
        documents: docsRes?.documents || [],
        approvedFacts: factsRes?.facts || [],
      }).catch(() => {});

      setMessage({
        kind: 'success',
        text: 'Chrome Extension connected and synced with your Personal Document Vault.',
      });
      await loadStatus();
    } catch (err) {
      setMessage({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Connection failed.',
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleDisconnect() {
    setBusy(true);
    setMessage(null);
    try {
      await Promise.all([
        revokeExtensionLink(accessToken, { apiMode, apiBaseUrl }).catch(
          () => {},
        ),
        unlinkExtensionViaBridge().catch(() => {}),
      ]);
      setMessage({
        kind: 'success',
        text: 'Browser Extension disconnected from this account.',
      });
      await loadStatus();
    } finally {
      setBusy(false);
    }
  }

  async function handleResetServerLink() {
    setBusy(true);
    setMessage(null);
    try {
      await revokeExtensionLink(accessToken, { apiMode, apiBaseUrl }).catch(
        () => {},
      );
      setMessage({
        kind: 'success',
        text: 'Cleared previous server link. Load the Chrome Extension below and connect again when ready.',
      });
      await loadStatus();
    } finally {
      setBusy(false);
    }
  }

  function scrollToInstallGuide() {
    if (typeof document === 'undefined') {
      return;
    }
    const target = document.getElementById('install-guide');
    if (target) {
      const prefersReducedMotion = window.matchMedia?.(
        '(prefers-reduced-motion: reduce)',
      ).matches;
      target.scrollIntoView({
        behavior: prefersReducedMotion ? 'auto' : 'smooth',
        block: 'start',
      });
    }
  }

  const isConnected = extState.installed && linkStatus.linked;
  const isInitialProbe =
    extState.checking && !extState.installed && !linkStatus.linked;

  const statusTagClass = isConnected
    ? 'hl-meta-tag hl-meta-tag-green hl-tabular'
    : extState.installed
      ? 'hl-meta-tag hl-meta-tag-amber hl-tabular'
      : isInitialProbe
        ? 'hl-meta-tag hl-meta-tag-blue hl-tabular'
        : 'hl-meta-tag hl-tabular';

  const statusLabel = isConnected
    ? 'Connected'
    : extState.installed
      ? 'Installed · Not Linked'
      : isInitialProbe
        ? 'Checking...'
        : 'Not Detected';

  return (
    <section className="mx-auto max-w-[1432px] px-4 py-6 sm:px-10">
      {/* M11: Wireframe Ellipsoid Product Hero */}
      <div className="hl-portal-surface relative overflow-hidden p-6 sm:p-11">
        <div className="grid grid-cols-1 items-center gap-8 lg:grid-cols-12 lg:gap-10">
          <div className="min-w-0 lg:col-span-7">
            <div className="flex flex-wrap items-center gap-2">
              <span className="hl-meta-tag hl-meta-tag-blue">
                BROWSER EXTENSION &middot; CHROME
              </span>
              <span className="hl-meta-tag hl-tabular">MANIFEST V3</span>
              {extState.version && (
                <span className="hl-meta-tag hl-meta-tag-green hl-tabular">
                  v{extState.version}
                </span>
              )}
            </div>

            <h1 className="mt-4 text-balance text-[32px] leading-[1.14] sm:text-[44px] lg:text-[50px]">
              A smarter way to autofill every career portal
            </h1>

            <p className="mt-3.5 max-w-[580px] font-mono text-[14.5px] leading-[1.54] text-[#4e4d4d] sm:text-[15.5px]">
              Install the HireLoop AI Chrome Extension and connect it to your
              account so your approved Document Vault facts and resumes stay
              ready across every job application tab.
            </p>

            <div className="mt-7 flex flex-col items-stretch gap-2.5 sm:mt-8 sm:flex-row sm:flex-wrap sm:items-center sm:gap-3">
              {!isConnected && extState.installed && (
                <button
                  type="button"
                  onClick={handleConnectExtension}
                  disabled={busy}
                  className="hl-btn-blue w-full cursor-pointer px-7 py-3.5 sm:min-w-[224px] sm:w-auto"
                >
                  {busy ? (
                    <Loader2
                      className="h-4 w-4 shrink-0 animate-spin"
                      aria-hidden="true"
                    />
                  ) : (
                    <Link2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                  )}
                  <span>{busy ? 'Connecting...' : 'Connect Extension'}</span>
                </button>
              )}

              {!extState.installed && (
                <button
                  type="button"
                  onClick={scrollToInstallGuide}
                  className="hl-btn-blue w-full cursor-pointer px-7 py-3.5 sm:w-auto"
                >
                  <Puzzle className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Install Extension</span>
                </button>
              )}

              {isConnected && (
                <button
                  type="button"
                  onClick={() => onNavigate('vault')}
                  className="hl-btn-black w-full cursor-pointer px-7 py-3.5 sm:w-auto"
                >
                  <FolderLock
                    className="h-4 w-4 shrink-0"
                    aria-hidden="true"
                  />
                  <span>Open Document Vault</span>
                </button>
              )}

              <a
                href="/downloads/hireloop-ai-extension.zip"
                download="hireloop-ai-extension.zip"
                className="hl-btn-ghost w-full px-7 py-3.5 sm:w-auto"
              >
                <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Download Extension (.zip)</span>
              </a>
            </div>
          </div>

          <div className="hl-ext-hero-orb min-w-0 lg:col-span-5">
            <WireframeEllipsoid />
          </div>
        </div>
      </div>

      {message && (
        <div
          role={message.kind === 'error' ? 'alert' : 'status'}
          className={`hl-panel-fade mt-6 flex items-start gap-2.5 rounded-[18px] border px-4 py-3.5 font-mono text-[13px] [overflow-wrap:anywhere] sm:px-5 ${
            message.kind === 'success'
              ? 'border-[#34c77b]/55 bg-[#a7fccd]/30 text-[#125835]'
              : 'border-[#e5484d]/50 bg-[#e5484d]/10 text-[#9b2226]'
          }`}
        >
          {message.kind === 'success' ? (
            <CheckCircle2
              className="mt-0.5 h-4 w-4 shrink-0"
              aria-hidden="true"
            />
          ) : (
            <AlertCircle
              className="mt-0.5 h-4 w-4 shrink-0"
              aria-hidden="true"
            />
          )}
          <span className="min-w-0">{message.text}</span>
        </div>
      )}

      {/* Status & Synced Vault Summary Cards */}
      <div className="mt-6 grid gap-6 sm:mt-8 md:grid-cols-2">
        {/* Extension Connection Status Card */}
        <div className="hl-portal-surface flex flex-col justify-between p-6 sm:p-9">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex items-center gap-2.5">
                <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] border border-[rgba(36,36,36,0.11)] bg-[#fcfbfa] text-[#242424] shadow-[inset_0_1px_0_rgba(255,255,255,0.85)]">
                  <Puzzle className="h-4 w-4" aria-hidden="true" />
                </span>
                <h2 className="text-[22px] sm:text-[24px]">Extension Status</h2>
              </div>

              <span
                className={`${statusTagClass} min-w-[116px] justify-center gap-1.5 uppercase`}
              >
                {isInitialProbe ? (
                  <Loader2
                    className="h-3 w-3 shrink-0 animate-spin"
                    aria-hidden="true"
                  />
                ) : (
                  <span
                    aria-hidden="true"
                    className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                      isConnected
                        ? 'bg-[#34c77b]'
                        : extState.installed
                          ? 'bg-[#f5b324]'
                          : 'bg-[#797776]'
                    }`}
                  />
                )}
                <span>{statusLabel}</span>
              </span>
            </div>

            <p className="hl-tabular mt-4 font-mono text-[13.5px] leading-[1.52] text-[#4e4d4d]">
              {isConnected
                ? `Your Chrome Extension (v${extState.version || '0.1.0'}) is linked and ready to autofill job applications.`
                : extState.installed
                  ? 'The HireLoop AI extension is detected in Chrome. Click Connect Extension above to pair it with your account.'
                  : isInitialProbe
                    ? 'Verifying local Chrome Extension bridge and account link status...'
                    : 'Download and load the HireLoop AI Chrome Extension using the 4-step guide below, then click Refresh Status.'}
            </p>

            <div className="hl-portal-well mt-5 flex flex-wrap items-center justify-between gap-2 px-4 py-3 font-mono text-[12px] text-[#4e4d4d]">
              <span className="inline-flex items-center gap-1.5">
                <ShieldCheck
                  className="h-3.5 w-3.5 shrink-0 text-[#2b59d1]"
                  aria-hidden="true"
                />
                <span>Same-origin bridge &middot; Scoped token storage</span>
              </span>
              <span className="hl-meta-tag hl-tabular">
                {extState.version ? `v${extState.version}` : 'MV3'}
              </span>
            </div>
          </div>

          <div className="mt-6 flex flex-col items-stretch gap-2.5 sm:flex-row sm:flex-wrap sm:items-center sm:gap-3">
            <button
              type="button"
              onClick={loadStatus}
              disabled={extState.checking}
              className="hl-btn-black w-full cursor-pointer px-6 py-3 text-[13px] sm:w-auto"
            >
              <RefreshCw
                className={`h-4 w-4 shrink-0 ${
                  extState.checking ? 'animate-spin' : ''
                }`}
                aria-hidden="true"
              />
              <span>Refresh Status</span>
            </button>

            {isConnected && (
              <button
                type="button"
                onClick={handleDisconnect}
                disabled={busy}
                className="hl-btn-danger-subtle w-full cursor-pointer px-5 py-3 text-[13px] sm:w-auto"
              >
                <Unlink className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Disconnect Extension</span>
              </button>
            )}

            {!extState.installed && linkStatus.linked && (
              <button
                type="button"
                onClick={handleResetServerLink}
                disabled={busy}
                className="hl-press cursor-pointer rounded-full px-2.5 py-2 font-mono text-[12px] text-[#797776] underline-offset-4 hover:text-[#242424] hover:underline"
              >
                Reset Server Link
              </button>
            )}
          </div>
        </div>

        {/* Synced Vault Summary Card */}
        <div className="hl-portal-surface flex flex-col justify-between p-6 sm:p-9">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex items-center gap-2.5">
                <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] border border-[rgba(36,36,36,0.11)] bg-[#fcfbfa] text-[#242424] shadow-[inset_0_1px_0_rgba(255,255,255,0.85)]">
                  <FolderLock className="h-4 w-4" aria-hidden="true" />
                </span>
                <h2 className="text-[22px] sm:text-[24px]">
                  Synced from Document Vault
                </h2>
              </div>

              <span className="hl-meta-tag hl-tabular">
                {vaultStats.documents.length} docs &middot;{' '}
                {vaultStats.factsCount} facts
              </span>
            </div>

            <p className="mt-4 font-mono text-[13.5px] leading-[1.52] text-[#4e4d4d]">
              The Browser Extension retrieves the exact same resumes and
              approved personal facts stored inside your Personal Document
              Vault.
            </p>

            {vaultStats.documents.length > 0 ? (
              <ul className="mt-5 space-y-2">
                {vaultStats.documents.slice(0, 3).map((doc) => (
                  <li
                    key={doc.document_id}
                    className="hl-job-row flex min-w-0 items-center justify-between gap-2.5 rounded-[14px] px-3.5 py-2.5 font-mono text-[12.5px] text-[#242424]"
                  >
                    <span
                      title={doc.filename}
                      className="min-w-0 flex-1 truncate"
                    >
                      {doc.filename}
                    </span>
                    <span className="hl-meta-tag hl-meta-tag-green gap-1">
                      <CheckCircle2
                        className="h-3 w-3 shrink-0"
                        aria-hidden="true"
                      />
                      <span>Synced</span>
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="hl-portal-well mt-5 px-4 py-3 font-mono text-[12.5px] leading-[1.45] text-[#797776]">
                {extState.checking
                  ? 'Checking synced Personal Document Vault summary...'
                  : 'No documents synced yet — upload a resume or record in your Document Vault.'}
              </div>
            )}
          </div>

          <div className="mt-6">
            <button
              type="button"
              onClick={() => onNavigate('vault')}
              className="hl-btn-ghost w-full cursor-pointer px-6 py-3 text-[13px] sm:w-auto"
            >
              <span>Manage Documents in Vault</span>
            </button>
          </div>
        </div>
      </div>

      {/* 4-Step Editorial Install Guide (without duplicate download/connect actions) */}
      <ExtensionInstallGuide
        id="install-guide"
        compact
        showHeaderActions={false}
      />

      {/* Everyday 3-Step Usage Flow + Practice Page */}
      <div className="hl-portal-surface mt-8 p-6 sm:p-10">
        <span className="hl-meta-tag">ONCE INSTALLED &middot; EVERYDAY FLOW</span>
        <h2 className="mt-3 text-balance text-[26px] sm:text-[32px]">
          How to autofill a live job application
        </h2>

        <div className="mt-6 grid gap-4 md:grid-cols-3">
          {EVERYDAY_STEPS.map((step) => (
            <div key={step.tag} className="hl-job-row p-5 sm:p-6">
              <span className="hl-meta-tag hl-tabular">{step.tag}</span>
              <h3 className="mt-4 text-[20px] text-[#242424]">{step.title}</h3>
              <p className="mt-2 font-mono text-[13.5px] leading-[1.5] text-[#4e4d4d]">
                {step.body}
              </p>
            </div>
          ))}
        </div>

        <div className="hl-portal-well mt-6 flex flex-col items-stretch justify-between gap-3.5 p-4 sm:mt-7 sm:flex-row sm:items-center sm:px-5 sm:py-4">
          <p className="font-mono text-[13px] leading-[1.48] text-[#4e4d4d] sm:text-[13.5px]">
            Want to test the extension safely on a practice application right
            now?
          </p>
          <a
            href="http://127.0.0.1:4174/greenhouse-mock.html"
            target="_blank"
            rel="noreferrer"
            className="hl-btn-ghost w-full shrink-0 bg-[#fcfbfa] px-5 py-3 text-[12.5px] sm:w-auto sm:px-6 sm:text-[13px]"
          >
            <span>Open Practice Application Page</span>
            <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          </a>
        </div>
      </div>
    </section>
  );
}
