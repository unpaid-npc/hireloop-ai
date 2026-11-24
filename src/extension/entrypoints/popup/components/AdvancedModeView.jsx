import {
  AlertTriangle,
  Brain,
  CheckCircle2,
  Cloud,
  CloudOff,
  Cpu,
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
  Trash2,
  Upload,
  UserCheck,
  UserX,
} from 'lucide-react';

import SyncedDocumentsCard from './SyncedDocumentsCard.jsx';

function formatElapsedMs(ms) {
  return ms < 1 ? '<1ms' : `${ms}ms`;
}

function formatBytes(bytes) {
  if (bytes < 1024) {
    return `${bytes} B`;
  }
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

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
  const email = typeof profile.email === 'string' ? profile.email.trim() : '';
  return email || 'Candidate';
}

function getDecisionBadge(decision) {
  switch (decision) {
    case 'TIER_1_MATCH':
      return {
        label: 'TIER 1',
        className: 'border-hl-success/30 bg-hl-success/15 text-hl-success',
      };
    case 'TIER_1_CONFLICT':
      return {
        label: 'CONFLICT',
        className: 'border-amber-400/40 bg-amber-500/15 text-amber-200',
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
    default:
      return {
        label: 'BACKEND',
        className: 'border-white/15 bg-hl-badge text-hl-secondary',
      };
  }
}

export default function AdvancedModeView({
  health,
  isCheckingHealth,
  apiConfig,
  configDraft,
  setConfigDraft,
  showConfig,
  setShowConfig,
  profile,
  workCount,
  documents,
  syncedState,
  isRefreshingDocs,
  queuedEditsFlat,
  simulateGhostOnLocalhost,
  setSimulateGhostOnLocalhost,
  busyAction,
  isBusy,
  autoFillSummary,
  pipelineResult,
  noticeMessage,
  errorMessage,
  resumeInputRef,
  coverLetterInputRef,
  onRefreshHealth,
  onSaveApiConfig,
  manualLinkCode,
  setManualLinkCode,
  onManualLink,
  onUnlinkExtension,
  onSyncProfile,
  onLoadSynthetic,
  onClearAllLocalData,
  onManualPdfUpload,
  onRefreshSyncedDocs,
  onOpenVault,
  onFlushQueue,
  onClearQueue,
  onScanOnly,
}) {
  const resumeDoc = documents.find((d) => d.doc_type === 'resume') ?? null;
  const coverLetterDoc =
    documents.find((d) => d.doc_type === 'cover_letter') ?? null;
  const backendTokens =
    autoFillSummary?.backend_estimated_tokens ??
    pipelineResult?.backend_estimated_tokens ??
    null;
  const isBackendWithinBudget = backendTokens !== null && backendTokens <= 400;
  const isMockMode = apiConfig.apiMode === 'mock';
  const isExtensionLinked = Boolean(
    syncedState.extensionLinked ?? syncedState.linked,
  );
  const profileDisplayName = getProfileDisplayName(profile);
  const profileLabel = profileDisplayName
    ? /\(synthetic\)$/i.test(profileDisplayName)
      ? profileDisplayName
      : `${profileDisplayName} (Synthetic)`
    : '';

  return (
    <div className="space-y-3">
      {/* 1. Backend & Contract Config Card */}
      <section className="hl-key-card rounded-[12px] p-3.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            {isMockMode ? (
              <>
                <span
                  aria-hidden="true"
                  className="h-2 w-2 shrink-0 rounded-full bg-indigo-400"
                />
                <span className="truncate text-[12px] font-medium text-indigo-200">
                  Contract Mock v1.1
                </span>
              </>
            ) : health?.reachable ? (
              <>
                <span
                  aria-hidden="true"
                  className="h-2 w-2 shrink-0 rounded-full bg-hl-success"
                />
                <span className="truncate text-[12px] font-medium text-hl-success">
                  Backend Online · v{health.api_contract_version || '1.0.0'}
                  {health.llm_provider ? ` · ${health.llm_provider}` : ''}
                </span>
              </>
            ) : (
              <>
                <span
                  aria-hidden="true"
                  className="h-2 w-2 shrink-0 rounded-full bg-amber-400/80"
                />
                <span className="truncate text-[12px] font-medium text-amber-300">
                  Offline · Local Tier 1 Mode
                </span>
              </>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            {isExtensionLinked && (
              <span className="rounded-[6px] border border-hl-success/35 bg-hl-success/10 px-1.5 py-0.5 font-mono text-[10px] font-medium text-hl-success">
                Linked
              </span>
            )}
            <button
              type="button"
              onClick={onRefreshHealth}
              disabled={isCheckingHealth}
              title="Refresh backend health"
              aria-label="Refresh backend health"
              className="cursor-pointer rounded-[6px] border border-hl-border bg-hl-recessed p-1.5 text-hl-secondary hover:border-white/25 hover:text-white disabled:opacity-50"
            >
              <RefreshCw
                className={`h-3 w-3 ${isCheckingHealth ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
            </button>
            <button
              type="button"
              onClick={() => setShowConfig((prev) => !prev)}
              aria-expanded={showConfig}
              className="flex cursor-pointer items-center gap-1 rounded-[6px] border border-hl-border bg-hl-recessed px-2 py-1 text-[11px] font-medium text-hl-mist hover:border-white/25 hover:text-white"
            >
              <Settings2 className="h-3 w-3" aria-hidden="true" />
              <span>Config</span>
            </button>
          </div>
        </div>

        <div className="mt-2 flex items-center justify-between gap-2">
          <span
            title={apiConfig.base_url}
            className="truncate font-mono text-[11px] text-hl-secondary"
          >
            {isMockMode ? 'mock://contract-v1.1' : apiConfig.base_url}
          </span>
          <button
            type="button"
            onClick={onSyncProfile}
            disabled={isBusy || (!health?.reachable && !isMockMode)}
            className="flex shrink-0 cursor-pointer items-center gap-1.5 rounded-[6px] border border-hl-border bg-hl-recessed px-2 py-1 text-[11px] font-medium text-hl-mist hover:border-white/25 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
          >
            {health?.reachable || isMockMode ? (
              <Cloud className="h-3 w-3 text-hl-success" aria-hidden="true" />
            ) : (
              <CloudOff className="h-3 w-3" aria-hidden="true" />
            )}
            <span>
              {busyAction === 'sync-profile' ? 'Syncing...' : 'Sync Profile'}
            </span>
          </button>
        </div>

        {showConfig && (
          <div className="mt-3 space-y-2.5 border-t border-white/10 pt-3">
            <div>
              <label
                htmlFor="hl-api-mode"
                className="block font-mono text-[10px] tracking-wider text-hl-secondary uppercase"
              >
                API Mode
              </label>
              <select
                id="hl-api-mode"
                value={configDraft.apiMode || 'live'}
                onChange={(e) =>
                  setConfigDraft((prev) => ({
                    ...prev,
                    apiMode: e.target.value === 'mock' ? 'mock' : 'live',
                  }))
                }
                className="mt-1 w-full rounded-[8px] border border-hl-border bg-hl-recessed px-2.5 py-1.5 text-[12px] text-white"
              >
                <option value="live">Live Backend (FastAPI)</option>
                <option value="mock">Contract Mock v1.1 (Offline Preview)</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="hl-api-url"
                className="block font-mono text-[10px] tracking-wider text-hl-secondary uppercase"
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
                className="mt-1 w-full rounded-[8px] border border-hl-border bg-hl-recessed px-2.5 py-1.5 font-mono text-[12px] text-white"
              />
            </div>

            <div>
              <label
                htmlFor="hl-auth-token"
                className="block font-mono text-[10px] tracking-wider text-hl-secondary uppercase"
              >
                Bearer Token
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
                className="mt-1 w-full rounded-[8px] border border-hl-border bg-hl-recessed px-2.5 py-1.5 font-mono text-[12px] text-white"
              />
            </div>

            <div>
              <label
                htmlFor="hl-landing-url"
                className="block font-mono text-[10px] tracking-wider text-hl-secondary uppercase"
              >
                Landing Page URL
              </label>
              <input
                id="hl-landing-url"
                type="text"
                value={configDraft.landingPageUrl || 'http://127.0.0.1:5173'}
                onChange={(e) =>
                  setConfigDraft((prev) => ({
                    ...prev,
                    landingPageUrl: e.target.value,
                  }))
                }
                placeholder="http://127.0.0.1:5173"
                className="mt-1 w-full rounded-[8px] border border-hl-border bg-hl-recessed px-2.5 py-1.5 font-mono text-[12px] text-white"
              />
            </div>

            <button
              type="button"
              onClick={onSaveApiConfig}
              disabled={isBusy}
              className="hl-btn-mist w-full cursor-pointer px-3 py-1.5 text-[12px] disabled:opacity-50"
            >
              {busyAction === 'save-config' ? 'Saving...' : 'Save API Config'}
            </button>

            <div className="space-y-1.5 border-t border-white/10 pt-2.5">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="hl-manual-link-code"
                  className="block font-mono text-[10px] tracking-wider text-hl-secondary uppercase"
                >
                  Enter Manual Link Code
                </label>
                {isExtensionLinked && (
                  <button
                    type="button"
                    onClick={onUnlinkExtension}
                    disabled={isBusy}
                    className="cursor-pointer font-mono text-[10px] text-hl-secondary hover:text-white disabled:opacity-50"
                  >
                    Unlink
                  </button>
                )}
              </div>
              <div className="flex items-center gap-1.5">
                <input
                  id="hl-manual-link-code"
                  type="text"
                  value={manualLinkCode || ''}
                  onChange={(e) => setManualLinkCode(e.target.value)}
                  placeholder="hl_link_..."
                  className="min-w-0 flex-1 rounded-[8px] border border-hl-border bg-hl-recessed px-2.5 py-1.5 font-mono text-[12px] text-white"
                />
                <button
                  type="button"
                  onClick={onManualLink}
                  disabled={isBusy || !(manualLinkCode || '').trim()}
                  className="shrink-0 cursor-pointer rounded-[8px] border border-hl-border-strong bg-hl-badge px-2.5 py-1.5 text-[12px] font-medium text-hl-mist hover:border-white/30 hover:text-white disabled:cursor-not-allowed disabled:opacity-45"
                >
                  {busyAction === 'manual-link' ? 'Linking...' : 'Link'}
                </button>
              </div>
            </div>
          </div>
        )}
      </section>

      {/* 2. Candidate Profile (Local) */}
      <section className="hl-key-card rounded-[12px] p-3.5">
        <div className="flex items-center justify-between gap-2">
          <span className="font-mono text-[10px] font-medium tracking-wider text-hl-secondary uppercase">
            Candidate Profile (Local)
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onLoadSynthetic}
              disabled={isBusy}
              className="cursor-pointer rounded-[6px] border border-white/15 bg-hl-badge px-2 py-1 text-[11px] font-medium text-white hover:border-white/30 hover:bg-white/10 disabled:opacity-50"
            >
              {busyAction === 'synthetic' ? 'Loading...' : 'Load Synthetic'}
            </button>
            <button
              type="button"
              onClick={onClearAllLocalData}
              disabled={isBusy || (!profile && documents.length === 0)}
              aria-label="Clear local profile and documents"
              className="flex cursor-pointer items-center gap-1 rounded-[6px] border border-hl-border bg-hl-recessed px-2 py-1 text-[11px] font-medium text-hl-secondary hover:border-white/25 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Trash2 className="h-3 w-3" aria-hidden="true" />
              <span>Clear</span>
            </button>
          </div>
        </div>

        <div className="mt-2 flex items-center justify-between gap-2 text-[13px]">
          <div className="flex min-w-0 items-center gap-2">
            {profile && profileLabel ? (
              <>
                <UserCheck
                  className="h-4 w-4 shrink-0 text-hl-success"
                  aria-hidden="true"
                />
                <span className="truncate font-medium text-white">
                  {profileLabel}
                </span>
              </>
            ) : (
              <>
                <UserX
                  className="h-4 w-4 shrink-0 text-hl-muted"
                  aria-hidden="true"
                />
                <span className="text-hl-secondary">No profile loaded</span>
              </>
            )}
          </div>
          {workCount > 0 && (
            <span className="shrink-0 rounded-[6px] bg-hl-badge px-2 py-0.5 font-mono text-[11px] text-hl-mist">
              {workCount} roles
            </span>
          )}
        </div>
      </section>

      {/* 3A. Synced Landing-Page Documents */}
      <SyncedDocumentsCard
        syncedState={syncedState}
        localPdfCount={documents.length}
        isRefreshing={isRefreshingDocs}
        onRefresh={onRefreshSyncedDocs}
        onOpenVault={onOpenVault}
        showOpenButton
      />

      {/* 3B. Local IndexedDB PDFs */}
      <section className="hl-key-card rounded-[12px] p-3.5">
        <div className="flex items-center justify-between gap-2">
          <span className="flex items-center gap-1.5 font-mono text-[10px] font-medium tracking-wider text-hl-secondary uppercase">
            <FileText className="h-3 w-3 text-hl-mist" aria-hidden="true" />
            Local IndexedDB PDFs (DataTransfer)
          </span>
        </div>

        <input
          ref={resumeInputRef}
          type="file"
          accept=".pdf,application/pdf"
          className="hidden"
          onChange={(e) => onManualPdfUpload('resume', e)}
        />
        <input
          ref={coverLetterInputRef}
          type="file"
          accept=".pdf,application/pdf"
          className="hidden"
          onChange={(e) => onManualPdfUpload('cover_letter', e)}
        />

        <div className="mt-2.5 space-y-2">
          <div className="flex items-center justify-between gap-2 text-[12px]">
            <div className="min-w-0 flex-1">
              <span className="text-hl-secondary">Resume: </span>
              {resumeDoc ? (
                <span
                  title={resumeDoc.file_name}
                  className="font-mono text-[11px] text-hl-success"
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
              className="flex shrink-0 cursor-pointer items-center gap-1 rounded-[6px] border border-hl-border bg-hl-recessed px-2 py-1 text-[11px] text-hl-mist hover:border-white/25 hover:text-white disabled:opacity-40"
            >
              <Upload className="h-3 w-3" aria-hidden="true" />
              <span>PDF</span>
            </button>
          </div>

          <div className="flex items-center justify-between gap-2 text-[12px]">
            <div className="min-w-0 flex-1">
              <span className="text-hl-secondary">Cover: </span>
              {coverLetterDoc ? (
                <span
                  title={coverLetterDoc.file_name}
                  className="font-mono text-[11px] text-hl-success"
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
              className="flex shrink-0 cursor-pointer items-center gap-1 rounded-[6px] border border-hl-border bg-hl-recessed px-2 py-1 text-[11px] text-hl-mist hover:border-white/25 hover:text-white disabled:opacity-40"
            >
              <Upload className="h-3 w-3" aria-hidden="true" />
              <span>PDF</span>
            </button>
          </div>
        </div>
      </section>

      {/* 4. Self-Learning Queue */}
      {queuedEditsFlat.length > 0 && (
        <section className="rounded-[12px] border border-emerald-400/30 bg-emerald-500/10 p-3.5">
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 font-mono text-[10px] font-medium tracking-wider text-emerald-300 uppercase">
              <Brain className="h-3.5 w-3.5" aria-hidden="true" />
              Self-Learning Queue ({queuedEditsFlat.length})
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={onFlushQueue}
                disabled={isBusy}
                className="cursor-pointer rounded-[6px] border border-emerald-400/40 bg-emerald-600/30 px-2 py-1 text-[11px] font-medium text-emerald-100 hover:bg-emerald-600/50 disabled:opacity-50"
              >
                {busyAction === 'flush-queue' ? 'Syncing...' : 'Sync Queue'}
              </button>
              <button
                type="button"
                onClick={onClearQueue}
                disabled={isBusy}
                className="cursor-pointer rounded-[6px] border border-white/15 bg-hl-recessed px-2 py-1 text-[11px] text-hl-secondary hover:text-white disabled:opacity-50"
              >
                Clear
              </button>
            </div>
          </div>

          <div className="hl-scroll mt-2 max-h-24 space-y-1.5 overflow-y-auto pr-1">
            {queuedEditsFlat.map((entry, idx) => (
              <div
                key={`${entry.portal_domain}-${entry.edit.label_text}-${idx}`}
                className="truncate rounded-[6px] bg-hl-canvas/80 px-2.5 py-1 font-mono text-[11px] text-emerald-100/90"
                title={`${entry.edit.label_text} -> ${entry.edit.final_user_value}`}
              >
                {entry.edit.label_text} -&gt; {entry.edit.final_user_value}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* 5. Diagnostics & Scan Controls */}
      <section className="hl-key-card rounded-[12px] p-3.5">
        <div className="flex items-center justify-between gap-2">
          <span className="font-mono text-[10px] font-medium tracking-wider text-hl-secondary uppercase">
            Diagnostics &amp; Preview Controls
          </span>
        </div>

        <label className="mt-2.5 flex cursor-pointer items-center gap-2 text-[12px] text-hl-mist select-none">
          <input
            type="checkbox"
            checked={simulateGhostOnLocalhost}
            onChange={(event) =>
              setSimulateGhostOnLocalhost(event.target.checked)
            }
            className="h-3.5 w-3.5 rounded border-hl-border bg-hl-recessed accent-indigo-500"
          />
          <span>Preview Ghost-Text (Localhost Mock Only)</span>
        </label>

        <button
          type="button"
          onClick={onScanOnly}
          disabled={isBusy}
          className="mt-2.5 flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-[8px] border border-hl-border bg-hl-recessed px-3 py-2 text-[12px] font-medium text-hl-mist hover:border-white/25 hover:text-white disabled:opacity-50"
        >
          {busyAction === 'scan' ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
          ) : (
            <ScanSearch className="h-3.5 w-3.5" aria-hidden="true" />
          )}
          <span>{busyAction === 'scan' ? 'Scanning...' : 'Scan Only'}</span>
        </button>

        {noticeMessage && (
          <div className="mt-2.5 rounded-[8px] border border-hl-success/30 bg-hl-success/10 px-3 py-2 text-[12px] text-hl-success">
            {noticeMessage}
          </div>
        )}

        {errorMessage && (
          <div
            role="alert"
            className="mt-2.5 flex items-start gap-2 rounded-[8px] border border-amber-400/35 bg-amber-500/10 p-2.5 text-[12px] leading-snug text-amber-200"
          >
            <AlertTriangle
              className="mt-0.5 h-4 w-4 shrink-0 text-amber-400"
              aria-hidden="true"
            />
            <span>{errorMessage}</span>
          </div>
        )}

        {/* Auto-Fill Metrics Grid */}
        {autoFillSummary && (
          <div className="mt-3 space-y-2">
            <div className="grid grid-cols-2 gap-2">
              <div className="rounded-[8px] border border-hl-success/30 bg-hl-success/10 px-2.5 py-2">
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

              <div className="rounded-[8px] border border-indigo-400/35 bg-indigo-500/15 px-2.5 py-2">
                <span className="flex items-center gap-1 text-[10px] font-medium text-indigo-300 uppercase">
                  <Ghost className="h-3 w-3" aria-hidden="true" />
                  Ghost Tab
                </span>
                <span className="mt-0.5 block font-mono text-sm font-semibold text-indigo-200">
                  {autoFillSummary.ghost_text_count}
                </span>
              </div>

              <div className="rounded-[8px] border border-amber-400/30 bg-amber-500/10 px-2.5 py-2">
                <span className="flex items-center gap-1 text-[10px] font-medium text-amber-300 uppercase">
                  <ShieldAlert className="h-3 w-3" aria-hidden="true" />
                  Amber Manual
                </span>
                <span className="mt-0.5 block font-mono text-sm font-semibold text-amber-300">
                  {autoFillSummary.manual_amber_count}
                </span>
              </div>

              <div className="rounded-[8px] border border-sky-400/30 bg-sky-500/10 px-2.5 py-2">
                <div className="flex items-center justify-between gap-1">
                  <span className="flex items-center gap-1 text-[10px] font-medium text-sky-300 uppercase">
                    <FileCheck2 className="h-3 w-3" aria-hidden="true" />
                    Files Attached
                  </span>
                  {autoFillSummary.file_pending_count > 0 && (
                    <span className="font-mono text-[10px] text-amber-300">
                      +{autoFillSummary.file_pending_count} pending
                    </span>
                  )}
                </div>
                <span className="mt-0.5 block font-mono text-sm font-semibold text-sky-200">
                  {autoFillSummary.files_attached_count}
                </span>
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 rounded-[8px] border border-emerald-400/25 bg-emerald-500/10 px-3 py-1.5">
              <span className="flex items-center gap-1.5 text-[11px] font-medium text-emerald-300 uppercase">
                <Layers className="h-3 w-3" aria-hidden="true" />
                Repeaters: {autoFillSummary.repeaters_filled_count}
              </span>
              <span className="font-mono text-[11px] text-hl-mist">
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
          <div className="mt-3 grid grid-cols-2 gap-2">
            <div className="rounded-[8px] border border-hl-success/30 bg-hl-success/10 px-2.5 py-2">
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

            <div className="rounded-[8px] border border-amber-400/30 bg-amber-500/10 px-2.5 py-2">
              <span className="flex items-center gap-1 text-[10px] font-medium text-amber-300 uppercase">
                <ShieldAlert className="h-3 w-3" aria-hidden="true" />
                Blocked
              </span>
              <span className="mt-0.5 block font-mono text-sm font-semibold text-amber-300">
                {pipelineResult.guardrail_blocked_count}
              </span>
            </div>

            <div className="rounded-[8px] border border-sky-400/30 bg-sky-500/10 px-2.5 py-2">
              <span className="flex items-center gap-1 text-[10px] font-medium text-sky-300 uppercase">
                <FileUp className="h-3 w-3" aria-hidden="true" />
                Files
              </span>
              <span className="mt-0.5 block font-mono text-sm font-semibold text-sky-300">
                {pipelineResult.file_upload_count}
              </span>
            </div>

            <div className="rounded-[8px] border border-hl-border/80 bg-hl-recessed px-2.5 py-2">
              <div className="flex items-center justify-between gap-1">
                <span className="flex items-center gap-1 text-[10px] font-medium text-hl-secondary uppercase">
                  <Cpu className="h-3 w-3" aria-hidden="true" />
                  Backend
                </span>
                <span
                  className={`rounded px-1 py-0.5 font-mono text-[10px] font-medium ${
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

        {/* Field-Level Trace List */}
        {pipelineResult && (
          <div className="mt-3 space-y-2 border-t border-white/[0.08] pt-3">
            <div className="flex items-center justify-between font-mono text-[11px] text-hl-secondary">
              <span className="truncate">{pipelineResult.portal_domain}</span>
              <span className="flex shrink-0 items-center gap-1.5">
                {backendTokens !== null && (
                  <span
                    className={`rounded px-1.5 py-0.5 text-[10px] ${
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
              <p className="rounded-[8px] border border-hl-border/70 bg-hl-recessed p-3 text-center text-[12px] text-hl-secondary">
                No visible form fields detected on this page.
              </p>
            ) : (
              <div className="hl-scroll max-h-44 space-y-1.5 overflow-y-auto pr-1">
                {pipelineResult.evaluated_fields.map((item) => {
                  const badge = getDecisionBadge(item.decision);
                  return (
                    <article
                      key={item.field.field_uid}
                      className="rounded-[8px] border border-hl-border/80 bg-hl-recessed p-2.5"
                    >
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="font-mono text-[10px] text-hl-secondary">
                          {item.field.field_uid} · {item.field.field_type}
                        </span>
                        <span
                          className={`rounded border px-1.5 py-0.5 font-mono text-[9.5px] font-medium ${badge.className}`}
                        >
                          {badge.label}
                        </span>
                      </div>

                      <p
                        title={item.field.label_text}
                        className="mt-1 line-clamp-2 text-[12px] leading-snug text-white/95"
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
                        <p className="mt-1 truncate text-[11px] text-amber-300/90">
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
    </div>
  );
}
