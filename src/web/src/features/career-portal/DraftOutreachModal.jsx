import {
  Check,
  Copy,
  Download,
  FileText,
  Loader2,
  MailCheck,
  RefreshCw,
  ShieldCheck,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';

import {
  exportPhaseBDraftDocx,
  generatePhaseBDrafts,
} from '../../services/phaseBClient.js';

const TONE_OPTIONS = Object.freeze([
  { id: 'concise', label: 'Concise' },
  { id: 'warm', label: 'Warm' },
  { id: 'technical', label: 'Technical' },
]);

const DRAFT_TABS = Object.freeze([
  { id: 'cover_letter', label: 'Cover Letter', icon: FileText },
  { id: 'outreach', label: 'Recruiter Outreach', icon: MailCheck },
]);

const MAX_LINKEDIN_DM_CHARS = 450;

function sanitizeDownloadSlug(value, maxLen = 32) {
  return String(value || '')
    .trim()
    .replace(/[^A-Za-z0-9]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, maxLen)
    .replace(/_$/g, '');
}

function buildClientDocxFilename(company, jobTitle) {
  const parts = ['HireLoop_Cover_Letter'];
  const compSlug = sanitizeDownloadSlug(company, 28);
  const titleSlug = sanitizeDownloadSlug(jobTitle, 32);
  if (compSlug) parts.push(compSlug);
  if (titleSlug) parts.push(titleSlug);
  return `${parts.join('_')}.docx`;
}

function formatCoverLetterClipboardText(coverLetter) {
  if (!coverLetter) return '';
  const blocks = [];
  if (coverLetter.subject) {
    blocks.push(`Subject: ${coverLetter.subject.trim()}`);
  }
  if (coverLetter.greeting) {
    blocks.push(coverLetter.greeting.trim());
  }
  if (Array.isArray(coverLetter.paragraphs)) {
    for (const para of coverLetter.paragraphs) {
      const cleaned = String(para || '').trim();
      if (cleaned) blocks.push(cleaned);
    }
  }
  if (coverLetter.sign_off) {
    blocks.push(coverLetter.sign_off.trim());
  }
  return blocks.join('\n\n');
}

function formatOutreachEmailClipboardText(outreach) {
  if (!outreach) return '';
  const blocks = [];
  if (outreach.email_subject) {
    blocks.push(`Subject: ${outreach.email_subject.trim()}`);
  }
  if (outreach.email_body) {
    blocks.push(outreach.email_body.trim());
  }
  return blocks.join('\n\n');
}

export default function DraftOutreachModal({
  isOpen,
  job,
  gatewayUrl,
  effectiveToken,
  resumeText = '',
  documentId = '',
  candidateName = '',
  resumeSourceLabel = 'Active Resume',
  onClose,
  showToast,
  formatFriendlyError,
}) {
  const [activeTab, setActiveTab] = useState('cover_letter');
  const [tone, setTone] = useState('concise');
  const [loading, setLoading] = useState(() =>
    Boolean(
      isOpen &&
        job &&
        (String(resumeText || '').trim() || String(documentId || '').trim()),
    ),
  );
  const [exportingDocx, setExportingDocx] = useState(false);
  const [errorInfo, setErrorInfo] = useState(() =>
    !String(resumeText || '').trim() && !String(documentId || '').trim()
      ? {
          title: 'Resume needed to generate drafts',
          message:
            'Upload or select a resume in Document Vault first so drafts stay grounded in your verified facts.',
        }
      : null,
  );
  const [warnings, setWarnings] = useState([]);
  const [coverLetter, setCoverLetter] = useState(null);
  const [outreach, setOutreach] = useState(null);
  const [copiedKey, setCopiedKey] = useState('');

  const closeBtnRef = useRef(null);
  const previousFocusRef = useRef(null);
  const requestSeqRef = useRef(0);
  const copyTimerRef = useRef(null);

  const trimmedResumeText = String(resumeText || '').trim();
  const trimmedDocId = String(documentId || '').trim();
  const hasResumeInput = Boolean(trimmedResumeText || trimmedDocId);

  const runDraftGeneration = useCallback(
    async (targetTone) => {
      if (!job) return;
      if (!hasResumeInput) {
        setErrorInfo({
          title: 'Resume needed to generate drafts',
          message:
            'Upload or select a resume in Document Vault first so drafts stay grounded in your verified facts.',
        });
        return;
      }

      requestSeqRef.current += 1;
      const seq = requestSeqRef.current;
      setLoading(true);
      setErrorInfo(null);

      try {
        const payload = {
          job_title: String(job.title || 'Open Role').trim(),
          company: String(job.company || 'Company').trim(),
          location: String(job.location || 'India').trim(),
          tone: targetTone,
        };
        const jd = String(job.description || job.jd_text || '').trim();
        if (jd) {
          payload.jd_text = jd;
        }
        const jobUrl = String(
          job.application_url || job.job_url || job.url || '',
        ).trim();
        if (jobUrl) {
          payload.job_url = jobUrl;
        }
        if (trimmedResumeText) {
          payload.resume_text = trimmedResumeText;
        }
        if (trimmedDocId) {
          payload.document_id = trimmedDocId;
        }
        if (candidateName && String(candidateName).trim()) {
          payload.candidate_name = String(candidateName).trim();
        }

        const res = await generatePhaseBDrafts(payload, {
          baseUrl: gatewayUrl,
          authToken: effectiveToken,
        });
        if (requestSeqRef.current !== seq) return;

        setCoverLetter(res?.cover_letter || null);
        setOutreach(res?.outreach || null);
        setWarnings(Array.isArray(res?.warnings) ? res.warnings : []);
      } catch (err) {
        if (requestSeqRef.current !== seq) return;
        const formatted =
          typeof formatFriendlyError === 'function'
            ? formatFriendlyError(err)
            : {
                title: 'Could not generate drafts',
                message: err instanceof Error ? err.message : 'Please try again.',
              };
        setErrorInfo(formatted);
      } finally {
        if (requestSeqRef.current === seq) {
          setLoading(false);
        }
      }
    },
    [
      job,
      hasResumeInput,
      trimmedResumeText,
      trimmedDocId,
      candidateName,
      gatewayUrl,
      effectiveToken,
      formatFriendlyError,
    ],
  );

  useEffect(() => {
    if (!isOpen || !job) {
      return undefined;
    }

    previousFocusRef.current = document.activeElement;
    const focusId = window.setTimeout(() => {
      closeBtnRef.current?.focus();
    }, 20);

    if (hasResumeInput) {
      requestSeqRef.current += 1;
      const seq = requestSeqRef.current;
      const payload = {
        job_title: String(job.title || 'Open Role').trim(),
        company: String(job.company || 'Company').trim(),
        location: String(job.location || 'India').trim(),
        tone: 'concise',
      };
      const jd = String(job.description || job.jd_text || '').trim();
      if (jd) {
        payload.jd_text = jd;
      }
      const jobUrl = String(
        job.application_url || job.job_url || job.url || '',
      ).trim();
      if (jobUrl) {
        payload.job_url = jobUrl;
      }
      if (trimmedResumeText) {
        payload.resume_text = trimmedResumeText;
      }
      if (trimmedDocId) {
        payload.document_id = trimmedDocId;
      }
      if (candidateName && String(candidateName).trim()) {
        payload.candidate_name = String(candidateName).trim();
      }

      generatePhaseBDrafts(payload, {
        baseUrl: gatewayUrl,
        authToken: effectiveToken,
      })
        .then((res) => {
          if (requestSeqRef.current !== seq) return;
          setCoverLetter(res?.cover_letter || null);
          setOutreach(res?.outreach || null);
          setWarnings(Array.isArray(res?.warnings) ? res.warnings : []);
        })
        .catch((err) => {
          if (requestSeqRef.current !== seq) return;
          const formatted =
            typeof formatFriendlyError === 'function'
              ? formatFriendlyError(err)
              : {
                  title: 'Could not generate drafts',
                  message:
                    err instanceof Error ? err.message : 'Please try again.',
                };
          setErrorInfo(formatted);
        })
        .finally(() => {
          if (requestSeqRef.current === seq) {
            setLoading(false);
          }
        });
    }

    return () => {
      window.clearTimeout(focusId);
      requestSeqRef.current += 1;
      if (copyTimerRef.current) {
        window.clearTimeout(copyTimerRef.current);
      }
      if (
        previousFocusRef.current &&
        typeof previousFocusRef.current.focus === 'function'
      ) {
        previousFocusRef.current.focus();
      }
    };
  }, [
    isOpen,
    job,
    hasResumeInput,
    trimmedResumeText,
    trimmedDocId,
    candidateName,
    gatewayUrl,
    effectiveToken,
    formatFriendlyError,
  ]);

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

  if (!isOpen || !job) {
    return null;
  }

  const handleToneSelect = (nextTone) => {
    if (nextTone === tone && coverLetter) {
      return;
    }
    setTone(nextTone);
    void runDraftGeneration(nextTone);
  };

  const handleCopyText = async (text, keyLabel, toastMessage) => {
    const cleaned = String(text || '').trim();
    if (!cleaned) return;
    try {
      await navigator.clipboard.writeText(cleaned);
      setCopiedKey(keyLabel);
      if (copyTimerRef.current) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => {
        setCopiedKey('');
      }, 2000);
      if (typeof showToast === 'function') {
        showToast('success', toastMessage);
      }
    } catch {
      if (typeof showToast === 'function') {
        showToast('error', 'Clipboard access was blocked by your browser.');
      }
    }
  };

  const handleCopyActiveTab = () => {
    if (activeTab === 'cover_letter') {
      void handleCopyText(
        formatCoverLetterClipboardText(coverLetter),
        'active',
        'Copied cover letter draft to clipboard.',
      );
      return;
    }
    const combinedOutreach = [
      outreach?.linkedin_dm
        ? `LinkedIn Note (${outreach.linkedin_dm.length}/${MAX_LINKEDIN_DM_CHARS} chars):\n${outreach.linkedin_dm}`
        : '',
      formatOutreachEmailClipboardText(outreach),
    ]
      .filter(Boolean)
      .join('\n\n---\n\n');
    void handleCopyText(
      combinedOutreach,
      'active',
      'Copied recruiter outreach drafts to clipboard.',
    );
  };

  const handleParagraphChange = (index, nextVal) => {
    setCoverLetter((prev) => {
      if (!prev || !Array.isArray(prev.paragraphs)) return prev;
      const updated = [...prev.paragraphs];
      updated[index] = nextVal;
      return { ...prev, paragraphs: updated };
    });
  };

  const handleDownloadDocx = async () => {
    if (exportingDocx || loading || !coverLetter) {
      return;
    }
    setExportingDocx(true);
    setErrorInfo(null);

    try {
      const normalizedParagraphs = (coverLetter.paragraphs || []).map((p) => {
        const trimmed = String(p || '').trim();
        return trimmed || 'Reviewed by candidate.';
      });
      while (normalizedParagraphs.length < 3) {
        normalizedParagraphs.push(
          'Thank you for considering my application and reviewing my resume.',
        );
      }

      const safeCoverLetter = {
        ...coverLetter,
        subject:
          String(coverLetter.subject || '').trim() ||
          `Application for ${job.title} at ${job.company}`,
        greeting:
          String(coverLetter.greeting || '').trim() ||
          `Dear ${job.company} Hiring Team,`,
        paragraphs: normalizedParagraphs.slice(0, 4),
        sign_off: String(coverLetter.sign_off || '').trim() || 'Sincerely,',
        draft_only: true,
      };

      const safeOutreach = outreach
        ? {
            ...outreach,
            linkedin_dm: String(outreach.linkedin_dm || '')
              .trim()
              .slice(0, MAX_LINKEDIN_DM_CHARS),
            email_subject:
              String(outreach.email_subject || '').trim() ||
              `${job.title} at ${job.company}`,
            email_body:
              String(outreach.email_body || '').trim() ||
              `Hello ${job.company} Recruiting Team,`,
            draft_only: true,
          }
        : null;

      const payload = {
        job_title: String(job.title || 'Open Role').trim(),
        company: String(job.company || 'Company').trim(),
        location: String(job.location || 'India').trim(),
        tone,
        cover_letter: safeCoverLetter,
        outreach: safeOutreach,
        include_outreach: Boolean(safeOutreach),
        export_kind: 'cover_letter',
      };
      if (trimmedResumeText) {
        payload.resume_text = trimmedResumeText;
      }
      if (trimmedDocId) {
        payload.document_id = trimmedDocId;
      }
      if (candidateName && String(candidateName).trim()) {
        payload.candidate_name = String(candidateName).trim();
      }

      const blob = await exportPhaseBDraftDocx(payload, {
        baseUrl: gatewayUrl,
        authToken: effectiveToken,
      });

      const filename = buildClientDocxFilename(job.company, job.title);
      const downloadUrl = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = downloadUrl;
      anchor.download = filename;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(downloadUrl);

      if (typeof showToast === 'function') {
        showToast('success', `Downloaded ${filename}.`);
      }
    } catch (err) {
      const formatted =
        typeof formatFriendlyError === 'function'
          ? formatFriendlyError(err)
          : {
              title: 'Word export failed',
              message: err instanceof Error ? err.message : 'Please try again.',
            };
      setErrorInfo(formatted);
      if (typeof showToast === 'function') {
        showToast('error', formatted.title);
      }
    } finally {
      setExportingDocx(false);
    }
  };

  const dmLength = String(outreach?.linkedin_dm || '').length;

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
        aria-labelledby="hl-draft-modal-title"
        className="hl-modal-surface hl-modal-enter flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden p-5 sm:p-7"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-[#f4efe2]/12 pb-4">
          <div className="min-w-0 flex-1">
            <p className="hl-eyebrow">Draft Cover Letter &amp; Outreach</p>
            <h3
              id="hl-draft-modal-title"
              title={`${job.title} · ${job.company}`}
              className="mt-1 truncate text-[22px] text-[#f4efe2]"
            >
              {job.title} &middot; {job.company}
            </h3>
            <p className="mt-0.5 font-mono text-[12px] text-[#f4efe2]/70 [overflow-wrap:anywhere]">
              Grounded in{' '}
              <strong className="font-medium text-[#D9FE9A]">
                {resumeSourceLabel}
              </strong>
              {job.location ? ` · ${job.location}` : ''}
            </p>
          </div>

          <button
            ref={closeBtnRef}
            type="button"
            onClick={onClose}
            aria-label="Close draft dialog"
            className="hl-btn-subtle shrink-0 cursor-pointer px-3 py-1.5"
          >
            <span>Close</span>
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>

        {/* Strictly Draft-Only Human-in-the-Loop Notice */}
        <div className="mt-3.5 flex items-start gap-2.5 rounded-[16px] border border-[#7FB59A]/30 bg-[#f4efe2]/[0.05] px-4 py-2.5 font-mono text-[12px] text-[#f4efe2]/90">
          <ShieldCheck
            className="mt-0.5 h-4 w-4 shrink-0 text-[#D9FE9A]"
            aria-hidden="true"
          />
          <span>
            Draft only &mdash; grounded in your resume facts. Review and
            personalize before sending; HireLoop never submits applications or
            messages automatically.
          </span>
        </div>

        {/* Tabs + Tone Selector Bar */}
        <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2.5">
          <div
            role="tablist"
            aria-label="Application draft sections"
            className="hl-segmented-track inline-flex flex-wrap rounded-full p-1"
          >
            {DRAFT_TABS.map((tab) => {
              const Icon = tab.icon;
              const selected = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => setActiveTab(tab.id)}
                  className={`hl-press inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-1.5 font-mono text-[12px] ${
                    selected
                      ? 'hl-seg-on'
                      : 'text-[#f4efe2]/68 hover:text-[#f4efe2]'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-[11.5px] text-[#7FB59A]">Tone</span>
            <div
              role="group"
              aria-label="Draft tone"
              className="hl-segmented-track inline-flex rounded-full p-0.5"
            >
              {TONE_OPTIONS.map((opt) => {
                const active = tone === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={loading}
                    aria-pressed={active}
                    onClick={() => handleToneSelect(opt.id)}
                    className={`hl-press cursor-pointer rounded-full px-3 py-1 font-mono text-[11.5px] disabled:opacity-50 ${
                      active
                        ? 'bg-[#D9714A] font-medium text-[#1a0b05] shadow-xs'
                        : 'text-[#f4efe2]/68 hover:text-[#f4efe2]'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="mt-3.5 min-h-0 flex-1 space-y-3.5 overflow-y-auto pr-1">
          {errorInfo && (
            <div className="hl-panel-fade rounded-[18px] border border-[#e5484d]/45 bg-[#e5484d]/15 px-4 py-3 font-mono text-[12.5px] text-[#fca5a5] [overflow-wrap:anywhere]">
              <p className="font-medium">{errorInfo.title}</p>
              <p className="mt-0.5">{errorInfo.message}</p>
            </div>
          )}

          {warnings.length > 0 && !loading && (
            <div className="hl-portal-well hl-panel-fade px-4 py-2.5 font-mono text-[11.5px] text-[#f4efe2]/75 [overflow-wrap:anywhere]">
              {warnings[0]}
            </div>
          )}

          {loading && (
            <div
              role="status"
              aria-live="polite"
              className="hl-portal-well flex flex-col items-center justify-center gap-2.5 py-12 font-mono text-[13px] text-[#f4efe2]/75"
            >
              <Loader2
                className="h-5 w-5 animate-spin text-[#D9FE9A]"
                aria-hidden="true"
              />
              <span>Drafting resume-grounded cover letter and outreach...</span>
            </div>
          )}

          {!loading && coverLetter && activeTab === 'cover_letter' && (
            <div className="space-y-3">
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block">
                  <span className="hl-eyebrow block">Subject Line</span>
                  <input
                    type="text"
                    value={coverLetter.subject || ''}
                    onChange={(e) =>
                      setCoverLetter((prev) => ({
                        ...prev,
                        subject: e.target.value,
                      }))
                    }
                    className="hl-input-well mt-1 w-full px-3.5 py-2 text-[12.5px]"
                  />
                </label>

                <label className="block">
                  <span className="hl-eyebrow block">Greeting</span>
                  <input
                    type="text"
                    value={coverLetter.greeting || ''}
                    onChange={(e) =>
                      setCoverLetter((prev) => ({
                        ...prev,
                        greeting: e.target.value,
                      }))
                    }
                    className="hl-input-well mt-1 w-full px-3.5 py-2 text-[12.5px]"
                  />
                </label>
              </div>

              <div className="space-y-2.5">
                <span className="hl-eyebrow block">
                  Body Paragraphs (Editable)
                </span>
                {(coverLetter.paragraphs || []).map((para, idx) => (
                  <textarea
                    key={idx}
                    rows={3}
                    aria-label={`Cover letter paragraph ${idx + 1}`}
                    value={para}
                    onChange={(e) => handleParagraphChange(idx, e.target.value)}
                    className="hl-input-well w-full p-3 text-[12.5px] leading-[1.55]"
                  />
                ))}
              </div>

              <label className="block">
                <span className="hl-eyebrow block">Sign-Off</span>
                <textarea
                  rows={2}
                  value={coverLetter.sign_off || ''}
                  onChange={(e) =>
                    setCoverLetter((prev) => ({
                      ...prev,
                      sign_off: e.target.value,
                    }))
                  }
                  className="hl-input-well mt-1 w-full p-3 text-[12.5px]"
                />
              </label>

              {Array.isArray(coverLetter.grounded_points) &&
                coverLetter.grounded_points.length > 0 && (
                  <div className="hl-portal-well p-3.5">
                    <p className="hl-eyebrow">Grounded Resume Evidence</p>
                    <ul className="mt-2 space-y-1 font-mono text-[12px] text-[#f4efe2]/75">
                      {coverLetter.grounded_points.map((pt, idx) => (
                        <li key={idx} className="flex items-start gap-2">
                          <span
                            aria-hidden="true"
                            className="shrink-0 text-[#D9FE9A]"
                          >
                            &bull;
                          </span>
                          <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                            {pt}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
            </div>
          )}

          {!loading && outreach && activeTab === 'outreach' && (
            <div className="space-y-3.5">
              <div className="hl-portal-well p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label
                    htmlFor="hl-outreach-linkedin-dm"
                    className={`hl-eyebrow hl-tabular ${
                      dmLength >= 420 ? 'text-[#fde68a]' : ''
                    }`}
                  >
                    LinkedIn Connection / Recruiter Note ({dmLength}/
                    {MAX_LINKEDIN_DM_CHARS} chars)
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      handleCopyText(
                        outreach.linkedin_dm,
                        'dm',
                        'Copied LinkedIn note to clipboard.',
                      )
                    }
                    className="hl-btn-subtle cursor-pointer px-3 py-1 text-[11px]"
                  >
                    {copiedKey === 'dm' ? (
                      <Check className="h-3 w-3" aria-hidden="true" />
                    ) : (
                      <Copy className="h-3 w-3" aria-hidden="true" />
                    )}
                    <span>{copiedKey === 'dm' ? 'Copied' : 'Copy Note'}</span>
                  </button>
                </div>
                <textarea
                  id="hl-outreach-linkedin-dm"
                  rows={3}
                  maxLength={MAX_LINKEDIN_DM_CHARS}
                  value={outreach.linkedin_dm || ''}
                  onChange={(e) =>
                    setOutreach((prev) => ({
                      ...prev,
                      linkedin_dm: e.target.value.slice(
                        0,
                        MAX_LINKEDIN_DM_CHARS,
                      ),
                    }))
                  }
                  className="hl-input-well mt-2 w-full p-3 text-[12.5px] leading-[1.5]"
                />
              </div>

              <div className="hl-portal-well space-y-2.5 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="hl-eyebrow">Direct Recruiter Email</span>
                  <button
                    type="button"
                    onClick={() =>
                      handleCopyText(
                        formatOutreachEmailClipboardText(outreach),
                        'email',
                        'Copied recruiter email draft to clipboard.',
                      )
                    }
                    className="hl-btn-subtle cursor-pointer px-3 py-1 text-[11px]"
                  >
                    {copiedKey === 'email' ? (
                      <Check className="h-3 w-3" aria-hidden="true" />
                    ) : (
                      <Copy className="h-3 w-3" aria-hidden="true" />
                    )}
                    <span>
                      {copiedKey === 'email' ? 'Copied' : 'Copy Email'}
                    </span>
                  </button>
                </div>

                <label className="block">
                  <span className="font-mono text-[11px] text-[#7FB59A]">
                    Subject
                  </span>
                  <input
                    type="text"
                    aria-label="Recruiter email subject"
                    value={outreach.email_subject || ''}
                    onChange={(e) =>
                      setOutreach((prev) => ({
                        ...prev,
                        email_subject: e.target.value,
                      }))
                    }
                    className="hl-input-well mt-1 w-full px-3.5 py-2 text-[12.5px]"
                  />
                </label>

                <label className="block">
                  <span className="font-mono text-[11px] text-[#7FB59A]">
                    Message Body
                  </span>
                  <textarea
                    rows={6}
                    aria-label="Recruiter email body"
                    value={outreach.email_body || ''}
                    onChange={(e) =>
                      setOutreach((prev) => ({
                        ...prev,
                        email_body: e.target.value,
                      }))
                    }
                    className="hl-input-well mt-1 w-full p-3 text-[12.5px] leading-[1.55]"
                  />
                </label>
              </div>

              {Array.isArray(outreach.talking_points) &&
                outreach.talking_points.length > 0 && (
                  <div className="hl-portal-well p-3.5">
                    <p className="hl-eyebrow">Key Talking Points</p>
                    <ul className="mt-2 space-y-1 font-mono text-[12px] text-[#f4efe2]/75">
                      {outreach.talking_points.map((pt, idx) => (
                        <li key={idx} className="flex items-start gap-2">
                          <span
                            aria-hidden="true"
                            className="shrink-0 text-[#D9FE9A]"
                          >
                            &bull;
                          </span>
                          <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                            {pt}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
            </div>
          )}
        </div>

        {/* Footer Actions: Copy, Regenerate, Download Word (.docx) */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2.5 border-t border-[#f4efe2]/12 pt-4">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={loading || (!coverLetter && !outreach)}
              onClick={handleCopyActiveTab}
              className="hl-btn-ghost cursor-pointer px-4 py-2 text-[12px]"
            >
              {copiedKey === 'active' ? (
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>{copiedKey === 'active' ? 'Copied' : 'Copy'}</span>
            </button>

            <button
              type="button"
              disabled={loading || !hasResumeInput}
              onClick={() => runDraftGeneration(tone)}
              className="hl-btn-subtle cursor-pointer px-4 py-2 text-[12px]"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span>Regenerate</span>
            </button>
          </div>

          <button
            type="button"
            disabled={loading || exportingDocx || !coverLetter}
            onClick={handleDownloadDocx}
            className="hl-btn-blue w-full cursor-pointer px-5 py-2.5 text-[12px] sm:w-auto"
          >
            {exportingDocx ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>
              {exportingDocx
                ? 'Building Word (.docx)...'
                : 'Download Word (.docx)'}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
