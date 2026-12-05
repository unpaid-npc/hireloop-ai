import {
  base64ToUint8Array,
  MAX_PDF_SIZE_BYTES,
  validatePdfBytes,
} from './documentStore.js';

const COVER_LETTER_REGEX = /cover\s*letter/i;
const RESUME_REGEX = /\b(?:resume|cv|curriculum\s*vitae)\b/i;

export function classifyFileInput(field) {
  const haystack =
    `${field.label_text || ''} ${field.automation_id || ''} ${field.section_header || ''}`.trim();
  if (!haystack) {
    return null;
  }

  if (COVER_LETTER_REGEX.test(haystack)) {
    return 'cover_letter';
  }

  if (RESUME_REGEX.test(haystack)) {
    return 'resume';
  }

  return null;
}

function inferDocumentMimeType(fileName, providedMime) {
  if (typeof providedMime === 'string' && providedMime.trim().length > 0) {
    return providedMime.trim();
  }
  const lower = String(fileName || '').trim().toLowerCase();
  if (lower.endsWith('.docx')) {
    return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  }
  if (lower.endsWith('.txt')) {
    return 'text/plain';
  }
  return 'application/pdf';
}

/**
 * Attaches a validated document (.pdf, .docx, .txt) to an <input type="file">
 * using the DataTransfer API and dispatches bubbling input/change events.
 */
export function attachPdfToFileInput(
  fileInput,
  base64Data,
  fileName,
  mimeType = '',
) {
  if (
    !(fileInput instanceof HTMLInputElement) ||
    fileInput.type.toLowerCase() !== 'file' ||
    fileInput.disabled
  ) {
    return false;
  }

  try {
    const bytes = base64ToUint8Array(base64Data);
    const effectiveMime = inferDocumentMimeType(fileName, mimeType);
    const isPdf =
      effectiveMime.toLowerCase() === 'application/pdf' ||
      String(fileName || '').trim().toLowerCase().endsWith('.pdf');

    if (isPdf) {
      validatePdfBytes(bytes);
    } else if (bytes.byteLength === 0 || bytes.byteLength > MAX_PDF_SIZE_BYTES) {
      throw new Error('Document file is empty or exceeds the 5 MB size limit.');
    }

    const safeBytes = new Uint8Array(bytes.byteLength);
    safeBytes.set(bytes);

    const blob = new Blob([safeBytes], { type: effectiveMime });
    const file = new File([blob], fileName, {
      type: effectiveMime,
      lastModified: Date.now(),
    });

    const dataTransfer = new DataTransfer();
    dataTransfer.items.add(file);
    fileInput.files = dataTransfer.files;

    fileInput.dispatchEvent(
      new Event('input', { bubbles: true, cancelable: true }),
    );
    fileInput.dispatchEvent(
      new Event('change', { bubbles: true, cancelable: true }),
    );

    return Boolean(fileInput.files && fileInput.files.length > 0);
  } catch (error) {
    console.error('[HireLoop] Failed to attach document via DataTransfer:', error);
    return false;
  }
}
