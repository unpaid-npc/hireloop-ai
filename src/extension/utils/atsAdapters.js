const BASE_CUSTOM_CONTROL_SELECTORS = [
  '[role="combobox"]',
  '[role="listbox"]',
  '[role="radiogroup"]',
  '[role="checkbox"]',
];

const ADAPTER_DEFINITIONS = {
  greenhouse: {
    id: 'greenhouse',
    label: 'Greenhouse',
    isGenericFallback: false,
    repeaterButtonKeywords: [
      'Add Another',
      'Add Education',
      'Add Employment',
      'Add Experience',
    ],
    stepNavigationHints: ['Next', 'Continue'],
    customControlSelectors: [
      ...BASE_CUSTOM_CONTROL_SELECTORS,
      '.select2-container',
    ],
  },
  workday: {
    id: 'workday',
    label: 'Workday',
    isGenericFallback: false,
    repeaterButtonKeywords: [
      'Add',
      'Add Another',
      'Add Work Experience',
      'Add Another Position',
    ],
    stepNavigationHints: ['Save and Continue', 'Next', 'Continue'],
    customControlSelectors: [
      ...BASE_CUSTOM_CONTROL_SELECTORS,
      '[data-automation-id*="select"]',
      '[data-automation-id*="multiselect"]',
    ],
  },
  lever: {
    id: 'lever',
    label: 'Lever',
    isGenericFallback: false,
    repeaterButtonKeywords: ['Add Experience', 'Add Link', 'Add Another'],
    stepNavigationHints: ['Next', 'Continue'],
    customControlSelectors: [...BASE_CUSTOM_CONTROL_SELECTORS],
  },
  ashby: {
    id: 'ashby',
    label: 'Ashby',
    isGenericFallback: false,
    repeaterButtonKeywords: ['Add Experience', 'Add Another', 'Add Position'],
    stepNavigationHints: ['Next', 'Continue'],
    customControlSelectors: [...BASE_CUSTOM_CONTROL_SELECTORS],
  },
  smartrecruiters: {
    id: 'smartrecruiters',
    label: 'SmartRecruiters',
    isGenericFallback: false,
    repeaterButtonKeywords: [
      'Add experience',
      'Add education',
      'Add another position',
    ],
    stepNavigationHints: ['Next', 'Continue', 'Review'],
    customControlSelectors: [
      ...BASE_CUSTOM_CONTROL_SELECTORS,
      'spl-input',
      'spl-select',
    ],
  },
  workable: {
    id: 'workable',
    label: 'Workable',
    isGenericFallback: false,
    repeaterButtonKeywords: ['Add experience', 'Add education'],
    stepNavigationHints: ['Next', 'Continue'],
    customControlSelectors: [...BASE_CUSTOM_CONTROL_SELECTORS],
  },
  bamboohr: {
    id: 'bamboohr',
    label: 'BambooHR',
    isGenericFallback: false,
    repeaterButtonKeywords: ['Add Experience', 'Add Another'],
    stepNavigationHints: ['Next', 'Continue'],
    customControlSelectors: [...BASE_CUSTOM_CONTROL_SELECTORS],
  },
  generic: {
    id: 'generic',
    label: 'Generic Career Page',
    isGenericFallback: true,
    repeaterButtonKeywords: [
      'Add Experience',
      'Add Work Experience',
      'Add Another',
      'Add Position',
      'Add Role',
    ],
    stepNavigationHints: ['Next', 'Continue', 'Save and Continue', 'Next Step'],
    customControlSelectors: [...BASE_CUSTOM_CONTROL_SELECTORS],
  },
};

const MULTI_STEP_BUTTON_REGEX =
  /^(?:next(?:\s+step)?|continue|save\s*(?:&|and)\s*continue|proceed\s+to\s+next)$/i;

const MULTI_STEP_TEXT_REGEX = /\bstep\s+\d+\s+(?:of|\/)\s+\d+\b/i;

function safeQuerySelector(doc, selector) {
  if (!doc || typeof doc.querySelector !== 'function') {
    return null;
  }
  try {
    return doc.querySelector(selector);
  } catch {
    return null;
  }
}

function safeQuerySelectorAll(doc, selector) {
  if (!doc || typeof doc.querySelectorAll !== 'function') {
    return [];
  }
  try {
    return Array.from(doc.querySelectorAll(selector));
  } catch {
    return [];
  }
}

function parseUrlSafely(rawUrl, doc) {
  const candidate =
    typeof rawUrl === 'string' && rawUrl.trim().length > 0
      ? rawUrl.trim()
      : typeof doc?.location?.href === 'string'
        ? doc.location.href
        : '';

  if (!candidate) {
    return { hostname: '', pathname: '', href: '' };
  }

  try {
    const parsed = new URL(candidate);
    return {
      hostname: parsed.hostname.toLowerCase(),
      pathname: parsed.pathname.toLowerCase(),
      href: parsed.href.toLowerCase(),
    };
  } catch {
    return {
      hostname: candidate.toLowerCase(),
      pathname: '',
      href: candidate.toLowerCase(),
    };
  }
}

/**
 * Advisory-only check for multi-step application wizards.
 * HireLoop AI NEVER clicks Next, Continue, or Submit buttons automatically.
 * @param {Document | object | null} doc
 * @returns {{ isMultiStepWizard: boolean, multiStepNotice: string | null }}
 */
export function detectMultiStepWizard(doc) {
  if (!doc) {
    return { isMultiStepWizard: false, multiStepNotice: null };
  }

  const progressIndicators = safeQuerySelectorAll(
    doc,
    '[role="progressbar"], [aria-current="step"], [data-automation-id*="progressBar"], .wizard-steps, .stepper',
  );
  if (progressIndicators.length > 0) {
    return {
      isMultiStepWizard: true,
      multiStepNotice:
        'Multi-step application detected — review this step, advance manually, then click Auto-Fill on the next step.',
    };
  }

  const bodyText =
    typeof doc.body?.textContent === 'string'
      ? doc.body.textContent.slice(0, 4000)
      : '';
  if (MULTI_STEP_TEXT_REGEX.test(bodyText)) {
    return {
      isMultiStepWizard: true,
      multiStepNotice:
        'Multi-step application detected — review this step, advance manually, then click Auto-Fill on the next step.',
    };
  }

  const navCandidates = safeQuerySelectorAll(
    doc,
    'button:not([type="submit"]), [role="button"]',
  );
  for (const btn of navCandidates) {
    if (typeof btn.closest === 'function' && btn.closest('[data-hireloop-ui]')) {
      continue;
    }
    const label = String(btn.textContent || btn.getAttribute?.('aria-label') || '')
      .replace(/\s+/g, ' ')
      .trim();
    if (MULTI_STEP_BUTTON_REGEX.test(label)) {
      return {
        isMultiStepWizard: true,
        multiStepNotice:
          'Multi-step navigation detected ("' +
          label +
          '") — HireLoop AI never clicks Next or Submit automatically.',
      };
    }
  }

  return { isMultiStepWizard: false, multiStepNotice: null };
}

/**
 * Classifies the active career page into a known ATS adapter or the generic fallback.
 * Pure JS & Node-testable without requiring browser globals.
 *
 * @param {string} url
 * @param {Document | object | null} [doc]
 */
export function detectPortalAdapter(url, doc = null) {
  const { hostname, pathname } = parseUrlSafely(url, doc);
  let adapterId = 'generic';

  if (
    hostname.includes('greenhouse.io') ||
    pathname.includes('greenhouse-mock') ||
    Boolean(safeQuerySelector(doc, '[data-portal="greenhouse"], #application_form[action*="greenhouse"]'))
  ) {
    adapterId = 'greenhouse';
  } else if (
    hostname.includes('myworkdayjobs.com') ||
    hostname.includes('workday.com') ||
    pathname.includes('workday-mock') ||
    Boolean(
      safeQuerySelector(
        doc,
        '[data-portal="workday"], [data-automation-id="legalNameSection_firstName"], [data-automation-id^="workday"]',
      ),
    )
  ) {
    adapterId = 'workday';
  } else if (
    hostname.includes('lever.co') ||
    Boolean(safeQuerySelector(doc, 'form.application-form[action*="lever"]'))
  ) {
    adapterId = 'lever';
  } else if (
    hostname.includes('ashbyhq.com') ||
    Boolean(safeQuerySelector(doc, '[class*="ashby-application"]'))
  ) {
    adapterId = 'ashby';
  } else if (
    hostname.includes('smartrecruiters.com') ||
    Boolean(safeQuerySelector(doc, 'oc-application-form, [data-test="smartrecruiters"]'))
  ) {
    adapterId = 'smartrecruiters';
  } else if (hostname.includes('workable.com')) {
    adapterId = 'workable';
  } else if (hostname.includes('bamboohr.com')) {
    adapterId = 'bamboohr';
  }

  const base = ADAPTER_DEFINITIONS[adapterId] || ADAPTER_DEFINITIONS.generic;
  const wizardInfo = detectMultiStepWizard(doc);

  return {
    id: base.id,
    label: base.label,
    isGenericFallback: base.isGenericFallback,
    repeaterButtonKeywords: [...base.repeaterButtonKeywords],
    stepNavigationHints: [...base.stepNavigationHints],
    customControlSelectors: [...base.customControlSelectors],
    isMultiStepWizard: wizardInfo.isMultiStepWizard,
    multiStepNotice: wizardInfo.multiStepNotice,
  };
}
