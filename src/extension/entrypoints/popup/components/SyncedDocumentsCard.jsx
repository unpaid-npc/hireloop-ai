import {
  Cloud,
  CloudOff,
  FileText,
  FolderPlus,
  RefreshCw,
} from 'lucide-react';

const CATEGORY_LABELS = {
  resume: 'Resume',
  cover_letter: 'Cover Letter',
  personal_record: 'Personal Record',
  academic: 'Academic',
  other: 'Document',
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

export default function SyncedDocumentsCard({
  syncedState,
  localPdfCount,
  isRefreshing,
  onRefresh,
  onOpenVault,
  showOpenButton = false,
}) {
  const { documents = [], factsCount = 0, supported, apiMode, error } =
    syncedState;

  let badgeText = 'Offline';
  let badgeClass = 'border-amber-400/30 bg-amber-500/10 text-amber-300';

  if (apiMode === 'mock' && supported) {
    badgeText = 'Mock v1.1';
    badgeClass = 'border-indigo-400/35 bg-indigo-500/15 text-indigo-200';
  } else if (supported) {
    badgeText = 'Synced';
    badgeClass = 'border-hl-success/35 bg-hl-success/10 text-hl-success';
  }

  return (
    <section className="hl-key-card rounded-[12px] p-3.5">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <FileText
              className="h-3.5 w-3.5 shrink-0 text-hl-mist"
              aria-hidden="true"
            />
            <h2 className="text-[13px] font-medium text-white">
              Uploaded Documents
            </h2>
          </div>
          <p className="mt-0.5 text-[11px] text-hl-secondary">
            From HireLoop AI Landing Page
            {factsCount > 0 ? ` · ${factsCount} approved facts` : ''}
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <span
            className={`rounded-[6px] border px-1.5 py-0.5 font-mono text-[10px] font-medium ${badgeClass}`}
          >
            {badgeText}
          </span>

          <button
            type="button"
            onClick={onRefresh}
            disabled={isRefreshing}
            title="Refresh synced documents"
            aria-label="Refresh synced documents"
            className="inline-flex cursor-pointer items-center justify-center rounded-[6px] border border-hl-border bg-hl-recessed p-1.5 text-hl-secondary hover:border-white/25 hover:text-white disabled:opacity-50"
          >
            <RefreshCw
              className={`h-3 w-3 ${isRefreshing ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
          </button>
        </div>
      </div>

      {documents.length > 0 ? (
        <ul className="mt-3 space-y-2">
          {documents.map((doc) => {
            const categoryLabel =
              CATEGORY_LABELS[doc.doc_category] || 'Document';
            return (
              <li
                key={doc.document_id}
                className="rounded-[8px] border border-white/[0.08] bg-hl-recessed px-3 py-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    title={doc.filename}
                    className="truncate text-[12px] font-medium text-white"
                  >
                    {doc.filename}
                  </span>
                  <span className="shrink-0 rounded-[6px] bg-hl-badge px-1.5 py-0.5 font-mono text-[10px] text-hl-mist">
                    {categoryLabel}
                  </span>
                </div>

                <div className="mt-1 flex items-center justify-between gap-2 font-mono text-[11px] text-hl-secondary">
                  <span>{formatBytes(doc.size_bytes)}</span>
                  <span>
                    {doc.approved_facts_count} approved fact
                    {doc.approved_facts_count === 1 ? '' : 's'}
                  </span>
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        <div className="mt-3 rounded-[8px] border border-dashed border-hl-border bg-hl-recessed/70 p-3">
          <div className="flex items-start gap-2">
            {supported ? (
              <Cloud
                className="mt-0.5 h-3.5 w-3.5 shrink-0 text-hl-secondary"
                aria-hidden="true"
              />
            ) : (
              <CloudOff
                className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-300/90"
                aria-hidden="true"
              />
            )}
            <div className="min-w-0 space-y-1">
              <p className="text-[12px] leading-snug text-hl-mist">
                Connect your account on the HireLoop AI landing page to sync
                documents.
              </p>
              {error && (
                <p className="text-[11px] leading-snug text-hl-secondary">
                  {error}
                </p>
              )}
              {localPdfCount > 0 && (
                <p className="font-mono text-[11px] text-hl-success">
                  {localPdfCount} local IndexedDB PDF
                  {localPdfCount === 1 ? '' : 's'} ready offline
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {showOpenButton && (
        <button
          type="button"
          onClick={onOpenVault}
          className="mt-2.5 flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-[8px] border border-hl-border bg-hl-recessed px-3 py-2 text-[12px] font-medium text-hl-mist hover:border-white/25 hover:text-white"
        >
          <FolderPlus className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Open Document Vault</span>
        </button>
      )}
    </section>
  );
}
