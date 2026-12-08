import {
  AlertTriangle,
  ArrowRight,
  Briefcase,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Compass,
  Download,
  ExternalLink,
  FileCheck2,
  FolderLock,
  Info,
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
  scanPhaseBJobs,
  tailorPhaseBResume,
  updatePhaseBApplication,
  upsertPhaseBApplication,
} from '../services/phaseBClient.js';

const TABS = [
  { id: 'tracker', label: 'My Applications', icon: Briefcase },
  { id: 'scanner', label: 'Find Jobs', icon: Radar },
  { id: 'evaluator', label: 'Check Job Fit', icon: Sparkles },
  { id: 'tailor', label: 'Tailor Resume', icon: FileCheck2 },
];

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

const SAMPLE_JD_TEXT =
  'Seeking a Senior Backend Engineer with 4+ years in Python, FastAPI, and PostgreSQL. Remote-friendly team.';

const SAMPLE_BULLET_VERIFIED =
  'Reduced API latency 40% across 12 FastAPI microservices.';
const SAMPLE_BULLET_EXAGGERATED =
  'Boosted global revenue 999% across 500k users on Kubernetes.';

const SCAN_PRESETS = Object.freeze([
  {
    label: 'Cohere (Ashby)',
    company: 'Cohere',
    url: 'https://jobs.ashbyhq.com/cohere',
    provider: 'ashby',
  },
  {
    label: 'Stripe (Greenhouse)',
    company: 'Stripe',
    url: 'https://boards.greenhouse.io/stripe',
    provider: 'greenhouse',
  },
  {
    label: 'Palantir (Lever)',
    company: 'Palantir',
    url: 'https://jobs.lever.co/palantir',
    provider: 'lever',
  },
]);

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

function inferAtsProviderFromUrl(rawUrl) {
  const lower = String(rawUrl || '').toLowerCase();
  if (lower.includes('ashby')) return 'ashby';
  if (lower.includes('greenhouse')) return 'greenhouse';
  if (lower.includes('lever')) return 'lever';
  if (lower.includes('workable')) return 'workable';
  return 'custom';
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
      <div className="space-y-1.5 font-mono text-[13px] leading-[1.55] text-[#4e4d4d]">
        {lines.map((line, idx) => {
          const cleaned = cleanMarkdownInline(
            line.replace(/^#{1,6}\s+/, '').replace(/^[-*•]\s+/, ''),
          );
          const isBullet = /^[-*•]\s+/.test(line);
          return isBullet ? (
            <div key={idx} className="flex items-start gap-2">
              <span aria-hidden="true" className="text-[#2b59d1]">
                &bull;
              </span>
              <span>{cleaned}</span>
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
      <ul className="space-y-1.5 font-mono text-[13px] leading-[1.55] text-[#4e4d4d]">
        {nonEmpty.map((item, idx) => (
          <li key={idx} className="flex items-start gap-2">
            <span aria-hidden="true" className="text-[#2b59d1]">
              &bull;
            </span>
            <div className="min-w-0 flex-1">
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
            <p className="font-mono text-[11px] tracking-[0.05em] text-[#797776] uppercase">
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
    <div className="flex flex-col gap-2.5 rounded-[20px] border border-[#cecac8] bg-[#f6f3f1] px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex items-center gap-2 font-mono text-[12.5px] text-[#242424]">
        <FolderLock
          className="h-4 w-4 shrink-0 text-[#2b59d1]"
          aria-hidden="true"
        />
        <span>
          Source Resume:{' '}
          <strong className="font-medium">{sourceLabel}</strong>
          {isLoading ? ' (Loading...)' : ''}
        </span>
      </div>
      <div className="flex items-center gap-2">
        <label htmlFor={selectId} className="sr-only">
          Select source resume
        </label>
        <select
          id={selectId}
          value={selectedDocId}
          onChange={(e) => onSelectSource(e.target.value)}
          disabled={isLoading}
          className="hl-input-well px-3.5 py-1.5 font-mono text-[12px]"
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

export default function PhaseBWorkspaceSection({ onOpenVault } = {}) {
  const { accessToken, apiMode, apiBaseUrl } = useAuth();
  const [vaultDocs, setVaultDocs] = useState([]);
  const [vaultFacts, setVaultFacts] = useState([]);
  const [vaultFactsCount, setVaultFactsCount] = useState(0);
  const [resumeLoadingTarget, setResumeLoadingTarget] = useState(null);
  const docTextCacheRef = useRef({});

  const [activeTab, setActiveTab] = useState('tracker');
  const [showOnboardingGuide, setShowOnboardingGuide] = useState(true);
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

  // Tab 2: Find Jobs
  const [scanCompany, setScanCompany] = useState('Cohere');
  const [scanUrl, setScanUrl] = useState('https://jobs.ashbyhq.com/cohere');
  const [scanProvider, setScanProvider] = useState('auto');
  const [scanKeywords, setScanKeywords] = useState(
    'Software, Backend, AI, Python, Engineer, Intern',
  );
  const [scanLoading, setScanLoading] = useState(false);
  const [scanError, setScanError] = useState(null);
  const [scanResult, setScanResult] = useState(null);

  // Tab 3: Check Job Fit
  const [evalSourceDocId, setEvalSourceDocId] = useState(SAMPLE_SOURCE_ID);
  const [evalCompany, setEvalCompany] = useState('FinCloud');
  const [evalRole, setEvalRole] = useState('Senior Backend Engineer');
  const [evalJobUrl, setEvalJobUrl] = useState('');
  const [evalJdText, setEvalJdText] = useState(SAMPLE_JD_TEXT);
  const [evalCvText, setEvalCvText] = useState(SAMPLE_RESUME_TEXT);
  const [showEvalCv, setShowEvalCv] = useState(false);
  const [showEvalDetails, setShowEvalDetails] = useState(true);
  const [evalLoading, setEvalLoading] = useState(false);
  const [evalError, setEvalError] = useState(null);
  const [evalResult, setEvalResult] = useState(null);

  // Tab 4: Tailor Resume
  const [tailorMode, setTailorMode] = useState('render_payload');
  const [tailorSourceDocId, setTailorSourceDocId] = useState(SAMPLE_SOURCE_ID);
  const [tailorCompany, setTailorCompany] = useState('FinCloud');
  const [tailorRole, setTailorRole] = useState('Senior Backend Engineer');
  const [tailorJdText, setTailorJdText] = useState(SAMPLE_JD_TEXT);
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
      setVaultFactsCount(facts.length);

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
        `Saved ${newAppForm.company.trim()} — ${newAppForm.role.trim()} to My Applications.`,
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
      showToast('success', `Removed ${companyName} from My Applications.`);
      await loadApplications();
    } catch (err) {
      setTrackerError(formatFriendlyError(err));
    }
  };

  const handleApplyScanPreset = (preset) => {
    setScanCompany(preset.company);
    setScanUrl(preset.url);
    setScanProvider(preset.provider);
    setScanError(null);
  };

  const handleRunScan = async (event) => {
    event.preventDefault();
    setScanLoading(true);
    setScanError(null);
    setScanResult(null);
    try {
      const positive = scanKeywords
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);

      const selectedProvider = scanProvider.trim();
      const companyEntry = {
        name: scanCompany.trim() || 'Company',
        careers_url: scanUrl.trim(),
        enabled: true,
      };
      if (selectedProvider && selectedProvider !== 'auto') {
        companyEntry.provider = selectedProvider;
      }

      const portalsConfig = {
        tracked_companies: [companyEntry],
        job_boards: [],
      };
      if (positive.length > 0) {
        portalsConfig.title_filter = {
          positive,
          negative: ['Recruiter', 'Sales'],
        };
      }

      const res = await scanPhaseBJobs(
        {
          portals_config: portalsConfig,
          prior_scan_history: [],
          options: {
            since_days: 30,
            run_repost_detector: true,
          },
        },
        { baseUrl: gatewayUrl, authToken: effectiveToken },
      );
      setScanResult(res);
      const count = Array.isArray(res?.jobs) ? res.jobs.length : 0;
      showToast('success', `Found ${count} matching job(s) at ${scanCompany}.`);
    } catch (err) {
      setScanError(formatFriendlyError(err));
    } finally {
      setScanLoading(false);
    }
  };

  const handleSaveScannedJob = async (job) => {
    try {
      const targetUrl = job.url || job.canonical_key || scanUrl;
      const resolvedProvider =
        job.source_provider ||
        (scanProvider !== 'auto'
          ? scanProvider
          : inferAtsProviderFromUrl(targetUrl));

      await upsertPhaseBApplication(
        {
          canonical_url: targetUrl,
          company: job.company || scanCompany,
          role: job.title || 'Open Role',
          ats_provider: resolvedProvider,
          location: job.location || null,
          workplace_type: job.workplace_type || null,
          salary_text: job.salary || null,
          status: 'saved',
          notes: 'Saved from Find Jobs',
        },
        { baseUrl: gatewayUrl, authToken: effectiveToken },
      );
      await loadApplications();
      showToast(
        'success',
        `Saved ${job.company || scanCompany} — ${job.title} to My Applications.`,
      );
      setActiveTab('tracker');
    } catch (err) {
      setScanError(formatFriendlyError(err));
    }
  };

  const handleCheckFitFromJob = (job) => {
    const jobUrl = job.url || job.canonical_key || '';
    const companyName = job.company || scanCompany;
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
    setEvalError(null);
    setEvalResult(null);
    setActiveTab('evaluator');
    showToast(
      'success',
      inlineJd
        ? `Loaded ${companyName} — ${roleTitle} into Check Job Fit.`
        : `Pre-filled ${companyName} — ${roleTitle}. Paste the job description or run fit check with the posting URL.`,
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
      showToast('success', `Finished job fit check for ${evalCompany}.`);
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
                target_company: tailorCompany.trim(),
                target_role: tailorRole.trim(),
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
                target_company: tailorCompany,
                target_role: tailorRole,
              },
              tailored_payload: {
                candidate: {
                  name: candidateProfile.full_name || 'Candidate',
                  title: tailorRole,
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
      showToast(
        'success',
        `Verified tailored resume ready (${res?.page_count || 1} page, ${kb} KB). Click Download PDF below.`,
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
    anchor.download = `HireLoop_Resume_${tailorCompany.replace(/[^a-zA-Z0-9_-]/g, '_')}.pdf`;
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

  return (
    <section
      id="phase-b"
      aria-label="Career Job Portal"
      className="mx-auto max-w-[1432px] scroll-mt-24 px-5 py-6 sm:px-10"
    >
      {/* Editorial Header */}
      <div className="mb-8 flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="hl-eyebrow">CAREER JOB PORTAL &middot; CAREER WORKSPACE</p>
          <h2 className="mt-3 text-[34px] sm:text-[44px]">
            Find jobs, tailor resumes, track offers
          </h2>
          <p className="mt-3 max-w-[660px] font-mono text-[15px] leading-[1.5] text-[#4e4d4d]">
            Everything stays under your review &mdash; evaluate role fit, build
            fact-checked tailored PDFs, and manage every application stage
            without ever auto-submitting.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 self-start sm:self-end">
          {!showOnboardingGuide && (
            <button
              type="button"
              onClick={() => setShowOnboardingGuide(true)}
              className="hl-btn-subtle cursor-pointer px-4 py-2"
            >
              <Compass className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Quick Guide</span>
            </button>
          )}

          <span
            className={`inline-flex items-center gap-2 rounded-full border px-3.5 py-2 font-mono text-[11.5px] uppercase ${
              healthState.available
                ? 'border-[#34c77b]/60 bg-[#a7fccd]/35 text-[#125835]'
                : 'border-[#cecac8] bg-[#f6f3f1] text-[#797776]'
            }`}
          >
            <span
              aria-hidden="true"
              className={`h-2 w-2 rounded-full ${
                healthState.available === true
                  ? 'bg-[#34c77b]'
                  : healthState.available === false
                    ? 'bg-[#f5b324]'
                    : 'bg-[#797776]'
              }`}
            />
            <span>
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
            <Settings2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">Settings</span>
          </button>
        </div>
      </div>

      {/* First Time Here? Dismissible 3-Step Visual Guide */}
      {showOnboardingGuide && (
        <div
          aria-label="First time guide for Career Job Portal"
          className="hl-card mb-6 p-7 sm:p-9"
        >
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-start gap-3.5">
              <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#cecac8] bg-[#cfdaf5]/65 text-[#242424]">
                <Compass className="h-4 w-4" aria-hidden="true" />
              </span>
              <div>
                <p className="hl-eyebrow text-[#242424]">
                  FIRST TIME HERE? HOW TO USE CAREER JOB PORTAL
                </p>
                <p className="mt-1 font-mono text-[13.5px] text-[#4e4d4d]">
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
            <div className="hl-card-compact flex flex-col justify-between p-5">
              <div>
                <span className="font-mono text-[11px] tracking-[0.06em] text-[#797776] uppercase">
                  01 &middot; START HERE
                </span>
                <h3 className="mt-2 text-[20px]">Upload Your Resume</h3>
                <p className="mt-1.5 font-mono text-[13px] leading-[1.5] text-[#4e4d4d]">
                  Add your resume and personal records once in the Document
                  Vault so HireLoop has verified facts to work from.
                </p>
              </div>
              {typeof onOpenVault === 'function' && (
                <button
                  type="button"
                  onClick={onOpenVault}
                  className="mt-4 inline-flex cursor-pointer items-center gap-1.5 font-mono text-[12px] text-[#242424] uppercase transition-opacity hover:opacity-65"
                >
                  <span>Open Document Vault</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
            </div>

            <div className="hl-card-compact flex flex-col justify-between p-5">
              <div>
                <span className="font-mono text-[11px] tracking-[0.06em] text-[#797776] uppercase">
                  02 &middot; EVALUATE
                </span>
                <h3 className="mt-2 text-[20px]">Discover or Check Job Fit</h3>
                <p className="mt-1.5 font-mono text-[13px] leading-[1.5] text-[#4e4d4d]">
                  Scan live company job boards for openings or paste a job
                  description to see a 1&ndash;5 fit score before applying.
                </p>
              </div>
              <div className="mt-4 flex flex-wrap items-center gap-4">
                <button
                  type="button"
                  onClick={() => setActiveTab('scanner')}
                  className="inline-flex cursor-pointer items-center gap-1 font-mono text-[12px] text-[#242424] uppercase transition-opacity hover:opacity-65"
                >
                  <span>Find Jobs</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('evaluator')}
                  className="inline-flex cursor-pointer items-center gap-1 font-mono text-[12px] text-[#4e4d4d] uppercase transition-colors hover:text-[#242424]"
                >
                  <span>Check Job Fit</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>

            <div className="hl-card-compact flex flex-col justify-between p-5">
              <div>
                <span className="font-mono text-[11px] tracking-[0.06em] text-[#797776] uppercase">
                  03 &middot; APPLY &amp; TRACK
                </span>
                <h3 className="mt-2 text-[20px]">Tailor Honest PDF &amp; Track</h3>
                <p className="mt-1.5 font-mono text-[13px] leading-[1.5] text-[#4e4d4d]">
                  Build a fact-checked tailored PDF resume and track every
                  application from Saved to Offer in one place.
                </p>
              </div>
              <div className="mt-4 flex flex-wrap items-center gap-4">
                <button
                  type="button"
                  onClick={() => setActiveTab('tailor')}
                  className="inline-flex cursor-pointer items-center gap-1 font-mono text-[12px] text-[#242424] uppercase transition-opacity hover:opacity-65"
                >
                  <span>Tailor Resume</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('tracker')}
                  className="inline-flex cursor-pointer items-center gap-1 font-mono text-[12px] text-[#4e4d4d] uppercase transition-colors hover:text-[#242424]"
                >
                  <span>My Applications</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Collapsible Developer Connection Settings (Strictly Collapsed by Default) */}
      {showDevSettings && (
        <div className="hl-card-compact mb-6 p-6">
          <div className="mb-4 flex items-center justify-between gap-2">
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
          className={`mb-6 flex items-center justify-between gap-3 rounded-[20px] border px-5 py-3.5 font-mono text-[13px] ${
            toast.kind === 'success'
              ? 'border-[#34c77b]/60 bg-[#a7fccd]/35 text-[#125835]'
              : 'border-[#e5484d]/50 bg-[#e5484d]/10 text-[#9b2226]'
          }`}
        >
          <div className="flex items-center gap-2.5">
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
            <span>{toast.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setToast(null)}
            aria-label="Dismiss message"
            className="cursor-pointer rounded-full p-1 opacity-70 hover:opacity-100"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Synced Personal Document Vault Bar */}
      <div className="hl-card-compact mb-7 flex flex-col gap-3 px-6 py-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-2.5 font-mono text-[13.5px]">
          <FolderLock
            className="h-4 w-4 shrink-0 text-[#2b59d1]"
            aria-hidden="true"
          />
          <span className="text-[#242424]">
            {vaultDocs.length > 0
              ? `Synced from Document Vault: ${vaultDocs.length} document${vaultDocs.length === 1 ? '' : 's'} & ${vaultFactsCount} approved fact${vaultFactsCount === 1 ? '' : 's'}`
              : 'No documents uploaded to your Personal Document Vault yet — upload a resume to personalize results.'}
          </span>
        </div>
        {typeof onOpenVault === 'function' && (
          <button
            type="button"
            onClick={onOpenVault}
            className="hl-btn-ghost shrink-0 cursor-pointer px-5 py-2 text-[12px]"
          >
            Manage in Vault
          </button>
        )}
      </div>

      {/* Clean Pill Tab Navigation */}
      <div
        role="tablist"
        aria-label="Career Job Portal sections"
        className="mb-7 flex flex-wrap gap-2.5"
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
              className={`inline-flex cursor-pointer items-center gap-2 rounded-full border px-5 py-3 font-mono text-[13px] uppercase transition-colors ${
                isActive
                  ? 'border-[#242424] bg-[#242424] text-[#f6f3f1]'
                  : 'border-[#cecac8] bg-[#f6f3f1] text-[#4e4d4d] hover:border-[#242424] hover:text-[#242424]'
              }`}
            >
              <Icon className="h-4 w-4" aria-hidden="true" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: MY APPLICATIONS */}
      {activeTab === 'tracker' && (
        <div className="space-y-6">
          <div className="flex items-start gap-3 rounded-[20px] border border-[#cecac8] bg-[#cfdaf5]/35 px-5 py-3.5 font-mono text-[13px] text-[#4e4d4d]">
            <Info
              className="mt-0.5 h-4 w-4 shrink-0 text-[#2b59d1]"
              aria-hidden="true"
            />
            <span>
              <strong className="font-medium text-[#242424]">
                How this works:
              </strong>{' '}
              Every role you save from <em>Find Jobs</em>, add manually below,
              or log from the Chrome Extension appears here. Select any stage
              counter to filter, or update a role&apos;s stage dropdown.
            </span>
          </div>

          {/* Funnel Summary Cards */}
          <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 lg:grid-cols-6">
            {APPLICATION_STATUSES.map((st) => {
              const count = appsData.counts_by_status?.[st] ?? 0;
              const selected = statusFilter === st;
              return (
                <button
                  key={st}
                  type="button"
                  onClick={() => {
                    const next = selected ? '' : st;
                    setStatusFilter(next);
                    loadApplications(next);
                  }}
                  className={`cursor-pointer rounded-[24px] border p-5 text-left transition-colors ${
                    selected
                      ? 'border-[#242424] bg-[#cfdaf5]/65'
                      : 'border-[#cecac8] bg-[#f6f3f1] hover:border-[#242424]/50'
                  }`}
                >
                  <p className="font-mono text-[11px] tracking-[0.06em] text-[#797776] uppercase">
                    {STATUS_LABELS[st]}
                  </p>
                  <p className="hl-serif mt-2 text-[32px] text-[#242424]">
                    {count}
                  </p>
                </button>
              );
            })}
          </div>

          {trackerError && (
            <div className="rounded-[20px] border border-[#e5484d]/50 bg-[#e5484d]/10 px-5 py-3.5 font-mono text-[13px] text-[#9b2226]">
              <p className="font-medium">{trackerError.title}</p>
              <p className="mt-0.5">{trackerError.message}</p>
            </div>
          )}

          {/* Application List Card */}
          <div className="hl-card p-7 sm:p-10">
            <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
              <div>
                <h3 className="text-[24px]">
                  {statusFilter
                    ? `${STATUS_LABELS[statusFilter]} Applications (${appsData.total})`
                    : `All Applications (${appsData.total})`}
                </h3>
                <p className="mt-1 font-mono text-[13.5px] text-[#4e4d4d]">
                  Click + Add Application to track a new role, or use Find Jobs
                  to discover openings automatically.
                </p>
              </div>
              <div className="flex items-center gap-2.5">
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
                className="hl-card-compact mb-6 p-6"
              >
                <div className="grid gap-4 md:grid-cols-3">
                  <label className="block">
                    <span className="hl-eyebrow block">Company</span>
                    <input
                      type="text"
                      required
                      placeholder="e.g., Stripe"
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
                      placeholder="e.g., Backend Engineer"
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
              <div className="rounded-[24px] border border-dashed border-[#cecac8] py-14 text-center">
                <p className="hl-serif text-[22px] text-[#242424]">
                  No applications tracked yet
                </p>
                <p className="mx-auto mt-2 max-w-[480px] font-mono text-[13.5px] text-[#4e4d4d]">
                  Click <strong className="font-medium text-[#242424]">+ Add Application</strong>{' '}
                  above, save a live role from{' '}
                  <strong className="font-medium text-[#242424]">Find Jobs</strong>, or log
                  one from the Chrome Extension while browsing career pages.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {appsData.items.map((item) => (
                  <div
                    key={item.id}
                    className="hl-card-compact flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2.5">
                        <p className="font-mono text-[14.5px] font-medium text-[#242424]">
                          {item.job.company} &mdash; {item.job.role}
                        </p>
                        {item.evaluation?.global_score != null && (
                          <span className="rounded-full border border-[#34c77b]/60 bg-[#a7fccd]/35 px-3 py-0.5 font-mono text-[11px] text-[#125835]">
                            Fit {item.evaluation.global_score.toFixed(1)}/5
                          </span>
                        )}
                      </div>
                      <a
                        href={item.job.canonical_url}
                        target="_blank"
                        rel="noreferrer"
                        className="mt-1 block truncate font-mono text-[12px] text-[#797776] hover:text-[#2b59d1]"
                      >
                        {item.job.canonical_url}
                      </a>
                      {item.notes && (
                        <p className="mt-1 font-mono text-[12.5px] text-[#4e4d4d]">
                          {item.notes}
                        </p>
                      )}
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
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
                        className="hl-input-well px-3.5 py-2 text-[12.5px]"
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
                        className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border border-[#cecac8] bg-[#f6f3f1] text-[#4e4d4d] transition-colors hover:border-[#e5484d] hover:text-[#9b2226]"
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

      {/* TAB 2: FIND JOBS */}
      {activeTab === 'scanner' && (
        <div className="hl-card p-7 sm:p-10">
          <div className="mb-6 flex items-start gap-3 rounded-[20px] border border-[#cecac8] bg-[#cfdaf5]/35 px-5 py-3.5 font-mono text-[13px] text-[#4e4d4d]">
            <Info
              className="mt-0.5 h-4 w-4 shrink-0 text-[#2b59d1]"
              aria-hidden="true"
            />
            <span>
              <strong className="font-medium text-[#242424]">
                What happens when you click Find Matching Jobs:
              </strong>{' '}
              HireLoop queries the company&apos;s public ATS board directly,
              auto-detects the board type when set to Auto-detect, filters
              openings by your keywords (leave empty to see all open roles), and
              lets you check fit or save any role in one click.
            </span>
          </div>

          <form onSubmit={handleRunScan} className="space-y-5">
            <div>
              <h3 className="text-[24px]">Search Company Career Boards</h3>
              <p className="mt-1 font-mono text-[13.5px] text-[#4e4d4d]">
                Pick a 1-click board preset below or enter any supported company
                careers page (Ashby, Greenhouse, Lever, or Workable).
              </p>
            </div>

            {/* 1-Click Quick-Fill Preset Chips */}
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-[11px] tracking-[0.06em] text-[#797776] uppercase">
                Quick Presets:
              </span>
              {SCAN_PRESETS.map((preset) => {
                const isSelected =
                  scanCompany.trim().toLowerCase() ===
                    preset.company.toLowerCase() &&
                  scanUrl.trim() === preset.url;
                return (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => handleApplyScanPreset(preset)}
                    className={`cursor-pointer rounded-full border px-3.5 py-1.5 font-mono text-[12px] transition-colors ${
                      isSelected
                        ? 'border-[#242424] bg-[#242424] text-[#f6f3f1]'
                        : 'border-[#cecac8] bg-[#f6f3f1] text-[#242424] hover:border-[#242424]'
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>

            <div className="grid gap-4 md:grid-cols-4">
              <label className="block">
                <span className="hl-eyebrow block">Company</span>
                <input
                  type="text"
                  value={scanCompany}
                  onChange={(e) => setScanCompany(e.target.value)}
                  className="hl-input-well mt-1.5 w-full px-3.5 py-2.5 text-[13.5px]"
                />
              </label>
              <label className="block md:col-span-2">
                <span className="hl-eyebrow block">Careers Page URL</span>
                <input
                  type="url"
                  value={scanUrl}
                  onChange={(e) => setScanUrl(e.target.value)}
                  className="hl-input-well mt-1.5 w-full px-3.5 py-2.5 font-mono text-[13px]"
                />
              </label>
              <label className="block">
                <span className="hl-eyebrow block">Job Board Type</span>
                <select
                  value={scanProvider}
                  onChange={(e) => setScanProvider(e.target.value)}
                  className="hl-input-well mt-1.5 w-full px-3.5 py-2.5 text-[13.5px]"
                >
                  <option value="auto">Auto-detect from URL</option>
                  <option value="ashby">Ashby</option>
                  <option value="greenhouse">Greenhouse</option>
                  <option value="lever">Lever</option>
                  <option value="workable">Workable</option>
                </select>
              </label>
            </div>

            <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
              <label className="block flex-1">
                <span className="hl-eyebrow block">
                  Role Keywords (comma-separated &mdash; clear to show all
                  openings)
                </span>
                <input
                  type="text"
                  value={scanKeywords}
                  onChange={(e) => setScanKeywords(e.target.value)}
                  placeholder="Leave empty to list every open role on this board"
                  className="hl-input-well mt-1.5 w-full px-3.5 py-2.5 text-[13.5px]"
                />
              </label>
              <button
                type="submit"
                disabled={scanLoading}
                className="hl-btn-blue cursor-pointer px-7 py-3.5"
              >
                {scanLoading ? 'Searching...' : 'Find Matching Jobs'}
              </button>
            </div>
          </form>

          {scanError && (
            <div className="mt-5 rounded-[20px] border border-[#e5484d]/50 bg-[#e5484d]/10 px-5 py-3.5 font-mono text-[13px] text-[#9b2226]">
              <p className="font-medium">{scanError.title}</p>
              <p className="mt-0.5">{scanError.message}</p>
            </div>
          )}

          {scanResult && (
            <div className="mt-7 space-y-3 border-t border-[#cecac8] pt-6">
              <p className="font-mono text-[12.5px] text-[#1f7a4c]">
                Showing{' '}
                {Array.isArray(scanResult.jobs) ? scanResult.jobs.length : 0}{' '}
                matching role(s) out of{' '}
                {scanResult.summary?.total_found ??
                  (Array.isArray(scanResult.jobs)
                    ? scanResult.jobs.length
                    : 0)}{' '}
                openings
              </p>
              {(scanResult.jobs || []).map((job, idx) => {
                const jobUrl = job.url || job.canonical_key || '';
                const hasExternalUrl = /^https?:\/\//i.test(jobUrl);
                return (
                  <div
                    key={jobUrl || `${job.title}-${idx}`}
                    className="hl-card-compact flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0">
                      <p className="font-mono text-[14.5px] font-medium text-[#242424]">
                        {job.company || scanCompany} &mdash; {job.title}
                      </p>
                      <div className="mt-1 flex flex-wrap items-center gap-3 font-mono text-[12.5px] text-[#797776]">
                        <span>{job.location || 'Location not listed'}</span>
                        {hasExternalUrl && (
                          <a
                            href={jobUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-[#2b59d1] hover:underline"
                          >
                            <span>View Posting</span>
                            <ExternalLink
                              className="h-3 w-3"
                              aria-hidden="true"
                            />
                          </a>
                        )}
                      </div>
                    </div>
                    <div className="flex shrink-0 flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleCheckFitFromJob(job)}
                        className="hl-btn-subtle cursor-pointer px-4 py-2.5 text-[12px]"
                      >
                        <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Check Fit</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSaveScannedJob(job)}
                        className="hl-btn-ghost cursor-pointer px-5 py-2.5 text-[12px]"
                      >
                        Save Job
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: CHECK JOB FIT */}
      {activeTab === 'evaluator' && (
        <div className="hl-card p-7 sm:p-10">
          <div className="mb-6 flex items-start gap-3 rounded-[20px] border border-[#cecac8] bg-[#cfdaf5]/35 px-5 py-3.5 font-mono text-[13px] text-[#4e4d4d]">
            <Info
              className="mt-0.5 h-4 w-4 shrink-0 text-[#2b59d1]"
              aria-hidden="true"
            />
            <span>
              <strong className="font-medium text-[#242424]">
                What happens when you click Check Job Fit:
              </strong>{' '}
              HireLoop compares the job description below against your selected
              source resume, returns a 1&ndash;5 fit score, matched vs. missing
              keywords, and a structured customization and interview plan.
            </span>
          </div>

          <form onSubmit={handleRunEvaluate} className="space-y-5">
            <div>
              <h3 className="text-[24px]">
                Check How Well a Job Matches Your Resume
              </h3>
              <p className="mt-1 font-mono text-[13.5px] text-[#4e4d4d]">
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
                  className="hl-input-well mt-1.5 w-full px-3.5 py-2.5 text-[13.5px]"
                />
              </label>
              <label className="block">
                <span className="hl-eyebrow block">Role Title</span>
                <input
                  type="text"
                  value={evalRole}
                  onChange={(e) => setEvalRole(e.target.value)}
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
                className="inline-flex cursor-pointer items-center gap-1.5 font-mono text-[12.5px] text-[#4e4d4d] hover:text-[#242424]"
              >
                {showEvalCv ? (
                  <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span>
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
                  className="hl-input-well mt-2 w-full p-4 font-mono text-[12.5px]"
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
            <div className="mt-5 rounded-[20px] border border-[#e5484d]/50 bg-[#e5484d]/10 px-5 py-3.5 font-mono text-[13px] text-[#9b2226]">
              <p className="font-medium">{evalError.title}</p>
              <p className="mt-0.5">{evalError.message}</p>
            </div>
          )}

          {evalResult && (
            <div className="hl-card-compact mt-6 space-y-5 p-6">
              <div className="flex flex-wrap items-center gap-3">
                {evalResult.score != null && (
                  <span className="rounded-full border border-[#34c77b]/60 bg-[#a7fccd]/40 px-4 py-1.5 font-mono text-[13.5px] font-medium text-[#125835]">
                    Fit Score: {evalResult.score} / 5.0
                  </span>
                )}
                {evalResult.final_decision && (
                  <span className="rounded-full border border-[#cecac8] bg-[#cfdaf5]/55 px-4 py-1.5 font-mono text-[13px] text-[#242424]">
                    Recommendation:{' '}
                    {cleanMarkdownInline(evalResult.final_decision)}
                  </span>
                )}
                {coveragePct != null && (
                  <span className="rounded-full border border-[#cecac8] bg-[#f6f3f1] px-4 py-1.5 font-mono text-[13px] text-[#242424]">
                    Keyword Coverage: {coveragePct}%
                  </span>
                )}
              </div>

              {evalResult.verdict_lead && (
                <p className="font-mono text-[14px] leading-[1.55] text-[#4e4d4d]">
                  {cleanMarkdownInline(evalResult.verdict_lead)}
                </p>
              )}

              {(coveragePct != null ||
                matchedKeywords.length > 0 ||
                missingKeywords.length > 0) && (
                <div className="space-y-3 rounded-[20px] border border-[#cecac8] bg-[#f6f3f1] p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="hl-eyebrow text-[#242424]">
                      Keyword Coverage
                      {coveragePct != null ? ` (${coveragePct}%)` : ''}
                    </p>
                    <span className="font-mono text-[12px] text-[#797776]">
                      {matchedKeywords.length} matched &middot;{' '}
                      {missingKeywords.length} missing
                    </span>
                  </div>

                  {matchedKeywords.length > 0 && (
                    <div>
                      <p className="font-mono text-[11px] tracking-[0.05em] text-[#125835] uppercase">
                        Matched in Resume
                      </p>
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        {matchedKeywords.map((kw, idx) => (
                          <span
                            key={`matched-${kw}-${idx}`}
                            className="rounded-full border border-[#34c77b]/60 bg-[#a7fccd]/40 px-3 py-1 font-mono text-[12px] text-[#125835]"
                          >
                            {cleanMarkdownInline(kw)}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  {missingKeywords.length > 0 && (
                    <div>
                      <p className="font-mono text-[11px] tracking-[0.05em] text-[#92400e] uppercase">
                        Missing / Gaps to Address
                      </p>
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        {missingKeywords.map((kw, idx) => (
                          <span
                            key={`missing-${kw}-${idx}`}
                            className="rounded-full border border-[#f5b324]/70 bg-[#fef3c7] px-3 py-1 font-mono text-[12px] text-[#92400e]"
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
                <div className="border-t border-[#cecac8] pt-4">
                  <button
                    type="button"
                    onClick={() => setShowEvalDetails((prev) => !prev)}
                    aria-expanded={showEvalDetails}
                    className="inline-flex cursor-pointer items-center gap-2 font-mono text-[12.5px] font-medium text-[#242424] uppercase hover:text-[#2b59d1]"
                  >
                    {showEvalDetails ? (
                      <ChevronUp className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <ChevronDown className="h-4 w-4" aria-hidden="true" />
                    )}
                    <span>
                      {showEvalDetails
                        ? 'Hide Detailed Fit & Interview Breakdown'
                        : 'Show Detailed Fit & Interview Breakdown'}
                    </span>
                  </button>

                  {showEvalDetails && (
                    <div className="mt-4 space-y-3.5">
                      {populatedEvalBlocks.length > 0
                        ? populatedEvalBlocks.map((def) => (
                            <div
                              key={def.key}
                              className="rounded-[20px] border border-[#cecac8] bg-[#f6f3f1] p-4"
                            >
                              <p className="hl-eyebrow mb-2 text-[#242424]">
                                {def.title}
                              </p>
                              {renderEvalBlockContent(
                                evalResult.blocks[def.key],
                              )}
                            </div>
                          ))
                        : hasReportMarkdown && (
                            <div className="rounded-[20px] border border-[#cecac8] bg-[#f6f3f1] p-4">
                              <p className="hl-eyebrow mb-2 text-[#242424]">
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

      {/* TAB 4: TAILOR RESUME */}
      {activeTab === 'tailor' && (
        <div className="hl-card p-7 sm:p-10">
          <div className="mb-6 flex items-start gap-3 rounded-[20px] border border-[#cecac8] bg-[#cfdaf5]/35 px-5 py-3.5 font-mono text-[13px] text-[#4e4d4d]">
            <Info
              className="mt-0.5 h-4 w-4 shrink-0 text-[#2b59d1]"
              aria-hidden="true"
            />
            <span>
              <strong className="font-medium text-[#242424]">
                What happens when you click Create Tailored PDF:
              </strong>{' '}
              {tailorMode === 'tailor_and_render'
                ? 'HireLoop tailors your selected Vault resume to the pasted Job Description, verifies every number, employer, tool, and date against your source resume via the Honesty Guard, and renders an ATS-ready PDF.'
                : 'HireLoop verifies every number, tool, and date in your featured bullet against the source resume first. Verified bullets compile into a downloadable PDF; exaggerated claims are automatically blocked.'}
            </span>
          </div>

          <form onSubmit={handleRunTailor} className="space-y-5">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <h3 className="text-[24px]">
                  Create a Verified Tailored Resume PDF
                </h3>
                <p className="mt-1 font-mono text-[13.5px] text-[#4e4d4d]">
                  {tailorMode === 'tailor_and_render'
                    ? 'Tailor your real Document Vault resume directly against a target job description with mandatory zero-fabrication verification.'
                    : 'Compare a verified achievement against an exaggerated claim caught by the zero-fabrication fact gate.'}
                </p>
              </div>

              {/* Tailor Mode Toggle */}
              <div
                role="group"
                aria-label="Resume tailoring mode"
                className="inline-flex flex-wrap gap-2"
              >
                <button
                  type="button"
                  onClick={() => {
                    setTailorMode('tailor_and_render');
                    setTailorError(null);
                    setTailorHint('');
                  }}
                  className={`cursor-pointer rounded-full border px-4 py-2 font-mono text-[11.5px] uppercase transition-colors ${
                    tailorMode === 'tailor_and_render'
                      ? 'border-[#242424] bg-[#242424] text-[#f6f3f1]'
                      : 'border-[#cecac8] bg-[#f6f3f1] text-[#4e4d4d] hover:border-[#242424] hover:text-[#242424]'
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
                  className={`cursor-pointer rounded-full border px-4 py-2 font-mono text-[11.5px] uppercase transition-colors ${
                    tailorMode === 'render_payload'
                      ? 'border-[#242424] bg-[#242424] text-[#f6f3f1]'
                      : 'border-[#cecac8] bg-[#f6f3f1] text-[#4e4d4d] hover:border-[#242424] hover:text-[#242424]'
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
                  className="cursor-pointer rounded-full border border-[#34c77b]/60 bg-[#a7fccd]/35 px-4 py-2 font-mono text-[11.5px] text-[#125835] uppercase transition-colors hover:bg-[#a7fccd]/65"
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
                  className="cursor-pointer rounded-full border border-[#e5484d]/50 bg-[#e5484d]/10 px-4 py-2 font-mono text-[11.5px] text-[#9b2226] uppercase transition-colors hover:bg-[#e5484d]/20"
                >
                  Try Honesty Guard
                </button>
              </div>
            )}

            {tailorHint && (
              <p className="rounded-[16px] border border-[#cecac8] bg-[#f6f3f1] px-4 py-3 font-mono text-[12.5px] text-[#4e4d4d]">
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
                  className="hl-input-well mt-1.5 w-full px-3.5 py-2.5 text-[13.5px]"
                />
              </label>
              <label className="block">
                <span className="hl-eyebrow block">Target Role</span>
                <input
                  type="text"
                  value={tailorRole}
                  onChange={(e) => setTailorRole(e.target.value)}
                  className="hl-input-well mt-1.5 w-full px-3.5 py-2.5 text-[13.5px]"
                />
              </label>
              <label className="block">
                <span className="hl-eyebrow block">PDF Layout</span>
                <select
                  value={tailorTemplate}
                  onChange={(e) => setTailorTemplate(e.target.value)}
                  className="hl-input-well mt-1.5 w-full px-3.5 py-2.5 text-[13.5px]"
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
                className="inline-flex cursor-pointer items-center gap-1.5 font-mono text-[12.5px] text-[#4e4d4d] hover:text-[#242424]"
              >
                {showTailorCv ? (
                  <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span>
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
                  className="hl-input-well mt-2 w-full p-4 font-mono text-[12.5px]"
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
            <div className="mt-6 rounded-[24px] border border-[#e5484d]/50 bg-[#e5484d]/10 p-5 font-mono">
              <div className="flex items-center gap-2 text-[#9b2226]">
                <ShieldAlert className="h-4 w-4 shrink-0" aria-hidden="true" />
                <p className="text-[14px] font-medium">{tailorError.title}</p>
              </div>
              <p className="mt-1.5 text-[13px] leading-[1.5] text-[#4e4d4d]">
                {tailorError.message}
              </p>
              {Array.isArray(tailorError.details?.invented) &&
                tailorError.details.invented.length > 0 && (
                  <p className="mt-2.5 text-[12.5px] text-[#9b2226]">
                    Unverified numbers/claims:{' '}
                    <span className="font-medium">
                      {tailorError.details.invented.join(', ')}
                    </span>
                  </p>
                )}
              {Array.isArray(tailorError.details?.unsupported_facts) &&
                tailorError.details.unsupported_facts.length > 0 && (
                  <ul className="mt-2.5 space-y-1 text-[12.5px] text-[#242424]">
                    {tailorError.details.unsupported_facts.map((fact, idx) => (
                      <li
                        key={`${fact.kind}-${idx}`}
                        className="flex items-center gap-1.5"
                      >
                        <AlertTriangle
                          className="h-3.5 w-3.5 text-[#e5484d]"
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
            <div className="mt-6 flex flex-col gap-4 rounded-[24px] border border-[#34c77b]/60 bg-[#a7fccd]/30 p-5 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-start gap-3">
                <CheckCircle2
                  className="mt-0.5 h-5 w-5 shrink-0 text-[#125835]"
                  aria-hidden="true"
                />
                <div>
                  <p className="font-mono text-[14px] font-medium text-[#125835]">
                    Your tailored resume passed verification
                  </p>
                  <p className="mt-0.5 font-mono text-[12.5px] text-[#1f7a4c]">
                    {tailorResult.page_count} page &middot;{' '}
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
                className="hl-btn-black cursor-pointer px-6 py-3 text-[13px]"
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
