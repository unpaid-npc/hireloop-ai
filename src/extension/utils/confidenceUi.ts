import { setReactSafeInputValue } from './reactSafeFiller';
import type { FieldResolutionItem } from './types';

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
`;

interface SavedElementStyles {
  outline: string;
  outlineOffset: string;
  backgroundColor: string;
  color: string;
}

interface FloatingPillRecord {
  target: HTMLElement;
  pill: HTMLDivElement;
}

interface TabListenerRecord {
  target: HTMLElement;
  handler: (event: KeyboardEvent) => void;
}

const savedStyles = new Map<HTMLElement, SavedElementStyles>();
const activePills = new Set<FloatingPillRecord>();
const activeTabListeners = new Set<TabListenerRecord>();

let overlayLayer: HTMLDivElement | null = null;
let positionListenersBound = false;
let repositionRafId: number | null = null;

function escapeCssValue(value: string): string {
  if (typeof CSS !== 'undefined' && typeof CSS.escape === 'function') {
    return CSS.escape(value);
  }
  return value.replace(/([!"#$%&'()*+,./:;<=>?@[\\\]^`{|}~])/g, '\\$1');
}

function ensureOverlayLayer(): HTMLDivElement | null {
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
function positionPill(record: FloatingPillRecord): void {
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

function repositionAllPills(): void {
  repositionRafId = null;
  for (const record of activePills) {
    positionPill(record);
  }
}

function scheduleReposition(): void {
  if (repositionRafId !== null) {
    return;
  }
  repositionRafId = window.requestAnimationFrame(repositionAllPills);
}

function bindPositionListeners(): void {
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

function unbindPositionListenersIfEmpty(): void {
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

function rememberOriginalStyles(el: HTMLElement): void {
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

function applySoftGreenStyle(el: HTMLElement): void {
  rememberOriginalStyles(el);
  el.style.outline = '2px solid #10B981';
  el.style.outlineOffset = '1px';
  el.style.backgroundColor = '#F0FDF4';
  el.style.color = '#064E3B';
}

function applyGhostStyle(el: HTMLElement): void {
  rememberOriginalStyles(el);
  el.style.outline = '2px dashed #6366F1';
  el.style.outlineOffset = '1px';
}

function applyAmberStyle(el: HTMLElement): void {
  rememberOriginalStyles(el);
  el.style.outline = '2px solid #F59E0B';
  el.style.outlineOffset = '1px';
  el.style.backgroundColor = '#FFFBEB';
}

function mountFloatingPill(
  target: HTMLElement,
  pill: HTMLDivElement,
): FloatingPillRecord | null {
  const layer = ensureOverlayLayer();
  if (!layer) {
    return null;
  }

  layer.appendChild(pill);
  const record: FloatingPillRecord = { target, pill };
  activePills.add(record);
  bindPositionListeners();
  positionPill(record);
  return record;
}

function removeFloatingPill(record: FloatingPillRecord | null): void {
  if (!record) {
    return;
  }
  record.pill.remove();
  activePills.delete(record);
  unbindPositionListenersIfEmpty();
}

export function removeOverlayForElement(el: HTMLElement): void {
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

export function markElementAutoFilled(
  el: HTMLElement,
  badgeText?: string,
): void {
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

export function markFileAttached(el: HTMLElement, fileName: string): void {
  markElementAutoFilled(el, `Attached: ${fileName}`);
}

export function markElementAmber(el: HTMLElement, badgeNote: string): void {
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

export function clearConfidenceUi(): void {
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

export interface ApplyFieldResolutionOptions {
  onGhostAccepted?: () => void;
}

export function applyFieldResolution(
  item: FieldResolutionItem,
  options?: ApplyFieldResolutionOptions,
): 'AUTO_FILL' | 'GHOST_TEXT' | 'NEEDS_USER_INPUT' | 'SKIPPED' {
  const el = document.querySelector<HTMLElement>(
    `[data-hl-uid="${escapeCssValue(item.field_uid)}"]`,
  );

  if (!el) {
    return 'SKIPPED';
  }

  // Case 1: High-confidence Auto-Fill (>= 0.80)
  if (
    item.action === 'AUTO_FILL' &&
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

  // Case 2: Medium-confidence Ghost-Text suggestion (0.50 - 0.79)
  if (
    item.action === 'GHOST_TEXT' &&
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
    labelSpan.textContent = `Suggested: "${proposedValue}" · Press Tab`;

    const acceptBtn = document.createElement('button');
    acceptBtn.type = 'button';
    acceptBtn.className = 'hl-pill-accept';
    acceptBtn.textContent = 'Accept';

    pill.appendChild(labelSpan);
    pill.appendChild(acceptBtn);

    const pillRecord = mountFloatingPill(el, pill);
    let accepted = false;

    const handleTabKey = (event: KeyboardEvent) => {
      if (event.key === 'Tab' && !event.shiftKey) {
        event.preventDefault();
        acceptSuggestion();
      }
    };

    const listenerRecord: TabListenerRecord = {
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
        options?.onGhostAccepted?.();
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
  if (item.action === 'NEEDS_USER_INPUT' || item.confidence_score < 0.5) {
    markElementAmber(el, item.badge_note || 'Manual Input Needed');
    return 'NEEDS_USER_INPUT';
  }

  return 'SKIPPED';
}
