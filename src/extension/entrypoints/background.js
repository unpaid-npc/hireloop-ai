import {
  callLearnEdits,
  callMapFields,
  callSyncProfile,
  callUploadResume,
  checkBackendHealth,
  getApiConfig,
  saveApiConfig,
  STORAGE_KEY_QUEUED_EDITS,
} from '@/utils/apiClient';
import {
  DEFAULT_SYNTHETIC_PROFILE,
  STORAGE_KEY_PROFILE,
  STORAGE_KEY_WORK_EXPERIENCES,
} from '@/utils/defaultSyntheticProfile';
import {
  base64ToUint8Array,
  clearDocuments,
  getDocumentData,
  listDocumentMeta,
  saveDocument,
} from '@/utils/documentStore';

function isMessageWithType(message, type) {
  return (
    typeof message === 'object' &&
    message !== null &&
    'type' in message &&
    message.type === type
  );
}

function asString(value, fallback = '') {
  return typeof value === 'string' ? value.trim() : fallback;
}

function normalizeBackendProfile(rawProfile, existing = null) {
  const fullName = asString(
    rawProfile.full_name,
    existing?.full_name ?? DEFAULT_SYNTHETIC_PROFILE.full_name,
  );
  const nameParts = fullName.split(/\s+/).filter(Boolean);
  const derivedFirst = nameParts[0] ?? '';
  const derivedLast =
    nameParts.length > 1 ? nameParts.slice(1).join(' ') : '';

  const locationStr = asString(rawProfile.location);
  const locationParts = locationStr
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);

  const rawPhone =
    asString(rawProfile.phone_number) || asString(rawProfile.phone);

  return {
    first_name: asString(
      rawProfile.first_name,
      derivedFirst || existing?.first_name || '',
    ),
    middle_name:
      typeof rawProfile.middle_name === 'string'
        ? rawProfile.middle_name.trim()
        : existing?.middle_name,
    last_name: asString(
      rawProfile.last_name,
      derivedLast || existing?.last_name || '',
    ),
    full_name: fullName,
    email: asString(rawProfile.email, existing?.email ?? ''),
    phone_code: asString(rawProfile.phone_code, existing?.phone_code ?? '+91'),
    phone_number: rawPhone || existing?.phone_number || '',
    street_address: asString(
      rawProfile.street_address,
      existing?.street_address ?? '',
    ),
    city: asString(
      rawProfile.city,
      locationParts[0] || existing?.city || '',
    ),
    state: asString(rawProfile.state, existing?.state ?? ''),
    pincode: asString(rawProfile.pincode, existing?.pincode ?? ''),
    country: asString(
      rawProfile.country,
      locationParts[1] || existing?.country || '',
    ),
    linkedin_url: asString(
      rawProfile.linkedin_url,
      existing?.linkedin_url ?? '',
    ),
    github_url: asString(rawProfile.github_url, existing?.github_url ?? ''),
    portfolio_url: asString(
      rawProfile.portfolio_url,
      existing?.portfolio_url ?? '',
    ),
    current_company:
      asString(rawProfile.current_company) || existing?.current_company,
    current_title:
      asString(rawProfile.current_title) ||
      asString(rawProfile.headline) ||
      existing?.current_title,
  };
}

function normalizeWorkExperiences(rawList) {
  const results = [];
  for (const item of rawList) {
    if (typeof item !== 'object' || item === null) {
      continue;
    }
    const companyName = asString(item.company_name) || asString(item.company);
    const jobTitle = asString(item.job_title) || asString(item.title);
    if (!companyName && !jobTitle) {
      continue;
    }

    const highlights = Array.isArray(item.highlights)
      ? item.highlights.filter((h) => typeof h === 'string').join(' ')
      : '';
    const isCurrent = Boolean(item.is_current_role ?? item.is_current);

    results.push({
      company_name: companyName,
      job_title: jobTitle,
      location: asString(item.location),
      start_date: asString(item.start_date),
      end_date: asString(item.end_date, isCurrent ? 'Present' : ''),
      is_current_role: isCurrent,
      summary_text: asString(item.summary_text, highlights),
    });
  }
  return results;
}

async function persistSyncedProfile(rawProfile, rawExperiences) {
  if (!rawProfile) {
    return { profile: null, workExperiencesCount: 0 };
  }

  const stored = await browser.storage.local.get(STORAGE_KEY_PROFILE);
  const existing =
    typeof stored[STORAGE_KEY_PROFILE] === 'object' &&
    stored[STORAGE_KEY_PROFILE] !== null
      ? stored[STORAGE_KEY_PROFILE]
      : null;

  const normalizedProfile = normalizeBackendProfile(rawProfile, existing);
  const updates = {
    [STORAGE_KEY_PROFILE]: normalizedProfile,
  };

  const nestedExperiences = Array.isArray(rawProfile.work_experiences)
    ? rawProfile.work_experiences
    : undefined;
  const sourceExperiences = rawExperiences ?? nestedExperiences;
  let workExperiencesCount = 0;

  if (Array.isArray(sourceExperiences)) {
    const normalizedExp = normalizeWorkExperiences(sourceExperiences);
    updates[STORAGE_KEY_WORK_EXPERIENCES] = normalizedExp;
    workExperiencesCount = normalizedExp.length;
  }

  await browser.storage.local.set(updates);
  return { profile: normalizedProfile, workExperiencesCount };
}

async function readQueuedEditBatches() {
  const stored = await browser.storage.local.get(STORAGE_KEY_QUEUED_EDITS);
  const raw = stored[STORAGE_KEY_QUEUED_EDITS];
  if (!Array.isArray(raw)) {
    return [];
  }
  return raw.filter(
    (b) =>
      typeof b === 'object' &&
      b !== null &&
      typeof b.portal_domain === 'string' &&
      Array.isArray(b.edits),
  );
}

async function enqueueOfflineEdits(portalDomain, newEdits) {
  const existing = await readQueuedEditBatches();
  const nowIso = new Date().toISOString();

  const existingBatchIndex = existing.findIndex(
    (b) => b.portal_domain === portalDomain,
  );

  if (existingBatchIndex >= 0) {
    const currentBatch = existing[existingBatchIndex];
    if (currentBatch) {
      const mergedByLabel = new Map();
      for (const edit of currentBatch.edits) {
        mergedByLabel.set(edit.label_text.trim().toLowerCase(), edit);
      }
      for (const edit of newEdits) {
        mergedByLabel.set(edit.label_text.trim().toLowerCase(), edit);
      }
      existing[existingBatchIndex] = {
        portal_domain: portalDomain,
        edits: Array.from(mergedByLabel.values()),
        queued_at: nowIso,
      };
    }
  } else {
    const deduped = new Map();
    for (const edit of newEdits) {
      deduped.set(edit.label_text.trim().toLowerCase(), edit);
    }
    existing.push({
      portal_domain: portalDomain,
      edits: Array.from(deduped.values()),
      queued_at: nowIso,
    });
  }

  await browser.storage.local.set({ [STORAGE_KEY_QUEUED_EDITS]: existing });
  return existing.reduce((sum, batch) => sum + batch.edits.length, 0);
}

export default defineBackground(() => {
  console.log('[HireLoop] Background service worker ready');

  browser.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    // --- IndexedDB Document Handlers (Module E5) ---
    if (isMessageWithType(message, 'HIRELOOP_SAVE_DOCUMENT')) {
      (async () => {
        try {
          const { doc_type, file_name, base64_data } = message.payload;
          const bytes = base64ToUint8Array(base64_data);
          const buffer = bytes.buffer.slice(
            bytes.byteOffset,
            bytes.byteOffset + bytes.byteLength,
          );
          const meta = await saveDocument(doc_type, file_name, buffer);
          sendResponse({ ok: true, meta });
        } catch (error) {
          const errorMessage =
            error instanceof Error
              ? error.message
              : 'Failed to save PDF document';
          console.error('[HireLoop] Document save error:', error);
          sendResponse({ ok: false, error: errorMessage });
        }
      })();
      return true;
    }

    if (isMessageWithType(message, 'HIRELOOP_GET_DOCUMENT_META')) {
      (async () => {
        try {
          const documents = await listDocumentMeta();
          sendResponse({ ok: true, documents });
        } catch (error) {
          const errorMessage =
            error instanceof Error
              ? error.message
              : 'Failed to list PDF documents';
          sendResponse({ ok: false, error: errorMessage });
        }
      })();
      return true;
    }

    if (isMessageWithType(message, 'HIRELOOP_GET_DOCUMENT_DATA')) {
      (async () => {
        try {
          const document = await getDocumentData(message.doc_type);
          sendResponse({ ok: true, document });
        } catch (error) {
          const errorMessage =
            error instanceof Error
              ? error.message
              : 'Failed to retrieve PDF document';
          sendResponse({ ok: false, error: errorMessage });
        }
      })();
      return true;
    }

    if (isMessageWithType(message, 'HIRELOOP_CLEAR_DOCUMENTS')) {
      (async () => {
        try {
          await clearDocuments();
          sendResponse({ ok: true });
        } catch (error) {
          const errorMessage =
            error instanceof Error
              ? error.message
              : 'Failed to clear stored PDF documents';
          sendResponse({ ok: false, error: errorMessage });
        }
      })();
      return true;
    }

    // --- API Config & Health Handlers (Module E6) ---
    if (isMessageWithType(message, 'HIRELOOP_GET_API_CONFIG')) {
      (async () => {
        try {
          const config = await getApiConfig();
          sendResponse({ ok: true, config });
        } catch (error) {
          sendResponse({
            ok: false,
            error:
              error instanceof Error
                ? error.message
                : 'Failed to load API config',
          });
        }
      })();
      return true;
    }

    if (isMessageWithType(message, 'HIRELOOP_SAVE_API_CONFIG')) {
      (async () => {
        try {
          const config = await saveApiConfig(message.config);
          sendResponse({ ok: true, config });
        } catch (error) {
          sendResponse({
            ok: false,
            error:
              error instanceof Error
                ? error.message
                : 'Failed to save API config',
          });
        }
      })();
      return true;
    }

    if (isMessageWithType(message, 'HIRELOOP_CHECK_HEALTH')) {
      (async () => {
        const health = await checkBackendHealth();
        sendResponse({ ok: true, health });
      })();
      return true;
    }

    // --- FastAPI v1 Endpoints (Module E6) ---
    if (isMessageWithType(message, 'HIRELOOP_API_MAP_FIELDS')) {
      (async () => {
        try {
          const data = await callMapFields(message.payload);
          sendResponse({ ok: true, data });
        } catch (error) {
          const errorMessage =
            error instanceof Error
              ? error.message
              : 'Backend mapping request failed';
          console.warn('[HireLoop] /api/v1/map-fields offline/error:', error);
          sendResponse({ ok: false, offline: true, error: errorMessage });
        }
      })();
      return true;
    }

    if (isMessageWithType(message, 'HIRELOOP_API_LEARN_EDITS')) {
      (async () => {
        try {
          const response = await callLearnEdits(message.payload);
          sendResponse({ ok: true, mode: 'SYNCED', response });
        } catch (error) {
          console.warn(
            '[HireLoop] /api/v1/learn-edits unreachable; queuing locally:',
            error,
          );
          try {
            const queued_count = await enqueueOfflineEdits(
              message.payload.portal_domain,
              message.payload.edits,
            );
            sendResponse({ ok: true, mode: 'QUEUED_OFFLINE', queued_count });
          } catch (queueError) {
            sendResponse({
              ok: false,
              error:
                queueError instanceof Error
                  ? queueError.message
                  : 'Failed to queue edits locally',
            });
          }
        }
      })();
      return true;
    }

    if (isMessageWithType(message, 'HIRELOOP_API_SYNC_PROFILE')) {
      (async () => {
        try {
          const payload = await callSyncProfile();
          const { profile, workExperiencesCount } = await persistSyncedProfile(
            payload.profile,
            payload.work_experiences,
          );
          if (!profile) {
            sendResponse({
              ok: false,
              error: 'Backend returned an empty profile response',
            });
            return;
          }
          sendResponse({
            ok: true,
            profile,
            work_experiences_count: workExperiencesCount,
          });
        } catch (error) {
          sendResponse({
            ok: false,
            error:
              error instanceof Error
                ? error.message
                : 'Failed to sync profile from backend',
          });
        }
      })();
      return true;
    }

    if (isMessageWithType(message, 'HIRELOOP_API_UPLOAD_RESUME')) {
      (async () => {
        try {
          const payload = await callUploadResume(
            message.doc_type,
            message.file_name,
            message.base64_data,
          );
          const { profile } = await persistSyncedProfile(
            payload.profile,
            payload.work_experiences,
          );
          sendResponse({
            ok: true,
            candidate_id: payload.candidate_id,
            chunks_indexed: payload.chunks_indexed,
            profile_synced: profile !== null,
          });
        } catch (error) {
          sendResponse({
            ok: false,
            error:
              error instanceof Error
                ? error.message
                : 'Failed to upload resume to backend',
          });
        }
      })();
      return true;
    }

    // --- Offline Self-Learning Queue Handlers (Module E6) ---
    if (isMessageWithType(message, 'HIRELOOP_GET_QUEUED_EDITS')) {
      (async () => {
        try {
          const batches = await readQueuedEditBatches();
          sendResponse({ ok: true, batches });
        } catch (error) {
          sendResponse({
            ok: false,
            error:
              error instanceof Error
                ? error.message
                : 'Failed to read queued edits',
          });
        }
      })();
      return true;
    }

    if (isMessageWithType(message, 'HIRELOOP_FLUSH_QUEUED_EDITS')) {
      (async () => {
        try {
          const batches = await readQueuedEditBatches();
          let flushedBatches = 0;
          let savedEdits = 0;
          const remainingBatches = [];

          for (const batch of batches) {
            try {
              const res = await callLearnEdits({
                portal_domain: batch.portal_domain,
                edits: batch.edits,
              });
              flushedBatches += 1;
              savedEdits += res.saved_count;
            } catch {
              remainingBatches.push(batch);
            }
          }

          await browser.storage.local.set({
            [STORAGE_KEY_QUEUED_EDITS]: remainingBatches,
          });

          sendResponse({
            ok: true,
            flushed_batches: flushedBatches,
            saved_edits: savedEdits,
            remaining_batches: remainingBatches,
          });
        } catch (error) {
          sendResponse({
            ok: false,
            error:
              error instanceof Error
                ? error.message
                : 'Failed to flush queued edits',
          });
        }
      })();
      return true;
    }

    if (isMessageWithType(message, 'HIRELOOP_CLEAR_QUEUED_EDITS')) {
      (async () => {
        try {
          await browser.storage.local.remove(STORAGE_KEY_QUEUED_EDITS);
          sendResponse({ ok: true });
        } catch (error) {
          sendResponse({
            ok: false,
            error:
              error instanceof Error
                ? error.message
                : 'Failed to clear queued edits',
          });
        }
      })();
      return true;
    }

    return undefined;
  });
});
