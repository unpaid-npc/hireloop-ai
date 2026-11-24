import { queryDeepByFieldUid } from './domDistiller';
import { setReactSafeInputValue } from './reactSafeFiller';

const OVERLAY_HOST_ID = 'hireloop-overlay-host';

const OVERLAY_STYLES = `
  :host {
    all: initial;
  }

  .hl-overlay-layer {
    position: fixed;
    top: 0;
    left: 0;
    width: 0;
    height: 0;
    overflow: visible;
    pointer-events: none;
    font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Inter, Roboto, sans-serif;
  }

  .hl-pill {
    position: fixed;
    display: inline-flex;
    align-items: center;
    gap: 8px;
    max-width: 340px;
    padding: 3px 8px;
    border-radius: 6px;
    font-size: 11px;
    font-weight: 500;
    line-height: 1.3;
    white-space: nowrap;
    box-shadow: 0 4px 12px rgba(0, 0, 0, 0.22);
    z-index: 2147483645;
  }

  .hl-pill-text {
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .hl-pill-ghost {
    pointer-events: auto;
    background: #1e1b4b;
    color: #e0e7ff;
    border: 1px solid #6366f1;
  }

  .hl-pill-accept {
    appearance: none;
    border: 1px solid rgba(165, 180, 252, 0.45);
    background: #4f46e5;
    color: #ffffff;
    border-radius: 4px;
    padding: 2px 7px;
    font-size: 10px;
    font-weight: 600;
    cursor: pointer;
    flex-shrink: 0;
  }

  .hl-pill-accept:hover {
    background: #6366f1;
  }

  .hl-pill-amber {
    pointer-events: none;
    background: #451a03;
    color: #fde68a;
    border: 1px solid #f59e0b;
  }

  .hl-pill-green {
    pointer-events: none;
    background: #064e3b;
    color: #a7f3d0;
    border: 1px solid #10b981;
  }

  @media (prefers-reduced-motion: reduce) {
    *,
    *::before,
    *::after {
      animation-duration: 0.01ms !important;
      animation-iteration-count: 1 !important;
      transition-duration: 0.01ms !important;
    }
  }
`;

export const REVIEW_DRAWER_STYLES = `
  .hl-drawer {
    display: none;
    flex-direction: column;
    width: 352px;
    max-width: calc(100vw - 36px);
    max-height: 360px;
    margin-bottom: 8px;
    background: #040506;
    color: #ffffff;
    border: 1px solid rgba(255, 255, 255, 0.16);
    border-radius: 12px;
    overflow: hidden;
    box-shadow:
      0 18px 42px rgba(0, 0, 0, 0.6),
      inset 0 1px 0 rgba(255, 255, 255, 0.07);
    font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Inter, Roboto, sans-serif;
  }

  .hl-drawer.open {
    display: flex;
  }

  .hl-drawer-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 10px 12px;
    background: #07080a;
    border-bottom: 1px solid rgba(255, 255, 255, 0.08);
    flex-shrink: 0;
  }

  .hl-drawer-title-wrap {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
  }

  .hl-drawer-title {
    font-size: 12px;
    font-weight: 600;
    color: #ffffff;
    white-space: nowrap;
  }

  .hl-adapter-pill {
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    font-size: 10px;
    color: #e6e6e6;
    background: #1b1c1e;
    border: 1px solid #2f3031;
    border-radius: 6px;
    padding: 2px 6px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .hl-drawer-close {
    appearance: none;
    border: 1px solid #2f3031;
    background: #111214;
    color: #9c9c9d;
    border-radius: 6px;
    width: 24px;
    height: 24px;
    font-size: 14px;
    line-height: 1;
    cursor: pointer;
    flex-shrink: 0;
  }

  .hl-drawer-close:hover {
    color: #ffffff;
    border-color: #454647;
  }

  .hl-drawer-body {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    padding: 10px 12px;
    display: flex;
    flex-direction: column;
    gap: 10px;
    scrollbar-width: thin;
    scrollbar-color: #2f3031 transparent;
  }

  .hl-drawer-body::-webkit-scrollbar {
    width: 6px;
  }

  .hl-drawer-body::-webkit-scrollbar-track {
    background: transparent;
  }

  .hl-drawer-body::-webkit-scrollbar-thumb {
    background-color: #2f3031;
    border-radius: 9999px;
  }

  .hl-drawer-alert {
    padding: 8px 10px;
    border-radius: 8px;
    font-size: 11px;
    line-height: 1.45;
  }

  .hl-drawer-alert-blocked {
    background: rgba(255, 99, 99, 0.12);
    border: 1px solid rgba(255, 99, 99, 0.35);
    color: #fecaca;
  }

  .hl-drawer-alert-warn {
    background: rgba(245, 158, 11, 0.12);
    border: 1px solid rgba(245, 158, 11, 0.35);
    color: #fde68a;
  }

  .hl-drawer-alert-info {
    background: rgba(99, 102, 241, 0.12);
    border: 1px solid rgba(129, 140, 248, 0.3);
    color: #c7d2fe;
  }

  .hl-drawer-section-label {
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    font-size: 10px;
    letter-spacing: 0.05em;
    text-transform: uppercase;
    color: #9c9c9d;
    margin-bottom: 4px;
  }

  .hl-drawer-list {
    display: flex;
    flex-direction: column;
    gap: 7px;
  }

  .hl-field-row {
    background: #07080a;
    border: 1px solid rgba(255, 255, 255, 0.12);
    border-radius: 8px;
    padding: 8px 9px;
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  .hl-field-row-top {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 8px;
  }

  .hl-field-label {
    font-size: 11.5px;
    font-weight: 500;
    color: #ffffff;
    line-height: 1.3;
    word-break: break-word;
  }

  .hl-status-badge {
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    font-size: 9.5px;
    font-weight: 600;
    padding: 2px 6px;
    border-radius: 5px;
    white-space: nowrap;
    flex-shrink: 0;
  }

  .hl-status-filled {
    background: rgba(89, 212, 153, 0.14);
    border: 1px solid rgba(89, 212, 153, 0.35);
    color: #59d499;
  }

  .hl-status-ghost {
    background: rgba(99, 102, 241, 0.16);
    border: 1px solid rgba(129, 140, 248, 0.4);
    color: #c7d2fe;
  }

  .hl-status-conflict {
    background: rgba(245, 158, 11, 0.16);
    border: 1px solid rgba(245, 158, 11, 0.45);
    color: #fde68a;
  }

  .hl-status-blocked {
    background: rgba(255, 99, 99, 0.14);
    border: 1px solid rgba(255, 99, 99, 0.38);
    color: #fca5a5;
  }

  .hl-status-missing {
    background: #1b1c1e;
    border: 1px solid #2f3031;
    color: #9c9c9d;
  }

  .hl-field-value {
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    font-size: 11px;
    color: #e6e6e6;
    word-break: break-word;
  }

  .hl-field-value-empty {
    font-size: 11px;
    font-style: italic;
    color: #6a6b6c;
  }

  .hl-source-chip {
    align-self: flex-start;
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    font-size: 9.5px;
    color: #9c9c9d;
    background: #111214;
    border: 1px solid #2f3031;
    border-radius: 5px;
    padding: 1px 6px;
    max-width: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .hl-conflict-box {
    margin-top: 4px;
    padding-top: 6px;
    border-top: 1px solid rgba(255, 255, 255, 0.08);
    display: flex;
    flex-direction: column;
    gap: 5px;
  }

  .hl-conflict-note {
    font-size: 10.5px;
    color: #fde68a;
    line-height: 1.35;
  }

  .hl-conflict-options {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  .hl-conflict-btn {
    appearance: none;
    text-align: left;
    border: 1px solid #363739;
    background: #111214;
    color: #e6e6e6;
    border-radius: 6px;
    padding: 5px 8px;
    font-size: 10.5px;
    cursor: pointer;
    display: flex;
    flex-direction: column;
    gap: 2px;
    transition: background-color 0.14s ease, border-color 0.14s ease;
  }

  .hl-conflict-btn:hover {
    background: #1b1c1e;
    border-color: #e6e6e6;
    color: #ffffff;
  }

  .hl-conflict-btn-val {
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    font-weight: 600;
    color: #ffffff;
  }

  .hl-conflict-btn-src {
    font-size: 9.5px;
    color: #9c9c9d;
  }

  .hl-fallback-box {
    background: #07080a;
    border: 1px solid rgba(255, 255, 255, 0.12);
    border-radius: 8px;
    padding: 8px 9px;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .hl-fallback-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 5px 7px;
    border-radius: 6px;
    background: #111214;
    border: 1px solid #2f3031;
  }

  .hl-fallback-meta {
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 1px;
  }

  .hl-fallback-label {
    font-size: 10px;
    color: #9c9c9d;
  }

  .hl-fallback-value {
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    font-size: 11px;
    color: #ffffff;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .hl-copy-btn {
    appearance: none;
    border: 1px solid #363739;
    background: #1b1c1e;
    color: #e6e6e6;
    border-radius: 5px;
    padding: 3px 8px;
    font-size: 10px;
    font-weight: 600;
    cursor: pointer;
    flex-shrink: 0;
  }

  .hl-copy-btn:hover {
    background: #e6e6e6;
    color: #1b1c1e;
  }

  .hl-drawer-footer {
    padding: 8px 12px;
    background: #07080a;
    border-top: 1px solid rgba(255, 255, 255, 0.08);
    font-size: 10.5px;
    color: #9c9c9d;
    flex-shrink: 0;
  }
`;

const savedStyles = new Map();
const activePills = new Set();
const activeTabListeners = new Set();

let overlayLayer = null;
let positionListenersBound = false;
let repositionRafId = null;

function ensureOverlayLayer() {
  if (!document.body) {
    return null;
  }

  if (overlayLayer && overlayLayer.isConnected) {
    return overlayLayer;
  }

  let host = document.getElementById(OVERLAY_HOST_ID);
  if (!host) {
    host = document.createElement('div');
    host.id = OVERLAY_HOST_ID;
    host.setAttribute('data-hireloop-ui', 'true');
    host.style.position = 'fixed';
    host.style.top = '0';
    host.style.left = '0';
    host.style.width = '0';
    host.style.height = '0';
    host.style.overflow = 'visible';
    host.style.zIndex = '2147483645';
    host.style.pointerEvents = 'none';
    document.body.appendChild(host);
  }

  const shadowRoot = host.shadowRoot ?? host.attachShadow({ mode: 'open' });

  while (shadowRoot.firstChild) {
    shadowRoot.removeChild(shadowRoot.firstChild);
  }

  const styleEl = document.createElement('style');
  styleEl.textContent = OVERLAY_STYLES;

  const layer = document.createElement('div');
  layer.className = 'hl-overlay-layer';

  shadowRoot.appendChild(styleEl);
  shadowRoot.appendChild(layer);

  overlayLayer = layer;
  return layer;
}

/**
 * Align pill's RIGHT edge to target's rect.right (clamped inside viewport),
 * sitting just above the input top border so left-aligned labels are never overlapped.
 */
function positionPill(record) {
  const { target, pill } = record;
  if (!target.isConnected) {
    pill.style.display = 'none';
    return;
  }

  const rect = target.getBoundingClientRect();
  const isOffScreen =
    (rect.width === 0 && rect.height === 0) ||
    rect.bottom < 0 ||
    rect.top > window.innerHeight ||
    rect.right < 0 ||
    rect.left > window.innerWidth;

  if (isOffScreen) {
    pill.style.display = 'none';
    return;
  }

  pill.style.display = 'inline-flex';

  const pillRect = pill.getBoundingClientRect();
  const pillHeight = pillRect.height || 22;
  const pillWidth = pillRect.width || 160;

  const top = Math.max(4, rect.top - pillHeight - 4);
  const rawLeft = rect.right - pillWidth;
  const maxLeft = Math.max(8, window.innerWidth - pillWidth - 8);
  const left = Math.min(Math.max(8, rawLeft), maxLeft);

  pill.style.top = `${top}px`;
  pill.style.left = `${left}px`;
}

function repositionAllPills() {
  repositionRafId = null;
  for (const record of activePills) {
    positionPill(record);
  }
}

function scheduleReposition() {
  if (repositionRafId !== null) {
    return;
  }
  repositionRafId = window.requestAnimationFrame(repositionAllPills);
}

function bindPositionListeners() {
  if (positionListenersBound) {
    return;
  }
  window.addEventListener('scroll', scheduleReposition, {
    capture: true,
    passive: true,
  });
  window.addEventListener('resize', scheduleReposition, { passive: true });
  positionListenersBound = true;
}

function unbindPositionListenersIfEmpty() {
  if (!positionListenersBound || activePills.size > 0) {
    return;
  }
  window.removeEventListener('scroll', scheduleReposition, true);
  window.removeEventListener('resize', scheduleReposition);
  if (repositionRafId !== null) {
    window.cancelAnimationFrame(repositionRafId);
    repositionRafId = null;
  }
  positionListenersBound = false;
}

function rememberOriginalStyles(el) {
  if (savedStyles.has(el)) {
    return;
  }
  savedStyles.set(el, {
    outline: el.style.outline,
    outlineOffset: el.style.outlineOffset,
    backgroundColor: el.style.backgroundColor,
    color: el.style.color,
  });
}

function applySoftGreenStyle(el) {
  rememberOriginalStyles(el);
  el.style.outline = '2px solid #10B981';
  el.style.outlineOffset = '1px';
  el.style.backgroundColor = '#F0FDF4';
  el.style.color = '#064E3B';
}

function applyGhostStyle(el) {
  rememberOriginalStyles(el);
  el.style.outline = '2px dashed #6366F1';
  el.style.outlineOffset = '1px';
}

function applyAmberStyle(el) {
  rememberOriginalStyles(el);
  el.style.outline = '2px solid #F59E0B';
  el.style.outlineOffset = '1px';
  el.style.backgroundColor = '#FFFBEB';
}

function mountFloatingPill(target, pill) {
  const layer = ensureOverlayLayer();
  if (!layer) {
    return null;
  }

  layer.appendChild(pill);
  const record = { target, pill };
  activePills.add(record);
  bindPositionListeners();
  positionPill(record);
  return record;
}

function removeFloatingPill(record) {
  if (!record) {
    return;
  }
  record.pill.remove();
  activePills.delete(record);
  unbindPositionListenersIfEmpty();
}

export function removeOverlayForElement(el) {
  for (const record of Array.from(activePills)) {
    if (record.target === el) {
      record.pill.remove();
      activePills.delete(record);
    }
  }
  for (const listener of Array.from(activeTabListeners)) {
    if (listener.target === el) {
      listener.target.removeEventListener('keydown', listener.handler);
      activeTabListeners.delete(listener);
    }
  }
  unbindPositionListenersIfEmpty();
}

export function markElementAutoFilled(el, badgeText) {
  removeOverlayForElement(el);
  applySoftGreenStyle(el);

  if (badgeText) {
    const badge = document.createElement('div');
    badge.className = 'hl-pill hl-pill-green';

    const textSpan = document.createElement('span');
    textSpan.className = 'hl-pill-text';
    textSpan.textContent = badgeText;

    badge.appendChild(textSpan);
    mountFloatingPill(el, badge);
  }
}

export function markFileAttached(el, fileName) {
  markElementAutoFilled(el, `Attached: ${fileName}`);
}

export function markElementAmber(el, badgeNote) {
  removeOverlayForElement(el);
  applyAmberStyle(el);

  const badge = document.createElement('div');
  badge.className = 'hl-pill hl-pill-amber';

  const textSpan = document.createElement('span');
  textSpan.className = 'hl-pill-text';
  textSpan.textContent = badgeNote || 'Manual Input Needed';

  badge.appendChild(textSpan);
  mountFloatingPill(el, badge);
}

export function clearConfidenceUi() {
  for (const [el, original] of savedStyles.entries()) {
    if (el.isConnected) {
      el.style.outline = original.outline;
      el.style.outlineOffset = original.outlineOffset;
      el.style.backgroundColor = original.backgroundColor;
      el.style.color = original.color;
    }
  }
  savedStyles.clear();

  for (const listener of activeTabListeners) {
    listener.target.removeEventListener('keydown', listener.handler);
  }
  activeTabListeners.clear();

  for (const record of activePills) {
    record.pill.remove();
  }
  activePills.clear();

  if (overlayLayer) {
    while (overlayLayer.firstChild) {
      overlayLayer.removeChild(overlayLayer.firstChild);
    }
  }

  unbindPositionListenersIfEmpty();
}

function normalizeResolutionAction(rawAction) {
  const lower = String(rawAction || '').toLowerCase();
  if (lower === 'auto_fill') {
    return 'AUTO_FILL';
  }
  if (lower === 'ghost_text') {
    return 'GHOST_TEXT';
  }
  if (lower === 'needs_user_input' || lower === 'manual_required') {
    return 'NEEDS_USER_INPUT';
  }
  return rawAction;
}

/**
 * Applies confidence-based styling & fills to a target DOM element stamped with
 * data-hl-uid (including open Shadow DOM and accessible same-origin iframes).
 */
export function applyFieldResolution(item, options) {
  const el = queryDeepByFieldUid(item.field_uid);

  if (!el) {
    return 'SKIPPED';
  }

  const action = normalizeResolutionAction(item.action);

  // Case 1: High-confidence Auto-Fill (>= 0.80)
  if (
    action === 'AUTO_FILL' &&
    item.confidence_score >= 0.8 &&
    item.proposed_value
  ) {
    const filled = setReactSafeInputValue(el, item.proposed_value);
    if (!filled) {
      return 'SKIPPED';
    }
    markElementAutoFilled(el);
    return 'AUTO_FILL';
  }

  // Case 2: Medium-confidence Ghost-Text suggestion or cross-source conflict (0.50 - 0.79)
  if (
    action === 'GHOST_TEXT' &&
    item.confidence_score >= 0.5 &&
    item.confidence_score < 0.8 &&
    item.proposed_value
  ) {
    const proposedValue = item.proposed_value;
    removeOverlayForElement(el);
    applyGhostStyle(el);

    const pill = document.createElement('div');
    pill.className = 'hl-pill hl-pill-ghost';

    const labelSpan = document.createElement('span');
    labelSpan.className = 'hl-pill-text';
    labelSpan.textContent = item.conflict_warning
      ? `Conflict: "${proposedValue}" · Review or Tab`
      : `Suggested: "${proposedValue}" · Press Tab`;

    const acceptBtn = document.createElement('button');
    acceptBtn.type = 'button';
    acceptBtn.className = 'hl-pill-accept';
    acceptBtn.textContent = 'Accept';

    pill.appendChild(labelSpan);
    pill.appendChild(acceptBtn);

    const pillRecord = mountFloatingPill(el, pill);
    let accepted = false;

    const handleTabKey = (event) => {
      if (event.key === 'Tab' && !event.shiftKey) {
        event.preventDefault();
        acceptSuggestion();
      }
    };

    const listenerRecord = {
      target: el,
      handler: handleTabKey,
    };

    const acceptSuggestion = () => {
      if (accepted) {
        return;
      }
      accepted = true;

      el.removeEventListener('keydown', handleTabKey);
      activeTabListeners.delete(listenerRecord);
      removeFloatingPill(pillRecord);

      const filled = setReactSafeInputValue(el, proposedValue);
      if (filled) {
        applySoftGreenStyle(el);
        options?.onGhostAccepted?.(item.field_uid, proposedValue);
      }
    };

    acceptBtn.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      acceptSuggestion();
    });

    el.addEventListener('keydown', handleTabKey);
    activeTabListeners.add(listenerRecord);

    return 'GHOST_TEXT';
  }

  // Case 3: Low confidence (< 0.50) or explicit NEEDS_USER_INPUT
  if (action === 'NEEDS_USER_INPUT' || item.confidence_score < 0.5) {
    markElementAmber(el, item.badge_note || 'Manual Input Needed');
    return 'NEEDS_USER_INPUT';
  }

  return 'SKIPPED';
}

async function copyTextSafely(text) {
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below
  }

  try {
    const temp = document.createElement('textarea');
    temp.value = text;
    temp.setAttribute('readonly', 'true');
    temp.style.position = 'fixed';
    temp.style.top = '-9999px';
    document.body.appendChild(temp);
    temp.select();
    const ok = document.execCommand('copy');
    temp.remove();
    return ok;
  } catch {
    return false;
  }
}

function getStatusBadgeMeta(status) {
  switch (status) {
    case 'Filled':
      return { text: 'Filled', className: 'hl-status-badge hl-status-filled' };
    case 'Review / Ghost':
      return {
        text: 'Review / Ghost',
        className: 'hl-status-badge hl-status-ghost',
      };
    case 'Conflict':
      return {
        text: 'Conflict',
        className: 'hl-status-badge hl-status-conflict',
      };
    case 'Blocked':
      return {
        text: 'Blocked',
        className: 'hl-status-badge hl-status-blocked',
      };
    default:
      return {
        text: 'Missing',
        className: 'hl-status-badge hl-status-missing',
      };
  }
}

/**
 * Renders the Source & Conflict Review Drawer + Manual Fallback panel inside
 * the floating Shadow DOM container using strictly safe DOM construction
 * (`document.createElement` + `textContent`).
 */
export function renderReviewDrawerContent(drawerEl, state, callbacks = {}) {
  if (!drawerEl) {
    return;
  }

  while (drawerEl.firstChild) {
    drawerEl.removeChild(drawerEl.firstChild);
  }

  const adapter = state.adapter || {
    id: 'generic',
    label: 'Generic Career Page',
    isMultiStepWizard: false,
    multiStepNotice: null,
  };
  const pageGuard = state.pageGuard || {
    status: 'ok',
    warnings: [],
    limitationMessage: null,
    manualFallbackRecommended: false,
    crossOriginIframeCount: 0,
    hasInlineCaptcha: false,
  };
  const reviewItems = Array.isArray(state.reviewItems) ? state.reviewItems : [];
  const manualFacts = Array.isArray(state.manualFacts) ? state.manualFacts : [];

  // 1. Header
  const header = document.createElement('div');
  header.className = 'hl-drawer-header';

  const titleWrap = document.createElement('div');
  titleWrap.className = 'hl-drawer-title-wrap';

  const titleEl = document.createElement('span');
  titleEl.className = 'hl-drawer-title';
  titleEl.textContent = 'Source & Conflict Review';

  const adapterPill = document.createElement('span');
  adapterPill.className = 'hl-adapter-pill';
  adapterPill.textContent = adapter.label;

  titleWrap.appendChild(titleEl);
  titleWrap.appendChild(adapterPill);

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'hl-drawer-close';
  closeBtn.setAttribute('aria-label', 'Close review drawer');
  closeBtn.textContent = '×';
  closeBtn.addEventListener('click', () => {
    callbacks.onClose?.();
  });

  header.appendChild(titleWrap);
  header.appendChild(closeBtn);
  drawerEl.appendChild(header);

  // 2. Scrollable Body
  const body = document.createElement('div');
  body.className = 'hl-drawer-body';

  // 2A. Page Restriction / CAPTCHA / Iframe Warnings
  if (pageGuard.status === 'blocked' && pageGuard.limitationMessage) {
    const blockedBanner = document.createElement('div');
    blockedBanner.className = 'hl-drawer-alert hl-drawer-alert-blocked';
    blockedBanner.textContent = pageGuard.limitationMessage;
    body.appendChild(blockedBanner);
  } else if (Array.isArray(pageGuard.warnings) && pageGuard.warnings.length > 0) {
    for (const warning of pageGuard.warnings) {
      const warnBanner = document.createElement('div');
      warnBanner.className = 'hl-drawer-alert hl-drawer-alert-warn';
      warnBanner.textContent = warning;
      body.appendChild(warnBanner);
    }
  }

  // 2B. Multi-Step Wizard Advisory Notice
  if (adapter.isMultiStepWizard && adapter.multiStepNotice) {
    const wizardBanner = document.createElement('div');
    wizardBanner.className = 'hl-drawer-alert hl-drawer-alert-info';
    wizardBanner.textContent = adapter.multiStepNotice;
    body.appendChild(wizardBanner);
  }

  // 2C. Manual Fallback Copy Panel (shown on blocked, CAPTCHA, or cross-origin iframe pages)
  const showManualFallback =
    pageGuard.status === 'blocked' ||
    pageGuard.manualFallbackRecommended ||
    pageGuard.hasInlineCaptcha ||
    pageGuard.crossOriginIframeCount > 0;

  if (showManualFallback) {
    const fallbackWrap = document.createElement('div');
    const fallbackLabel = document.createElement('div');
    fallbackLabel.className = 'hl-drawer-section-label';
    fallbackLabel.textContent = 'Manual Fallback · Click to Copy';
    fallbackWrap.appendChild(fallbackLabel);

    const fallbackBox = document.createElement('div');
    fallbackBox.className = 'hl-fallback-box';

    if (manualFacts.length === 0) {
      const emptyNote = document.createElement('div');
      emptyNote.className = 'hl-field-value-empty';
      emptyNote.textContent =
        'Load a synthetic profile or sync approved facts in the extension popup to copy values here.';
      fallbackBox.appendChild(emptyNote);
    } else {
      for (const entry of manualFacts) {
        const row = document.createElement('div');
        row.className = 'hl-fallback-row';

        const meta = document.createElement('div');
        meta.className = 'hl-fallback-meta';

        const keyEl = document.createElement('span');
        keyEl.className = 'hl-fallback-label';
        keyEl.textContent = entry.label;

        const valEl = document.createElement('span');
        valEl.className = 'hl-fallback-value';
        valEl.title = entry.value;
        valEl.textContent = entry.value;

        meta.appendChild(keyEl);
        meta.appendChild(valEl);

        const copyBtn = document.createElement('button');
        copyBtn.type = 'button';
        copyBtn.className = 'hl-copy-btn';
        copyBtn.textContent = 'Copy';
        copyBtn.addEventListener('click', async () => {
          const copied = await copyTextSafely(entry.value);
          copyBtn.textContent = copied ? 'Copied' : 'Failed';
          window.setTimeout(() => {
            if (copyBtn.isConnected) {
              copyBtn.textContent = 'Copy';
            }
          }, 1400);
        });

        row.appendChild(meta);
        row.appendChild(copyBtn);
        fallbackBox.appendChild(row);
      }
    }

    fallbackWrap.appendChild(fallbackBox);
    body.appendChild(fallbackWrap);
  }

  // 2D. Inspected Fields List
  const fieldsWrap = document.createElement('div');
  const fieldsHeading = document.createElement('div');
  fieldsHeading.className = 'hl-drawer-section-label';
  fieldsHeading.textContent = `Inspected Fields (${reviewItems.length})`;
  fieldsWrap.appendChild(fieldsHeading);

  if (reviewItems.length === 0) {
    const emptyFields = document.createElement('div');
    emptyFields.className = 'hl-field-row';
    const emptyText = document.createElement('span');
    emptyText.className = 'hl-field-value-empty';
    emptyText.textContent =
      pageGuard.status === 'blocked'
        ? 'Autofill paused on this restricted page.'
        : 'Click Auto-Fill to inspect fields and review sources.';
    emptyFields.appendChild(emptyText);
    fieldsWrap.appendChild(emptyFields);
  } else {
    const listEl = document.createElement('div');
    listEl.className = 'hl-drawer-list';

    for (const item of reviewItems) {
      const row = document.createElement('div');
      row.className = 'hl-field-row';

      const top = document.createElement('div');
      top.className = 'hl-field-row-top';

      const labelEl = document.createElement('span');
      labelEl.className = 'hl-field-label';
      labelEl.textContent = item.label_text;

      const badgeMeta = getStatusBadgeMeta(item.status);
      const badgeEl = document.createElement('span');
      badgeEl.className = badgeMeta.className;
      badgeEl.textContent = badgeMeta.text;

      top.appendChild(labelEl);
      top.appendChild(badgeEl);
      row.appendChild(top);

      const valueEl = document.createElement('div');
      if (item.proposed_value) {
        valueEl.className = 'hl-field-value';
        valueEl.textContent = item.proposed_value;
      } else {
        valueEl.className = 'hl-field-value-empty';
        valueEl.textContent = 'Left blank — missing data';
      }
      row.appendChild(valueEl);

      if (item.source_label) {
        const srcEl = document.createElement('span');
        srcEl.className = 'hl-source-chip';
        srcEl.title = item.source_label;
        srcEl.textContent = item.source_label;
        row.appendChild(srcEl);
      }

      if (
        item.status === 'Conflict' &&
        Array.isArray(item.alternatives) &&
        item.alternatives.length > 0
      ) {
        const conflictBox = document.createElement('div');
        conflictBox.className = 'hl-conflict-box';

        const conflictNote = document.createElement('div');
        conflictNote.className = 'hl-conflict-note';
        conflictNote.textContent =
          item.conflict_warning ||
          'Conflicting values found across sources — choose one before submitting';
        conflictBox.appendChild(conflictNote);

        const optionsWrap = document.createElement('div');
        optionsWrap.className = 'hl-conflict-options';

        for (const alt of item.alternatives) {
          const altBtn = document.createElement('button');
          altBtn.type = 'button';
          altBtn.className = 'hl-conflict-btn';

          const altVal = document.createElement('span');
          altVal.className = 'hl-conflict-btn-val';
          altVal.textContent = `Use "${alt.value}"`;

          const altSrc = document.createElement('span');
          altSrc.className = 'hl-conflict-btn-src';
          altSrc.textContent = alt.source_label;

          altBtn.appendChild(altVal);
          altBtn.appendChild(altSrc);
          altBtn.addEventListener('click', () => {
            callbacks.onResolveConflict?.(item.field_uid, alt);
          });
          optionsWrap.appendChild(altBtn);
        }

        conflictBox.appendChild(optionsWrap);
        row.appendChild(conflictBox);
      }

      listEl.appendChild(row);
    }

    fieldsWrap.appendChild(listEl);
  }

  body.appendChild(fieldsWrap);
  drawerEl.appendChild(body);

  // 3. Footer reminder
  const footer = document.createElement('div');
  footer.className = 'hl-drawer-footer';
  footer.textContent =
    'User-initiated only · HireLoop AI never submits applications.';
  drawerEl.appendChild(footer);
}
