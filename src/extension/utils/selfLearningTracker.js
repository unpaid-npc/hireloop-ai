import { queryDeepAllByFieldUid, queryDeepByFieldUid } from './domDistiller';
import { LEGAL_AND_SENSITIVE_REGEX } from './tier1Heuristics';

const MAX_EDIT_VALUE_LENGTH = 500;

export const OTP_AND_AUTH_SENSITIVE_REGEX =
  /(?:otp|one-time|verification\s*code|captcha|passcode|\bpin\b)/i;

function escapeCssValue(value) {
  if (typeof CSS !== 'undefined' && typeof CSS.escape === 'function') {
    return CSS.escape(value);
  }
  return value.replace(/([!"#$%&'()*+,./:;<=>?@[\\\]^`{|}~])/g, '\\$1');
}

function getRadioLabelText(radio) {
  const id = radio.getAttribute('id');
  if (id) {
    const label = document.querySelector(
      `label[for="${escapeCssValue(id)}"]`,
    );
    if (label?.textContent) {
      return label.textContent.trim();
    }
  }

  const wrappingLabel = radio.closest('label');
  if (wrappingLabel?.textContent) {
    return wrappingLabel.textContent.trim();
  }

  return (radio.getAttribute('aria-label') ?? radio.value).trim();
}

export function isExcludedFromLearning(field, el) {
  if (field.field_type === 'file') {
    return true;
  }

  if (
    LEGAL_AND_SENSITIVE_REGEX.test(field.label_text) ||
    LEGAL_AND_SENSITIVE_REGEX.test(field.automation_id)
  ) {
    return true;
  }

  if (
    OTP_AND_AUTH_SENSITIVE_REGEX.test(field.label_text) ||
    OTP_AND_AUTH_SENSITIVE_REGEX.test(field.automation_id)
  ) {
    return true;
  }

  if (!el) {
    return true;
  }

  if (el.hasAttribute('hidden') || el.hasAttribute('disabled') || el.hidden) {
    return true;
  }

  if (el instanceof HTMLInputElement) {
    const inputType = el.type.toLowerCase();
    if (
      inputType === 'password' ||
      inputType === 'file' ||
      inputType === 'hidden'
    ) {
      return true;
    }
  }

  return false;
}

export function readControlValue(el, fieldType) {
  if (el instanceof HTMLInputElement) {
    const inputType = el.type.toLowerCase();
    if (
      inputType === 'password' ||
      inputType === 'file' ||
      inputType === 'hidden'
    ) {
      return '';
    }

    if (inputType === 'checkbox') {
      return el.checked ? 'true' : '';
    }

    if (inputType === 'radio') {
      const uid = el.getAttribute('data-hl-uid');
      const radios = uid
        ? Array.from(
            document.querySelectorAll(
              `input[type="radio"][data-hl-uid="${escapeCssValue(uid)}"]`,
            ),
          )
        : [el];
      const checked = radios.find((r) => r.checked);
      return checked ? getRadioLabelText(checked) : '';
    }

    return el.value.trim();
  }

  if (el instanceof HTMLTextAreaElement) {
    return el.value.trim();
  }

  if (el instanceof HTMLSelectElement) {
    if (el.value.trim().length === 0) {
      return '';
    }
    const selectedOpt = el.selectedOptions[0];
    return (selectedOpt?.textContent ?? el.value).trim();
  }

  if (fieldType === 'radio') {
    const checkedNative = el.querySelector?.('input[type="radio"]:checked');
    if (checkedNative) {
      return getRadioLabelText(checkedNative);
    }
    const checkedAria = el.querySelector?.('[role="radio"][aria-checked="true"]');
    if (checkedAria) {
      return (
        checkedAria.getAttribute('aria-label') ||
        checkedAria.textContent ||
        ''
      ).trim();
    }
    return '';
  }

  return '';
}

export function captureFieldSnapshot(distilledFields) {
  const snapshot = new Map();

  for (const field of distilledFields) {
    const el = queryDeepByFieldUid(field.field_uid);
    if (isExcludedFromLearning(field, el) || !el) {
      continue;
    }
    snapshot.set(field.field_uid, readControlValue(el, field.field_type));
  }

  return snapshot;
}

/**
 * Confirmation-gated self-learning edit tracker.
 * Never transmits edits automatically — tracks diffs from initial post-fill values
 * and surfaces them via onPendingChange so the user explicitly clicks "Save to Memory".
 */
export class SelfLearningTracker {
  portalDomain = '';
  trackedFields = new Map();
  initialSnapshot = new Map();
  pendingEdits = new Map();
  listeners = [];
  onPendingChange = null;
  lastEmittedSignature = '';

  startTracking(portalDomain, distilledFields, initialSnapshot, onPendingChange) {
    this.stopTracking();

    this.portalDomain = portalDomain;
    this.initialSnapshot = new Map(initialSnapshot);
    this.onPendingChange = onPendingChange;

    for (const field of distilledFields) {
      const el = queryDeepByFieldUid(field.field_uid);
      if (isExcludedFromLearning(field, el) || !el) {
        continue;
      }

      this.trackedFields.set(field.field_uid, { field, element: el });

      const handler = () => {
        this.evaluateField(field.field_uid);
      };

      const targets = [el];
      if (field.field_type === 'radio') {
        const radios = queryDeepAllByFieldUid(field.field_uid);
        radios.forEach((radio) => {
          if (!targets.includes(radio)) {
            targets.push(radio);
          }
        });
      }

      for (const target of targets) {
        for (const eventName of ['input', 'change', 'blur']) {
          target.addEventListener(eventName, handler);
          this.listeners.push({ target, event: eventName, handler });
        }
      }
    }
  }

  evaluateField(fieldUid) {
    const entry = this.trackedFields.get(fieldUid);
    if (!entry) {
      return;
    }

    const { field, element } = entry;
    if (isExcludedFromLearning(field, element)) {
      this.pendingEdits.delete(fieldUid);
      this.emitIfChanged();
      return;
    }

    const rawCurrent = readControlValue(element, field.field_type);
    const trimmedCurrent = rawCurrent.trim();
    const initialVal = (this.initialSnapshot.get(fieldUid) ?? '').trim();

    if (trimmedCurrent.length === 0 || trimmedCurrent === initialVal) {
      this.pendingEdits.delete(fieldUid);
    } else {
      const cappedValue = trimmedCurrent.slice(0, MAX_EDIT_VALUE_LENGTH).trim();
      this.pendingEdits.set(fieldUid, {
        label_text: field.label_text,
        field_type: field.field_type,
        initial_ai_value: initialVal.length > 0 ? initialVal : null,
        final_user_value: cappedValue,
      });
    }

    this.emitIfChanged();
  }

  emitIfChanged() {
    const list = Array.from(this.pendingEdits.values());
    const signature = JSON.stringify(list);
    if (signature === this.lastEmittedSignature) {
      return;
    }
    this.lastEmittedSignature = signature;
    this.onPendingChange?.(list);
  }

  getPortalDomain() {
    return this.portalDomain;
  }

  getPendingEdits() {
    return Array.from(this.pendingEdits.values());
  }

  clearPending() {
    for (const [uid, entry] of this.trackedFields.entries()) {
      const current = readControlValue(entry.element, entry.field.field_type);
      this.initialSnapshot.set(uid, current.trim());
    }
    this.pendingEdits.clear();
    this.emitIfChanged();
  }

  stopTracking() {
    for (const bound of this.listeners) {
      bound.target.removeEventListener(bound.event, bound.handler);
    }
    this.listeners = [];
    this.trackedFields.clear();
    this.initialSnapshot.clear();
    this.pendingEdits.clear();
    this.lastEmittedSignature = '';
    const cb = this.onPendingChange;
    this.onPendingChange = null;
    cb?.([]);
  }
}
