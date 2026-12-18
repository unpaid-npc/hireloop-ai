import { FileCode2, Loader2, UploadCloud, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import { importPhaseBLinkedInJobs } from '../../services/phaseBClient.js';

const MAX_IMPORT_BYTES = 2 * 1024 * 1024; // 2 MB hard safety bound

function inferFormatFromFilename(filename) {
  const lower = String(filename || '')
    .trim()
    .toLowerCase();
  if (lower.endsWith('.json')) return 'json';
  if (lower.endsWith('.csv')) return 'csv';
  return 'auto';
}

export default function LinkedInImportModal({
  isOpen,
  gatewayUrl,
  effectiveToken,
  onClose,
  onImportSuccess,
  showToast,
  formatFriendlyError,
}) {
  const [rawText, setRawText] = useState('');
  const [fileFormat, setFileFormat] = useState('auto');
  const [selectedFileName, setSelectedFileName] = useState('');
  const [importing, setImporting] = useState(false);
  const [errorInfo, setErrorInfo] = useState(null);

  const closeBtnRef = useRef(null);
  const fileInputRef = useRef(null);
  const previousFocusRef = useRef(null);

  useEffect(() => {
    if (!isOpen) return undefined;

    previousFocusRef.current = document.activeElement;
    const focusId = window.setTimeout(() => {
      closeBtnRef.current?.focus();
    }, 20);

    return () => {
      window.clearTimeout(focusId);
      if (
        previousFocusRef.current &&
        typeof previousFocusRef.current.focus === 'function'
      ) {
        previousFocusRef.current.focus();
      }
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return undefined;
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        onClose();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, onClose]);

  if (!isOpen) {
    return null;
  }

  const handleFileChange = async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;

    setErrorInfo(null);
    if (file.size > MAX_IMPORT_BYTES) {
      setSelectedFileName('');
      setErrorInfo({
        title: 'File exceeds 2 MB limit',
        message:
          'Choose a JSON or CSV export up to 2 MB (or paste a smaller subset of rows).',
      });
      event.target.value = '';
      return;
    }

    try {
      const content = await file.text();
      if (new TextEncoder().encode(content).byteLength > MAX_IMPORT_BYTES) {
        setSelectedFileName('');
        setErrorInfo({
          title: 'File exceeds 2 MB limit',
          message:
            'Choose a JSON or CSV export up to 2 MB (or paste a smaller subset of rows).',
        });
        event.target.value = '';
        return;
      }
      setSelectedFileName(file.name);
      setFileFormat(inferFormatFromFilename(file.name));
      setRawText(content);
    } catch {
      setErrorInfo({
        title: 'Could not read selected file',
        message: 'Select a valid UTF-8 .json or .csv text file and try again.',
      });
    }
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (importing) return;

    const trimmed = rawText.trim();
    if (!trimmed) {
      setErrorInfo({
        title: 'Add JSON or CSV job rows first',
        message:
          'Upload a .json / .csv file (up to 2 MB) or paste exported LinkedIn job postings below.',
      });
      return;
    }

    const utf8Bytes = new TextEncoder().encode(trimmed).byteLength;
    if (utf8Bytes > MAX_IMPORT_BYTES) {
      setErrorInfo({
        title: 'Payload exceeds 2 MB limit',
        message:
          'Trim the pasted JSON or CSV below 2 MB before importing into HireLoop.',
      });
      return;
    }

    setImporting(true);
    setErrorInfo(null);

    try {
      const res = await importPhaseBLinkedInJobs(
        {
          raw_text: trimmed,
          file_format: fileFormat,
          max_rows: 100,
        },
        {
          baseUrl: gatewayUrl,
          authToken: effectiveToken,
        },
      );

      const importedJobs = Array.isArray(res?.jobs) ? res.jobs : [];
      if (importedJobs.length === 0) {
        setErrorInfo({
          title: 'No valid job postings found',
          message:
            'Include at least Title, Company, or Job URL columns/fields in your JSON or CSV data.',
        });
        return;
      }

      onImportSuccess(res);
      onClose();
    } catch (err) {
      const formatted =
        typeof formatFriendlyError === 'function'
          ? formatFriendlyError(err)
          : {
              title: 'Import could not be completed',
              message: err instanceof Error ? err.message : 'Please try again.',
            };
      setErrorInfo(formatted);
      if (typeof showToast === 'function') {
        showToast('error', formatted.title);
      }
    } finally {
      setImporting(false);
    }
  };

  return (
    <div
      className="hl-backdrop-enter fixed inset-0 z-50 flex items-center justify-center bg-[#020a07]/75 p-4 backdrop-blur-[4px]"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="hl-linkedin-import-modal-title"
        className="hl-modal-surface hl-modal-enter flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden p-5 sm:p-7"
      >
        <div className="flex items-start justify-between gap-4 border-b border-[#f4efe2]/12 pb-4">
          <div className="min-w-0 flex-1">
            <p className="hl-eyebrow">Offline Job List Import</p>
            <h3
              id="hl-linkedin-import-modal-title"
              className="mt-1 text-[22px] text-[#f4efe2]"
            >
              Import LinkedIn JSON / CSV
            </h3>
            <p className="mt-0.5 font-mono text-[12px] text-[#f4efe2]/70">
              Bring saved LinkedIn or spreadsheet job lists into Find Jobs for
              fit checks, cover letter drafts, and Excel ranking.
            </p>
          </div>

          <button
            ref={closeBtnRef}
            type="button"
            onClick={onClose}
            aria-label="Close LinkedIn import dialog"
            className="hl-btn-subtle shrink-0 cursor-pointer px-3 py-1.5"
          >
            <span>Close</span>
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>

        <form
          onSubmit={handleSubmit}
          className="mt-4 min-h-0 flex-1 space-y-4 overflow-y-auto pr-1"
        >
          {errorInfo && (
            <div className="hl-panel-fade rounded-[18px] border border-[#e5484d]/45 bg-[#e5484d]/15 px-4 py-3 font-mono text-[12.5px] text-[#fca5a5] [overflow-wrap:anywhere]">
              <p className="font-medium">{errorInfo.title}</p>
              <p className="mt-0.5">{errorInfo.message}</p>
            </div>
          )}

          {/* File Picker Box */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-[18px] border border-dashed border-[#f4efe2]/20 bg-[#f4efe2]/[0.03] px-4 py-3.5 transition-colors hover:border-[#f4efe2]/30">
            <div className="flex min-w-0 flex-1 items-center gap-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#D9FE9A]/30 bg-[#f4efe2]/[0.05] text-[#D9FE9A]">
                <UploadCloud className="h-4 w-4" aria-hidden="true" />
              </span>
              <div className="min-w-0 flex-1 font-mono text-[12px]">
                <p
                  title={selectedFileName || undefined}
                  className="truncate font-medium text-[#f4efe2]"
                >
                  {selectedFileName || 'Upload .json or .csv file (max 2 MB)'}
                </p>
                <p className="text-[11.5px] text-[#f4efe2]/55">
                  Supports LinkedIn job exports or custom Title / Company / URL
                  columns
                </p>
              </div>
            </div>

            <div className="shrink-0">
              <input
                ref={fileInputRef}
                id="hl-linkedin-file-input"
                type="file"
                accept=".json,.csv,application/json,text/csv"
                onChange={handleFileChange}
                className="sr-only"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="hl-btn-subtle cursor-pointer px-3.5 py-1.5 text-[11.5px]"
              >
                <FileCode2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Choose File</span>
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <label
              htmlFor="hl-linkedin-raw-textarea"
              className="hl-eyebrow block"
            >
              Or Paste Raw JSON / CSV
            </label>

            <label className="inline-flex items-center gap-2 font-mono text-[11.5px] text-[#f4efe2]/75">
              <span className="text-[#7FB59A]">Format</span>
              <select
                aria-label="Import format"
                value={fileFormat}
                onChange={(e) => setFileFormat(e.target.value)}
                className="hl-input-well cursor-pointer px-2.5 py-1 font-mono text-[11.5px]"
              >
                <option value="auto">Auto-detect</option>
                <option value="json">JSON</option>
                <option value="csv">CSV</option>
              </select>
            </label>
          </div>

          <textarea
            id="hl-linkedin-raw-textarea"
            rows={8}
            value={rawText}
            onChange={(e) => setRawText(e.target.value)}
            placeholder={
              '[{"title": "Software Engineer", "company": "Razorpay", "location": "Bengaluru", "jobUrl": "https://www.linkedin.com/jobs/view/123"}]'
            }
            className="hl-input-well w-full p-3.5 font-mono text-[12px] leading-[1.5]"
          />

          <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-[#f4efe2]/12 pt-4">
            <button
              type="button"
              onClick={onClose}
              className="hl-btn-subtle cursor-pointer px-4 py-2 text-[12px]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={importing || !rawText.trim()}
              className="hl-btn-blue cursor-pointer px-5 py-2.5 text-[12px]"
            >
              {importing ? (
                <Loader2
                  className="h-3.5 w-3.5 animate-spin"
                  aria-hidden="true"
                />
              ) : (
                <UploadCloud className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>{importing ? 'Importing...' : 'Import Jobs'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
