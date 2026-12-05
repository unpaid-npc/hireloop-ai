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

function dispatchSyntheticEvents(element, { skipBlur = false } = {}) {
  element.dispatchEvent(
    new Event('input', { bubbles: true, cancelable: true }),
  );
  element.dispatchEvent(
    new Event('change', { bubbles: true, cancelable: true }),
  );
  if (!skipBlur) {
    const BlurEventCtor =
      typeof FocusEvent !== 'undefined' ? FocusEvent : Event;
    element.dispatchEvent(
      new BlurEventCtor('blur', { bubbles: true, cancelable: true }),
    );
  }
}

const TEXT_DATE_PICKER_CUE_REGEX =
  /(?:date\s*of\s*birth|dateofbirth|birth\s*date|birthdate|\bdob\b|datepicker|date-picker|date_picker)/i;

function isTextDatePickerInput(element) {
  if (!element || element.tagName !== 'INPUT') {
    return false;
  }
  const inputType = (element.type || 'text').toLowerCase();
  if (inputType !== 'text') {
    return false;
  }
  const cue = [
    element.getAttribute?.('id') || '',
    element.getAttribute?.('name') || '',
    element.getAttribute?.('class') || '',
    element.getAttribute?.('placeholder') || '',
    element.getAttribute?.('aria-label') || '',
  ].join(' ');
  if (TEXT_DATE_PICKER_CUE_REGEX.test(cue)) {
    return true;
  }
  if (
    typeof element.closest === 'function' &&
    element.closest(
      '.react-datepicker-wrapper, [class*="datepicker"], [class*="date-picker"]',
    )
  ) {
    return true;
  }
  return false;
}

function dismissDatePickerPopup(element) {
  const KeyEventCtor =
    typeof KeyboardEvent !== 'undefined' ? KeyboardEvent : Event;
  const init = {
    key: 'Escape',
    code: 'Escape',
    keyCode: 27,
    which: 27,
    bubbles: true,
    cancelable: true,
  };
  element.dispatchEvent(new KeyEventCtor('keydown', init));
  element.dispatchEvent(new KeyEventCtor('keyup', init));
  if (typeof element.blur === 'function') {
    element.blur();
  }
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

function setButtonToggleGroupValue(groupEl, value) {
  const normalizedTarget = value.trim().toLowerCase();
  if (!normalizedTarget) {
    return false;
  }

  const canonicalTarget =
    normalizedTarget === 'true' || normalizedTarget === 'y'
      ? 'yes'
      : normalizedTarget === 'false' || normalizedTarget === 'n'
        ? 'no'
        : normalizedTarget;

  const buttons =
    groupEl.tagName === 'BUTTON'
      ? [groupEl]
      : Array.from(groupEl.querySelectorAll?.('button') || []);

  const validButtons = buttons.filter(
    (btn) => !btn.disabled && !isSubmitControl(btn),
  );
  if (validButtons.length === 0) {
    return false;
  }

  const getBtnLabel = (btn) =>
    (
      btn.getAttribute?.('data-hl-toggle-option') ||
      btn.textContent ||
      btn.getAttribute?.('aria-label') ||
      ''
    )
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase();

  const matched =
    validButtons.find((btn) => getBtnLabel(btn) === normalizedTarget) ??
    validButtons.find((btn) => getBtnLabel(btn) === canonicalTarget) ??
    validButtons.find((btn) => {
      const lbl = getBtnLabel(btn);
      return lbl.length > 0 && (lbl.startsWith(canonicalTarget) || canonicalTarget.startsWith(lbl));
    });

  if (!matched) {
    return false;
  }

  for (const btn of validButtons) {
    btn.setAttribute?.('data-hl-selected', btn === matched ? 'true' : 'false');
  }

  matched.click();
  groupEl.dispatchEvent?.(
    new Event('change', { bubbles: true, cancelable: true }),
  );
  return true;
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

const SELECT_MONTH_VARIANTS = [
  ['01', '1', 'jan', 'january'],
  ['02', '2', 'feb', 'february'],
  ['03', '3', 'mar', 'march'],
  ['04', '4', 'apr', 'april'],
  ['05', '5', 'may'],
  ['06', '6', 'jun', 'june'],
  ['07', '7', 'jul', 'july'],
  ['08', '8', 'aug', 'august'],
  ['09', '9', 'sep', 'sept', 'september'],
  ['10', 'oct', 'october'],
  ['11', 'nov', 'november'],
  ['12', 'dec', 'december'],
];

function resolveMonthVariantSet(normalizedTarget) {
  for (const group of SELECT_MONTH_VARIANTS) {
    if (group.includes(normalizedTarget)) {
      return new Set(group);
    }
  }
  return null;
}

function isMonthDropdownOptions(options) {
  let monthHits = 0;
  for (const opt of options) {
    const t = opt.text.trim().toLowerCase();
    if (
      /\b(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\b/.test(
        t,
      )
    ) {
      monthHits += 1;
    }
  }
  return monthHits >= 6;
}

function setSelectValue(select, value) {
  const normalizedTarget = value.trim().toLowerCase();
  if (!normalizedTarget) {
    return false;
  }

  const options = Array.from(select.options).filter((opt) => !opt.disabled);
  const isPureNumeric = /^\d+$/.test(normalizedTarget);
  const targetNum = isPureNumeric ? Number.parseInt(normalizedTarget, 10) : NaN;
  const monthVariants = resolveMonthVariantSet(normalizedTarget);
  const looksLikeMonthSelect = isMonthDropdownOptions(options);

  let matched =
    options.find((opt) => opt.value === value) ??
    options.find((opt) => opt.value.trim().toLowerCase() === normalizedTarget) ??
    options.find((opt) => opt.text.trim().toLowerCase() === normalizedTarget) ??
    null;

  if (!matched && isPureNumeric && Number.isFinite(targetNum)) {
    matched =
      options.find((opt) => {
        const v = opt.value.trim();
        const t = opt.text.trim();
        return (
          (/^\d+$/.test(v) && Number.parseInt(v, 10) === targetNum) ||
          (/^\d+$/.test(t) && Number.parseInt(t, 10) === targetNum)
        );
      }) ?? null;
  }

  if (!matched && monthVariants && (looksLikeMonthSelect || !isPureNumeric)) {
    matched =
      options.find((opt) => {
        const v = opt.value.trim().toLowerCase();
        const t = opt.text.trim().toLowerCase();
        if (monthVariants.has(v) || monthVariants.has(t)) {
          return true;
        }
        return Array.from(monthVariants).some(
          (variant) =>
            variant.length >= 3 &&
            new RegExp(`\\b${variant}\\b`, 'i').test(t),
        );
      }) ?? null;
  }

  if (!matched && !isPureNumeric && normalizedTarget.length >= 2) {
    matched =
      options.find((opt) => {
        const text = opt.text.trim().toLowerCase();
        return (
          opt.value.trim().length > 0 &&
          text.length >= 2 &&
          (text.includes(normalizedTarget) || normalizedTarget.includes(text))
        );
      }) ?? null;
  }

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

const CLEAN_FINITE_NUMBER_REGEX = /^-?\d+(?:\.\d+)?$/;
const IMMEDIATE_KEYWORD_REGEX = /\bimmediate\b/i;
const FIRST_NUMBER_REGEX = /-?\d+(?:\.\d+)?/;

const DATE_MONTH_MAP = {
  jan: 1,
  january: 1,
  feb: 2,
  february: 2,
  mar: 3,
  march: 3,
  apr: 4,
  april: 4,
  may: 5,
  jun: 6,
  june: 6,
  jul: 7,
  july: 7,
  aug: 8,
  august: 8,
  sep: 9,
  sept: 9,
  september: 9,
  oct: 10,
  october: 10,
  nov: 11,
  november: 11,
  dec: 12,
  december: 12,
};

function formatIsoDateIfValid(year, month, day) {
  if (
    !Number.isInteger(year) ||
    !Number.isInteger(month) ||
    !Number.isInteger(day) ||
    year < 1900 ||
    year > 2100 ||
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > 31
  ) {
    return null;
  }
  const probe = new Date(Date.UTC(year, month - 1, day));
  if (
    probe.getUTCFullYear() !== year ||
    probe.getUTCMonth() !== month - 1 ||
    probe.getUTCDate() !== day
  ) {
    return null;
  }
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/**
 * Sanitizes a value for `<input type="number">` before DOM assignment.
 * Returns null if no valid finite number exists or if outside min/max bounds.
 */
export function normalizeNumericInputValue(rawValue, minAttr = '', maxAttr = '') {
  const text = String(rawValue ?? '').trim();
  if (!text) {
    return null;
  }

  let candidate = null;
  if (CLEAN_FINITE_NUMBER_REGEX.test(text)) {
    candidate = text;
  } else if (IMMEDIATE_KEYWORD_REGEX.test(text)) {
    candidate = '0';
  } else {
    const noCommas = text.replace(/,/g, '');
    const match = noCommas.match(FIRST_NUMBER_REGEX);
    if (match) {
      candidate = match[0];
    }
  }

  if (!candidate) {
    return null;
  }

  const parsed = Number(candidate);
  if (!Number.isFinite(parsed)) {
    return null;
  }

  const minStr = String(minAttr ?? '').trim();
  if (minStr.length > 0) {
    const minVal = Number(minStr);
    if (Number.isFinite(minVal) && parsed < minVal) {
      return null;
    }
  }

  const maxStr = String(maxAttr ?? '').trim();
  if (maxStr.length > 0) {
    const maxVal = Number(maxStr);
    if (Number.isFinite(maxVal) && parsed > maxVal) {
      return null;
    }
  }

  return candidate;
}

/**
 * Normalizes YYYY-MM-DD, DD/MM/YYYY, MM/DD/YYYY, DD MMM YYYY, and MMM DD, YYYY
 * to strict `<input type="date">` format (`YYYY-MM-DD`). Returns null if unparseable.
 */
export function normalizeDateInputValue(rawValue) {
  const text = String(rawValue ?? '').trim();
  if (!text) {
    return null;
  }

  const isoMatch = text.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
  if (isoMatch) {
    return formatIsoDateIfValid(
      Number.parseInt(isoMatch[1], 10),
      Number.parseInt(isoMatch[2], 10),
      Number.parseInt(isoMatch[3], 10),
    );
  }

  const dmyWordMatch = text.match(/^(\d{1,2})\s+([a-zA-Z]{3,9}),?\s+(\d{4})$/);
  if (dmyWordMatch) {
    const mon = DATE_MONTH_MAP[dmyWordMatch[2].toLowerCase()];
    if (mon) {
      return formatIsoDateIfValid(
        Number.parseInt(dmyWordMatch[3], 10),
        mon,
        Number.parseInt(dmyWordMatch[1], 10),
      );
    }
  }

  const mdyWordMatch = text.match(/^([a-zA-Z]{3,9})\s+(\d{1,2}),?\s+(\d{4})$/);
  if (mdyWordMatch) {
    const mon = DATE_MONTH_MAP[mdyWordMatch[1].toLowerCase()];
    if (mon) {
      return formatIsoDateIfValid(
        Number.parseInt(mdyWordMatch[3], 10),
        mon,
        Number.parseInt(mdyWordMatch[2], 10),
      );
    }
  }

  const slashMatch = text.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/);
  if (slashMatch) {
    const first = Number.parseInt(slashMatch[1], 10);
    const second = Number.parseInt(slashMatch[2], 10);
    const year = Number.parseInt(slashMatch[3], 10);

    if (first > 12 && second >= 1 && second <= 12) {
      return formatIsoDateIfValid(year, second, first);
    }
    if (second > 12 && first >= 1 && first <= 12) {
      return formatIsoDateIfValid(year, first, second);
    }
    return formatIsoDateIfValid(year, second, first);
  }

  return null;
}

/**
 * Writes a value using native prototype setters to bypass React 16/17/18/19
 * internal _valueTracker and dispatches bubbling synthetic events for React,
 * Angular, Vue, vanilla forms, Shadow DOM inputs, and safe ARIA controls.
 * Never clicks Submit buttons.
 */
export function setReactSafeInputValue(element, value, options = {}) {
  const { skipBlur = false } = options || {};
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

    let valueToAssign = value;

    if (inputType === 'number') {
      const minAttr = element.min ?? element.getAttribute?.('min') ?? '';
      const maxAttr = element.max ?? element.getAttribute?.('max') ?? '';
      const normalizedNumber = normalizeNumericInputValue(value, minAttr, maxAttr);
      if (normalizedNumber === null) {
        return false;
      }
      valueToAssign = normalizedNumber;
    } else if (inputType === 'date') {
      const normalizedDate = normalizeDateInputValue(value);
      if (normalizedDate === null) {
        return false;
      }
      valueToAssign = normalizedDate;
    }

    const win = getElementWindow(element);
    const inputProto =
      win?.HTMLInputElement?.prototype ??
      (typeof HTMLInputElement !== 'undefined'
        ? HTMLInputElement.prototype
        : null);
    const valueSetter = inputProto
      ? Object.getOwnPropertyDescriptor(inputProto, 'value')?.set
      : null;

    if (valueSetter) {
      valueSetter.call(element, valueToAssign);
    } else {
      element.value = valueToAssign;
    }

    dispatchSyntheticEvents(element, { skipBlur });
    if (!skipBlur && isTextDatePickerInput(element)) {
      dismissDatePickerPopup(element);
    }
    if (
      (inputType === 'number' || inputType === 'date') &&
      String(element.value ?? '').trim().length === 0
    ) {
      return false;
    }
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

    dispatchSyntheticEvents(element, { skipBlur });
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

  if (
    element.getAttribute?.('data-hl-control') === 'button-toggle-group' ||
    element.hasAttribute?.('data-hl-toggle-option')
  ) {
    return setButtonToggleGroupValue(element, value);
  }

  // Native radio group container tagged with data-hl-uid
  if (element.querySelector?.('input[type="radio"]')) {
    return setRadioGroupValue(element, value);
  }

  return false;
}
