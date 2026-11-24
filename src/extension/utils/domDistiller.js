const MAX_LABEL_LENGTH = 300;
const MAX_OPTIONS = 25;
const MAX_TRAVERSAL_DEPTH = 6;

const HIRELOOP_HOST_IDS = new Set([
  'hireloop-shadow-host',
  'hireloop-widget-host',
  'hireloop-overlay-host',
]);

const CONTROL_SELECTOR = [
  'input:not([type="hidden"]):not([type="submit"]):not([type="button"]):not([type="reset"]):not([type="image"])',
  'select',
  'textarea',
  '[role="combobox"]',
  '[role="listbox"]',
  '[role="radiogroup"]',
  '[role="checkbox"]',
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

const OTP_SENSITIVE_PATTERN =
  /(?:one-time|one\s+time\s+(?:code|passcode|password)|\botp\b|verification\s*code|2fa|two-factor|mfa\s*code|security\s*code|captcha)/i;

const NON_APPLICATION_IFRAME_SRC_REGEX =
  /(?:recaptcha|hcaptcha|challenges\.cloudflare\.com|doubleclick|googletagmanager|google-analytics|facebook\.com\/tr|segment\.io|hotjar|intercom|stripe\.com|about:blank)/i;

// Tracks elements stamped during the most recent distillation (supports open Shadow DOM & same-origin iframes)
const distilledElementMap = new Map();
const distilledRadioListMap = new Map();

function escapeSelectorValue(value) {
  if (typeof CSS !== 'undefined' && typeof CSS.escape === 'function') {
    return CSS.escape(value);
  }
  return value.replace(/([!"#$%&'()*+,./:;<=>?@[\\\]^`{|}~])/g, '\\$1');
}

function isInputElement(el) {
  return Boolean(el && el.tagName === 'INPUT');
}

function isSelectElement(el) {
  return Boolean(el && el.tagName === 'SELECT');
}

function isTextAreaElement(el) {
  return Boolean(el && el.tagName === 'TEXTAREA');
}

/**
 * Returns true if the node belongs to HireLoop AI's own injected UI hosts.
 * @param {Node | null} node
 * @returns {boolean}
 */
export function isHireLoopUiNode(node) {
  if (!node || node.nodeType !== 1) {
    return false;
  }
  const id = node.getAttribute?.('id') || '';
  if (HIRELOOP_HOST_IDS.has(id)) {
    return true;
  }
  if (node.hasAttribute?.('data-hireloop-ui')) {
    return true;
  }
  if (typeof node.closest === 'function' && node.closest('[data-hireloop-ui]')) {
    return true;
  }
  const rootNode = node.getRootNode?.();
  if (rootNode && rootNode.host) {
    return isHireLoopUiNode(rootNode.host);
  }
  return false;
}

/**
 * Guardrail #5: Strip HTML tags, zero-width/invisible Unicode characters,
 * and control characters; collapse whitespace; trim; and cap at 300 chars.
 * @param {string} text
 * @returns {string}
 */
export function sanitizeLabel(text) {
  const cleaned = String(text ?? '')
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

function getElementWindow(el) {
  return el?.ownerDocument?.defaultView || (typeof window !== 'undefined' ? window : null);
}

function isHiddenByStyleOrAttrs(el) {
  if (
    el.hasAttribute?.('hidden') ||
    el.hasAttribute?.('disabled') ||
    el.getAttribute?.('aria-hidden') === 'true'
  ) {
    return true;
  }

  if (el.hidden === true) {
    return true;
  }

  const win = getElementWindow(el);
  if (win && typeof win.getComputedStyle === 'function') {
    const style = win.getComputedStyle(el);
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
  if (!el || isHiddenByStyleOrAttrs(el)) {
    return false;
  }

  let current = el;
  let guard = 0;
  while (current && guard < 40) {
    guard += 1;
    const parent =
      current.parentElement ||
      (current.getRootNode?.()?.host instanceof Element
        ? current.getRootNode().host
        : null);
    if (!parent) {
      break;
    }
    if (isHiddenByStyleOrAttrs(parent)) {
      return false;
    }
    current = parent;
  }

  if (typeof el.getBoundingClientRect === 'function') {
    const rect = el.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) {
      return false;
    }
  }

  return true;
}

function isNodeHiddenForText(el) {
  if (
    el.hasAttribute?.('hidden') ||
    el.getAttribute?.('aria-hidden') === 'true'
  ) {
    return true;
  }

  if (el.hidden === true) {
    return true;
  }

  const win = getElementWindow(el);
  if (win && typeof win.getComputedStyle === 'function') {
    const style = win.getComputedStyle(el);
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
  if (!node) {
    return '';
  }

  if (node.nodeType === 3) {
    return node.textContent ?? '';
  }

  if (node.nodeType !== 1) {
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

function getByIdInScope(id, scopeRoot, doc) {
  if (!id) {
    return null;
  }
  if (scopeRoot && typeof scopeRoot.getElementById === 'function') {
    const found = scopeRoot.getElementById(id);
    if (found) {
      return found;
    }
  }
  if (scopeRoot && typeof scopeRoot.querySelector === 'function') {
    const found = scopeRoot.querySelector(`#${escapeSelectorValue(id)}`);
    if (found) {
      return found;
    }
  }
  if (doc && typeof doc.getElementById === 'function') {
    return doc.getElementById(id);
  }
  return null;
}

function resolveAriaLabelledBy(el, scopeRoot) {
  const labelledBy = el.getAttribute?.('aria-labelledby');
  if (!labelledBy) {
    return '';
  }

  const doc = el.ownerDocument ?? (scopeRoot?.nodeType === 9 ? scopeRoot : document);
  const texts = [];

  for (const id of labelledBy.trim().split(/\s+/)) {
    if (!id) continue;
    const target = getByIdInScope(id, scopeRoot, doc);
    if (target) {
      const text = sanitizeLabel(extractVisibleText(target));
      if (text) {
        texts.push(text);
      }
    }
  }

  return sanitizeLabel(texts.join(' '));
}

function extractLabelForElement(el, scopeRoot) {
  const id = el.getAttribute?.('id');
  if (id) {
    const escapedId = escapeSelectorValue(id);
    const labelEl =
      scopeRoot?.querySelector?.(`label[for="${escapedId}"]`) ??
      el.ownerDocument?.querySelector?.(`label[for="${escapedId}"]`) ??
      null;
    if (labelEl) {
      const text = sanitizeLabel(extractVisibleText(labelEl));
      if (text) {
        return text;
      }
    }
  }

  const wrappingLabel = el.closest?.('label');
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

  for (let depth = 0; depth < 2 && current; depth += 1) {
    const parent = current.parentElement;
    if (
      parent &&
      (parent.tagName === 'FORM' ||
        parent.tagName === 'BODY' ||
        parent.tagName === 'SECTION' ||
        parent.tagName === 'MAIN')
    ) {
      break;
    }

    let sibling = current.previousElementSibling;
    while (sibling) {
      if (
        !sibling.matches?.(CONTROL_SELECTOR) &&
        !sibling.querySelector?.(CONTROL_SELECTOR) &&
        !sibling.matches?.(HEADING_SELECTOR)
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

function resolveShadowHostLabel(el) {
  const rootNode = el.getRootNode?.();
  const host = rootNode && rootNode.host ? rootNode.host : null;
  if (!host) {
    return '';
  }

  const hostAttrs = [
    host.getAttribute?.('label'),
    host.getAttribute?.('data-label'),
    host.getAttribute?.('aria-label'),
  ];
  for (const attr of hostAttrs) {
    if (attr) {
      const cleaned = sanitizeLabel(attr);
      if (cleaned) {
        return cleaned;
      }
    }
  }

  return findPrecedingWrapperText(host);
}

function resolveLabelText(el, scopeRoot) {
  // (a) label[for="<id>"] (ignoring hidden child spans) or closest('label')
  const explicitLabel = extractLabelForElement(el, scopeRoot);
  if (explicitLabel) {
    return explicitLabel;
  }

  // (b) aria-label or resolved aria-labelledby element text
  const ariaLabel = sanitizeLabel(el.getAttribute?.('aria-label') ?? '');
  if (ariaLabel) {
    return ariaLabel;
  }

  const ariaLabelledBy = resolveAriaLabelledBy(el, scopeRoot);
  if (ariaLabelledBy) {
    return ariaLabelledBy;
  }

  // (c) closest preceding label/text in same field wrapper
  const wrapperText = findPrecedingWrapperText(el);
  if (wrapperText) {
    return wrapperText;
  }

  // (d) shadow host label / attribute fallback for custom web components
  const hostLabel = resolveShadowHostLabel(el);
  if (hostLabel) {
    return hostLabel;
  }

  // (e) placeholder / automation / name attributes
  const fallbackAttrs = [
    el.getAttribute?.('placeholder'),
    el.getAttribute?.('data-automation-id'),
    el.getAttribute?.('data-qa'),
    el.getAttribute?.('name'),
  ];

  for (const attr of fallbackAttrs) {
    if (attr) {
      const cleaned = sanitizeLabel(attr);
      if (cleaned) {
        return cleaned;
      }
    }
  }

  // (f) fallback
  return 'Unlabeled Field';
}

function extractRadioOptionLabel(radio, scopeRoot) {
  const fromLabel = extractLabelForElement(radio, scopeRoot);
  if (fromLabel) {
    return fromLabel;
  }

  const ariaLabel = sanitizeLabel(radio.getAttribute?.('aria-label') ?? '');
  if (ariaLabel) {
    return ariaLabel;
  }

  const ariaLabelledBy = resolveAriaLabelledBy(radio, scopeRoot);
  if (ariaLabelledBy) {
    return ariaLabelledBy;
  }

  if (radio.nextSibling && radio.nextSibling.nodeType === 3) {
    const siblingText = sanitizeLabel(radio.nextSibling.textContent ?? '');
    if (siblingText) {
      return siblingText;
    }
  }

  const visibleText = sanitizeLabel(extractVisibleText(radio));
  if (visibleText) {
    return visibleText;
  }

  return sanitizeLabel(radio.value || radio.getAttribute?.('data-value') || '');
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

  const explicitGroup = first.closest?.('[role="radiogroup"]');
  if (explicitGroup && radios.every((r) => explicitGroup.contains(r))) {
    return explicitGroup;
  }

  const common = findLowestCommonContainer(radios);
  if (common && common.tagName !== 'FORM' && common.tagName !== 'BODY') {
    const otherControls = Array.from(
      common.querySelectorAll(CONTROL_SELECTOR),
    ).filter((ctrl) => !radios.includes(ctrl) && ctrl !== explicitGroup);
    if (otherControls.length === 0) {
      return common;
    }
  }

  return null;
}

function resolveRadioGroupLabel(radios, groupContainer, scopeRoot) {
  const first = radios[0];
  if (!first && !groupContainer) {
    return { label: 'Unlabeled Field', usedLegend: null };
  }

  if (groupContainer) {
    const groupAriaLabel = sanitizeLabel(
      groupContainer.getAttribute?.('aria-label') ?? '',
    );
    if (groupAriaLabel) {
      return { label: groupAriaLabel, usedLegend: null };
    }

    const groupAriaLabelledBy = resolveAriaLabelledBy(
      groupContainer,
      scopeRoot,
    );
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

    for (const child of Array.from(groupContainer.children)) {
      if (
        child.querySelector?.('input[type="radio"], [role="radio"]') ||
        child.matches?.('input[type="radio"], [role="radio"]')
      ) {
        break;
      }
      if (!child.matches?.(HEADING_SELECTOR)) {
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

  if (first) {
    const fallbackAttrs = [
      first.getAttribute?.('aria-label'),
      first.getAttribute?.('data-automation-id'),
      first.getAttribute?.('data-qa'),
      first.getAttribute?.('name'),
    ];
    for (const attr of fallbackAttrs) {
      if (attr) {
        const cleaned = sanitizeLabel(attr);
        if (cleaned) {
          return { label: cleaned, usedLegend: null };
        }
      }
    }
  }

  return { label: 'Unlabeled Field', usedLegend: null };
}

function resolveSectionHeader(el, skipLegend = null) {
  let current = el;
  let guard = 0;

  while (current && guard < 40) {
    guard += 1;
    let sibling = current.previousElementSibling;
    while (sibling) {
      if (
        sibling.matches?.(HEADING_SELECTOR) &&
        !isNodeHiddenForText(sibling)
      ) {
        const text = sanitizeLabel(extractVisibleText(sibling));
        if (text) {
          return text;
        }
      }

      if (
        !sibling.matches?.(CONTROL_SELECTOR) &&
        !sibling.querySelector?.(CONTROL_SELECTOR) &&
        sibling.tagName !== 'FIELDSET'
      ) {
        const nestedHeadings = sibling.querySelectorAll?.(HEADING_SELECTOR) || [];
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

    let parent = current.parentElement;
    if (!parent) {
      const rootNode = current.getRootNode?.();
      if (rootNode && rootNode.host) {
        parent = rootNode.host;
      }
    }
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
  const role = el.getAttribute?.('role');
  if (role === 'combobox') {
    return 'combobox';
  }
  if (role === 'listbox') {
    return 'select';
  }
  if (role === 'radiogroup') {
    return 'radio';
  }
  if (role === 'checkbox') {
    return 'checkbox';
  }

  if (isSelectElement(el)) {
    return 'select';
  }

  if (isTextAreaElement(el)) {
    return 'textarea';
  }

  if (isInputElement(el)) {
    const inputType = (el.type || 'text').toLowerCase();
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
    el.getAttribute?.('data-automation-id')?.trim() ||
    el.getAttribute?.('data-qa')?.trim() ||
    el.getAttribute?.('id')?.trim() ||
    el.getAttribute?.('name')?.trim() ||
    ''
  );
}

function extractSelectOptions(select) {
  const options = [];

  for (const opt of Array.from(select.options || [])) {
    if (options.length >= MAX_OPTIONS) {
      break;
    }

    const text = sanitizeLabel(opt.textContent ?? '');
    if (!text) {
      continue;
    }

    const isPlaceholderText = SELECT_PLACEHOLDER_PATTERN.test(text);
    const hasEmptyValue = (opt.value || '').trim() === '';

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

function extractListboxOptions(listboxEl) {
  if (!listboxEl) {
    return [];
  }
  const options = [];
  for (const opt of Array.from(
    listboxEl.querySelectorAll('[role="option"]'),
  )) {
    if (options.length >= MAX_OPTIONS) {
      break;
    }
    const text = sanitizeLabel(
      extractVisibleText(opt) || opt.getAttribute?.('aria-label') || '',
    );
    if (text) {
      options.push(text);
    }
  }
  return options;
}

function extractComboboxOptions(el, scopeRoot) {
  const controlsId =
    el.getAttribute?.('aria-controls') || el.getAttribute?.('aria-owns');
  if (!controlsId) {
    return [];
  }

  const doc = el.ownerDocument ?? (scopeRoot?.nodeType === 9 ? scopeRoot : document);
  const listbox = getByIdInScope(controlsId.trim().split(/\s+/)[0], scopeRoot, doc);
  return extractListboxOptions(listbox);
}

function isFieldRequired(el) {
  return (
    Boolean(el.hasAttribute?.('required')) ||
    el.getAttribute?.('aria-required') === 'true'
  );
}

function isOtpOrAuthSensitive(el, labelText) {
  const autocomplete = (el.getAttribute?.('autocomplete') || '').toLowerCase();
  if (autocomplete === 'one-time-code' || autocomplete === 'current-password' || autocomplete === 'new-password') {
    return true;
  }
  const descriptor = `${labelText} ${el.getAttribute?.('name') || ''} ${el.getAttribute?.('id') || ''} ${el.getAttribute?.('placeholder') || ''}`;
  return OTP_SENSITIVE_PATTERN.test(descriptor);
}

function isListboxControlledByCombobox(listboxEl, scopeRoot) {
  const id = listboxEl.getAttribute?.('id');
  if (!id) {
    return false;
  }
  const escapedId = escapeSelectorValue(id);
  const matcher = `[role="combobox"][aria-controls~="${escapedId}"], [role="combobox"][aria-owns~="${escapedId}"]`;
  if (scopeRoot?.querySelector?.(matcher)) {
    return true;
  }
  if (listboxEl.ownerDocument?.querySelector?.(matcher)) {
    return true;
  }
  return false;
}

/**
 * Recursively collects candidate form controls across the main document,
 * open ShadowRoot subtrees (bounded depth), and accessible same-origin iframes.
 */
function collectControlsAcrossRoots(root, state, depth = 0) {
  if (!root || depth > MAX_TRAVERSAL_DEPTH) {
    return;
  }

  const startNode =
    root.nodeType === 9 ? root.body || root.documentElement : root;
  if (!startNode) {
    return;
  }

  const visitElement = (el) => {
    if (!el || el.nodeType !== 1 || isHireLoopUiNode(el)) {
      return;
    }

    if (el.matches?.(CONTROL_SELECTOR)) {
      state.candidates.push({ el, scopeRoot: root });
    }

    if (el.shadowRoot && depth < MAX_TRAVERSAL_DEPTH) {
      collectControlsAcrossRoots(el.shadowRoot, state, depth + 1);
    }

    if (el.tagName === 'IFRAME' && depth < MAX_TRAVERSAL_DEPTH) {
      const src = String(el.getAttribute?.('src') || '').trim();
      let frameDoc = null;
      let inaccessible = false;
      try {
        frameDoc = el.contentDocument;
        if (!frameDoc) {
          inaccessible = true;
        }
      } catch {
        inaccessible = true;
      }

      if (frameDoc && frameDoc.body) {
        collectControlsAcrossRoots(frameDoc, state, depth + 1);
      } else if (
        inaccessible &&
        src &&
        !NON_APPLICATION_IFRAME_SRC_REGEX.test(src)
      ) {
        state.inaccessibleIframeCount += 1;
      }
      return;
    }

    for (const child of Array.from(el.children || [])) {
      visitElement(child);
    }
  };

  if (root.nodeType === 11) {
    // ShadowRoot / DocumentFragment
    for (const child of Array.from(root.children || [])) {
      visitElement(child);
    }
  } else {
    visitElement(startNode);
  }
}

function searchDeepBySelector(root, selector, matches, single, depth = 0) {
  if (!root || depth > MAX_TRAVERSAL_DEPTH) {
    return;
  }

  try {
    const direct = root.querySelectorAll?.(selector);
    if (direct && direct.length > 0) {
      for (const el of Array.from(direct)) {
        if (!isHireLoopUiNode(el)) {
          matches.push(el);
          if (single) {
            return;
          }
        }
      }
    }
  } catch {
    // Ignore selector errors on exotic nodes
  }

  const container =
    root.nodeType === 9 ? root.body || root.documentElement : root;
  if (!container) {
    return;
  }

  const allNodes = container.querySelectorAll ? container.querySelectorAll('*') : [];
  for (const node of Array.from(allNodes)) {
    if (isHireLoopUiNode(node)) {
      continue;
    }
    if (node.shadowRoot) {
      searchDeepBySelector(node.shadowRoot, selector, matches, single, depth + 1);
      if (single && matches.length > 0) {
        return;
      }
    }
    if (node.tagName === 'IFRAME') {
      try {
        if (node.contentDocument) {
          searchDeepBySelector(
            node.contentDocument,
            selector,
            matches,
            single,
            depth + 1,
          );
          if (single && matches.length > 0) {
            return;
          }
        }
      } catch {
        // Cross-origin iframe — skip cleanly
      }
    }
  }
}

/**
 * Resolves a field element stamped with data-hl-uid even if it resides inside
 * an open ShadowRoot or accessible same-origin iframe.
 * @param {string} fieldUid
 * @param {Document | ShadowRoot} [root]
 * @returns {Element | null}
 */
export function queryDeepByFieldUid(fieldUid, root = document) {
  if (!fieldUid) {
    return null;
  }

  const cached = distilledElementMap.get(fieldUid);
  if (cached && cached.isConnected) {
    return cached;
  }

  const selector = `[data-hl-uid="${escapeSelectorValue(fieldUid)}"]`;
  if (root?.querySelector) {
    const direct = root.querySelector(selector);
    if (direct && !isHireLoopUiNode(direct)) {
      return direct;
    }
  }

  const matches = [];
  searchDeepBySelector(root, selector, matches, true, 0);
  return matches[0] || null;
}

/**
 * Resolves all elements stamped with data-hl-uid (useful for native radio groups
 * inside main DOM, open ShadowRoots, or same-origin iframes).
 * @param {string} fieldUid
 * @param {Document | ShadowRoot} [root]
 * @returns {Element[]}
 */
export function queryDeepAllByFieldUid(fieldUid, root = document) {
  if (!fieldUid) {
    return [];
  }

  const cachedRadios = distilledRadioListMap.get(fieldUid);
  if (cachedRadios && cachedRadios.length > 0 && cachedRadios.every((n) => n.isConnected)) {
    return cachedRadios;
  }

  const selector = `[data-hl-uid="${escapeSelectorValue(fieldUid)}"]`;
  const matches = [];
  searchDeepBySelector(root, selector, matches, false, 0);
  return matches;
}

/**
 * Distills visible career-page form controls (including open Shadow DOM,
 * accessible same-origin iframes, and custom ARIA controls) into compact field
 * descriptors stamped with data-hl-uid while skipping hidden, extension-UI,
 * password, OTP, and submit controls.
 */
export function distillCareerPageDOM(root = document) {
  const portal_domain =
    typeof window !== 'undefined' && window.location?.hostname
      ? window.location.hostname
      : 'unknown';

  distilledElementMap.clear();
  distilledRadioListMap.clear();

  const traversalState = {
    candidates: [],
    inaccessibleIframeCount: 0,
  };
  collectControlsAcrossRoots(root, traversalState, 0);

  const fields = [];
  const seenRadioGroups = new Map();

  let skipped_hidden_count = 0;
  let skipped_sensitive_count = 0;
  let fieldCounter = 0;

  for (const { el, scopeRoot } of traversalState.candidates) {
    if (isHireLoopUiNode(el)) {
      continue;
    }

    // Password inputs are always excluded
    if (isInputElement(el) && (el.type || '').toLowerCase() === 'password') {
      skipped_sensitive_count += 1;
      continue;
    }

    if (!isElementVisible(el)) {
      skipped_hidden_count += 1;
      continue;
    }

    const role = el.getAttribute?.('role') || '';

    // Avoid duplicating a [role="listbox"] owned by an existing [role="combobox"]
    if (role === 'listbox' && isListboxControlledByCombobox(el, scopeRoot)) {
      continue;
    }

    // Handle custom ARIA [role="radiogroup"]
    if (role === 'radiogroup') {
      // If it wraps native <input type="radio">, let native radio deduplication handle it
      if (el.querySelector?.('input[type="radio"]')) {
        continue;
      }

      const ariaRadios = Array.from(
        el.querySelectorAll?.('[role="radio"]') || [],
      ).filter((r) => !isHireLoopUiNode(r) && isElementVisible(r));

      if (ariaRadios.length === 0) {
        continue;
      }

      fieldCounter += 1;
      const field_uid = `hl-field-${fieldCounter}`;
      el.setAttribute('data-hl-uid', field_uid);
      distilledElementMap.set(field_uid, el);

      const { label: label_text, usedLegend } = resolveRadioGroupLabel(
        ariaRadios,
        el,
        scopeRoot,
      );
      const section_header = resolveSectionHeader(el, usedLegend);

      const options = [];
      for (const radioOpt of ariaRadios) {
        if (options.length >= MAX_OPTIONS) {
          break;
        }
        const optLabel = extractRadioOptionLabel(radioOpt, scopeRoot);
        if (optLabel) {
          options.push(optLabel);
        }
      }

      fields.push({
        field_uid,
        label_text,
        section_header,
        field_type: 'radio',
        automation_id: extractAutomationId(el),
        options,
        required: isFieldRequired(el),
      });
      continue;
    }

    // Deduplicate native radio groups sharing the same name within their scopeRoot
    if (
      isInputElement(el) &&
      (el.type || '').toLowerCase() === 'radio' &&
      (el.name || '').trim().length > 0
    ) {
      const groupName = el.name;
      if (!seenRadioGroups.has(scopeRoot)) {
        seenRadioGroups.set(scopeRoot, new Set());
      }
      const seenInScope = seenRadioGroups.get(scopeRoot);
      if (seenInScope.has(groupName)) {
        continue;
      }
      seenInScope.add(groupName);

      const escapedName = escapeSelectorValue(groupName);
      const groupRadios = Array.from(
        scopeRoot.querySelectorAll(`input[type="radio"][name="${escapedName}"]`),
      ).filter((radio) => !isHireLoopUiNode(radio) && isElementVisible(radio));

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
      distilledElementMap.set(field_uid, groupContainer || groupRadios[0]);
      distilledRadioListMap.set(field_uid, groupRadios);

      const { label: label_text, usedLegend } = resolveRadioGroupLabel(
        groupRadios,
        groupContainer,
        scopeRoot,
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
        const optLabel = extractRadioOptionLabel(radio, scopeRoot);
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

    const field_type = resolveFieldType(el);
    const label_text = resolveLabelText(el, scopeRoot);

    // Exclude OTP / verification code / auth passcode fields
    if (isOtpOrAuthSensitive(el, label_text)) {
      skipped_sensitive_count += 1;
      continue;
    }

    fieldCounter += 1;
    const field_uid = `hl-field-${fieldCounter}`;
    el.setAttribute('data-hl-uid', field_uid);
    distilledElementMap.set(field_uid, el);

    const section_header = resolveSectionHeader(el);
    const automation_id = extractAutomationId(el);

    let options = [];
    if (isSelectElement(el)) {
      options = extractSelectOptions(el);
    } else if (role === 'listbox') {
      options = extractListboxOptions(el);
    } else if (field_type === 'combobox') {
      options = extractComboboxOptions(el, scopeRoot);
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
    inaccessible_iframe_count: traversalState.inaccessibleIframeCount,
  };
}
