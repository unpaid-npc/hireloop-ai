/**
 * Pure ES2022 multi-frame coordination & aggregation utilities for cross-origin
 * embedded ATS iframes (e.g. Stripe embedding Greenhouse, company pages embedding
 * Lever/Ashby/Workday).
 *
 * Ensures floating UI mounts ONLY in the top window (`window === window.top`) while
 * aggregating scan/autofill counts, review items, and metrics across all frames.
 */

const BACKEND_STATUS_PRIORITY = Object.freeze({
  ONLINE: 4,
  OFFLINE: 3,
  PAUSED_GUARD: 2,
  SKIPPED: 1,
});

export function shouldMountFloatingWidget(win = typeof window !== 'undefined' ? window : null) {
  if (!win) {
    return false;
  }
  try {
    return win === win.top;
  } catch {
    return false;
  }
}

function pickHigherPriorityBackendStatus(statuses) {
  let winner = 'SKIPPED';
  let bestRank = 0;
  for (const status of statuses) {
    const rank = BACKEND_STATUS_PRIORITY[status] || 0;
    if (rank > bestRank) {
      bestRank = rank;
      winner = status;
    }
  }
  return winner;
}

function pickBestAdapterLabel(labels) {
  const nonEmpty = labels
    .map((l) => String(l || '').trim())
    .filter(Boolean);
  const specificAts = nonEmpty.find(
    (label) => !/^generic\b/i.test(label),
  );
  return specificAts || nonEmpty[0] || 'Generic Career Page';
}

function mergeScanMetrics(metricsList) {
  const valid = metricsList.filter((m) => m && typeof m === 'object');
  if (valid.length === 0) {
    return null;
  }

  const breakdown = {
    shortText: 0,
    dropdowns: 0,
    paragraphs: 0,
    choicesFiles: 0,
  };
  const progress = {
    filled: 0,
    suggestions: 0,
    needsInput: 0,
    remaining: 0,
    protectedSkipped: 0,
    totalActionable: 0,
  };
  let totalDetected = 0;

  for (const m of valid) {
    breakdown.shortText += Number(m.breakdown?.shortText || 0);
    breakdown.dropdowns += Number(m.breakdown?.dropdowns || 0);
    breakdown.paragraphs += Number(m.breakdown?.paragraphs || 0);
    breakdown.choicesFiles += Number(m.breakdown?.choicesFiles || 0);

    progress.filled += Number(m.progress?.filled || 0);
    progress.suggestions += Number(m.progress?.suggestions || 0);
    progress.needsInput += Number(m.progress?.needsInput || 0);
    progress.remaining += Number(m.progress?.remaining || 0);
    progress.protectedSkipped += Number(m.progress?.protectedSkipped || 0);
    progress.totalActionable += Number(m.progress?.totalActionable || 0);
    totalDetected += Number(m.totalDetected || 0);
  }

  return {
    breakdown,
    progress,
    totalDetected,
  };
}

/**
 * Aggregates `HIRELOOP_AUTO_FILL` responses from top frame + cross-origin ATS subframes.
 * @param {Array<object>} frameResponses
 */
export function aggregateFrameSummaries(frameResponses) {
  const list = Array.isArray(frameResponses) ? frameResponses : [];
  const okFrames = list.filter((res) => res && res.ok && res.summary);

  if (okFrames.length === 0) {
    const firstErr = list.find((res) => res && !res.ok);
    return (
      firstErr || {
        ok: false,
        error: 'No responsive career form frames found on this tab.',
      }
    );
  }

  // Prefer frames that actually detected fields when selecting page_guard / restriction_notice
  const activeFieldFrames = okFrames.filter(
    (res) => Number(res.summary?.total_fields || 0) > 0,
  );
  const representativeFrames =
    activeFieldFrames.length > 0 ? activeFieldFrames : okFrames;

  const summary = {
    auto_filled_count: 0,
    ghost_text_count: 0,
    manual_amber_count: 0,
    file_pending_count: 0,
    files_attached_count: 0,
    repeaters_filled_count: 0,
    conflict_count: 0,
    backend_status: pickHigherPriorityBackendStatus(
      representativeFrames.map((f) => f.summary?.backend_status),
    ),
    backend_mapped_count: 0,
    tier1_elapsed_ms: 0,
    backend_estimated_tokens: 0,
    total_fields: 0,
    adapter_label: pickBestAdapterLabel(
      representativeFrames.map((f) => f.summary?.adapter_label),
    ),
    page_guard: representativeFrames[0]?.summary?.page_guard || null,
    restriction_notice:
      representativeFrames.find((f) => f.summary?.restriction_notice)?.summary
        ?.restriction_notice || null,
    frames_processed: okFrames.length,
  };

  const mergedReviewItems = [];
  const metricsList = [];

  for (const frameRes of okFrames) {
    const s = frameRes.summary;
    summary.auto_filled_count += Number(s.auto_filled_count || 0);
    summary.ghost_text_count += Number(s.ghost_text_count || 0);
    summary.manual_amber_count += Number(s.manual_amber_count || 0);
    summary.file_pending_count += Number(s.file_pending_count || 0);
    summary.files_attached_count += Number(s.files_attached_count || 0);
    summary.repeaters_filled_count += Number(s.repeaters_filled_count || 0);
    summary.conflict_count += Number(s.conflict_count || 0);
    summary.backend_mapped_count += Number(s.backend_mapped_count || 0);
    summary.tier1_elapsed_ms = Number(
      Math.max(summary.tier1_elapsed_ms, Number(s.tier1_elapsed_ms || 0)).toFixed(2),
    );
    summary.backend_estimated_tokens += Number(s.backend_estimated_tokens || 0);
    summary.total_fields += Number(s.total_fields || 0);

    if (Array.isArray(frameRes.reviewItems)) {
      const frameId = frameRes.frameId ?? 0;
      for (const item of frameRes.reviewItems) {
        mergedReviewItems.push({
          ...item,
          frame_id: item.frame_id ?? frameId,
        });
      }
    }
    if (frameRes.scanMetrics) {
      metricsList.push(frameRes.scanMetrics);
    }
  }

  const mergedPipeline = {
    total_fields: summary.total_fields,
    tier1_matched_count: okFrames.reduce(
      (sum, f) => sum + Number(f.pipeline?.tier1_matched_count || 0),
      0,
    ),
    tier1_elapsed_ms: summary.tier1_elapsed_ms,
    backend_estimated_tokens: summary.backend_estimated_tokens,
    frames_processed: okFrames.length,
  };

  return {
    ok: true,
    summary,
    pipeline: mergedPipeline,
    reviewItems: mergedReviewItems,
    scanMetrics: mergeScanMetrics(metricsList),
    frames_processed: okFrames.length,
  };
}

/**
 * Aggregates `HIRELOOP_SCAN_AND_TIER1` or `HIRELOOP_SCAN_DOM` responses across frames.
 * @param {Array<object>} frameResponses
 */
export function aggregateFrameScanResults(frameResponses) {
  const list = Array.isArray(frameResponses) ? frameResponses : [];
  const okFrames = list.filter((res) => res && res.ok);

  if (okFrames.length === 0) {
    const firstErr = list.find((res) => res && !res.ok);
    return (
      firstErr || {
        ok: false,
        error: 'No responsive career form frames found on this tab.',
      }
    );
  }

  const mergedReviewItems = [];
  const metricsList = [];
  let totalFields = 0;
  let tier1Matched = 0;
  let rawTokens = 0;
  let backendTokens = 0;
  let maxElapsedMs = 0;
  const allFields = [];

  for (const frameRes of okFrames) {
    const r = frameRes.result || {};
    totalFields += Number(
      r.total_fields ?? (Array.isArray(r.fields) ? r.fields.length : 0),
    );
    tier1Matched += Number(r.tier1_matched_count || 0);
    rawTokens += Number(r.raw_estimated_tokens ?? r.estimated_tokens ?? 0);
    backendTokens += Number(r.backend_estimated_tokens || 0);
    maxElapsedMs = Math.max(maxElapsedMs, Number(r.tier1_elapsed_ms || 0));

    if (Array.isArray(r.fields)) {
      allFields.push(...r.fields);
    }
    if (Array.isArray(frameRes.reviewItems)) {
      const frameId = frameRes.frameId ?? 0;
      for (const item of frameRes.reviewItems) {
        mergedReviewItems.push({
          ...item,
          frame_id: item.frame_id ?? frameId,
        });
      }
    }
    if (frameRes.scanMetrics) {
      metricsList.push(frameRes.scanMetrics);
    }
  }

  return {
    ok: true,
    result: {
      total_fields: totalFields,
      tier1_matched_count: tier1Matched,
      tier1_elapsed_ms: Number(maxElapsedMs.toFixed(2)),
      raw_estimated_tokens: rawTokens,
      estimated_tokens: rawTokens,
      backend_estimated_tokens: backendTokens,
      fields: allFields,
      frames_processed: okFrames.length,
    },
    reviewItems: mergedReviewItems,
    scanMetrics: mergeScanMetrics(metricsList),
    frames_processed: okFrames.length,
  };
}
