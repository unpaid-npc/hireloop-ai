import {
  ArrowRight,
  Bookmark,
  ChevronDown,
  Download,
  ExternalLink,
  FileText,
  Loader2,
  Search,
  Sparkles,
  UploadCloud,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import {
  exportPhaseBMatchesXlsx,
  listPhaseBMatchProviders,
  scanPhaseBJobs,
  searchPhaseBJobsBroad,
} from '../../services/phaseBClient.js';
import DraftOutreachModal from './DraftOutreachModal.jsx';
import {
  EXPERIENCE_LEVELS,
  GLOBAL_CUSTOM_PRESETS,
  INDIA_ATS_PACKS,
  INDIA_CITY_OPTIONS,
  VERIFIED_INDIA_SINGLE_PRESETS,
  buildIndianPlatformLinks,
  buildLocationFilterForCity,
  extractResumeKeywordHints,
} from './indiaDiscoveryConfig.js';
import LinkedInImportModal from './LinkedInImportModal.jsx';

const BROAD_PROVIDER_IDS = new Set([
  'serpapi_google_jobs',
  'apify_linkedin',
  'adzuna',
  'theirstack',
]);

const PORTAL_DISPLAY_ORDER = Object.freeze([
  'LinkedIn',
  'Naukri',
  'Internshala',
  'Unstop',
  'Indeed',
  'Instahyre',
  'Wellfound',
  'Foundit',
  'Direct / Other',
  'MyInternships',
]);

const MAX_JOBS_OPTIONS = Object.freeze([25, 50, 75]);

const TRACKING_QUERY_PARAMS = new Set([
  'utm_source',
  'utm_medium',
  'utm_campaign',
  'utm_term',
  'utm_content',
  'ref',
  'src',
  'gh_src',
  'trk',
  'refid',
  'trackingid',
]);

const COMPANY_ALIAS_MAP = Object.freeze({
  tcs: ['tcs', 'tata consultancy'],
  'tata consultancy services': ['tcs', 'tata consultancy'],
  infy: ['infosys'],
  infosys: ['infosys'],
  hcl: ['hcl', 'hcltech'],
  hcltech: ['hcl', 'hcltech'],
  jpmc: ['jpmorgan', 'jp morgan', 'j.p. morgan'],
  jpmorgan: ['jpmorgan', 'jp morgan', 'j.p. morgan'],
});

function parseCompanyFilterTerms(rawFilter) {
  const cleaned = String(rawFilter || '').trim();
  if (!cleaned || /^(any|all|none)$/i.test(cleaned)) {
    return [];
  }
  return cleaned
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

function escapeRegExp(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function matchesCompanyFilterClient(companyName, rawFilter) {
  const terms = parseCompanyFilterTerms(rawFilter);
  if (terms.length === 0) {
    return true;
  }
  const compLower = String(companyName || '')
    .trim()
    .toLowerCase();
  if (!compLower) {
    return false;
  }
  const compAlnum = compLower.replace(/[^a-z0-9]+/g, '');

  for (const term of terms) {
    const tLower = term.toLowerCase();
    const variants = COMPANY_ALIAS_MAP[tLower] || [tLower];
    for (const variant of variants) {
      const vAlnum = variant.replace(/[^a-z0-9]+/g, '');
      if (!vAlnum) continue;
      if (vAlnum.length <= 4) {
        const boundaryRe = new RegExp(`\\b${escapeRegExp(variant)}\\b`, 'i');
        if (boundaryRe.test(compLower) || compAlnum === vAlnum) {
          return true;
        }
      } else if (compLower.includes(variant) || compAlnum.includes(vAlnum)) {
        return true;
      }
    }
  }
  return false;
}

function resolvePortalCategory(job) {
  const rawVia = String(job?.source_metadata?.via || '').toLowerCase();
  const rawUrl = String(
    job?.application_url || job?.job_url || job?.url || '',
  ).toLowerCase();
  const rawProvider = String(
    job?.provider || job?.source_provider || '',
  ).toLowerCase();
  const combined = `${rawVia} ${rawUrl} ${rawProvider}`;

  if (
    combined.includes('linkedin') ||
    rawProvider === 'apify_linkedin' ||
    rawProvider === 'linkedin_import'
  ) {
    return 'LinkedIn';
  }
  if (combined.includes('naukri')) return 'Naukri';
  if (combined.includes('internshala')) return 'Internshala';
  if (combined.includes('unstop')) return 'Unstop';
  if (combined.includes('indeed')) return 'Indeed';
  if (combined.includes('instahyre')) return 'Instahyre';
  if (combined.includes('wellfound') || combined.includes('angel.co')) {
    return 'Wellfound';
  }
  if (combined.includes('foundit') || combined.includes('monsterindia')) {
    return 'Foundit';
  }
  if (combined.includes('myinternships')) return 'MyInternships';
  return 'Direct / Other';
}

function formatSourceBadge(job) {
  const rawProvider = String(
    job?.provider || job?.source_provider || '',
  )
    .toLowerCase()
    .replace(/^career_engine:/, '')
    .trim();

  if (rawProvider === 'linkedin_import') {
    return 'LinkedIn Import';
  }

  const rawVia = String(job?.source_metadata?.via || '').trim();
  if (rawVia) {
    const cleanedVia = rawVia
      .replace(/^via\s+/i, '')
      .replace(/\s*\(apify\)\s*/i, '')
      .replace(/\.com$/i, '')
      .trim();
    if (cleanedVia) {
      return cleanedVia;
    }
  }

  if (!rawProvider) return '';
  if (rawProvider === 'apify_linkedin') return 'LinkedIn';
  if (rawProvider === 'serpapi_google_jobs') return 'Google Jobs';
  if (rawProvider === 'adzuna') return 'Adzuna';
  if (rawProvider === 'theirstack') return 'TheirStack';
  if (rawProvider === 'atlassian') return 'Atlassian';
  if (rawProvider === 'greenhouse') return 'Greenhouse';
  if (rawProvider === 'lever') return 'Lever';
  if (rawProvider === 'smartrecruiters') return 'SmartRecruiters';
  if (rawProvider === 'ashby') return 'Ashby';
  if (rawProvider === 'workable') return 'Workable';
  return rawProvider.charAt(0).toUpperCase() + rawProvider.slice(1);
}

function formatWorkMode(rawMode) {
  const cleaned = String(rawMode || '').trim().toLowerCase();
  if (!cleaned || cleaned === 'unknown') return '';
  if (cleaned === 'remote') return 'Remote';
  if (cleaned === 'hybrid') return 'Hybrid';
  if (cleaned === 'onsite' || cleaned === 'on-site') return 'Onsite';
  return String(rawMode).trim();
}

function normalizeDisplayJob(job, fallbackCompany = 'Company') {
  const rawUrl = String(
    job?.application_url ||
      job?.job_url ||
      job?.url ||
      job?.canonical_key ||
      '',
  ).trim();
  const company = String(job?.company || fallbackCompany || 'Company').trim();
  const title = String(job?.title || 'Open Role').trim();
  const location = String(job?.location || 'India').trim();
  const description = String(
    job?.description || job?.jd_text || '',
  ).trim();
  const workMode = formatWorkMode(
    job?.workplace_type || job?.work_arrangement,
  );
  const salary =
    job?.salary != null && String(job.salary).trim()
      ? String(job.salary).trim()
      : '';
  const sourceBadge = formatSourceBadge(job);
  const portalCategory = resolvePortalCategory(job);
  const providerKey = String(
    job?.source_provider || job?.provider || '',
  )
    .replace(/^career_engine:/, '')
    .trim();

  return {
    ...job,
    title,
    company,
    location,
    url: rawUrl,
    job_url: rawUrl,
    application_url: rawUrl,
    description,
    jd_text: description,
    workplace_type: workMode || null,
    salary: salary || null,
    source_provider: providerKey || undefined,
    sourceBadge,
    portalCategory,
  };
}

function normalizeJobDedupUrl(rawUrl) {
  const cleaned = String(rawUrl || '').trim();
  if (!cleaned) return '';
  try {
    const parsed = new URL(cleaned);
    const proto = parsed.protocol.toLowerCase();
    if (proto !== 'http:' && proto !== 'https:') {
      return '';
    }
    const keptParams = [];
    for (const [k, v] of parsed.searchParams.entries()) {
      if (v && !TRACKING_QUERY_PARAMS.has(k.toLowerCase())) {
        keptParams.push([k, v]);
      }
    }
    const normPath = parsed.pathname.replace(/\/+$/, '') || '/';
    const query =
      keptParams.length > 0
        ? `?${new URLSearchParams(keptParams).toString()}`
        : '';
    return `${proto}//${parsed.host.toLowerCase()}${normPath}${query}`;
  } catch {
    return '';
  }
}

function normalizeCompanyTitleKey(job) {
  const comp = String(job?.company || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '');
  const title = String(job?.title || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '');
  if (!comp || !title) {
    return '';
  }
  return `${comp}::${title}`;
}

function mergeUniqueDisplayJobs(existingJobs, incomingJobs, maxTotal = 100) {
  const seenUrls = new Set();
  const seenCompanyTitles = new Set();
  const merged = [];

  const registerAndPush = (job) => {
    if (merged.length >= maxTotal) {
      return false;
    }
    const urlKeys = [job?.url, job?.job_url, job?.application_url]
      .map((u) => normalizeJobDedupUrl(u))
      .filter(Boolean);
    const compTitleKey = normalizeCompanyTitleKey(job);

    if (urlKeys.some((u) => seenUrls.has(u))) {
      return false;
    }
    if (compTitleKey && seenCompanyTitles.has(compTitleKey)) {
      return false;
    }

    for (const u of urlKeys) {
      seenUrls.add(u);
    }
    if (compTitleKey) {
      seenCompanyTitles.add(compTitleKey);
    }
    merged.push(job);
    return true;
  };

  for (const job of existingJobs) {
    registerAndPush(job);
  }
  for (const job of incomingJobs) {
    registerAndPush(job);
  }
  return merged;
}

export default function FindJobsTab({
  gatewayUrl,
  effectiveToken,
  hasVaultResume,
  vaultDocumentId = '',
  vaultCvText,
  fallbackResumeText = '',
  vaultSourceLabel,
  vaultFacts,
  broadResult = null,
  onBroadResultChange,
  scanResult = null,
  onScanResultChange,
  onCheckFitFromJob,
  onSaveScannedJob,
  onJumpToPasteJd,
  showToast,
  formatFriendlyError,
}) {
  const initialSavedResult = broadResult || scanResult;
  const [roleKeywords, setRoleKeywords] = useState('Software Engineer');
  const [companyFilter, setCompanyFilter] = useState('');
  const [selectedCity, setSelectedCity] = useState('all_india');
  const [experienceTrack, setExperienceTrack] = useState('fresher');
  const [maxResults, setMaxResults] = useState(50);

  // 'all_portals' | 'google_jobs' | 'apify_linkedin' | 'top_companies' | 'custom_url'
  const [sourceSelection, setSourceSelection] = useState('top_companies');
  const [userPickedSource, setUserPickedSource] = useState(false);
  const [selectedPackId, setSelectedPackId] = useState('all_top_india');

  // Custom Company URL inputs (expanded ONLY when Custom Company URL is selected)
  const [customCompany, setCustomCompany] = useState('Razorpay');
  const [customUrl, setCustomUrl] = useState(
    'https://job-boards.greenhouse.io/razorpaysoftwareprivatelimited',
  );
  const [customProvider, setCustomProvider] = useState('auto');

  // Open Portal popover & Slice 2 modals state
  const [openPortalMenu, setOpenPortalMenu] = useState(false);
  const [draftTargetJob, setDraftTargetJob] = useState(null);
  const [importModalOpen, setImportModalOpen] = useState(false);
  const portalMenuRef = useRef(null);

  // Broad provider availability state
  const [providerState, setProviderState] = useState({
    checked: false,
    hasBroadKey: false,
    defaultProvider: 'career_engine',
    serpConfigured: false,
    apifyConfigured: false,
  });

  // Search, Portal Filter & Excel export state
  const [portalFilter, setPortalFilter] = useState('all');
  const [minScore, setMinScore] = useState(50);
  const [userPickedMinScore, setUserPickedMinScore] = useState(false);
  const [searchLoading, setSearchLoading] = useState(false);
  const [linkedinEnriching, setLinkedinEnriching] = useState(false);
  const [exportLoading, setExportLoading] = useState(false);
  const [searchError, setSearchError] = useState(null);
  const searchRunIdRef = useRef(0);
  const isMountedRef = useRef(true);
  const [jobsList, setJobsList] = useState(() =>
    Array.isArray(initialSavedResult?.jobs) ? initialSavedResult.jobs : [],
  );
  const [hasSearched, setHasSearched] = useState(() =>
    Boolean(initialSavedResult && Array.isArray(initialSavedResult.jobs)),
  );
  const [lastSearchedKeywords, setLastSearchedKeywords] = useState(() =>
    typeof initialSavedResult?.keywords === 'string'
      ? initialSavedResult.keywords
      : '',
  );
  const [lastSearchedCompany, setLastSearchedCompany] = useState(() =>
    typeof initialSavedResult?.companyFilter === 'string'
      ? initialSavedResult.companyFilter
      : '',
  );
  const [lastSourceLabel, setLastSourceLabel] = useState(() =>
    typeof initialSavedResult?.sourceLabel === 'string'
      ? initialSavedResult.sourceLabel
      : '',
  );

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      searchRunIdRef.current += 1;
    };
  }, []);

  useEffect(() => {
    if (!openPortalMenu) {
      return undefined;
    }
    const handlePointerDown = (event) => {
      if (
        portalMenuRef.current &&
        !portalMenuRef.current.contains(event.target)
      ) {
        setOpenPortalMenu(false);
      }
    };
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        setOpenPortalMenu(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [openPortalMenu]);

  const handleSelectExperienceTrack = (nextTrackId) => {
    setExperienceTrack(nextTrackId);
    if (!userPickedMinScore) {
      setMinScore(nextTrackId === 'fresher' ? 50 : 60);
    }
  };

  const applyProviderDiscovery = useCallback(
    (data, shouldAutoSelect) => {
      const list = Array.isArray(data?.providers) ? data.providers : [];
      const hasBroad = list.some(
        (item) =>
          item &&
          BROAD_PROVIDER_IDS.has(String(item.id || '')) &&
          item.configured === true,
      );
      const serpConfigured = list.some(
        (item) =>
          item &&
          String(item.id || '') === 'serpapi_google_jobs' &&
          item.configured === true,
      );
      const apifyConfigured = list.some(
        (item) =>
          item &&
          String(item.id || '') === 'apify_linkedin' &&
          item.configured === true,
      );
      const nextState = {
        checked: true,
        hasBroadKey: hasBroad,
        defaultProvider: String(data?.default_provider || 'career_engine'),
        serpConfigured,
        apifyConfigured,
      };
      setProviderState(nextState);
      if (shouldAutoSelect) {
        if (serpConfigured && apifyConfigured) {
          setSourceSelection('all_portals');
        } else if (serpConfigured) {
          setSourceSelection('google_jobs');
        } else if (apifyConfigured) {
          setSourceSelection('apify_linkedin');
        } else if (hasBroad) {
          setSourceSelection('google_jobs');
        }
      }
      return nextState;
    },
    [],
  );

  const checkBroadProviders = useCallback(async () => {
    try {
      const data = await listPhaseBMatchProviders({
        baseUrl: gatewayUrl,
        authToken: effectiveToken,
      });
      return applyProviderDiscovery(data, false);
    } catch {
      const fallback = {
        checked: true,
        hasBroadKey: false,
        defaultProvider: 'career_engine',
        serpConfigured: false,
        apifyConfigured: false,
      };
      setProviderState((prev) => ({ ...prev, checked: true }));
      return fallback;
    }
  }, [gatewayUrl, effectiveToken, applyProviderDiscovery]);

  useEffect(() => {
    let active = true;
    listPhaseBMatchProviders({
      baseUrl: gatewayUrl,
      authToken: effectiveToken,
    })
      .then((data) => {
        if (!active) return;
        applyProviderDiscovery(data, !userPickedSource);
      })
      .catch(() => {
        if (!active) return;
        setProviderState((prev) => ({ ...prev, checked: true }));
      });

    return () => {
      active = false;
    };
  }, [gatewayUrl, effectiveToken, userPickedSource, applyProviderDiscovery]);

  const selectedPack = useMemo(
    () =>
      INDIA_ATS_PACKS.find((pack) => pack.id === selectedPackId) ||
      INDIA_ATS_PACKS[0],
    [selectedPackId],
  );

  const selectedCityObj = useMemo(
    () =>
      INDIA_CITY_OPTIONS.find((city) => city.id === selectedCity) ||
      INDIA_CITY_OPTIONS[0],
    [selectedCity],
  );

  const platformLinks = useMemo(
    () =>
      buildIndianPlatformLinks({
        experienceLevel: experienceTrack,
        keywords: roleKeywords,
        city: selectedCity,
      }),
    [experienceTrack, roleKeywords, selectedCity],
  );

  const companyScopedJobsList = useMemo(() => {
    const trimmedComp = companyFilter.trim();
    if (!trimmedComp || sourceSelection === 'custom_url') {
      return jobsList;
    }
    return jobsList.filter((job) =>
      matchesCompanyFilterClient(job.company, trimmedComp),
    );
  }, [jobsList, companyFilter, sourceSelection]);

  const portalFilterOptions = useMemo(() => {
    const counts = new Map();
    for (const job of companyScopedJobsList) {
      const cat = job.portalCategory || resolvePortalCategory(job);
      counts.set(cat, (counts.get(cat) || 0) + 1);
    }
    const ordered = [];
    for (const label of PORTAL_DISPLAY_ORDER) {
      const count = counts.get(label) || 0;
      if (count > 0) {
        ordered.push({ id: label, label, count });
        counts.delete(label);
      }
    }
    for (const [label, count] of counts.entries()) {
      if (count > 0) {
        ordered.push({ id: label, label, count });
      }
    }
    return ordered;
  }, [companyScopedJobsList]);

  const activePortalFilter = useMemo(() => {
    if (portalFilter === 'all') {
      return 'all';
    }
    return portalFilterOptions.some((opt) => opt.id === portalFilter)
      ? portalFilter
      : 'all';
  }, [portalFilter, portalFilterOptions]);

  const filteredJobsList = useMemo(() => {
    if (activePortalFilter === 'all') {
      return companyScopedJobsList;
    }
    return companyScopedJobsList.filter(
      (job) =>
        (job.portalCategory || resolvePortalCategory(job)) ===
        activePortalFilter,
    );
  }, [companyScopedJobsList, activePortalFilter]);

  const handleUseResumeSkills = () => {
    const sourceText = hasVaultResume
      ? vaultCvText
      : vaultCvText || fallbackResumeText;
    const hints = extractResumeKeywordHints(sourceText, vaultFacts);
    if (hints.length > 0) {
      setRoleKeywords(hints.slice(0, 2).join(', '));
      showToast(
        'success',
        hasVaultResume
          ? `Filled role from ${vaultSourceLabel || 'your resume'}.`
          : 'Filled role from active resume.',
      );
      return;
    }
    setRoleKeywords('Software Engineer');
  };

  const isSourceMissingKey = (mode, pState) => {
    if (!pState.checked) return false;
    if (mode === 'google_jobs') {
      return !pState.serpConfigured && !pState.hasBroadKey;
    }
    if (mode === 'apify_linkedin') {
      return !pState.apifyConfigured;
    }
    return false;
  };

  const resolveBroadBackendProvider = (mode, pState) => {
    if (mode === 'all_portals') {
      return 'all_portals';
    }
    if (mode === 'apify_linkedin') {
      return 'apify_linkedin';
    }
    return pState.serpConfigured ? 'serpapi_google_jobs' : 'auto';
  };

  const runSearch = async ({
    modeOverride = undefined,
    keywordsOverride = undefined,
    companyOverride = undefined,
    silentToast = false,
  } = {}) => {
    const activeMode = modeOverride || sourceSelection;
    const activeKeywordsRaw =
      keywordsOverride !== undefined ? keywordsOverride : roleKeywords;
    const activeCompanyRaw =
      companyOverride !== undefined ? companyOverride : companyFilter;
    const trimmedCompany =
      activeMode === 'custom_url' ? '' : String(activeCompanyRaw || '').trim();
    const selectedLimit = Math.min(
      100,
      Math.max(1, Number(maxResults) || 50),
    );
    const parsedTerms = String(activeKeywordsRaw || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    const isBroadMode =
      activeMode === 'all_portals' ||
      activeMode === 'google_jobs' ||
      activeMode === 'apify_linkedin';
    let currentProviders = providerState;

    if (isBroadMode) {
      if (!currentProviders.checked) {
        currentProviders = await checkBroadProviders();
      }
      if (isSourceMissingKey(activeMode, currentProviders)) {
        return null;
      }
    }

    searchRunIdRef.current += 1;
    const runId = searchRunIdRef.current;
    setLinkedinEnriching(false);
    setSearchLoading(true);
    setSearchError(null);

    try {
      const isFresher = experienceTrack === 'fresher';
      const activeExp =
        EXPERIENCE_LEVELS.find((lvl) => lvl.id === experienceTrack) ||
        EXPERIENCE_LEVELS[0];

      if (isBroadMode) {
        const titles =
          parsedTerms.length > 0
            ? [parsedTerms[0]]
            : [isFresher ? 'Software Engineer Intern' : 'Software Engineer'];
        const extraKeywords = parsedTerms.slice(1);
        const broadCriteria = {
          titles,
          keywords: extraKeywords,
          location: selectedCityObj.searchCityLabel,
          country_code: 'in',
          work_arrangement: selectedCity === 'remote' ? 'remote' : 'any',
          experience_level:
            experienceTrack === 'fresher' ? 'fresher' : 'experienced',
          posted_within_days: 30,
          max_results: selectedLimit,
        };
        if (trimmedCompany) {
          broadCriteria.company_filter = trimmedCompany;
        }

        if (activeMode === 'all_portals') {
          const broadLabel = 'All Portals Combined';
          const stage1Promise = searchPhaseBJobsBroad(
            {
              provider: 'fast_portals',
              criteria: broadCriteria,
            },
            { baseUrl: gatewayUrl, authToken: effectiveToken },
          );
          const stage2OutcomePromise = currentProviders.apifyConfigured
            ? searchPhaseBJobsBroad(
                {
                  provider: 'apify_linkedin',
                  criteria: broadCriteria,
                },
                { baseUrl: gatewayUrl, authToken: effectiveToken },
              )
                .then((data) => ({ ok: true, data }))
                .catch(() => ({ ok: false, data: null }))
            : null;

          const stage1Res = await stage1Promise;
          if (!isMountedRef.current || searchRunIdRef.current !== runId) {
            return null;
          }

          const rawStage1 = Array.isArray(stage1Res?.jobs)
            ? stage1Res.jobs
            : [];
          const normalizedStage1All = rawStage1.map((j) =>
            normalizeDisplayJob(j),
          );
          const stage1Jobs = trimmedCompany
            ? normalizedStage1All.filter((j) =>
                matchesCompanyFilterClient(j.company, trimmedCompany),
              )
            : normalizedStage1All;

          setJobsList(stage1Jobs);
          setPortalFilter('all');
          setHasSearched(true);
          setLastSearchedKeywords(activeKeywordsRaw);
          setLastSearchedCompany(trimmedCompany);
          setLastSourceLabel(broadLabel);
          if (typeof onBroadResultChange === 'function') {
            onBroadResultChange({
              jobs: stage1Jobs,
              keywords: activeKeywordsRaw,
              companyFilter: trimmedCompany,
              sourceLabel: broadLabel,
            });
          }
          if (stage2OutcomePromise) {
            setLinkedinEnriching(true);
          }
          setSearchLoading(false);
          if (!silentToast) {
            showToast(
              'success',
              `Found ${stage1Jobs.length} open role${stage1Jobs.length === 1 ? '' : 's'} via ${broadLabel}.`,
            );
          }

          if (stage2OutcomePromise) {
            void (async () => {
              const outcome = await stage2OutcomePromise;
              if (!isMountedRef.current || searchRunIdRef.current !== runId) {
                return;
              }
              setLinkedinEnriching(false);
              if (!outcome.ok || !outcome.data) {
                return;
              }
              const rawLinkedIn = Array.isArray(outcome.data?.jobs)
                ? outcome.data.jobs
                : [];
              const normalizedLinkedInAll = rawLinkedIn.map((j) =>
                normalizeDisplayJob(j),
              );
              const normalizedLinkedIn = trimmedCompany
                ? normalizedLinkedInAll.filter((j) =>
                    matchesCompanyFilterClient(j.company, trimmedCompany),
                  )
                : normalizedLinkedInAll;
              if (normalizedLinkedIn.length === 0) {
                return;
              }
              const mergedJobs = mergeUniqueDisplayJobs(
                stage1Jobs,
                normalizedLinkedIn,
                100,
              );
              const addedCount = mergedJobs.length - stage1Jobs.length;
              if (addedCount <= 0) {
                return;
              }
              setJobsList(mergedJobs);
              if (typeof onBroadResultChange === 'function') {
                onBroadResultChange({
                  jobs: mergedJobs,
                  keywords: activeKeywordsRaw,
                  companyFilter: trimmedCompany,
                  sourceLabel: broadLabel,
                });
              }
              if (!silentToast) {
                showToast(
                  'success',
                  `Added ${addedCount} direct LinkedIn role${addedCount === 1 ? '' : 's'}.`,
                );
              }
            })();
          }

          return stage1Jobs;
        }

        const backendProvider = resolveBroadBackendProvider(
          activeMode,
          currentProviders,
        );
        const res = await searchPhaseBJobsBroad(
          {
            provider: backendProvider,
            criteria: broadCriteria,
          },
          { baseUrl: gatewayUrl, authToken: effectiveToken },
        );
        if (!isMountedRef.current || searchRunIdRef.current !== runId) {
          return null;
        }

        const rawJobs = Array.isArray(res?.jobs) ? res.jobs : [];
        const normalizedAll = rawJobs.map((j) => normalizeDisplayJob(j));
        const normalized = trimmedCompany
          ? normalizedAll.filter((j) =>
              matchesCompanyFilterClient(j.company, trimmedCompany),
            )
          : normalizedAll;
        const broadLabel =
          activeMode === 'apify_linkedin'
            ? 'LinkedIn Direct'
            : 'All India (Google Jobs)';
        setJobsList(normalized);
        setPortalFilter('all');
        setHasSearched(true);
        setLastSearchedKeywords(activeKeywordsRaw);
        setLastSearchedCompany(trimmedCompany);
        setLastSourceLabel(broadLabel);
        if (typeof onBroadResultChange === 'function') {
          onBroadResultChange({
            jobs: normalized,
            keywords: activeKeywordsRaw,
            companyFilter: trimmedCompany,
            sourceLabel: broadLabel,
          });
        }
        if (!silentToast) {
          showToast(
            'success',
            `Found ${normalized.length} open role${normalized.length === 1 ? '' : 's'} via ${broadLabel}.`,
          );
        }
        return normalized;
      }

      // Direct company boards ('top_companies' or 'custom_url')
      let trackedCompanies = [];
      let label = '';

      if (activeMode === 'top_companies') {
        const baseCompanies = selectedPack.companies.map((c) => ({ ...c }));
        if (trimmedCompany) {
          const allKnownBoards = VERIFIED_INDIA_SINGLE_PRESETS.map((preset) => ({
            name: preset.company,
            careers_url: preset.url,
            provider: preset.provider,
            enabled: true,
          }));
          const matchedKnown = allKnownBoards.filter((c) =>
            matchesCompanyFilterClient(c.name, trimmedCompany),
          );
          trackedCompanies =
            matchedKnown.length > 0 ? matchedKnown : baseCompanies;
          label =
            matchedKnown.length > 0
              ? matchedKnown.map((c) => c.name).join(', ')
              : selectedPack.title;
        } else {
          trackedCompanies = baseCompanies;
          label = selectedPack.title;
        }
      } else {
        const trimmedUrl = customUrl.trim();
        const entry = {
          name: customCompany.trim() || 'Company',
          careers_url: trimmedUrl,
          enabled: true,
        };
        if (customProvider && customProvider !== 'auto') {
          entry.provider = customProvider;
        }
        trackedCompanies = [entry];
        label = entry.name;
      }

      const portalsConfig = {
        tracked_companies: trackedCompanies,
        job_boards: [],
      };

      if (parsedTerms.length > 0 || isFresher) {
        const positiveTerms = [...parsedTerms];
        if (
          isFresher &&
          positiveTerms.length > 0 &&
          !positiveTerms.some((t) => /\bintern|\bgraduate/i.test(t))
        ) {
          positiveTerms.push('Intern', 'Graduate');
        }
        portalsConfig.title_filter = {
          positive: positiveTerms,
          negative: activeExp.negativeKeywords,
        };
      }

      const locationFilter = buildLocationFilterForCity(selectedCity);
      if (locationFilter) {
        portalsConfig.location_filter = locationFilter;
      }

      const scanOptions = {
        run_repost_detector: true,
      };
      if (selectedCity !== 'all_india') {
        scanOptions.since_days = 60;
      }

      const res = await scanPhaseBJobs(
        {
          portals_config: portalsConfig,
          prior_scan_history: [],
          options: scanOptions,
        },
        { baseUrl: gatewayUrl, authToken: effectiveToken },
      );
      if (!isMountedRef.current || searchRunIdRef.current !== runId) {
        return null;
      }

      const rawJobs = Array.isArray(res?.jobs) ? res.jobs : [];
      const fallbackComp =
        activeMode === 'custom_url'
          ? customCompany.trim() || 'Company'
          : 'Company';
      const normalizedAll = rawJobs.map((j) =>
        normalizeDisplayJob(j, fallbackComp),
      );
      const normalized = (
        trimmedCompany
          ? normalizedAll.filter((j) =>
              matchesCompanyFilterClient(j.company, trimmedCompany),
            )
          : normalizedAll
      ).slice(0, selectedLimit);
      setJobsList(normalized);
      setPortalFilter('all');
      setHasSearched(true);
      setLastSearchedKeywords(activeKeywordsRaw);
      setLastSearchedCompany(trimmedCompany);
      setLastSourceLabel(label);
      if (typeof onScanResultChange === 'function') {
        onScanResultChange({
          jobs: normalized,
          keywords: activeKeywordsRaw,
          companyFilter: trimmedCompany,
          sourceLabel: label,
        });
      }
      if (!silentToast) {
        showToast(
          'success',
          `Found ${normalized.length} open role${normalized.length === 1 ? '' : 's'} at ${label}.`,
        );
      }
      return normalized;
    } catch (err) {
      if (isMountedRef.current && searchRunIdRef.current === runId) {
        setLinkedinEnriching(false);
        setSearchError(formatFriendlyError(err));
      }
      return null;
    } finally {
      if (isMountedRef.current && searchRunIdRef.current === runId) {
        setSearchLoading(false);
      }
    }
  };

  const handleFormSubmit = async (event) => {
    event.preventDefault();
    await runSearch();
  };

  const handleSearchTopIndiaInstead = async () => {
    setUserPickedSource(true);
    setSourceSelection('top_companies');
    setSearchError(null);
    await runSearch({ modeOverride: 'top_companies' });
  };

  const handleShowAllRolesInCity = async () => {
    setRoleKeywords('');
    await runSearch({ keywordsOverride: '' });
  };

  const activeDraftDocId =
    hasVaultResume && typeof vaultDocumentId === 'string'
      ? vaultDocumentId.trim()
      : '';
  const activeDraftResumeText = (
    (hasVaultResume ? vaultCvText : '') ||
    vaultCvText ||
    fallbackResumeText ||
    ''
  ).trim();

  const resolvedCandidateName = useMemo(() => {
    if (!Array.isArray(vaultFacts) || vaultFacts.length === 0) {
      return '';
    }
    const nameKeys = new Set([
      'full_name',
      'candidate_name',
      'legal_name',
      'name',
    ]);
    const hit = vaultFacts.find(
      (f) =>
        nameKeys.has(String(f?.fact_key || '').toLowerCase()) &&
        typeof f?.fact_value === 'string' &&
        f.fact_value.trim().length > 0,
    );
    return hit ? hit.fact_value.trim() : '';
  }, [vaultFacts]);

  const handleLinkedInImportSuccess = useCallback(
    (importResponse) => {
      const rawImported = Array.isArray(importResponse?.jobs)
        ? importResponse.jobs
        : [];
      const normalizedImported = rawImported.map((item) =>
        normalizeDisplayJob(item),
      );
      setJobsList(normalizedImported);
      setPortalFilter('all');
      setHasSearched(true);
      setLastSearchedKeywords('');
      setLastSearchedCompany('');
      setLastSourceLabel('LinkedIn Import');
      setSearchError(null);

      if (typeof onBroadResultChange === 'function') {
        onBroadResultChange({
          jobs: normalizedImported,
          keywords: '',
          companyFilter: '',
          sourceLabel: 'LinkedIn Import',
        });
      }

      if (typeof showToast === 'function') {
        showToast(
          'success',
          `Imported ${normalizedImported.length} LinkedIn role${normalizedImported.length === 1 ? '' : 's'}.`,
        );
      }
    },
    [onBroadResultChange, showToast],
  );

  const handleDownloadExcel = async () => {
    if (exportLoading || searchLoading) {
      return;
    }

    const activeDocId =
      hasVaultResume && typeof vaultDocumentId === 'string'
        ? vaultDocumentId.trim()
        : '';
    const activeResumeText = (
      (hasVaultResume ? vaultCvText : '') ||
      vaultCvText ||
      fallbackResumeText ||
      ''
    ).trim();

    if (!activeDocId && !activeResumeText) {
      showToast(
        'error',
        'Upload your resume in Document Vault first to download ranked job matches.',
      );
      return;
    }

    setExportLoading(true);
    setSearchError(null);

    try {
      const trimmedCompany =
        sourceSelection === 'custom_url' ? '' : companyFilter.trim();
      let jobsToExport = filteredJobsList;

      if (
        jobsList.length === 0 ||
        (jobsToExport.length === 0 && trimmedCompany !== lastSearchedCompany)
      ) {
        const effectiveExportMode = isSourceMissingKey(
          sourceSelection,
          providerState,
        )
          ? 'top_companies'
          : sourceSelection;
        if (effectiveExportMode !== sourceSelection) {
          setSourceSelection('top_companies');
        }
        const fetched = await runSearch({
          modeOverride: effectiveExportMode,
          silentToast: true,
        });
        jobsToExport = Array.isArray(fetched) ? fetched : [];
      }

      if (jobsToExport.length === 0) {
        showToast(
          'error',
          'No matching roles found yet. Try All India or clear keywords, then export again.',
        );
        return;
      }

      const exportTerms = String(roleKeywords || '')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      const exportTitles =
        exportTerms.length > 0
          ? [exportTerms[0]]
          : [
              experienceTrack === 'fresher'
                ? 'Software Engineer Intern'
                : 'Software Engineer',
            ];
      const exportKeywords = exportTerms.slice(1);
      const defaultMinScore = experienceTrack === 'fresher' ? 50 : 60;
      const selectedLimit = Math.min(
        100,
        Math.max(1, Number(maxResults) || 50),
      );
      const exportMaxResults = Math.min(
        100,
        Math.max(selectedLimit, jobsToExport.length),
      );
      const isBroadMode =
        sourceSelection === 'all_portals' ||
        sourceSelection === 'google_jobs' ||
        sourceSelection === 'apify_linkedin';

      const exportCriteria = {
        titles: exportTitles,
        keywords: exportKeywords,
        location: selectedCityObj.searchCityLabel,
        country_code: 'in',
        work_arrangement: selectedCity === 'remote' ? 'remote' : 'any',
        experience_level:
          experienceTrack === 'fresher' ? 'fresher' : 'experienced',
        posted_within_days: 30,
        max_results: exportMaxResults,
      };
      if (trimmedCompany) {
        exportCriteria.company_filter = trimmedCompany;
      }
      if (activePortalFilter !== 'all') {
        exportCriteria.portal_preference = activePortalFilter.toLowerCase();
      }

      const payload = {
        provider: isBroadMode
          ? resolveBroadBackendProvider(sourceSelection, providerState)
          : 'career_engine',
        criteria: exportCriteria,
        prefetched_jobs: jobsToExport.map((job) => ({
          title: job.title,
          company: job.company,
          location: job.location,
          url: job.url,
          job_url: job.job_url || job.url,
          application_url: job.application_url || job.url,
          description: job.description || null,
          salary: job.salary || null,
          posted_at: job.posted_at || null,
          workplace_type: job.workplace_type || null,
          provider: job.source_provider || job.provider || 'career_engine',
          source_metadata:
            job.source_metadata && typeof job.source_metadata === 'object'
              ? job.source_metadata
              : job.portalCategory
                ? { via: job.portalCategory }
                : {},
        })),
        preferences: {
          work_arrangement: selectedCity === 'remote' ? 'remote' : 'any',
          seniority_level:
            experienceTrack === 'fresher'
              ? 'Fresher / Intern / Entry-Level'
              : 'Experienced',
        },
        min_score: Number(minScore) || defaultMinScore,
      };
      if (activeResumeText) {
        payload.resume_text = activeResumeText;
      }
      if (activeDocId) {
        payload.document_id = activeDocId;
      }

      const blob = await exportPhaseBMatchesXlsx(payload, {
        baseUrl: gatewayUrl,
        authToken: effectiveToken,
      });

      const downloadUrl = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = downloadUrl;
      anchor.download = 'HireLoop_Job_Matches.xlsx';
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(downloadUrl);

      showToast(
        'success',
        `Downloaded HireLoop_Job_Matches.xlsx (${jobsToExport.length} roles ranked).`,
      );
    } catch (err) {
      const formatted = formatFriendlyError(err);
      setSearchError(formatted);
      showToast('error', formatted.title);
    } finally {
      setExportLoading(false);
    }
  };

  const showMissingKeyNotice = isSourceMissingKey(
    sourceSelection,
    providerState,
  );

  const showBroadenCityButton =
    hasSearched &&
    !searchLoading &&
    jobsList.length < 3 &&
    lastSearchedKeywords.trim().length > 0;

  return (
    <div className="space-y-3.5">
      {/* 1. Single Compact Search Bar Card */}
      <div className="hl-portal-surface p-5 sm:p-7">
        <form onSubmit={handleFormSubmit} className="space-y-3.5">
          {/* Top Row: Role + City + Experience + Search Jobs */}
          <div className="flex flex-col gap-3 lg:flex-row lg:items-end">
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="find-jobs-role-input"
                  className="hl-eyebrow block"
                >
                  Role or skill
                </label>
                <button
                  type="button"
                  onClick={handleUseResumeSkills}
                  className="hl-press inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-md px-1.5 py-0.5 font-mono text-[11.5px] text-[#D9FE9A] hover:bg-[#f4efe2]/[0.07]"
                >
                  <Sparkles className="h-3 w-3" aria-hidden="true" />
                  <span>Use resume skills</span>
                </button>
              </div>
              <input
                id="find-jobs-role-input"
                type="text"
                value={roleKeywords}
                onChange={(e) => setRoleKeywords(e.target.value)}
                placeholder="e.g., Software Engineer or Python Developer"
                className="hl-input-well mt-1.5 w-full px-3.5 py-2.5 text-[13.5px]"
              />
            </div>

            {sourceSelection !== 'custom_url' && (
              <label className="block lg:w-[215px]">
                <span className="hl-eyebrow block">Company (optional)</span>
                <input
                  type="text"
                  aria-label="Company (optional)"
                  value={companyFilter}
                  onChange={(e) => setCompanyFilter(e.target.value)}
                  placeholder="Any company or e.g. Razorpay, Google"
                  className="hl-input-well mt-1.5 w-full px-3.5 py-2.5 text-[13.5px]"
                />
              </label>
            )}

            <label className="block lg:w-[165px]">
              <span className="hl-eyebrow block">City</span>
              <select
                aria-label="City"
                value={selectedCity}
                onChange={(e) => setSelectedCity(e.target.value)}
                className="hl-input-well mt-1.5 w-full cursor-pointer px-3.5 py-2.5 text-[13.5px]"
              >
                {INDIA_CITY_OPTIONS.map((city) => (
                  <option key={city.id} value={city.id}>
                    {city.label}
                  </option>
                ))}
              </select>
            </label>

            <div>
              <span className="hl-eyebrow block">Experience</span>
              <div
                role="group"
                aria-label="Experience level"
                className="hl-segmented-track mt-1.5 inline-flex w-full rounded-[14px] p-1 lg:w-auto"
              >
                {EXPERIENCE_LEVELS.map((lvl) => {
                  const active = experienceTrack === lvl.id;
                  return (
                    <button
                      key={lvl.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => handleSelectExperienceTrack(lvl.id)}
                      className={`hl-press flex-1 cursor-pointer rounded-[10px] px-3 py-1.5 font-mono text-[12px] whitespace-nowrap lg:flex-initial ${
                        active
                          ? 'hl-seg-on'
                          : 'text-[#f4efe2]/68 hover:text-[#f4efe2]'
                      }`}
                    >
                      {lvl.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <button
              type="submit"
              disabled={searchLoading}
              className="hl-btn-blue cursor-pointer px-6 py-3 whitespace-nowrap"
            >
              <Search className="h-4 w-4" aria-hidden="true" />
              <span>{searchLoading ? 'Searching...' : 'Search Jobs'}</span>
            </button>
          </div>

          {/* Second Row: Single Slim Toolbar (Source Dropdown + Open Portal Menu) */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-[#f4efe2]/10 pt-3">
            <div className="flex max-w-full flex-wrap items-center gap-2.5">
              <label className="inline-flex max-w-full items-center gap-2 font-mono text-[12px] text-[#f4efe2]/75">
                <span className="shrink-0 text-[#7FB59A]">Source</span>
                <select
                  aria-label="Job search source"
                  value={sourceSelection}
                  onChange={(e) => {
                    setUserPickedSource(true);
                    setSourceSelection(e.target.value);
                    setSearchError(null);
                  }}
                  className="hl-input-well max-w-full cursor-pointer truncate px-3 py-1.5 font-mono text-[12px] text-[#f4efe2]"
                >
                  <option value="all_portals">All Portals Combined</option>
                  <option value="google_jobs">All India (Google Jobs)</option>
                  <option value="apify_linkedin">
                    LinkedIn Direct (Apify)
                  </option>
                  <option value="top_companies">Top Company Pages</option>
                  <option value="custom_url">Custom Company URL</option>
                </select>
              </label>

              <label className="inline-flex items-center gap-2 font-mono text-[12px] text-[#f4efe2]/75">
                <span className="shrink-0 text-[#7FB59A]">Max Jobs</span>
                <select
                  aria-label="Max Jobs"
                  value={maxResults}
                  onChange={(e) => setMaxResults(Number(e.target.value))}
                  className="hl-input-well hl-tabular cursor-pointer px-3 py-1.5 font-mono text-[12px] text-[#f4efe2]"
                >
                  {MAX_JOBS_OPTIONS.map((limitOpt) => (
                    <option key={limitOpt} value={limitOpt}>
                      {limitOpt}
                    </option>
                  ))}
                </select>
              </label>

              {sourceSelection === 'top_companies' && (
                <label className="inline-flex max-w-full items-center gap-1.5 font-mono text-[12px] text-[#f4efe2]/75">
                  <span className="sr-only">Company group</span>
                  <select
                    aria-label="Company group"
                    value={selectedPack.id}
                    onChange={(e) => setSelectedPackId(e.target.value)}
                    className="hl-input-well max-w-full cursor-pointer truncate px-3 py-1.5 font-mono text-[12px]"
                  >
                    {INDIA_ATS_PACKS.map((pack) => (
                      <option key={pack.id} value={pack.id}>
                        {pack.title}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </div>

            {/* Open Portal Popover Button */}
            <div ref={portalMenuRef} className="relative">
              <button
                type="button"
                aria-haspopup="menu"
                aria-expanded={openPortalMenu}
                onClick={() => setOpenPortalMenu((prev) => !prev)}
                className="hl-btn-subtle cursor-pointer px-3.5 py-1.5 text-[12px]"
              >
                <span>Open Portal</span>
                <ChevronDown
                  className={`h-3.5 w-3.5 transition-transform duration-150 ease-out ${
                    openPortalMenu ? 'rotate-180' : ''
                  }`}
                  aria-hidden="true"
                />
              </button>

              {openPortalMenu && (
                <div
                  role="menu"
                  aria-label="Open external job portal"
                  className="hl-popover-menu absolute right-0 z-30 mt-2 w-64 rounded-[18px] p-1.5"
                >
                  {platformLinks.map((item) => (
                    <a
                      key={item.id}
                      role="menuitem"
                      href={item.url}
                      target="_blank"
                      rel="noreferrer"
                      onClick={() => setOpenPortalMenu(false)}
                      className="hl-press flex items-center justify-between rounded-[12px] px-3 py-2 font-mono text-[12px] text-[#f4efe2]/90 hover:bg-[#f4efe2]/[0.07] hover:text-[#D9FE9A]"
                    >
                      <span>{item.platform}</span>
                      <ExternalLink
                        className="h-3 w-3 shrink-0 text-[#7FB59A]"
                        aria-hidden="true"
                      />
                    </a>
                  ))}
                  <div className="my-1 border-t border-[#f4efe2]/12" />
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setOpenPortalMenu(false);
                      setImportModalOpen(true);
                    }}
                    className="hl-press flex w-full cursor-pointer items-center justify-between rounded-[12px] px-3 py-2 text-left font-mono text-[12px] text-[#f4efe2] hover:bg-[#f4efe2]/[0.07]"
                  >
                    <span>Import LinkedIn JSON / CSV</span>
                    <UploadCloud
                      className="h-3.5 w-3.5 shrink-0 text-[#D9FE9A]"
                      aria-hidden="true"
                    />
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setOpenPortalMenu(false);
                      onJumpToPasteJd();
                    }}
                    className="hl-press flex w-full cursor-pointer items-center justify-between rounded-[12px] px-3 py-2 text-left font-mono text-[12px] text-[#D9FE9A] hover:bg-[#f4efe2]/[0.07]"
                  >
                    <span>Paste LinkedIn JD -&gt; Job Fit</span>
                    <ArrowRight
                      className="h-3 w-3 shrink-0"
                      aria-hidden="true"
                    />
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Calm Inline Status When LinkedIn Direct (Apify) Is Searching */}
          {sourceSelection === 'apify_linkedin' && searchLoading && (
            <div
              role="status"
              aria-live="polite"
              className="hl-panel-fade flex items-center gap-2.5 rounded-[16px] border border-[#7FB59A]/35 bg-[#f4efe2]/[0.05] px-4 py-2.5 font-mono text-[12.5px] text-[#f4efe2]"
            >
              <Loader2
                className="h-3.5 w-3.5 shrink-0 animate-spin text-[#D9FE9A]"
                aria-hidden="true"
              />
              <span>Fetching live LinkedIn jobs (usually 30-75s)...</span>
            </div>
          )}

          {/* Calm 1-Line Note When Selected Broad Source Key Is Not Configured */}
          {showMissingKeyNotice && (
            <div className="hl-panel-fade flex flex-wrap items-center justify-between gap-3 rounded-[16px] border border-[#7FB59A]/30 bg-[#f4efe2]/[0.05] px-4 py-2.5 font-mono text-[12px] text-[#f4efe2]">
              <span className="min-w-0 [overflow-wrap:anywhere]">
                {sourceSelection === 'apify_linkedin' ? (
                  <>
                    Add <code>APIFY_TOKEN</code> in <code>.env</code> for direct
                    LinkedIn results.
                  </>
                ) : (
                  <>
                    Add <code>SERPAPI_API_KEY</code> in <code>.env</code> for
                    live Google Jobs results across India.
                  </>
                )}
              </span>
              <button
                type="button"
                onClick={handleSearchTopIndiaInstead}
                className="hl-btn-ghost cursor-pointer px-3.5 py-1 text-[11.5px]"
              >
                Use Top Company Pages
              </button>
            </div>
          )}

          {/* Custom Company URL Inputs (Expanded ONLY when selected) */}
          {sourceSelection === 'custom_url' && (
            <div className="hl-portal-well hl-panel-fade space-y-3 p-4">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="font-mono text-[11px] text-[#7FB59A] uppercase">
                  Quick pick:
                </span>
                {[
                  ...VERIFIED_INDIA_SINGLE_PRESETS.slice(0, 6),
                  ...GLOBAL_CUSTOM_PRESETS.filter((p) => p.company !== 'Stripe'),
                ].map((preset) => (
                  <button
                    key={`${preset.company}-${preset.url}`}
                    type="button"
                    onClick={() => {
                      setCustomCompany(preset.company);
                      setCustomUrl(preset.url);
                      setCustomProvider(preset.provider);
                    }}
                    className="hl-press cursor-pointer rounded-full border border-[#f4efe2]/15 bg-[#f4efe2]/[0.04] px-2.5 py-0.5 font-mono text-[11px] text-[#f4efe2]/80 hover:border-[#f4efe2]/30 hover:text-[#D9FE9A]"
                  >
                    {preset.company}
                  </button>
                ))}
              </div>

              <div className="grid gap-3 md:grid-cols-3">
                <label className="block">
                  <span className="hl-eyebrow block">Company Name</span>
                  <input
                    type="text"
                    value={customCompany}
                    onChange={(e) => setCustomCompany(e.target.value)}
                    placeholder="e.g., Razorpay"
                    className="hl-input-well mt-1 w-full px-3.5 py-2 text-[13px]"
                  />
                </label>
                <label className="block md:col-span-2">
                  <span className="hl-eyebrow block">Careers Page URL</span>
                  <input
                    type="url"
                    required={sourceSelection === 'custom_url'}
                    value={customUrl}
                    onChange={(e) => {
                      setCustomUrl(e.target.value);
                      setCustomProvider('auto');
                    }}
                    placeholder="https://boards.greenhouse.io/..."
                    className="hl-input-well mt-1 w-full px-3.5 py-2 font-mono text-[12.5px]"
                  />
                </label>
              </div>
            </div>
          )}
        </form>
      </div>

      {/* 2. Single Slim Results & Export Toolbar (Always Visible Above Job List) */}
      <div className="hl-portal-well flex min-h-[48px] flex-col gap-2.5 px-4 py-2.5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2.5 font-mono text-[12.5px] text-[#f4efe2]/72">
          <span
            className="hl-tabular max-w-full truncate"
            title={
              hasSearched && lastSourceLabel
                ? `${filteredJobsList.length} ${filteredJobsList.length === 1 ? 'job' : 'jobs'} · ${lastSourceLabel}`
                : undefined
            }
          >
            {hasSearched ? (
              <>
                <strong className="font-medium text-[#D9FE9A]">
                  {filteredJobsList.length}
                </strong>{' '}
                {filteredJobsList.length === 1 ? 'job' : 'jobs'}
                {lastSourceLabel ? ` · ${lastSourceLabel}` : ''}
              </>
            ) : (
              'Ready to search'
            )}
          </span>

          <label className="inline-flex max-w-full items-center gap-1.5 font-mono text-[12px]">
            <span className="sr-only">Portal Filter</span>
            <select
              aria-label="Portal Filter"
              value={activePortalFilter}
              disabled={jobsList.length === 0}
              onChange={(e) => setPortalFilter(e.target.value)}
              className="hl-input-well hl-tabular max-w-full cursor-pointer px-3 py-1 font-mono text-[12px]"
            >
              <option value="all">
                All Portals
                {companyScopedJobsList.length > 0
                  ? ` (${companyScopedJobsList.length})`
                  : ''}
              </option>
              {portalFilterOptions.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label} ({opt.count})
                </option>
              ))}
            </select>
          </label>

          {linkedinEnriching && (
            <span
              role="status"
              aria-live="polite"
              className="hl-panel-fade inline-flex max-w-full items-center gap-1.5 rounded-full border border-[#7FB59A]/35 bg-[#f4efe2]/[0.05] px-2.5 py-0.5 font-mono text-[11px] leading-tight text-[#D9FE9A]"
            >
              <Loader2
                className="h-3 w-3 shrink-0 animate-spin text-[#D9FE9A]"
                aria-hidden="true"
              />
              <span className="truncate">
                Loading extra direct LinkedIn roles in background...
              </span>
            </span>
          )}
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <label className="inline-flex items-center gap-1.5 font-mono text-[12px] text-[#f4efe2]/72">
            <span className="sr-only">Minimum match score</span>
            <select
              aria-label="Minimum match score"
              value={minScore}
              onChange={(e) => {
                setUserPickedMinScore(true);
                setMinScore(Number(e.target.value));
              }}
              className="hl-input-well hl-tabular cursor-pointer px-3 py-1 font-mono text-[12px]"
            >
              <option value={50}>Min score: 50+</option>
              <option value={60}>Min score: 60+</option>
              <option value={70}>Min score: 70+</option>
            </select>
          </label>

          <button
            type="button"
            disabled={exportLoading || searchLoading}
            onClick={handleDownloadExcel}
            className="hl-btn-ghost cursor-pointer px-3.5 py-1.5 text-[12px]"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span>
              {exportLoading ? 'Preparing Excel...' : 'Export Excel (.xlsx)'}
            </span>
          </button>
        </div>
      </div>

      {searchError && (
        <div className="hl-panel-fade rounded-[20px] border border-[#e5484d]/45 bg-[#e5484d]/15 px-5 py-3.5 font-mono text-[13px] text-[#fca5a5] [overflow-wrap:anywhere]">
          <p className="font-medium">{searchError.title}</p>
          <p className="mt-0.5">{searchError.message}</p>
        </div>
      )}

      {/* 3. Compact Results List */}
      {hasSearched && (
        <div className="space-y-3">
          {filteredJobsList.length > 0 && (
            <div className="space-y-2.5">
              {filteredJobsList.map((job, idx) => {
                const hasExternalUrl = /^https?:\/\//i.test(job.url);
                return (
                  <div
                    key={job.url || `${job.company}-${job.title}-${idx}`}
                    className="hl-job-row flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <p
                          title={job.title}
                          className="line-clamp-2 font-mono text-[14.5px] leading-[1.35] font-medium text-[#f4efe2] [overflow-wrap:anywhere]"
                        >
                          {job.title}
                        </p>
                        {job.sourceBadge && (
                          <span className="hl-meta-tag uppercase">
                            {job.sourceBadge}
                          </span>
                        )}
                        {job.workplace_type && (
                          <span className="hl-meta-tag hl-meta-tag-blue uppercase">
                            {job.workplace_type}
                          </span>
                        )}
                        {job.salary && (
                          <span className="hl-meta-tag hl-meta-tag-green hl-tabular">
                            {job.salary}
                          </span>
                        )}
                      </div>

                      <p className="mt-1 font-mono text-[12.5px] text-[#f4efe2]/68 [overflow-wrap:anywhere]">
                        <span className="font-medium text-[#f4efe2]">
                          {job.company}
                        </span>{' '}
                        &middot; <span>{job.location}</span>
                      </p>
                    </div>

                    <div className="flex w-full shrink-0 flex-wrap items-center gap-2 border-t border-[#f4efe2]/10 pt-2.5 sm:w-auto sm:justify-end sm:border-t-0 sm:pt-0">
                      {hasExternalUrl && (
                        <a
                          href={job.url}
                          target="_blank"
                          rel="noreferrer"
                          className="hl-btn-subtle px-3.5 py-2 text-[11.5px]"
                        >
                          <span>Open Job</span>
                          <ExternalLink
                            className="h-3 w-3"
                            aria-hidden="true"
                          />
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={() => onCheckFitFromJob(job, job.company)}
                        className="hl-btn-blue cursor-pointer px-4 py-2 text-[11.5px]"
                      >
                        <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Check Fit</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setDraftTargetJob(job)}
                        className="hl-btn-subtle cursor-pointer px-3.5 py-2 text-[11.5px]"
                      >
                        <FileText className="h-3 w-3" aria-hidden="true" />
                        <span>Draft</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onSaveScannedJob(job, {
                            fallbackCompany: job.company,
                            fallbackUrl:
                              sourceSelection === 'custom_url' ? customUrl : '',
                            fallbackProvider:
                              sourceSelection === 'custom_url'
                                ? customProvider
                                : 'auto',
                          })
                        }
                        className="hl-btn-ghost cursor-pointer px-3.5 py-2 text-[11.5px]"
                      >
                        <Bookmark className="h-3 w-3" aria-hidden="true" />
                        <span>Save</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {filteredJobsList.length === 0 && (
            <div className="hl-portal-surface px-5 py-10 text-center">
              <p className="hl-serif text-[20px] text-[#f4efe2]">
                No roles matched this search right now
              </p>
              <p className="mx-auto mt-1 max-w-[460px] font-mono text-[12.5px] text-[#f4efe2]/68">
                Try broadening the city to All India or viewing all open roles
                without keyword filters.
              </p>
            </div>
          )}

          {showBroadenCityButton && (
            <div className="hl-portal-well flex flex-wrap items-center justify-between gap-3 px-5 py-3 font-mono text-[12.5px] text-[#f4efe2]/72">
              <span>
                Want more options in{' '}
                <strong className="font-medium text-[#f4efe2]">
                  {selectedCityObj.label}
                </strong>
                ?
              </span>
              <button
                type="button"
                onClick={handleShowAllRolesInCity}
                className="hl-btn-ghost cursor-pointer px-4 py-1.5 text-[11.5px]"
              >
                Show all open roles in this city
              </button>
            </div>
          )}
        </div>
      )}

      {draftTargetJob && (
        <DraftOutreachModal
          key={`${draftTargetJob.company}-${draftTargetJob.title}-${draftTargetJob.url || ''}`}
          isOpen={Boolean(draftTargetJob)}
          job={draftTargetJob}
          gatewayUrl={gatewayUrl}
          effectiveToken={effectiveToken}
          resumeText={activeDraftResumeText}
          documentId={activeDraftDocId}
          candidateName={resolvedCandidateName}
          resumeSourceLabel={vaultSourceLabel || 'Active Resume'}
          onClose={() => setDraftTargetJob(null)}
          showToast={showToast}
          formatFriendlyError={formatFriendlyError}
        />
      )}

      {importModalOpen && (
        <LinkedInImportModal
          isOpen={importModalOpen}
          gatewayUrl={gatewayUrl}
          effectiveToken={effectiveToken}
          onClose={() => setImportModalOpen(false)}
          onImportSuccess={handleLinkedInImportSuccess}
          showToast={showToast}
          formatFriendlyError={formatFriendlyError}
        />
      )}
    </div>
  );
}
