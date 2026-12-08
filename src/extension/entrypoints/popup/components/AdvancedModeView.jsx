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
        className: 'border-[#34c77b]/60 bg-[#a7fccd]/40 text-[#125835]',
      };
    case 'TIER_1_CONFLICT':
      return {
        label: 'CONFLICT',
        className: 'border-[#f5b324]/70 bg-[#ecda98]/45 text-[#593d00]',
      };
    case 'GUARDRAIL_BLOCK':
      return {
        label: 'BLOCKED',
        className: 'border-[#e5484d]/50 bg-[#e5484d]/10 text-[#9b2226]',
      };
    case 'FILE_UPLOAD':
      return {
        label: 'FILE',
        className: 'border-[#2b59d1]/40 bg-[#cfdaf5]/65 text-[#2b59d1]',
      };
    case 'UNRESOLVED_BACKEND':
    default:
      return {
        label: 'BACKEND',
        className: 'border-hl-border bg-hl-recessed text-hl-secondary',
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
  activeSource = 'none',
  workCount,
  documents,
  syncedState,
  isRefreshingDocs,
  queuedEditsFlat,
  autofillSourceMode,
  onChangeAutofillSourceMode,
  onClearSavedSiteMemory,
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
  onUploadVaultDocument,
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
  const isSyntheticProfile =
    Boolean(profile?.is_synthetic) ||
    String(profile?.email || '').trim().toLowerCase() ===
      'aarav.sharma.synthetic@example.com';
  const profileLabel = profileDisplayName
    ? isSyntheticProfile && !/\(synthetic\)$/i.test(profileDisplayName)
      ? `${profileDisplayName} (Synthetic)`
      : profileDisplayName
    : '';

  return (
    <div className="space-y-3">
      {/* 1. Backend & Contract Config Card */}
      <section className="hl-key-card rounded-[20px] p-3.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            {isMockMode ? (
              <>
                <span
                  aria-hidden="true"
                  className="h-2 w-2 shrink-0 rounded-full bg-[#2b59d1]"
                />
                <span className="truncate text-[11.5px] font-medium text-[#2b59d1]">
                  Contract Mock v1.1
                </span>
              </>
            ) : health?.reachable ? (
              <>
                <span
                  aria-hidden="true"
                  className="h-2 w-2 shrink-0 rounded-full bg-[#34c77b]"
                />
                <span className="truncate text-[11.5px] font-medium text-hl-ink">
                  Backend Online &middot; v{health.api_contract_version || '1.0.0'}
                  {health.llm_provider ? ` · ${health.llm_provider}` : ''}
                </span>
              </>
            ) : (
              <>
                <span
                  aria-hidden="true"
                  className="h-2 w-2 shrink-0 rounded-full bg-[#f5b324]"
                />
                <span className="truncate text-[11.5px] font-medium text-[#593d00]">
                  Offline &middot; Local Tier 1 Mode
                </span>
              </>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            {isExtensionLinked && (
              <span className="rounded-full border border-[#34c77b]/60 bg-[#a7fccd]/40 px-2 py-0.5 font-mono text-[9.5px] text-[#125835] uppercase">
                Linked
              </span>
            )}
            <button
              type="button"
              onClick={onRefreshHealth}
              disabled={isCheckingHealth}
              title="Refresh backend health"
              aria-label="Refresh backend health"
              className="hl-btn-subtle cursor-pointer p-1.5 disabled:opacity-50"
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
              className="hl-btn-subtle flex cursor-pointer items-center gap-1 px-2.5 py-1 text-[10.5px] uppercase"
            >
              <Settings2 className="h-3 w-3" aria-hidden="true" />
              <span>Config</span>
            </button>
          </div>
        </div>

        <div className="mt-2 flex items-center justify-between gap-2">
          <span
            title={apiConfig.base_url}
            className="truncate font-mono text-[10.5px] text-hl-muted"
          >
            {isMockMode ? 'mock://contract-v1.1' : apiConfig.base_url}
          </span>
          <button
            type="button"
            onClick={onSyncProfile}
            disabled={isBusy || (!health?.reachable && !isMockMode)}
            className="hl-btn-subtle flex shrink-0 cursor-pointer items-center gap-1.5 px-2.5 py-1 text-[10.5px] uppercase disabled:cursor-not-allowed disabled:opacity-40"
          >
            {health?.reachable || isMockMode ? (
              <Cloud className="h-3 w-3 text-[#34c77b]" aria-hidden="true" />
            ) : (
              <CloudOff className="h-3 w-3" aria-hidden="true" />
            )}
            <span>
              {busyAction === 'sync-profile' ? 'Syncing...' : 'Sync Profile'}
            </span>
          </button>
        </div>

        {showConfig && (
          <div className="mt-3 space-y-2.5 border-t border-hl-border pt-3">
            <div>
              <label
                htmlFor="hl-api-mode"
                className="block font-mono text-[10px] tracking-[0.06em] text-hl-muted uppercase"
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
                className="mt-1 w-full rounded-[12px] border border-hl-border bg-hl-canvas px-2.5 py-1.5 text-[11.5px] text-hl-ink"
              >
                <option value="live">Live Backend (FastAPI)</option>
                <option value="mock">Contract Mock v1.1 (Offline Preview)</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="hl-api-url"
                className="block font-mono text-[10px] tracking-[0.06em] text-hl-muted uppercase"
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
                placeholder="http://127.0.0.1:8002"
                className="mt-1 w-full rounded-[12px] border border-hl-border bg-hl-canvas px-2.5 py-1.5 font-mono text-[11.5px] text-hl-ink"
              />
            </div>

            <div>
              <label
                htmlFor="hl-auth-token"
                className="block font-mono text-[10px] tracking-[0.06em] text-hl-muted uppercase"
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
                placeholder="Extension Bearer token"
                className="mt-1 w-full rounded-[12px] border border-hl-border bg-hl-canvas px-2.5 py-1.5 font-mono text-[11.5px] text-hl-ink"
              />
            </div>

            <div>
              <label
                htmlFor="hl-landing-url"
                className="block font-mono text-[10px] tracking-[0.06em] text-hl-muted uppercase"
              >
                Landing Page URL
              </label>
              <input
                id="hl-landing-url"
                type="text"
                value={configDraft.landingPageUrl || 'http://127.0.0.1:5174'}
                onChange={(e) =>
                  setConfigDraft((prev) => ({
                    ...prev,
                    landingPageUrl: e.target.value,
                  }))
                }
                placeholder="http://127.0.0.1:5174"
                className="mt-1 w-full rounded-[12px] border border-hl-border bg-hl-canvas px-2.5 py-1.5 font-mono text-[11.5px] text-hl-ink"
              />
            </div>

            <button
              type="button"
              onClick={onSaveApiConfig}
              disabled={isBusy}
              className="hl-btn-black w-full cursor-pointer px-3 py-2 text-[11px] disabled:opacity-50"
            >
              {busyAction === 'save-config' ? 'Saving...' : 'Save API Config'}
            </button>

            <div className="space-y-1.5 border-t border-hl-border pt-2.5">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="hl-manual-link-code"
                  className="block font-mono text-[10px] tracking-[0.06em] text-hl-muted uppercase"
                >
                  Enter Manual Link Code
                </label>
                {isExtensionLinked && (
                  <button
                    type="button"
                    onClick={onUnlinkExtension}
                    disabled={isBusy}
                    className="cursor-pointer font-mono text-[10px] text-[#9b2226] hover:underline disabled:opacity-50"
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
                  className="min-w-0 flex-1 rounded-[12px] border border-hl-border bg-hl-canvas px-2.5 py-1.5 font-mono text-[11.5px] text-hl-ink"
                />
                <button
                  type="button"
                  onClick={onManualLink}
                  disabled={isBusy || !(manualLinkCode || '').trim()}
                  className="hl-btn-outline shrink-0 cursor-pointer px-3 py-1.5 text-[11px] disabled:cursor-not-allowed disabled:opacity-45"
                >
                  {busyAction === 'manual-link' ? 'Linking...' : 'Link'}
                </button>
              </div>
            </div>
          </div>
        )}
      </section>

      {/* 2. Candidate Profile (Local) */}
      <section className="hl-key-card rounded-[20px] p-3.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <span className="font-mono text-[9.5px] tracking-[0.06em] text-hl-muted uppercase">
              Active Autofill Source
            </span>
            <span
              className={`rounded-full border px-2 py-0.5 font-mono text-[9px] font-medium ${
                activeSource === 'live_vault' || activeSource === 'local_uploaded'
                  ? 'border-[#16a34a]/50 bg-[#dcfce7] text-[#14532d]'
                  : activeSource === 'local_synthetic' || activeSource === 'mock_vault'
                    ? 'border-[#2563eb]/40 bg-[#dbeafe] text-[#1e3a8a]'
                    : 'border-[#d97706]/50 bg-[#fef3c7] text-[#78350f]'
              }`}
            >
              {activeSource === 'live_vault'
                ? 'Live Vault'
                : activeSource === 'local_synthetic'
                  ? 'Local Synthetic Fallback'
                  : activeSource === 'local_uploaded'
                    ? 'Local Profile'
                    : activeSource === 'mock_vault'
                      ? 'Contract Mock v1.1'
                      : 'None'}
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onLoadSynthetic}
              disabled={isBusy}
              className="hl-btn-black cursor-pointer px-2.5 py-1 text-[10px] disabled:opacity-50"
            >
              {busyAction === 'synthetic' ? 'Loading...' : 'Load Synthetic'}
            </button>
            <button
              type="button"
              onClick={onClearAllLocalData}
              disabled={isBusy || (!profile && documents.length === 0)}
              aria-label="Clear local profile and documents"
              className="hl-btn-subtle flex cursor-pointer items-center gap-1 px-2 py-1 text-[10px] uppercase disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Trash2 className="h-3 w-3" aria-hidden="true" />
              <span>Clear</span>
            </button>
          </div>
        </div>

        <div className="mt-2.5 flex items-center justify-between gap-2 text-[12px]">
          <div className="flex min-w-0 items-center gap-2">
            {profile && profileLabel ? (
              <>
                <UserCheck
                  className="h-4 w-4 shrink-0 text-[#34c77b]"
                  aria-hidden="true"
                />
                <span className="truncate font-medium text-hl-ink">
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
            <span className="shrink-0 rounded-full border border-hl-border bg-[#cfdaf5]/45 px-2.5 py-0.5 font-mono text-[10px] text-hl-ink">
              {workCount} roles
            </span>
          )}
        </div>
      </section>

      {/* 3A. Synced Web Workspace Documents */}
      <SyncedDocumentsCard
        syncedState={syncedState}
        localPdfCount={documents.length}
        isRefreshing={isRefreshingDocs}
        onRefresh={onRefreshSyncedDocs}
        onOpenVault={onOpenVault}
        onUploadVaultDocument={onUploadVaultDocument}
        showOpenButton
      />

      {/* 3B. Local IndexedDB PDFs */}
      <section className="hl-key-card rounded-[20px] p-3.5">
        <div className="flex items-center justify-between gap-2">
          <span className="flex items-center gap-1.5 font-mono text-[9.5px] tracking-[0.06em] text-hl-muted uppercase">
            <FileText className="h-3 w-3 text-hl-ink" aria-hidden="true" />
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
          <div className="flex items-center justify-between gap-2 text-[11.5px]">
            <div className="min-w-0 flex-1">
              <span className="text-hl-secondary">Resume: </span>
              {resumeDoc ? (
                <span
                  title={resumeDoc.file_name}
                  className="font-mono text-[10.5px] text-[#1f7a4c]"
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
              className="hl-btn-subtle flex shrink-0 cursor-pointer items-center gap-1 px-2.5 py-1 text-[10.5px] uppercase disabled:opacity-40"
            >
              <Upload className="h-3 w-3" aria-hidden="true" />
              <span>PDF</span>
            </button>
          </div>

          <div className="flex items-center justify-between gap-2 text-[11.5px]">
            <div className="min-w-0 flex-1">
              <span className="text-hl-secondary">Cover: </span>
              {coverLetterDoc ? (
                <span
                  title={coverLetterDoc.file_name}
                  className="font-mono text-[10.5px] text-[#1f7a4c]"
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
              className="hl-btn-subtle flex shrink-0 cursor-pointer items-center gap-1 px-2.5 py-1 text-[10.5px] uppercase disabled:opacity-40"
            >
              <Upload className="h-3 w-3" aria-hidden="true" />
              <span>PDF</span>
            </button>
          </div>
        </div>
      </section>

      {/* 4. Self-Learning Queue */}
      {queuedEditsFlat.length > 0 && (
        <section className="rounded-[20px] border border-[#34c77b]/60 bg-[#a7fccd]/25 p-3.5">
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 font-mono text-[9.5px] font-medium tracking-[0.06em] text-[#125835] uppercase">
              <Brain className="h-3.5 w-3.5" aria-hidden="true" />
              Self-Learning Queue ({queuedEditsFlat.length})
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={onFlushQueue}
                disabled={isBusy}
                className="hl-btn-black cursor-pointer px-2.5 py-1 text-[10px] disabled:opacity-50"
              >
                {busyAction === 'flush-queue' ? 'Syncing...' : 'Sync Queue'}
              </button>
              <button
                type="button"
                onClick={onClearQueue}
                disabled={isBusy}
                className="hl-btn-subtle cursor-pointer px-2 py-1 text-[10px] uppercase disabled:opacity-50"
              >
                Clear
              </button>
            </div>
          </div>

          <div className="hl-scroll mt-2 max-h-24 space-y-1.5 overflow-y-auto pr-1">
            {queuedEditsFlat.map((entry, idx) => (
              <div
                key={`${entry.portal_domain}-${entry.edit.label_text}-${idx}`}
                className="truncate rounded-full border border-[#34c77b]/40 bg-hl-canvas px-2.5 py-1 font-mono text-[10.5px] text-hl-ink"
                title={`${entry.edit.label_text} -> ${entry.edit.final_user_value}`}
              >
                {entry.edit.label_text} -&gt; {entry.edit.final_user_value}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* 4B. Autofill Source & Site Memory (Vault-Only Guardrail) */}
      <section className="hl-key-card rounded-[20px] p-3.5">
        <div className="flex items-center justify-between gap-2">
          <span className="font-mono text-[9.5px] tracking-[0.06em] text-hl-muted uppercase">
            Autofill Source &amp; Site Memory
          </span>
          <span
            className={`rounded-full border px-2 py-0.5 font-mono text-[9px] uppercase ${
              autofillSourceMode === 'vault_only'
                ? 'border-[#34c77b]/60 bg-[#a7fccd]/40 text-[#125835]'
                : 'border-[#2b59d1]/40 bg-[#cfdaf5]/65 text-[#2b59d1]'
            }`}
          >
            {autofillSourceMode === 'vault_only' ? 'Vault Only' : 'Vault + Site'}
          </span>
        </div>

        <div className="mt-2.5 space-y-2">
          <div>
            <label
              htmlFor="hl-autofill-source-mode"
              className="block font-mono text-[10px] tracking-[0.06em] text-hl-muted uppercase"
            >
              Autofill Source Mode
            </label>
            <select
              id="hl-autofill-source-mode"
              value={autofillSourceMode || 'vault_plus_site_memory'}
              disabled={isBusy}
              onChange={(event) =>
                onChangeAutofillSourceMode?.(event.target.value)
              }
              className="mt-1 w-full rounded-[12px] border border-hl-border bg-hl-canvas px-2.5 py-1.5 text-[11.5px] text-hl-ink disabled:opacity-50"
            >
              <option value="vault_plus_site_memory">
                Vault + Self-Learning Memory (Recommended)
              </option>
              <option value="vault_only">
                Document Vault Only (Strict)
              </option>
            </select>
          </div>

          <p className="text-[10.5px] leading-snug text-hl-secondary">
            {autofillSourceMode === 'vault_only'
              ? 'Uses only approved Document Vault facts and Vault documents. Previously typed site answers stay disabled.'
              : 'Allows reusing answers you explicitly saved on this same website in addition to approved Document Vault facts.'}
          </p>

          <button
            type="button"
            onClick={onClearSavedSiteMemory}
            disabled={isBusy}
            className="hl-btn-subtle flex w-full cursor-pointer items-center justify-center gap-1.5 px-3 py-1.5 text-[10.5px] uppercase disabled:opacity-50"
          >
            <Trash2 className="h-3 w-3" aria-hidden="true" />
            <span>
              {busyAction === 'clear-memory'
                ? 'Clearing Site Memory...'
                : 'Clear Saved Site Memory'}
            </span>
          </button>
        </div>
      </section>

      {/* 5. Diagnostics & Scan Controls */}
      <section className="hl-key-card rounded-[20px] p-3.5">
        <div className="flex items-center justify-between gap-2">
          <span className="font-mono text-[9.5px] tracking-[0.06em] text-hl-muted uppercase">
            Diagnostics &amp; Preview Controls
          </span>
        </div>

        <label className="mt-2.5 flex cursor-pointer items-center gap-2 text-[11.5px] text-hl-ink select-none">
          <input
            type="checkbox"
            checked={simulateGhostOnLocalhost}
            onChange={(event) =>
              setSimulateGhostOnLocalhost(event.target.checked)
            }
            className="h-3.5 w-3.5 rounded border-hl-border accent-[#2b59d1]"
          />
          <span>Preview Ghost-Text (Localhost Mock Only)</span>
        </label>

        <button
          type="button"
          onClick={onScanOnly}
          disabled={isBusy}
          className="hl-btn-outline mt-2.5 flex w-full cursor-pointer items-center justify-center gap-1.5 px-3 py-2 text-[11px] disabled:opacity-50"
        >
          {busyAction === 'scan' ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
          ) : (
            <ScanSearch className="h-3.5 w-3.5" aria-hidden="true" />
          )}
          <span>{busyAction === 'scan' ? 'Scanning...' : 'Scan Only'}</span>
        </button>

        {noticeMessage && (
          <div className="mt-2.5 rounded-[14px] border border-[#34c77b]/60 bg-[#a7fccd]/35 px-3 py-2 text-[11.5px] text-[#125835]">
            {noticeMessage}
          </div>
        )}

        {errorMessage && (
          <div
            role="alert"
            className="mt-2.5 flex items-start gap-2 rounded-[14px] border border-[#f5b324]/70 bg-[#ecda98]/45 p-2.5 text-[11.5px] leading-snug text-[#593d00]"
          >
            <AlertTriangle
              className="mt-0.5 h-4 w-4 shrink-0"
              aria-hidden="true"
            />
            <span>{errorMessage}</span>
          </div>
        )}

        {/* Auto-Fill Metrics Grid */}
        {autoFillSummary && (
          <div className="mt-3 space-y-2">
            <div className="grid grid-cols-2 gap-2">
              <div className="rounded-[14px] border border-[#34c77b]/60 bg-[#a7fccd]/30 px-2.5 py-2">
                <div className="flex items-center justify-between gap-1">
                  <span className="flex items-center gap-1 text-[9.5px] font-medium text-[#125835] uppercase">
                    <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                    Green Filled
                  </span>
                  <span className="font-mono text-[9.5px] text-[#1f7a4c]">
                    {formatElapsedMs(autoFillSummary.tier1_elapsed_ms)}
                  </span>
                </div>
                <span className="mt-0.5 block font-mono text-sm font-medium text-[#125835]">
                  {autoFillSummary.auto_filled_count}
                </span>
              </div>

              <div className="rounded-[14px] border border-[#2b59d1]/35 bg-[#cfdaf5]/55 px-2.5 py-2">
                <span className="flex items-center gap-1 text-[9.5px] font-medium text-[#2b59d1] uppercase">
                  <Ghost className="h-3 w-3" aria-hidden="true" />
                  Ghost Tab
                </span>
                <span className="mt-0.5 block font-mono text-sm font-medium text-[#2b59d1]">
                  {autoFillSummary.ghost_text_count}
                </span>
              </div>

              <div className="rounded-[14px] border border-[#f5b324]/65 bg-[#ecda98]/45 px-2.5 py-2">
                <span className="flex items-center gap-1 text-[9.5px] font-medium text-[#593d00] uppercase">
                  <ShieldAlert className="h-3 w-3" aria-hidden="true" />
                  Amber Manual
                </span>
                <span className="mt-0.5 block font-mono text-sm font-medium text-[#593d00]">
                  {autoFillSummary.manual_amber_count}
                </span>
              </div>

              <div className="rounded-[14px] border border-hl-border bg-hl-canvas px-2.5 py-2">
                <div className="flex items-center justify-between gap-1">
                  <span className="flex items-center gap-1 text-[9.5px] font-medium text-hl-ink uppercase">
                    <FileCheck2 className="h-3 w-3" aria-hidden="true" />
                    Files Attached
                  </span>
                  {autoFillSummary.file_pending_count > 0 && (
                    <span className="font-mono text-[9.5px] text-[#593d00]">
                      +{autoFillSummary.file_pending_count} pending
                    </span>
                  )}
                </div>
                <span className="mt-0.5 block font-mono text-sm font-medium text-hl-ink">
                  {autoFillSummary.files_attached_count}
                </span>
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 rounded-full border border-hl-border bg-hl-canvas px-3 py-1.5">
              <span className="flex items-center gap-1.5 text-[10.5px] font-medium text-[#125835] uppercase">
                <Layers className="h-3 w-3" aria-hidden="true" />
                Repeaters: {autoFillSummary.repeaters_filled_count}
              </span>
              <span className="font-mono text-[10.5px] text-hl-secondary">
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
            <div className="rounded-[14px] border border-[#34c77b]/60 bg-[#a7fccd]/30 px-2.5 py-2">
              <div className="flex items-center justify-between gap-1">
                <span className="flex items-center gap-1 text-[9.5px] font-medium text-[#125835] uppercase">
                  <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                  Tier 1
                </span>
                <span className="font-mono text-[9.5px] text-[#1f7a4c]">
                  {formatElapsedMs(pipelineResult.tier1_elapsed_ms)}
                </span>
              </div>
              <span className="mt-0.5 block font-mono text-sm font-medium text-[#125835]">
                {pipelineResult.tier1_matched_count}
                <span className="text-[11px] font-normal text-[#1f7a4c]">
                  /{pipelineResult.total_fields}
                </span>
              </span>
            </div>

            <div className="rounded-[14px] border border-[#e5484d]/50 bg-[#e5484d]/10 px-2.5 py-2">
              <span className="flex items-center gap-1 text-[9.5px] font-medium text-[#9b2226] uppercase">
                <ShieldAlert className="h-3 w-3" aria-hidden="true" />
                Blocked
              </span>
              <span className="mt-0.5 block font-mono text-sm font-medium text-[#9b2226]">
                {pipelineResult.guardrail_blocked_count}
              </span>
            </div>

            <div className="rounded-[14px] border border-[#2b59d1]/35 bg-[#cfdaf5]/55 px-2.5 py-2">
              <span className="flex items-center gap-1 text-[9.5px] font-medium text-[#2b59d1] uppercase">
                <FileUp className="h-3 w-3" aria-hidden="true" />
                Files
              </span>
              <span className="mt-0.5 block font-mono text-sm font-medium text-[#2b59d1]">
                {pipelineResult.file_upload_count}
              </span>
            </div>

            <div className="rounded-[14px] border border-hl-border bg-hl-canvas px-2.5 py-2">
              <div className="flex items-center justify-between gap-1">
                <span className="flex items-center gap-1 text-[9.5px] font-medium text-hl-secondary uppercase">
                  <Cpu className="h-3 w-3" aria-hidden="true" />
                  Backend
                </span>
                <span
                  className={`rounded-full px-1.5 py-0.5 font-mono text-[9.5px] ${
                    isBackendWithinBudget
                      ? 'bg-[#a7fccd]/45 text-[#125835]'
                      : 'bg-[#ecda98]/55 text-[#593d00]'
                  }`}
                >
                  ~{pipelineResult.backend_estimated_tokens} tok
                </span>
              </div>
              <span className="mt-0.5 block font-mono text-sm font-medium text-hl-ink">
                {pipelineResult.unresolved_count}
              </span>
            </div>
          </div>
        )}

        {/* Field-Level Trace List */}
        {pipelineResult && (
          <div className="mt-3 space-y-2 border-t border-hl-border pt-3">
            <div className="flex items-center justify-between font-mono text-[10.5px] text-hl-muted">
              <span className="truncate">{pipelineResult.portal_domain}</span>
              <span className="flex shrink-0 items-center gap-1.5">
                {backendTokens !== null && (
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[9.5px] ${
                      isBackendWithinBudget
                        ? 'bg-[#a7fccd]/45 text-[#125835]'
                        : 'bg-[#ecda98]/55 text-[#593d00]'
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
              <p className="rounded-[14px] border border-hl-border bg-hl-canvas p-3 text-center text-[11.5px] text-hl-secondary">
                No visible form fields detected on this page.
              </p>
            ) : (
              <div className="hl-scroll max-h-44 space-y-1.5 overflow-y-auto pr-1">
                {pipelineResult.evaluated_fields.map((item) => {
                  const badge = getDecisionBadge(item.decision);
                  return (
                    <article
                      key={item.field.field_uid}
                      className="rounded-[14px] border border-hl-border bg-hl-canvas p-2.5"
                    >
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="font-mono text-[9.5px] text-hl-muted">
                          {item.field.field_uid} &middot; {item.field.field_type}
                        </span>
                        <span
                          className={`rounded-full border px-1.5 py-0.5 font-mono text-[9px] font-medium ${badge.className}`}
                        >
                          {badge.label}
                        </span>
                      </div>

                      <p
                        title={item.field.label_text}
                        className="mt-1 line-clamp-2 text-[11.5px] leading-snug text-hl-ink"
                      >
                        {item.field.label_text}
                      </p>

                      {item.decision === 'TIER_1_MATCH' &&
                        item.proposed_value && (
                          <p
                            title={item.proposed_value}
                            className="mt-1 truncate font-mono text-[10.5px] text-[#1f7a4c]"
                          >
                            -&gt; {item.proposed_value}
                          </p>
                        )}

                      {item.decision === 'GUARDRAIL_BLOCK' && item.reason && (
                        <p className="mt-1 truncate text-[10.5px] text-[#9b2226]">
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
