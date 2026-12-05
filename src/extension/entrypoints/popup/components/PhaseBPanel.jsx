import {
  BookmarkCheck,
  CheckCircle2,
  ExternalLink,
  FileCheck2,
  Loader2,
  ShieldAlert,
} from 'lucide-react';
import { useEffect, useState } from 'react';

import { isHireLoopAppOrigin } from '@/utils/webBridgeProtocol';

const SAMPLE_CV_GROUND_TRUTH = [
  '# Aarav Sharma',
  'Email: aarav.synthetic@example.com',
  '',
  '## Summary',
  'Backend Engineer focused on Python and FastAPI microservices.',
  '',
  '## Work Experience',
  '### FinStack Labs — Bengaluru, India',
  '**Senior Backend Engineer** · Feb 2022 – Present',
  '- Built Python and FastAPI microservices in production.',
  '- Reduced API latency 40% across 12 FastAPI microservices.',
  '',
  '## Education',
  '- B.Tech Computer Science, GLA University (2020)',
  '',
  '## Skills',
  '- Backend: Python, FastAPI',
].join('\n');

function inspectActiveTabContext(tab) {
  const url = typeof tab?.url === 'string' ? tab.url.trim() : '';
  const title = typeof tab?.title === 'string' ? tab.title.trim() : '';

  if (!url || !/^https?:\/\//i.test(url)) {
    return { mode: 'non_job', reason: 'browser_page' };
  }

  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return { mode: 'non_job', reason: 'invalid_url' };
  }

  if (isHireLoopAppOrigin(parsed.origin)) {
    return { mode: 'hireloop_home', reason: 'own_app' };
  }

  const host = parsed.hostname.toLowerCase();
  if (
    (host === '127.0.0.1' || host === 'localhost') &&
    (parsed.port === '8000' || parsed.port === '8001' || parsed.port === '8002')
  ) {
    return { mode: 'non_job', reason: 'api_docs' };
  }

  let provider = 'custom';
  if (host.includes('greenhouse')) provider = 'greenhouse';
  else if (host.includes('ashby')) provider = 'ashby';
  else if (host.includes('lever')) provider = 'lever';
  else if (host.includes('workday')) provider = 'workday';

  const parts = title.split(/\s*[-|—]\s*/).filter(Boolean);
  return {
    mode: 'job_page',
    company: parts[1] || host.replace(/^www\./, ''),
    role: parts[0] || 'Job Application',
    canonical_url: url,
    ats_provider: provider,
  };
}

export default function PhaseBPanel({ profile, onDocumentsUpdated }) {
  const [tabContext, setTabContext] = useState({ mode: 'non_job' });
  const [isReady, setIsReady] = useState(false);
  const [company, setCompany] = useState('');
  const [role, setRole] = useState('');
  const [canonicalUrl, setCanonicalUrl] = useState('');
  const [atsProvider, setAtsProvider] = useState('custom');
  const [trackStatus, setTrackStatus] = useState('applied');
  const [busy, setBusy] = useState(null);
  const [feedback, setFeedback] = useState(null);
  const [errorInfo, setErrorInfo] = useState(null);

  useEffect(() => {
    let active = true;

    Promise.all([
      browser.runtime
        .sendMessage({ type: 'HIRELOOP_PHASE_B_HEALTH', probe: 'fast' })
        .catch(() => null),
      browser.tabs
        .query({ active: true, currentWindow: true })
        .catch(() => []),
    ]).then(([healthRes, tabs]) => {
      if (!active) return;
      setIsReady(Boolean(healthRes?.health?.available));
      const ctx = inspectActiveTabContext(tabs?.[0]);
      setTabContext(ctx);
      if (ctx.mode === 'job_page') {
        setCompany(ctx.company);
        setRole(ctx.role);
        setCanonicalUrl(ctx.canonical_url);
        setAtsProvider(ctx.ats_provider);
      }
    });

    return () => {
      active = false;
    };
  }, []);

  async function handleLogApplication() {
    setBusy('log');
    setFeedback(null);
    setErrorInfo(null);
    try {
      const res = await browser.runtime.sendMessage({
        type: 'HIRELOOP_PHASE_B_LOG_APPLICATION',
        payload: {
          company: company.trim() || 'Company',
          role: role.trim() || 'Role',
          canonical_url: canonicalUrl.trim(),
          ats_provider: atsProvider,
          status: trackStatus,
          notes: 'Saved from HireLoop Extension',
        },
      });
      if (!res || !res.ok) {
        setErrorInfo(res?.error || 'Could not save to My Applications.');
        return;
      }
      setFeedback(
        `Saved "${company.trim()}" (${res.application?.status}) to My Applications.`,
      );
    } catch {
      setErrorInfo('Could not reach HireLoop right now.');
    } finally {
      setBusy(null);
    }
  }

  async function handleStageTailoredPdf() {
    setBusy('tailor');
    setFeedback(null);
    setErrorInfo(null);
    try {
      const candidateName =
        (typeof profile?.full_name === 'string' && profile.full_name.trim()) ||
        [profile?.first_name, profile?.last_name].filter(Boolean).join(' ') ||
        'Aarav Sharma';
      const candidateEmail =
        (typeof profile?.email === 'string' && profile.email.trim()) ||
        'aarav.synthetic@example.com';
      const candidateTitle =
        (typeof profile?.current_title === 'string' &&
          profile.current_title.trim()) ||
        role.trim() ||
        'Senior Backend Engineer';

      const res = await browser.runtime.sendMessage({
        type: 'HIRELOOP_PHASE_B_STAGE_TAILORED_PDF',
        payload: {
          mode: 'render_payload',
          candidate: {
            cv_markdown: SAMPLE_CV_GROUND_TRUTH,
            profile: {
              candidate: {
                full_name: candidateName,
                email: candidateEmail,
              },
            },
          },
          job: {
            target_company: company.trim() || 'Target',
            target_role: role.trim() || 'Role',
          },
          tailored_payload: {
            candidate: {
              name: candidateName,
              title: candidateTitle,
              email: candidateEmail,
            },
            summary:
              'Backend Engineer focused on Python and FastAPI microservices.',
            experience: [
              {
                company: 'FinStack Labs',
                role: 'Senior Backend Engineer',
                location: 'Bengaluru, India',
                period: 'Feb 2022 - Present',
                bullets: [
                  'Reduced API latency 40% across 12 FastAPI microservices.',
                ],
              },
            ],
            education: [
              {
                title: 'B.Tech Computer Science',
                org: 'GLA University',
                year: '2020',
              },
            ],
            skills: [{ category: 'Backend', items: ['Python', 'FastAPI'] }],
          },
          render_options: {
            template: 'default',
            format: 'a4',
            max_pages: 2,
            strict_pages: true,
          },
        },
      });

      if (!res || !res.ok) {
        setErrorInfo(res?.error || 'Could not prepare a tailored PDF.');
        return;
      }

      if (typeof onDocumentsUpdated === 'function') {
        await onDocumentsUpdated();
      }
      setFeedback(
        `Verified resume ready (${res.staged_meta?.file_name}). Click Autofill Page to attach it.`,
      );
    } catch {
      setErrorInfo('Could not prepare tailored PDF right now.');
    } finally {
      setBusy(null);
    }
  }

  async function handleOpenWorkspace() {
    await browser.runtime.sendMessage({
      type: 'HIRELOOP_PHASE_B_OPEN_WORKSPACE',
    });
  }

  if (tabContext.mode !== 'job_page') {
    return (
      <section
        aria-label="Job Search Hub shortcut"
        className="hl-key-card mt-2.5 rounded-[22px] p-3.5"
      >
        <p className="font-mono text-[9.5px] tracking-[0.08em] text-hl-muted uppercase">
          CAREER PORTAL
        </p>
        <p className="hl-brand-serif mt-1 text-[16px] text-hl-ink">
          Job Search Hub
        </p>
        <p className="mt-1 text-[11px] leading-snug text-hl-secondary">
          {tabContext.mode === 'hireloop_home'
            ? 'Open any job application tab to autofill or save it here.'
            : isReady
              ? 'Open a job page to track it, or manage applications in your hub.'
              : 'Track jobs and tailor resumes inside your Job Search Hub.'}
        </p>
        <button
          type="button"
          onClick={handleOpenWorkspace}
          className="hl-btn-outline mt-3 flex w-full cursor-pointer items-center justify-center gap-1.5 px-3 py-2 text-[11px]"
        >
          <span>Open Job Search Hub</span>
          <ExternalLink className="h-3 w-3" aria-hidden="true" />
        </button>
      </section>
    );
  }

  return (
    <section
      aria-label="Current job actions"
      className="hl-key-card mt-2.5 rounded-[22px] p-3.5"
    >
      <div className="flex items-center justify-between gap-2">
        <div>
          <p className="font-mono text-[9.5px] tracking-[0.08em] text-hl-muted uppercase">
            ACTIVE TAB
          </p>
          <span className="hl-brand-serif text-[16px] text-hl-ink">
            This Job Posting
          </span>
        </div>
        <button
          type="button"
          onClick={handleOpenWorkspace}
          className="inline-flex cursor-pointer items-center gap-1 font-mono text-[10px] tracking-[0.04em] text-hl-blue uppercase hover:underline"
        >
          <span>Job Hub</span>
          <ExternalLink className="h-3 w-3" aria-hidden="true" />
        </button>
      </div>

      <div className="mt-2.5 grid grid-cols-2 gap-1.5">
        <input
          type="text"
          aria-label="Company"
          value={company}
          onChange={(e) => setCompany(e.target.value)}
          placeholder="Company"
          className="rounded-[12px] border border-hl-border bg-hl-canvas px-2.5 py-1.5 text-[11px] text-hl-ink outline-none focus:border-hl-blue"
        />
        <input
          type="text"
          aria-label="Role"
          value={role}
          onChange={(e) => setRole(e.target.value)}
          placeholder="Role"
          className="rounded-[12px] border border-hl-border bg-hl-canvas px-2.5 py-1.5 text-[11px] text-hl-ink outline-none focus:border-hl-blue"
        />
      </div>

      <div className="mt-2 flex items-center gap-1.5">
        <select
          aria-label="Application stage"
          value={trackStatus}
          onChange={(e) => setTrackStatus(e.target.value)}
          className="rounded-[12px] border border-hl-border bg-hl-canvas px-2.5 py-1.5 text-[11px] text-hl-ink outline-none focus:border-hl-blue"
        >
          <option value="saved">Saved</option>
          <option value="applied">Applied</option>
          <option value="interview">Interview</option>
        </select>

        <button
          type="button"
          onClick={handleLogApplication}
          disabled={busy !== null}
          className="hl-btn-black flex flex-1 cursor-pointer items-center justify-center gap-1 px-2.5 py-1.5 text-[10.5px] disabled:opacity-50"
        >
          {busy === 'log' ? (
            <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
          ) : (
            <BookmarkCheck className="h-3 w-3" aria-hidden="true" />
          )}
          <span>Save to Tracker</span>
        </button>
      </div>

      <button
        type="button"
        onClick={handleStageTailoredPdf}
        disabled={busy !== null}
        className="hl-btn-outline mt-2 flex w-full cursor-pointer items-center justify-center gap-1.5 px-2.5 py-1.5 text-[10.5px] disabled:opacity-50"
      >
        {busy === 'tailor' ? (
          <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
        ) : (
          <FileCheck2 className="h-3.5 w-3.5" aria-hidden="true" />
        )}
        <span>Prepare Tailored Resume PDF</span>
      </button>

      {feedback && (
        <p className="mt-2 flex items-start gap-1.5 text-[11px] leading-snug text-[#125835]">
          <CheckCircle2
            className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#34c77b]"
            aria-hidden="true"
          />
          <span>{feedback}</span>
        </p>
      )}
      {errorInfo && (
        <p className="mt-2 flex items-start gap-1.5 text-[11px] leading-snug text-[#9b2226]">
          <ShieldAlert
            className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#e5484d]"
            aria-hidden="true"
          />
          <span>{errorInfo}</span>
        </p>
      )}
    </section>
  );
}
