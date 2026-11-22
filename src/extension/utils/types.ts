export type FieldType =
  | 'text'
  | 'email'
  | 'tel'
  | 'url'
  | 'number'
  | 'date'
  | 'textarea'
  | 'select'
  | 'radio'
  | 'checkbox'
  | 'combobox'
  | 'file';

export interface DistilledField {
  field_uid: string;
  label_text: string;
  section_header: string;
  field_type: FieldType;
  automation_id: string;
  options: string[];
  required: boolean;
}

export interface DistillResult {
  portal_domain: string;
  fields: DistilledField[];
  estimated_tokens: number;
  skipped_hidden_count: number;
  skipped_sensitive_count: number;
}

export interface CandidateLocalProfile {
  first_name: string;
  middle_name?: string;
  last_name: string;
  full_name: string;
  email: string;
  phone_code: string;
  phone_number: string;
  street_address: string;
  city: string;
  state: string;
  pincode: string;
  country: string;
  linkedin_url: string;
  github_url: string;
  portfolio_url: string;
  current_company?: string;
  current_title?: string;
}

export interface WorkExperienceItem {
  company_name: string;
  job_title: string;
  location: string;
  start_date: string;
  end_date: string;
  is_current_role: boolean;
  summary_text: string;
}

export type DocumentType = 'resume' | 'cover_letter';

export interface StoredDocumentMeta {
  doc_type: DocumentType;
  file_name: string;
  size_bytes: number;
  updated_at: string;
}

export interface StoredDocumentPayload {
  doc_type: DocumentType;
  file_name: string;
  mime_type: 'application/pdf';
  base64_data: string;
}

export interface ApiConfig {
  base_url: string;
  auth_token: string;
}

export interface HealthCheckResult {
  reachable: boolean;
  status?: string;
  postgres?: boolean;
  redis?: boolean;
  llm_provider?: string;
  error?: string;
}

export type Tier1DecisionType =
  | 'TIER_1_MATCH'
  | 'GUARDRAIL_BLOCK'
  | 'FILE_UPLOAD'
  | 'UNRESOLVED_BACKEND';

export type Tier1ActionType =
  | 'AUTO_FILL'
  | 'NEEDS_USER_INPUT'
  | 'PENDING_BACKEND'
  | 'FILE_UPLOAD';

export interface EvaluatedField {
  field: DistilledField;
  decision: Tier1DecisionType;
  matched_key?: keyof CandidateLocalProfile;
  proposed_value?: string;
  confidence_score: number;
  action: Tier1ActionType;
  reason?: string;
}

export interface Tier1PipelineResult {
  portal_domain: string;
  total_fields: number;
  evaluated_fields: EvaluatedField[];
  unresolved_fields: DistilledField[];
  tier1_matched_count: number;
  guardrail_blocked_count: number;
  file_upload_count: number;
  unresolved_count: number;
  skipped_hidden_count: number;
  skipped_sensitive_count: number;
  raw_estimated_tokens: number;
  backend_estimated_tokens: number;
  tier1_elapsed_ms: number;
}

export type FieldResolutionAction =
  | 'AUTO_FILL'
  | 'GHOST_TEXT'
  | 'NEEDS_USER_INPUT';

export interface FieldResolutionItem {
  field_uid: string;
  proposed_value: string | null;
  confidence_score: number;
  action: FieldResolutionAction;
  badge_note?: string;
}

export interface BackendMappedField {
  field_uid: string;
  proposed_value: string | null;
  confidence_score: number;
  action: FieldResolutionAction;
  tier_used?: string;
  supporting_evidence_id?: string | null;
}

export interface MapFieldsRequestPayload {
  portal_domain: string;
  fields: DistilledField[];
}

export interface MapFieldsResponsePayload {
  mapped_fields: BackendMappedField[];
}

export interface LearnedEditItem {
  label_text: string;
  field_type: FieldType;
  initial_ai_value: string | null;
  final_user_value: string;
}

export interface LearnEditsRequestPayload {
  portal_domain: string;
  edits: LearnedEditItem[];
}

export interface LearnEditsResponsePayload {
  saved_count: number;
  skipped_sensitive_count: number;
}

export interface QueuedEditBatch {
  portal_domain: string;
  edits: LearnedEditItem[];
  queued_at: string;
}

export interface AutoFillSummary {
  auto_filled_count: number;
  ghost_text_count: number;
  manual_amber_count: number;
  file_pending_count: number;
  files_attached_count: number;
  repeaters_filled_count: number;
  backend_status: 'ONLINE' | 'OFFLINE' | 'SKIPPED';
  backend_mapped_count: number;
  tier1_elapsed_ms: number;
  backend_estimated_tokens: number;
  total_fields: number;
}

export interface ScanDomRequest {
  type: 'HIRELOOP_SCAN_DOM';
}

export type ScanDomResponse =
  | { ok: true; result: DistillResult }
  | { ok: false; error: string };

export interface RunTier1Request {
  type: 'HIRELOOP_SCAN_AND_TIER1';
}

export type RunTier1Response =
  | { ok: true; result: Tier1PipelineResult }
  | { ok: false; error: string };

export interface AutoFillRequest {
  type: 'HIRELOOP_AUTO_FILL';
  simulateGhostOnLocalhost?: boolean;
}

export type AutoFillResponse =
  | { ok: true; summary: AutoFillSummary; pipeline: Tier1PipelineResult }
  | { ok: false; error: string };

export interface ClearHighlightsRequest {
  type: 'HIRELOOP_CLEAR_HIGHLIGHTS';
}

export interface ClearHighlightsResponse {
  ok: true;
}

export interface SaveDocumentRequest {
  type: 'HIRELOOP_SAVE_DOCUMENT';
  payload: StoredDocumentPayload;
}

export type SaveDocumentResponse =
  | { ok: true; meta: StoredDocumentMeta }
  | { ok: false; error: string };

export interface GetDocumentMetaRequest {
  type: 'HIRELOOP_GET_DOCUMENT_META';
}

export type GetDocumentMetaResponse =
  | { ok: true; documents: StoredDocumentMeta[] }
  | { ok: false; error: string };

export interface GetDocumentDataRequest {
  type: 'HIRELOOP_GET_DOCUMENT_DATA';
  doc_type: DocumentType;
}

export type GetDocumentDataResponse =
  | { ok: true; document: StoredDocumentPayload | null }
  | { ok: false; error: string };

export interface ClearDocumentsRequest {
  type: 'HIRELOOP_CLEAR_DOCUMENTS';
}

export type ClearDocumentsResponse =
  | { ok: true }
  | { ok: false; error: string };

export interface GetApiConfigRequest {
  type: 'HIRELOOP_GET_API_CONFIG';
}

export type GetApiConfigResponse =
  | { ok: true; config: ApiConfig }
  | { ok: false; error: string };

export interface SaveApiConfigRequest {
  type: 'HIRELOOP_SAVE_API_CONFIG';
  config: ApiConfig;
}

export type SaveApiConfigResponse =
  | { ok: true; config: ApiConfig }
  | { ok: false; error: string };

export interface CheckHealthRequest {
  type: 'HIRELOOP_CHECK_HEALTH';
}

export interface CheckHealthResponse {
  ok: true;
  health: HealthCheckResult;
}

export interface ApiMapFieldsRequest {
  type: 'HIRELOOP_API_MAP_FIELDS';
  payload: MapFieldsRequestPayload;
}

export type ApiMapFieldsResponse =
  | { ok: true; data: MapFieldsResponsePayload }
  | { ok: false; offline: boolean; error: string };

export interface ApiLearnEditsRequest {
  type: 'HIRELOOP_API_LEARN_EDITS';
  payload: LearnEditsRequestPayload;
}

export type ApiLearnEditsResponse =
  | { ok: true; mode: 'SYNCED'; response: LearnEditsResponsePayload }
  | { ok: true; mode: 'QUEUED_OFFLINE'; queued_count: number }
  | { ok: false; error: string };

export interface ApiUploadResumeRequest {
  type: 'HIRELOOP_API_UPLOAD_RESUME';
  doc_type: DocumentType;
  file_name: string;
  base64_data: string;
}

export type ApiUploadResumeResponse =
  | {
      ok: true;
      candidate_id?: string;
      chunks_indexed?: number;
      profile_synced: boolean;
    }
  | { ok: false; error: string };

export interface ApiSyncProfileRequest {
  type: 'HIRELOOP_API_SYNC_PROFILE';
}

export type ApiSyncProfileResponse =
  | {
      ok: true;
      profile: CandidateLocalProfile;
      work_experiences_count: number;
    }
  | { ok: false; error: string };

export interface GetQueuedEditsRequest {
  type: 'HIRELOOP_GET_QUEUED_EDITS';
}

export type GetQueuedEditsResponse =
  | { ok: true; batches: QueuedEditBatch[] }
  | { ok: false; error: string };

export interface FlushQueuedEditsRequest {
  type: 'HIRELOOP_FLUSH_QUEUED_EDITS';
}

export type FlushQueuedEditsResponse =
  | {
      ok: true;
      flushed_batches: number;
      saved_edits: number;
      remaining_batches: QueuedEditBatch[];
    }
  | { ok: false; error: string };

export interface ClearQueuedEditsRequest {
  type: 'HIRELOOP_CLEAR_QUEUED_EDITS';
}

export type ClearQueuedEditsResponse =
  | { ok: true }
  | { ok: false; error: string };
