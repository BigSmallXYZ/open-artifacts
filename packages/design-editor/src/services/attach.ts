/**
 * What the canvas's own menu hands to the app that shows the design, where that app holds the chat (the Shell's
 * `chrome_hello` says `attach`): the selection as a thing to attach to its chat, or to ask its agent about. Without
 * such an app the menu keeps "Add to chat", which opens the composer here.
 */
import { useSyncExternalStore } from 'react';
import type { ViewAttachElement } from '@openartifactsai/protocol';
import { designPlace } from './annotate.ts';
import { selectionAnchor } from './comments.ts';
import { maybeSession } from './session.ts';

/** Whether the app that shows the design takes what is attached from it. */
export function useHostAttach(): boolean {
  return useSyncExternalStore(
    (changed) => maybeSession()?.shell?.onHello(() => changed()) ?? (() => {}),
    () => maybeSession()?.shell?.hostAttach === true,
    () => false,
  );
}

/**
 * The selection as the app's chat names it: the element, artboard or note the lead of the selection is, with the
 * artboard it is in as `file` and the canvas page as `view`. Nothing for an empty selection: the whole design.
 */
export function selectionElement(): ViewAttachElement | undefined {
  const anchor = selectionAnchor();
  if (!anchor) return undefined;
  const place = designPlace(anchor);
  const target = place.target;
  if (!target) return undefined;
  const at = place.space?.at as { artboard?: unknown; page?: unknown } | undefined;
  const box = target.bounds;
  return {
    id: target.id,
    ...(target.kind ? { role: target.kind } : {}),
    ...(target.label ? { label: target.label, text: target.label } : {}),
    ...(typeof at?.artboard === 'string' ? { file: at.artboard } : {}),
    ...(typeof at?.page === 'string' ? { view: at.page } : {}),
    ...(box ? { box: { x: box[0], y: box[1], w: box[2], h: box[3] } } : {}),
  };
}

/** "Add to chat" and "Ask" with an app that holds the chat: the selection goes to it. */
export function attachSelection(action: 'attach' | 'ask'): void {
  maybeSession()?.shell?.contextAttach(action, selectionElement());
}
