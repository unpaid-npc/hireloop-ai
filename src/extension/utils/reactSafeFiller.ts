const SUPPORTED_INPUT_TYPES = new Set([
  'text',
  'email',
  'tel',
  'url',
  'number',
  'date',
  'month',
  'week',
  'datetime-local',
  'search',
]);

function escapeCssValue(value: string): string {
  if (typeof CSS !== 'undefined' && typeof CSS.escape === 'function') {
    return CSS.escape(value);
  }
  return value.replace(/([!"#$%&'()*+,./:;<=>?@[\\\]^`{|}~])/g, '\\$1');
}

function dispatchSyntheticEvents(element: HTMLElement): void {
  element.dispatchEvent(
    new Event('input', { bubbles: true, cancelable: true }),
  );
  element.dispatchEvent(
    new Event('change', { bubbles: true, cancelable: true }),
  );
  element.dispatchEvent(
    new FocusEvent('blur', { bubbles: true, cancelable: true }),
  );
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

  const parentLabel = radio.closest('label');
  if (parentLabel?.textContent) {
    return parentLabel.textContent.trim();
  }

  const ariaLabel = radio.getAttribute('aria-label');
  if (ariaLabel) {
    return ariaLabel.trim();
  }

  return '';
}

function collectRadioGroup(element: HTMLElement): HTMLInputElement[] {
  const radios: HTMLInputElement[] = [];
  const seen = new Set<HTMLInputElement>();

  const addIfRadio = (node: Element) => {
    if (
      node instanceof HTMLInputElement &&
      node.type.toLowerCase() === 'radio' &&
      !node.disabled &&
      !seen.has(node)
    ) {
      seen.add(node);
      radios.push(node);
    }
  };

  if (
    element instanceof HTMLInputElement &&
    element.type.toLowerCase() === 'radio'
  ) {
    addIfRadio(element);
    if (element.name) {
      const escapedName = escapeCssValue(element.name);
      document
        .querySelectorAll(`input[type="radio"][name="${escapedName}"]`)
        .forEach(addIfRadio);
    }
  }

  const uid = element.getAttribute('data-hl-uid');
  if (uid) {
    const escapedUid = escapeCssValue(uid);
    document
      .querySelectorAll(`input[type="radio"][data-hl-uid="${escapedUid}"]`)
      .forEach(addIfRadio);
  }

  element.querySelectorAll('input[type="radio"]').forEach(addIfRadio);

  return radios;
}

function setRadioGroupValue(element: HTMLElement, value: string): boolean {
  const radios = collectRadioGroup(element);
  if (radios.length === 0) {
    return false;
  }

  const normalizedTarget = value.trim().toLowerCase();
  if (!normalizedTarget) {
    return false;
  }

  // Exact match on radio value or label first, then substring match
  const matched =
    radios.find(
      (radio) =>
        radio.value.trim().toLowerCase() === normalizedTarget ||
        getRadioLabelText(radio).toLowerCase() === normalizedTarget,
    ) ??
    radios.find((radio) => {
      const label = getRadioLabelText(radio).toLowerCase();
      return label.length > 0 && label.includes(normalizedTarget);
    });

  if (!matched) {
    return false;
  }

  const checkedSetter = Object.getOwnPropertyDescriptor(
    HTMLInputElement.prototype,
    'checked',
  )?.set;

  if (checkedSetter) {
    checkedSetter.call(matched, true);
  } else {
    matched.checked = true;
  }

  matched.dispatchEvent(
    new MouseEvent('click', { bubbles: true, cancelable: true }),
  );

  // Ensure checked stays true after click before firing input/change
  if (!matched.checked) {
    if (checkedSetter) {
      checkedSetter.call(matched, true);
    } else {
      matched.checked = true;
    }
  }

  dispatchSyntheticEvents(matched);
  return true;
}

function setSelectValue(select: HTMLSelectElement, value: string): boolean {
  const normalizedTarget = value.trim().toLowerCase();
  if (!normalizedTarget) {
    return false;
  }

  const options = Array.from(select.options).filter((opt) => !opt.disabled);

  const matched =
    options.find((opt) => opt.value === value) ??
    options.find((opt) => opt.value.trim().toLowerCase() === normalizedTarget) ??
    options.find((opt) => opt.text.trim().toLowerCase() === normalizedTarget) ??
    options.find((opt) => {
      const text = opt.text.trim().toLowerCase();
      return (
        opt.value.trim().length > 0 &&
        text.length > 0 &&
        (text.includes(normalizedTarget) || normalizedTarget.includes(text))
      );
    });

  if (!matched) {
    return false;
  }

  const valueSetter = Object.getOwnPropertyDescriptor(
    HTMLSelectElement.prototype,
    'value',
  )?.set;

  if (valueSetter) {
    valueSetter.call(select, matched.value);
  } else {
    select.value = matched.value;
  }

  dispatchSyntheticEvents(select);
  return true;
}

/**
 * Writes a value using native prototype setters to bypass React 16/17/18
 * internal _valueTracker and dispatches bubbling synthetic events for
 * React, Angular, Vue, and vanilla forms.
 */
export function setReactSafeInputValue(
  element: HTMLElement,
  value: string,
): boolean {
  if (element instanceof HTMLInputElement) {
    const inputType = element.type.toLowerCase();

    if (inputType === 'file' || inputType === 'password') {
      return false;
    }

    if (inputType === 'radio') {
      return setRadioGroupValue(element, value);
    }

    if (!SUPPORTED_INPUT_TYPES.has(inputType)) {
      return false;
    }

    const valueSetter = Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      'value',
    )?.set;

    if (valueSetter) {
      valueSetter.call(element, value);
    } else {
      element.value = value;
    }

    dispatchSyntheticEvents(element);
    return true;
  }

  if (element instanceof HTMLTextAreaElement) {
    const valueSetter = Object.getOwnPropertyDescriptor(
      HTMLTextAreaElement.prototype,
      'value',
    )?.set;

    if (valueSetter) {
      valueSetter.call(element, value);
    } else {
      element.value = value;
    }

    dispatchSyntheticEvents(element);
    return true;
  }

  if (element instanceof HTMLSelectElement) {
    return setSelectValue(element, value);
  }

  // Radio group container tagged with data-hl-uid
  if (element.querySelector('input[type="radio"]')) {
    return setRadioGroupValue(element, value);
  }

  return false;
}
