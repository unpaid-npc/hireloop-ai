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
import type {
  ApiLearnEditsRequest,
  ApiLearnEditsResponse,
  ApiMapFieldsRequest,
  ApiMapFieldsResponse,
  ApiSyncProfileRequest,
  ApiSyncProfileResponse,
  ApiUploadResumeRequest,
  ApiUploadResumeResponse,
  CandidateLocalProfile,
  CheckHealthRequest,
  CheckHealthResponse,
  ClearDocumentsRequest,
  ClearDocumentsResponse,
  ClearQueuedEditsRequest,
  ClearQueuedEditsResponse,
  FlushQueuedEditsRequest,
  FlushQueuedEditsResponse,
  GetApiConfigRequest,
  GetApiConfigResponse,
  GetDocumentDataRequest,
  GetDocumentDataResponse,
  GetDocumentMetaRequest,
  GetDocumentMetaResponse,
  GetQueuedEditsRequest,
  GetQueuedEditsResponse,
  LearnedEditItem,
  QueuedEditBatch,
  SaveApiConfigRequest,
  SaveApiConfigResponse,
  SaveDocumentRequest,
  SaveDocumentResponse,
  WorkExperienceItem,
} from '@/utils/types';

function isMessageWithType(
  message: unknown,
  type: string,
): message is { type: string } {
  return (
    typeof message === 'object' &&
    message !== null &&
    'type' in message &&
    (message as { type?: unknown }).type === type
  );
}

function asString(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value.trim() : fallback;
}

function normalizeBackendProfile(
  rawProfile: Record<string, unknown>,
  existing?: CandidateLocalProfile | null,
): CandidateLocalProfile {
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

  const rawPhone = asString(rawProfile.phone_number) || asString(rawProfile.phone);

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

function normalizeWorkExperiences(rawList: unknown[]): WorkExperienceItem[] {
  const results: WorkExperienceItem[] = [];
  for (const item of rawList) {
    if (typeof item !== 'object' || item === null) {
      continue;
    }
    const rec = item as Record<string, unknown>;
    const companyName =
      asString(rec.company_name) || asString(rec.company);
    const jobTitle = asString(rec.job_title) || asString(rec.title);
    if (!companyName && !jobTitle) {
      continue;
    }

    const highlights = Array.isArray(rec.highlights)
      ? rec.highlights
          .filter((h): h is string => typeof h === 'string')
          .join(' ')
      : '';
    const isCurrent = Boolean(rec.is_current_role ?? rec.is_current);

    results.push({
      company_name: companyName,
      job_title: jobTitle,
      location: asString(rec.location),
      start_date: asString(rec.start_date),
      end_date: asString(rec.end_date, isCurrent ? 'Present' : ''),
      is_current_role: isCurrent,
      summary_text: asString(rec.summary_text, highlights),
    });
  }
  return results;
}

async function persistSyncedProfile(
  rawProfile?: Record<string, unknown>,
  rawExperiences?: unknown[],
): Promise<{
  profile: CandidateLocalProfile | null;
  workExperiencesCount: number;
}> {
  if (!rawProfile) {
    return { profile: null, workExperiencesCount: 0 };
  }

  const stored = await browser.storage.local.get(STORAGE_KEY_PROFILE);
  const existing =
    typeof stored[STORAGE_KEY_PROFILE] === 'object' &&
    stored[STORAGE_KEY_PROFILE] !== null
      ? (stored[STORAGE_KEY_PROFILE] as CandidateLocalProfile)
      : null;

  const normalizedProfile = normalizeBackendProfile(rawProfile, existing);
  const updates: Record<string, unknown> = {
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

async function readQueuedEditBatches(): Promise<QueuedEditBatch[]> {
  const stored = await browser.storage.local.get(STORAGE_KEY_QUEUED_EDITS);
  const raw = stored[STORAGE_KEY_QUEUED_EDITS];
  if (!Array.isArray(raw)) {
    return [];
  }
  return raw.filter(
    (b): b is QueuedEditBatch =>
      typeof b === 'object' &&
      b !== null &&
      typeof (b as Record<string, unknown>).portal_domain === 'string' &&
      Array.isArray((b as Record<string, unknown>).edits),
  );
}

async function enqueueOfflineEdits(
  portalDomain: string,
  newEdits: LearnedEditItem[],
): Promise<number> {
  const existing = await readQueuedEditBatches();
  const nowIso = new Date().toISOString();

  const existingBatchIndex = existing.findIndex(
    (b) => b.portal_domain === portalDomain,
  );

  if (existingBatchIndex >= 0) {
    const currentBatch = existing[existingBatchIndex];
    if (currentBatch) {
      const mergedByLabel = new Map<string, LearnedEditItem>();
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
    const deduped = new Map<string, LearnedEditItem>();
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

type BackgroundResponse =
  | SaveDocumentResponse
  | GetDocumentMetaResponse
  | GetDocumentDataResponse
  | ClearDocumentsResponse
  | GetApiConfigResponse
  | SaveApiConfigResponse
  | CheckHealthResponse
  | ApiMapFieldsResponse
  | ApiLearnEditsResponse
  | ApiUploadResumeResponse
  | ApiSyncProfileResponse
  | GetQueuedEditsResponse
  | FlushQueuedEditsResponse
  | ClearQueuedEditsResponse;

export default defineBackground(() => {
  console.log('[HireLoop] Background service worker ready');

  browser.runtime.onMessage.addListener(
    (
      message: unknown,
      _sender: Browser.runtime.MessageSender,
      sendResponse: (response: BackgroundResponse) => void,
    ) => {
      // --- IndexedDB Document Handlers (Module E5) ---
      if (isMessageWithType(message, 'HIRELOOP_SAVE_DOCUMENT')) {
        const req = message as SaveDocumentRequest;
        void (async () => {
          try {
            const { doc_type, file_name, base64_data } = req.payload;
            const bytes = base64ToUint8Array(base64_data);
            const buffer = bytes.buffer.slice(
              bytes.byteOffset,
              bytes.byteOffset + bytes.byteLength,
            ) as ArrayBuffer;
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
        const _req = message as GetDocumentMetaRequest;
        void _req;
        void (async () => {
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
        const req = message as GetDocumentDataRequest;
        void (async () => {
          try {
            const document = await getDocumentData(req.doc_type);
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
        const _req = message as ClearDocumentsRequest;
        void _req;
        void (async () => {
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
        const _req = message as GetApiConfigRequest;
        void _req;
        void (async () => {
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
        const req = message as SaveApiConfigRequest;
        void (async () => {
          try {
            const config = await saveApiConfig(req.config);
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
        const _req = message as CheckHealthRequest;
        void _req;
        void (async () => {
          const health = await checkBackendHealth();
          sendResponse({ ok: true, health });
        })();
        return true;
      }

      // --- FastAPI v1 Endpoints (Module E6) ---
      if (isMessageWithType(message, 'HIRELOOP_API_MAP_FIELDS')) {
        const req = message as ApiMapFieldsRequest;
        void (async () => {
          try {
            const data = await callMapFields(req.payload);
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
        const req = message as ApiLearnEditsRequest;
        void (async () => {
          try {
            const response = await callLearnEdits(req.payload);
            sendResponse({ ok: true, mode: 'SYNCED', response });
          } catch (error) {
            console.warn(
              '[HireLoop] /api/v1/learn-edits unreachable; queuing locally:',
              error,
            );
            try {
              const queued_count = await enqueueOfflineEdits(
                req.payload.portal_domain,
                req.payload.edits,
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
        const _req = message as ApiSyncProfileRequest;
        void _req;
        void (async () => {
          try {
            const payload = await callSyncProfile();
            const { profile, workExperiencesCount } =
              await persistSyncedProfile(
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
        const req = message as ApiUploadResumeRequest;
        void (async () => {
          try {
            const payload = await callUploadResume(
              req.doc_type,
              req.file_name,
              req.base64_data,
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
        const _req = message as GetQueuedEditsRequest;
        void _req;
        void (async () => {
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
        const _req = message as FlushQueuedEditsRequest;
        void _req;
        void (async () => {
          try {
            const batches = await readQueuedEditBatches();
            let flushedBatches = 0;
            let savedEdits = 0;
            const remainingBatches: QueuedEditBatch[] = [];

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
        const _req = message as ClearQueuedEditsRequest;
        void _req;
        void (async () => {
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
    },
  );
});
