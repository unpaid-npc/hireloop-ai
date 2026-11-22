import { LEGAL_AND_SENSITIVE_REGEX } from './tier1Heuristics';
import type { DistilledField, FieldType, LearnedEditItem } from './types';

const MAX_EDIT_VALUE_LENGTH = 500;

export const OTP_AND_AUTH_SENSITIVE_REGEX =
  /(?:otp|one-time|verification\s*code|captcha|passcode|\bpin\b)/i;

function escapeCssValue(value: string): string {
  if (typeof CSS !== 'undefined' && typeof CSS.escape === 'function') {
    return CSS.escape(value);
  }
  return value.replace(/([!"#$%&'()*+,./:;<=>?@[\\\]^`{|}~])/g, '\\$1');
}

function getRadioLabelText(radio: HTMLInputElement): string {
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

export function isExcludedFromLearning(
  field: DistilledField,
  el: HTMLElement | null,
): boolean {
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

export function readControlValue(el: HTMLElement, fieldType: FieldType): string {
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
            document.querySelectorAll<HTMLInputElement>(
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
    const checked = el.querySelector<HTMLInputElement>(
      'input[type="radio"]:checked',
    );
    return checked ? getRadioLabelText(checked) : '';
  }

  return '';
}

export function captureFieldSnapshot(
  distilledFields: DistilledField[],
): Map<string, string> {
  const snapshot = new Map<string, string>();

  for (const field of distilledFields) {
    const el = document.querySelector<HTMLElement>(
      `[data-hl-uid="${escapeCssValue(field.field_uid)}"]`,
    );
    if (isExcludedFromLearning(field, el) || !el) {
      continue;
    }
    snapshot.set(field.field_uid, readControlValue(el, field.field_type));
  }

  return snapshot;
}

interface BoundListener {
  target: EventTarget;
  event: 'input' | 'change' | 'blur';
  handler: EventListener;
}

export class SelfLearningTracker {
  private portalDomain = '';
  private trackedFields = new Map<
    string,
    { field: DistilledField; element: HTMLElement }
  >();
  private initialSnapshot = new Map<string, string>();
  private pendingEdits = new Map<string, LearnedEditItem>();
  private listeners: BoundListener[] = [];
  private onPendingChange: ((edits: LearnedEditItem[]) => void) | null = null;
  private lastEmittedSignature = '';

  public startTracking(
    portalDomain: string,
    distilledFields: DistilledField[],
    initialSnapshot: Map<string, string>,
    onPendingChange: (edits: LearnedEditItem[]) => void,
  ): void {
    this.stopTracking();

    this.portalDomain = portalDomain;
    this.initialSnapshot = new Map(initialSnapshot);
    this.onPendingChange = onPendingChange;

    for (const field of distilledFields) {
      const el = document.querySelector<HTMLElement>(
        `[data-hl-uid="${escapeCssValue(field.field_uid)}"]`,
      );
      if (isExcludedFromLearning(field, el) || !el) {
        continue;
      }

      this.trackedFields.set(field.field_uid, { field, element: el });

      const handler: EventListener = () => {
        this.evaluateField(field.field_uid);
      };

      const targets: EventTarget[] = [el];
      if (field.field_type === 'radio') {
        const radios = document.querySelectorAll<HTMLInputElement>(
          `input[type="radio"][data-hl-uid="${escapeCssValue(field.field_uid)}"]`,
        );
        radios.forEach((radio) => {
          if (!targets.includes(radio)) {
            targets.push(radio);
          }
        });
      }

      for (const target of targets) {
        for (const eventName of ['input', 'change', 'blur'] as const) {
          target.addEventListener(eventName, handler);
          this.listeners.push({ target, event: eventName, handler });
        }
      }
    }
  }

  private evaluateField(fieldUid: string): void {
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

  private emitIfChanged(): void {
    const list = Array.from(this.pendingEdits.values());
    const signature = JSON.stringify(list);
    if (signature === this.lastEmittedSignature) {
      return;
    }
    this.lastEmittedSignature = signature;
    this.onPendingChange?.(list);
  }

  public getPortalDomain(): string {
    return this.portalDomain;
  }

  public getPendingEdits(): LearnedEditItem[] {
    return Array.from(this.pendingEdits.values());
  }

  public clearPending(): void {
    for (const [uid, entry] of this.trackedFields.entries()) {
      const current = readControlValue(entry.element, entry.field.field_type);
      this.initialSnapshot.set(uid, current.trim());
    }
    this.pendingEdits.clear();
    this.emitIfChanged();
  }

  public stopTracking(): void {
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
