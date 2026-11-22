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

export interface AutoFillSummary {
  auto_filled_count: number;
  ghost_text_count: number;
  manual_amber_count: number;
  file_pending_count: number;
  files_attached_count: number;
  repeaters_filled_count: number;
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
