/**
 * Multi-object resize logic and eligibility checks for the properties panel
 * and stage selection overlay.
 */

import {
  isLocked,
  isPinned,
  nodeAt,
  parentAt,
  pathKey,
  pinnedRectOf,
  setNodeRect,
  type NodePath,
  type Rect,
  type Slide,
  type SlideNode,
} from '@openartifactsai/slides-core';
import { uiText } from '../i18n/locale.ts';

export type MultiResizeCheck =
  | { ok: true; bounds: Rect; items: Array<{ path: NodePath; rect: Rect }> }
  | { ok: false; reason: string };

/**
 * Checks whether `paths` on `slide` can be resized together as one group box.
 * Returns the combined bounding box or a user-facing refusal reason.
 */
export function checkMultiResize(
  slide: Slide,
  paths: readonly NodePath[],
  measured?: ReadonlyMap<string, Rect>,
): MultiResizeCheck {
  if (paths.length < 2) return { ok: false, reason: uiText('These objects can\u2019t be resized together.') };
  const items: Array<{ path: NodePath; rect: Rect }> = [];
  let insideGroup = false;
  let inFlow = false;
  let anyInFlowPinned = false;

  for (const path of paths) {
    const node: SlideNode | undefined = nodeAt(slide, path);
    if (!node || isLocked(slide, path)) return { ok: false, reason: uiText('These objects can\u2019t be resized together.') };
    if (path.length > 1) {
      const parent = parentAt(slide, path);
      if (parent?.kind === 'box' && parent.group) {
        insideGroup = true;
      } else if (!isPinned(node)) {
        inFlow = true;
      } else {
        anyInFlowPinned = true;
      }
    } else if (!isPinned(node)) {
      inFlow = true;
    }
    const rect = pinnedRectOf(node) ?? measured?.get(pathKey(path)) ?? null;
    if (rect) items.push({ path, rect });
  }

  if (insideGroup) {
    return {
      ok: false,
      reason: uiText('Objects inside a group can\u2019t be resized together yet. Resize them one at a time, or resize the group.'),
    };
  }
  if (inFlow) {
    return {
      ok: false,
      reason: anyInFlowPinned
        ? uiText('These can\u2019t be resized together in their row, column, or grid. Drag them out first.')
        : uiText('These can\u2019t be resized together in their row, column, or grid. Resize them one at a time, or drag them out first.'),
    };
  }
  if (items.length !== paths.length) {
    return { ok: false, reason: uiText('These objects can\u2019t be resized together.') };
  }

  const minX = Math.min(...items.map((i) => i.rect.x));
  const minY = Math.min(...items.map((i) => i.rect.y));
  const maxX = Math.max(...items.map((i) => i.rect.x + i.rect.w));
  const maxY = Math.max(...items.map((i) => i.rect.y + i.rect.h));
  return {
    ok: true,
    bounds: { x: minX, y: minY, w: Math.max(1, maxX - minX), h: Math.max(1, maxY - minY) },
    items,
  };
}

/** Scales every item proportionally from `from` to `to` and returns the updated slide. */
export function resizeMultipleNodes(slide: Slide, items: ReadonlyArray<{ path: NodePath; rect: Rect }>, from: Rect, to: Rect): Slide {
  const sx = to.w / Math.max(1, from.w);
  const sy = to.h / Math.max(1, from.h);
  let next = slide;
  for (const item of items) {
    const x = Math.round(to.x + (item.rect.x - from.x) * sx);
    const y = Math.round(to.y + (item.rect.y - from.y) * sy);
    const w = Math.max(1, Math.round(item.rect.w * sx));
    const h = Math.max(1, Math.round(item.rect.h * sy));
    next = setNodeRect(next, item.path, { x, y, w, h });
  }
  return next;
}

/** True when a node defaults to locked aspect ratio (images and circles/ellipses). */
export function defaultKeepRatio(node: SlideNode): boolean {
  if (node.keepRatio !== undefined) return node.keepRatio;
  if (node.kind === 'image') return true;
  if (node.kind === 'shape' && node.shape === 'ellipse') return true;
  return false;
}
