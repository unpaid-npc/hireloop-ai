import type {
  DocumentType,
  StoredDocumentMeta,
  StoredDocumentPayload,
} from './types';

const DB_NAME = 'hireloop_docs_db';
const DB_VERSION = 1;
const STORE_NAME = 'documents';

export const MAX_PDF_SIZE_BYTES = 5 * 1024 * 1024;
const PDF_MAGIC_HEADER = [0x25, 0x50, 0x44, 0x46, 0x2d] as const; // %PDF-

interface StoredDocumentRecord {
  doc_type: DocumentType;
  file_name: string;
  mime_type: 'application/pdf';
  size_bytes: number;
  updated_at: string;
  data: ArrayBuffer;
}

export function validatePdfBytes(bytes: Uint8Array): void {
  if (bytes.byteLength === 0) {
    throw new Error('PDF file is empty.');
  }
  if (bytes.byteLength > MAX_PDF_SIZE_BYTES) {
    throw new Error('PDF file exceeds the 5 MB size limit.');
  }
  if (bytes.byteLength < PDF_MAGIC_HEADER.length) {
    throw new Error('Invalid PDF file: missing %PDF- header.');
  }
  for (let i = 0; i < PDF_MAGIC_HEADER.length; i += 1) {
    if (bytes[i] !== PDF_MAGIC_HEADER[i]) {
      throw new Error('Invalid PDF file: header must start with %PDF-.');
    }
  }
}

export function uint8ArrayToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
    let part = '';
    for (let j = 0; j < chunk.length; j += 1) {
      const byte = chunk[j];
      if (byte !== undefined) {
        part += String.fromCharCode(byte);
      }
    }
    binary += part;
  }
  return btoa(binary);
}

export function base64ToUint8Array(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function openDocumentsDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'doc_type' });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(request.error ?? new Error('Failed to open IndexedDB'));
  });
}

export async function saveDocument(
  docType: DocumentType,
  fileName: string,
  arrayBuffer: ArrayBuffer,
): Promise<StoredDocumentMeta> {
  const bytes = new Uint8Array(arrayBuffer);
  validatePdfBytes(bytes);

  const sanitizedFileName = fileName.trim() || `${docType}.pdf`;
  const updatedAt = new Date().toISOString();

  const record: StoredDocumentRecord = {
    doc_type: docType,
    file_name: sanitizedFileName,
    mime_type: 'application/pdf',
    size_bytes: bytes.byteLength,
    updated_at: updatedAt,
    data: arrayBuffer.slice(0),
  };

  const db = await openDocumentsDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () =>
        reject(tx.error ?? new Error('Failed to store PDF document'));
      tx.onabort = () =>
        reject(tx.error ?? new Error('PDF storage transaction aborted'));
    });
  } finally {
    db.close();
  }

  return {
    doc_type: record.doc_type,
    file_name: record.file_name,
    size_bytes: record.size_bytes,
    updated_at: record.updated_at,
  };
}

export async function getDocumentData(
  docType: DocumentType,
): Promise<StoredDocumentPayload | null> {
  const db = await openDocumentsDb();
  try {
    const record = await new Promise<StoredDocumentRecord | undefined>(
      (resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const store = tx.objectStore(STORE_NAME);
        const req = store.get(docType);
        req.onsuccess = () =>
          resolve(req.result as StoredDocumentRecord | undefined);
        req.onerror = () =>
          reject(req.error ?? new Error('Failed to read PDF document'));
      },
    );

    if (!record || !(record.data instanceof ArrayBuffer)) {
      return null;
    }

    return {
      doc_type: record.doc_type,
      file_name: record.file_name,
      mime_type: 'application/pdf',
      base64_data: uint8ArrayToBase64(new Uint8Array(record.data)),
    };
  } finally {
    db.close();
  }
}

export async function listDocumentMeta(): Promise<StoredDocumentMeta[]> {
  const db = await openDocumentsDb();
  try {
    const records = await new Promise<StoredDocumentRecord[]>(
      (resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const store = tx.objectStore(STORE_NAME);
        const req = store.getAll();
        req.onsuccess = () =>
          resolve((req.result as StoredDocumentRecord[]) ?? []);
        req.onerror = () =>
          reject(req.error ?? new Error('Failed to list PDF metadata'));
      },
    );

    return records.map((rec) => ({
      doc_type: rec.doc_type,
      file_name: rec.file_name,
      size_bytes: rec.size_bytes,
      updated_at: rec.updated_at,
    }));
  } finally {
    db.close();
  }
}

export async function clearDocuments(): Promise<void> {
  const db = await openDocumentsDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () =>
        reject(tx.error ?? new Error('Failed to clear stored PDF documents'));
    });
  } finally {
    db.close();
  }
}

function escapePdfText(input: string): string {
  const ascii = input.replace(/[^\x20-\x7E]/g, ' ');
  return ascii
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

function wrapLine(text: string, maxChars = 84): string[] {
  const trimmed = text.trim();
  if (trimmed.length <= maxChars) {
    return [trimmed];
  }

  const words = trimmed.split(/\s+/);
  const result: string[] = [];
  let current = '';

  for (const word of words) {
    if (!current) {
      current = word;
    } else if (current.length + 1 + word.length <= maxChars) {
      current += ` ${word}`;
    } else {
      result.push(current);
      current = word;
    }
  }

  if (current) {
    result.push(current);
  }
  return result;
}

/**
 * Generates a minimal, spec-compliant %PDF-1.4 binary with exact byte offsets
 * in pure TypeScript (zero external libraries).
 */
export function createSyntheticPdfBytes(
  title: string,
  lines: string[],
): Uint8Array {
  const encoder = new TextEncoder();

  const wrappedBody: string[] = [];
  for (const line of lines) {
    if (line.trim().length === 0) {
      wrappedBody.push('');
    } else {
      wrappedBody.push(...wrapLine(line, 84));
    }
  }

  const streamCommands: string[] = [
    'BT',
    '/F2 15 Tf',
    '50 742 Td',
    `(${escapePdfText(title)}) Tj`,
    '/F1 10.5 Tf',
    '15 TL',
    '0 -24 Td',
  ];

  for (let i = 0; i < wrappedBody.length && i < 44; i += 1) {
    const line = wrappedBody[i] ?? '';
    if (i > 0) {
      streamCommands.push('T*');
    }
    if (line.length > 0) {
      streamCommands.push(`(${escapePdfText(line)}) Tj`);
    }
  }

  streamCommands.push('ET');
  const streamBody = `${streamCommands.join('\n')}\n`;
  const streamByteLength = encoder.encode(streamBody).byteLength;

  const objects: string[] = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>\nendobj\n',
    '4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
    '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>\nendobj\n',
    `6 0 obj\n<< /Length ${streamByteLength} >>\nstream\n${streamBody}endstream\nendobj\n`,
  ];

  const chunks: Uint8Array[] = [];
  let offset = 0;

  const pushText = (text: string) => {
    const encoded = encoder.encode(text);
    chunks.push(encoded);
    offset += encoded.byteLength;
  };

  pushText('%PDF-1.4\n');

  const offsets: number[] = [];
  for (const obj of objects) {
    offsets.push(offset);
    pushText(obj);
  }

  const xrefOffset = offset;
  const xrefLines = [
    'xref',
    `0 ${objects.length + 1}`,
    '0000000000 65535 f ',
    ...offsets.map((off) => `${String(off).padStart(10, '0')} 00000 n `),
  ];

  pushText(`${xrefLines.join('\n')}\n`);
  pushText(
    `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`,
  );

  const totalLength = chunks.reduce((sum, c) => sum + c.byteLength, 0);
  const output = new Uint8Array(totalLength);
  let cursor = 0;
  for (const chunk of chunks) {
    output.set(chunk, cursor);
    cursor += chunk.byteLength;
  }

  return output;
}
