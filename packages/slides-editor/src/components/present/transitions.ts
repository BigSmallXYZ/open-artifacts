/**
 * Slide transitions while presenting, with the Web Animations API.
 *
 * Supports the 3 classic transitions (`fade`, `push`, `magic`) plus all 12
 * styled transitions (`cover`, `uncover`, `wipe`, `cube`, `split`, `box`,
 * `diamond`, `circle`, `clock`, `blinds`, `zoom`, `black`) with optional
 * direction (`from`), `inward`, and custom duration (`ms`).
 */

import {
  SLIDE_HEIGHT,
  SLIDE_WIDTH,
  STYLED_TRANSITIONS,
  TRANSITIONS,
  type Slide,
  type StyledTransition,
  type Transition,
  type TransitionDetails,
} from '@openartifactsai/slides-core';
import { TRANSITION_MS } from '../../services/present.ts';

const EASE = 'cubic-bezier(0.33, 0.01, 0.2, 1)';

/** True when the person asked the system for less motion. */
export function prefersReducedMotion(): boolean {
  return typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export type TransitionSpec =
  | { kind: Transition }
  | { kind: StyledTransition; details: TransitionDetails };

/** The transition to play between two slides of the show (none: a cut). */
export function transitionBetween(from: Slide, to: Slide, direction: 1 | -1): TransitionSpec | null {
  const source = direction > 0 ? from : to;
  if (source.transitionStyle?.as && (STYLED_TRANSITIONS as readonly string[]).includes(source.transitionStyle.as)) {
    return { kind: source.transitionStyle.as, details: source.transitionStyle };
  }
  const kind = source.transition;
  return kind && (TRANSITIONS as readonly string[]).includes(kind) ? { kind } : null;
}

/** One layer of the show: the slide's root element (at canvas dimensions, CSS-scaled). */
export interface TransitionLayer {
  slide: Slide;
  root: HTMLElement;
}

function framesById(layer: TransitionLayer): Map<string, HTMLElement> {
  const out = new Map<string, HTMLElement>();
  layer.slide.children.forEach((child, i) => {
    if (!child.id) return;
    const el = layer.root.querySelector<HTMLElement>(`[data-open-artifacts-path="${i}"]`);
    if (el) out.set(child.id, el);
  });
  return out;
}

const center = (r: DOMRect): { x: number; y: number } => ({ x: r.left + r.width / 2, y: r.top + r.height / 2 });

/**
 * Runs a transition from `from` to `to` (both mounted, `to` above).
 * Resolves when it is over; the returned `finish` jumps to the end.
 */
export function runTransition(
  spec: TransitionSpec,
  from: TransitionLayer,
  to: TransitionLayer,
  direction: 1 | -1,
  scale: number,
): { done: Promise<void>; finish: () => void } {
  const animations: Animation[] = [];
  const ms =
    'details' in spec
      ? (spec.details.ms ?? 520)
      : TRANSITION_MS[spec.kind];
  const side = 'details' in spec ? spec.details.from : undefined;

  if (spec.kind === 'push') {
    animations.push(
      from.root.animate([{ transform: 'translateX(0)' }, { transform: `translateX(${-direction * SLIDE_WIDTH}px)` }], {
        duration: ms,
        easing: EASE,
        fill: 'forwards',
      }),
      to.root.animate([{ transform: `translateX(${direction * SLIDE_WIDTH}px)` }, { transform: 'translateX(0)' }], {
        duration: ms,
        easing: EASE,
      }),
    );
  } else if (spec.kind === 'magic') {
    const olds = framesById(from);
    for (const [id, el] of framesById(to)) {
      const old = olds.get(id);
      if (!old) continue;
      const a = old.getBoundingClientRect();
      const b = el.getBoundingClientRect();
      if (!a.width || !a.height || !b.width || !b.height) continue;
      const ca = center(a);
      const cb = center(b);
      const dx = (ca.x - cb.x) / scale;
      const dy = (ca.y - cb.y) / scale;
      const sx = a.width / b.width;
      const sy = a.height / b.height;
      animations.push(
        el.animate(
          [
            { translate: `${dx}px ${dy}px`, scale: `${sx} ${sy}` },
            { translate: '0px 0px', scale: '1 1' },
          ],
          { duration: ms, easing: EASE },
        ),
        old.animate(
          [
            { translate: '0px 0px', scale: '1 1' },
            { translate: `${-dx}px ${-dy}px`, scale: `${1 / sx} ${1 / sy}` },
          ],
          { duration: ms, easing: EASE, fill: 'forwards' },
        ),
      );
    }
    animations.push(to.root.animate([{ opacity: 0 }, { opacity: 1 }], { duration: ms, easing: 'ease' }));
  } else if (spec.kind === 'cover') {
    const dx = side === 'left' ? -SLIDE_WIDTH : side === 'top' || side === 'bottom' ? 0 : direction * SLIDE_WIDTH;
    const dy = side === 'top' ? -SLIDE_HEIGHT : side === 'bottom' ? SLIDE_HEIGHT : 0;
    animations.push(
      to.root.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'translate(0, 0)' }], {
        duration: ms,
        easing: EASE,
      }),
    );
  } else if (spec.kind === 'uncover') {
    const dx = side === 'left' ? SLIDE_WIDTH : side === 'top' || side === 'bottom' ? 0 : -direction * SLIDE_WIDTH;
    const dy = side === 'top' ? SLIDE_HEIGHT : side === 'bottom' ? -SLIDE_HEIGHT : 0;
    animations.push(
      from.root.animate([{ transform: 'translate(0, 0)', zIndex: 2 }, { transform: `translate(${dx}px, ${dy}px)`, zIndex: 2 }], {
        duration: ms,
        easing: EASE,
        fill: 'forwards',
      }),
    );
  } else if (spec.kind === 'wipe') {
    const startClip =
      side === 'right'
        ? 'inset(0 0 0 100%)'
        : side === 'top'
          ? 'inset(0 0 100% 0)'
          : side === 'bottom'
            ? 'inset(100% 0 0 0)'
            : 'inset(0 100% 0 0)';
    animations.push(
      to.root.animate([{ clipPath: startClip }, { clipPath: 'inset(0 0 0 0)' }], { duration: ms, easing: EASE }),
    );
  } else if (spec.kind === 'split') {
    const inward = 'details' in spec && spec.details.inward;
    animations.push(
      to.root.animate(
        inward
          ? [{ clipPath: 'inset(0 0 0 0)', opacity: 0 }, { clipPath: 'inset(0 0 0 0)', opacity: 1 }]
          : [{ clipPath: 'inset(0 50% 0 50%)' }, { clipPath: 'inset(0 0 0 0)' }],
        { duration: ms, easing: EASE },
      ),
    );
  } else if (spec.kind === 'box') {
    animations.push(
      to.root.animate([{ clipPath: 'inset(50% 50% 50% 50%)' }, { clipPath: 'inset(0 0 0 0)' }], {
        duration: ms,
        easing: EASE,
      }),
    );
  } else if (spec.kind === 'diamond') {
    animations.push(
      to.root.animate(
        [
          { clipPath: 'polygon(50% 50%, 50% 50%, 50% 50%, 50% 50%)' },
          { clipPath: 'polygon(50% -50%, 150% 50%, 50% 150%, -50% 50%)' },
        ],
        { duration: ms, easing: EASE },
      ),
    );
  } else if (spec.kind === 'circle' || spec.kind === 'clock') {
    animations.push(
      to.root.animate([{ clipPath: 'circle(0% at 50% 50%)' }, { clipPath: 'circle(75% at 50% 50%)' }], {
        duration: ms,
        easing: EASE,
      }),
    );
  } else if (spec.kind === 'blinds') {
    animations.push(
      to.root.animate(
        [
          { opacity: 0, transform: 'scaleY(0.92)' },
          { opacity: 1, transform: 'scaleY(1)' },
        ],
        { duration: ms, easing: EASE },
      ),
    );
  } else if (spec.kind === 'cube') {
    animations.push(
      from.root.animate(
        [
          { transform: 'perspective(1600px) rotateY(0deg)', opacity: 1 },
          { transform: `perspective(1600px) rotateY(${-direction * 75}deg)`, opacity: 0 },
        ],
        { duration: ms, easing: EASE, fill: 'forwards' },
      ),
      to.root.animate(
        [
          { transform: `perspective(1600px) rotateY(${direction * 75}deg)`, opacity: 0 },
          { transform: 'perspective(1600px) rotateY(0deg)', opacity: 1 },
        ],
        { duration: ms, easing: EASE },
      ),
    );
  } else if (spec.kind === 'zoom') {
    animations.push(
      to.root.animate(
        [
          { transform: 'scale(0.86)', opacity: 0 },
          { transform: 'scale(1)', opacity: 1 },
        ],
        { duration: ms, easing: EASE },
      ),
    );
  } else if (spec.kind === 'black') {
    animations.push(
      from.root.animate([{ opacity: 1 }, { opacity: 0, offset: 0.45 }, { opacity: 0 }], {
        duration: ms,
        easing: 'ease',
        fill: 'forwards',
      }),
      to.root.animate([{ opacity: 0 }, { opacity: 0, offset: 0.5 }, { opacity: 1 }], {
        duration: ms,
        easing: 'ease',
      }),
    );
  } else {
    animations.push(to.root.animate([{ opacity: 0 }, { opacity: 1 }], { duration: ms, easing: 'ease' }));
  }

  const finish = (): void => {
    for (const animation of animations) {
      try {
        animation.finish();
      } catch {
        // An animation with fill:forwards and no end time cannot finish; it is cancelled below.
      }
    }
  };
  const done = Promise.all(animations.map((a) => a.finished.catch(() => undefined))).then(() => {
    for (const animation of animations) animation.cancel();
  });
  return { done, finish };
}
