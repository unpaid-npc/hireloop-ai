import {
  base64ToUint8Array,
  clearDocuments,
  getDocumentData,
  listDocumentMeta,
  saveDocument,
} from '@/utils/documentStore';
import type {
  ClearDocumentsRequest,
  ClearDocumentsResponse,
  GetDocumentDataRequest,
  GetDocumentDataResponse,
  GetDocumentMetaRequest,
  GetDocumentMetaResponse,
  SaveDocumentRequest,
  SaveDocumentResponse,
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

function isSaveDocumentRequest(message: unknown): message is SaveDocumentRequest {
  return isMessageWithType(message, 'HIRELOOP_SAVE_DOCUMENT');
}

function isGetDocumentMetaRequest(
  message: unknown,
): message is GetDocumentMetaRequest {
  return isMessageWithType(message, 'HIRELOOP_GET_DOCUMENT_META');
}

function isGetDocumentDataRequest(
  message: unknown,
): message is GetDocumentDataRequest {
  return isMessageWithType(message, 'HIRELOOP_GET_DOCUMENT_DATA');
}

function isClearDocumentsRequest(
  message: unknown,
): message is ClearDocumentsRequest {
  return isMessageWithType(message, 'HIRELOOP_CLEAR_DOCUMENTS');
}

export default defineBackground(() => {
  console.log('[HireLoop] Background service worker ready');

  browser.runtime.onMessage.addListener(
    (
      message: unknown,
      _sender: Browser.runtime.MessageSender,
      sendResponse: (
        response:
          | SaveDocumentResponse
          | GetDocumentMetaResponse
          | GetDocumentDataResponse
          | ClearDocumentsResponse,
      ) => void,
    ) => {
      if (isSaveDocumentRequest(message)) {
        void (async () => {
          try {
            const { doc_type, file_name, base64_data } = message.payload;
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

      if (isGetDocumentMetaRequest(message)) {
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

      if (isGetDocumentDataRequest(message)) {
        void (async () => {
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

      if (isClearDocumentsRequest(message)) {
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

      return undefined;
    },
  );
});
