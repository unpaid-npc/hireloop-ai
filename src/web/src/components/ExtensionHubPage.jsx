import {
  CheckCircle2,
  Download,
  ExternalLink,
  FolderLock,
  Link2,
  Puzzle,
  RefreshCw,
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

  return (
    <section className="mx-auto max-w-[1432px] px-5 py-6 sm:px-10">
      {/* M11: Wireframe Ellipsoid Product Hero */}
      <div className="hl-card relative overflow-hidden p-8 sm:p-12">
        <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-12">
          <div className="lg:col-span-7">
            <p className="hl-eyebrow">
              BROWSER EXTENSION &middot; CHROME
            </p>
            <h1 className="mt-4 text-[34px] leading-[1.04] tracking-[-0.04em] text-[#f4efe2] sm:text-[44px] lg:text-[52px]">
              A smarter way to autofill every career portal
            </h1>
            <p className="mt-4 max-w-[580px] text-[15px] leading-[1.55] text-[#f4efe2]/65 sm:text-[16px]">
              Install the HireLoop AI Chrome Extension and connect it to your
              account so your approved Document Vault facts and resumes stay
              ready across every job application tab.
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-3">
              {!isConnected && extState.installed && (
                <button
                  type="button"
                  onClick={handleConnectExtension}
                  disabled={busy}
                  className="hl-btn-blue cursor-pointer px-7 py-3.5"
                >
                  <Link2 className="h-4 w-4" aria-hidden="true" />
                  <span>{busy ? 'Connecting...' : 'Connect Extension'}</span>
                </button>
              )}

              {!extState.installed && (
                <button
                  type="button"
                  onClick={scrollToInstallGuide}
                  className="hl-btn-blue cursor-pointer px-7 py-3.5"
                >
                  <Puzzle className="h-4 w-4" aria-hidden="true" />
                  <span>Install Extension</span>
                </button>
              )}

              <a
                href="/downloads/hireloop-ai-extension.zip"
                download="hireloop-ai-extension.zip"
                className="hl-btn-ghost px-7 py-3.5"
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                <span>Download Extension (.zip)</span>
              </a>
            </div>
          </div>

          <div className="lg:col-span-5">
            <WireframeEllipsoid />
          </div>
        </div>
      </div>

      {message && (
        <div
          role={message.kind === 'error' ? 'alert' : 'status'}
          className={`mt-6 rounded-[20px] border px-5 py-3.5 font-mono text-[13px] ${
            message.kind === 'success'
              ? 'border-[#f4efe2]/14 bg-[#f4efe2]/[0.05] text-[#D9FE9A]'
              : 'border-[#e5484d]/45 bg-[#e5484d]/15 text-[#fca5a5]'
          }`}
        >
          {message.text}
        </div>
      )}

      {/* Status & Synced Vault Summary Cards */}
      <div className="mt-8 grid gap-6 md:grid-cols-2">
        <div className="hl-card p-7 sm:p-10">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <Puzzle className="h-5 w-5 text-[#D9FE9A]" aria-hidden="true" />
              <h2 className="text-[24px] text-[#f4efe2]">Extension Status</h2>
            </div>
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 font-mono text-[11px] uppercase ${
                isConnected
                  ? 'border-[#f4efe2]/14 bg-[#f4efe2]/[0.05] text-[#D9FE9A]'
                  : extState.installed
                    ? 'border-[#f5b324]/45 bg-[#f5b324]/15 text-[#fde68a]'
                    : 'border-[#f4efe2]/15 bg-[#f4efe2]/[0.03] text-[#f4efe2]/65'
              }`}
            >
              <span
                aria-hidden="true"
                className={`h-2 w-2 rounded-full ${
                  isConnected
                    ? 'bg-[#D9FE9A]'
                    : extState.installed
                      ? 'bg-[#f5b324]'
                      : 'bg-[#7FB59A]/60'
                }`}
              />
              <span>
                {isConnected
                  ? 'Connected'
                  : extState.installed
                    ? 'Installed · Not Linked'
                    : 'Not Detected'}
              </span>
            </span>
          </div>

          <p className="mt-4 font-mono text-[14px] leading-[1.5] text-[#f4efe2]/72">
            {isConnected
              ? `Your Chrome Extension (v${extState.version || '0.1.0'}) is linked and ready to autofill job applications.`
              : extState.installed
                ? 'The HireLoop AI extension is detected in Chrome. Click Connect Extension above to pair it with your account.'
                : 'Download and load the HireLoop AI Chrome Extension using the 4-step guide below, then click Refresh Status.'}
          </p>

          <div className="mt-6 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={loadStatus}
              disabled={extState.checking}
              className="hl-btn-black cursor-pointer px-6 py-3 text-[13px]"
            >
              <RefreshCw
                className={`h-4 w-4 ${extState.checking ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span>Refresh Status</span>
            </button>

            {isConnected && (
              <button
                type="button"
                onClick={handleDisconnect}
                disabled={busy}
                className="hl-btn-ghost cursor-pointer px-6 py-3 text-[13px] hover:border-[#e5484d] hover:text-[#fca5a5]"
              >
                <Unlink className="h-4 w-4" aria-hidden="true" />
                <span>Disconnect Extension</span>
              </button>
            )}

            {!extState.installed && linkStatus.linked && (
              <button
                type="button"
                onClick={handleResetServerLink}
                disabled={busy}
                className="cursor-pointer px-2 py-2 font-mono text-[12px] text-[#7FB59A] underline-offset-4 transition-colors hover:text-[#f4efe2] hover:underline"
              >
                Reset Server Link
              </button>
            )}
          </div>
        </div>

        {/* Synced Vault Summary */}
        <div className="hl-card p-7 sm:p-10">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <FolderLock
                className="h-5 w-5 text-[#D9FE9A]"
                aria-hidden="true"
              />
              <h2 className="text-[24px] text-[#f4efe2]">
                Synced from Document Vault
              </h2>
            </div>
            <span className="hl-metric hl-tabular text-[12px] text-[#f4efe2]/60">
              {vaultStats.documents.length} docs &middot; {vaultStats.factsCount}{' '}
              facts
            </span>
          </div>

          <p className="mt-4 font-mono text-[14px] leading-[1.5] text-[#f4efe2]/72">
            The Browser Extension retrieves the exact same resumes and approved
            personal facts stored inside your Personal Document Vault.
          </p>

          {vaultStats.documents.length > 0 && (
            <ul className="mt-4 space-y-2">
              {vaultStats.documents.slice(0, 3).map((doc) => (
                <li
                  key={doc.document_id}
                  className="flex items-center justify-between border-b border-[var(--line)] px-1 py-2.5 text-[13.5px] text-[#f4efe2]"
                >
                  <span className="truncate">{doc.filename}</span>
                  <CheckCircle2
                    className="h-4 w-4 shrink-0 text-[#D9FE9A]"
                    aria-hidden="true"
                  />
                </li>
              ))}
            </ul>
          )}

          <button
            type="button"
            onClick={() => onNavigate('vault')}
            className="hl-btn-ghost mt-6 cursor-pointer px-6 py-3 text-[13px]"
          >
            <span>Manage Documents in Vault</span>
          </button>
        </div>
      </div>

      {/* 4-Step Editorial Install Guide (without duplicate download/connect actions) */}
      <ExtensionInstallGuide
        id="install-guide"
        compact
        showHeaderActions={false}
      />

      {/* Everyday 3-Step Usage Flow + Practice Page */}
      <div className="hl-card mt-8 p-7 sm:p-10">
        <p className="hl-eyebrow">ONCE INSTALLED &middot; EVERYDAY FLOW</p>
        <h2 className="mt-3 text-[28px] text-[#f4efe2] sm:text-[32px]">
          How to autofill a live job application
        </h2>
        <div className="mt-6 grid gap-4 md:grid-cols-3">
          <div className="hl-card-compact p-6">
            <p className="font-mono text-[11px] tracking-[0.06em] text-[#7FB59A] uppercase">
              01 &middot; OPEN
            </p>
            <h3 className="mt-3 text-[20px] text-[#f4efe2]">
              Visit any career portal
            </h3>
            <p className="mt-2 font-mono text-[13.5px] leading-[1.5] text-[#f4efe2]/70">
              Open a Greenhouse, Workday, Lever, Ashby, or custom company
              application form in Chrome.
            </p>
          </div>
          <div className="hl-card-compact p-6">
            <p className="font-mono text-[11px] tracking-[0.06em] text-[#7FB59A] uppercase">
              02 &middot; FILL
            </p>
            <h3 className="mt-3 text-[20px] text-[#f4efe2]">
              Click Autofill Page
            </h3>
            <p className="mt-2 font-mono text-[13.5px] leading-[1.5] text-[#f4efe2]/70">
              Open the HireLoop AI popup to fill verified fields and attach your
              resume PDF automatically.
            </p>
          </div>
          <div className="hl-card-compact p-6">
            <p className="font-mono text-[11px] tracking-[0.06em] text-[#7FB59A] uppercase">
              03 &middot; REVIEW
            </p>
            <h3 className="mt-3 text-[20px] text-[#f4efe2]">
              Verify &amp; Save to Tracker
            </h3>
            <p className="mt-2 font-mono text-[13.5px] leading-[1.5] text-[#f4efe2]/70">
              Review every field yourself, submit manually, and log the job into
              your Career Job Portal in one click.
            </p>
          </div>
        </div>

        <div className="mt-8 flex flex-wrap items-center justify-between gap-4 border-t border-[#f4efe2]/12 pt-6">
          <p className="font-mono text-[13.5px] text-[#f4efe2]/72">
            Want to test the extension safely on a practice application right
            now?
          </p>
          <a
            href="http://127.0.0.1:4174/greenhouse-mock.html"
            target="_blank"
            rel="noreferrer"
            className="hl-btn-ghost px-6 py-3 text-[13px]"
          >
            <span>Open Practice Application Page</span>
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
          </a>
        </div>
      </div>
    </section>
  );
}
