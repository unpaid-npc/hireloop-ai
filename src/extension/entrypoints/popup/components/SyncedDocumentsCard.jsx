import {
  AlertTriangle,
  CheckCircle2,
  Cloud,
  CloudOff,
  ExternalLink,
  FileText,
  FolderPlus,
  Loader2,
  RefreshCw,
  Upload,
} from 'lucide-react';
import { useRef, useState } from 'react';

const CATEGORY_LABELS = {
  resume: 'Resume',
  cover_letter: 'Cover Letter',
  personal_record: 'Personal Record',
  academic: 'Academic',
  other: 'Document',
};

const UPLOAD_CATEGORY_OPTIONS = [
  { value: 'personal_record', label: 'Personal Record' },
  { value: 'resume', label: 'Resume' },
  { value: 'cover_letter', label: 'Cover Letter' },
  { value: 'academic', label: 'Academic' },
  { value: 'other', label: 'Other' },
];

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
  onUploadVaultDocument,
  showOpenButton = false,
}) {
  const { documents = [], factsCount = 0, supported, apiMode, error } =
    syncedState;
  const [uploadCategory, setUploadCategory] = useState('personal_record');
  const [isUploading, setIsUploading] = useState(false);
  const [uploadSuccess, setUploadSuccess] = useState(null);
  const [uploadError, setUploadError] = useState(null);
  const fileInputRef = useRef(null);

  async function handleFileSelected(event) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || typeof onUploadVaultDocument !== 'function') {
      return;
    }

    setIsUploading(true);
    setUploadError(null);
    setUploadSuccess(null);
    try {
      const res = await onUploadVaultDocument(file, uploadCategory);
      if (!res || !res.ok) {
        setUploadError(res?.error || 'Failed to upload document.');
        return;
      }
      setUploadSuccess({
        mode: res.mode || 'vault',
        pendingCount: res.pendingCount ?? 0,
        filename: res.document?.filename || file.name,
      });
    } catch (err) {
      setUploadError(
        err instanceof Error ? err.message : 'Failed to upload document.',
      );
    } finally {
      setIsUploading(false);
    }
  }

  let badgeText = 'Offline';
  let badgeClass = 'border-[#f5b324]/70 bg-[#ecda98]/45 text-[#593d00]';

  if (apiMode === 'mock' && supported) {
    badgeText = 'Mock v1.1';
    badgeClass = 'border-[#2b59d1]/40 bg-[#cfdaf5]/65 text-[#2b59d1]';
  } else if (supported) {
    badgeText = 'Synced';
    badgeClass = 'border-[#34c77b]/60 bg-[#a7fccd]/40 text-[#125835]';
  }

  return (
    <section className="hl-key-card rounded-[20px] p-3.5">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-mono text-[9.5px] tracking-[0.08em] text-hl-muted uppercase">
            VAULT SYNC
          </p>
          <div className="mt-0.5 flex items-center gap-1.5">
            <FileText
              className="h-3.5 w-3.5 shrink-0 text-hl-ink"
              aria-hidden="true"
            />
            <h2 className="hl-brand-serif text-[15px] text-hl-ink">
              Uploaded Documents
            </h2>
          </div>
          <p className="mt-0.5 text-[10.5px] text-hl-secondary">
            From HireLoop AI Web Workspace
            {factsCount > 0 ? ` · ${factsCount} approved facts` : ''}
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <span
            className={`rounded-full border px-2 py-0.5 font-mono text-[9.5px] tracking-[0.04em] uppercase ${badgeClass}`}
          >
            {badgeText}
          </span>

          <button
            type="button"
            onClick={onRefresh}
            disabled={isRefreshing}
            title="Refresh synced documents"
            aria-label="Refresh synced documents"
            className="inline-flex cursor-pointer items-center justify-center rounded-full border border-hl-border bg-hl-canvas p-1.5 text-hl-secondary hover:border-hl-ink hover:text-hl-ink disabled:opacity-50"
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
                className="rounded-[14px] border border-hl-border bg-hl-canvas px-3 py-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    title={doc.filename}
                    className="truncate text-[11.5px] font-medium text-hl-ink"
                  >
                    {doc.filename}
                  </span>
                  <span className="shrink-0 rounded-full border border-hl-border bg-[#cfdaf5]/45 px-2 py-0.5 font-mono text-[9.5px] text-hl-ink">
                    {categoryLabel}
                  </span>
                </div>

                <div className="mt-1 flex items-center justify-between gap-2 font-mono text-[10px] text-hl-muted">
                  <span>{formatBytes(doc.size_bytes)}</span>
                  <span className="text-[#1f7a4c]">
                    {doc.approved_facts_count} approved fact
                    {doc.approved_facts_count === 1 ? '' : 's'}
                  </span>
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        <div className="mt-3 rounded-[14px] border border-dashed border-hl-border bg-hl-canvas p-3">
          <div className="flex items-start gap-2">
            {supported ? (
              <Cloud
                className="mt-0.5 h-3.5 w-3.5 shrink-0 text-hl-secondary"
                aria-hidden="true"
              />
            ) : (
              <CloudOff
                className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#8a5d00]"
                aria-hidden="true"
              />
            )}
            <div className="min-w-0 space-y-1">
              <p className="text-[11.5px] leading-snug text-hl-ink">
                Connect your account on the HireLoop AI web app to sync
                documents.
              </p>
              {error && (
                <p className="text-[10.5px] leading-snug text-hl-secondary">
                  {error}
                </p>
              )}
              {localPdfCount > 0 && (
                <p className="font-mono text-[10.5px] text-[#1f7a4c]">
                  {localPdfCount} local IndexedDB PDF
                  {localPdfCount === 1 ? '' : 's'} ready offline
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {typeof onUploadVaultDocument === 'function' && (
        <div className="mt-2.5 space-y-2 border-t border-hl-border pt-2.5">
          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,.docx,.txt,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain"
            className="hidden"
            onChange={handleFileSelected}
          />

          <div className="flex items-center gap-1.5">
            <select
              aria-label="Document category"
              value={uploadCategory}
              onChange={(e) => setUploadCategory(e.target.value)}
              disabled={isUploading}
              className="min-w-0 flex-1 rounded-[12px] border border-hl-border bg-hl-canvas px-2 py-1.5 font-mono text-[10.5px] text-hl-ink"
            >
              {UPLOAD_CATEGORY_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={isUploading}
              className="hl-btn-black flex shrink-0 cursor-pointer items-center gap-1.5 px-3 py-1.5 text-[10px] disabled:opacity-50"
            >
              {isUploading ? (
                <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
              ) : (
                <Upload className="h-3 w-3" aria-hidden="true" />
              )}
              <span>{isUploading ? 'Uploading...' : 'Upload Document'}</span>
            </button>
          </div>

          {uploadSuccess && (
            <div className="rounded-[12px] border border-[#34c77b]/60 bg-[#a7fccd]/35 px-2.5 py-2 text-[11px] leading-snug text-[#125835]">
              {uploadSuccess.mode === 'local_fallback' ? (
                <div className="flex items-start gap-1.5">
                  <CheckCircle2
                    className="mt-0.5 h-3.5 w-3.5 shrink-0"
                    aria-hidden="true"
                  />
                  <span>
                    Saved {uploadSuccess.filename} locally for immediate autofill!
                  </span>
                </div>
              ) : (
                <>
                  <div className="flex items-start gap-1.5">
                    <CheckCircle2
                      className="mt-0.5 h-3.5 w-3.5 shrink-0"
                      aria-hidden="true"
                    />
                    <span>
                      Uploaded! {uploadSuccess.pendingCount} extracted fact
                      {uploadSuccess.pendingCount === 1 ? '' : 's'} ready to review
                      in Document Vault
                    </span>
                  </div>
                  {typeof onOpenVault === 'function' && (
                    <button
                      type="button"
                      onClick={onOpenVault}
                      className="mt-1.5 inline-flex cursor-pointer items-center gap-1 font-mono text-[10px] font-medium text-[#125835] underline"
                    >
                      <span>Review &amp; Approve in Vault</span>
                      <ExternalLink className="h-3 w-3" aria-hidden="true" />
                    </button>
                  )}
                </>
              )}
            </div>
          )}

          {uploadError && (
            <div
              role="alert"
              className="flex items-start gap-1.5 rounded-[12px] border border-[#f5b324]/70 bg-[#ecda98]/45 px-2.5 py-2 text-[10.5px] leading-snug text-[#593d00]"
            >
              <AlertTriangle
                className="mt-0.5 h-3.5 w-3.5 shrink-0"
                aria-hidden="true"
              />
              <span>{uploadError}</span>
            </div>
          )}
        </div>
      )}

      {showOpenButton && (
        <button
          type="button"
          onClick={onOpenVault}
          className="hl-btn-outline mt-2.5 flex w-full cursor-pointer items-center justify-center gap-1.5 px-3 py-2 text-[11px]"
        >
          <FolderPlus className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Open Document Vault</span>
        </button>
      )}
    </section>
  );
}
