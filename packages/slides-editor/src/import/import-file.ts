/**
 * High-level orchestration for importing a `.pptx` or `.pdf` file into the
 * open deck: reading/parsing, uploading media blobs, writing `project/sound/*`,
 * `project/slides/*.html`, and `project/deck.json`, resuming interrupted
 * imports, and formatting user-facing import summary notes.
 */

import {
  DECK_PATH,
  SOUND_DIR,
  serializeDeckIndex,
  serializeSlide,
  setSlideSize,
  slidePath,
  type DeckIndex,
  type Slide,
  type SlideNode,
} from '@openartifactsai/slides-core';
import type { PublishBatch } from '@openartifactsai/runtime';
import { uiFormat, uiText } from '../i18n/locale.ts';
import { installSlideStyles } from '../render/css.ts';
import { session } from '../services/session.ts';
import { useDeck } from '../state/deck.ts';
import { useView } from '../state/view.ts';
import { parsePdfFile } from './pdf-import.ts';
import { PptxImportError, parsePptxFile, type ImportedAsset, type ImportedDeck, type ImportSummaryNote } from './pptx-import.ts';

export type ImportStage =
  | { phase: 'reading' }
  | { phase: 'uploading'; done: number; total: number }
  | { phase: 'saving' };

export interface ImportOutcome {
  slideCount: number;
  notes: string[];
}

export function fileFingerprint(file: File): string {
  return `${file.name}:${file.size}:${file.lastModified}`;
}

export function isKeynoteFile(file: File): boolean {
  return /\.key$/i.test(file.name);
}

export function importErrorWords(why: PptxImportError['why']): string {
  switch (why) {
    case 'locked':
      return uiText('That file has a password. Remove it and try again.');
    case 'old':
      return uiText('That file is in an older format. Save it as .pptx and try again.');
    case 'empty':
      return uiText('That file has no slides. Try another file.');
    case 'big':
      return uiText('That file is too large or complex to import. Split it and try again.');
    default:
      return uiText('Couldn\u2019t read that file. It may be damaged. Try another file.');
  }
}

function toBase64(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(bin);
}

function safeSoundName(name: string, idx: number): string {
  const ext = name.toLowerCase().endsWith('.wav') ? 'wav' : 'mp3';
  const base = name
    .replace(/\.[^.]+$/, '')
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return `${base || `sound-${idx}`}.${ext}`;
}

function replaceAssetTokensInNode(node: SlideNode, urls: ReadonlyMap<string, string>): SlideNode {
  if (node.kind === 'image') {
    const src = node.src && urls.has(node.src) ? urls.get(node.src)! : node.src;
    const videoSrc = node.video?.src && urls.has(node.video.src) ? urls.get(node.video.src)! : node.video?.src;
    return {
      ...node,
      ...(src !== undefined ? { src } : {}),
      ...(node.video ? { video: { ...node.video, ...(videoSrc !== undefined ? { src: videoSrc } : {}) } } : {}),
    };
  }
  if (node.kind === 'box') {
    return { ...node, children: node.children.map((c) => replaceAssetTokensInNode(c, urls)) };
  }
  return node;
}

function formatSummaryNote(note: ImportSummaryNote): string {
  const what = uiText(note.key);
  if (note.slides.length === 0) return what;
  if (note.slides.length <= 4) {
    const slides = note.slides.join(', ');
    return note.slides.length === 1
      ? uiFormat`${what} (slide ${slides})`
      : uiFormat`${what} (slides ${slides})`;
  }
  return uiFormat`${what} (${note.slides.length} slides)`;
}

export async function runDeckImport(
  file: File,
  onProgress: (stage: ImportStage) => void,
  options: { resumeFrom?: number } = {},
): Promise<ImportOutcome> {
  const lower = file.name.toLowerCase();
  if (lower.endsWith('.ppt')) throw new PptxImportError('old');
  if (!lower.endsWith('.pptx') && !lower.endsWith('.pdf')) {
    throw new PptxImportError('damaged');
  }

  onProgress({ phase: 'reading' });
  const bytes = new Uint8Array(await file.arrayBuffer());
  const parsed: ImportedDeck = lower.endsWith('.pdf')
    ? await parsePdfFile(bytes, file.name)
    : await parsePptxFile(bytes, file.name);

  const startIndex = Math.max(0, Math.min(options.resumeFrom ?? 0, parsed.slides.length));
  const pendingSlides = parsed.slides.slice(startIndex);
  const host = session();

  const tokenUrls = new Map<string, string>();
  const soundFiles = new Map<string, Uint8Array>();
  let uploadFailures = 0;

  const uploadList: ImportedAsset[] = parsed.assets;
  for (let i = 0; i < uploadList.length; i++) {
    const asset = uploadList[i]!;
    onProgress({ phase: 'uploading', done: i + 1, total: uploadList.length });
    if (asset.kind === 'sound') {
      const soundPath = `${SOUND_DIR}${safeSoundName(asset.name, i + 1)}`;
      soundFiles.set(soundPath, asset.bytes);
      tokenUrls.set(asset.token, soundPath);
      continue;
    }
    if (!host.assets) {
      uploadFailures++;
      continue;
    }
    try {
      const copy = new Uint8Array(asset.bytes.byteLength);
      copy.set(asset.bytes);
      const blob = new Blob([copy], { type: asset.mime });
      const record = await host.assets.upload(blob, { name: asset.name });
      tokenUrls.set(asset.token, record.url);
    } catch {
      uploadFailures++;
    }
  }

  onProgress({ phase: 'saving' });

  const resolvedSlides: Slide[] = pendingSlides.map((slide) => ({
    ...slide,
    children: slide.children.map((node) => replaceAssetTokensInNode(node, tokenUrls)),
  }));

  const currentDeck = useDeck.getState();
  const baseIndex = currentDeck.index;
  const nextOrder =
    startIndex > 0
      ? [...baseIndex.order, ...resolvedSlides.map((s) => s.id)]
      : resolvedSlides.map((s) => s.id);

  const nextIndex: DeckIndex = {
    ...baseIndex,
    title: baseIndex.title && baseIndex.title !== 'Untitled presentation' ? baseIndex.title : parsed.title,
    order: nextOrder,
    ...(parsed.size !== '16:9' ? { size: parsed.size } : {}),
  };
  delete nextIndex.importing;
  if (parsed.size === '16:9') delete nextIndex.size;

  const batch: PublishBatch = {};
  for (const [path, data] of soundFiles) {
    batch[path] = { content: toBase64(data), encoding: 'base64' };
  }
  const slideFiles: Record<string, { slide: Slide; hash: string; text: string }> = {};
  for (const slide of resolvedSlides) {
    const markup = serializeSlide(slide);
    batch[slidePath(slide.id)] = { content: markup };
    slideFiles[slide.id] = { slide, hash: '', text: markup };
  }
  batch[DECK_PATH] = { content: serializeDeckIndex(nextIndex) };

  const published = await host.artifact.publish(batch);

  for (const slide of resolvedSlides) {
    const path = slidePath(slide.id);
    slideFiles[slide.id]!.hash = published.hashes[path] ?? '';
  }

  setSlideSize(nextIndex.size);
  installSlideStyles();

  useDeck.setState((state) => ({
    ...state,
    index: nextIndex,
    indexHash: published.hashes[DECK_PATH] ?? state.indexHash,
    slides: {
      ...(startIndex > 0 ? state.slides : {}),
      ...Object.fromEntries(
        Object.entries(slideFiles).map(([id, entry]) => [
          id,
          {
            slide: entry.slide,
            saved: entry.slide,
            savedText: entry.text,
            hash: entry.hash,
            dirty: false,
            diagnostics: [],
          },
        ]),
      ),
    },
    revision: state.revision + 1,
  }));

  if (nextOrder[0]) {
    useView.getState().showSlide(nextOrder[0]);
  }

  const formattedNotes = parsed.notes.map(formatSummaryNote);
  if (uploadFailures > 0) {
    formattedNotes.push(
      uploadFailures === 1
        ? uiText('1 image, video, or font couldn\u2019t be uploaded')
        : uiFormat`${uploadFailures} images, videos, or fonts couldn\u2019t be uploaded`,
    );
  }

  return { slideCount: resolvedSlides.length, notes: formattedNotes };
}
