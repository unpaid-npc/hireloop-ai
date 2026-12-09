import {
  AlertTriangle,
  ArrowRight,
  Download,
  ExternalLink,
  Radar,
  Sparkles,
} from 'lucide-react';
import { useMemo, useState } from 'react';

import {
  exportPhaseBMatchesXlsx,
  scanPhaseBJobs,
} from '../../services/phaseBClient.js';
import {
  DEFAULT_SIMPLE_KEYWORDS,
  GLOBAL_CUSTOM_PRESETS,
  INDIA_CITY_OPTIONS,
  INDIA_COMPANY_GROUPS,
  TRACK_BY_ID,
  buildIndianPlatformLinks,
  buildLocationFilterForCity,
  extractResumeKeywordHints,
} from './indiaDiscoveryConfig.js';

const MIN_SCORE_OPTIONS = ['40', '50', '60', '70'];

function defaultScoreFor(experience) {
  return experience === 'fresher' ? '50' : '60';
}

function isJobInRepostClusters(job, repostClusters) {
  if (!Array.isArray(repostClusters) || repostClusters.length === 0) {
    return false;
  }
  const jobUrl = String(job?.url || job?.canonical_key || '').trim();
  const jobCompany = String(job?.company || '').trim().toLowerCase();
  const jobTitle = String(job?.title || '').trim().toLowerCase();

  return repostClusters.some((cluster) => {
    if (!cluster || typeof cluster !== 'object') return false;
    if (
      Array.isArray(cluster.appearances) &&
      jobUrl &&
      cluster.appearances.some((a) => a?.url === jobUrl)
    ) {
      return true;
    }
    const cCompany = String(cluster.company || '').trim().toLowerCase();
    const cRole = String(cluster.role || '').trim().toLowerCase();
    return Boolean(
      jobCompany && jobTitle && cCompany === jobCompany && cRole === jobTitle,
    );
  });
}

function pillClass(isSelected) {
  return `cursor-pointer rounded-full border px-4 py-2 font-mono text-[12px] transition-colors ${
    isSelected
      ? 'border-[#242424] bg-[#242424] text-[#f6f3f1]'
      : 'border-[#cecac8] bg-[#f6f3f1] text-[#4e4d4d] hover:border-[#242424] hover:text-[#242424]'
  }`;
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
  onCheckFitFromJob,
  onSaveScannedJob,
  onJumpToPasteJd,
  showToast,
  formatFriendlyError,
}) {
  const [experience, setExperience] = useState('fresher'); // 'fresher' | 'experienced'
  const [scanKeywords, setScanKeywords] = useState(DEFAULT_SIMPLE_KEYWORDS);
  const [selectedCity, setSelectedCity] = useState('all_india');
  const [selectedGroupId, setSelectedGroupId] = useState('all_top_india');
  const [minScore, setMinScore] = useState(defaultScoreFor('fresher'));

  const [scanCompany, setScanCompany] = useState('');
  const [scanUrl, setScanUrl] = useState('');
  const [scanProvider, setScanProvider] = useState('auto');

  const [scanLoading, setScanLoading] = useState(false);
  const [exportLoading, setExportLoading] = useState(false);
  const [scanError, setScanError] = useState(null);
  const [scanResult, setScanResult] = useState(null);
  const [lastKeywordsUsed, setLastKeywordsUsed] = useState('');
  const [lastConfiguredBoardsCount, setLastConfiguredBoardsCount] = useState(1);

  const isCustom = selectedGroupId === 'custom_url';
  const selectedGroup = useMemo(
    () =>
      INDIA_COMPANY_GROUPS.find((g) => g.id === selectedGroupId) ||
      INDIA_COMPANY_GROUPS[0],
    [selectedGroupId],
  );
  const activeTrack =
    experience === 'fresher'
      ? TRACK_BY_ID.fresher_india
      : TRACK_BY_ID.tech_pro_india;

  const platformLinks = useMemo(
    () =>
      buildIndianPlatformLinks({
        experienceLevel: experience,
        keywords: scanKeywords,
        city: selectedCity,
      }),
    [experience, scanKeywords, selectedCity],
  );

  const handleSelectExperience = (next) => {
    setExperience(next);
    setMinScore(defaultScoreFor(next));
  };

  const handleUseResumeSkills = () => {
    const hints = hasVaultResume
      ? extractResumeKeywordHints(vaultCvText, vaultFacts)
      : [];
    if (hints.length > 0) {
      setScanKeywords(hints.join(', '));
      showToast(
        'success',
        `Added ${hints.length} skill(s) from ${vaultSourceLabel || 'your resume'}.`,
      );
      return;
    }
    setScanKeywords(DEFAULT_SIMPLE_KEYWORDS);
    showToast(
      'success',
      hasVaultResume
        ? 'Could not find clear skills in your resume — using common software roles.'
        : 'Upload a resume in Document Vault to use your own skills.',
    );
  };

  const runScan = async ({ keywordsOverride } = {}) => {
    const keywordsText =
      keywordsOverride !== undefined ? keywordsOverride : scanKeywords;
    setScanLoading(true);
    setScanError(null);
    try {
      const positive = keywordsText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);

      let trackedCompanies;
      let targetLabel;
      if (isCustom) {
        const companyEntry = {
          name: scanCompany.trim() || 'Company',
          careers_url: scanUrl.trim(),
          enabled: true,
        };
        const provider = scanProvider.trim();
        if (provider && provider !== 'auto') {
          companyEntry.provider = provider;
        }
        trackedCompanies = [companyEntry];
        targetLabel = companyEntry.name;
      } else {
        trackedCompanies = selectedGroup.companies.map((c) => ({ ...c }));
        targetLabel = selectedGroup.label;
      }

      const portalsConfig = {
        tracked_companies: trackedCompanies,
        job_boards: [],
      };
      if (positive.length > 0) {
        portalsConfig.title_filter = {
          positive,
          negative: activeTrack.negativeKeywords,
        };
      }
      const locationFilter = buildLocationFilterForCity(selectedCity);
      if (locationFilter) {
        portalsConfig.location_filter = locationFilter;
      }

      setLastConfiguredBoardsCount(trackedCompanies.length);
      setLastKeywordsUsed(keywordsText.trim());

      const res = await scanPhaseBJobs(
        {
          portals_config: portalsConfig,
          prior_scan_history: [],
          options: { since_days: 30, run_repost_detector: true },
        },
        { baseUrl: gatewayUrl, authToken: effectiveToken },
      );

      setScanResult(res);
      const count = Array.isArray(res?.jobs) ? res.jobs.length : 0;
      showToast('success', `Found ${count} matching role(s) at ${targetLabel}.`);
      return res;
    } catch (err) {
      setScanError(formatFriendlyError(err));
      return null;
    } finally {
      setScanLoading(false);
    }
  };

  const handleFormSubmit = async (event) => {
    event.preventDefault();
    await runScan();
  };

  const handleShowAllRoles = async () => {
    setScanKeywords('');
    await runScan({ keywordsOverride: '' });
  };

  const downloadExcel = async (jobs) => {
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
        'Upload your resume in Document Vault first so jobs can be scored against it.',
      );
      return;
    }

    const fallbackCompany = isCustom ? scanCompany.trim() || 'Company' : 'Company';
    const normalizedJobs = jobs.map((job) => ({
      ...job,
      company: job.company || fallbackCompany,
      url: job.url || job.canonical_key || '',
    }));

    const payload = {
      provider: 'career_engine',
      prefetched_jobs: normalizedJobs,
      min_score: Number(minScore) || Number(defaultScoreFor(experience)),
    };
    if (activeDocId) {
      payload.document_id = activeDocId;
    } else {
      payload.resume_text = activeResumeText;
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
      `Scored ${normalizedJobs.length} role(s) against ${vaultSourceLabel || 'your resume'} and downloaded HireLoop_Job_Matches.xlsx.`,
    );
  };

  const handleExportMatchesXlsx = async () => {
    if (exportLoading || scanLoading) {
      return;
    }
    setExportLoading(true);
    setScanError(null);
    try {
      let jobs = Array.isArray(scanResult?.jobs) ? scanResult.jobs : [];
      if (jobs.length === 0) {
        const res = await runScan();
        jobs = Array.isArray(res?.jobs) ? res.jobs : [];
        if (jobs.length === 0) {
          if (res) {
            showToast(
              'error',
              'No matching roles found to export. Try clearing the keyword filter.',
            );
          }
          return;
        }
      }
      await downloadExcel(jobs);
    } catch (err) {
      const formatted = formatFriendlyError(err);
      setScanError(formatted);
      showToast('error', formatted.title);
    } finally {
      setExportLoading(false);
    }
  };

  const jobsList = Array.isArray(scanResult?.jobs) ? scanResult.jobs : [];
  const failedBoardsCount = Array.isArray(scanResult?.errors)
    ? scanResult.errors.length
    : scanResult?.summary?.errors_count || 0;
  const totalBoardsConfigured =
    (scanResult?.summary?.companies_scanned || 0) +
      (scanResult?.summary?.boards_scanned || 0) || lastConfiguredBoardsCount;
  const healthyBoardsCount = Math.max(
    0,
    totalBoardsConfigured - failedBoardsCount,
  );
  const showClearKeywordHelper =
    Boolean(scanResult) &&
    jobsList.length < 3 &&
    lastKeywordsUsed.length > 0 &&
    !scanLoading;

  return (
    <div className="space-y-5">
      {/* A) Simple Search Bar Card */}
      <form onSubmit={handleFormSubmit} className="hl-card p-6 sm:p-8">
        <div className="grid gap-4 md:grid-cols-12 md:items-end">
          <div className="md:col-span-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label htmlFor="find-jobs-keywords-input" className="hl-eyebrow">
                Role / Skill
              </label>
              <button
                type="button"
                onClick={handleUseResumeSkills}
                className="inline-flex cursor-pointer items-center gap-1 font-mono text-[11.5px] text-[#2b59d1] hover:underline"
              >
                <Sparkles className="h-3 w-3" aria-hidden="true" />
                <span>Use my resume skills</span>
              </button>
            </div>
            <input
              id="find-jobs-keywords-input"
              type="text"
              value={scanKeywords}
              onChange={(e) => setScanKeywords(e.target.value)}
              placeholder="Leave empty to see all roles"
              className="hl-input-well mt-1.5 w-full px-3.5 py-2.5 text-[13.5px]"
            />
          </div>

          <label className="block md:col-span-3">
            <span className="hl-eyebrow block">City</span>
            <select
              value={selectedCity}
              onChange={(e) => setSelectedCity(e.target.value)}
              className="hl-input-well mt-1.5 w-full px-3.5 py-2.5 text-[13.5px]"
            >
              {INDIA_CITY_OPTIONS.map((city) => (
                <option key={city.id} value={city.id}>
                  {city.label}
                </option>
              ))}
            </select>
          </label>

          <div className="md:col-span-4">
            <div
              role="group"
              aria-label="Experience level"
              className="inline-flex gap-1.5"
            >
              <button
                type="button"
                aria-pressed={experience === 'fresher'}
                onClick={() => handleSelectExperience('fresher')}
                className={pillClass(experience === 'fresher')}
              >
                Fresher / Intern
              </button>
              <button
                type="button"
                aria-pressed={experience === 'experienced'}
                onClick={() => handleSelectExperience('experienced')}
                className={pillClass(experience === 'experienced')}
              >
                Experienced
              </button>
            </div>
          </div>
        </div>

        {/* Company group pills */}
        <div
          role="group"
          aria-label="Company group"
          className="mt-4 flex flex-wrap gap-2"
        >
          {INDIA_COMPANY_GROUPS.map((group) => (
            <button
              key={group.id}
              type="button"
              aria-pressed={group.id === selectedGroupId}
              onClick={() => {
                setSelectedGroupId(group.id);
                setScanError(null);
              }}
              className={pillClass(group.id === selectedGroupId)}
            >
              {group.label}
            </button>
          ))}
        </div>

        {isCustom && (
          <div className="mt-4 space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              {GLOBAL_CUSTOM_PRESETS.map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => {
                    setScanCompany(preset.company);
                    setScanUrl(preset.url);
                    setScanProvider(preset.provider);
                  }}
                  className="cursor-pointer rounded-full border border-[#cecac8] bg-[#f6f3f1] px-3 py-1 font-mono text-[11.5px] text-[#4e4d4d] hover:border-[#242424] hover:text-[#242424]"
                >
                  {preset.label}
                </button>
              ))}
            </div>
            <div className="grid gap-3 md:grid-cols-3">
              <label className="block">
                <span className="hl-eyebrow block">Company</span>
                <input
                  type="text"
                  value={scanCompany}
                  onChange={(e) => setScanCompany(e.target.value)}
                  placeholder="e.g., Swiggy"
                  className="hl-input-well mt-1.5 w-full px-3.5 py-2.5 text-[13.5px]"
                />
              </label>
              <label className="block md:col-span-2">
                <span className="hl-eyebrow block">Careers page link</span>
                <input
                  type="url"
                  required
                  value={scanUrl}
                  onChange={(e) => setScanUrl(e.target.value)}
                  placeholder="https://jobs.lever.co/company"
                  className="hl-input-well mt-1.5 w-full px-3.5 py-2.5 font-mono text-[13px]"
                />
              </label>
            </div>
          </div>
        )}

        <div className="mt-5">
          <button
            type="submit"
            disabled={scanLoading}
            className="hl-btn-blue cursor-pointer px-8 py-3.5"
          >
            <Radar className="h-4 w-4" aria-hidden="true" />
            <span>{scanLoading ? 'Searching...' : 'Search Jobs'}</span>
          </button>
        </div>
      </form>

      {scanError && (
        <div className="rounded-[20px] border border-[#e5484d]/50 bg-[#e5484d]/10 px-5 py-3.5 font-mono text-[13px] text-[#9b2226]">
          <p className="font-medium">{scanError.title}</p>
          <p className="mt-0.5">{scanError.message}</p>
        </div>
      )}

      {/* B) Always-visible Excel export bar */}
      <div className="hl-card-compact flex flex-col gap-3 px-6 py-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <label
            htmlFor="find-jobs-min-score"
            className="font-mono text-[12px] text-[#4e4d4d]"
          >
            Show matches scoring
          </label>
          <select
            id="find-jobs-min-score"
            value={minScore}
            onChange={(e) => setMinScore(e.target.value)}
            className="hl-input-well px-3 py-1.5 font-mono text-[12px]"
          >
            {MIN_SCORE_OPTIONS.map((s) => (
              <option key={s} value={s}>
                {s}+
              </option>
            ))}
          </select>
        </div>
        <button
          type="button"
          disabled={exportLoading || scanLoading}
          onClick={handleExportMatchesXlsx}
          className="hl-btn-black cursor-pointer px-6 py-3 text-[13px]"
        >
          <Download className="h-4 w-4" aria-hidden="true" />
          <span>
            {exportLoading
              ? 'Scoring & Downloading...'
              : 'Download Excel Sheet (.xlsx)'}
          </span>
        </button>
      </div>

      {/* Results */}
      {scanResult && (
        <div className="hl-card p-6 sm:p-8">
          <p className="font-mono text-[13px] text-[#1f7a4c]">
            <strong>{jobsList.length}</strong> matching role(s)
          </p>

          {scanResult.partial_failure === true && (
            <div
              role="status"
              className="mt-3 flex items-start gap-2.5 rounded-[20px] border border-[#f5b324]/70 bg-[#ecda98]/35 px-4 py-3 font-mono text-[12.5px] text-[#78350f]"
            >
              <AlertTriangle
                className="mt-0.5 h-4 w-4 shrink-0 text-[#b45309]"
                aria-hidden="true"
              />
              <span>
                Showing results from {healthyBoardsCount} of{' '}
                {totalBoardsConfigured} companies. Some company sites did not
                respond — try again in a moment.
              </span>
            </div>
          )}

          {showClearKeywordHelper && (
            <div className="mt-3">
              <button
                type="button"
                onClick={handleShowAllRoles}
                className="hl-btn-ghost cursor-pointer px-5 py-2.5 text-[12.5px]"
              >
                Show all open roles in this region (clear keyword filter)
              </button>
            </div>
          )}

          {jobsList.length === 0 ? (
            <div className="mt-4 rounded-[24px] border border-dashed border-[#cecac8] px-5 py-8 text-center font-mono text-[13px] text-[#4e4d4d]">
              No roles matched. Try a different city or clear the keywords.
            </div>
          ) : (
            <div className="mt-4 space-y-3">
              {jobsList.map((job, idx) => {
                const jobUrl = job.url || job.canonical_key || '';
                const hasExternalUrl = /^https?:\/\//i.test(jobUrl);
                const fallbackCompany = isCustom ? scanCompany : 'Company';
                const companyLabel = job.company || fallbackCompany;
                const isRepost =
                  Boolean(job.is_repost_flag) ||
                  isJobInRepostClusters(job, scanResult.repost_clusters);

                return (
                  <div
                    key={job.canonical_key || jobUrl || `${job.title}-${idx}`}
                    className="hl-card-compact flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="font-mono text-[14.5px] font-medium text-[#242424]">
                          {companyLabel} &mdash; {job.title}
                        </p>
                        {job.workplace_type && (
                          <span className="rounded-full border border-[#2b59d1]/35 bg-[#cfdaf5]/45 px-2.5 py-0.5 font-mono text-[10.5px] text-[#242424] uppercase">
                            {job.workplace_type}
                          </span>
                        )}
                        {job.salary && (
                          <span className="rounded-full border border-[#34c77b]/55 bg-[#a7fccd]/35 px-2.5 py-0.5 font-mono text-[10.5px] text-[#125835]">
                            {job.salary}
                          </span>
                        )}
                        {isRepost && (
                          <span className="rounded-full border border-[#f5b324]/70 bg-[#ecda98]/45 px-2.5 py-0.5 font-mono text-[10.5px] text-[#78350f] uppercase">
                            Reposted
                          </span>
                        )}
                      </div>
                      <div className="mt-1.5 flex flex-wrap items-center gap-3 font-mono text-[12.5px] text-[#797776]">
                        <span>{job.location || 'Location not listed'}</span>
                        {job.employment_type && (
                          <span>&middot; {job.employment_type}</span>
                        )}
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
                        onClick={() => onCheckFitFromJob(job, companyLabel)}
                        className="hl-btn-subtle cursor-pointer px-4 py-2.5 text-[12px]"
                      >
                        <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Check Fit</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onSaveScannedJob(job, {
                            fallbackCompany: companyLabel,
                            fallbackUrl: isCustom ? scanUrl : '',
                            fallbackProvider: isCustom ? scanProvider : 'auto',
                            isRepost,
                          })
                        }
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

      {/* C) External Indian portals strip */}
      <div className="hl-card-compact flex flex-col gap-3 px-6 py-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono text-[12px] text-[#797776]">
            Also search live on:
          </span>
          {platformLinks.map((item) => (
            <a
              key={item.id}
              href={item.url}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 rounded-full border border-[#cecac8] bg-[#f6f3f1] px-3.5 py-1.5 font-mono text-[12px] text-[#242424] transition-colors hover:border-[#2b59d1] hover:text-[#2b59d1]"
            >
              <span>{item.platform}</span>
              <ExternalLink className="h-3 w-3" aria-hidden="true" />
            </a>
          ))}
        </div>
        <button
          type="button"
          onClick={onJumpToPasteJd}
          className="inline-flex cursor-pointer items-center gap-1 font-mono text-[12px] text-[#4e4d4d] hover:text-[#2b59d1] hover:underline"
        >
          <span>Found a job on LinkedIn? Paste JD in Job Fit</span>
          <ArrowRight className="h-3 w-3" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
