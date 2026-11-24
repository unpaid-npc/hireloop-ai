import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  FolderPlus,
} from 'lucide-react';

import SyncedDocumentsCard from './SyncedDocumentsCard.jsx';

export default function NormalModeView({
  health,
  syncedState,
  localPdfCount,
  isRefreshingDocs,
  autoFillSummary,
  noticeMessage,
  errorMessage,
  onOpenVault,
  onRefreshSyncedDocs,
}) {
  const isMock = health?.apiMode === 'mock' || syncedState.apiMode === 'mock';
  const isOnline = Boolean(health?.reachable);
  const isExtensionLinked = Boolean(
    syncedState.extensionLinked ?? syncedState.linked,
  );

  return (
    <div className="space-y-3">
      {/* Core Action 1: Add Documents on Landing Page */}
      <section className="hl-key-card rounded-[12px] p-3.5">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h2 className="text-[13px] font-medium text-white">
              Personal Document Vault
            </h2>
            <p className="mt-0.5 text-[12px] text-hl-secondary">
              Upload resumes &amp; personal records (.pdf, .docx, .txt)
            </p>
          </div>
          <span
            className={`shrink-0 rounded-[6px] border px-1.5 py-0.5 font-mono text-[10px] font-medium ${
              isExtensionLinked
                ? 'border-hl-success/35 bg-hl-success/10 text-hl-success'
                : 'border-hl-border bg-hl-recessed text-hl-secondary'
            }`}
          >
            {isExtensionLinked ? 'Linked' : 'Unlinked'}
          </span>
        </div>

        <button
          type="button"
          onClick={onOpenVault}
          className="mt-3 flex w-full cursor-pointer items-center justify-center gap-2 rounded-[8px] border border-hl-border-strong bg-hl-recessed px-3 py-2 text-[13px] font-medium text-hl-mist hover:border-white/30 hover:bg-hl-badge hover:text-white"
        >
          <FolderPlus className="h-4 w-4 text-hl-mist" aria-hidden="true" />
          <span>Add Documents</span>
          <ExternalLink
            className="h-3.5 w-3.5 text-hl-secondary"
            aria-hidden="true"
          />
        </button>

        {!isOnline && !isMock && (
          <p className="mt-2 text-[11px] leading-snug text-amber-300/90">
            Backend offline — Autofill still runs locally via Tier 1 heuristics.
          </p>
        )}
        {isOnline && !isMock && !syncedState.supported && (
          <p className="mt-2 text-[11px] leading-snug text-hl-secondary">
            Connected to v1.0 backend · Switch to Contract Mock v1.1 in Advanced
            mode to preview synced vault docs.
          </p>
        )}
      </section>

      {/* Core Action 2: Synced Documents From Landing Page */}
      <SyncedDocumentsCard
        syncedState={syncedState}
        localPdfCount={localPdfCount}
        isRefreshing={isRefreshingDocs}
        onRefresh={onRefreshSyncedDocs}
        onOpenVault={onOpenVault}
      />

      {/* Actionable feedback / notices */}
      {noticeMessage && (
        <div className="flex items-start gap-2 rounded-[8px] border border-hl-success/30 bg-hl-success/10 px-3 py-2 text-[12px] leading-snug text-hl-success">
          <CheckCircle2
            className="mt-0.5 h-3.5 w-3.5 shrink-0"
            aria-hidden="true"
          />
          <span>{noticeMessage}</span>
        </div>
      )}

      {errorMessage && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-[8px] border border-amber-400/35 bg-amber-500/10 px-3 py-2.5 text-[12px] leading-snug text-amber-200"
        >
          <AlertTriangle
            className="mt-0.5 h-4 w-4 shrink-0 text-amber-400"
            aria-hidden="true"
          />
          <span>{errorMessage}</span>
        </div>
      )}

      {/* Compact Result Strip shown only after an Autofill run */}
      {autoFillSummary && (
        <section
          aria-live="polite"
          className="rounded-[10px] border border-hl-success/30 bg-hl-success/10 px-3 py-2.5"
        >
          <p className="font-mono text-[12px] font-medium text-white">
            {autoFillSummary.auto_filled_count} filled
            <span className="mx-1.5 text-hl-muted">·</span>
            {autoFillSummary.ghost_text_count} review/ghost
            <span className="mx-1.5 text-hl-muted">·</span>
            {autoFillSummary.manual_amber_count} manual
            <span className="mx-1.5 text-hl-muted">·</span>
            {autoFillSummary.files_attached_count} files
          </p>
          <p className="mt-1 font-mono text-[11px] text-hl-secondary">
            Tier 1 {autoFillSummary.tier1_elapsed_ms < 1 ? '<1ms' : `${autoFillSummary.tier1_elapsed_ms}ms`} · API: {autoFillSummary.backend_status}
          </p>
        </section>
      )}
    </div>
  );
}
