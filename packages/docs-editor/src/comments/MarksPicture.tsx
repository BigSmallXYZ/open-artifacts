/**
 * The picture kept with a marked comment, read through the comments capability (`asset`): the thumbnail in the
 * comments list, and the whole picture in an open card when the marks cannot be drawn where its words are now (they
 * were deleted, or the text reflowed so the words' box changed shape too much), with a line saying so.
 */
import { annotateWord } from '@openartifactsai/editor-kit';
import type { CommentThread } from '@openartifactsai/runtime';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { annotate } from './marks.ts';
import { docComments } from './store.ts';

type AssetFile = 'marked.png' | 'thumb.webp';

/** Thumbnails read so far, by thread and message (object URLs, or `null` where there is none). */
const thumbs = new Map<string, Promise<string | null>>();

function readAsset(thread: string, message: string, file: AssetFile): Promise<string | null> {
  const capability = docComments.capability();
  if (!capability?.asset) return Promise.resolve(null);
  return capability.asset(thread, message, file).then(
    bytes => URL.createObjectURL(new Blob([bytes as Uint8Array<ArrayBuffer>], { type: file.endsWith('.png') ? 'image/png' : 'image/webp' })),
    () => null,
  );
}

/** A marked thread's thumbnail, once its row is in view; nothing for a thread without marks. */
export function MarksThumb({ thread }: { thread: CommentThread }): ReactNode {
  const found = annotate.annotationOf(thread);
  const message = found?.annotation.picture?.thumb ? found.messageId : null;
  const [url, setUrl] = useState<string | null>(null);
  const box = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const el = box.current;
    if (!message || !el) return;
    let live = true;
    const load = () => {
      const key = `${thread.id}/${message}`;
      let read = thumbs.get(key);
      if (!read) {
        read = readAsset(thread.id, message, 'thumb.webp');
        thumbs.set(key, read);
      }
      void read.then(made => live && setUrl(made));
    };
    if (typeof IntersectionObserver === 'undefined') load();
    const observer = typeof IntersectionObserver === 'undefined' ? null : new IntersectionObserver(entries => {
      if (!entries.some(entry => entry.isIntersecting)) return;
      observer?.disconnect();
      load();
    });
    observer?.observe(el);
    return () => {
      live = false;
      observer?.disconnect();
    };
  }, [thread.id, message]);
  if (!message) return null;
  const picture = found!.annotation.picture!;
  return (
    <span
      ref={box}
      data-annotation-thumb=""
      className="mt-2 block overflow-hidden rounded-[6px] bg-chrome-hover shadow-[inset_0_0_0_1px_var(--color-chrome-ring)]"
      style={{ aspectRatio: `${picture.width} / ${picture.height}`, maxHeight: 96, maxWidth: '100%' }}
    >
      {url ? <img src={url} alt={annotateWord('pictureAlt')} className="block size-full object-contain" draggable={false} /> : null}
    </span>
  );
}

/** The picture an open card shows when its marks cannot be drawn where it is now; nothing otherwise. */
export function MarksFallback({ thread }: { thread: CommentThread }): ReactNode {
  // Where its words are changes as the window narrows or widens (the text reflows): looked at again then.
  const [, setLayout] = useState(0);
  useEffect(() => {
    const again = () => setLayout(n => n + 1);
    window.addEventListener('resize', again);
    const frame = requestAnimationFrame(again);
    return () => {
      window.removeEventListener('resize', again);
      cancelAnimationFrame(frame);
    };
  }, []);
  const view = annotate.view(thread);
  const message = view?.kind === 'picture' && view.annotation.picture ? view.messageId : null;
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!message) return;
    let live = true;
    let made: string | null = null;
    void readAsset(thread.id, message, 'marked.png').then(next => {
      made = next;
      if (live) setUrl(next);
      else if (next) URL.revokeObjectURL(next);
    });
    return () => {
      live = false;
      if (made) URL.revokeObjectURL(made);
      setUrl(null);
    };
  }, [thread.id, message]);
  if (!message) return null;
  const picture = view!.annotation.picture!;
  return (
    <figure data-annotation-picture="" className="m-0 mt-2 flex flex-col gap-1">
      <span className="block overflow-hidden rounded-[6px] bg-chrome-hover shadow-[inset_0_0_0_1px_var(--color-chrome-ring)]" style={{ aspectRatio: `${picture.width} / ${picture.height}`, maxHeight: 200, width: '100%' }}>
        {url ? <img src={url} alt={annotateWord('pictureAlt')} className="block size-full object-contain" draggable={false} /> : null}
      </span>
      <figcaption className="text-[12px] text-chrome-muted">{annotateWord('pictureNote')}</figcaption>
    </figure>
  );
}
