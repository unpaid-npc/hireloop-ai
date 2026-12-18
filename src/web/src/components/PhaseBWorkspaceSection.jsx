import {
  AlertTriangle,
  ArrowRight,
  Briefcase,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Compass,
  Download,
  FileCheck2,
  FolderLock,
  Radar,
  RefreshCw,
  Settings2,
  ShieldAlert,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';

import { useAuth } from '../context/useAuth.js';
import FindJobsTab from '../features/career-portal/FindJobsTab.jsx';
import { inferAtsProviderFromUrl } from '../features/career-portal/indiaDiscoveryConfig.js';
import {
  getDocumentText,
  listApprovedFacts,
  listDocuments,
} from '../services/apiAdapter.js';
import {
  APPLICATION_STATUSES,
  DEFAULT_PHASE_B_DEV_TOKEN,
  PhaseBApiError,
  checkPhaseBHealth,
  decodeBase64ToBlob,
  deletePhaseBApplication,
  evaluatePhaseBJob,
  getDefaultPhaseBGatewayUrl,
  listPhaseBApplications,
  tailorPhaseBResume,
  updatePhaseBApplication,
  upsertPhaseBApplication,
} from '../services/phaseBClient.js';

const TABS = [
  { id: 'scanner', label: 'Find Jobs', icon: Radar },
  { id: 'evaluator', label: 'Job Fit', icon: Sparkles },
  { id: 'tailor', label: 'Tailor Resume', icon: FileCheck2 },
  { id: 'tracker', label: 'Saved Jobs', icon: Briefcase },
];

const SAVED_FILTER_STATUSES = Object.freeze([
  'saved',
  'applied',
  'interview',
  'offer',
  'rejected',
]);

const STATUS_LABELS = Object.freeze({
  saved: 'Saved',
  applied: 'Applied',
  interview: 'Interview',
  offer: 'Offer',
  rejected: 'Rejected',
  withdrawn: 'Withdrawn',
});

const SAMPLE_SOURCE_ID = '__sample__';

const SAMPLE_RESUME_TEXT = [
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

const SAMPLE_BULLET_VERIFIED =
  'Reduced API latency 40% across 12 FastAPI microservices.';
const SAMPLE_BULLET_EXAGGERATED =
  'Boosted global revenue 999% across 500k users on Kubernetes.';

const EVAL_BLOCK_DEFS = Object.freeze([
  { key: 'b_cv_match', title: 'CV & Experience Match' },
  { key: 'e_customization_plan', title: 'Resume Customization Plan' },
  { key: 'f_interview_plan', title: 'Interview Preparation Plan' },
  { key: 'g_posting_legitimacy', title: 'Posting Legitimacy Check' },
]);

function pickBestResumeDocument(docs) {
  if (!Array.isArray(docs) || docs.length === 0) {
    return null;
  }
  const byCategory = docs.find((d) => d.doc_category === 'resume');
  if (byCategory) {
    return byCategory;
  }
  const byFilename = docs.find((d) =>
    /resume|cv/i.test(String(d.filename || '')),
  );
  if (byFilename) {
    return byFilename;
  }
  return docs[0];
}

function extractIdentityFromApprovedFacts(facts, preferredDocId) {
  if (!Array.isArray(facts) || facts.length === 0) {
    return { fullName: '', email: '' };
  }

  const orderedFacts = preferredDocId
    ? [
        ...facts.filter((f) => f.source_document_id === preferredDocId),
        ...facts.filter((f) => f.source_document_id !== preferredDocId),
      ]
    : facts;

  const findFact = (keys) => {
    const keySet = new Set(keys);
    const hit = orderedFacts.find(
      (f) =>
        keySet.has(String(f.fact_key || '').toLowerCase()) &&
        typeof f.fact_value === 'string' &&
        f.fact_value.trim().length > 0,
    );
    return hit ? hit.fact_value.trim() : '';
  };

  let fullName = findFact([
    'full_name',
    'candidate_name',
    'legal_name',
    'name',
  ]);
  if (!fullName) {
    const first = findFact(['first_name', 'given_name']);
    const last = findFact(['last_name', 'family_name', 'surname']);
    fullName = [first, last].filter(Boolean).join(' ').trim();
  }

  const email = findFact([
    'email',
    'email_address',
    'personal_email',
    'contact_email',
  ]);

  return { fullName, email };
}

function cleanMarkdownInline(raw) {
  return String(raw || '')
    .replace(/\*\*/g, '')
    .replace(/__/g, '')
    .replace(/`([^`]+)`/g, '$1')
    .trim();
}

function formatBlockFieldLabel(rawKey) {
  return String(rawKey || '')
    .replace(/^[a-z]_/, '')
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

function renderEvalBlockContent(value) {
  if (value == null) {
    return null;
  }

  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    const lines = String(value)
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);
    if (lines.length === 0) {
      return null;
    }
    return (
      <div className="space-y-1.5 font-mono text-[13px] leading-[1.55] text-[#f4efe2]/75 [overflow-wrap:anywhere]">
        {lines.map((line, idx) => {
          const cleaned = cleanMarkdownInline(
            line.replace(/^#{1,6}\s+/, '').replace(/^[-*•]\s+/, ''),
          );
          const isBullet = /^[-*•]\s+/.test(line);
          return isBullet ? (
            <div key={idx} className="flex items-start gap-2">
              <span aria-hidden="true" className="shrink-0 text-[#D9FE9A]">
                &bull;
              </span>
              <span className="min-w-0 flex-1">{cleaned}</span>
            </div>
          ) : (
            <p key={idx}>{cleaned}</p>
          );
        })}
      </div>
    );
  }

  if (Array.isArray(value)) {
    const nonEmpty = value.filter(
      (item) =>
        item != null &&
        (typeof item !== 'string' || item.trim().length > 0),
    );
    if (nonEmpty.length === 0) {
      return null;
    }
    return (
      <ul className="space-y-1.5 font-mono text-[13px] leading-[1.55] text-[#f4efe2]/75">
        {nonEmpty.map((item, idx) => (
          <li key={idx} className="flex items-start gap-2">
            <span aria-hidden="true" className="shrink-0 text-[#D9FE9A]">
              &bull;
            </span>
            <div className="min-w-0 flex-1 [overflow-wrap:anywhere]">
              {typeof item === 'object'
                ? renderEvalBlockContent(item)
                : cleanMarkdownInline(item)}
            </div>
          </li>
        ))}
      </ul>
    );
  }

  if (typeof value === 'object') {
    const entries = Object.entries(value).filter(([, v]) => {
      if (v == null) return false;
      if (typeof v === 'string') return v.trim().length > 0;
      if (Array.isArray(v)) return v.length > 0;
      if (typeof v === 'object') return Object.keys(v).length > 0;
      return true;
    });
    if (entries.length === 0) {
      return null;
    }
    return (
      <div className="space-y-2.5">
        {entries.map(([k, v]) => (
          <div key={k}>
            <p className="font-mono text-[11px] tracking-[0.05em] text-[#7FB59A] uppercase">
              {formatBlockFieldLabel(k)}
            </p>
            <div className="mt-1">{renderEvalBlockContent(v)}</div>
          </div>
        ))}
      </div>
    );
  }

  return null;
}

function formatFriendlyError(err) {
  const rawMessage = String(err?.message || '');
  if (/--jd-text|known ats api/i.test(rawMessage)) {
    return {
      code:
        err instanceof PhaseBApiError ? err.errorCode : 'JD_TEXT_REQUIRED',
      title: 'Paste the job description to continue',
      message:
        "This site doesn't allow automatic reading. Open the job link, copy the description, and paste it above.",
      details: null,
    };
  }

  if (err instanceof PhaseBApiError) {
    if (
      err.errorCode === 'GATEWAY_OFFLINE' ||
      err.errorCode === 'CAREER_OPS_OFFLINE'
    ) {
      return {
        code: err.errorCode,
        title: 'Assistant is currently offline',
        message: 'Start the local HireLoop services and try again.',
        details: null,
      };
    }
    if (err.errorCode === 'FACT_CHECK_BLOCKED') {
      return {
        code: err.errorCode,
        title: 'Resume check stopped — unverified claims detected',
        message:
          'To protect your credibility, HireLoop blocked PDF creation because the draft contains numbers or tools not found in your source resume.',
        details: err.details,
      };
    }
    return {
      code: err.errorCode,
      title: 'Action could not be completed',
      message: err.message,
      details: err.details,
    };
  }
  return {
    code: 'UNEXPECTED_ERROR',
    title: 'Something went wrong',
    message: err instanceof Error ? err.message : 'Please try again.',
    details: null,
  };
}

function ResumeSourceBar({
  selectedDocId,
  sourceLabel,
  vaultDocs,
  isLoading,
  selectId,
  onSelectSource,
}) {
  return (
    <div className="hl-portal-well flex flex-col gap-2.5 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex min-w-0 flex-1 items-center gap-2 font-mono text-[12.5px] text-[#f4efe2]">
        <FolderLock
          className="h-4 w-4 shrink-0 text-[#D9FE9A]"
          aria-hidden="true"
        />
        <span className="shrink-0 text-[#7FB59A]">Source Resume:</span>
        <strong
          className="min-w-0 truncate font-medium text-[#f4efe2]"
          title={sourceLabel}
        >
          {sourceLabel}
        </strong>
        {isLoading && (
          <span className="shrink-0 text-[#f4efe2]/55">(Loading...)</span>
        )}
      </div>
      <div className="flex w-full shrink-0 items-center gap-2 sm:w-auto">
        <label htmlFor={selectId} className="sr-only">
          Select source resume
        </label>
        <select
          id={selectId}
          value={selectedDocId}
          onChange={(e) => onSelectSource(e.target.value)}
          disabled={isLoading}
          className="hl-input-well w-full max-w-full cursor-pointer truncate px-3.5 py-1.5 font-mono text-[12px] sm:w-auto sm:max-w-[290px]"
        >
          {vaultDocs.map((doc) => (
            <option key={doc.document_id} value={doc.document_id}>
              {doc.filename} (Document Vault)
            </option>
          ))}
          <option value={SAMPLE_SOURCE_ID}>Sample Resume (Demo)</option>
        </select>
      </div>
    </div>
  );
}

export default function PhaseBWorkspaceSection({
  onOpenVault,
  onNavigate,
} = {}) {
  const { accessToken, apiMode, apiBaseUrl } = useAuth();
  const [vaultDocs, setVaultDocs] = useState([]);
  const [vaultFacts, setVaultFacts] = useState([]);
  const [resumeLoadingTarget, setResumeLoadingTarget] = useState(null);
  const docTextCacheRef = useRef({});

  const [activeTab, setActiveTab] = useState('scanner');
  const [broadResult, setBroadResult] = useState(null);
  const [scanResult, setScanResult] = useState(null);
  const [showOnboardingGuide, setShowOnboardingGuide] = useState(false);
  const [showDevSettings, setShowDevSettings] = useState(false);
  const [gatewayUrl, setGatewayUrl] = useState(getDefaultPhaseBGatewayUrl);
  const [authToken, setAuthToken] = useState(DEFAULT_PHASE_B_DEV_TOKEN);
  const [toast, setToast] = useState(null);

  const effectiveToken =
    apiMode === 'live' && accessToken ? accessToken : authToken;

  const [healthState, setHealthState] = useState({
    loading: true,
    available: null,
    providersCount: null,
  });

  // Tab 1: My Applications
  const [appsData, setAppsData] = useState({
    total: 0,
    counts_by_status: {},
    items: [],
  });
  const [statusFilter, setStatusFilter] = useState('');
  const [trackerLoading, setTrackerLoading] = useState(false);
  const [trackerError, setTrackerError] = useState(null);
  const [showAddForm, setShowAddForm] = useState(false);
  const [newAppForm, setNewAppForm] = useState({
    company: '',
    role: '',
    canonical_url: '',
    ats_provider: 'custom',
    status: 'saved',
    notes: '',
  });

  // Tab 2: Job Fit
  const [evalSourceDocId, setEvalSourceDocId] = useState(SAMPLE_SOURCE_ID);
  const [evalCompany, setEvalCompany] = useState('');
  const [evalRole, setEvalRole] = useState('');
  const [evalJobUrl, setEvalJobUrl] = useState('');
  const [evalJdText, setEvalJdText] = useState('');
  const [evalCvText, setEvalCvText] = useState(SAMPLE_RESUME_TEXT);
  const [showEvalCv, setShowEvalCv] = useState(false);
  const [showEvalDetails, setShowEvalDetails] = useState(true);
  const [evalLoading, setEvalLoading] = useState(false);
  const [evalError, setEvalError] = useState(null);
  const [evalResult, setEvalResult] = useState(null);

  // Tab 3: Tailor Resume
  const [tailorMode, setTailorMode] = useState('tailor_and_render');
  const [tailorSourceDocId, setTailorSourceDocId] = useState(SAMPLE_SOURCE_ID);
  const [tailorCompany, setTailorCompany] = useState('');
  const [tailorRole, setTailorRole] = useState('');
  const [tailorJdText, setTailorJdText] = useState('');
  const [tailorBullet, setTailorBullet] = useState(SAMPLE_BULLET_VERIFIED);
  const [tailorTemplate, setTailorTemplate] = useState('default');
  const [tailorCv, setTailorCv] = useState(SAMPLE_RESUME_TEXT);
  const [showTailorCv, setShowTailorCv] = useState(false);
  const [tailorHint, setTailorHint] = useState('');
  const [tailorLoading, setTailorLoading] = useState(false);
  const [tailorError, setTailorError] = useState(null);
  const [tailorResult, setTailorResult] = useState(null);

  const showToast = useCallback((kind, message) => {
    setToast({ kind, message, id: Date.now() });
  }, []);

  const handleOpenVault = useCallback(() => {
    if (typeof onNavigate === 'function') {
      onNavigate('vault');
      return;
    }
    if (typeof onOpenVault === 'function') {
      onOpenVault();
      return;
    }
    if (typeof window !== 'undefined' && window.location.hash !== '#vault') {
      window.location.hash = '#vault';
    }
  }, [onNavigate, onOpenVault]);

  const fetchVaultDocText = useCallback(
    async (documentId) => {
      if (!accessToken || !documentId || documentId === SAMPLE_SOURCE_ID) {
        return SAMPLE_RESUME_TEXT;
      }
      if (typeof docTextCacheRef.current[documentId] === 'string') {
        return docTextCacheRef.current[documentId];
      }
      const res = await getDocumentText(accessToken, documentId, {
        apiMode,
        apiBaseUrl,
      });
      const text = typeof res?.extracted_text === 'string' ? res.extracted_text : '';
      docTextCacheRef.current[documentId] = text;
      return text;
    },
    [accessToken, apiMode, apiBaseUrl],
  );

  // Load Vault documents & approved facts, then auto-select & populate best Vault resume
  useEffect(() => {
    if (!accessToken) {
      return undefined;
    }
    let active = true;
    docTextCacheRef.current = {};

    Promise.all([
      listDocuments(accessToken, { apiMode, apiBaseUrl }).catch(() => ({
        documents: [],
      })),
      listApprovedFacts(accessToken, { apiMode, apiBaseUrl }).catch(() => ({
        facts: [],
      })),
    ]).then(async ([docsRes, factsRes]) => {
      if (!active) return;
      const docs = Array.isArray(docsRes?.documents) ? docsRes.documents : [];
      const facts = Array.isArray(factsRes?.facts) ? factsRes.facts : [];
      setVaultDocs(docs);
      setVaultFacts(facts);

      const bestDoc = pickBestResumeDocument(docs);
      if (!bestDoc) {
        return;
      }

      try {
        const res = await getDocumentText(accessToken, bestDoc.document_id, {
          apiMode,
          apiBaseUrl,
        });
        if (!active) return;
        const extracted =
          typeof res?.extracted_text === 'string' ? res.extracted_text : '';
        docTextCacheRef.current[bestDoc.document_id] = extracted;
        if (extracted.trim().length > 0) {
          setEvalSourceDocId(bestDoc.document_id);
          setEvalCvText(extracted);
          setTailorSourceDocId(bestDoc.document_id);
          setTailorCv(extracted);
          setTailorMode('tailor_and_render');
        }
      } catch {
        // Keep graceful sample fallback if text fetch fails
      }
    });

    return () => {
      active = false;
    };
  }, [accessToken, apiMode, apiBaseUrl]);

  const handleSelectEvalSource = async (nextSourceId) => {
    setEvalSourceDocId(nextSourceId);
    if (nextSourceId === SAMPLE_SOURCE_ID) {
      setEvalCvText(SAMPLE_RESUME_TEXT);
      return;
    }
    setResumeLoadingTarget('eval');
    try {
      const text = await fetchVaultDocText(nextSourceId);
      setEvalCvText(text);
    } catch (err) {
      showToast(
        'error',
        err instanceof Error
          ? err.message
          : 'Could not load document text from Vault.',
      );
    } finally {
      setResumeLoadingTarget(null);
    }
  };

  const handleSelectTailorSource = async (nextSourceId) => {
    setTailorSourceDocId(nextSourceId);
    if (nextSourceId === SAMPLE_SOURCE_ID) {
      setTailorCv(SAMPLE_RESUME_TEXT);
      return;
    }
    setResumeLoadingTarget('tailor');
    try {
      const text = await fetchVaultDocText(nextSourceId);
      setTailorCv(text);
    } catch (err) {
      showToast(
        'error',
        err instanceof Error
          ? err.message
          : 'Could not load document text from Vault.',
      );
    } finally {
      setResumeLoadingTarget(null);
    }
  };

  const resolveSourceLabel = (sourceDocId) => {
    if (sourceDocId === SAMPLE_SOURCE_ID) {
      return 'Sample Resume';
    }
    const found = vaultDocs.find((d) => d.document_id === sourceDocId);
    return found ? `${found.filename} (Document Vault)` : 'Document Vault';
  };

  const buildCandidateProfileForSource = (sourceDocId) => {
    if (sourceDocId === SAMPLE_SOURCE_ID) {
      return {
        full_name: 'Aarav Sharma',
        email: 'aarav.synthetic@example.com',
      };
    }
    const identity = extractIdentityFromApprovedFacts(vaultFacts, sourceDocId);
    const candidate = {};
    if (identity.fullName) {
      candidate.full_name = identity.fullName;
    }
    if (identity.email) {
      candidate.email = identity.email;
    }
    return candidate;
  };

  useEffect(() => {
    if (!toast) {
      return undefined;
    }
    const timer = setTimeout(() => setToast(null), 5000);
    return () => clearTimeout(timer);
  }, [toast]);

  const refreshHealth = useCallback(async () => {
    setHealthState((prev) => ({ ...prev, loading: true }));
    try {
      const data = await checkPhaseBHealth({
        probe: 'fast',
        baseUrl: gatewayUrl,
        authToken: effectiveToken,
      });
      const available = Boolean(data?.available);
      setHealthState({
        loading: false,
        available,
        providersCount: data?.checks?.providers?.loaded_count ?? null,
      });
      showToast(
        available ? 'success' : 'error',
        available
          ? 'HireLoop Assistant is online and ready.'
          : 'HireLoop Assistant is offline right now.',
      );
    } catch {
      setHealthState({ loading: false, available: false, providersCount: null });
      showToast('error', 'Could not reach the local HireLoop service.');
    }
  }, [gatewayUrl, effectiveToken, showToast]);

  const loadApplications = useCallback(
    async (filterOverride) => {
      const activeFilter =
        filterOverride !== undefined ? filterOverride : statusFilter;
      setTrackerLoading(true);
      setTrackerError(null);
      try {
        const res = await listPhaseBApplications({
          status: activeFilter,
          baseUrl: gatewayUrl,
          authToken: effectiveToken,
        });
        setAppsData({
          total: res?.total ?? 0,
          counts_by_status: res?.counts_by_status ?? {},
          items: Array.isArray(res?.items) ? res.items : [],
        });
      } catch (err) {
        setTrackerError(formatFriendlyError(err));
      } finally {
        setTrackerLoading(false);
      }
    },
    [gatewayUrl, effectiveToken, statusFilter],
  );

  useEffect(() => {
    let active = true;
    checkPhaseBHealth({
      probe: 'fast',
      baseUrl: gatewayUrl,
      authToken: effectiveToken,
    })
      .then((data) => {
        if (!active) return;
        setHealthState({
          loading: false,
          available: Boolean(data?.available),
          providersCount: data?.checks?.providers?.loaded_count ?? null,
        });
      })
      .catch(() => {
        if (!active) return;
        setHealthState({
          loading: false,
          available: false,
          providersCount: null,
        });
      });
    return () => {
      active = false;
    };
  }, [gatewayUrl, effectiveToken]);

  useEffect(() => {
    if (activeTab !== 'tracker') {
      return undefined;
    }
    let active = true;
    listPhaseBApplications({
      status: statusFilter,
      baseUrl: gatewayUrl,
      authToken: effectiveToken,
    })
      .then((res) => {
        if (!active) return;
        setAppsData({
          total: res?.total ?? 0,
          counts_by_status: res?.counts_by_status ?? {},
          items: Array.isArray(res?.items) ? res.items : [],
        });
        setTrackerError(null);
      })
      .catch((err) => {
        if (!active) return;
        setTrackerError(formatFriendlyError(err));
      });
    return () => {
      active = false;
    };
  }, [activeTab, statusFilter, gatewayUrl, effectiveToken]);

  const handleSaveApplication = async (event) => {
    event.preventDefault();
    setTrackerLoading(true);
    setTrackerError(null);
    try {
      await upsertPhaseBApplication(
        {
          company: newAppForm.company.trim(),
          role: newAppForm.role.trim(),
          canonical_url: newAppForm.canonical_url.trim(),
          ats_provider: newAppForm.ats_provider,
          status: newAppForm.status,
          notes: newAppForm.notes.trim(),
        },
        { baseUrl: gatewayUrl, authToken: effectiveToken },
      );
      showToast(
        'success',
        `Saved ${newAppForm.company.trim()} — ${newAppForm.role.trim()} to Saved Jobs.`,
      );
      setNewAppForm({
        company: '',
        role: '',
        canonical_url: '',
        ats_provider: 'custom',
        status: 'saved',
        notes: '',
      });
      setShowAddForm(false);
      await loadApplications();
    } catch (err) {
      setTrackerError(formatFriendlyError(err));
      setTrackerLoading(false);
    }
  };

  const handleStatusChange = async (applicationId, companyName, nextStatus) => {
    setTrackerError(null);
    try {
      await updatePhaseBApplication(
        applicationId,
        { status: nextStatus },
        { baseUrl: gatewayUrl, authToken: effectiveToken },
      );
      showToast(
        'success',
        `Updated ${companyName} to ${STATUS_LABELS[nextStatus] || nextStatus}.`,
      );
      await loadApplications();
    } catch (err) {
      setTrackerError(formatFriendlyError(err));
    }
  };

  const handleDeleteApp = async (applicationId, companyName) => {
    setTrackerError(null);
    try {
      await deletePhaseBApplication(applicationId, {
        baseUrl: gatewayUrl,
        authToken: effectiveToken,
      });
      showToast('success', `Removed ${companyName} from Saved Jobs.`);
      await loadApplications();
    } catch (err) {
      setTrackerError(formatFriendlyError(err));
    }
  };

  const handleSaveScannedJob = async (
    job,
    {
      fallbackCompany = 'Company',
      fallbackUrl = '',
      fallbackProvider = 'auto',
      isRepost = false,
    } = {},
  ) => {
    try {
      const targetUrl = job.url || job.canonical_key || fallbackUrl;
      const resolvedProvider =
        job.source_provider ||
        (fallbackProvider !== 'auto'
          ? fallbackProvider
          : inferAtsProviderFromUrl(targetUrl));
      const companyName = job.company || fallbackCompany;
      const roleTitle = job.title || 'Open Role';

      await upsertPhaseBApplication(
        {
          canonical_url: targetUrl,
          company: companyName,
          role: roleTitle,
          ats_provider: resolvedProvider,
          location: job.location || null,
          workplace_type: job.workplace_type || null,
          salary_text: job.salary || null,
          is_repost_flag: Boolean(job.is_repost_flag) || Boolean(isRepost),
          status: 'saved',
          notes: 'Saved from Find Jobs',
        },
        { baseUrl: gatewayUrl, authToken: effectiveToken },
      );
      await loadApplications();
      showToast(
        'success',
        `Saved ${companyName} — ${roleTitle} to Saved Jobs.`,
      );
    } catch (err) {
      const formatted = formatFriendlyError(err);
      showToast('error', formatted.message || formatted.title);
    }
  };

  const handleCheckFitFromJob = (job, fallbackCompany = 'Company') => {
    const jobUrl =
      job.application_url || job.job_url || job.url || job.canonical_key || '';
    const companyName = job.company || fallbackCompany;
    const roleTitle = job.title || 'Open Role';
    const inlineJd =
      typeof job.jd_text === 'string' && job.jd_text.trim()
        ? job.jd_text.trim()
        : typeof job.description === 'string' && job.description.trim()
          ? job.description.trim()
          : '';

    setEvalCompany(companyName);
    setEvalRole(roleTitle);
    setEvalJobUrl(/^https?:\/\//i.test(jobUrl) ? jobUrl : '');
    setEvalJdText(inlineJd);
    setTailorCompany(companyName);
    setTailorRole(roleTitle);
    if (inlineJd) {
      setTailorJdText(inlineJd);
    }
    setEvalError(null);
    setEvalResult(null);
    setActiveTab('evaluator');
    showToast(
      'success',
      inlineJd
        ? `Loaded ${companyName} — ${roleTitle} into Job Fit.`
        : `Pre-filled ${companyName} — ${roleTitle}. Paste the job description or check fit with the job link.`,
    );
  };

  const handleJumpToPasteJd = () => {
    setEvalCompany('');
    setEvalRole('');
    setEvalJobUrl('');
    setEvalJdText('');
    setEvalError(null);
    setEvalResult(null);
    setActiveTab('evaluator');
    showToast(
      'success',
      'Paste the job description below to check fit against your Document Vault resume.',
    );
  };

  const handleRunEvaluate = async (event) => {
    event.preventDefault();
    if (!evalJdText.trim() && !evalJobUrl.trim()) {
      setEvalError({
        code: 'VALIDATION_ERROR',
        title: 'Job description or URL required',
        message:
          'Paste the job description text or provide the job posting URL before checking fit.',
        details: null,
      });
      return;
    }

    setEvalLoading(true);
    setEvalError(null);
    setEvalResult(null);
    try {
      const candidateProfile = buildCandidateProfileForSource(evalSourceDocId);
      const jobPayload = {
        company_hint: evalCompany.trim(),
        role_hint: evalRole.trim(),
      };
      if (evalJdText.trim()) {
        jobPayload.jd_text = evalJdText;
      }
      if (evalJobUrl.trim()) {
        jobPayload.url = evalJobUrl.trim();
      }

      const res = await evaluatePhaseBJob(
        {
          job: jobPayload,
          candidate: {
            cv_markdown: evalCvText,
            profile: {
              candidate: candidateProfile,
            },
          },
          options: {
            check_liveness: false,
            run_posting_guard: true,
            force_evaluate_on_gate: false,
          },
        },
        { baseUrl: gatewayUrl, authToken: effectiveToken },
      );
      setEvalResult(res);
      setShowEvalDetails(true);
      showToast(
        'success',
        evalCompany.trim()
          ? `Finished job fit check for ${evalCompany.trim()}.`
          : 'Finished job fit check.',
      );
    } catch (err) {
      setEvalError(formatFriendlyError(err));
    } finally {
      setEvalLoading(false);
    }
  };

  const handleRunTailor = async (event) => {
    event.preventDefault();
    if (tailorMode === 'tailor_and_render' && !tailorJdText.trim()) {
      setTailorError({
        code: 'VALIDATION_ERROR',
        title: 'Job description required',
        message:
          'Paste the target job description so HireLoop can tailor your Vault resume accurately.',
        details: null,
      });
      return;
    }

    setTailorLoading(true);
    setTailorError(null);
    setTailorResult(null);
    setTailorHint('');
    try {
      const candidateProfile =
        buildCandidateProfileForSource(tailorSourceDocId);

      const requestPayload =
        tailorMode === 'tailor_and_render'
          ? {
              mode: 'tailor_and_render',
              candidate: {
                cv_markdown: tailorCv,
                profile: {
                  candidate: candidateProfile,
                },
              },
              job: {
                target_company: tailorCompany.trim() || 'Target Company',
                target_role: tailorRole.trim() || 'Software Engineer',
                jd_text: tailorJdText,
              },
              render_options: {
                template: tailorTemplate,
                format: 'a4',
                max_pages: 2,
                strict_pages: true,
              },
            }
          : {
              mode: 'render_payload',
              candidate: {
                cv_markdown: tailorCv,
                profile: {
                  candidate: candidateProfile,
                },
              },
              job: {
                target_company: tailorCompany.trim() || 'Razorpay',
                target_role: tailorRole.trim() || 'Software Engineer',
              },
              tailored_payload: {
                candidate: {
                  name: candidateProfile.full_name || 'Candidate',
                  title: tailorRole.trim() || 'Software Engineer',
                  email: candidateProfile.email || '',
                },
                summary:
                  'Backend Engineer focused on Python and FastAPI microservices.',
                experience: [
                  {
                    company: 'FinStack Labs',
                    role: 'Senior Backend Engineer',
                    location: 'Bengaluru, India',
                    period: 'Feb 2022 - Present',
                    bullets: [tailorBullet],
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
                template: tailorTemplate,
                format: 'a4',
                max_pages: 2,
                strict_pages: true,
              },
            };

      const res = await tailorPhaseBResume(requestPayload, {
        baseUrl: gatewayUrl,
        authToken: effectiveToken,
      });
      setTailorResult(res);
      const kb = Math.max(1, Math.round((res?.pdf_size_bytes || 0) / 1024));
      const pageCount = res?.page_count || 1;
      showToast(
        'success',
        `Verified tailored resume ready (${pageCount} ${pageCount === 1 ? 'page' : 'pages'}, ${kb} KB). Click Download PDF below.`,
      );
    } catch (err) {
      const formatted = formatFriendlyError(err);
      setTailorError(formatted);
      showToast('error', formatted.title);
    } finally {
      setTailorLoading(false);
    }
  };

  const handleDownloadPdf = () => {
    if (!tailorResult?.pdf_base64) {
      return;
    }
    const blob = decodeBase64ToBlob(tailorResult.pdf_base64);
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `HireLoop_Resume_${(tailorCompany.trim() || 'Tailored').replace(/[^a-zA-Z0-9_-]/g, '_')}.pdf`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
    showToast('success', 'Downloaded your verified tailored resume PDF.');
  };

  const matchedKeywords = Array.isArray(evalResult?.keyword_coverage?.matched)
    ? evalResult.keyword_coverage.matched
    : [];
  const missingKeywords = Array.isArray(evalResult?.keyword_coverage?.missing)
    ? evalResult.keyword_coverage.missing
    : [];
  const coveragePct =
    evalResult?.keyword_coverage?.coverage_pct != null &&
    Number.isFinite(Number(evalResult.keyword_coverage.coverage_pct))
      ? Math.round(Number(evalResult.keyword_coverage.coverage_pct))
      : null;

  const populatedEvalBlocks = EVAL_BLOCK_DEFS.filter((def) => {
    const val = evalResult?.blocks?.[def.key];
    if (val == null) return false;
    if (typeof val === 'string') return val.trim().length > 0;
    if (Array.isArray(val)) return val.length > 0;
    if (typeof val === 'object') return Object.keys(val).length > 0;
    return true;
  });

  const hasReportMarkdown =
    typeof evalResult?.report_markdown === 'string' &&
    evalResult.report_markdown.trim().length > 0;

  const headerResumeDoc =
    (evalSourceDocId !== SAMPLE_SOURCE_ID
      ? vaultDocs.find((d) => d.document_id === evalSourceDocId)
      : null) || pickBestResumeDocument(vaultDocs);

  const statusCounts = appsData.counts_by_status || {};
  const totalAllAppsCount =
    Object.values(statusCounts).reduce(
      (sum, val) => sum + (Number(val) || 0),
      0,
    ) ||
    appsData.total ||
    0;

  const visibleFilterStatuses =
    Number(statusCounts.withdrawn || 0) > 0
      ? [...SAVED_FILTER_STATUSES, 'withdrawn']
      : SAVED_FILTER_STATUSES;

  return (
    <section
      id="phase-b"
      aria-label="Career Job Portal"
      className="mx-auto max-w-[1432px] scroll-mt-24 px-5 py-6 sm:px-10"
    >
      {/* Compact 1-Line Header */}
      <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <h2 className="text-[30px] leading-tight tracking-[-0.025em] text-[#f4efe2] sm:text-[36px]">
          Career Job Portal
        </h2>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleOpenVault}
            className="hl-btn-subtle max-w-full cursor-pointer px-3.5 py-2"
            title={
              headerResumeDoc
                ? `Active Vault Resume: ${headerResumeDoc.filename}`
                : 'Open Document Vault to upload your resume'
            }
          >
            <FolderLock
              className="h-3.5 w-3.5 shrink-0 text-[#D9FE9A]"
              aria-hidden="true"
            />
            <span className="max-w-[175px] truncate sm:max-w-[240px]">
              {headerResumeDoc
                ? `Resume: ${headerResumeDoc.filename}`
                : 'Upload Resume'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setShowOnboardingGuide((prev) => !prev)}
            aria-expanded={showOnboardingGuide}
            className="hl-btn-subtle cursor-pointer px-3.5 py-2"
          >
            <Compass className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Guide</span>
          </button>

          <span
            className={`inline-flex items-center gap-2 rounded-full border px-3.5 py-2 font-mono text-[11.5px] uppercase ${
              healthState.available
                ? 'border-[#f4efe2]/14 bg-[#f4efe2]/[0.05] text-[#D9FE9A]'
                : 'border-[#f4efe2]/15 bg-[#f4efe2]/[0.04] text-[#f4efe2]/65'
            }`}
          >
            <span
              aria-hidden="true"
              className={`h-2 w-2 shrink-0 rounded-full ${
                healthState.available === true
                  ? 'bg-[#D9FE9A]'
                  : healthState.available === false
                    ? 'bg-[#f5b324]'
                    : 'bg-[#7FB59A]/60'
              }`}
            />
            <span className="whitespace-nowrap">
              {healthState.available === true
                ? 'Assistant Ready'
                : healthState.available === false
                  ? 'Assistant Offline'
                  : 'Checking...'}
            </span>
          </span>

          <button
            type="button"
            onClick={() => setShowDevSettings((prev) => !prev)}
            aria-expanded={showDevSettings}
            aria-label="Developer connection settings"
            title="Developer Connection Settings"
            className="hl-btn-subtle cursor-pointer px-4 py-2"
          >
            <Settings2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="hidden sm:inline">Settings</span>
          </button>
        </div>
      </div>

      {/* First Time Here? Dismissible 3-Step Visual Guide */}
      {showOnboardingGuide && (
        <div
          aria-label="First time guide for Career Job Portal"
          className="hl-portal-surface hl-panel-fade mb-6 p-6 sm:p-8"
        >
          <div className="flex items-start justify-between gap-4">
            <div className="flex min-w-0 items-start gap-3.5">
              <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#D9FE9A]/30 bg-[#f4efe2]/[0.05] text-[#D9FE9A]">
                <Compass className="h-4 w-4" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <p className="hl-eyebrow text-[#D9FE9A]">
                  FIRST TIME HERE? HOW TO USE CAREER JOB PORTAL
                </p>
                <p className="mt-1 font-mono text-[13.5px] text-[#f4efe2]/72">
                  Follow these three quick steps &mdash; select any step below
                  to jump directly to that tool.
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setShowOnboardingGuide(false)}
              aria-label="Hide first-time guide"
              className="hl-btn-subtle shrink-0 cursor-pointer px-3.5 py-1.5 text-[11px]"
            >
              <span>Hide</span>
              <X className="h-3 w-3" aria-hidden="true" />
            </button>
          </div>

          <div className="mt-6 grid gap-4 md:grid-cols-3">
            <div className="hl-job-row flex flex-col justify-between p-5">
              <div>
                <span className="hl-tabular font-mono text-[11px] tracking-[0.06em] text-[#7FB59A] uppercase">
                  01 &middot; START HERE
                </span>
                <h3 className="mt-2 text-[20px] text-[#f4efe2]">
                  Upload Your Resume
                </h3>
                <p className="mt-1.5 font-mono text-[13px] leading-[1.5] text-[#f4efe2]/70">
                  Add your resume and personal records once in the Document
                  Vault so HireLoop has verified facts to work from.
                </p>
              </div>
              <button
                type="button"
                onClick={handleOpenVault}
                className="hl-press mt-4 inline-flex cursor-pointer items-center gap-1.5 self-start font-mono text-[12px] text-[#D9FE9A] uppercase hover:opacity-80"
              >
                <span>Open Document Vault</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>

            <div className="hl-job-row flex flex-col justify-between p-5">
              <div>
                <span className="hl-tabular font-mono text-[11px] tracking-[0.06em] text-[#7FB59A] uppercase">
                  02 &middot; EVALUATE
                </span>
                <h3 className="mt-2 text-[20px] text-[#f4efe2]">
                  Discover or Check Job Fit
                </h3>
                <p className="mt-1.5 font-mono text-[13px] leading-[1.5] text-[#f4efe2]/70">
                  Scan live company job boards for openings or paste a job
                  description to see a 1&ndash;5 fit score before applying.
                </p>
              </div>
              <div className="mt-4 flex flex-wrap items-center gap-4">
                <button
                  type="button"
                  onClick={() => setActiveTab('scanner')}
                  className="hl-press inline-flex cursor-pointer items-center gap-1 font-mono text-[12px] text-[#D9FE9A] uppercase hover:opacity-80"
                >
                  <span>Find Jobs</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('evaluator')}
                  className="hl-press inline-flex cursor-pointer items-center gap-1 font-mono text-[12px] text-[#f4efe2]/72 uppercase hover:text-[#f4efe2]"
                >
                  <span>Check Job Fit</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>

            <div className="hl-job-row flex flex-col justify-between p-5">
              <div>
                <span className="hl-tabular font-mono text-[11px] tracking-[0.06em] text-[#7FB59A] uppercase">
                  03 &middot; APPLY &amp; TRACK
                </span>
                <h3 className="mt-2 text-[20px] text-[#f4efe2]">
                  Tailor Honest PDF &amp; Track
                </h3>
                <p className="mt-1.5 font-mono text-[13px] leading-[1.5] text-[#f4efe2]/70">
                  Build a fact-checked tailored PDF resume and track every
                  application from Saved to Offer in one place.
                </p>
              </div>
              <div className="mt-4 flex flex-wrap items-center gap-4">
                <button
                  type="button"
                  onClick={() => setActiveTab('tailor')}
                  className="hl-press inline-flex cursor-pointer items-center gap-1 font-mono text-[12px] text-[#D9FE9A] uppercase hover:opacity-80"
                >
                  <span>Tailor Resume</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('tracker')}
                  className="hl-press inline-flex cursor-pointer items-center gap-1 font-mono text-[12px] text-[#f4efe2]/72 uppercase hover:text-[#f4efe2]"
                >
                  <span>Saved Jobs</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Collapsible Developer Connection Settings (Strictly Collapsed by Default) */}
      {showDevSettings && (
        <div className="hl-portal-surface hl-panel-fade mb-6 p-6">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <p className="hl-eyebrow">
              Developer Connection Settings (local dev only)
            </p>
            <button
              type="button"
              onClick={refreshHealth}
              disabled={healthState.loading}
              className="hl-btn-subtle cursor-pointer px-4 py-1.5 text-[11.5px]"
            >
              <RefreshCw
                className={`h-3 w-3 ${healthState.loading ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span>Test Connection</span>
            </button>
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            <label className="block">
              <span className="hl-eyebrow block">Backend API URL</span>
              <input
                type="url"
                value={gatewayUrl}
                onChange={(e) => setGatewayUrl(e.target.value)}
                className="hl-input-well mt-1.5 w-full px-3.5 py-2.5 font-mono text-[12.5px]"
              />
            </label>
            <label className="block">
              <span className="hl-eyebrow block">Dev Session Token</span>
              <input
                type="text"
                value={authToken}
                onChange={(e) => setAuthToken(e.target.value)}
                className="hl-input-well mt-1.5 w-full px-3.5 py-2.5 font-mono text-[12.5px]"
              />
            </label>
          </div>
        </div>
      )}

      {/* Action Confirmation Toast */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className={`hl-panel-fade mb-6 flex items-center justify-between gap-3 rounded-[20px] border px-5 py-3.5 font-mono text-[13px] ${
            toast.kind === 'success'
              ? 'border-[#f4efe2]/14 bg-[#f4efe2]/[0.05] text-[#D9FE9A]'
              : 'border-[#e5484d]/45 bg-[#e5484d]/15 text-[#fca5a5]'
          }`}
        >
          <div className="flex min-w-0 items-center gap-2.5">
            {toast.kind === 'success' ? (
              <CheckCircle2
                className="h-4 w-4 shrink-0"
                aria-hidden="true"
              />
            ) : (
              <AlertTriangle
                className="h-4 w-4 shrink-0"
                aria-hidden="true"
              />
            )}
            <span className="min-w-0 [overflow-wrap:anywhere]">
              {toast.message}
            </span>
          </div>
          <button
            type="button"
            onClick={() => setToast(null)}
            aria-label="Dismiss message"
            className="hl-press shrink-0 cursor-pointer rounded-full p-1 opacity-70 hover:opacity-100"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Segmented Pill Tab Navigation */}
      <div
        role="tablist"
        aria-label="Career Job Portal sections"
        className="hl-segmented-track mb-6 inline-flex max-w-full flex-wrap gap-1 rounded-[22px] p-1.5 sm:rounded-full"
      >
        {TABS.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => setActiveTab(tab.id)}
              className={`hl-press inline-flex cursor-pointer items-center gap-2 rounded-full px-4 py-2.5 font-mono text-[12.5px] uppercase sm:px-5 ${
                isActive
                  ? 'hl-seg-on'
                  : 'text-[#f4efe2]/68 hover:bg-[#f4efe2]/[0.06] hover:text-[#f4efe2]'
              }`}
            >
              <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 4: SAVED JOBS */}
      {activeTab === 'tracker' && (
        <div className="space-y-4">
          {/* Slim Row of Filter Pills */}
          <div
            role="group"
            aria-label="Filter saved jobs by stage"
            className="flex flex-wrap items-center gap-2"
          >
            <button
              type="button"
              aria-pressed={statusFilter === ''}
              onClick={() => {
                setStatusFilter('');
                loadApplications('');
              }}
              className={`hl-press hl-tabular cursor-pointer rounded-full border px-4 py-1.5 font-mono text-[12px] ${
                statusFilter === ''
                  ? 'hl-seg-on'
                  : 'border-[#f4efe2]/15 bg-[#f4efe2]/[0.04] text-[#f4efe2]/72 hover:border-[#f4efe2]/30 hover:text-[#f4efe2]'
              }`}
            >
              All ({totalAllAppsCount})
            </button>

            {visibleFilterStatuses.map((st) => {
              const count = statusCounts[st] ?? 0;
              const selected = statusFilter === st;
              return (
                <button
                  key={st}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => {
                    const next = selected ? '' : st;
                    setStatusFilter(next);
                    loadApplications(next);
                  }}
                  className={`hl-press hl-tabular cursor-pointer rounded-full border px-4 py-1.5 font-mono text-[12px] ${
                    selected
                      ? 'hl-seg-on'
                      : 'border-[#f4efe2]/15 bg-[#f4efe2]/[0.04] text-[#f4efe2]/72 hover:border-[#f4efe2]/30 hover:text-[#f4efe2]'
                  }`}
                >
                  {STATUS_LABELS[st]} ({count})
                </button>
              );
            })}
          </div>

          {trackerError && (
            <div className="hl-panel-fade rounded-[20px] border border-[#e5484d]/45 bg-[#e5484d]/15 px-5 py-3.5 font-mono text-[13px] text-[#fca5a5] [overflow-wrap:anywhere]">
              <p className="font-medium">{trackerError.title}</p>
              <p className="mt-0.5">{trackerError.message}</p>
            </div>
          )}

          {/* Application List Card */}
          <div className="hl-portal-surface p-6 sm:p-9">
            <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
              <div>
                <h3 className="hl-tabular text-[24px] text-[#f4efe2]">
                  {statusFilter
                    ? `${STATUS_LABELS[statusFilter]} Applications (${appsData.total})`
                    : `All Applications (${appsData.total})`}
                </h3>
                <p className="mt-1 font-mono text-[13.5px] text-[#f4efe2]/70">
                  Click + Add Application to track a new role, or use Find Jobs
                  to discover openings automatically.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => loadApplications()}
                  className="hl-btn-subtle cursor-pointer px-4 py-2.5"
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Refresh</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowAddForm((prev) => !prev)}
                  className="hl-btn-blue cursor-pointer px-5 py-2.5 text-[13px]"
                >
                  {showAddForm ? 'Close Form' : '+ Add Application'}
                </button>
              </div>
            </div>

            {showAddForm && (
              <form
                onSubmit={handleSaveApplication}
                className="hl-portal-well hl-panel-fade mb-6 p-5 sm:p-6"
              >
                <div className="grid gap-4 md:grid-cols-3">
                  <label className="block">
                    <span className="hl-eyebrow block">Company</span>
                    <input
                      type="text"
                      required
                      placeholder="e.g., Razorpay, Swiggy, Atlassian"
                      value={newAppForm.company}
                      onChange={(e) =>
                        setNewAppForm((p) => ({
                          ...p,
                          company: e.target.value,
                        }))
                      }
                      className="hl-input-well mt-1.5 w-full px-3.5 py-2.5 text-[13px]"
                    />
                  </label>
                  <label className="block">
                    <span className="hl-eyebrow block">Role</span>
                    <input
                      type="text"
                      required
                      placeholder="e.g., Software Engineer / SDE Intern"
                      value={newAppForm.role}
                      onChange={(e) =>
                        setNewAppForm((p) => ({ ...p, role: e.target.value }))
                      }
                      className="hl-input-well mt-1.5 w-full px-3.5 py-2.5 text-[13px]"
                    />
                  </label>
                  <label className="block">
                    <span className="hl-eyebrow block">Job Link</span>
                    <input
                      type="url"
                      required
                      placeholder="https://..."
                      value={newAppForm.canonical_url}
                      onChange={(e) =>
                        setNewAppForm((p) => ({
                          ...p,
                          canonical_url: e.target.value,
                        }))
                      }
                      className="hl-input-well mt-1.5 w-full px-3.5 py-2.5 text-[13px]"
                    />
                  </label>
                  <label className="block">
                    <span className="hl-eyebrow block">Stage</span>
                    <select
                      value={newAppForm.status}
                      onChange={(e) =>
                        setNewAppForm((p) => ({ ...p, status: e.target.value }))
                      }
                      className="hl-input-well mt-1.5 w-full px-3.5 py-2.5 text-[13px]"
                    >
                      {APPLICATION_STATUSES.map((st) => (
                        <option key={st} value={st}>
                          {STATUS_LABELS[st]}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="block md:col-span-2">
                    <span className="hl-eyebrow block">
                      Personal Notes (optional)
                    </span>
                    <input
                      type="text"
                      placeholder="Referral name, recruiter contact, or next step..."
                      value={newAppForm.notes}
                      onChange={(e) =>
                        setNewAppForm((p) => ({ ...p, notes: e.target.value }))
                      }
                      className="hl-input-well mt-1.5 w-full px-3.5 py-2.5 text-[13px]"
                    />
                  </label>
                </div>
                <div className="mt-5 flex justify-end">
                  <button
                    type="submit"
                    disabled={trackerLoading}
                    className="hl-btn-black cursor-pointer px-6 py-3 text-[13px]"
                  >
                    {trackerLoading ? 'Saving...' : 'Save Application'}
                  </button>
                </div>
              </form>
            )}

            {appsData.items.length === 0 ? (
              <div className="rounded-[22px] border border-dashed border-[#f4efe2]/16 bg-transparent px-5 py-14 text-center">
                <p className="hl-serif text-[22px] text-[#f4efe2]">
                  No applications tracked yet
                </p>
                <p className="mx-auto mt-2 max-w-[480px] font-mono text-[13.5px] text-[#f4efe2]/68">
                  Click <strong className="font-medium text-[#D9FE9A]">+ Add Application</strong>{' '}
                  above, save a live role from{' '}
                  <strong className="font-medium text-[#D9FE9A]">Find Jobs</strong>, or log
                  one from the Chrome Extension while browsing career pages.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {appsData.items.map((item) => (
                  <div
                    key={item.id}
                    className="hl-job-row flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="font-mono text-[14.5px] font-medium text-[#f4efe2] [overflow-wrap:anywhere]">
                          {item.job.company} &mdash; {item.job.role}
                        </p>
                        {item.evaluation?.global_score != null && (
                          <span className="hl-meta-tag hl-meta-tag-green hl-tabular">
                            Fit {item.evaluation.global_score.toFixed(1)}/5
                          </span>
                        )}
                      </div>
                      <a
                        href={item.job.canonical_url}
                        target="_blank"
                        rel="noreferrer"
                        title={item.job.canonical_url}
                        className="mt-1 block truncate font-mono text-[12px] text-[#7FB59A] transition-colors hover:text-[#D9FE9A]"
                      >
                        {item.job.canonical_url}
                      </a>
                      {item.notes && (
                        <p className="mt-1 font-mono text-[12.5px] text-[#f4efe2]/70 [overflow-wrap:anywhere]">
                          {item.notes}
                        </p>
                      )}
                    </div>

                    <div className="flex shrink-0 items-center gap-2 self-start sm:self-center">
                      <select
                        aria-label={`Stage for ${item.job.company}`}
                        value={item.status}
                        onChange={(e) =>
                          handleStatusChange(
                            item.id,
                            item.job.company,
                            e.target.value,
                          )
                        }
                        className="hl-input-well cursor-pointer px-3.5 py-2 text-[12.5px]"
                      >
                        {APPLICATION_STATUSES.map((st) => (
                          <option key={st} value={st}>
                            {STATUS_LABELS[st]}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={() =>
                          handleDeleteApp(item.id, item.job.company)
                        }
                        aria-label={`Remove ${item.job.company}`}
                        className="hl-press inline-flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full border border-[#f4efe2]/15 bg-[#f4efe2]/[0.03] text-[#f4efe2]/70 hover:border-[#e5484d] hover:bg-[#e5484d]/15 hover:text-[#fca5a5]"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 1: FIND JOBS (kept mounted via CSS hidden so loaded job results persist across tab switches) */}
      <div
        hidden={activeTab !== 'scanner'}
        className={activeTab === 'scanner' ? 'block' : 'hidden'}
      >
        <FindJobsTab
          gatewayUrl={gatewayUrl}
          effectiveToken={effectiveToken}
          hasVaultResume={evalSourceDocId !== SAMPLE_SOURCE_ID}
          vaultDocumentId={evalSourceDocId !== SAMPLE_SOURCE_ID ? evalSourceDocId : ''}
          vaultCvText={evalSourceDocId !== SAMPLE_SOURCE_ID ? evalCvText : ''}
          fallbackResumeText={evalCvText}
          vaultSourceLabel={resolveSourceLabel(evalSourceDocId)}
          vaultFacts={vaultFacts}
          broadResult={broadResult}
          onBroadResultChange={setBroadResult}
          scanResult={scanResult}
          onScanResultChange={setScanResult}
          onCheckFitFromJob={handleCheckFitFromJob}
          onSaveScannedJob={handleSaveScannedJob}
          onJumpToPasteJd={handleJumpToPasteJd}
          showToast={showToast}
          formatFriendlyError={formatFriendlyError}
        />
      </div>

      {/* TAB 2: JOB FIT */}
      {activeTab === 'evaluator' && (
        <div className="hl-portal-surface p-6 sm:p-9">
          <form onSubmit={handleRunEvaluate} className="space-y-5">
            <div>
              <h3 className="text-[24px] text-[#f4efe2]">
                Check How Well a Job Matches Your Resume
              </h3>
              <p className="mt-1 font-mono text-[13.5px] text-[#f4efe2]/70">
                Paste any job description below to get an honest fit score
                before investing time in a full application.
              </p>
            </div>

            <ResumeSourceBar
              selectedDocId={evalSourceDocId}
              sourceLabel={resolveSourceLabel(evalSourceDocId)}
              vaultDocs={vaultDocs}
              isLoading={resumeLoadingTarget === 'eval'}
              selectId="eval-resume-source-select"
              onSelectSource={handleSelectEvalSource}
            />

            <div className="grid gap-4 md:grid-cols-3">
              <label className="block">
                <span className="hl-eyebrow block">Company</span>
                <input
                  type="text"
                  value={evalCompany}
                  onChange={(e) => setEvalCompany(e.target.value)}
                  placeholder="e.g., Razorpay, Swiggy, Atlassian"
                  className="hl-input-well mt-1.5 w-full px-3.5 py-2.5 text-[13.5px]"
                />
              </label>
              <label className="block">
                <span className="hl-eyebrow block">Role Title</span>
                <input
                  type="text"
                  value={evalRole}
                  onChange={(e) => setEvalRole(e.target.value)}
                  placeholder="e.g., Software Engineer / SDE Intern"
                  className="hl-input-well mt-1.5 w-full px-3.5 py-2.5 text-[13.5px]"
                />
              </label>
              <label className="block">
                <span className="hl-eyebrow block">
                  Posting URL (optional)
                </span>
                <input
                  type="url"
                  value={evalJobUrl}
                  onChange={(e) => setEvalJobUrl(e.target.value)}
                  placeholder="https://..."
                  className="hl-input-well mt-1.5 w-full px-3.5 py-2.5 font-mono text-[13px]"
                />
              </label>
            </div>

            <label className="block">
              <span className="hl-eyebrow block">Job Description</span>
              <textarea
                rows={5}
                value={evalJdText}
                onChange={(e) => setEvalJdText(e.target.value)}
                placeholder="Paste the job description here..."
                className="hl-input-well mt-1.5 w-full p-4 text-[13.5px]"
              />
            </label>

            <div>
              <button
                type="button"
                onClick={() => setShowEvalCv((p) => !p)}
                className="hl-press inline-flex max-w-full min-w-0 cursor-pointer items-center gap-1.5 text-left font-mono text-[12.5px] text-[#7FB59A] hover:text-[#f4efe2]"
              >
                {showEvalCv ? (
                  <ChevronUp className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                )}
                <span className="truncate">
                  {showEvalCv
                    ? 'Hide source resume text'
                    : `View / edit source resume (${resolveSourceLabel(evalSourceDocId)})`}
                </span>
              </button>
              {showEvalCv && (
                <textarea
                  rows={6}
                  value={evalCvText}
                  onChange={(e) => setEvalCvText(e.target.value)}
                  className="hl-input-well hl-panel-fade mt-2 w-full p-4 font-mono text-[12.5px]"
                />
              )}
            </div>

            <button
              type="submit"
              disabled={evalLoading}
              className="hl-btn-blue cursor-pointer px-7 py-3.5"
            >
              {evalLoading ? 'Checking Fit...' : 'Check Job Fit'}
            </button>
          </form>

          {evalError && (
            <div className="hl-panel-fade mt-5 rounded-[20px] border border-[#e5484d]/45 bg-[#e5484d]/15 px-5 py-3.5 font-mono text-[13px] text-[#fca5a5] [overflow-wrap:anywhere]">
              <p className="font-medium">{evalError.title}</p>
              <p className="mt-0.5">{evalError.message}</p>
            </div>
          )}

          {evalResult && (
            <div className="hl-portal-well hl-panel-fade mt-6 space-y-5 p-5 sm:p-6">
              <div className="flex flex-wrap items-center gap-2.5">
                {evalResult.score != null && (
                  <span className="hl-tabular rounded-full border border-[#f4efe2]/14 bg-[#f4efe2]/[0.05] px-4 py-1.5 font-mono text-[13.5px] font-medium text-[#D9FE9A]">
                    Fit Score: {evalResult.score} / 5.0
                  </span>
                )}
                {evalResult.final_decision && (
                  <span className="rounded-full border border-[#7FB59A]/35 bg-[#f4efe2]/[0.05] px-4 py-1.5 font-mono text-[13px] text-[#f4efe2] [overflow-wrap:anywhere]">
                    Recommendation:{' '}
                    {cleanMarkdownInline(evalResult.final_decision)}
                  </span>
                )}
                {coveragePct != null && (
                  <span className="hl-tabular rounded-full border border-[#f4efe2]/15 bg-[#f4efe2]/[0.04] px-4 py-1.5 font-mono text-[13px] text-[#f4efe2]">
                    Keyword Coverage: {coveragePct}%
                  </span>
                )}
              </div>

              {evalResult.verdict_lead && (
                <p className="max-w-[72ch] font-mono text-[14px] leading-[1.55] text-[#f4efe2]/78 [overflow-wrap:anywhere]">
                  {cleanMarkdownInline(evalResult.verdict_lead)}
                </p>
              )}

              {(coveragePct != null ||
                matchedKeywords.length > 0 ||
                missingKeywords.length > 0) && (
                <div className="space-y-3 rounded-[18px] border border-[#f4efe2]/10 bg-transparent p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="hl-eyebrow hl-tabular text-[#D9FE9A]">
                      Keyword Coverage
                      {coveragePct != null ? ` (${coveragePct}%)` : ''}
                    </p>
                    <span className="hl-tabular font-mono text-[12px] text-[#7FB59A]">
                      {matchedKeywords.length} matched &middot;{' '}
                      {missingKeywords.length} missing
                    </span>
                  </div>

                  {matchedKeywords.length > 0 && (
                    <div>
                      <p className="font-mono text-[11px] tracking-[0.05em] text-[#D9FE9A] uppercase">
                        Matched in Resume
                      </p>
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        {matchedKeywords.map((kw, idx) => (
                          <span
                            key={`matched-${kw}-${idx}`}
                            className="hl-meta-tag hl-meta-tag-green !whitespace-normal [overflow-wrap:anywhere]"
                          >
                            {cleanMarkdownInline(kw)}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  {missingKeywords.length > 0 && (
                    <div>
                      <p className="font-mono text-[11px] tracking-[0.05em] text-[#fde68a] uppercase">
                        Missing / Gaps to Address
                      </p>
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        {missingKeywords.map((kw, idx) => (
                          <span
                            key={`missing-${kw}-${idx}`}
                            className="hl-meta-tag hl-meta-tag-amber !whitespace-normal [overflow-wrap:anywhere]"
                          >
                            {cleanMarkdownInline(kw)}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {(populatedEvalBlocks.length > 0 || hasReportMarkdown) && (
                <div className="border-t border-[#f4efe2]/12 pt-4">
                  <button
                    type="button"
                    onClick={() => setShowEvalDetails((prev) => !prev)}
                    aria-expanded={showEvalDetails}
                    className="hl-press inline-flex cursor-pointer items-center gap-2 text-left font-mono text-[12.5px] font-medium text-[#f4efe2] uppercase hover:text-[#D9FE9A]"
                  >
                    {showEvalDetails ? (
                      <ChevronUp className="h-4 w-4 shrink-0" aria-hidden="true" />
                    ) : (
                      <ChevronDown className="h-4 w-4 shrink-0" aria-hidden="true" />
                    )}
                    <span>
                      {showEvalDetails
                        ? 'Hide Detailed Fit & Interview Breakdown'
                        : 'Show Detailed Fit & Interview Breakdown'}
                    </span>
                  </button>

                  {showEvalDetails && (
                    <div className="hl-panel-fade mt-4 space-y-3.5">
                      {populatedEvalBlocks.length > 0
                        ? populatedEvalBlocks.map((def) => (
                            <div
                              key={def.key}
                              className="rounded-[18px] border border-[#f4efe2]/10 bg-transparent p-4"
                            >
                              <p className="hl-eyebrow mb-2 text-[#D9FE9A]">
                                {def.title}
                              </p>
                              {renderEvalBlockContent(
                                evalResult.blocks[def.key],
                              )}
                            </div>
                          ))
                        : hasReportMarkdown && (
                            <div className="rounded-[18px] border border-[#f4efe2]/10 bg-transparent p-4">
                              <p className="hl-eyebrow mb-2 text-[#D9FE9A]">
                                Evaluation Report
                              </p>
                              {renderEvalBlockContent(
                                evalResult.report_markdown,
                              )}
                            </div>
                          )}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: TAILOR RESUME */}
      {activeTab === 'tailor' && (
        <div className="hl-portal-surface p-6 sm:p-9">
          <form onSubmit={handleRunTailor} className="space-y-5">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
              <div className="max-w-[65ch]">
                <h3 className="text-[24px] text-[#f4efe2]">
                  Create a Verified Tailored Resume PDF
                </h3>
                <p className="mt-1 font-mono text-[13.5px] text-[#f4efe2]/70">
                  {tailorMode === 'tailor_and_render'
                    ? 'Tailor your real Document Vault resume directly against a target job description with mandatory zero-fabrication verification.'
                    : 'Compare a verified achievement against an exaggerated claim caught by the zero-fabrication fact gate.'}
                </p>
              </div>

              {/* Tailor Mode Toggle */}
              <div
                role="group"
                aria-label="Resume tailoring mode"
                className="hl-segmented-track inline-flex flex-wrap gap-1 self-start rounded-[20px] p-1 sm:rounded-full"
              >
                <button
                  type="button"
                  onClick={() => {
                    setTailorMode('tailor_and_render');
                    setTailorError(null);
                    setTailorHint('');
                  }}
                  className={`hl-press cursor-pointer rounded-full px-3.5 py-2 font-mono text-[11.5px] uppercase ${
                    tailorMode === 'tailor_and_render'
                      ? 'hl-seg-on'
                      : 'text-[#f4efe2]/68 hover:text-[#f4efe2]'
                  }`}
                >
                  AI Tailor From Vault Resume + JD
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTailorMode('render_payload');
                    setTailorError(null);
                    setTailorHint('');
                  }}
                  className={`hl-press cursor-pointer rounded-full px-3.5 py-2 font-mono text-[11.5px] uppercase ${
                    tailorMode === 'render_payload'
                      ? 'hl-seg-on'
                      : 'text-[#f4efe2]/68 hover:text-[#f4efe2]'
                  }`}
                >
                  Honesty Guard Demo
                </button>
              </div>
            </div>

            <ResumeSourceBar
              selectedDocId={tailorSourceDocId}
              sourceLabel={resolveSourceLabel(tailorSourceDocId)}
              vaultDocs={vaultDocs}
              isLoading={resumeLoadingTarget === 'tailor'}
              selectId="tailor-resume-source-select"
              onSelectSource={handleSelectTailorSource}
            />

            {tailorMode === 'render_payload' && (
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setTailorSourceDocId(SAMPLE_SOURCE_ID);
                    setTailorCv(SAMPLE_RESUME_TEXT);
                    setTailorBullet(SAMPLE_BULLET_VERIFIED);
                    setTailorError(null);
                    setTailorHint(
                      'Loaded a verified achievement from the sample resume. Click "Create Tailored PDF" below to generate your PDF.',
                    );
                  }}
                  className="hl-press cursor-pointer rounded-full border border-[#f4efe2]/14 bg-[#f4efe2]/[0.05] px-4 py-2 font-mono text-[11.5px] text-[#D9FE9A] uppercase hover:bg-[#f4efe2]/[0.07]"
                >
                  Use Verified Sample
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTailorSourceDocId(SAMPLE_SOURCE_ID);
                    setTailorCv(SAMPLE_RESUME_TEXT);
                    setTailorBullet(SAMPLE_BULLET_EXAGGERATED);
                    setTailorResult(null);
                    setTailorHint(
                      'Loaded an unverified claim ("999% revenue / Kubernetes"). Click "Create Tailored PDF" below to watch the honesty guard block it.',
                    );
                  }}
                  className="hl-press cursor-pointer rounded-full border border-[#e5484d]/45 bg-[#e5484d]/15 px-4 py-2 font-mono text-[11.5px] text-[#fca5a5] uppercase hover:bg-[#e5484d]/25"
                >
                  Try Honesty Guard
                </button>
              </div>
            )}

            {tailorHint && (
              <p className="hl-portal-well hl-panel-fade px-4 py-3 font-mono text-[12.5px] text-[#f4efe2]/78">
                {tailorHint}
              </p>
            )}

            <div className="grid gap-4 md:grid-cols-3">
              <label className="block">
                <span className="hl-eyebrow block">Target Company</span>
                <input
                  type="text"
                  value={tailorCompany}
                  onChange={(e) => setTailorCompany(e.target.value)}
                  placeholder="e.g., Razorpay, Swiggy, Atlassian"
                  className="hl-input-well mt-1.5 w-full px-3.5 py-2.5 text-[13.5px]"
                />
              </label>
              <label className="block">
                <span className="hl-eyebrow block">Target Role</span>
                <input
                  type="text"
                  value={tailorRole}
                  onChange={(e) => setTailorRole(e.target.value)}
                  placeholder="e.g., Software Engineer / SDE Intern"
                  className="hl-input-well mt-1.5 w-full px-3.5 py-2.5 text-[13.5px]"
                />
              </label>
              <label className="block">
                <span className="hl-eyebrow block">PDF Layout</span>
                <select
                  value={tailorTemplate}
                  onChange={(e) => setTailorTemplate(e.target.value)}
                  className="hl-input-well mt-1.5 w-full cursor-pointer px-3.5 py-2.5 text-[13.5px]"
                >
                  <option value="default">Clean Standard</option>
                  <option value="ats">ATS Minimal</option>
                  <option value="compact">Compact Single-Page</option>
                  <option value="modern">Modern</option>
                </select>
              </label>
            </div>

            {tailorMode === 'tailor_and_render' ? (
              <label className="block">
                <span className="hl-eyebrow block">
                  Target Job Description
                </span>
                <textarea
                  rows={5}
                  value={tailorJdText}
                  onChange={(e) => setTailorJdText(e.target.value)}
                  placeholder="Paste the target job description here to tailor your resume..."
                  className="hl-input-well mt-1.5 w-full p-4 text-[13.5px]"
                />
              </label>
            ) : (
              <label className="block">
                <span className="hl-eyebrow block">
                  Key Achievement Bullet to Feature
                </span>
                <input
                  type="text"
                  value={tailorBullet}
                  onChange={(e) => setTailorBullet(e.target.value)}
                  className="hl-input-well mt-1.5 w-full px-4 py-3 text-[13.5px]"
                />
              </label>
            )}

            <div>
              <button
                type="button"
                onClick={() => setShowTailorCv((p) => !p)}
                className="hl-press inline-flex max-w-full min-w-0 cursor-pointer items-center gap-1.5 text-left font-mono text-[12.5px] text-[#7FB59A] hover:text-[#f4efe2]"
              >
                {showTailorCv ? (
                  <ChevronUp className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                )}
                <span className="truncate">
                  {showTailorCv
                    ? 'Hide source resume'
                    : `View / edit source resume (${resolveSourceLabel(tailorSourceDocId)})`}
                </span>
              </button>
              {showTailorCv && (
                <textarea
                  rows={7}
                  value={tailorCv}
                  onChange={(e) => setTailorCv(e.target.value)}
                  className="hl-input-well hl-panel-fade mt-2 w-full p-4 font-mono text-[12.5px]"
                />
              )}
            </div>

            <button
              type="submit"
              disabled={tailorLoading}
              className="hl-btn-blue cursor-pointer px-7 py-3.5"
            >
              {tailorLoading
                ? 'Checking facts & building PDF...'
                : 'Create Tailored PDF'}
            </button>
          </form>

          {tailorError && (
            <div className="hl-panel-fade mt-6 rounded-[24px] border border-[#e5484d]/45 bg-[#e5484d]/15 p-5 font-mono [overflow-wrap:anywhere]">
              <div className="flex items-center gap-2 text-[#fca5a5]">
                <ShieldAlert className="h-4 w-4 shrink-0" aria-hidden="true" />
                <p className="text-[14px] font-medium">{tailorError.title}</p>
              </div>
              <p className="mt-1.5 text-[13px] leading-[1.5] text-[#f4efe2]/78">
                {tailorError.message}
              </p>
              {Array.isArray(tailorError.details?.invented) &&
                tailorError.details.invented.length > 0 && (
                  <p className="mt-2.5 text-[12.5px] text-[#fca5a5]">
                    Unverified numbers/claims:{' '}
                    <span className="font-medium">
                      {tailorError.details.invented.join(', ')}
                    </span>
                  </p>
                )}
              {Array.isArray(tailorError.details?.unsupported_facts) &&
                tailorError.details.unsupported_facts.length > 0 && (
                  <ul className="mt-2.5 space-y-1 text-[12.5px] text-[#f4efe2]">
                    {tailorError.details.unsupported_facts.map((fact, idx) => (
                      <li
                        key={`${fact.kind}-${idx}`}
                        className="flex items-start gap-1.5"
                      >
                        <AlertTriangle
                          className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#fca5a5]"
                          aria-hidden="true"
                        />
                        <span>
                          Not in your resume ({fact.kind}):{' '}
                          <span className="font-medium">{fact.value}</span>
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
            </div>
          )}

          {tailorResult && (
            <div className="hl-panel-fade mt-6 flex flex-col gap-4 rounded-[24px] border border-[#f4efe2]/14 bg-[#f4efe2]/[0.05] p-5 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-start gap-3">
                <CheckCircle2
                  className="mt-0.5 h-5 w-5 shrink-0 text-[#D9FE9A]"
                  aria-hidden="true"
                />
                <div>
                  <p className="font-mono text-[14px] font-medium text-[#D9FE9A]">
                    Your tailored resume passed verification
                  </p>
                  <p className="hl-tabular mt-0.5 font-mono text-[12.5px] text-[#f4efe2]/80">
                    {tailorResult.page_count}{' '}
                    {tailorResult.page_count === 1 ? 'page' : 'pages'} &middot;{' '}
                    {Math.max(
                      1,
                      Math.round((tailorResult.pdf_size_bytes || 0) / 1024),
                    )}{' '}
                    KB &middot; Zero fabricated numbers or dates
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleDownloadPdf}
                className="hl-btn-black shrink-0 cursor-pointer px-6 py-3 text-[13px]"
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                <span>Download PDF</span>
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
