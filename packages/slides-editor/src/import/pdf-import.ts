/**
 * Browser-side PDF importer using `pdfjs-dist`.
 *
 * Renders each PDF page into a crisp full-bleed slide picture matching the
 * PDF's aspect ratio (bounded by `parseDeckSize`) and extracts page text for
 * image alt text so imported slides stay searchable and accessible.
 */

import {
  LIMITS,
  newSlideId,
  parseDeckSize,
  slideDimensions,
  type DeckSize,
  type ImageNode,
  type Slide,
} from '@openartifactsai/slides-core';
import { PptxImportError, type ImportedAsset, type ImportedDeck, type ImportSummaryNote } from './pptx-import.ts';

const MAX_PDF_PAGES = LIMITS.slides;

function detectPdfSize(wPt: number, hPt: number): { size: DeckSize; width: number; height: number } {
  if (!(wPt > 0) || !(hPt > 0)) return { size: '16:9', width: 1920, height: 1080 };
  const ratio = wPt / hPt;
  const presets: Array<{ size: DeckSize; r: number }> = [
    { size: '16:9', r: 16 / 9 },
    { size: '4:3', r: 4 / 3 },
    { size: '9:16', r: 9 / 16 },
    { size: '1:1', r: 1 },
    { size: '297:210', r: 297 / 210 },
    { size: '210:297', r: 210 / 297 },
    { size: '11:8.5', r: 11 / 8.5 },
    { size: '8.5:11', r: 8.5 / 11 },
  ];
  for (const p of presets) {
    if (Math.abs(ratio - p.r) < 0.03) {
      const dims = slideDimensions(p.size);
      return { size: p.size, width: dims.width, height: dims.height };
    }
  }
  const parsed = parseDeckSize(`${Math.round(wPt)}:${Math.round(hPt)}`);
  return parsed ?? { size: '16:9', width: 1920, height: 1080 };
}

export async function parsePdfFile(bytes: Uint8Array, filename: string): Promise<ImportedDeck> {
  const pdfjs = await import('pdfjs-dist');
  // Disable external worker URL lookup so browser import works cleanly offline.
  if (pdfjs.GlobalWorkerOptions) {
    pdfjs.GlobalWorkerOptions.workerSrc = '';
  }

  let doc;
  try {
    const task = pdfjs.getDocument({ data: bytes.slice(), useWorkerFetch: false });
    doc = await task.promise;
  } catch (err) {
    const name = err instanceof Error ? err.name : '';
    if (name === 'PasswordException') throw new PptxImportError('locked');
    throw new PptxImportError('damaged');
  }

  const totalPages = doc.numPages;
  if (totalPages === 0) throw new PptxImportError('empty');

  const firstPage = await doc.getPage(1);
  const firstVp = firstPage.getViewport({ scale: 1 });
  const { size, width, height } = detectPdfSize(firstVp.width, firstVp.height);
  const portraitDoc = firstVp.height > firstVp.width;

  const notes: ImportSummaryNote[] = [];
  if (portraitDoc) {
    notes.push({ key: 'This looks like a document, so each page is a slide', slides: [] });
  }
  if (totalPages > MAX_PDF_PAGES) {
    notes.push({
      key: 'Slides at the end were left out because the file was too long',
      slides: [MAX_PDF_PAGES],
    });
  }

  const slides: Slide[] = [];
  const assets: ImportedAsset[] = [];
  const usedIds = new Set<string>();
  const count = Math.min(totalPages, MAX_PDF_PAGES);

  for (let p = 1; p <= count; p++) {
    const page = p === 1 ? firstPage : await doc.getPage(p);
    const baseVp = page.getViewport({ scale: 1 });
    const renderScale = Math.min(width / baseVp.width, height / baseVp.height);
    const vp = page.getViewport({ scale: renderScale });

    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(vp.width));
    canvas.height = Math.max(1, Math.round(vp.height));
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvas, canvasContext: ctx, viewport: vp }).promise;
    }

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), 'image/webp', 0.9),
    );
    const pngFallback =
      blob ??
      (await new Promise<Blob | null>((resolve) => canvas.toBlob((b) => resolve(b), 'image/png')));

    let alt = `Page ${p}`;
    try {
      const content = await page.getTextContent();
      const extracted = content.items
        .map((item) => ('str' in item ? item.str : ''))
        .join(' ')
        .replace(/\s+/g, ' ')
        .trim();
      if (extracted) alt = extracted.slice(0, LIMITS.alt);
    } catch {
      // Text layer is optional.
    }

    const slideId = newSlideId(usedIds);
    usedIds.add(slideId);

    const children: ImageNode[] = [];
    if (pngFallback) {
      const token = `__import_pdf_page_${p}__`;
      assets.push({
        token,
        name: `page-${p}.${pngFallback.type === 'image/webp' ? 'webp' : 'png'}`,
        mime: pngFallback.type,
        bytes: new Uint8Array(await pngFallback.arrayBuffer()),
        kind: 'image',
      });
      const imgW = Math.round(vp.width);
      const imgH = Math.round(vp.height);
      children.push({
        kind: 'image',
        src: token,
        alt,
        style: {
          position: 'absolute',
          left: `${Math.round((width - imgW) / 2)}px`,
          top: `${Math.round((height - imgH) / 2)}px`,
          width: `${imgW}px`,
          height: `${imgH}px`,
          'object-fit': 'contain',
        },
      });
    }

    slides.push({
      id: slideId,
      hidden: false,
      style: { background: '#ffffff' },
      children,
      notes: '',
    });
  }

  await doc.cleanup();

  return {
    title: filename.replace(/\.[^.]+$/, '') || 'Imported presentation',
    size,
    slides,
    assets,
    notes,
  };
}
