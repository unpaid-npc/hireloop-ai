import { markElementAutoFilled } from './confidenceUi';
import { isElementVisible, sanitizeLabel } from './domDistiller';
import { setReactSafeInputValue } from './reactSafeFiller';
import type { WorkExperienceItem } from './types';

const ADD_WORK_EXP_BUTTON_REGEX =
  /add\s*(another)?\s*(work\s*)?(experience|position|job)/i;

const WORK_SECTION_HEADING_REGEX =
  /\b(?:work\s+experience|employment\s+history|professional\s+experience)\b/i;

const WORK_FIELD_CONTROL_SELECTOR =
  'input:not([type="hidden"]):not([type="submit"]):not([type="button"]):not([type="reset"]):not([type="file"]):not([type="password"]), textarea, select';

const COMBOBOX_WAIT_MS = 400;
const REPEATER_WAIT_MS = 2000;

function escapeCssValue(value: string): string {
  if (typeof CSS !== 'undefined' && typeof CSS.escape === 'function') {
    return CSS.escape(value);
  }
  return value.replace(/([!"#$%&'()*+,./:;<=>?@[\\\]^`{|}~])/g, '\\$1');
}

function getVisibleListboxOptions(comboboxEl: HTMLElement): HTMLElement[] {
  const listboxes: Element[] = [];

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

  const options: HTMLElement[] = [];
  for (const lb of listboxes) {
    if (!isElementVisible(lb)) {
      continue;
    }
    lb.querySelectorAll<HTMLElement>('[role="option"]').forEach((opt) => {
      if (isElementVisible(opt)) {
        options.push(opt);
      }
    });
  }

  return options;
}

function pickBestOption(
  options: HTMLElement[],
  targetValue: string,
  searchPrefix: string,
): HTMLElement | null {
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
      text.length > 0 &&
      (text.includes(targetLower) || targetLower.includes(text))
    );
  });
  if (substring) {
    return substring;
  }

  const prefixMatch = options.find((opt) =>
    sanitizeLabel(opt.textContent ?? '')
      .toLowerCase()
      .includes(prefixLower),
  );
  return prefixMatch ?? null;
}

/**
 * Fills an async [role="combobox"] by typing the first 4 characters of targetValue,
 * observing [role="listbox"] via MutationObserver (up to 400ms), and clicking the best match.
 */
export async function fillAsyncCombobox(
  comboboxEl: HTMLElement,
  targetValue: string,
): Promise<boolean> {
  const trimmedTarget = targetValue.trim();
  if (!trimmedTarget || !isElementVisible(comboboxEl)) {
    return false;
  }

  const searchPrefix = trimmedTarget.slice(0, 4);
  comboboxEl.focus();
  setReactSafeInputValue(comboboxEl, searchPrefix);
  comboboxEl.focus();

  const observeTarget =
    comboboxEl.closest('section, form') ?? document.body ?? document.documentElement;

  const options = await new Promise<HTMLElement[]>((resolve) => {
    const immediate = getVisibleListboxOptions(comboboxEl);
    if (immediate.length > 0) {
      resolve(immediate);
      return;
    }

    let settled = false;
    const finish = (found: HTMLElement[]) => {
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
      attributeFilter: ['style', 'class', 'hidden', 'aria-hidden', 'aria-expanded'],
    });

    const timerId = window.setTimeout(() => {
      finish(getVisibleListboxOptions(comboboxEl));
    }, COMBOBOX_WAIT_MS);
  });

  if (options.length === 0) {
    return false;
  }

  const bestOption = pickBestOption(options, trimmedTarget, searchPrefix);
  if (!bestOption) {
    return false;
  }

  bestOption.dispatchEvent(
    new MouseEvent('mousedown', { bubbles: true, cancelable: true }),
  );
  bestOption.click();

  // If the combobox input itself was not updated by the option click handler, sync it
  if (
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

function getControlLabel(control: HTMLElement): string {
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

function classifyWorkSubField(
  control: HTMLElement,
): keyof WorkExperienceItem | null {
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

  if (/\b(?:company(?:\s+name)?|employer(?:\s+name)?|organization)\b/i.test(identifier)) {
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

function countWorkSubFields(container: Element): number {
  const matchedKeys = new Set<keyof WorkExperienceItem>();
  container
    .querySelectorAll<HTMLElement>(WORK_FIELD_CONTROL_SELECTOR)
    .forEach((ctrl) => {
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

function findWorkExperienceRepeaterContainer(): HTMLElement | null {
  const explicit = document.querySelector<HTMLElement>(
    '[data-repeater-group="work_experience"]',
  );
  if (explicit && isElementVisible(explicit)) {
    return explicit;
  }

  const sections = Array.from(
    document.querySelectorAll<HTMLElement>('section, fieldset'),
  );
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

export function isInsideWorkExperienceRepeater(el: Element): boolean {
  const container = findWorkExperienceRepeaterContainer();
  return container !== null && container.contains(el);
}

function getRenderedWorkBlocks(container: HTMLElement): HTMLElement[] {
  const explicitItems = Array.from(
    container.querySelectorAll<HTMLElement>('[data-repeater-item]'),
  ).filter((item) => !item.closest('[data-hireloop-ui]') && isElementVisible(item));

  if (explicitItems.length > 0) {
    return explicitItems;
  }

  const childBlocks = Array.from(container.children).filter(
    (child): child is HTMLElement =>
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

function findAddWorkExperienceButton(
  container: HTMLElement,
): HTMLElement | null {
  const scopes: Element[] = [container];
  if (container.parentElement) {
    scopes.push(container.parentElement);
  }

  for (const scope of scopes) {
    const buttons = Array.from(
      scope.querySelectorAll<HTMLElement>('button, [role="button"], a'),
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

function waitForNewWorkBlock(
  container: HTMLElement,
  previousCount: number,
  addButton: HTMLElement,
): Promise<boolean> {
  return new Promise((resolve) => {
    let settled = false;

    const finish = (added: boolean) => {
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

function fillSingleWorkBlock(
  block: HTMLElement,
  exp: WorkExperienceItem,
): number {
  let filled = 0;
  const controls = Array.from(
    block.querySelectorAll<HTMLElement>(WORK_FIELD_CONTROL_SELECTOR),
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
export async function fillWorkExperienceRepeaters(
  experiences: WorkExperienceItem[],
): Promise<number> {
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
