/**
 * The menu of a right-click in the artifact's page: what the page said it is about (`context_menu`), the rows the Shell
 * offers for it, and what each row carries. The page stays the judge of what was clicked; nothing here reads its DOM.
 *
 * - Comment: the page starts a comment on that thing (`context_do`), as a click in comment mode would.
 * - Attach to chat: only where a connected app takes it (`boot.hostAttach`, `view/attach`): the app puts a reference
 *   to the thing into its own chat. A browser tab on its own has no chat to attach to.
 * - Ask: with such an app, the same event with `action: 'ask'`; else the Ask pane opens with the thing named.
 * - Copy link: the Shell's address at that thing (`?at=`), which the page scrolls to and marks when it opens.
 */
import { CONTEXT_TEXT_MAX, SHELL_PARAMS, readCommentPlace, type CommentPlace, type ViewAttachElement } from '@openartifactsai/protocol';

/** A menu the page asked for, in the Shell's own viewport. */
export interface ContextMenuState {
  x: number;
  y: number;
  /** The start of the thing's words, `''` when it has none. */
  label: string;
  /** No one thing: the page itself. */
  whole: boolean;
  /** The words selected inside it, `''` for none. */
  selection: string;
  place: CommentPlace;
  /** `place.target.id` is the element's own id (else a selector the page made). */
  own: boolean;
  /** A comment can be started there. */
  comments: boolean;
}

const cut = (value: unknown): string => (typeof value === 'string' ? Array.from(value.replace(/\s+/g, ' ').trim()).slice(0, CONTEXT_TEXT_MAX).join('') : '');

/**
 * A `context_menu` as the Shell shows it: its point moved from the page frame's viewport to the Shell's (`frame`: the
 * frame's box), kept inside it. `null` for a message that is not one.
 */
export function readContextMenu(message: unknown, frame: { left: number; top: number; width: number; height: number }): ContextMenuState | null {
  if (!message || typeof message !== 'object') return null;
  const m = message as Record<string, unknown>;
  const at = m.at as { x?: unknown; y?: unknown } | undefined;
  if (!at || typeof at.x !== 'number' || typeof at.y !== 'number' || !Number.isFinite(at.x) || !Number.isFinite(at.y)) return null;
  const inside = (value: number, size: number): number => Math.min(Math.max(0, value), Math.max(0, size));
  const place = readCommentPlace({ target: (m.place as CommentPlace | undefined)?.target, space: (m.place as CommentPlace | undefined)?.space });
  const whole = m.whole === true || !place.target;
  return {
    x: frame.left + inside(at.x, frame.width),
    y: frame.top + inside(at.y, frame.height),
    label: whole ? '' : cut(m.label),
    whole,
    selection: cut(m.selection),
    place: whole ? {} : place,
    own: !whole && m.own === true,
    comments: m.comments === true,
  };
}

/** The rows of the menu, in order. */
export type ContextRow = 'comment' | 'attach' | 'ask' | 'copy';

/** What decides the rows beyond the menu itself. */
export interface ContextEnv {
  /** The viewer may comment and the page takes comments from the Shell. */
  mayComment: boolean;
  /** A connected app takes `view/attach`. */
  hostAttach: boolean;
  /** The Ask pane is this viewer's to use. */
  mayAsk: boolean;
}

export function contextRows(menu: Pick<ContextMenuState, 'comments'>, env: ContextEnv): ContextRow[] {
  const rows: ContextRow[] = [];
  if (menu.comments && env.mayComment) rows.push('comment');
  if (env.hostAttach) rows.push('attach');
  if (env.hostAttach || env.mayAsk) rows.push('ask');
  rows.push('copy');
  return rows;
}

/** The thing a `view/attach` names, from the page's place for it; nothing for the whole artifact. */
export function attachElementOf(menu: ContextMenuState): ViewAttachElement | undefined {
  const target = menu.place.target;
  if (menu.whole || !target) return undefined;
  const at = menu.place.space?.at;
  const file = at && typeof at.file === 'string' ? at.file : undefined;
  const view = at && typeof at.view === 'string' ? at.view : undefined;
  const box = target.bounds;
  return {
    ...(menu.own ? { id: target.id } : { selector: target.id }),
    ...(target.kind ? { role: target.kind } : {}),
    ...(target.label ? { label: target.label } : {}),
    ...(menu.label ? { text: menu.label } : {}),
    ...(file ? { file } : {}),
    ...(view ? { view } : {}),
    ...(box ? { box: { x: box[0], y: box[1], w: box[2], h: box[3] } } : {}),
  };
}

/** How a place is written in `?at=`: `#id` for an element's own id, else the page's selector for it. */
export function placeAddress(menu: Pick<ContextMenuState, 'place' | 'own' | 'whole'>): string | null {
  const id = menu.whole ? undefined : menu.place.target?.id;
  if (!id) return null;
  return menu.own ? `#${id}` : id;
}

/** The link "Copy link" copies: the Shell's address at the thing, without what belongs to this view of it. */
export function placeLink(shellHref: string, menu: Pick<ContextMenuState, 'place' | 'own' | 'whole'>): string {
  const url = new URL(shellHref);
  for (const name of [...url.searchParams.keys()]) url.searchParams.delete(name);
  const at = placeAddress(menu);
  if (at) url.searchParams.set(SHELL_PARAMS.at, at);
  // The page's own view (its `#name`) stays: the thing is in that view.
  const view = menu.place.space?.at?.view;
  url.hash = !menu.whole && typeof view === 'string' && view ? `#${view}` : '';
  return url.href;
}
