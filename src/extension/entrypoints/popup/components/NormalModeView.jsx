import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  FileText,
  FolderPlus,
  Loader2,
  Upload,
} from 'lucide-react';
import { useRef, useState } from 'react';

const UPLOAD_CATEGORIES = [
  { value: 'personal_record', label: 'Personal Record' },
  { value: 'resume', label: 'Resume' },
  { value: 'cover_letter', label: 'Cover Letter' },
  { value: 'academic', label: 'Academic' },
  { value: 'other', label: 'Other' },
];

const ACTIVE_SOURCE_BADGE = {
  live_vault: {
    label: 'Live Vault',
    className: 'border-[#16a34a]/50 bg-[#dcfce7] text-[#14532d]',
  },
  mock_vault: {
    label: 'Contract Mock v1.1',
    className: 'border-[#2563eb]/40 bg-[#dbeafe] text-[#1e3a8a]',
  },
  local_synthetic: {
    label: 'Local Synthetic Fallback',
    className: 'border-[#2563eb]/40 bg-[#dbeafe] text-[#1e3a8a]',
  },
  local_uploaded: {
    label: 'Local Profile',
    className: 'border-[#16a34a]/50 bg-[#dcfce7] text-[#14532d]',
  },
  none: {
    label: 'No Source',
    className: 'border-[#d97706]/50 bg-[#fef3c7] text-[#78350f]',
  },
};

export default function NormalModeView({
  syncedState,
  activeSource = 'none',
  localPdfCount,
  autoFillSummary,
  noticeMessage,
  errorMessage,
  onOpenVault,
  onUploadVaultDocument,
}) {
  const sourceBadge = ACTIVE_SOURCE_BADGE[activeSource] || ACTIVE_SOURCE_BADGE.none;
  const [uploadCategory, setUploadCategory] = useState('personal_record');
  const [isUploading, setIsUploading] = useState(false);
  const [uploadSuccess, setUploadSuccess] = useState(null);
  const [uploadError, setUploadError] = useState(null);
  const uploadInputRef = useRef(null);

  const syncedDocs = Array.isArray(syncedState?.documents)
    ? syncedState.documents
    : [];

  async function handleQuickUpload(event) {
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

  let docSummary = 'No resume saved yet — add one to autofill faster.';
  if (syncedDocs.length > 0) {
    docSummary = `${syncedDocs.length} document${syncedDocs.length === 1 ? '' : 's'} synced from your account.`;
  } else if (localPdfCount > 0) {
    docSummary = `${localPdfCount} resume PDF${localPdfCount === 1 ? '' : 's'} ready on this device.`;
  }

  return (
    <div className="space-y-2.5">
      {/* Document Vault Sync Card */}
      <section className="hl-key-card-tint rounded-[22px] p-3.5">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-2">
              <p className="font-mono text-[9.5px] tracking-[0.08em] text-hl-muted uppercase">
                DOCUMENT VAULT
              </p>
              <span
                className={`rounded-full border px-2 py-0.5 font-mono text-[9px] font-medium ${sourceBadge.className}`}
              >
                {sourceBadge.label}
              </span>
            </div>
            <div className="mt-1 flex items-center gap-1.5">
              <FileText
                className="h-3.5 w-3.5 shrink-0 text-hl-ink"
                aria-hidden="true"
              />
              <h2 className="hl-brand-serif text-[16px] text-hl-ink">
                My Resume &amp; Documents
              </h2>
            </div>
            <p className="mt-1 text-[11px] leading-snug text-hl-secondary">
              {docSummary}
            </p>
          </div>
        </div>

        {syncedDocs.length > 0 && (
          <ul className="mt-2.5 space-y-1">
            {syncedDocs.slice(0, 2).map((doc) => (
              <li
                key={doc.document_id}
                className="truncate rounded-full border border-hl-border bg-hl-canvas px-3 py-1 font-mono text-[10.5px] text-hl-ink"
              >
                {doc.filename}
              </li>
            ))}
          </ul>
        )}

        {typeof onUploadVaultDocument === 'function' && (
          <div className="mt-2.5 space-y-2 border-t border-hl-border/70 pt-2.5">
            <input
              ref={uploadInputRef}
              type="file"
              accept=".pdf,.docx,.txt,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain"
              className="hidden"
              onChange={handleQuickUpload}
            />
            <div className="flex items-center gap-1.5">
              <select
                aria-label="Upload document category"
                value={uploadCategory}
                onChange={(e) => setUploadCategory(e.target.value)}
                disabled={isUploading}
                className="min-w-0 flex-1 rounded-[12px] border border-hl-border bg-hl-canvas px-2 py-1.5 font-mono text-[10.5px] text-hl-ink"
              >
                {UPLOAD_CATEGORIES.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => uploadInputRef.current?.click()}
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
              <div className="rounded-[12px] border border-[#34c77b]/60 bg-[#a7fccd]/45 px-2.5 py-2 text-[11px] leading-snug text-[#125835]">
                {uploadSuccess.mode === 'local_fallback' ? (
                  <p>
                    Saved {uploadSuccess.filename} locally for immediate PDF &amp; profile autofill!
                  </p>
                ) : (
                  <>
                    <p>
                      Uploaded! {uploadSuccess.pendingCount} extracted fact
                      {uploadSuccess.pendingCount === 1 ? '' : 's'} ready to review
                      in Document Vault
                    </p>
                    <button
                      type="button"
                      onClick={onOpenVault}
                      className="mt-1 inline-flex cursor-pointer items-center gap-1 font-mono text-[10px] font-medium text-[#125835] underline"
                    >
                      <span>Review &amp; Approve in Vault</span>
                      <ExternalLink className="h-3 w-3" aria-hidden="true" />
                    </button>
                  </>
                )}
              </div>
            )}

            {uploadError && (
              <div
                role="alert"
                className="rounded-[12px] border border-[#f5b324]/70 bg-[#ecda98]/55 px-2.5 py-1.5 text-[10.5px] text-[#593d00]"
              >
                {uploadError}
              </div>
            )}
          </div>
        )}

        <button
          type="button"
          onClick={onOpenVault}
          className="hl-btn-outline mt-2.5 flex w-full cursor-pointer items-center justify-center gap-1.5 px-3 py-2 text-[11px]"
        >
          <FolderPlus className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Manage Documents</span>
          <ExternalLink className="h-3 w-3 text-hl-secondary" aria-hidden="true" />
        </button>
      </section>

      {noticeMessage && (
        <div className="flex items-start gap-2 rounded-[16px] border border-[#34c77b]/60 bg-[#a7fccd]/40 px-3 py-2 text-[11px] leading-snug text-[#125835]">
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
          className="flex items-start gap-2 rounded-[16px] border border-[#f5b324]/70 bg-[#ecda98]/45 px-3 py-2 text-[11px] leading-snug text-[#593d00]"
        >
          <AlertTriangle
            className="mt-0.5 h-3.5 w-3.5 shrink-0"
            aria-hidden="true"
          />
          <span>{errorMessage}</span>
        </div>
      )}

      {autoFillSummary && (
        <section
          aria-live="polite"
          className="rounded-[18px] border border-[#34c77b]/60 bg-[#a7fccd]/35 px-3.5 py-2.5"
        >
          <p className="font-mono text-[9.5px] tracking-[0.08em] text-[#1f7a4c] uppercase">
            AUTOFILL RESULT
          </p>
          <p className="mt-0.5 text-[12px] font-medium text-[#125835]">
            Filled {autoFillSummary.auto_filled_count} field
            {autoFillSummary.auto_filled_count === 1 ? '' : 's'}
            {autoFillSummary.files_attached_count > 0
              ? ` · Attached ${autoFillSummary.files_attached_count} ${autoFillSummary.files_attached_count === 1 ? 'File' : 'Files'}`
              : ''}
          </p>
          {autoFillSummary.manual_amber_count > 0 && (
            <p className="mt-0.5 text-[11px] text-[#4e4d4d]">
              {autoFillSummary.manual_amber_count} field
              {autoFillSummary.manual_amber_count === 1 ? '' : 's'} left for
              your review.
            </p>
          )}
        </section>
      )}
    </div>
  );
}
