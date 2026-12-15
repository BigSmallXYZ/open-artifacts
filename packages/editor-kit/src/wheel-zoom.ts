/**
 * "Scroll to zoom": a choice kept in this browser and shared by the design
 * canvas, the whiteboard and the slides Canvas view. Off (the default), the
 * wheel pans and ⌘/Ctrl + wheel zooms. On, the wheel zooms at the pointer
 * without a modifier key, and panning is a drag with the right or middle
 * button or with Space held. It is meant for a mouse: while it is on, a
 * trackpad's two-finger scroll zooms too. A pinch zooms either way.
 */

const KEY = 'open-artifacts-canvas-wheel-zoom';

const listeners = new Set<() => void>();

/** Whether a plain wheel zooms. */
export function wheelZooms(): boolean {
  try {
    return typeof localStorage !== 'undefined' && localStorage.getItem(KEY) === '1';
  } catch {
    return false;
  }
}

/** Turns "Scroll to zoom" on or off for this browser. */
export function setWheelZooms(on: boolean): void {
  try {
    if (on) localStorage.setItem(KEY, '1');
    else localStorage.removeItem(KEY);
  } catch {
    /* storage may be unavailable */
  }
  for (const listener of [...listeners]) listener();
}

/** Calls `listener` when the choice changes here or in another tab. */
export function onWheelZoomsChange(listener: () => void): () => void {
  listeners.add(listener);
  const storage = (event: StorageEvent): void => {
    if (event.key === KEY || event.key === null) listener();
  };
  if (typeof window !== 'undefined') window.addEventListener('storage', storage);
  return () => {
    listeners.delete(listener);
    if (typeof window !== 'undefined') window.removeEventListener('storage', storage);
  };
}

type SafariGesture = Event & { clientX: number; clientY: number; scale: number };
type Pinch = WheelEvent | SafariGesture;

/** A trackpad pinch is a modified wheel, or Safari's gesture events. Ordinary scrolls belong to the control. */
function listenForPinch(element: HTMLElement, take: (event: Pinch) => void, signal: AbortSignal): void {
  const options = { passive: false, signal };
  element.addEventListener('wheel', event => {
    if (event.cancelable && (event.ctrlKey || event.metaKey)) take(event);
  }, options);
  for (const type of ['gesturestart', 'gesturechange', 'gestureend']) {
    element.addEventListener(type, event => take(event as SafariGesture), options);
  }
}

const TOOLBAR_PINCH = 'oa-toolbar-pinch';

/** The comments layer keeps wheels inside its shadow root. Offer only a pinch to the surrounding canvas.
 * Cancelling the inner event also cancels the original wheel (collab/cds/shield.ts). */
export function passToolbarPinches(bar: HTMLElement): () => void {
  const controller = new AbortController();
  listenForPinch(bar, event => {
    if (!event.composed && !event.defaultPrevented) {
      bar.dispatchEvent(new CustomEvent(TOOLBAR_PINCH, { bubbles: true, composed: true, detail: event }));
    }
  }, controller.signal);
  return () => controller.abort();
}

/** Listen on the common parent of a canvas and its floating tools, after the controls and canvas have had first use. */
export function watchCanvasPinches(area: HTMLElement, surface: HTMLElement, handlers: {
  enabled(target: EventTarget | null): boolean;
  wheel(event: WheelEvent): void;
  gesture(event: SafariGesture): void;
}): () => void {
  const controller = new AbortController();
  const take = (event: Pinch, target = event.target) => {
    if (event.defaultPrevented || !handlers.enabled(target)) return;
    if (surface.closest('[inert]') || surface.checkVisibility?.() === false) return;
    const { clientX: x, clientY: y } = event;
    const rect = surface.getBoundingClientRect();
    if (!(x >= rect.left && x < rect.right && y >= rect.top && y < rect.bottom)) return;
    event.preventDefault();
    if (event instanceof WheelEvent) handlers.wheel(event);
    else handlers.gesture(event);
  };
  listenForPinch(area, take, controller.signal);
  area.addEventListener(TOOLBAR_PINCH, event => {
    const inner = (event as CustomEvent<Pinch>).detail;
    if (inner instanceof Event) take(inner, event.target);
  }, { signal: controller.signal });
  return () => controller.abort();
}
