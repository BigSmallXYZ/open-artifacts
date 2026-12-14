/**
 * The picture kept with an annotated comment, read through the comments capability (`asset`): the full picture in a
 * card whose place changed too much to draw the marks again, and the thumbnail in the comment list (read when its
 * row first shows, then kept for the page's life).
 */

import type { CommentsCapability, CommentThread } from '@openartifactsai/runtime';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { CommentsController } from '../collab/comments.ts';
import { annotateWord } from './words.ts';

type AssetFile = Parameters<NonNullable<CommentsCapability['asset']>>[2];

/** Bytes as an object URL of an image. */
function urlOf(bytes: Uint8Array, file: AssetFile): string {
  const type = file.endsWith('.png') ? 'image/png' : 'image/webp';
  return URL.createObjectURL(new Blob([bytes as Uint8Array<ArrayBuffer>], { type }));
}

/** Thumbnails read so far (object URLs, or `null` when there is none), newest last. */
const thumbs = new Map<string, Promise<string | null>>();
const THUMBS_KEPT = 200;

function thumbOf(capability: CommentsCapability, threadId: string, messageId: string): Promise<string | null> {
  const key = `${threadId}/${messageId}`;
  let found = thumbs.get(key);
  if (!found) {
    const asset = capability.asset;
    found = asset ? asset.call(capability, threadId, messageId, 'thumb.webp').then((bytes) => urlOf(bytes, 'thumb.webp'), () => null) : Promise.resolve(null);
    thumbs.set(key, found);
    if (thumbs.size > THUMBS_KEPT) {
      const [oldest, url] = thumbs.entries().next().value as [string, Promise<string | null>];
      thumbs.delete(oldest);
      void url.then((u) => u && URL.revokeObjectURL(u));
    }
  }
  return found;
}

/** A thread's thumbnail in the list, once it is in view; nothing for a thread without marks. */
export function AnnotationThumb<A>({ comments, thread }: { comments: CommentsController<A>; thread: CommentThread }): ReactNode {
  const found = comments.annotate?.annotationOf(thread) ?? null;
  const capability = comments.capability();
  const [url, setUrl] = useState<string | null>(null);
  const box = useRef<HTMLSpanElement>(null);
  const messageId = found?.annotation.picture?.thumb ? found.messageId : null;
  useEffect(() => {
    if (!messageId || !capability?.asset) return;
    const el = box.current;
    let live = true;
    const load = (): void => void thumbOf(capability, thread.id, messageId).then((u) => live && setUrl(u));
    if (!el || typeof IntersectionObserver === 'undefined') {
      load();
      return () => {
        live = false;
      };
    }
    const observer = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      observer.disconnect();
      load();
    });
    observer.observe(el);
    return () => {
      live = false;
      observer.disconnect();
    };
  }, [capability, thread.id, messageId]);
  if (!messageId) return null;
  const picture = found!.annotation.picture!;
  return (
    <span ref={box} data-annotation-thumb="" className="mt-xs block overflow-hidden rounded border bg-surface-1" style={{ aspectRatio: `${picture.width} / ${picture.height}`, maxHeight: 96, width: '100%' }}>
      {url ? <img src={url} alt={annotateWord('pictureAlt')} className="block size-full object-contain" draggable={false} /> : null}
    </span>
  );
}

/**
 * The picture a card shows when the marks cannot be drawn where the thread is now, with a line saying why; nothing when
 * the marks are drawn on the surface.
 */
export function AnnotationFallback<A>({ comments, thread }: { comments: CommentsController<A>; thread: CommentThread }): ReactNode {
  const view = comments.annotate?.view(thread) ?? null;
  const capability = comments.capability();
  const [url, setUrl] = useState<string | null>(null);
  const messageId = view?.kind === 'picture' && view.annotation.picture ? view.messageId : null;
  useEffect(() => {
    if (!messageId || !capability?.asset) return;
    let live = true;
    let made: string | null = null;
    capability.asset(thread.id, messageId, 'marked.png').then(
      (bytes) => {
        made = urlOf(bytes, 'marked.png');
        if (live) setUrl(made);
        else URL.revokeObjectURL(made);
      },
      () => {},
    );
    return () => {
      live = false;
      if (made) URL.revokeObjectURL(made);
      setUrl(null);
    };
  }, [capability, thread.id, messageId]);
  if (!messageId) return null;
  const picture = view!.annotation.picture!;
  return (
    <figure data-annotation-picture="" className="m-0 flex flex-col gap-xs">
      <span className="block overflow-hidden rounded border bg-surface-1" style={{ aspectRatio: `${picture.width} / ${picture.height}`, maxHeight: 200, width: '100%' }}>
        {url ? <img src={url} alt={annotateWord('pictureAlt')} className="block size-full object-contain" draggable={false} /> : null}
      </span>
      <figcaption className="text-caption text-secondary">{annotateWord('pictureNote')}</figcaption>
    </figure>
  );
}
