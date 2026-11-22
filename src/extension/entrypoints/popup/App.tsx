import {
  AlertTriangle,
  EyeOff,
  Link2,
  Loader2,
  ScanSearch,
  ShieldAlert,
} from 'lucide-react';
import { useState } from 'react';

import type {
  DistillResult,
  ScanDomRequest,
  ScanDomResponse,
} from '@/utils/types';

const DEFAULT_API_BASE_URL = 'http://127.0.0.1:8000';
const UNSUPPORTED_PAGE_HINT =
  'Open a supported ATS page or local mock portal at http://127.0.0.1:4173';

function getApiBaseUrl(): string {
  const configured = import.meta.env.VITE_API_BASE_URL;
  return typeof configured === 'string' && configured.trim().length > 0
    ? configured.trim()
    : DEFAULT_API_BASE_URL;
}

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

async function sendScanMessage(tabId: number): Promise<ScanDomResponse> {
  const payload: ScanDomRequest = { type: 'HIRELOOP_SCAN_DOM' };
  const response = (await browser.tabs.sendMessage(
    tabId,
    payload,
  )) as ScanDomResponse | undefined;

  if (!response) {
    throw new Error('No response from content script');
  }
  return response;
}

export default function App() {
  const apiBaseUrl = getApiBaseUrl();
  const [isScanning, setIsScanning] = useState(false);
  const [scanResult, setScanResult] = useState<DistillResult | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  async function handleScanPage() {
    setIsScanning(true);
    setErrorMessage(null);

    try {
      const tabs = await browser.tabs.query({
        active: true,
        currentWindow: true,
      });
      const activeTab = tabs[0];

      if (!activeTab?.id || isRestrictedTabUrl(activeTab.url)) {
        setScanResult(null);
        setErrorMessage(UNSUPPORTED_PAGE_HINT);
        return;
      }

      const response = await sendScanMessage(activeTab.id);

      if (!response.ok) {
        setScanResult(null);
        setErrorMessage(response.error || UNSUPPORTED_PAGE_HINT);
        return;
      }

      setScanResult(response.result);
    } catch {
      setScanResult(null);
      setErrorMessage(UNSUPPORTED_PAGE_HINT);
    } finally {
      setIsScanning(false);
    }
  }

  const isWithinTokenBudget =
    scanResult !== null && scanResult.estimated_tokens <= 400;

  return (
    <main className="w-[340px] bg-hl-canvas p-4 text-white">
      <section className="rounded-2xl border border-white/10 bg-hl-surface p-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.06),inset_0_-1px_0_rgba(0,0,0,0.4)]">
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

        <div className="mt-3 flex items-center gap-2 rounded-full border border-hl-success/25 bg-hl-success/10 px-3 py-1.5">
          <span
            aria-hidden="true"
            className="h-2 w-2 rounded-full bg-hl-success"
          />
          <span className="text-xs font-medium text-hl-success">
            {scanResult
              ? `Scanned ${scanResult.portal_domain}`
              : 'Extension Ready — Module E2'}
          </span>
        </div>

        <div className="mt-3 rounded-lg border border-hl-border/80 bg-hl-recessed p-2.5">
          <div className="flex items-center gap-1.5 text-[10px] font-medium tracking-wider text-hl-muted uppercase">
            <Link2 className="h-3 w-3 text-hl-secondary" aria-hidden="true" />
            <span>API Base URL</span>
          </div>
          <p
            title={apiBaseUrl}
            className="mt-1 truncate font-mono text-xs text-white/90"
          >
            {apiBaseUrl}
          </p>
        </div>

        <button
          type="button"
          onClick={handleScanPage}
          disabled={isScanning}
          className="mt-3.5 flex w-full cursor-pointer items-center justify-center gap-2 rounded-lg bg-[#e6e6e6] px-3 py-2 text-xs font-medium text-[#1b1c1e] transition hover:bg-white disabled:cursor-wait disabled:opacity-70"
        >
          {isScanning ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
          ) : (
            <ScanSearch className="h-3.5 w-3.5" aria-hidden="true" />
          )}
          <span>{isScanning ? 'Scanning Page...' : 'Scan Page Fields'}</span>
        </button>

        {errorMessage && (
          <div
            role="alert"
            className="mt-3 flex items-start gap-2 rounded-lg border border-amber-400/30 bg-amber-500/10 p-2.5 text-[11px] leading-relaxed text-amber-200"
          >
            <AlertTriangle
              className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400"
              aria-hidden="true"
            />
            <span>{errorMessage}</span>
          </div>
        )}

        {scanResult && (
          <div className="mt-3.5 space-y-2.5">
            <div className="grid grid-cols-2 gap-1.5">
              <div className="rounded-lg border border-hl-border/80 bg-hl-recessed px-2.5 py-2">
                <span className="block text-[10px] tracking-wider text-hl-muted uppercase">
                  Fields
                </span>
                <span className="mt-0.5 block font-mono text-sm font-medium text-white">
                  {scanResult.fields.length}
                </span>
              </div>

              <div
                className={`rounded-lg border px-2.5 py-2 ${
                  isWithinTokenBudget
                    ? 'border-hl-success/30 bg-hl-success/10'
                    : 'border-amber-400/30 bg-amber-500/10'
                }`}
              >
                <span className="block text-[10px] tracking-wider text-hl-secondary uppercase">
                  Est. Tokens
                </span>
                <span
                  className={`mt-0.5 block font-mono text-sm font-medium ${
                    isWithinTokenBudget ? 'text-hl-success' : 'text-amber-300'
                  }`}
                >
                  ~{scanResult.estimated_tokens}
                </span>
              </div>

              <div className="flex items-center justify-between rounded-lg border border-hl-border/80 bg-hl-recessed px-2.5 py-1.5">
                <span className="flex items-center gap-1 text-[10px] text-hl-muted">
                  <EyeOff className="h-3 w-3" aria-hidden="true" />
                  Hidden
                </span>
                <span className="font-mono text-xs text-hl-secondary">
                  {scanResult.skipped_hidden_count}
                </span>
              </div>

              <div className="flex items-center justify-between rounded-lg border border-hl-border/80 bg-hl-recessed px-2.5 py-1.5">
                <span className="flex items-center gap-1 text-[10px] text-hl-muted">
                  <ShieldAlert className="h-3 w-3" aria-hidden="true" />
                  Sensitive
                </span>
                <span className="font-mono text-xs text-hl-coral">
                  {scanResult.skipped_sensitive_count}
                </span>
              </div>
            </div>

            {scanResult.fields.length === 0 ? (
              <p className="rounded-lg border border-hl-border/70 bg-hl-recessed p-3 text-center text-xs text-hl-muted">
                No visible form fields detected on this page.
              </p>
            ) : (
              <div className="max-h-60 space-y-1.5 overflow-y-auto pr-0.5">
                {scanResult.fields.map((field) => (
                  <article
                    key={field.field_uid}
                    className="rounded-lg border border-hl-border/80 bg-hl-recessed p-2"
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="font-mono text-[10px] text-hl-secondary">
                        {field.field_uid}
                      </span>
                      <div className="flex items-center gap-1">
                        {field.options.length > 0 && (
                          <span className="rounded bg-white/5 px-1.5 py-0.5 font-mono text-[10px] text-hl-secondary">
                            {field.options.length} opts
                          </span>
                        )}
                        <span className="rounded bg-hl-badge px-1.5 py-0.5 font-mono text-[10px] text-white/90">
                          {field.field_type}
                        </span>
                      </div>
                    </div>

                    {field.section_header && (
                      <p className="mt-1 truncate text-[10px] tracking-wide text-hl-muted uppercase">
                        {field.section_header}
                      </p>
                    )}

                    <p
                      title={field.label_text}
                      className="mt-0.5 line-clamp-2 text-xs leading-snug text-white/95"
                    >
                      {field.label_text}
                    </p>
                  </article>
                ))}
              </div>
            )}
          </div>
        )}
      </section>
    </main>
  );
}
