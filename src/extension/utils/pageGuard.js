const INTERSTITIAL_TITLE_OR_BODY_REGEX =
  /(?:just a moment\.\.\.|checking your browser before accessing|attention required!\s*\|\s*cloudflare|verify you are human|access to this page has been denied|datadome.*security check|please verify you are a human)/i;

const INTERSTITIAL_SELECTORS = [
  '#cf-challenge-running',
  '.cf-browser-verification',
  '#challenge-form',
  '#challenge-stage',
  '#px-captcha',
  '[id*="datadome"]',
  'iframe[src*="geo.captcha-delivery.com"]',
  'script[src*="perimeterx"]',
  'script[src*="datadome"]',
];

const INLINE_CAPTCHA_SELECTORS = [
  '.g-recaptcha',
  '.h-captcha',
  '.cf-turnstile',
  '[data-cf-turnstile]',
  'iframe[src*="recaptcha"]',
  'iframe[src*="hcaptcha"]',
  'iframe[src*="challenges.cloudflare.com"]',
];

const REMEMBER_ME_REGEX =
  /\b(?:remember\s+me|keep\s+me\s+signed|stay\s+signed|trust\s+this\s+device)\b/i;

export const AD_OR_UTILITY_IFRAME_REGEX =
  /(?:recaptcha|hcaptcha|challenges\.cloudflare\.com|doubleclick|googlesyndication|googleads|adservice|adsystem|amazon-adsystem|criteo|safeframe|taboola|outbrain|pubmatic|rubiconproject|openx|adnxs|quantserve|trustarc|onetrust|cookiebot|googletagmanager|google-analytics|facebook\.com\/tr|segment\.io|hotjar|intercom|stripe\.com|about:blank|about:srcdoc)/i;

export const AD_IFRAME_MARKER_REGEX =
  /(?:google_ads_iframe|aswift_|ad_iframe|safeframe|criteo|taboola|outbrain|onetrust|cookiebot|trustarc|advertisement|ad[\s_-]*container)/i;

function isAdOrUtilityIframe(frame) {
  const src = String(frame?.getAttribute?.('src') || '').trim();
  const hasSrcdoc = Boolean(frame?.hasAttribute?.('srcdoc'));
  if (!src || AD_OR_UTILITY_IFRAME_REGEX.test(src)) {
    return true;
  }
  if (hasSrcdoc && (!src || /^about:/i.test(src))) {
    return true;
  }
  const meta = [
    frame?.getAttribute?.('id') || '',
    frame?.getAttribute?.('name') || '',
    frame?.getAttribute?.('title') || '',
    frame?.getAttribute?.('aria-label') || '',
  ].join(' ');
  return AD_IFRAME_MARKER_REGEX.test(meta);
}

function safeQueryAll(doc, selector) {
  if (!doc || typeof doc.querySelectorAll !== 'function') {
    return [];
  }
  try {
    return Array.from(doc.querySelectorAll(selector));
  } catch {
    return [];
  }
}

function isLikelyVisibleInDoc(el) {
  if (!el) {
    return false;
  }
  if (typeof el.hasAttribute === 'function') {
    if (
      el.hasAttribute('hidden') ||
      el.getAttribute?.('aria-hidden') === 'true'
    ) {
      return false;
    }
  }
  if (el.hidden === true) {
    return false;
  }
  if (
    typeof window !== 'undefined' &&
    typeof window.getComputedStyle === 'function' &&
    typeof Element !== 'undefined' &&
    el instanceof Element
  ) {
    const style = window.getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden') {
      return false;
    }
  }
  return true;
}

function detectCrossOriginApplicationIframes(doc, reportedCount = 0) {
  let detected = Number.isFinite(reportedCount) && reportedCount > 0 ? reportedCount : 0;
  if (!doc || typeof doc.querySelectorAll !== 'function') {
    return detected;
  }

  const iframes = safeQueryAll(doc, 'iframe');
  let inspectedCount = 0;

  for (const frame of iframes) {
    if (
      typeof frame.closest === 'function' &&
      frame.closest('[data-hireloop-ui]')
    ) {
      continue;
    }

    const src = String(frame.getAttribute?.('src') || '').trim();
    if (isAdOrUtilityIframe(frame)) {
      continue;
    }

    let inaccessible = false;
    try {
      const frameDoc = frame.contentDocument;
      if (!frameDoc) {
        inaccessible = true;
      }
    } catch {
      inaccessible = true;
    }

    if (!inaccessible) {
      continue;
    }

    // Check if the cross-origin iframe resembles an embedded application or visible frame
    const title = String(frame.getAttribute?.('title') || '').toLowerCase();
    const id = String(frame.getAttribute?.('id') || '').toLowerCase();
    const looksLikeApplicationEmbed =
      /(?:job|career|apply|application|greenhouse|workday|lever|ashby|smartrecruiters|workable|bamboohr|icims|taleo|form)/i.test(
        `${src} ${title} ${id}`,
      );

    let hasVisibleArea = true;
    if (typeof frame.getBoundingClientRect === 'function') {
      const rect = frame.getBoundingClientRect();
      hasVisibleArea = rect.width >= 150 && rect.height >= 120;
    }

    if (looksLikeApplicationEmbed || hasVisibleArea) {
      inspectedCount += 1;
    }
  }

  return Math.max(detected, inspectedCount);
}

/**
 * Inspects a page for anti-bot interstitials, CAPTCHAs, login walls, and
 * cross-origin embedded iframes WITHOUT attempting to bypass any gate.
 *
 * Pure JS & Node-testable with either a browser Document or a lightweight mock doc.
 *
 * @param {Document | object | null} doc
 * @param {Array<object> | { fields?: Array<object>, inaccessible_iframe_count?: number }} [distilledInput]
 */
export function inspectPageRestrictions(doc, distilledInput = []) {
  const fields = Array.isArray(distilledInput)
    ? distilledInput
    : Array.isArray(distilledInput?.fields)
      ? distilledInput.fields
      : [];

  const reportedIframeCount =
    !Array.isArray(distilledInput) &&
    typeof distilledInput?.inaccessible_iframe_count === 'number'
      ? distilledInput.inaccessible_iframe_count
      : 0;

  const nonAuthApplicationFields = fields.filter((field) => {
    if (!field || field.field_type === 'password') {
      return false;
    }
    const label = String(field.label_text || '');
    if (REMEMBER_ME_REGEX.test(label)) {
      return false;
    }
    return true;
  });

  const fillableFieldCount = nonAuthApplicationFields.length;

  const titleText = String(doc?.title || '');
  const bodySnippet = String(doc?.body?.textContent || '').slice(0, 3000);

  const hasHardInterstitialDom = INTERSTITIAL_SELECTORS.some(
    (sel) => safeQueryAll(doc, sel).length > 0,
  );
  const hasInterstitialCopy =
    INTERSTITIAL_TITLE_OR_BODY_REGEX.test(titleText) ||
    (fillableFieldCount < 2 &&
      INTERSTITIAL_TITLE_OR_BODY_REGEX.test(bodySnippet));

  const inlineCaptchaNodes = INLINE_CAPTCHA_SELECTORS.flatMap((sel) =>
    safeQueryAll(doc, sel),
  );
  const hasCaptchaMarker = inlineCaptchaNodes.length > 0;

  const passwordInputs = safeQueryAll(doc, 'input[type="password"]').filter(
    (el) =>
      !(typeof el.closest === 'function' && el.closest('[data-hireloop-ui]')) &&
      isLikelyVisibleInDoc(el),
  );
  const hasPasswordInput = passwordInputs.length > 0;

  const crossOriginIframeCount = detectCrossOriginApplicationIframes(
    doc,
    reportedIframeCount,
  );

  // 1. Blocking anti-bot / standalone CAPTCHA interstitial
  if (hasHardInterstitialDom || hasInterstitialCopy || (hasCaptchaMarker && fillableFieldCount < 2)) {
    const limitationMessage =
      'Anti-bot or CAPTCHA challenge detected on this page. HireLoop AI never bypasses security checks — complete verification manually, or use Manual Fallback copy below.';
    return {
      status: 'blocked',
      reason: hasHardInterstitialDom || hasInterstitialCopy ? 'antibot_interstitial' : 'captcha_gate',
      limitationMessage,
      warnings: [limitationMessage],
      manualFallbackRecommended: true,
      crossOriginIframeCount,
      hasInlineCaptcha: true,
    };
  }

  // 2. Login-only wall (password input present and fewer than 2 non-auth application fields)
  if (hasPasswordInput && fillableFieldCount < 2) {
    const limitationMessage =
      'Sign-in or account wall detected. HireLoop AI never fills passwords or bypasses login gates — sign in manually, then click Auto-Fill once the application form loads.';
    return {
      status: 'blocked',
      reason: 'login_wall',
      limitationMessage,
      warnings: [limitationMessage],
      manualFallbackRecommended: true,
      crossOriginIframeCount,
      hasInlineCaptcha: false,
    };
  }

  // 3. Non-blocking warnings (inline CAPTCHA alongside real application fields, or cross-origin iframes)
  const warnings = [];
  if (hasCaptchaMarker) {
    warnings.push(
      'Inline CAPTCHA detected on this form — HireLoop AI skipped it. Complete verification and submit manually.',
    );
  }
  if (crossOriginIframeCount > 0) {
    warnings.push(
      `Detected ${crossOriginIframeCount} cross-origin embedded frame(s). Browser security prevents HireLoop AI from inspecting cross-origin iframes — use Manual Fallback copy below if fields live inside the frame.`,
    );
  }

  if (warnings.length > 0) {
    return {
      status: 'warning',
      reason: hasCaptchaMarker ? 'inline_captcha' : 'cross_origin_iframe',
      limitationMessage: warnings[0],
      warnings,
      manualFallbackRecommended: false,
      crossOriginIframeCount,
      hasInlineCaptcha: hasCaptchaMarker,
    };
  }

  return {
    status: 'ok',
    reason: null,
    limitationMessage: null,
    warnings: [],
    manualFallbackRecommended: false,
    crossOriginIframeCount: 0,
    hasInlineCaptcha: false,
  };
}
