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
    font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  }

  .hl-pill {
    position: fixed;
    display: inline-flex;
    align-items: center;
    gap: 8px;
    max-width: 340px;
    padding: 4px 10px;
    border-radius: 9999px;
    font-size: 10.5px;
    font-weight: 500;
    line-height: 1.3;
    white-space: nowrap;
    box-shadow: 0 0 10px rgba(0, 0, 0, 0.1);
    z-index: 2147483645;
  }

  .hl-pill-text {
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .hl-pill-ghost {
    pointer-events: auto;
    background: #cfdaf5;
    color: #242424;
    border: 1px solid #2b59d1;
  }

  .hl-pill-accept {
    appearance: none;
    border: 1px solid #2b59d1;
    background: #2b59d1;
    color: #ffffff;
    border-radius: 100px;
    padding: 2px 8px;
    font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    font-size: 9.5px;
    font-weight: 500;
    text-transform: uppercase;
    cursor: pointer;
    flex-shrink: 0;
  }

  .hl-pill-accept:hover {
    background: #2149b3;
    border-color: #2149b3;
  }

  .hl-pill-amber {
    pointer-events: none;
    background: #f6f3f1;
    color: #593d00;
    border: 1px solid #f5b324;
  }

  .hl-pill-green {
    pointer-events: none;
    background: #f6f3f1;
    color: #125835;
    border: 1px solid #34c77b;
  }

  @media (prefers-reduced-motion: reduce) {
    *,
    *::before,
    *::after {
      animation-duration: 0.001ms !important;
      animation-iteration-count: 1 !important;
      transition-duration: 0.001ms !important;
    }
  }
`;

export const REVIEW_DRAWER_STYLES = `
  .hl-drawer {
    display: none;
    flex-direction: column;
    width: 360px;
    max-width: calc(100vw - 36px);
    max-height: 360px;
    margin-bottom: 8px;
    background: #f6f3f1;
    color: #242424;
    border: 1px solid #cecac8;
    border-radius: 24px;
    overflow: hidden;
    font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  }

  .hl-drawer.open {
    display: flex;
  }

  .hl-drawer-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 11px 13px;
    background: #f6f3f1;
    border-bottom: 1px solid #cecac8;
    flex-shrink: 0;
  }

  .hl-drawer-title-wrap {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
  }

  .hl-drawer-title {
    font-family: 'Newsreader', Georgia, Cambria, 'Times New Roman', serif;
    font-size: 16px;
    font-weight: 400;
    letter-spacing: -0.02em;
    color: #242424;
    white-space: nowrap;
  }

  .hl-adapter-pill {
    font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    font-size: 9.5px;
    color: #2b59d1;
    background: #cfdaf5;
    border: 1px solid rgba(43, 89, 209, 0.35);
    border-radius: 9999px;
    padding: 2px 8px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .hl-drawer-close {
    appearance: none;
    border: 1px solid #cecac8;
    background: #f6f3f1;
    color: #4e4d4d;
    border-radius: 9999px;
    width: 24px;
    height: 24px;
    font-size: 14px;
    line-height: 1;
    cursor: pointer;
    flex-shrink: 0;
  }

  .hl-drawer-close:hover {
    color: #242424;
    border-color: #242424;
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
    scrollbar-color: #cecac8 transparent;
  }

  .hl-drawer-body::-webkit-scrollbar {
    width: 6px;
  }

  .hl-drawer-body::-webkit-scrollbar-track {
    background: transparent;
  }

  .hl-drawer-body::-webkit-scrollbar-thumb {
    background-color: #cecac8;
    border-radius: 9999px;
  }

  .hl-drawer-alert {
    padding: 8px 10px;
    border-radius: 14px;
    font-size: 11px;
    line-height: 1.45;
  }

  .hl-drawer-alert-blocked {
    background: rgba(229, 72, 77, 0.1);
    border: 1px solid rgba(229, 72, 77, 0.45);
    color: #9b2226;
  }

  .hl-drawer-alert-warn {
    background: rgba(236, 218, 152, 0.45);
    border: 1px solid rgba(245, 179, 36, 0.7);
    color: #593d00;
  }

  .hl-drawer-alert-info {
    background: rgba(207, 218, 245, 0.55);
    border: 1px solid #cecac8;
    color: #242424;
  }

  .hl-drawer-section-label {
    font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    font-size: 9.5px;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: #797776;
    margin-bottom: 4px;
  }

  .hl-drawer-list {
    display: flex;
    flex-direction: column;
    gap: 7px;
  }

  .hl-field-row {
    background: #f6f3f1;
    border: 1px solid #cecac8;
    border-radius: 14px;
    padding: 8px 10px;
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
    color: #242424;
    line-height: 1.3;
    word-break: break-word;
  }

  .hl-status-badge {
    font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    font-size: 9.5px;
    font-weight: 500;
    padding: 2px 7px;
    border-radius: 9999px;
    white-space: nowrap;
    flex-shrink: 0;
  }

  .hl-status-filled {
    background: rgba(167, 252, 205, 0.45);
    border: 1px solid rgba(52, 199, 123, 0.6);
    color: #125835;
  }

  .hl-status-ghost {
    background: rgba(207, 218, 245, 0.65);
    border: 1px solid rgba(43, 89, 209, 0.45);
    color: #2b59d1;
  }

  .hl-status-conflict {
    background: rgba(236, 218, 152, 0.55);
    border: 1px solid rgba(245, 179, 36, 0.7);
    color: #593d00;
  }

  .hl-status-blocked {
    background: rgba(229, 72, 77, 0.12);
    border: 1px solid rgba(229, 72, 77, 0.5);
    color: #9b2226;
  }

  .hl-status-missing {
    background: #f6f3f1;
    border: 1px solid #cecac8;
    color: #797776;
  }

  .hl-field-value {
    font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    font-size: 11px;
    color: #4e4d4d;
    word-break: break-word;
  }

  .hl-field-value-empty {
    font-size: 11px;
    font-style: italic;
    color: #797776;
  }

  .hl-source-chip {
    align-self: flex-start;
    font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    font-size: 9.5px;
    color: #4e4d4d;
    background: #f6f3f1;
    border: 1px solid #cecac8;
    border-radius: 9999px;
    padding: 1px 7px;
    max-width: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .hl-conflict-box {
    margin-top: 4px;
    padding-top: 6px;
    border-top: 1px solid #cecac8;
    display: flex;
    flex-direction: column;
    gap: 5px;
  }

  .hl-conflict-note {
    font-size: 10.5px;
    color: #593d00;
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
    border: 1px solid #cecac8;
    background: #f6f3f1;
    color: #242424;
    border-radius: 12px;
    padding: 5px 8px;
    font-size: 10.5px;
    cursor: pointer;
    display: flex;
    flex-direction: column;
    gap: 2px;
    transition: background-color 0.14s ease, border-color 0.14s ease;
  }

  .hl-conflict-btn:hover {
    background: #cfdaf5;
    border-color: #2b59d1;
    color: #242424;
  }

  .hl-conflict-btn-val {
    font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    font-weight: 500;
    color: #242424;
  }

  .hl-conflict-btn-src {
    font-size: 9.5px;
    color: #797776;
  }

  .hl-fallback-box {
    background: #f6f3f1;
    border: 1px solid #cecac8;
    border-radius: 14px;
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
    padding: 5px 8px;
    border-radius: 10px;
    background: #f6f3f1;
    border: 1px solid #cecac8;
  }

  .hl-fallback-meta {
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 1px;
  }

  .hl-fallback-label {
    font-size: 10px;
    color: #797776;
  }

  .hl-fallback-value {
    font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    font-size: 11px;
    color: #242424;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .hl-copy-btn {
    appearance: none;
    border: 1px solid #242424;
    background: #f6f3f1;
    color: #242424;
    border-radius: 100px;
    padding: 3px 9px;
    font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    font-size: 9.5px;
    text-transform: uppercase;
    cursor: pointer;
    flex-shrink: 0;
  }

  .hl-copy-btn:hover {
    background: #242424;
    border-color: #242424;
    color: #f6f3f1;
  }

  .hl-drawer-footer {
    padding: 8px 12px;
    background: #f6f3f1;
    border-top: 1px solid #cecac8;
    font-size: 10px;
    color: #797776;
    flex-shrink: 0;
  }

  .hl-summary-card {
    background: #f6f3f1;
    border: 1px solid #cecac8;
    border-radius: 14px;
    padding: 9px 10px;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .hl-progress-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    font-size: 10.5px;
    font-weight: 500;
    color: #242424;
  }

  .hl-progress-track {
    height: 6px;
    border-radius: 9999px;
    background: #e4dfdc;
    overflow: hidden;
  }

  .hl-progress-fill {
    height: 100%;
    border-radius: 9999px;
    background: #34c77b;
    transition: width 0.2s cubic-bezier(0.22, 1, 0.36, 1);
  }

  .hl-metric-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 6px;
  }

  .hl-metric-pill {
    border: 1px solid #cecac8;
    border-radius: 10px;
    padding: 5px 8px;
    background: #ffffff;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    font-size: 10px;
  }

  .hl-metric-label {
    color: #4e4d4d;
  }

  .hl-metric-val {
    font-weight: 600;
    color: #242424;
  }

  .hl-metric-pill-green {
    border-color: rgba(52, 199, 123, 0.55);
    background: rgba(167, 252, 205, 0.25);
  }

  .hl-metric-pill-amber {
    border-color: rgba(245, 179, 36, 0.65);
    background: rgba(236, 218, 152, 0.35);
  }

  .hl-metric-pill-blue {
    border-color: rgba(43, 89, 209, 0.4);
    background: rgba(207, 218, 245, 0.35);
  }

  .hl-type-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 6px;
  }

  .hl-type-cell {
    border: 1px solid #cecac8;
    border-radius: 10px;
    padding: 5px 8px;
    background: #f6f3f1;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    font-size: 10px;
    color: #4e4d4d;
  }

  .hl-type-count {
    font-weight: 600;
    color: #242424;
  }

  .hl-field-row-interactive {
    cursor: pointer;
    transition: border-color 0.14s ease, background-color 0.14s ease;
  }

  .hl-field-row-interactive:hover {
    border-color: #2b59d1;
    background: rgba(207, 218, 245, 0.25);
  }

  .hl-focus-hint {
    font-size: 9.5px;
    color: #2b59d1;
  }

  .hl-section-head-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    margin-bottom: 4px;
  }

  .hl-section-head-row .hl-drawer-section-label {
    margin-bottom: 0;
  }

  .hl-accept-all-btn {
    appearance: none;
    border: 1px solid #2b59d1;
    background: #2b59d1;
    color: #ffffff;
    border-radius: 9999px;
    padding: 3px 9px;
    font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    font-size: 9.5px;
    font-weight: 500;
    text-transform: uppercase;
    cursor: pointer;
    flex-shrink: 0;
  }

  .hl-accept-all-btn:hover {
    background: #2149b3;
    border-color: #2149b3;
  }

  .hl-suggestion-box {
    margin-top: 4px;
    padding: 6px 8px;
    border-radius: 10px;
    background: rgba(207, 218, 245, 0.45);
    border: 1px dashed rgba(43, 89, 209, 0.55);
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .hl-suggestion-preview {
    font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    font-size: 10.5px;
    color: #242424;
    line-height: 1.4;
    word-break: break-word;
    white-space: pre-wrap;
  }

  .hl-suggestion-actions {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }

  .hl-accept-inline-btn {
    appearance: none;
    border: 1px solid #2b59d1;
    background: #2b59d1;
    color: #ffffff;
    border-radius: 9999px;
    padding: 3px 10px;
    font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    font-size: 9.5px;
    font-weight: 500;
    text-transform: uppercase;
    cursor: pointer;
  }

  .hl-accept-inline-btn:hover {
    background: #2149b3;
    border-color: #2149b3;
  }
`;

const savedStyles = new Map();
const activePills = new Set();
const activeTabListeners = new Set();
const ghostEntries = new Map();

let activeGhostEl = null;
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
  if (!el || savedStyles.has(el)) {
    return;
  }
  savedStyles.set(el, {
    outline: el.style.outline,
    outlineOffset: el.style.outlineOffset,
    boxShadow: el.style.boxShadow,
    backgroundColor: el.style.backgroundColor,
    color: el.style.color,
  });
}

function applySoftGreenStyle(el) {
  if (!el) return;
  rememberOriginalStyles(el);
  el.style.outline = '1.5px solid #34C77B';
  el.style.outlineOffset = '0px';
  el.style.boxShadow = '0 0 0 2px rgba(52, 199, 123, 0.14)';
}

function applyGhostStyle(el) {
  if (!el) return;
  rememberOriginalStyles(el);
  el.style.outline = '1.5px dashed #2B59D1';
  el.style.outlineOffset = '0px';
  el.style.boxShadow = '0 0 0 2px rgba(43, 89, 209, 0.12)';
}

function applyAmberStyle(el) {
  if (!el) return;
  rememberOriginalStyles(el);
  el.style.outline = '1.5px solid rgba(245, 179, 36, 0.85)';
  el.style.outlineOffset = '0px';
  el.style.boxShadow = '0 0 0 2px rgba(245, 179, 36, 0.12)';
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
  const ghostEntry = ghostEntries.get(el);
  if (ghostEntry) {
    ghostEntry.cleanup();
    ghostEntries.delete(el);
  }
  if (activeGhostEl === el) {
    activeGhostEl = null;
  }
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

export function clearElementHighlight(el) {
  if (!el) return;
  removeOverlayForElement(el);
  const original = savedStyles.get(el);
  if (original) {
    if (el.isConnected) {
      el.style.outline = original.outline;
      el.style.outlineOffset = original.outlineOffset;
      el.style.boxShadow = original.boxShadow;
      el.style.backgroundColor = original.backgroundColor;
      el.style.color = original.color;
    }
    savedStyles.delete(el);
  }
}

export function markElementAutoFilled(el) {
  if (!el) return;
  removeOverlayForElement(el);
  applySoftGreenStyle(el);
}

export function markFileAttached(el) {
  markElementAutoFilled(el);
}

export function markElementAmber(el) {
  if (!el) return;
  removeOverlayForElement(el);
  applyAmberStyle(el);
}

export function markElementProtected(el) {
  if (!el) return;
  clearElementHighlight(el);
}

export function clearConfidenceUi() {
  for (const [, entry] of ghostEntries.entries()) {
    entry.cleanup();
  }
  ghostEntries.clear();
  activeGhostEl = null;

  for (const [el, original] of savedStyles.entries()) {
    if (el.isConnected) {
      el.style.outline = original.outline;
      el.style.outlineOffset = original.outlineOffset;
      el.style.boxShadow = original.boxShadow;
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
      ? `Conflict: "${proposedValue}" · Tab to accept`
      : `Suggested: "${proposedValue}" · Tab to accept`;

    const acceptBtn = document.createElement('button');
    acceptBtn.type = 'button';
    acceptBtn.className = 'hl-pill-accept';
    acceptBtn.textContent = 'Accept';

    pill.appendChild(labelSpan);
    pill.appendChild(acceptBtn);

    let pillRecord = null;
    let accepted = false;
    let isElHovered = false;
    let isPillHovered = false;
    let hideTimer = null;

    const showGhostPill = () => {
      if (accepted || !el.isConnected) {
        return;
      }
      if (hideTimer !== null) {
        window.clearTimeout(hideTimer);
        hideTimer = null;
      }
      if (activeGhostEl && activeGhostEl !== el) {
        ghostEntries.get(activeGhostEl)?.hideNow?.();
      }
      activeGhostEl = el;
      if (!pillRecord) {
        pillRecord = mountFloatingPill(el, pill);
      } else {
        positionPill(pillRecord);
      }
    };

    const hideGhostPillNow = () => {
      if (hideTimer !== null) {
        window.clearTimeout(hideTimer);
        hideTimer = null;
      }
      if (pillRecord) {
        removeFloatingPill(pillRecord);
        pillRecord = null;
      }
      if (activeGhostEl === el) {
        activeGhostEl = null;
      }
    };

    const scheduleHideGhostPill = () => {
      if (hideTimer !== null) {
        window.clearTimeout(hideTimer);
      }
      hideTimer = window.setTimeout(() => {
        hideTimer = null;
        if (
          !isElHovered &&
          !isPillHovered &&
          document.activeElement !== el
        ) {
          hideGhostPillNow();
        }
      }, 90);
    };

    const handleTabKey = (event) => {
      if (event.key === 'Tab' && !event.shiftKey) {
        event.preventDefault();
        acceptSuggestion();
      }
    };

    const handleFocus = () => {
      showGhostPill();
    };
    const handleBlur = () => {
      scheduleHideGhostPill();
    };
    const handleElMouseEnter = () => {
      isElHovered = true;
      showGhostPill();
    };
    const handleElMouseLeave = () => {
      isElHovered = false;
      scheduleHideGhostPill();
    };
    const handlePillMouseEnter = () => {
      isPillHovered = true;
      if (hideTimer !== null) {
        window.clearTimeout(hideTimer);
        hideTimer = null;
      }
    };
    const handlePillMouseLeave = () => {
      isPillHovered = false;
      scheduleHideGhostPill();
    };
    const handlePillMouseDown = (event) => {
      event.preventDefault();
    };

    const cleanup = () => {
      if (hideTimer !== null) {
        window.clearTimeout(hideTimer);
        hideTimer = null;
      }
      el.removeEventListener('keydown', handleTabKey);
      el.removeEventListener('focus', handleFocus);
      el.removeEventListener('blur', handleBlur);
      el.removeEventListener('mouseenter', handleElMouseEnter);
      el.removeEventListener('mouseleave', handleElMouseLeave);
      pill.removeEventListener('mouseenter', handlePillMouseEnter);
      pill.removeEventListener('mouseleave', handlePillMouseLeave);
      pill.removeEventListener('mousedown', handlePillMouseDown);
      if (pillRecord) {
        removeFloatingPill(pillRecord);
        pillRecord = null;
      }
    };

    const acceptSuggestion = () => {
      if (accepted) {
        return;
      }
      accepted = true;

      cleanup();
      ghostEntries.delete(el);
      if (activeGhostEl === el) {
        activeGhostEl = null;
      }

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
    el.addEventListener('focus', handleFocus);
    el.addEventListener('blur', handleBlur);
    el.addEventListener('mouseenter', handleElMouseEnter);
    el.addEventListener('mouseleave', handleElMouseLeave);
    pill.addEventListener('mouseenter', handlePillMouseEnter);
    pill.addEventListener('mouseleave', handlePillMouseLeave);
    pill.addEventListener('mousedown', handlePillMouseDown);

    ghostEntries.set(el, {
      fieldUid: item.field_uid,
      proposedValue,
      show: showGhostPill,
      hideNow: hideGhostPillNow,
      accept: acceptSuggestion,
      cleanup,
    });

    if (document.activeElement === el) {
      showGhostPill();
    }

    return 'GHOST_TEXT';
  }

  // Case 3: Low confidence (< 0.50) or explicit NEEDS_USER_INPUT
  if (action === 'NEEDS_USER_INPUT' || item.confidence_score < 0.5) {
    markElementAmber(el);
    return 'NEEDS_USER_INPUT';
  }

  return 'SKIPPED';
}

export function acceptGhostSuggestionByFieldUid(fieldUid) {
  if (!fieldUid) {
    return false;
  }
  const el = queryDeepByFieldUid(fieldUid);
  if (el && ghostEntries.has(el)) {
    ghostEntries.get(el)?.accept?.();
    return true;
  }
  for (const [, entry] of ghostEntries.entries()) {
    if (entry.fieldUid === fieldUid) {
      entry.accept?.();
      return true;
    }
  }
  return false;
}

export function acceptAllGhostSuggestions() {
  const entries = Array.from(ghostEntries.values());
  let acceptedCount = 0;
  for (const entry of entries) {
    if (typeof entry.accept === 'function') {
      entry.accept();
      acceptedCount += 1;
    }
  }
  return acceptedCount;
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

export function classifyFieldBucket(fieldType) {
  const normalized = String(fieldType || 'text').toLowerCase();
  if (normalized === 'select' || normalized === 'combobox') {
    return 'dropdowns';
  }
  if (normalized === 'textarea') {
    return 'paragraphs';
  }
  if (
    normalized === 'radio' ||
    normalized === 'checkbox' ||
    normalized === 'file'
  ) {
    return 'choicesFiles';
  }
  return 'shortText';
}

export function computeFormScanMetrics(
  fields = [],
  reviewItems = [],
  extraProtectedCount = 0,
) {
  const breakdown = {
    shortText: 0,
    dropdowns: 0,
    paragraphs: 0,
    choicesFiles: 0,
  };

  for (const field of Array.isArray(fields) ? fields : []) {
    const bucket = classifyFieldBucket(field?.field_type);
    breakdown[bucket] += 1;
  }

  let filled = 0;
  let suggestions = 0;
  let needsInput = 0;
  let protectedInItems = 0;

  for (const item of Array.isArray(reviewItems) ? reviewItems : []) {
    if (item?.status === 'Filled') {
      filled += 1;
    } else if (item?.status === 'Protected' || item?.status === 'Blocked') {
      protectedInItems += 1;
    } else if (
      item?.status === 'Review / Ghost' ||
      item?.status === 'Conflict'
    ) {
      suggestions += 1;
    } else {
      needsInput += 1;
    }
  }

  const protectedSkipped =
    protectedInItems + Math.max(0, Number(extraProtectedCount) || 0);
  const remaining = needsInput + suggestions;
  const totalActionable = filled + remaining;

  return {
    breakdown,
    progress: {
      filled,
      suggestions,
      needsInput,
      remaining,
      protectedSkipped,
      totalActionable,
    },
    totalDetected: (Array.isArray(fields) ? fields.length : 0) + Math.max(0, Number(extraProtectedCount) || 0),
  };
}

function getStatusBadgeMeta(status) {
  switch (status) {
    case 'Filled':
      return { text: 'Filled', className: 'hl-status-badge hl-status-filled' };
    case 'Review / Ghost':
      return {
        text: 'Suggestion',
        className: 'hl-status-badge hl-status-ghost',
      };
    case 'Conflict':
      return {
        text: 'Conflict',
        className: 'hl-status-badge hl-status-conflict',
      };
    case 'Protected':
    case 'Blocked':
      return {
        text: 'Protected',
        className: 'hl-status-badge hl-status-blocked',
      };
    default:
      return {
        text: 'Needs Input',
        className: 'hl-status-badge hl-status-missing',
      };
  }
}

function createFieldRowNode(item, callbacks, isInteractive) {
  const row = document.createElement('div');
  row.className = isInteractive
    ? 'hl-field-row hl-field-row-interactive'
    : 'hl-field-row';

  if (isInteractive && item.field_uid) {
    row.setAttribute('role', 'button');
    row.tabIndex = 0;
    const triggerFocus = () => {
      callbacks.onFocusField?.(item.field_uid);
    };
    row.addEventListener('click', triggerFocus);
    row.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        triggerFocus();
      }
    });
  }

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

  if (item.status === 'Review / Ghost' && item.proposed_value) {
    const suggestionBox = document.createElement('div');
    suggestionBox.className = 'hl-suggestion-box';

    const previewEl = document.createElement('div');
    previewEl.className = 'hl-suggestion-preview';
    previewEl.textContent = item.proposed_value;

    const actionsRow = document.createElement('div');
    actionsRow.className = 'hl-suggestion-actions';

    const hintEl = document.createElement('span');
    hintEl.className = 'hl-focus-hint';
    hintEl.textContent = 'Focus field or accept ->';

    const acceptBtn = document.createElement('button');
    acceptBtn.type = 'button';
    acceptBtn.className = 'hl-accept-inline-btn';
    acceptBtn.textContent = 'Accept';
    acceptBtn.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      callbacks.onAcceptSuggestion?.(item.field_uid, item.proposed_value);
    });

    actionsRow.appendChild(hintEl);
    actionsRow.appendChild(acceptBtn);

    suggestionBox.appendChild(previewEl);
    suggestionBox.appendChild(actionsRow);
    row.appendChild(suggestionBox);
  } else {
    const valueEl = document.createElement('div');
    if (item.proposed_value) {
      valueEl.className = 'hl-field-value';
      valueEl.textContent = item.proposed_value;
    } else if (item.status === 'Protected' || item.status === 'Blocked') {
      valueEl.className = 'hl-field-value-empty';
      valueEl.textContent = 'Protected — skipped by Guardrail #4';
    } else {
      valueEl.className = 'hl-field-value-empty';
      valueEl.textContent = isInteractive
        ? 'Click to focus and fill'
        : 'Left blank';
    }
    row.appendChild(valueEl);

    if (isInteractive) {
      const hintEl = document.createElement('span');
      hintEl.className = 'hl-focus-hint';
      hintEl.textContent = 'Jump to field ->';
      row.appendChild(hintEl);
    }
  }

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
      altBtn.addEventListener('click', (event) => {
        event.stopPropagation();
        callbacks.onResolveConflict?.(item.field_uid, alt);
      });
      optionsWrap.appendChild(altBtn);
    }

    conflictBox.appendChild(optionsWrap);
    row.appendChild(conflictBox);
  }

  return row;
}

/**
 * Renders the Form Scan, Live Progress & Source Review Drawer inside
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
  const scanMetrics = state.scanMetrics || null;

  // 1. Header
  const header = document.createElement('div');
  header.className = 'hl-drawer-header';

  const titleWrap = document.createElement('div');
  titleWrap.className = 'hl-drawer-title-wrap';

  const titleEl = document.createElement('span');
  titleEl.className = 'hl-drawer-title';
  titleEl.textContent = 'Form Scan & Review';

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

  // 2B-2. Form Scan Breakdown & Live Progress Overview
  if (scanMetrics) {
    const { breakdown, progress } = scanMetrics;
    const summaryWrap = document.createElement('div');
    const summaryHeading = document.createElement('div');
    summaryHeading.className = 'hl-drawer-section-label';
    summaryHeading.textContent = 'Form Scan & Live Progress';
    summaryWrap.appendChild(summaryHeading);

    const summaryCard = document.createElement('div');
    summaryCard.className = 'hl-summary-card';

    const pct =
      progress.totalActionable > 0
        ? Math.round((progress.filled / progress.totalActionable) * 100)
        : 0;

    const progressHead = document.createElement('div');
    progressHead.className = 'hl-progress-head';
    const progressTitle = document.createElement('span');
    progressTitle.textContent = `Completion (${pct}%)`;
    const progressRatio = document.createElement('span');
    progressRatio.textContent = `${progress.filled}/${progress.totalActionable}`;
    progressHead.appendChild(progressTitle);
    progressHead.appendChild(progressRatio);
    summaryCard.appendChild(progressHead);

    const track = document.createElement('div');
    track.className = 'hl-progress-track';
    const fill = document.createElement('div');
    fill.className = 'hl-progress-fill';
    fill.style.width = `${pct}%`;
    track.appendChild(fill);
    summaryCard.appendChild(track);

    const metricGrid = document.createElement('div');
    metricGrid.className = 'hl-metric-grid';
    const progressEntries = [
      ['Filled', progress.filled, 'hl-metric-pill hl-metric-pill-green'],
      ['Suggestions', progress.suggestions || 0, 'hl-metric-pill hl-metric-pill-blue'],
      ['Remaining', progress.remaining, 'hl-metric-pill hl-metric-pill-amber'],
      ['Protected', progress.protectedSkipped, 'hl-metric-pill'],
    ];
    for (const [label, value, cls] of progressEntries) {
      const pill = document.createElement('div');
      pill.className = cls;
      const lbl = document.createElement('span');
      lbl.className = 'hl-metric-label';
      lbl.textContent = label;
      const val = document.createElement('span');
      val.className = 'hl-metric-val';
      val.textContent = String(value);
      pill.appendChild(lbl);
      pill.appendChild(val);
      metricGrid.appendChild(pill);
    }
    summaryCard.appendChild(metricGrid);

    const typeHeading = document.createElement('div');
    typeHeading.className = 'hl-drawer-section-label';
    typeHeading.style.marginBottom = '0';
    typeHeading.textContent = 'Field Breakdown by Type';
    summaryCard.appendChild(typeHeading);

    const typeGrid = document.createElement('div');
    typeGrid.className = 'hl-type-grid';
    const typeEntries = [
      ['Short Text', breakdown.shortText],
      ['Dropdowns', breakdown.dropdowns],
      ['Paragraphs', breakdown.paragraphs],
      ['Choices / Files', breakdown.choicesFiles],
    ];
    for (const [label, count] of typeEntries) {
      const cell = document.createElement('div');
      cell.className = 'hl-type-cell';
      const lbl = document.createElement('span');
      lbl.textContent = label;
      const val = document.createElement('span');
      val.className = 'hl-type-count';
      val.textContent = String(count);
      cell.appendChild(lbl);
      cell.appendChild(val);
      typeGrid.appendChild(cell);
    }
    summaryCard.appendChild(typeGrid);

    summaryWrap.appendChild(summaryCard);
    body.appendChild(summaryWrap);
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

  // 2D. Remaining / Unresolved & Ghost Suggestions (clickable to scroll & focus)
  const ghostSuggestionItems = reviewItems.filter(
    (item) => item.status === 'Review / Ghost' && Boolean(item.proposed_value),
  );
  const remainingItems = reviewItems.filter(
    (item) =>
      item.status === 'Missing' ||
      item.status === 'Review / Ghost' ||
      item.status === 'Conflict',
  );
  const completedOrProtectedItems = reviewItems.filter(
    (item) =>
      item.status === 'Filled' ||
      item.status === 'Protected' ||
      item.status === 'Blocked',
  );

  if (remainingItems.length > 0) {
    const remWrap = document.createElement('div');
    const remHeadRow = document.createElement('div');
    remHeadRow.className = 'hl-section-head-row';

    const remHeading = document.createElement('div');
    remHeading.className = 'hl-drawer-section-label';
    remHeading.textContent =
      ghostSuggestionItems.length > 0
        ? `Suggestions & Remaining (${remainingItems.length})`
        : `Remaining (${remainingItems.length}) · Click to Focus`;
    remHeadRow.appendChild(remHeading);

    if (ghostSuggestionItems.length > 0) {
      const acceptAllBtn = document.createElement('button');
      acceptAllBtn.type = 'button';
      acceptAllBtn.className = 'hl-accept-all-btn';
      acceptAllBtn.textContent = 'Accept All Suggestions';
      acceptAllBtn.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        callbacks.onAcceptAllSuggestions?.();
      });
      remHeadRow.appendChild(acceptAllBtn);
    }

    remWrap.appendChild(remHeadRow);

    const orderedRemaining = [
      ...remainingItems.filter((item) => item.status === 'Review / Ghost'),
      ...remainingItems.filter((item) => item.status === 'Conflict'),
      ...remainingItems.filter((item) => item.status === 'Missing'),
    ];

    const remList = document.createElement('div');
    remList.className = 'hl-drawer-list';
    for (const item of orderedRemaining) {
      remList.appendChild(createFieldRowNode(item, callbacks, true));
    }
    remWrap.appendChild(remList);
    body.appendChild(remWrap);
  }

  // 2E. Completed & Protected Fields List
  const fieldsWrap = document.createElement('div');
  const fieldsHeading = document.createElement('div');
  fieldsHeading.className = 'hl-drawer-section-label';
  fieldsHeading.textContent =
    reviewItems.length > 0
      ? `Completed & Protected (${completedOrProtectedItems.length})`
      : 'Inspected Fields (0)';
  fieldsWrap.appendChild(fieldsHeading);

  if (reviewItems.length === 0) {
    const emptyFields = document.createElement('div');
    emptyFields.className = 'hl-field-row';
    const emptyText = document.createElement('span');
    emptyText.className = 'hl-field-value-empty';
    emptyText.textContent =
      pageGuard.status === 'blocked'
        ? 'Autofill paused on this restricted page.'
        : 'Click Scan or Auto-Fill to analyze form fields and track progress.';
    emptyFields.appendChild(emptyText);
    fieldsWrap.appendChild(emptyFields);
  } else if (completedOrProtectedItems.length === 0) {
    const emptyCompleted = document.createElement('div');
    emptyCompleted.className = 'hl-field-row';
    const emptyText = document.createElement('span');
    emptyText.className = 'hl-field-value-empty';
    emptyText.textContent = 'No completed fields yet.';
    emptyCompleted.appendChild(emptyText);
    fieldsWrap.appendChild(emptyCompleted);
  } else {
    const listEl = document.createElement('div');
    listEl.className = 'hl-drawer-list';
    for (const item of completedOrProtectedItems) {
      listEl.appendChild(createFieldRowNode(item, callbacks, false));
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
