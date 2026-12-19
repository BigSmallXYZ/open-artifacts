/**
 * The embed channel: a page artifact shows this Shell inside one of its elements, framing its address with
 * `open_artifacts_embed=1` (`SHELL_PARAMS.embed`). The page that embeds it gives the artifact its input
 * (`embed_input`), which goes on to the page frame now and after each of its loads; the page frame's height
 * (`embed_size`) and messages (`embed_emit`) go back to that page's origin, held until an `embed_input` named it.
 * On a site the page cannot frame the Shell: the site's own Shell frames it over the page instead, and is the parent
 * this channel speaks to (on the Shell's own origin only, see {@link embedChannelOpen}).
 * Pure (the windows are `send`).
 */

import { SHELL_PARAMS, hostToShellOf, pageEmbedOf, type ShellToHost, type ShellToPage } from '@openartifactsai/protocol';

/** Most `embed_emit` messages kept while no `embed_input` has named the page that embeds the Shell. */
export const MAX_HELD_EMITS = 32;

/**
 * Whether the embed channel is open: the Shell is framed, its address has `open_artifacts_embed=1`, and it holds no
 * view ticket (its host is then the adapter, not the parent frame). A Shell of this computer speaks to the page that
 * frames it. A site's Shell speaks only to a parent on its own origin (`parentOwnOrigin`): the site's Shell that draws
 * it over a page (`embed-overlay.ts`); any other parent hears nothing.
 */
export function embedChannelOpen(shellHref: string, framed: boolean, viaView: boolean, cloud: boolean, parentOwnOrigin = false): boolean {
  if (!framed || viaView || new URL(shellHref).searchParams.get(SHELL_PARAMS.embed) !== '1') return false;
  return !cloud || parentOwnOrigin;
}

/** The parts of a window {@link parentOnOwnOrigin} reads. */
export interface ParentCheckWindow {
  location: { origin: string; ancestorOrigins?: { readonly [index: number]: string } };
  parent: unknown;
}

/**
 * Whether this window's parent is a document of its own origin. The browser's `ancestorOrigins` says so when it names
 * the parent; where it is missing, or names `null` (a frame with `referrerpolicy="no-referrer"` hides its parent's
 * origin there), only a same-origin parent's address can be read, and reading any other throws.
 */
export function parentOnOwnOrigin(win: ParentCheckWindow): boolean {
  if (win.parent === win || !win.parent) return false;
  const origin = win.location.origin;
  if (win.location.ancestorOrigins?.[0] === origin) return true;
  try {
    return new URL((win.parent as { location: { href: string } }).location.href).origin === origin;
  } catch {
    return false;
  }
}

/** Where the relay sends. */
export interface EmbedSend {
  /** To the page that embeds the Shell (the parent window), at `origin`. */
  toParent(message: Extract<ShellToHost, { openArtifacts: 'embed_size' | 'embed_emit' }>, origin: string): void;
  /** To the page frame. */
  toPage(message: Extract<ShellToPage, { openArtifacts: 'embed_input' }>): void;
}

/** A relay made by {@link createEmbedRelay}. */
export interface EmbedRelay {
  /**
   * An `embed_input` from the parent window, which sent it from `origin`: its origin gets the page's height and
   * messages from now on (what was held first), and the page frame the input. False when it was none.
   */
  input(message: unknown, origin: string): boolean;
  /** The page frame loaded a document: it gets the last input, once one came. */
  pageLoaded(): void;
  /** An `embed_size` or `embed_emit` from the page frame: on to the embedding page, or held. False when it was none. */
  fromPage(message: unknown): boolean;
}

export function createEmbedRelay(send: EmbedSend): EmbedRelay {
  /** The embedding page's origin, once an `embed_input` named it. */
  let origin: string | null = null;
  /** The last input, once one came. */
  let input: { value: unknown } | null = null;
  /** The last height while no origin is known (`undefined`: none came). */
  let heldSize: number | null | undefined;
  const heldEmits: unknown[] = [];

  const passInput = (): void => {
    if (input) send.toPage({ openArtifacts: 'embed_input', input: input.value });
  };

  return {
    input(message, from) {
      const parsed = hostToShellOf(message);
      // An opaque origin (`null`) cannot be named as the one to send to.
      if (parsed?.openArtifacts !== 'embed_input' || !from || from === 'null') return false;
      origin = from;
      input = { value: parsed.input };
      passInput();
      if (heldSize !== undefined) send.toParent({ openArtifacts: 'embed_size', height: heldSize }, origin);
      heldSize = undefined;
      for (const data of heldEmits.splice(0)) send.toParent({ openArtifacts: 'embed_emit', data }, origin);
      return true;
    },
    pageLoaded: passInput,
    fromPage(message) {
      const parsed = pageEmbedOf(message);
      if (!parsed) return false;
      if (origin) send.toParent(parsed, origin);
      else if (parsed.openArtifacts === 'embed_size') heldSize = parsed.height;
      else if (heldEmits.length < MAX_HELD_EMITS) heldEmits.push(parsed.data);
      return true;
    },
  };
}
