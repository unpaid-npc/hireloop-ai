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
  /(?:one-time|one\s+time\s+(?:code|passcode|password)|\botp\b|verification\s*code|2fa|two-factor|mfa\s*code|security\s*code|captcha|\bcard\b|\bcredit\b|\bdebit\b|\bissuing\s+bank\b|\bbank\s+account\b|\brouting\b|\bcvv\b|\bcvc\b|\bcsc\b|\bcc[-_\s]?(?:num|number|exp|cvv|cvc)\b|\bssn\b|\bsocial\s+security\b|\bpassport\b|\baadhaar\b|\baadhar\b|\bdriver['’]?s?\s+licen[cs]e\b|\bpan\s+(?:number|card|no\.?)\b)/i;

const REACT_SELECT_ID_REGEX = /^react-select-\d+-input$/i;
const REACT_SELECT_CONTAINER_SELECTOR =
  '[class*="react-select"], [class*="auto-complete"], [class*="select__control"], [class*="select-shell"], [class*="-control"]';
const PAIRED_YES_NO_SET = new Set(['yes', 'no']);
const PAIRED_TRUE_FALSE_SET = new Set(['true', 'false']);

const FILE_UPLOAD_TRIGGER_REGEX =
  /\b(?:attach|upload|choose\s+file|select\s+file|browse|drop\s+file|resume|cv|cover\s+letter|portfolio)\b/i;

const GENERIC_FILE_LABEL_REGEX =
  /^(?:attach|upload|choose\s*file|select\s*file|browse|dropbox|google\s*drive|enter\s*manually|file|or|unlabeled\s*field)$/i;

const FILE_DOC_CUE_REGEX =
  /\b(?:resume|cv|curriculum\s+vitae|cover\s*letter|portfolio|transcript|document|attachment)\b/i;

const GENERIC_ROW_LABEL_REGEX =
  /^(?:name|full\s*name|your\s*name|candidate\s*name|address|location|phone|contact|details|info|information|personal\s+info|education|experience|birth\s*date|date\s+of\s+birth)$/i;

const SPECIFIC_CONTROL_CUE_REGEX =
  /\b(?:first|given|last|family|sur|middle)\s*name\b|\b(?:fname|lname|mname)\b|\b(?:city|state|province|zip|postal|pin\s*code|country|street|subject|subjects|hobby|hobbies|dob|birth|bday|month|day|year|mobile|phone|email|linkedin|github|portfolio|web\s*site|company|title|position|role)\b/i;

const EXAMPLE_PLACEHOLDER_REGEX =
  /(?:^https?:\/\/|@|^\+?\d[\d\s-]{4,}|^(?:e\.g\.|example|enter\s+your|type\s+here|select|choose|dd\/mm|mm\/dd|yyyy))/i;

const AD_OR_UTILITY_IFRAME_REGEX =
  /(?:recaptcha|hcaptcha|challenges\.cloudflare\.com|doubleclick|googlesyndication|googleads|adservice|adsystem|amazon-adsystem|criteo|safeframe|taboola|outbrain|pubmatic|rubiconproject|openx|adnxs|quantserve|trustarc|onetrust|cookiebot|googletagmanager|google-analytics|facebook\.com\/tr|segment\.io|hotjar|intercom|stripe\.com|about:blank|about:srcdoc)/i;

const AD_IFRAME_MARKER_REGEX =
  /(?:google_ads_iframe|aswift_|ad_iframe|safeframe|criteo|taboola|outbrain|onetrust|cookiebot|trustarc|advertisement|ad[\s_-]*container)/i;

const NON_APPLICATION_IFRAME_SRC_REGEX = AD_OR_UTILITY_IFRAME_REGEX;

function isNonApplicationIframe(iframeEl) {
  const src = String(iframeEl?.getAttribute?.('src') || '').trim();
  const hasSrcdoc = Boolean(iframeEl?.hasAttribute?.('srcdoc'));
  if (!src || NON_APPLICATION_IFRAME_SRC_REGEX.test(src)) {
    return true;
  }
  if (hasSrcdoc && (!src || /^about:/i.test(src))) {
    return true;
  }
  const meta = [
    iframeEl?.getAttribute?.('id') || '',
    iframeEl?.getAttribute?.('name') || '',
    iframeEl?.getAttribute?.('title') || '',
    iframeEl?.getAttribute?.('aria-label') || '',
  ].join(' ');
  return AD_IFRAME_MARKER_REGEX.test(meta);
}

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

export function isReactSelectInput(el) {
  if (!isInputElement(el)) {
    return false;
  }
  const inputType = (el.type || 'text').toLowerCase();
  if (
    inputType === 'hidden' ||
    inputType === 'checkbox' ||
    inputType === 'radio' ||
    inputType === 'file' ||
    inputType === 'password' ||
    inputType === 'submit'
  ) {
    return false;
  }
  const id = el.getAttribute?.('id') || '';
  if (REACT_SELECT_ID_REGEX.test(id)) {
    return true;
  }
  const cls = String(el.getAttribute?.('class') || '');
  if (/auto-complete|react-select|\bselect__input\b|select-input/i.test(cls)) {
    return true;
  }
  if (typeof el.closest === 'function') {
    const container = el.closest(REACT_SELECT_CONTAINER_SELECTOR);
    if (container && !isHireLoopUiNode(container)) {
      return true;
    }
    if (
      el.getAttribute?.('aria-autocomplete') === 'list' &&
      el.closest('[class*="select__"], [class*="select-shell"], [class*="react-select"]')
    ) {
      return true;
    }
  }
  return false;
}

/**
 * Inspects ALL <option> labels on a <select> BEFORE truncating options to MAX_OPTIONS (25),
 * so 31-day Day dropdowns and multi-decade Year dropdowns are always classified accurately.
 */
export function detectSelectKindFromAllOptions(allOptionTexts) {
  if (!Array.isArray(allOptionTexts) || allOptionTexts.length === 0) {
    return null;
  }

  let monthNameHits = 0;
  let numericDayHits = 0;
  let hasDay1 = false;
  let hasDay28 = false;
  let maxNumericDay = 0;
  let yearHits = 0;
  let numericMonthHits = 0;

  for (const raw of allOptionTexts) {
    const text = String(raw || '').trim();
    if (!text) {
      continue;
    }
    if (
      /\b(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\b/i.test(
        text,
      )
    ) {
      monthNameHits += 1;
    }
    if (/^(?:19|20)\d{2}$/.test(text)) {
      yearHits += 1;
    }
    if (/^\d{1,2}$/.test(text)) {
      const num = Number.parseInt(text, 10);
      if (num >= 1 && num <= 12) {
        numericMonthHits += 1;
      }
      if (num >= 1 && num <= 31) {
        numericDayHits += 1;
        if (num === 1) hasDay1 = true;
        if (num === 28) hasDay28 = true;
        if (num > maxNumericDay) maxNumericDay = num;
      }
    }
  }

  if (monthNameHits >= 6) {
    return 'month';
  }
  if (numericDayHits >= 28 && hasDay1 && hasDay28 && maxNumericDay <= 31) {
    return 'day';
  }
  if (yearHits >= 10) {
    return 'year';
  }
  if (allOptionTexts.length === 12 && numericMonthHits === 12 && maxNumericDay === 12) {
    return 'month';
  }
  return null;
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
      (typeof Element !== 'undefined' &&
      current.getRootNode?.()?.host instanceof Element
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

/**
 * Modern ATS portals (Greenhouse, Stripe, Airbnb, SpaceX) hide <input type="file">
 * behind a visible "Attach" / "Upload" button container. Walks up to 3 ancestors
 * to locate a visible wrapper containing an interactive Attach/Upload trigger.
 */
export function findVisibleFileUploadContainer(fileInput) {
  if (
    !isInputElement(fileInput) ||
    (fileInput.type || '').toLowerCase() !== 'file' ||
    fileInput.disabled ||
    fileInput.hasAttribute?.('disabled')
  ) {
    return null;
  }

  let current = fileInput.parentElement;
  for (let depth = 0; depth < 3 && current; depth += 1) {
    if (
      isHireLoopUiNode(current) ||
      current.tagName === 'FORM' ||
      current.tagName === 'BODY' ||
      current.tagName === 'MAIN' ||
      current.tagName === 'HTML'
    ) {
      break;
    }

    if (isElementVisible(current)) {
      const triggers = Array.from(
        current.querySelectorAll?.(
          'button, [role="button"], label, a, [class*="attach"], [class*="upload"]',
        ) || [],
      );
      const hasVisibleTrigger = triggers.some((trigger) => {
        if (isHireLoopUiNode(trigger) || !isElementVisible(trigger)) {
          return false;
        }
        const cue = sanitizeLabel(
          `${trigger.textContent ?? ''} ${trigger.getAttribute?.('aria-label') ?? ''} ${trigger.getAttribute?.('class') ?? ''}`,
        );
        return FILE_UPLOAD_TRIGGER_REGEX.test(cue);
      });
      if (hasVisibleTrigger) {
        return current;
      }

      const containerCue = sanitizeLabel(
        `${current.getAttribute?.('aria-label') ?? ''} ${current.getAttribute?.('data-qa') ?? ''} ${current.getAttribute?.('class') ?? ''}`,
      );
      if (
        FILE_DOC_CUE_REGEX.test(containerCue) &&
        triggers.some((t) => !isHireLoopUiNode(t) && isElementVisible(t))
      ) {
        return current;
      }
    }

    current = current.parentElement;
  }

  return null;
}

function resolveFileContainerLabel(fileInput, container, scopeRoot) {
  const candidates = [];
  const pushIfSpecific = (raw) => {
    const cleaned = sanitizeLabel(raw);
    if (cleaned && !GENERIC_FILE_LABEL_REGEX.test(cleaned)) {
      candidates.push(cleaned);
    }
  };

  if (container) {
    pushIfSpecific(container.getAttribute?.('aria-label') ?? '');
    pushIfSpecific(resolveAriaLabelledBy(container, scopeRoot));

    const labelNodes = Array.from(
      container.querySelectorAll?.(
        'h1, h2, h3, h4, h5, label, legend, [class*="label"], [class*="title"], p, span, div',
      ) || [],
    );
    for (const node of labelNodes) {
      if (
        isHireLoopUiNode(node) ||
        node.matches?.('button, [role="button"]') ||
        node.closest?.('button, [role="button"]') ||
        node.querySelector?.(CONTROL_SELECTOR) ||
        node.querySelector?.('button')
      ) {
        continue;
      }
      const txt = sanitizeLabel(extractVisibleText(node));
      if (txt && !GENERIC_FILE_LABEL_REGEX.test(txt)) {
        candidates.push(txt);
      }
    }

    pushIfSpecific(findPrecedingWrapperText(container));
  }

  const docMatch = candidates.find((c) => FILE_DOC_CUE_REGEX.test(c));
  if (docMatch) {
    return docMatch;
  }
  if (candidates.length > 0) {
    return candidates[0];
  }

  const attrSources = [
    fileInput?.getAttribute?.('aria-label'),
    fileInput?.getAttribute?.('data-qa'),
    fileInput?.getAttribute?.('data-automation-id'),
    fileInput?.getAttribute?.('name'),
    fileInput?.getAttribute?.('id'),
    container?.getAttribute?.('data-qa'),
    container?.getAttribute?.('id'),
  ];
  for (const attr of attrSources) {
    if (!attr) continue;
    const humanized = humanizeIdentifierCue(attr);
    if (humanized && !GENERIC_FILE_LABEL_REGEX.test(humanized)) {
      return humanized;
    }
  }

  return '';
}

function resolveCheckboxGroupLabel(el, ownLabel, scopeRoot) {
  const ownLower = String(ownLabel || '').trim().toLowerCase();

  const fieldset = el.closest?.('fieldset');
  if (fieldset) {
    const legend = fieldset.querySelector?.(':scope > legend');
    if (legend && !isNodeHiddenForText(legend)) {
      const text = sanitizeLabel(extractVisibleText(legend));
      if (text && text.toLowerCase() !== ownLower) {
        return text;
      }
    }
  }

  const roleGroup = el.closest?.('[role="group"]');
  if (roleGroup) {
    const groupAria =
      sanitizeLabel(roleGroup.getAttribute?.('aria-label') ?? '') ||
      resolveAriaLabelledBy(roleGroup, scopeRoot);
    if (groupAria && groupAria.toLowerCase() !== ownLower) {
      return groupAria;
    }
  }

  let current = el.parentElement;
  for (let depth = 0; depth < 3 && current; depth += 1) {
    if (
      isHireLoopUiNode(current) ||
      current.tagName === 'FORM' ||
      current.tagName === 'BODY' ||
      current.tagName === 'MAIN'
    ) {
      break;
    }
    const checkboxes = current.querySelectorAll?.(
      'input[type="checkbox"], [role="checkbox"]',
    );
    if (checkboxes && checkboxes.length >= 2) {
      for (const child of Array.from(current.children || [])) {
        if (
          child.matches?.('input[type="checkbox"], [role="checkbox"]') ||
          child.querySelector?.('input[type="checkbox"], [role="checkbox"]')
        ) {
          break;
        }
        const text = sanitizeLabel(extractVisibleText(child));
        if (text && text.toLowerCase() !== ownLower) {
          return text;
        }
      }
      const preceding = findPrecedingWrapperText(current);
      if (preceding && preceding.toLowerCase() !== ownLower) {
        return preceding;
      }
      break;
    }
    current = current.parentElement;
  }

  return '';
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

function humanizeIdentifierCue(raw) {
  return sanitizeLabel(
    String(raw ?? '')
      .replace(/([a-z])([A-Z])/g, '$1 $2')
      .replace(/[-_./]+/g, ' ')
      .replace(/\b(?:input|field|box|txt|ctl)\b/gi, ' '),
  );
}

function isExamplePlaceholder(text) {
  return !text || EXAMPLE_PLACEHOLDER_REGEX.test(text);
}

function extractSpecificInputCue(el) {
  const placeholder = sanitizeLabel(el.getAttribute?.('placeholder') ?? '');
  if (placeholder && placeholder.length <= 60 && !isExamplePlaceholder(placeholder)) {
    const wordCount = placeholder.split(/\s+/).filter(Boolean).length;
    if (SPECIFIC_CONTROL_CUE_REGEX.test(placeholder) || wordCount <= 4) {
      return placeholder;
    }
  }

  const idAttrs = [
    el.getAttribute?.('data-automation-id'),
    el.getAttribute?.('data-qa'),
    el.getAttribute?.('name'),
    el.getAttribute?.('id'),
  ];
  for (const attr of idAttrs) {
    if (!attr) continue;
    const humanized = humanizeIdentifierCue(attr);
    if (humanized && SPECIFIC_CONTROL_CUE_REGEX.test(humanized)) {
      return humanized;
    }
  }

  return '';
}

function isMultiControlRowForWrapper(el) {
  let current = el.parentElement;
  for (let depth = 0; depth < 2 && current; depth += 1) {
    if (
      current.tagName === 'FORM' ||
      current.tagName === 'BODY' ||
      current.tagName === 'SECTION' ||
      current.tagName === 'MAIN'
    ) {
      break;
    }
    const controls = current.querySelectorAll?.(CONTROL_SELECTOR);
    if (controls && controls.length >= 2) {
      return true;
    }
    current = current.parentElement;
  }
  return false;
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

  // (c) closest preceding label/text in same field wrapper (preferring specific input cues on generic/multi-input rows)
  const wrapperText = findPrecedingWrapperText(el);
  if (wrapperText) {
    if (
      GENERIC_ROW_LABEL_REGEX.test(wrapperText) ||
      isMultiControlRowForWrapper(el)
    ) {
      const specificCue = extractSpecificInputCue(el);
      if (
        specificCue &&
        specificCue.toLowerCase() !== wrapperText.toLowerCase()
      ) {
        return specificCue;
      }
    }
    return wrapperText;
  }

  // (d) React-Select container placeholder / wrapper text fallback
  if (isReactSelectInput(el) && typeof el.closest === 'function') {
    const rsContainer = el.closest(REACT_SELECT_CONTAINER_SELECTOR);
    if (rsContainer) {
      const rsPlaceholderEl = rsContainer.querySelector?.(
        '[class*="placeholder"]',
      );
      if (rsPlaceholderEl) {
        const rsPlaceholder = sanitizeLabel(extractVisibleText(rsPlaceholderEl));
        if (rsPlaceholder && !SELECT_PLACEHOLDER_PATTERN.test(rsPlaceholder)) {
          return rsPlaceholder;
        }
      }
      const rsWrapperLabel = findPrecedingWrapperText(rsContainer);
      if (rsWrapperLabel) {
        return rsWrapperLabel;
      }
    }
  }

  // (e) shadow host label / attribute fallback for custom web components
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
    if (isReactSelectInput(el)) {
      return 'combobox';
    }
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

function extractSelectOptionsWithMeta(select) {
  const allOptions = [];
  const cappedOptions = [];

  for (const opt of Array.from(select.options || [])) {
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

    allOptions.push(text);
    if (cappedOptions.length < MAX_OPTIONS) {
      cappedOptions.push(text);
    }
  }

  return {
    options: cappedOptions,
    selectKind: detectSelectKindFromAllOptions(allOptions),
  };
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

function extractMaxLength(el) {
  const raw = el.getAttribute?.('maxlength');
  if (raw === null || raw === undefined || raw === '') {
    return null;
  }
  const parsed = Number.parseInt(String(raw), 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

function isOtpOrAuthSensitive(el, labelText) {
  const autocomplete = (el.getAttribute?.('autocomplete') || '').toLowerCase();
  if (
    autocomplete === 'one-time-code' ||
    autocomplete === 'current-password' ||
    autocomplete === 'new-password' ||
    autocomplete.startsWith('cc-')
  ) {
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
function isInternalNoiseUnlabeledControl(
  el,
  fieldType,
  labelText,
  automationId,
  placeholder,
) {
  if (labelText !== 'Unlabeled Field') {
    return false;
  }
  if (fieldType === 'file') {
    return false;
  }
  const tabIndex = el.getAttribute?.('tabindex');
  if (tabIndex === '-1') {
    return true;
  }
  if (
    typeof el.closest === 'function' &&
    el.closest(
      '[data-focus-guard], [data-radix-focus-guard], [class*="dropzone"], [class*="file-drop"]',
    )
  ) {
    return true;
  }
  const hasAnyIdentityCue = Boolean(
    placeholder ||
      automationId ||
      (el.getAttribute?.('name') || '').trim() ||
      (el.getAttribute?.('aria-label') || '').trim() ||
      (el.getAttribute?.('aria-labelledby') || '').trim(),
  );
  if (
    !hasAnyIdentityCue &&
    !['email', 'tel', 'select', 'textarea'].includes(fieldType)
  ) {
    return true;
  }
  return false;
}

function resolveButtonToggleGroupLabel(groupContainer, scopeRoot) {
  if (!groupContainer) {
    return 'Unlabeled Field';
  }
  const ariaLabel = sanitizeLabel(
    groupContainer.getAttribute?.('aria-label') ?? '',
  );
  if (ariaLabel) {
    return ariaLabel;
  }
  const ariaLabelledBy = resolveAriaLabelledBy(groupContainer, scopeRoot);
  if (ariaLabelledBy) {
    return ariaLabelledBy;
  }
  const fieldset = groupContainer.closest?.('fieldset');
  if (fieldset) {
    const legend = fieldset.querySelector?.(':scope > legend');
    if (legend) {
      const legendText = sanitizeLabel(extractVisibleText(legend));
      if (legendText) {
        return legendText;
      }
    }
  }

  // Walk preceding siblings and up to 2 ancestor wrappers for Ashby/modern field prompt text
  let current = groupContainer;
  for (let depth = 0; depth < 3 && current; depth += 1) {
    const parent = current.parentElement;
    if (
      parent &&
      (parent.tagName === 'FORM' ||
        parent.tagName === 'BODY' ||
        parent.tagName === 'MAIN')
    ) {
      break;
    }
    let sibling = current.previousElementSibling;
    while (sibling) {
      if (
        !sibling.matches?.(CONTROL_SELECTOR) &&
        !sibling.querySelector?.(CONTROL_SELECTOR) &&
        !sibling.querySelector?.('button')
      ) {
        const text = sanitizeLabel(extractVisibleText(sibling));
        if (text && text.length >= 2) {
          return text;
        }
      }
      sibling = sibling.previousElementSibling;
    }
    current = parent;
  }

  return 'Unlabeled Field';
}

function extractButtonVisibleText(btn) {
  if (!btn || btn.nodeType !== 1 || isNodeHiddenForText(btn)) {
    return '';
  }
  const parts = [];
  for (const child of Array.from(btn.childNodes || [])) {
    const chunk = extractVisibleText(child);
    if (chunk.length > 0) {
      parts.push(chunk);
    }
  }
  return parts.join(' ') || (btn.textContent ?? '');
}

function collectButtonToggleGroups(root, scopeRoot, alreadyCapturedNodes) {
  const groups = [];
  const startNode =
    root?.nodeType === 9 ? root.body || root.documentElement : root;
  if (!startNode || typeof startNode.querySelectorAll !== 'function') {
    return groups;
  }

  const buttons = Array.from(startNode.querySelectorAll('button')).filter(
    (btn) => {
      if (
        isHireLoopUiNode(btn) ||
        !isElementVisible(btn) ||
        btn.disabled ||
        alreadyCapturedNodes.has(btn)
      ) {
        return false;
      }
      const btnType = (btn.getAttribute?.('type') || '').toLowerCase();
      if (btnType === 'submit' || btnType === 'reset') {
        return false;
      }
      if (btn.closest?.('[role="radiogroup"]')) {
        return false;
      }
      const text = sanitizeLabel(extractButtonVisibleText(btn)).toLowerCase();
      return (
        PAIRED_YES_NO_SET.has(text) || PAIRED_TRUE_FALSE_SET.has(text)
      );
    },
  );

  const byParent = new Map();
  for (const btn of buttons) {
    const parent = btn.parentElement;
    if (!parent || isHireLoopUiNode(parent)) {
      continue;
    }
    if (!byParent.has(parent)) {
      byParent.set(parent, []);
    }
    byParent.get(parent).push(btn);
  }

  for (const [container, containerBtns] of byParent.entries()) {
    if (containerBtns.length !== 2) {
      continue;
    }
    // Ensure container doesn't hold unrelated form inputs
    if (container.querySelector?.('input, select, textarea')) {
      continue;
    }
    const labels = containerBtns.map((b) =>
      sanitizeLabel(extractButtonVisibleText(b)),
    );
    const lowerSet = new Set(labels.map((l) => l.toLowerCase()));
    const isYesNo =
      lowerSet.size === 2 &&
      lowerSet.has('yes') &&
      lowerSet.has('no');
    const isTrueFalse =
      lowerSet.size === 2 &&
      lowerSet.has('true') &&
      lowerSet.has('false');
    if (!isYesNo && !isTrueFalse) {
      continue;
    }

    const promptLabel = resolveButtonToggleGroupLabel(container, scopeRoot);
    if (!promptLabel || promptLabel === 'Unlabeled Field') {
      continue;
    }

    groups.push({
      container,
      buttons: containerBtns,
      label_text: promptLabel,
      options: labels,
      scopeRoot,
    });
  }

  return groups;
}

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
      } else if (inaccessible && src && !isNonApplicationIframe(el)) {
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

    let visibleFileContainer = null;
    if (!isElementVisible(el)) {
      if (
        isInputElement(el) &&
        (el.type || '').toLowerCase() === 'file' &&
        !el.disabled &&
        !el.hasAttribute?.('disabled')
      ) {
        visibleFileContainer = findVisibleFileUploadContainer(el);
      }
      if (!visibleFileContainer) {
        skipped_hidden_count += 1;
        continue;
      }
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
    let label_text = resolveLabelText(el, scopeRoot);
    if (
      field_type === 'file' &&
      (visibleFileContainer || GENERIC_FILE_LABEL_REGEX.test(label_text))
    ) {
      const containerForLabel =
        visibleFileContainer || findVisibleFileUploadContainer(el);
      const containerLabel = resolveFileContainerLabel(
        el,
        containerForLabel,
        scopeRoot,
      );
      if (containerLabel) {
        label_text = containerLabel;
      }
    }
    const automation_id = extractAutomationId(el);
    const placeholder = sanitizeLabel(el.getAttribute?.('placeholder') ?? '');

    // Skip internal widget focus-traps / dropzone helpers with zero label or identity cues
    if (
      isInternalNoiseUnlabeledControl(
        el,
        field_type,
        label_text,
        automation_id,
        placeholder,
      )
    ) {
      skipped_hidden_count += 1;
      continue;
    }

    // Exclude OTP / verification code / auth passcode fields
    if (isOtpOrAuthSensitive(el, label_text)) {
      skipped_sensitive_count += 1;
      continue;
    }

    fieldCounter += 1;
    const field_uid = `hl-field-${fieldCounter}`;
    el.setAttribute('data-hl-uid', field_uid);
    distilledElementMap.set(field_uid, el);

    const section_header =
      resolveSectionHeader(el) ||
      (visibleFileContainer ? resolveSectionHeader(visibleFileContainer) : '');

    let options = [];
    let select_kind = null;
    if (isSelectElement(el)) {
      const selectMeta = extractSelectOptionsWithMeta(el);
      options = selectMeta.options;
      select_kind = selectMeta.selectKind;
    } else if (role === 'listbox') {
      options = extractListboxOptions(el);
    } else if (field_type === 'combobox') {
      options = extractComboboxOptions(el, scopeRoot);
    }

    const max_length = extractMaxLength(el);

    const fieldDescriptor = {
      field_uid,
      label_text,
      section_header,
      field_type,
      automation_id,
      options,
      required: isFieldRequired(el),
    };
    if (placeholder) {
      fieldDescriptor.placeholder = placeholder;
    }
    if (max_length !== null) {
      fieldDescriptor.max_length = max_length;
    }
    if (select_kind) {
      fieldDescriptor.select_kind = select_kind;
    }
    if (field_type === 'checkbox') {
      const group_label = resolveCheckboxGroupLabel(el, label_text, scopeRoot);
      if (group_label) {
        fieldDescriptor.group_label = group_label;
      }
    }

    fields.push(fieldDescriptor);
  }

  // Detect Ashby / modern paired <button>Yes</button> <button>No</button> toggle groups
  const alreadyCapturedNodes = new Set(distilledElementMap.values());
  const buttonToggleGroups = collectButtonToggleGroups(
    root,
    root,
    alreadyCapturedNodes,
  );
  for (const group of buttonToggleGroups) {
    fieldCounter += 1;
    const field_uid = `hl-field-${fieldCounter}`;
    group.container.setAttribute('data-hl-uid', field_uid);
    group.container.setAttribute('data-hl-control', 'button-toggle-group');
    for (let i = 0; i < group.buttons.length; i += 1) {
      const btn = group.buttons[i];
      btn.setAttribute('data-hl-uid', field_uid);
      btn.setAttribute('data-hl-toggle-option', group.options[i]);
    }
    distilledElementMap.set(field_uid, group.container);
    distilledRadioListMap.set(field_uid, group.buttons);

    fields.push({
      field_uid,
      label_text: group.label_text,
      section_header: resolveSectionHeader(group.container),
      field_type: 'radio',
      automation_id: extractAutomationId(group.container),
      options: group.options,
      required: isFieldRequired(group.container),
      control_kind: 'button_toggle',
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
