import { queryDeepAllByFieldUid, queryDeepByFieldUid } from './domDistiller.js';
import { LEGAL_AND_SENSITIVE_REGEX } from './tier1Heuristics.js';

const MAX_EDIT_VALUE_LENGTH = 500;

export const OTP_AND_AUTH_SENSITIVE_REGEX =
  /(?:otp|one-time|verification\s*code|captcha|passcode|\b(?:atm|card|upi|security)\s+pin\b|\bpin\s+number\b)/i;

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
  if (field.field_type === 'file' || field.field_type === 'password') {
    return true;
  }

  const descriptorParts = [
    field.label_text || '',
    field.automation_id || '',
  ];

  if (el) {
    descriptorParts.push(
      el.getAttribute?.('name') || '',
      el.getAttribute?.('id') || '',
      el.getAttribute?.('placeholder') || '',
      el.getAttribute?.('aria-label') || '',
    );

    const autocomplete = (el.getAttribute?.('autocomplete') || '')
      .trim()
      .toLowerCase();
    if (
      autocomplete === 'one-time-code' ||
      autocomplete === 'current-password' ||
      autocomplete === 'new-password' ||
      autocomplete.startsWith('cc-')
    ) {
      return true;
    }
  }

  const descriptor = descriptorParts.join(' ');
  if (
    LEGAL_AND_SENSITIVE_REGEX.test(descriptor) ||
    OTP_AND_AUTH_SENSITIVE_REGEX.test(descriptor)
  ) {
    return true;
  }

  if (!el) {
    return true;
  }

  if (el.hasAttribute('hidden') || el.hasAttribute('disabled') || el.hidden) {
    return true;
  }

  if (typeof HTMLInputElement !== 'undefined' && el instanceof HTMLInputElement) {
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

function isToggleButtonSelected(btn) {
  if (!btn) {
    return false;
  }
  if (
    btn.getAttribute?.('aria-pressed') === 'true' ||
    btn.getAttribute?.('aria-checked') === 'true' ||
    btn.getAttribute?.('data-selected') === 'true' ||
    btn.getAttribute?.('data-state') === 'checked' ||
    btn.getAttribute?.('data-hl-selected') === 'true'
  ) {
    return true;
  }
  const cls = String(btn.getAttribute?.('class') || '');
  return /(?:^|[\s_-])(?:active|selected|checked)(?:$|[\s_-])/i.test(cls);
}

function readReactSelectSelectedValue(el) {
  const container = el?.closest?.(
    '[class*="react-select"], [class*="auto-complete"], [class*="select__control"], [class*="select-shell"], [class*="-container"]',
  );
  if (!container || typeof container.querySelectorAll !== 'function') {
    return '';
  }

  const multiChips = Array.from(
    container.querySelectorAll(
      '[class*="multi-value__label"], [class*="multiValueLabel"]',
    ),
  )
    .map((node) => String(node.textContent || '').trim())
    .filter(Boolean);
  if (multiChips.length > 0) {
    return Array.from(new Set(multiChips)).join(', ');
  }

  const singleValue = container.querySelector?.(
    '[class*="single-value"], [class*="singleValue"]',
  );
  if (singleValue) {
    const text = String(singleValue.textContent || '').trim();
    if (text) {
      return text;
    }
  }

  return '';
}

export function readControlValue(el, fieldType) {
  if (
    el?.getAttribute?.('data-hl-control') === 'button-toggle-group' ||
    el?.hasAttribute?.('data-hl-toggle-option')
  ) {
    const buttons =
      el.tagName === 'BUTTON'
        ? [el]
        : Array.from(el.querySelectorAll?.('button') || []);
    const selected = buttons.find((btn) => isToggleButtonSelected(btn));
    if (selected) {
      return (
        selected.getAttribute?.('data-hl-toggle-option') ||
        selected.textContent ||
        ''
      ).trim();
    }
    return '';
  }

  const isInputNode =
    (typeof HTMLInputElement !== 'undefined' && el instanceof HTMLInputElement) ||
    el?.tagName === 'INPUT';
  if (isInputNode) {
    const inputType = String(el.type || 'text').toLowerCase();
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
      const uid = el.getAttribute?.('data-hl-uid');
      let radios = [el];
      if (uid) {
        const deepRadios = queryDeepAllByFieldUid(uid);
        if (deepRadios.length > 0) {
          radios = deepRadios;
        } else if (typeof document !== 'undefined') {
          const docRadios = Array.from(
            document.querySelectorAll(
              `input[type="radio"][data-hl-uid="${escapeCssValue(uid)}"]`,
            ),
          );
          if (docRadios.length > 0) {
            radios = docRadios;
          }
        }
      }
      const checked = radios.find((r) => r.checked);
      return checked ? getRadioLabelText(checked) : '';
    }

    const directValue = String(el.value || '').trim();
    if (directValue.length > 0) {
      return directValue;
    }
    return readReactSelectSelectedValue(el);
  }

  if (typeof HTMLTextAreaElement !== 'undefined' && el instanceof HTMLTextAreaElement) {
    return el.value.trim();
  }

  if (typeof HTMLSelectElement !== 'undefined' && el instanceof HTMLSelectElement) {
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
      const isButtonToggleGroup =
        el.getAttribute?.('data-hl-control') === 'button-toggle-group';

      if (isButtonToggleGroup) {
        const toggleButtons = Array.from(el.querySelectorAll?.('button') || []);
        for (const btn of toggleButtons) {
          const btnClickHandler = () => {
            for (const siblingBtn of toggleButtons) {
              siblingBtn.setAttribute?.(
                'data-hl-selected',
                siblingBtn === btn ? 'true' : 'false',
              );
            }
            this.evaluateField(field.field_uid);
            if (typeof setTimeout === 'function') {
              setTimeout(() => this.evaluateField(field.field_uid), 20);
            }
          };
          btn.addEventListener('click', btnClickHandler);
          this.listeners.push({
            target: btn,
            event: 'click',
            handler: btnClickHandler,
          });
        }
      }

      if (field.field_type === 'radio' && !isButtonToggleGroup) {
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
        field_uid: fieldUid,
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

  flushAllTrackedFields() {
    for (const fieldUid of this.trackedFields.keys()) {
      this.evaluateField(fieldUid);
    }
    return this.getPendingEdits();
  }

  getPortalDomain() {
    return this.portalDomain;
  }

  getPendingEdits() {
    return Array.from(this.pendingEdits.values());
  }

  clearPendingForUids(fieldUids) {
    if (!Array.isArray(fieldUids) || fieldUids.length === 0) {
      return;
    }
    for (const uid of fieldUids) {
      const entry = this.trackedFields.get(uid);
      if (entry) {
        const current = readControlValue(entry.element, entry.field.field_type);
        this.initialSnapshot.set(uid, current.trim());
      }
      this.pendingEdits.delete(uid);
    }
    this.emitIfChanged();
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
