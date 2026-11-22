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

export interface ScanDomRequest {
  type: 'HIRELOOP_SCAN_DOM';
}

export type ScanDomResponse =
  | { ok: true; result: DistillResult }
  | { ok: false; error: string };
