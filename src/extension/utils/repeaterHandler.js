import { markElementAutoFilled } from './confidenceUi';
import {
  isElementVisible,
  isReactSelectInput,
  sanitizeLabel,
} from './domDistiller';
import { setReactSafeInputValue } from './reactSafeFiller';
import { buildComboboxSearchQueries } from './tier1Heuristics';

const ADD_WORK_EXP_BUTTON_REGEX =
  /add\s*(another)?\s*(work\s*)?(experience|position|job)/i;

const WORK_SECTION_HEADING_REGEX =
  /\b(?:work\s+experience|employment\s+history|professional\s+experience)\b/i;

const WORK_FIELD_CONTROL_SELECTOR =
  'input:not([type="hidden"]):not([type="submit"]):not([type="button"]):not([type="reset"]):not([type="file"]):not([type="password"]), textarea, select';

const COMBOBOX_WAIT_MS = 1500;
const REACT_SELECT_WAIT_MS = 1000;
const REPEATER_WAIT_MS = 2000;

const TRANSIENT_OPTION_TEXT_REGEX =
  /^(?:loading|searching|please\s+wait|fetching|no\s+options|no\s+results|nothing\s+found|type\s+to\s+search)\b/i;

const NO_OPTIONS_TEXT_REGEX =
  /^(?:no\s+options|no\s+results|nothing\s+found)\b/i;

function escapeCssValue(value) {
  if (typeof CSS !== 'undefined' && typeof CSS.escape === 'function') {
    return CSS.escape(value);
  }
  return value.replace(/([!"#$%&'()*+,./:;<=>?@[\\\]^`{|}~])/g, '\\$1');
}

function isSelectableRealOption(opt) {
  if (!opt || !isElementVisible(opt)) {
    return false;
  }
  if (opt.getAttribute?.('aria-disabled') === 'true') {
    return false;
  }
  const text = sanitizeLabel(opt.textContent ?? '');
  if (!text || TRANSIENT_OPTION_TEXT_REGEX.test(text)) {
    return false;
  }
  return true;
}

function getVisibleListboxOptions(comboboxEl) {
  const listboxes = [];

  const controlledId =
    comboboxEl.getAttribute('aria-controls') ||
    comboboxEl.getAttribute('aria-owns');
  if (controlledId) {
    for (const id of controlledId.trim().split(/\s+/)) {
      const lb = document.getElementById(id);
      if (lb) {
        listboxes.push(lb);
      }
    }
  }

  if (listboxes.length === 0) {
    document.querySelectorAll('[role="listbox"]').forEach((lb) => {
      listboxes.push(lb);
    });
  }

  const options = [];
  for (const lb of listboxes) {
    if (!isElementVisible(lb)) {
      continue;
    }
    lb.querySelectorAll('[role="option"]').forEach((opt) => {
      if (isSelectableRealOption(opt)) {
        options.push(opt);
      }
    });
  }

  return options;
}

function getVisibleReactSelectOptions(inputEl) {
  const selectors = [
    '[id^="react-select-"][id*="-option-"]',
    '[class*="__option"]',
    '[class*="-option"]',
    '[role="option"]',
  ];

  const found = [];
  const seen = new Set();

  const rsContainer = inputEl.closest?.(
    '[class*="react-select"], [class*="auto-complete"], [class*="select-shell"], [class*="select__"], [class*="-container"]',
  );
  const scopes = rsContainer ? [rsContainer, document] : [document];

  for (const scope of scopes) {
    for (const selector of selectors) {
      scope.querySelectorAll?.(selector).forEach((opt) => {
        if (!seen.has(opt) && isSelectableRealOption(opt)) {
          seen.add(opt);
          found.push(opt);
        }
      });
    }
    if (found.length > 0) {
      break;
    }
  }

  return found;
}

function hasVisibleNoOptionsMessage(inputEl) {
  const rsContainer = inputEl.closest?.(
    '[class*="react-select"], [class*="auto-complete"], [class*="select-shell"], [class*="select__"], [class*="-container"]',
  );
  const scopes = rsContainer ? [rsContainer, document] : [document];
  const selectors = [
    '[class*="no-options"]',
    '[class*="noOptions"]',
    '[class*="menu-notice"]',
    '[role="option"]',
  ];

  for (const scope of scopes) {
    for (const selector of selectors) {
      const nodes = scope.querySelectorAll?.(selector) || [];
      for (const node of Array.from(nodes)) {
        if (!isElementVisible(node)) {
          continue;
        }
        const text = sanitizeLabel(node.textContent ?? '');
        if (text && NO_OPTIONS_TEXT_REGEX.test(text)) {
          return true;
        }
      }
    }
  }

  return false;
}

function clickReactSelectOption(optionEl) {
  if (!optionEl) {
    return;
  }
  if (typeof PointerEvent !== 'undefined') {
    optionEl.dispatchEvent(
      new PointerEvent('pointerdown', { bubbles: true, cancelable: true }),
    );
  }
  optionEl.dispatchEvent(
    new MouseEvent('mousedown', { bubbles: true, cancelable: true }),
  );
  optionEl.dispatchEvent(
    new MouseEvent('mouseup', { bubbles: true, cancelable: true }),
  );
  optionEl.click();
}

function dismissAndClearReactSelect(inputEl) {
  setReactSafeInputValue(inputEl, '', { skipBlur: true });
  const KeyEventCtor =
    typeof KeyboardEvent !== 'undefined' ? KeyboardEvent : Event;
  const escInit = {
    key: 'Escape',
    code: 'Escape',
    keyCode: 27,
    which: 27,
    bubbles: true,
    cancelable: true,
  };
  inputEl.dispatchEvent(new KeyEventCtor('keydown', escInit));
  inputEl.dispatchEvent(new KeyEventCtor('keyup', escInit));
  if (typeof inputEl.blur === 'function') {
    inputEl.blur();
  }
  const BlurEventCtor = typeof FocusEvent !== 'undefined' ? FocusEvent : Event;
  inputEl.dispatchEvent(
    new BlurEventCtor('blur', { bubbles: true, cancelable: true }),
  );
}

function waitForReactSelectOptions(inputEl, observeTarget) {
  return new Promise((resolve) => {
    const immediate = getVisibleReactSelectOptions(inputEl);
    if (immediate.length > 0) {
      resolve(immediate);
      return;
    }

    let settled = false;
    let noOptionsTimer = null;
    const finish = (found) => {
      if (settled) return;
      settled = true;
      observer.disconnect();
      window.clearTimeout(timerId);
      if (noOptionsTimer !== null) {
        window.clearTimeout(noOptionsTimer);
      }
      resolve(found);
    };

    const check = () => {
      const visible = getVisibleReactSelectOptions(inputEl);
      if (visible.length > 0) {
        finish(visible);
        return;
      }
      if (noOptionsTimer === null && hasVisibleNoOptionsMessage(inputEl)) {
        noOptionsTimer = window.setTimeout(() => {
          finish(getVisibleReactSelectOptions(inputEl));
        }, 120);
      }
    };

    const observer = new MutationObserver(check);

    observer.observe(observeTarget, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['style', 'class', 'hidden', 'aria-hidden'],
    });

    if (hasVisibleNoOptionsMessage(inputEl)) {
      noOptionsTimer = window.setTimeout(() => {
        finish(getVisibleReactSelectOptions(inputEl));
      }, 120);
    }

    const timerId = window.setTimeout(() => {
      finish(getVisibleReactSelectOptions(inputEl));
    }, REACT_SELECT_WAIT_MS);
  });
}

/**
 * Fills a React-Select / autocomplete combobox (Greenhouse School/Degree/Discipline/Country,
 * DemoQA Subjects/State/City) by opening the menu, typing WITHOUT premature blur, waiting up
 * to 1000ms for real options (trying clean/synonym search queries), and clicking a real option
 * so React commits state. If no real option matches (or "No options" is shown), clears typed
 * search text, closes the menu via Escape + blur, and returns false so the field stays Needs Input.
 */
export async function fillReactSelectCombobox(
  inputEl,
  targetValue,
  fieldLabel = '',
) {
  const trimmedTarget = String(targetValue || '').trim();
  if (!trimmedTarget || !isElementVisible(inputEl) || inputEl.disabled) {
    return false;
  }

  const controlContainer = inputEl.closest?.(
    '[class*="select__control"], [class*="-control"], [class*="select-shell"], [class*="auto-complete"]',
  );
  if (controlContainer) {
    controlContainer.dispatchEvent(
      new MouseEvent('mousedown', { bubbles: true, cancelable: true }),
    );
    controlContainer.dispatchEvent(
      new MouseEvent('mouseup', { bubbles: true, cancelable: true }),
    );
    controlContainer.click();
  }

  const observeTarget =
    inputEl.closest?.('form, section') ??
    document.body ??
    document.documentElement;

  const searchQueries = buildComboboxSearchQueries(trimmedTarget, fieldLabel);
  const queriesToTry =
    searchQueries.length > 0 ? searchQueries : [trimmedTarget];

  for (const query of queriesToTry) {
    inputEl.focus?.();
    setReactSafeInputValue(inputEl, query, { skipBlur: true });
    inputEl.focus?.();

    const options = await waitForReactSelectOptions(inputEl, observeTarget);
    if (options.length > 0) {
      const bestOption =
        pickBestOption(options, query, query.slice(0, 4)) ||
        pickBestOption(options, trimmedTarget, trimmedTarget.slice(0, 4));
      if (bestOption) {
        clickReactSelectOption(bestOption);
        markElementAutoFilled(controlContainer || inputEl);
        return true;
      }
    }
  }

  // No real selectable option matched — clear search text & close menu cleanly
  dismissAndClearReactSelect(inputEl);
  return false;
}

function pickBestOption(options, targetValue, searchPrefix) {
  const targetLower = targetValue.trim().toLowerCase();
  const prefixLower = searchPrefix.trim().toLowerCase();

  const exact = options.find(
    (opt) => sanitizeLabel(opt.textContent ?? '').toLowerCase() === targetLower,
  );
  if (exact) {
    return exact;
  }

  const substring = options.find((opt) => {
    const text = sanitizeLabel(opt.textContent ?? '').toLowerCase();
    return (
      text.length >= 2 &&
      targetLower.length >= 2 &&
      (text.includes(targetLower) || targetLower.includes(text))
    );
  });
  if (substring) {
    return substring;
  }

  if (prefixLower.length >= 4) {
    const prefixMatch = options.find((opt) => {
      const text = sanitizeLabel(opt.textContent ?? '').toLowerCase();
      return text.startsWith(prefixLower) || text.includes(` ${prefixLower}`);
    });
    if (prefixMatch) {
      return prefixMatch;
    }
  }

  return null;
}

/**
 * Fills an async [role="combobox"] or React-Select autocomplete by typing a prefix
 * without premature blur, observing options via MutationObserver, and clicking the best match.
 */
export async function fillAsyncCombobox(
  comboboxEl,
  targetValue,
  fieldLabel = '',
) {
  const trimmedTarget = String(targetValue || '').trim();
  if (!trimmedTarget || !isElementVisible(comboboxEl)) {
    return false;
  }

  if (isReactSelectInput(comboboxEl)) {
    return fillReactSelectCombobox(comboboxEl, trimmedTarget, fieldLabel);
  }

  const searchPrefix = trimmedTarget.slice(0, Math.min(trimmedTarget.length, 6));
  comboboxEl.focus?.();
  setReactSafeInputValue(comboboxEl, searchPrefix, { skipBlur: true });
  comboboxEl.focus?.();

  const observeTarget =
    comboboxEl.closest('section, form') ??
    document.body ??
    document.documentElement;

  const options = await new Promise((resolve) => {
    const immediate = getVisibleListboxOptions(comboboxEl);
    if (immediate.length > 0) {
      resolve(immediate);
      return;
    }

    let settled = false;
    const finish = (found) => {
      if (settled) return;
      settled = true;
      observer.disconnect();
      window.clearTimeout(timerId);
      resolve(found);
    };

    const observer = new MutationObserver(() => {
      const visibleOptions = getVisibleListboxOptions(comboboxEl);
      if (visibleOptions.length > 0) {
        finish(visibleOptions);
      }
    });

    observer.observe(observeTarget, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: [
        'style',
        'class',
        'hidden',
        'aria-hidden',
        'aria-expanded',
      ],
    });

    const timerId = window.setTimeout(() => {
      finish(getVisibleListboxOptions(comboboxEl));
    }, COMBOBOX_WAIT_MS);
  });

  if (options.length === 0) {
    dismissAndClearReactSelect(comboboxEl);
    return false;
  }

  const bestOption = pickBestOption(options, trimmedTarget, searchPrefix);
  if (!bestOption) {
    dismissAndClearReactSelect(comboboxEl);
    return false;
  }

  clickReactSelectOption(bestOption);

  // If the combobox input itself was not updated by the option click handler, sync it
  if (
    typeof HTMLInputElement !== 'undefined' &&
    comboboxEl instanceof HTMLInputElement &&
    comboboxEl.value.trim().toLowerCase() !== trimmedTarget.toLowerCase()
  ) {
    const selectedText =
      sanitizeLabel(bestOption.textContent ?? '') || trimmedTarget;
    setReactSafeInputValue(comboboxEl, selectedText);
  }

  markElementAutoFilled(comboboxEl);
  return true;
}

function getControlLabel(control) {
  const id = control.getAttribute('id');
  if (id) {
    const label = document.querySelector(
      `label[for="${escapeCssValue(id)}"]`,
    );
    if (label?.textContent) {
      const cleaned = sanitizeLabel(label.textContent);
      if (cleaned) return cleaned;
    }
  }

  const wrappingLabel = control.closest('label');
  if (wrappingLabel?.textContent) {
    const cleaned = sanitizeLabel(wrappingLabel.textContent);
    if (cleaned) return cleaned;
  }

  const fallback =
    control.getAttribute('aria-label') ||
    control.getAttribute('placeholder') ||
    control.getAttribute('data-automation-id') ||
    control.getAttribute('data-qa') ||
    control.getAttribute('name') ||
    '';

  return sanitizeLabel(fallback);
}

function classifyWorkSubField(control) {
  const label = getControlLabel(control);
  const identifier =
    `${label} ${control.getAttribute('name') ?? ''} ${control.getAttribute('data-qa') ?? ''} ${control.getAttribute('data-automation-id') ?? ''}`.trim();

  if (
    control instanceof HTMLInputElement &&
    control.type.toLowerCase() === 'checkbox'
  ) {
    if (/\b(?:current(?:ly)?|present)\b/i.test(identifier)) {
      return 'is_current_role';
    }
    return null;
  }

  if (
    control instanceof HTMLTextAreaElement ||
    /\b(?:role\s+summary|summary|description|responsibilities|achievements)\b/i.test(
      identifier,
    )
  ) {
    return 'summary_text';
  }

  if (
    /\b(?:company(?:\s+name)?|employer(?:\s+name)?|organization)\b/i.test(
      identifier,
    )
  ) {
    return 'company_name';
  }

  if (/\b(?:job\s+title|position|role|title)\b/i.test(identifier)) {
    return 'job_title';
  }

  if (/\b(?:start\s*date|from\s*date|\bfrom\b)\b/i.test(identifier)) {
    return 'start_date';
  }

  if (/\b(?:end\s*date|to\s*date|\bto\b)\b/i.test(identifier)) {
    return 'end_date';
  }

  if (/\b(?:location|city)\b/i.test(identifier)) {
    return 'location';
  }

  return null;
}

function countWorkSubFields(container) {
  const matchedKeys = new Set();
  container.querySelectorAll(WORK_FIELD_CONTROL_SELECTOR).forEach((ctrl) => {
    if (ctrl.closest('[data-hireloop-ui]') || !isElementVisible(ctrl)) {
      return;
    }
    const key = classifyWorkSubField(ctrl);
    if (key) {
      matchedKeys.add(key);
    }
  });
  return matchedKeys.size;
}

function findWorkExperienceRepeaterContainer() {
  const explicit = document.querySelector(
    '[data-repeater-group="work_experience"]',
  );
  if (explicit && isElementVisible(explicit)) {
    return explicit;
  }

  const sections = Array.from(document.querySelectorAll('section, fieldset'));
  for (const section of sections) {
    if (section.closest('[data-hireloop-ui]') || !isElementVisible(section)) {
      continue;
    }

    const heading = section.querySelector('h1, h2, h3, h4, legend');
    const headingText = heading?.textContent ?? '';
    if (
      WORK_SECTION_HEADING_REGEX.test(headingText) &&
      countWorkSubFields(section) >= 2
    ) {
      return section;
    }
  }

  return null;
}

export function isInsideWorkExperienceRepeater(el) {
  const container = findWorkExperienceRepeaterContainer();
  return container !== null && container.contains(el);
}

function getRenderedWorkBlocks(container) {
  const explicitItems = Array.from(
    container.querySelectorAll('[data-repeater-item]'),
  ).filter(
    (item) => !item.closest('[data-hireloop-ui]') && isElementVisible(item),
  );

  if (explicitItems.length > 0) {
    return explicitItems;
  }

  const childBlocks = Array.from(container.children).filter(
    (child) =>
      child instanceof HTMLElement &&
      !child.closest('[data-hireloop-ui]') &&
      isElementVisible(child) &&
      countWorkSubFields(child) >= 2,
  );

  if (childBlocks.length > 0) {
    return childBlocks;
  }

  return countWorkSubFields(container) >= 2 ? [container] : [];
}

function findAddWorkExperienceButton(container) {
  const scopes = [container];
  if (container.parentElement) {
    scopes.push(container.parentElement);
  }

  for (const scope of scopes) {
    const buttons = Array.from(
      scope.querySelectorAll('button, [role="button"], a'),
    );
    for (const btn of buttons) {
      if (btn.closest('[data-hireloop-ui]') || !isElementVisible(btn)) {
        continue;
      }
      const text = sanitizeLabel(
        `${btn.textContent ?? ''} ${btn.getAttribute('aria-label') ?? ''}`,
      );
      if (ADD_WORK_EXP_BUTTON_REGEX.test(text)) {
        return btn;
      }
    }
  }

  return null;
}

function waitForNewWorkBlock(container, previousCount, addButton) {
  return new Promise((resolve) => {
    let settled = false;

    const finish = (added) => {
      if (settled) return;
      settled = true;
      observer.disconnect();
      window.clearTimeout(timerId);
      resolve(added);
    };

    const observer = new MutationObserver(() => {
      if (getRenderedWorkBlocks(container).length > previousCount) {
        finish(true);
      }
    });

    observer.observe(container, {
      childList: true,
      subtree: true,
    });

    const timerId = window.setTimeout(() => {
      finish(getRenderedWorkBlocks(container).length > previousCount);
    }, REPEATER_WAIT_MS);

    addButton.click();

    // Handle synchronous DOM insertion immediately
    if (getRenderedWorkBlocks(container).length > previousCount) {
      finish(true);
    }
  });
}

function fillSingleWorkBlock(block, exp) {
  let filled = 0;
  const controls = Array.from(
    block.querySelectorAll(WORK_FIELD_CONTROL_SELECTOR),
  );

  for (const control of controls) {
    if (control.closest('[data-hireloop-ui]') || !isElementVisible(control)) {
      continue;
    }

    const key = classifyWorkSubField(control);
    if (!key) {
      continue;
    }

    if (key === 'is_current_role') {
      if (control instanceof HTMLInputElement && control.type === 'checkbox') {
        if (control.checked !== exp.is_current_role) {
          control.click();
        }
        markElementAutoFilled(control);
        filled += 1;
      }
      continue;
    }

    const value = exp[key];
    if (typeof value !== 'string' || value.trim().length === 0) {
      continue;
    }

    const ok = setReactSafeInputValue(control, value);
    if (ok) {
      markElementAutoFilled(control);
      filled += 1;
    }
  }

  return filled;
}

/**
 * Expands dynamic Work Experience repeater blocks via MutationObserver (2000ms safety timeout)
 * and fills each block's fields using setReactSafeInputValue + Soft Green styling.
 */
export async function fillWorkExperienceRepeaters(experiences) {
  if (experiences.length === 0) {
    return 0;
  }

  const container = findWorkExperienceRepeaterContainer();
  if (!container) {
    return 0;
  }

  let blocks = getRenderedWorkBlocks(container);
  let safetyClicks = 0;

  while (
    blocks.length < experiences.length &&
    safetyClicks < experiences.length
  ) {
    const addButton = findAddWorkExperienceButton(container);
    if (!addButton) {
      break;
    }

    safetyClicks += 1;
    const added = await waitForNewWorkBlock(container, blocks.length, addButton);
    blocks = getRenderedWorkBlocks(container);

    if (!added) {
      break;
    }
  }

  let totalFilled = 0;
  const countToFill = Math.min(blocks.length, experiences.length);

  for (let i = 0; i < countToFill; i += 1) {
    const block = blocks[i];
    const exp = experiences[i];
    if (block && exp) {
      totalFilled += fillSingleWorkBlock(block, exp);
    }
  }

  return totalFilled;
}
