import { base64ToUint8Array, validatePdfBytes } from './documentStore';
import type { DistilledField, DocumentType } from './types';

const COVER_LETTER_REGEX = /cover\s*letter/i;
const RESUME_REGEX = /\b(?:resume|cv|curriculum\s*vitae)\b/i;

export function classifyFileInput(field: DistilledField): DocumentType | null {
  const haystack = `${field.label_text} ${field.automation_id}`.trim();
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

export function attachPdfToFileInput(
  fileInput: HTMLInputElement,
  base64PdfData: string,
  fileName: string,
): boolean {
  if (
    !(fileInput instanceof HTMLInputElement) ||
    fileInput.type.toLowerCase() !== 'file' ||
    fileInput.disabled
  ) {
    return false;
  }

  try {
    const bytes = base64ToUint8Array(base64PdfData);
    validatePdfBytes(bytes);

    const safeBytes = new Uint8Array(bytes.byteLength);
    safeBytes.set(bytes);

    const blob = new Blob([safeBytes], { type: 'application/pdf' });
    const file = new File([blob], fileName, {
      type: 'application/pdf',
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
    console.error('[HireLoop] Failed to attach PDF via DataTransfer:', error);
    return false;
  }
}
