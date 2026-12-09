import {
  AlertTriangle,
  ArrowRight,
  Building2,
  Compass,
  Download,
  ExternalLink,
  Info,
  MapPin,
  Radar,
  RefreshCw,
  Sparkles,
} from 'lucide-react';
import { useMemo, useState } from 'react';

import {
  exportPhaseBMatchesXlsx,
  scanPhaseBJobs,
} from '../../services/phaseBClient.js';
import {
  CANDIDATE_TRACKS,
  GLOBAL_CUSTOM_PRESETS,
  INDIA_ATS_PACKS,
  INDIA_CITY_OPTIONS,
  TRACK_BY_ID,
  VERIFIED_INDIA_SINGLE_PRESETS,
  buildIndianPlatformLinks,
  buildLocationFilterForCity,
  extractResumeKeywordHints,
} from './indiaDiscoveryConfig.js';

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
    return Boolean(jobCompany && jobTitle && cCompany === jobCompany && cRole === jobTitle);
  });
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
  const [selectedTrackId, setSelectedTrackId] = useState('fresher_india');
  const activeTrack = TRACK_BY_ID[selectedTrackId] || TRACK_BY_ID.fresher_india;

  const [scanMode, setScanMode] = useState('pack'); // 'pack' | 'single'
  const [selectedPackId, setSelectedPackId] = useState(
    TRACK_BY_ID.fresher_india.defaultPackId,
  );
  const [selectedCity, setSelectedCity] = useState(
    TRACK_BY_ID.fresher_india.defaultCity,
  );
  const [scanKeywords, setScanKeywords] = useState(
    TRACK_BY_ID.fresher_india.defaultKeywords,
  );

  // Preserved Single Company / Custom ATS URL state
  const [scanCompany, setScanCompany] = useState('Cohere');
  const [scanUrl, setScanUrl] = useState('https://jobs.ashbyhq.com/cohere');
  const [scanProvider, setScanProvider] = useState('auto');

  const [scanLoading, setScanLoading] = useState(false);
  const [exportLoading, setExportLoading] = useState(false);
  const [scanError, setScanError] = useState(null);
  const [scanResult, setScanResult] = useState(null);
  const [lastScanTargetLabel, setLastScanTargetLabel] = useState('');
  const [lastConfiguredBoardsCount, setLastConfiguredBoardsCount] = useState(1);

  const selectedPack = useMemo(
    () =>
      INDIA_ATS_PACKS.find((pack) => pack.id === selectedPackId) ||
      INDIA_ATS_PACKS[0],
    [selectedPackId],
  );

  const platformLinks = useMemo(
    () =>
      buildIndianPlatformLinks({
        track: selectedTrackId,
        keywords: scanKeywords,
        city: selectedCity,
      }),
    [selectedTrackId, scanKeywords, selectedCity],
  );

  const handleSelectTrack = (trackId) => {
    const nextTrack = TRACK_BY_ID[trackId];
    if (!nextTrack) return;
    setSelectedTrackId(trackId);
    setScanKeywords(nextTrack.defaultKeywords);
    setSelectedCity(nextTrack.defaultCity);
    setScanMode(nextTrack.defaultMode);
    if (nextTrack.defaultPackId) {
      setSelectedPackId(nextTrack.defaultPackId);
    }
    setScanError(null);
  };

  const handleAutoFillFromVault = () => {
    const hints = hasVaultResume
      ? extractResumeKeywordHints(vaultCvText, vaultFacts)
      : [];
    if (hints.length > 0) {
      const joined = hints.join(', ');
      setScanKeywords(joined);
      showToast(
        'success',
        `Auto-filled ${hints.length} keyword(s) from ${vaultSourceLabel || 'Document Vault'}.`,
      );
      return;
    }
    setScanKeywords(activeTrack.defaultKeywords);
    showToast(
      'success',
      hasVaultResume
        ? `Applied ${activeTrack.label} default keywords (add technical skills to your Vault resume for custom extraction).`
        : `No Vault resume uploaded yet — loaded ${activeTrack.label} default keywords.`,
    );
  };

  const handleApplySinglePreset = (preset) => {
    setScanMode('single');
    setScanCompany(preset.company);
    setScanUrl(preset.url);
    setScanProvider(preset.provider);
    setScanError(null);
  };

  const executeScan = async ({ bypassCache = false } = {}) => {
    setScanLoading(true);
    setScanError(null);
    if (bypassCache) {
      setScanResult(null);
    }

    try {
      const positive = scanKeywords
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);

      let trackedCompanies = [];
      let targetLabel = '';

      if (scanMode === 'pack') {
        trackedCompanies = selectedPack.companies.map((c) => ({ ...c }));
        targetLabel = selectedPack.title;
      } else {
        const trimmedUrl = scanUrl.trim();
        const selectedProvider = scanProvider.trim();
        const companyEntry = {
          name: scanCompany.trim() || 'Company',
          careers_url: trimmedUrl,
          enabled: true,
        };
        if (selectedProvider && selectedProvider !== 'auto') {
          companyEntry.provider = selectedProvider;
        }
        trackedCompanies = [companyEntry];
        targetLabel = companyEntry.name;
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

      const options = {
        since_days: 30,
        run_repost_detector: true,
      };
      if (bypassCache) {
        options.bypass_cache = true;
      }

      setLastScanTargetLabel(targetLabel);
      setLastConfiguredBoardsCount(trackedCompanies.length);

      const res = await scanPhaseBJobs(
        {
          portals_config: portalsConfig,
          prior_scan_history: [],
          options,
        },
        { baseUrl: gatewayUrl, authToken: effectiveToken },
      );

      setScanResult(res);
      const count = Array.isArray(res?.jobs) ? res.jobs.length : 0;
      const cacheTag = res?.cache_hit ? ' (instant cache)' : '';
      showToast(
        'success',
        `Found ${count} matching role(s) across ${targetLabel}${cacheTag}.`,
      );
    } catch (err) {
      setScanError(formatFriendlyError(err));
    } finally {
      setScanLoading(false);
    }
  };

  const handleFormSubmit = async (event) => {
    event.preventDefault();
    await executeScan({ bypassCache: false });
  };

  const handleExportMatchesXlsx = async () => {
    const currentJobs = Array.isArray(scanResult?.jobs) ? scanResult.jobs : [];
    if (currentJobs.length === 0 || exportLoading) {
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
        'Upload a resume to your Personal Document Vault first to rank and export matches.',
      );
      return;
    }

    setExportLoading(true);
    setScanError(null);
    try {
      const fallbackCompany =
        scanMode === 'single' ? scanCompany.trim() || 'Company' : 'Company';
      const normalizedJobs = currentJobs.map((job) => ({
        ...job,
        company: job.company || fallbackCompany,
        url: job.url || job.canonical_key || '',
      }));

      const payload = {
        provider: 'career_engine',
        prefetched_jobs: normalizedJobs,
        min_score: 60,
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
        `Ranked ${normalizedJobs.length} role(s) against ${vaultSourceLabel || 'your resume'} and downloaded HireLoop_Job_Matches.xlsx.`,
      );
    } catch (err) {
      const formatted = formatFriendlyError(err);
      setScanError(formatted);
      showToast('error', formatted.title);
    } finally {
      setExportLoading(false);
    }
  };

  const jobsList = Array.isArray(scanResult?.jobs) ? scanResult.jobs : [];
  const totalScannedCount =
    scanResult?.summary?.total_found ?? jobsList.length;
  const totalBoardsConfigured =
    (scanResult?.summary?.companies_scanned || 0) +
      (scanResult?.summary?.boards_scanned || 0) ||
    lastConfiguredBoardsCount;
  const failedBoardsCount = Array.isArray(scanResult?.errors)
    ? scanResult.errors.length
    : scanResult?.summary?.errors_count || 0;
  const healthyBoardsCount = Math.max(
    0,
    totalBoardsConfigured - failedBoardsCount,
  );

  return (
    <div className="space-y-6">
      {/* Main ATS Discovery Card */}
      <div className="hl-card p-7 sm:p-10">
        <div className="mb-6 flex items-start gap-3 rounded-[20px] border border-[#cecac8] bg-[#cfdaf5]/35 px-5 py-3.5 font-mono text-[13px] text-[#4e4d4d]">
          <Info
            className="mt-0.5 h-4 w-4 shrink-0 text-[#2b59d1]"
            aria-hidden="true"
          />
          <span>
            <strong className="font-medium text-[#242424]">
              India-First Verified Discovery:
            </strong>{' '}
            Pick your candidate track, auto-fill skills from your Document Vault
            resume, and scan verified public ATS boards in one click (cached for
            10 minutes to protect live boards from rate limits).
          </span>
        </div>

        {/* Top Audience Track Switcher */}
        <div className="mb-6">
          <span className="hl-eyebrow block">01 &middot; Select Your Track</span>
          <div
            role="group"
            aria-label="Candidate audience track"
            className="mt-2.5 grid gap-3 md:grid-cols-3"
          >
            {CANDIDATE_TRACKS.map((track) => {
              const isSelected = track.id === selectedTrackId;
              return (
                <button
                  key={track.id}
                  type="button"
                  onClick={() => handleSelectTrack(track.id)}
                  aria-pressed={isSelected}
                  className={`cursor-pointer rounded-[24px] border p-4 text-left transition-colors ${
                    isSelected
                      ? 'border-[#242424] bg-[#242424] text-[#f6f3f1]'
                      : 'border-[#cecac8] bg-[#f6f3f1] text-[#242424] hover:border-[#242424]'
                  }`}
                >
                  <p className="font-mono text-[13px] font-medium uppercase">
                    {track.label}
                  </p>
                  <p
                    className={`mt-1.5 font-mono text-[12px] leading-[1.45] ${
                      isSelected ? 'text-[#f6f3f1]/80' : 'text-[#4e4d4d]'
                    }`}
                  >
                    {track.subtitle}
                  </p>
                </button>
              );
            })}
          </div>
        </div>

        <form onSubmit={handleFormSubmit} className="space-y-6">
          {/* Discovery Mode Switcher */}
          <div className="flex flex-col gap-3 border-t border-[#cecac8] pt-6 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h3 className="text-[24px]">
                {scanMode === 'pack'
                  ? 'Scan Verified India Live ATS Packs'
                  : 'Search Single Company or Custom ATS Board'}
              </h3>
              <p className="mt-1 font-mono text-[13.5px] text-[#4e4d4d]">
                {scanMode === 'pack'
                  ? 'Each pack queries 3–6 live zero-auth engineering boards verified for active India openings.'
                  : 'Pick a 1-click board preset or paste any supported public Ashby, Greenhouse, Lever, SmartRecruiters, Atlassian, or Workable URL.'}
              </p>
            </div>

            <div
              role="group"
              aria-label="Scanner target mode"
              className="inline-flex shrink-0 flex-wrap gap-2"
            >
              <button
                type="button"
                onClick={() => {
                  setScanMode('pack');
                  setScanError(null);
                }}
                className={`cursor-pointer rounded-full border px-4 py-2 font-mono text-[11.5px] uppercase transition-colors ${
                  scanMode === 'pack'
                    ? 'border-[#242424] bg-[#242424] text-[#f6f3f1]'
                    : 'border-[#cecac8] bg-[#f6f3f1] text-[#4e4d4d] hover:border-[#242424] hover:text-[#242424]'
                }`}
              >
                India Live ATS Packs
              </button>
              <button
                type="button"
                onClick={() => {
                  setScanMode('single');
                  setScanError(null);
                }}
                className={`cursor-pointer rounded-full border px-4 py-2 font-mono text-[11.5px] uppercase transition-colors ${
                  scanMode === 'single'
                    ? 'border-[#242424] bg-[#242424] text-[#f6f3f1]'
                    : 'border-[#cecac8] bg-[#f6f3f1] text-[#4e4d4d] hover:border-[#242424] hover:text-[#242424]'
                }`}
              >
                Single Company / Custom URL
              </button>
            </div>
          </div>

          {/* Mode A: Curated India Live ATS Packs */}
          {scanMode === 'pack' && (
            <div className="grid gap-3.5 md:grid-cols-2">
              {INDIA_ATS_PACKS.map((pack) => {
                const isSelected = pack.id === selectedPack.id;
                return (
                  <button
                    key={pack.id}
                    type="button"
                    onClick={() => {
                      setSelectedPackId(pack.id);
                      setScanError(null);
                    }}
                    aria-pressed={isSelected}
                    className={`cursor-pointer rounded-[24px] border p-5 text-left transition-colors ${
                      isSelected
                        ? 'border-[#2b59d1] bg-[#cfdaf5]/45'
                        : 'border-[#cecac8] bg-[#f6f3f1] hover:border-[#242424]'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono text-[14px] font-medium text-[#242424]">
                        {pack.title}
                      </span>
                      <span className="rounded-full border border-[#cecac8] bg-[#f6f3f1] px-3 py-0.5 font-mono text-[11px] text-[#2b59d1] uppercase">
                        {pack.badge}
                      </span>
                    </div>
                    <p className="mt-1.5 font-mono text-[12.5px] leading-[1.45] text-[#4e4d4d]">
                      {pack.description}
                    </p>
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {pack.companies.map((comp) => (
                        <span
                          key={`${pack.id}-${comp.name}`}
                          className="inline-flex items-center gap-1 rounded-full border border-[#cecac8] bg-[#f6f3f1] px-2.5 py-0.5 font-mono text-[11px] text-[#242424]"
                        >
                          <Building2
                            className="h-3 w-3 text-[#797776]"
                            aria-hidden="true"
                          />
                          <span>{comp.name}</span>
                        </span>
                      ))}
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {/* Mode B: Preserved Single Company / Custom ATS URL Form */}
          {scanMode === 'single' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-[11px] tracking-[0.06em] text-[#797776] uppercase">
                  Global Presets:
                </span>
                {GLOBAL_CUSTOM_PRESETS.map((preset) => {
                  const isSelected =
                    scanCompany.trim().toLowerCase() ===
                      preset.company.toLowerCase() &&
                    scanUrl.trim() === preset.url;
                  return (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => handleApplySinglePreset(preset)}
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

              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-[11px] tracking-[0.06em] text-[#797776] uppercase">
                  Verified India Boards:
                </span>
                {VERIFIED_INDIA_SINGLE_PRESETS.map((preset) => {
                  const isSelected =
                    scanCompany.trim().toLowerCase() ===
                      preset.company.toLowerCase() &&
                    scanUrl.trim() === preset.url;
                  return (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => handleApplySinglePreset(preset)}
                      className={`cursor-pointer rounded-full border px-3 py-1 font-mono text-[11.5px] transition-colors ${
                        isSelected
                          ? 'border-[#2b59d1] bg-[#cfdaf5]/65 text-[#242424]'
                          : 'border-[#cecac8] bg-[#f6f3f1] text-[#4e4d4d] hover:border-[#242424] hover:text-[#242424]'
                      }`}
                    >
                      {preset.company}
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
                    required={scanMode === 'single'}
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
                    <option value="smartrecruiters">SmartRecruiters</option>
                    <option value="atlassian">Atlassian</option>
                    <option value="workable">Workable</option>
                  </select>
                </label>
              </div>
            </div>
          )}

          {/* Shared Filters: Role Keywords + Vault Auto-Fill + City/Location Filter */}
          <div className="grid gap-4 border-t border-[#cecac8] pt-5 md:grid-cols-12">
            <div className="md:col-span-8">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label htmlFor="find-jobs-keywords-input" className="hl-eyebrow">
                  Role &amp; Skill Keywords (comma-separated &mdash; clear for all)
                </label>
                <button
                  type="button"
                  onClick={handleAutoFillFromVault}
                  className="inline-flex cursor-pointer items-center gap-1.5 font-mono text-[11.5px] text-[#2b59d1] uppercase hover:underline"
                >
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Auto-fill keywords from Vault Resume</span>
                </button>
              </div>
              <input
                id="find-jobs-keywords-input"
                type="text"
                value={scanKeywords}
                onChange={(e) => setScanKeywords(e.target.value)}
                placeholder="Leave empty to list every open role on the selected board(s)"
                className="hl-input-well mt-1.5 w-full px-3.5 py-2.5 text-[13.5px]"
              />
            </div>

            <label className="block md:col-span-4">
              <span className="hl-eyebrow flex items-center gap-1">
                <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                <span>City / Location Filter</span>
              </span>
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
          </div>

          {/* Action Buttons */}
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="submit"
              disabled={scanLoading}
              className="hl-btn-blue cursor-pointer px-7 py-3.5"
            >
              <Radar className="h-4 w-4" aria-hidden="true" />
              <span>
                {scanLoading
                  ? 'Scanning Live Boards...'
                  : scanMode === 'pack'
                    ? `Scan ${selectedPack.badge}`
                    : 'Find Matching Jobs'}
              </span>
            </button>

            <button
              type="button"
              disabled={scanLoading}
              onClick={() => executeScan({ bypassCache: true })}
              title="Bypass the 10-minute gateway scan cache and fetch fresh ATS listings"
              className="hl-btn-ghost cursor-pointer px-5 py-3 text-[12.5px]"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${scanLoading ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span>Refresh Live</span>
            </button>
          </div>
        </form>

        {scanError && (
          <div className="mt-5 rounded-[20px] border border-[#e5484d]/50 bg-[#e5484d]/10 px-5 py-3.5 font-mono text-[13px] text-[#9b2226]">
            <p className="font-medium">{scanError.title}</p>
            <p className="mt-0.5">{scanError.message}</p>
          </div>
        )}

        {/* Scan Results */}
        {scanResult && (
          <div className="mt-7 space-y-3.5 border-t border-[#cecac8] pt-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="font-mono text-[13px] text-[#1f7a4c]">
                Showing <strong>{jobsList.length}</strong> matching role(s) out
                of <strong>{totalScannedCount}</strong> total openings scanned
                {lastScanTargetLabel ? ` · ${lastScanTargetLabel}` : ''}
              </p>

              <div className="flex flex-wrap items-center gap-2">
                {jobsList.length > 0 && (
                  <button
                    type="button"
                    disabled={exportLoading || scanLoading}
                    onClick={handleExportMatchesXlsx}
                    className="hl-btn-black cursor-pointer px-4 py-1.5 text-[11.5px]"
                  >
                    <Download className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>
                      {exportLoading
                        ? 'Ranking & Exporting...'
                        : 'Rank & Download Excel (.xlsx)'}
                    </span>
                  </button>
                )}

                <span
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 font-mono text-[11px] uppercase ${
                    scanResult.cache_hit
                      ? 'border-[#2b59d1]/40 bg-[#cfdaf5]/55 text-[#242424]'
                      : 'border-[#34c77b]/60 bg-[#a7fccd]/35 text-[#125835]'
                  }`}
                >
                  <span>
                    {scanResult.cache_hit ? 'Cached · 10m TTL' : 'Live ATS Scan'}
                  </span>
                </span>
              </div>
            </div>

            {/* Non-blocking Amber Partial-Failure Banner */}
            {scanResult.partial_failure === true && (
              <div
                role="status"
                className="flex items-start gap-2.5 rounded-[20px] border border-[#f5b324]/70 bg-[#ecda98]/35 px-4 py-3 font-mono text-[12.5px] text-[#78350f]"
              >
                <AlertTriangle
                  className="mt-0.5 h-4 w-4 shrink-0 text-[#b45309]"
                  aria-hidden="true"
                />
                <span>
                  <strong className="font-medium">
                    {healthyBoardsCount} of {totalBoardsConfigured} boards
                    scanned:
                  </strong>{' '}
                  One or more external career boards throttled or timed out.
                  Showing verified openings from responsive boards.
                </span>
              </div>
            )}

            {jobsList.length === 0 ? (
              <div className="rounded-[24px] border border-dashed border-[#cecac8] px-5 py-10 text-center">
                <p className="hl-serif text-[21px] text-[#242424]">
                  No openings matched your current keyword &amp; city filters
                </p>
                <p className="mx-auto mt-1.5 max-w-[520px] font-mono text-[13px] text-[#4e4d4d]">
                  Try switching City Filter to{' '}
                  <strong className="font-medium text-[#242424]">
                    All India
                  </strong>{' '}
                  or{' '}
                  <strong className="font-medium text-[#242424]">
                    Remote / Anywhere
                  </strong>
                  , clearing keywords to view all roles, or launching a
                  1-click search below.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {jobsList.map((job, idx) => {
                  const jobUrl = job.url || job.canonical_key || '';
                  const hasExternalUrl = /^https?:\/\//i.test(jobUrl);
                  const fallbackCompany =
                    scanMode === 'single' ? scanCompany : 'Company';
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
                          {job.source_provider && (
                            <span className="rounded-full border border-[#cecac8] bg-[#f6f3f1] px-2.5 py-0.5 font-mono text-[10.5px] text-[#797776] uppercase">
                              {job.source_provider}
                            </span>
                          )}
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
                              fallbackUrl: scanMode === 'single' ? scanUrl : '',
                              fallbackProvider:
                                scanMode === 'single' ? scanProvider : 'auto',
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
      </div>

      {/* Compliant Indian Platform Smart Launchpad Card */}
      <div className="hl-card p-7 sm:p-10">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <p className="hl-eyebrow flex items-center gap-1.5 text-[#2b59d1]">
              <Compass className="h-3.5 w-3.5" aria-hidden="true" />
              <span>COMPLIANT INDIAN PLATFORM SMART LAUNCHPAD</span>
            </p>
            <h3 className="mt-2 text-[24px]">
              Search Live on LinkedIn, Internshala, Unstop &amp; Instahyre
            </h3>
            <p className="mt-1.5 max-w-[680px] font-mono text-[13.5px] leading-[1.5] text-[#4e4d4d]">
              Zero unauthorized scraping or account risk &mdash; open official
              search pages pre-filtered with your{' '}
              <strong className="font-medium text-[#242424]">
                {activeTrack.label}
              </strong>{' '}
              keywords and selected city, then paste any JD straight into
              HireLoop&apos;s Fit Evaluator &amp; Honesty Guard PDF Tailor.
            </p>
          </div>

          <button
            type="button"
            onClick={onJumpToPasteJd}
            className="hl-btn-black shrink-0 cursor-pointer px-5 py-3 text-[12.5px]"
          >
            <span>Found a role there? Paste JD into Check Job Fit</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>

        <div className="mt-6 grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
          {platformLinks.map((item) => (
            <a
              key={item.id}
              href={item.url}
              target="_blank"
              rel="noreferrer"
              className="hl-card-compact group flex flex-col justify-between p-5 transition-colors hover:border-[#2b59d1]"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[14px] font-medium text-[#242424] group-hover:text-[#2b59d1]">
                    {item.platform}
                  </span>
                  <ExternalLink
                    className="h-3.5 w-3.5 shrink-0 text-[#797776] group-hover:text-[#2b59d1]"
                    aria-hidden="true"
                  />
                </div>
                <span className="mt-2 inline-block rounded-full border border-[#cecac8] bg-[#cfdaf5]/45 px-2.5 py-0.5 font-mono text-[10.5px] text-[#242424] uppercase">
                  {item.tag}
                </span>
                <p className="mt-2.5 font-mono text-[12px] leading-[1.45] text-[#4e4d4d]">
                  {item.description}
                </p>
              </div>
              <span className="mt-4 inline-flex items-center gap-1 font-mono text-[11.5px] text-[#2b59d1] uppercase">
                <span>Open Official Search</span>
                <ArrowRight className="h-3 w-3" aria-hidden="true" />
              </span>
            </a>
          ))}
        </div>
      </div>
    </div>
  );
}
