const MAX_LABEL_LENGTH = 300;
const MAX_OPTIONS = 25;

const CONTROL_SELECTOR = [
  'input:not([type="hidden"]):not([type="submit"]):not([type="button"]):not([type="reset"]):not([type="image"])',
  'select',
  'textarea',
  '[role="combobox"]',
].join(', ');

const IGNORED_TEXT_TAGS = new Set([
  'SCRIPT',
  'STYLE',
  'NOSCRIPT',
  'TEMPLATE',
  'SVG',
  'INPUT',
  'SELECT',
  'TEXTAREA',
  'BUTTON',
]);

const HEADING_SELECTOR = 'h1, h2, h3, h4';

const SELECT_PLACEHOLDER_PATTERN =
  /^(?:select(?:\s+an?\s+option|\s+one|\.\.\.)?|choose(?:\s+an?\s+option|\s+one|\.\.\.)?|please\s+select.*|--.*|—.*)$/i;

function escapeSelectorValue(value) {
  if (typeof CSS !== 'undefined' && typeof CSS.escape === 'function') {
    return CSS.escape(value);
  }
  return value.replace(/([!"#$%&'()*+,./:;<=>?@[\\\]^`{|}~])/g, '\\$1');
}

/**
 * Guardrail #5: Strip HTML tags, zero-width/invisible Unicode characters,
 * and control characters; collapse whitespace; trim; and cap at 300 chars.
 * @param {string} text
 * @returns {string}
 */
export function sanitizeLabel(text) {
  const cleaned = text
    .replace(/<[^>]*>/g, ' ')
    .replace(/[\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/g, '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F]/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (cleaned.length <= MAX_LABEL_LENGTH) {
    return cleaned;
  }
  return cleaned.slice(0, MAX_LABEL_LENGTH).trimEnd();
}

function isHiddenByStyleOrAttrs(el) {
  if (
    el.hasAttribute('hidden') ||
    el.hasAttribute('disabled') ||
    el.getAttribute('aria-hidden') === 'true'
  ) {
    return true;
  }

  if (el instanceof HTMLElement && el.hidden) {
    return true;
  }

  if (
    typeof window !== 'undefined' &&
    typeof window.getComputedStyle === 'function'
  ) {
    const style = window.getComputedStyle(el);
    if (
      style.display === 'none' ||
      style.visibility === 'hidden' ||
      style.visibility === 'collapse' ||
      parseFloat(style.opacity) === 0
    ) {
      return true;
    }
  }

  return false;
}

export function isElementVisible(el) {
  if (isHiddenByStyleOrAttrs(el)) {
    return false;
  }

  let ancestor = el.parentElement;
  while (ancestor) {
    if (isHiddenByStyleOrAttrs(ancestor)) {
      return false;
    }
    ancestor = ancestor.parentElement;
  }

  const rect = el.getBoundingClientRect();
  if (rect.width === 0 && rect.height === 0) {
    return false;
  }

  return true;
}

function isNodeHiddenForText(el) {
  if (
    el.hasAttribute('hidden') ||
    el.getAttribute('aria-hidden') === 'true'
  ) {
    return true;
  }

  if (el instanceof HTMLElement && el.hidden) {
    return true;
  }

  if (
    typeof window !== 'undefined' &&
    typeof window.getComputedStyle === 'function'
  ) {
    const style = window.getComputedStyle(el);
    if (
      style.display === 'none' ||
      style.visibility === 'hidden' ||
      style.visibility === 'collapse' ||
      parseFloat(style.opacity) === 0 ||
      parseFloat(style.fontSize) === 0
    ) {
      return true;
    }
  }

  return false;
}

function extractVisibleText(node) {
  if (node.nodeType === Node.TEXT_NODE) {
    return node.textContent ?? '';
  }

  if (node.nodeType !== Node.ELEMENT_NODE) {
    return '';
  }

  if (IGNORED_TEXT_TAGS.has(node.tagName) || isNodeHiddenForText(node)) {
    return '';
  }

  const parts = [];
  for (const child of Array.from(node.childNodes)) {
    const chunk = extractVisibleText(child);
    if (chunk.length > 0) {
      parts.push(chunk);
    }
  }
  return parts.join(' ');
}

function resolveAriaLabelledBy(el, root) {
  const labelledBy = el.getAttribute('aria-labelledby');
  if (!labelledBy) {
    return '';
  }

  const doc = el.ownerDocument ?? (root instanceof Document ? root : document);
  const texts = [];

  for (const id of labelledBy.trim().split(/\s+/)) {
    if (!id) continue;
    const target = doc.getElementById(id);
    if (target) {
      const text = sanitizeLabel(extractVisibleText(target));
      if (text) {
        texts.push(text);
      }
    }
  }

  return sanitizeLabel(texts.join(' '));
}

function extractLabelForElement(el, root) {
  const id = el.getAttribute('id');
  if (id) {
    const escapedId = escapeSelectorValue(id);
    const labelEl =
      root.querySelector(`label[for="${escapedId}"]`) ??
      el.ownerDocument?.querySelector(`label[for="${escapedId}"]`) ??
      null;
    if (labelEl) {
      const text = sanitizeLabel(extractVisibleText(labelEl));
      if (text) {
        return text;
      }
    }
  }

  const wrappingLabel = el.closest('label');
  if (wrappingLabel) {
    const text = sanitizeLabel(extractVisibleText(wrappingLabel));
    if (text) {
      return text;
    }
  }

  return '';
}

function findPrecedingWrapperText(el) {
  let current = el;

  for (let depth = 0; depth < 2 && current?.parentElement; depth += 1) {
    const parent = current.parentElement;
    if (
      parent.tagName === 'FORM' ||
      parent.tagName === 'BODY' ||
      parent.tagName === 'SECTION' ||
      parent.tagName === 'MAIN'
    ) {
      break;
    }

    let sibling = current.previousElementSibling;
    while (sibling) {
      if (
        !sibling.matches(CONTROL_SELECTOR) &&
        !sibling.querySelector(CONTROL_SELECTOR) &&
        !sibling.matches(HEADING_SELECTOR)
      ) {
        const text = sanitizeLabel(extractVisibleText(sibling));
        if (text) {
          return text;
        }
      }
      sibling = sibling.previousElementSibling;
    }

    current = parent;
  }

  return '';
}

function resolveLabelText(el, root) {
  // (a) label[for="<id>"] (ignoring hidden child spans) or closest('label')
  const explicitLabel = extractLabelForElement(el, root);
  if (explicitLabel) {
    return explicitLabel;
  }

  // (b) aria-label or resolved aria-labelledby element text
  const ariaLabel = sanitizeLabel(el.getAttribute('aria-label') ?? '');
  if (ariaLabel) {
    return ariaLabel;
  }

  const ariaLabelledBy = resolveAriaLabelledBy(el, root);
  if (ariaLabelledBy) {
    return ariaLabelledBy;
  }

  // (c) closest preceding label/text in same field wrapper, or placeholder / data-automation-id / data-qa / name
  const wrapperText = findPrecedingWrapperText(el);
  if (wrapperText) {
    return wrapperText;
  }

  const fallbackAttrs = [
    el.getAttribute('placeholder'),
    el.getAttribute('data-automation-id'),
    el.getAttribute('data-qa'),
    el.getAttribute('name'),
  ];

  for (const attr of fallbackAttrs) {
    if (attr) {
      const cleaned = sanitizeLabel(attr);
      if (cleaned) {
        return cleaned;
      }
    }
  }

  // (d) fallback
  return 'Unlabeled Field';
}

function extractRadioOptionLabel(radio, root) {
  const fromLabel = extractLabelForElement(radio, root);
  if (fromLabel) {
    return fromLabel;
  }

  const ariaLabel = sanitizeLabel(radio.getAttribute('aria-label') ?? '');
  if (ariaLabel) {
    return ariaLabel;
  }

  const ariaLabelledBy = resolveAriaLabelledBy(radio, root);
  if (ariaLabelledBy) {
    return ariaLabelledBy;
  }

  if (radio.nextSibling && radio.nextSibling.nodeType === Node.TEXT_NODE) {
    const siblingText = sanitizeLabel(radio.nextSibling.textContent ?? '');
    if (siblingText) {
      return siblingText;
    }
  }

  return sanitizeLabel(radio.value || '');
}

function findLowestCommonContainer(elements) {
  const first = elements[0];
  if (!first) {
    return null;
  }

  let candidate = first.parentElement;
  while (candidate) {
    const container = candidate;
    if (elements.every((el) => container.contains(el))) {
      return container;
    }
    candidate = candidate.parentElement;
  }
  return null;
}

function resolveRadioGroupContainer(radios) {
  const first = radios[0];
  if (!first) {
    return null;
  }

  const explicitGroup = first.closest('[role="radiogroup"]');
  if (explicitGroup && radios.every((r) => explicitGroup.contains(r))) {
    return explicitGroup;
  }

  const common = findLowestCommonContainer(radios);
  if (common && common.tagName !== 'FORM' && common.tagName !== 'BODY') {
    const otherControls = Array.from(
      common.querySelectorAll(CONTROL_SELECTOR),
    ).filter((ctrl) => !radios.includes(ctrl));
    if (otherControls.length === 0) {
      return common;
    }
  }

  return null;
}

function resolveRadioGroupLabel(radios, groupContainer, root) {
  const first = radios[0];
  if (!first) {
    return { label: 'Unlabeled Field', usedLegend: null };
  }

  if (groupContainer) {
    const groupAriaLabel = sanitizeLabel(
      groupContainer.getAttribute('aria-label') ?? '',
    );
    if (groupAriaLabel) {
      return { label: groupAriaLabel, usedLegend: null };
    }

    const groupAriaLabelledBy = resolveAriaLabelledBy(groupContainer, root);
    if (groupAriaLabelledBy) {
      return { label: groupAriaLabelledBy, usedLegend: null };
    }

    if (groupContainer.tagName === 'FIELDSET') {
      const legend = groupContainer.querySelector(':scope > legend');
      if (legend) {
        const legendText = sanitizeLabel(extractVisibleText(legend));
        if (legendText) {
          return { label: legendText, usedLegend: legend };
        }
      }
    }

    // Look for a question label inside the group container before the radio inputs
    for (const child of Array.from(groupContainer.children)) {
      if (
        child.querySelector('input[type="radio"]') ||
        child.matches('input[type="radio"]')
      ) {
        break;
      }
      if (!child.matches(HEADING_SELECTOR)) {
        const text = sanitizeLabel(extractVisibleText(child));
        if (text) {
          return { label: text, usedLegend: null };
        }
      }
    }

    const precedingText = findPrecedingWrapperText(groupContainer);
    if (precedingText) {
      return { label: precedingText, usedLegend: null };
    }
  }

  const fallbackAttrs = [
    first.getAttribute('aria-label'),
    first.getAttribute('data-automation-id'),
    first.getAttribute('data-qa'),
    first.getAttribute('name'),
  ];
  for (const attr of fallbackAttrs) {
    if (attr) {
      const cleaned = sanitizeLabel(attr);
      if (cleaned) {
        return { label: cleaned, usedLegend: null };
      }
    }
  }

  return { label: 'Unlabeled Field', usedLegend: null };
}

function resolveSectionHeader(el, skipLegend = null) {
  let current = el;

  while (current) {
    // Check preceding siblings at this level for headings
    let sibling = current.previousElementSibling;
    while (sibling) {
      if (sibling.matches(HEADING_SELECTOR) && !isNodeHiddenForText(sibling)) {
        const text = sanitizeLabel(extractVisibleText(sibling));
        if (text) {
          return text;
        }
      }

      if (
        !sibling.matches(CONTROL_SELECTOR) &&
        !sibling.querySelector(CONTROL_SELECTOR) &&
        sibling.tagName !== 'FIELDSET'
      ) {
        const nestedHeadings = sibling.querySelectorAll(HEADING_SELECTOR);
        for (let i = nestedHeadings.length - 1; i >= 0; i -= 1) {
          const heading = nestedHeadings[i];
          if (heading && !isNodeHiddenForText(heading)) {
            const text = sanitizeLabel(extractVisibleText(heading));
            if (text) {
              return text;
            }
          }
        }
      }

      sibling = sibling.previousElementSibling;
    }

    const parent = current.parentElement;
    if (!parent) {
      break;
    }

    if (parent.tagName === 'FIELDSET') {
      const legend = parent.querySelector(':scope > legend');
      if (legend && legend !== skipLegend && !isNodeHiddenForText(legend)) {
        const text = sanitizeLabel(extractVisibleText(legend));
        if (text) {
          return text;
        }
      }
    }

    current = parent;
  }

  return '';
}

function resolveFieldType(el) {
  if (el.getAttribute('role') === 'combobox') {
    return 'combobox';
  }

  if (el instanceof HTMLSelectElement) {
    return 'select';
  }

  if (el instanceof HTMLTextAreaElement) {
    return 'textarea';
  }

  if (el instanceof HTMLInputElement) {
    const inputType = el.type.toLowerCase();
    switch (inputType) {
      case 'email':
        return 'email';
      case 'tel':
        return 'tel';
      case 'url':
        return 'url';
      case 'number':
        return 'number';
      case 'date':
      case 'month':
      case 'week':
      case 'datetime-local':
        return 'date';
      case 'radio':
        return 'radio';
      case 'checkbox':
        return 'checkbox';
      case 'file':
        return 'file';
      default:
        return 'text';
    }
  }

  return 'text';
}

function extractAutomationId(el) {
  return (
    el.getAttribute('data-automation-id')?.trim() ||
    el.getAttribute('data-qa')?.trim() ||
    el.getAttribute('id')?.trim() ||
    el.getAttribute('name')?.trim() ||
    ''
  );
}

function extractSelectOptions(select) {
  const options = [];

  for (const opt of Array.from(select.options)) {
    if (options.length >= MAX_OPTIONS) {
      break;
    }

    const text = sanitizeLabel(opt.textContent ?? '');
    if (!text) {
      continue;
    }

    const isPlaceholderText = SELECT_PLACEHOLDER_PATTERN.test(text);
    const hasEmptyValue = opt.value.trim() === '';

    if (
      (hasEmptyValue &&
        (opt.index === 0 || isPlaceholderText || opt.disabled)) ||
      (opt.index === 0 &&
        isPlaceholderText &&
        (opt.disabled || !opt.hasAttribute('value')))
    ) {
      continue;
    }

    options.push(text);
  }

  return options;
}

function extractComboboxOptions(el, root) {
  const controlsId = el.getAttribute('aria-controls');
  if (!controlsId) {
    return [];
  }

  const doc = el.ownerDocument ?? (root instanceof Document ? root : document);
  const listbox = doc.getElementById(controlsId);
  if (!listbox) {
    return [];
  }

  const options = [];
  for (const opt of Array.from(listbox.querySelectorAll('[role="option"]'))) {
    if (options.length >= MAX_OPTIONS) {
      break;
    }
    const text = sanitizeLabel(extractVisibleText(opt));
    if (text) {
      options.push(text);
    }
  }
  return options;
}

function isFieldRequired(el) {
  return (
    el.hasAttribute('required') || el.getAttribute('aria-required') === 'true'
  );
}

/**
 * Distills visible career-page form controls into compact field descriptors,
 * stamping each with data-hl-uid while skipping hidden, extension-UI, and password inputs.
 */
export function distillCareerPageDOM(root = document) {
  const portal_domain =
    typeof window !== 'undefined' && window.location?.hostname
      ? window.location.hostname
      : 'unknown';

  const candidates = Array.from(root.querySelectorAll(CONTROL_SELECTOR));
  const fields = [];
  const seenRadioGroups = new Set();

  let skipped_hidden_count = 0;
  let skipped_sensitive_count = 0;
  let fieldCounter = 0;

  for (const el of candidates) {
    if (el.closest('[data-hireloop-ui]')) {
      continue;
    }

    if (
      el instanceof HTMLInputElement &&
      el.type.toLowerCase() === 'password'
    ) {
      skipped_sensitive_count += 1;
      continue;
    }

    if (!isElementVisible(el)) {
      skipped_hidden_count += 1;
      continue;
    }

    // Deduplicate radio groups sharing the same name
    if (
      el instanceof HTMLInputElement &&
      el.type.toLowerCase() === 'radio' &&
      el.name.trim().length > 0
    ) {
      const groupName = el.name;
      if (seenRadioGroups.has(groupName)) {
        continue;
      }
      seenRadioGroups.add(groupName);

      const escapedName = escapeSelectorValue(groupName);
      const groupRadios = Array.from(
        root.querySelectorAll(`input[type="radio"][name="${escapedName}"]`),
      ).filter(
        (radio) =>
          !radio.closest('[data-hireloop-ui]') && isElementVisible(radio),
      );

      if (groupRadios.length === 0) {
        continue;
      }

      fieldCounter += 1;
      const field_uid = `hl-field-${fieldCounter}`;
      const groupContainer = resolveRadioGroupContainer(groupRadios);

      if (groupContainer) {
        groupContainer.setAttribute('data-hl-uid', field_uid);
      }
      for (const radio of groupRadios) {
        radio.setAttribute('data-hl-uid', field_uid);
      }

      const { label: label_text, usedLegend } = resolveRadioGroupLabel(
        groupRadios,
        groupContainer,
        root,
      );
      const section_header = resolveSectionHeader(
        groupContainer ?? el,
        usedLegend,
      );

      const options = [];
      for (const radio of groupRadios) {
        if (options.length >= MAX_OPTIONS) {
          break;
        }
        const optLabel = extractRadioOptionLabel(radio, root);
        if (optLabel) {
          options.push(optLabel);
        }
      }

      const required =
        groupRadios.some((r) => isFieldRequired(r)) ||
        (groupContainer !== null && isFieldRequired(groupContainer));

      fields.push({
        field_uid,
        label_text,
        section_header,
        field_type: 'radio',
        automation_id:
          (groupContainer ? extractAutomationId(groupContainer) : '') ||
          extractAutomationId(el),
        options,
        required,
      });
      continue;
    }

    fieldCounter += 1;
    const field_uid = `hl-field-${fieldCounter}`;
    el.setAttribute('data-hl-uid', field_uid);

    const field_type = resolveFieldType(el);
    const label_text = resolveLabelText(el, root);
    const section_header = resolveSectionHeader(el);
    const automation_id = extractAutomationId(el);

    let options = [];
    if (el instanceof HTMLSelectElement) {
      options = extractSelectOptions(el);
    } else if (field_type === 'combobox') {
      options = extractComboboxOptions(el, root);
    }

    fields.push({
      field_uid,
      label_text,
      section_header,
      field_type,
      automation_id,
      options,
      required: isFieldRequired(el),
    });
  }

  const estimated_tokens = Math.ceil(JSON.stringify(fields).length / 4);

  return {
    portal_domain,
    fields,
    estimated_tokens,
    skipped_hidden_count,
    skipped_sensitive_count,
  };
}
