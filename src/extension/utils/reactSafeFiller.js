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

const SUBMIT_BUTTON_TEXT_REGEX =
  /^\s*(?:submit(?:\s+application)?|apply\s+now|send\s+application|finish\s+and\s+submit)\s*$/i;

function escapeCssValue(value) {
  if (typeof CSS !== 'undefined' && typeof CSS.escape === 'function') {
    return CSS.escape(value);
  }
  return value.replace(/([!"#$%&'()*+,./:;<=>?@[\\\]^`{|}~])/g, '\\$1');
}

function getElementWindow(element) {
  return element?.ownerDocument?.defaultView || (typeof window !== 'undefined' ? window : null);
}

function isSubmitControl(el) {
  if (!el || el.nodeType !== 1) {
    return false;
  }
  const tag = el.tagName;
  const type = (el.getAttribute?.('type') || '').toLowerCase();
  if ((tag === 'BUTTON' || tag === 'INPUT') && type === 'submit') {
    return true;
  }
  if (tag === 'BUTTON' && !el.hasAttribute('type') && el.closest?.('form')) {
    const text = (el.textContent || '').trim();
    if (SUBMIT_BUTTON_TEXT_REGEX.test(text)) {
      return true;
    }
  }
  const text = (el.textContent || el.getAttribute?.('aria-label') || '').trim();
  if (SUBMIT_BUTTON_TEXT_REGEX.test(text)) {
    return true;
  }
  return false;
}

function dispatchSyntheticEvents(element) {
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

function getRadioLabelText(radio) {
  const scopeRoot = radio.getRootNode?.() || radio.ownerDocument || document;
  const id = radio.getAttribute?.('id');
  if (id) {
    const label =
      scopeRoot.querySelector?.(`label[for="${escapeCssValue(id)}"]`) ||
      radio.ownerDocument?.querySelector?.(`label[for="${escapeCssValue(id)}"]`);
    if (label?.textContent) {
      return label.textContent.trim();
    }
  }

  const parentLabel = radio.closest?.('label');
  if (parentLabel?.textContent) {
    return parentLabel.textContent.trim();
  }

  const ariaLabel = radio.getAttribute?.('aria-label');
  if (ariaLabel) {
    return ariaLabel.trim();
  }

  const text = (radio.textContent || '').trim();
  if (text) {
    return text;
  }

  return (radio.getAttribute?.('data-value') || radio.value || '').trim();
}

function collectRadioGroup(element) {
  const radios = [];
  const seen = new Set();
  const scopeRoot = element.getRootNode?.() || element.ownerDocument || document;

  const addIfRadio = (node) => {
    if (
      node &&
      node.tagName === 'INPUT' &&
      (node.type || '').toLowerCase() === 'radio' &&
      !node.disabled &&
      !seen.has(node)
    ) {
      seen.add(node);
      radios.push(node);
    }
  };

  if (
    element.tagName === 'INPUT' &&
    (element.type || '').toLowerCase() === 'radio'
  ) {
    addIfRadio(element);
    if (element.name) {
      const escapedName = escapeCssValue(element.name);
      scopeRoot
        .querySelectorAll(`input[type="radio"][name="${escapedName}"]`)
        .forEach(addIfRadio);
    }
  }

  const uid = element.getAttribute?.('data-hl-uid');
  if (uid) {
    const escapedUid = escapeCssValue(uid);
    scopeRoot
      .querySelectorAll(`input[type="radio"][data-hl-uid="${escapedUid}"]`)
      .forEach(addIfRadio);
  }

  element.querySelectorAll?.('input[type="radio"]').forEach(addIfRadio);

  return radios;
}

function setRadioGroupValue(element, value) {
  const radios = collectRadioGroup(element);
  if (radios.length === 0) {
    return false;
  }

  const normalizedTarget = value.trim().toLowerCase();
  if (!normalizedTarget) {
    return false;
  }

  const matched =
    radios.find(
      (radio) =>
        (radio.value || '').trim().toLowerCase() === normalizedTarget ||
        getRadioLabelText(radio).toLowerCase() === normalizedTarget,
    ) ??
    radios.find((radio) => {
      const label = getRadioLabelText(radio).toLowerCase();
      return (
        label.length > 0 &&
        (label.includes(normalizedTarget) || normalizedTarget.includes(label))
      );
    });

  if (!matched || isSubmitControl(matched)) {
    return false;
  }

  const win = getElementWindow(matched);
  const inputProto = win?.HTMLInputElement?.prototype ?? HTMLInputElement.prototype;
  const checkedSetter = Object.getOwnPropertyDescriptor(
    inputProto,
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

function setAriaRadioGroupValue(groupEl, value) {
  const normalizedTarget = value.trim().toLowerCase();
  if (!normalizedTarget) {
    return false;
  }

  const options = Array.from(
    groupEl.querySelectorAll('[role="radio"]'),
  ).filter(
    (opt) =>
      opt.getAttribute('aria-disabled') !== 'true' &&
      !opt.hasAttribute('disabled') &&
      !isSubmitControl(opt),
  );

  if (options.length === 0) {
    return false;
  }

  const getOptionLabel = (opt) =>
    (
      opt.getAttribute('aria-label') ||
      opt.textContent ||
      opt.getAttribute('data-value') ||
      ''
    )
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase();

  const matched =
    options.find(
      (opt) =>
        getOptionLabel(opt) === normalizedTarget ||
        (opt.getAttribute('data-value') || '').trim().toLowerCase() ===
          normalizedTarget,
    ) ??
    options.find((opt) => {
      const label = getOptionLabel(opt);
      return (
        label.length > 0 &&
        (label.includes(normalizedTarget) || normalizedTarget.includes(label))
      );
    });

  if (!matched || isSubmitControl(matched)) {
    return false;
  }

  matched.click();

  // If the custom widget didn't flip aria-checked on click, sync ARIA state cleanly
  if (matched.getAttribute('aria-checked') !== 'true') {
    for (const opt of options) {
      opt.setAttribute('aria-checked', opt === matched ? 'true' : 'false');
    }
  }

  groupEl.dispatchEvent(
    new Event('change', { bubbles: true, cancelable: true }),
  );
  return true;
}

function setAriaListboxValue(listboxEl, value) {
  const normalizedTarget = value.trim().toLowerCase();
  if (!normalizedTarget) {
    return false;
  }

  const options = Array.from(
    listboxEl.querySelectorAll('[role="option"]'),
  ).filter(
    (opt) =>
      opt.getAttribute('aria-disabled') !== 'true' && !isSubmitControl(opt),
  );

  if (options.length === 0) {
    return false;
  }

  const getOptionText = (opt) =>
    (opt.getAttribute('aria-label') || opt.textContent || '')
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase();

  const matched =
    options.find((opt) => getOptionText(opt) === normalizedTarget) ??
    options.find((opt) => {
      const text = getOptionText(opt);
      return (
        text.length > 0 &&
        (text.includes(normalizedTarget) || normalizedTarget.includes(text))
      );
    });

  if (!matched || isSubmitControl(matched)) {
    return false;
  }

  matched.dispatchEvent(
    new MouseEvent('mousedown', { bubbles: true, cancelable: true }),
  );
  matched.click();
  listboxEl.dispatchEvent(
    new Event('change', { bubbles: true, cancelable: true }),
  );
  return true;
}

function setAriaComboboxValue(comboboxEl, value) {
  const controlsId =
    comboboxEl.getAttribute('aria-controls') ||
    comboboxEl.getAttribute('aria-owns');
  if (!controlsId) {
    return false;
  }

  const scopeRoot = comboboxEl.getRootNode?.() || comboboxEl.ownerDocument || document;
  const firstId = controlsId.trim().split(/\s+/)[0];
  const listbox =
    scopeRoot.querySelector?.(`#${escapeCssValue(firstId)}`) ||
    comboboxEl.ownerDocument?.getElementById?.(firstId) ||
    null;

  if (!listbox) {
    return false;
  }

  return setAriaListboxValue(listbox, value);
}

function setAriaCheckboxValue(checkboxEl, value) {
  if (isSubmitControl(checkboxEl)) {
    return false;
  }
  const normalized = value.trim().toLowerCase();
  const shouldCheck =
    normalized === 'true' || normalized === 'yes' || normalized === 'checked';
  const shouldUncheck =
    normalized === 'false' || normalized === 'no' || normalized === 'unchecked';
  if (!shouldCheck && !shouldUncheck) {
    return false;
  }

  const currentlyChecked = checkboxEl.getAttribute('aria-checked') === 'true';
  if (currentlyChecked !== shouldCheck) {
    checkboxEl.click();
    if ((checkboxEl.getAttribute('aria-checked') === 'true') !== shouldCheck) {
      checkboxEl.setAttribute('aria-checked', shouldCheck ? 'true' : 'false');
    }
    checkboxEl.dispatchEvent(
      new Event('change', { bubbles: true, cancelable: true }),
    );
  }
  return true;
}

function setSelectValue(select, value) {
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

  const win = getElementWindow(select);
  const selectProto =
    win?.HTMLSelectElement?.prototype ?? HTMLSelectElement.prototype;
  const valueSetter = Object.getOwnPropertyDescriptor(
    selectProto,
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
 * Writes a value using native prototype setters to bypass React 16/17/18/19
 * internal _valueTracker and dispatches bubbling synthetic events for React,
 * Angular, Vue, vanilla forms, Shadow DOM inputs, and safe ARIA controls.
 * Never clicks Submit buttons.
 */
export function setReactSafeInputValue(element, value) {
  if (!element || typeof value !== 'string' || isSubmitControl(element)) {
    return false;
  }

  if (element.tagName === 'INPUT') {
    const inputType = (element.type || 'text').toLowerCase();

    if (inputType === 'file' || inputType === 'password' || inputType === 'submit') {
      return false;
    }

    if (inputType === 'radio') {
      return setRadioGroupValue(element, value);
    }

    if (inputType === 'checkbox') {
      const normalized = value.trim().toLowerCase();
      if (normalized !== 'true' && normalized !== 'yes' && normalized !== 'false' && normalized !== 'no') {
        return false;
      }
      const targetChecked = normalized === 'true' || normalized === 'yes';
      if (element.checked !== targetChecked) {
        element.click();
      }
      dispatchSyntheticEvents(element);
      return true;
    }

    if (!SUPPORTED_INPUT_TYPES.has(inputType)) {
      return false;
    }

    const win = getElementWindow(element);
    const inputProto =
      win?.HTMLInputElement?.prototype ?? HTMLInputElement.prototype;
    const valueSetter = Object.getOwnPropertyDescriptor(
      inputProto,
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

  if (element.tagName === 'TEXTAREA') {
    const win = getElementWindow(element);
    const textareaProto =
      win?.HTMLTextAreaElement?.prototype ?? HTMLTextAreaElement.prototype;
    const valueSetter = Object.getOwnPropertyDescriptor(
      textareaProto,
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

  if (element.tagName === 'SELECT') {
    return setSelectValue(element, value);
  }

  const role = element.getAttribute?.('role');
  if (role === 'radiogroup') {
    if (element.querySelector?.('input[type="radio"]')) {
      return setRadioGroupValue(element, value);
    }
    return setAriaRadioGroupValue(element, value);
  }

  if (role === 'listbox') {
    return setAriaListboxValue(element, value);
  }

  if (role === 'combobox') {
    return setAriaComboboxValue(element, value);
  }

  if (role === 'checkbox') {
    return setAriaCheckboxValue(element, value);
  }

  // Native radio group container tagged with data-hl-uid
  if (element.querySelector?.('input[type="radio"]')) {
    return setRadioGroupValue(element, value);
  }

  return false;
}
