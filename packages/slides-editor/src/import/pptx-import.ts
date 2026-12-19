/**
 * Browser-side PowerPoint (`.pptx`) importer.
 *
 * Parses OOXML presentation XML, theme colors/fonts, slides, text/lists,
 * shapes, connectors, tables (including merged cells), native charts
 * (`<x-chart>`), embedded images, audio/video media, transitions, and speaker
 * notes directly into native `Slide` models plus pending media assets and
 * user-facing summary notes.
 */

import {
  LIMITS,
  newSlideId,
  parseDeckSize,
  slideDimensions,
  type ChartKind,
  type ChartNode,
  type ChartSeriesSpec,
  type ChartSpec,
  type ConnectorNode,
  type DeckSize,
  type HeadKind,
  type ImageNode,
  type Run,
  type ShapeKind,
  type ShapeNode,
  type Slide,
  type SlideNode,
  type StyledTransition,
  type StyleMap,
  type TableCell,
  type TableNode,
  type TableRow,
  type TextNode,
  type Transition,
} from '@openartifactsai/slides-core';
import { isOleCompoundFile, ZipArchive, ZipReadError } from './zip-read.ts';

export interface ImportedAsset {
  /** Temporary placeholder token written into slide nodes, replaced after upload. */
  token: string;
  /** Original filename inside the archive. */
  name: string;
  /** MIME content type. */
  mime: string;
  /** Raw bytes. */
  bytes: Uint8Array;
  /** `sound` assets are written to `project/sound/`; others uploaded via `assets.upload`. */
  kind: 'image' | 'video' | 'sound';
}

export interface ImportSummaryNote {
  key: string;
  slides: number[];
}

export interface ImportedDeck {
  title: string;
  size: DeckSize;
  slides: Slide[];
  assets: ImportedAsset[];
  notes: ImportSummaryNote[];
}

export class PptxImportError extends Error {
  readonly why: 'locked' | 'old' | 'empty' | 'big' | 'damaged';
  constructor(why: 'locked' | 'old' | 'empty' | 'big' | 'damaged', message?: string) {
    super(message ?? why);
    this.why = why;
  }
}

const EMU_PER_INCH = 914400;
const MAX_IMPORT_SLIDES = LIMITS.slides;

function parseXml(text: string): Document {
  const parser = new DOMParser();
  return parser.parseFromString(text, 'application/xml');
}

function localChildren(el: Element | Document, name?: string): Element[] {
  const out: Element[] = [];
  for (let child = el.firstElementChild; child; child = child.nextElementSibling) {
    if (!name || child.localName === name) out.push(child);
  }
  return out;
}

function firstByLocal(el: Element | Document, name: string): Element | null {
  const all = el.getElementsByTagName('*');
  for (let i = 0; i < all.length; i++) {
    if (all[i]!.localName === name) return all[i]!;
  }
  return null;
}

function allByLocal(el: Element | Document, name: string): Element[] {
  const out: Element[] = [];
  const all = el.getElementsByTagName('*');
  for (let i = 0; i < all.length; i++) {
    if (all[i]!.localName === name) out.push(all[i]!);
  }
  return out;
}

function resolveZipPath(baseDir: string, target: string): string {
  if (target.startsWith('/')) return target.slice(1);
  const parts = [...baseDir.split('/').filter(Boolean), ...target.split('/')];
  const out: string[] = [];
  for (const part of parts) {
    if (!part || part === '.') continue;
    if (part === '..') out.pop();
    else out.push(part);
  }
  return out.join('/');
}

function dirOf(path: string): string {
  const idx = path.lastIndexOf('/');
  return idx >= 0 ? path.slice(0, idx) : '';
}

function mimeForExt(name: string): { mime: string; kind: 'image' | 'video' | 'sound' } | null {
  const ext = name.split('.').pop()?.toLowerCase() ?? '';
  switch (ext) {
    case 'png':
      return { mime: 'image/png', kind: 'image' };
    case 'jpg':
    case 'jpeg':
      return { mime: 'image/jpeg', kind: 'image' };
    case 'gif':
      return { mime: 'image/gif', kind: 'image' };
    case 'webp':
      return { mime: 'image/webp', kind: 'image' };
    case 'svg':
      return { mime: 'image/svg+xml', kind: 'image' };
    case 'mp4':
      return { mime: 'video/mp4', kind: 'video' };
    case 'webm':
      return { mime: 'video/webm', kind: 'video' };
    case 'mov':
      return { mime: 'video/quicktime', kind: 'video' };
    case 'mp3':
      return { mime: 'audio/mpeg', kind: 'sound' };
    case 'wav':
      return { mime: 'audio/wav', kind: 'sound' };
    default:
      return null;
  }
}

interface RelEntry {
  id: string;
  target: string;
  type: string;
  external: boolean;
}

async function readRels(zip: ZipArchive, partPath: string): Promise<Map<string, RelEntry>> {
  const dir = dirOf(partPath);
  const base = partPath.slice(dir ? dir.length + 1 : 0);
  const relsPath = dir ? `${dir}/_rels/${base}.rels` : `_rels/${base}.rels`;
  const text = await zip.readText(relsPath);
  const map = new Map<string, RelEntry>();
  if (!text) return map;
  const doc = parseXml(text);
  for (const rel of allByLocal(doc, 'Relationship')) {
    const id = rel.getAttribute('Id');
    const target = rel.getAttribute('Target');
    const type = rel.getAttribute('Type') ?? '';
    const external = rel.getAttribute('TargetMode') === 'External';
    if (id && target) {
      map.set(id, {
        id,
        target: external ? target : resolveZipPath(dir, target),
        type,
        external,
      });
    }
  }
  return map;
}

interface ThemePalette {
  colors: Record<string, string>;
  headingFont?: string;
  bodyFont?: string;
}

function readColorNode(el: Element | null, theme: ThemePalette): string | undefined {
  if (!el) return undefined;
  const srgb = firstByLocal(el, 'srgbClr');
  if (srgb) {
    const val = srgb.getAttribute('val');
    if (val && /^[0-9a-fA-F]{6}$/.test(val)) return `#${val.toLowerCase()}`;
  }
  const scheme = firstByLocal(el, 'schemeClr');
  if (scheme) {
    const val = scheme.getAttribute('val') ?? '';
    const mapped =
      val === 'tx1' ? 'dk1' : val === 'tx2' ? 'dk2' : val === 'bg1' ? 'lt1' : val === 'bg2' ? 'lt2' : val;
    return theme.colors[mapped];
  }
  const sys = firstByLocal(el, 'sysClr');
  if (sys) {
    const last = sys.getAttribute('lastClr');
    if (last && /^[0-9a-fA-F]{6}$/.test(last)) return `#${last.toLowerCase()}`;
  }
  return undefined;
}

async function readTheme(zip: ZipArchive): Promise<ThemePalette> {
  const palette: ThemePalette = {
    colors: {
      dk1: '#141413',
      lt1: '#ffffff',
      dk2: '#333333',
      lt2: '#f4f4f2',
      accent1: '#257de0',
      accent2: '#f47230',
      accent3: '#00b894',
      accent4: '#f2a600',
      accent5: '#6a4ce2',
      accent6: '#ec4647',
    },
  };
  const themePath = zip.list('ppt/theme/').find((p) => p.endsWith('.xml'));
  if (!themePath) return palette;
  const xml = await zip.readText(themePath);
  if (!xml) return palette;
  const doc = parseXml(xml);
  const clrScheme = firstByLocal(doc, 'clrScheme');
  if (clrScheme) {
    for (const child of localChildren(clrScheme)) {
      const hex = readColorNode(child, palette);
      if (hex) palette.colors[child.localName] = hex;
    }
  }
  const major = firstByLocal(doc, 'majorFont');
  const minor = firstByLocal(doc, 'minorFont');
  palette.headingFont = major ? (firstByLocal(major, 'latin')?.getAttribute('typeface') ?? undefined) : undefined;
  palette.bodyFont = minor ? (firstByLocal(minor, 'latin')?.getAttribute('typeface') ?? undefined) : undefined;
  return palette;
}

function detectDeckSize(cxEmu: number, cyEmu: number): { size: DeckSize; width: number; height: number } {
  if (!(cxEmu > 0) || !(cyEmu > 0)) return { size: '16:9', width: 1920, height: 1080 };
  const ratio = cxEmu / cyEmu;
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
    if (Math.abs(ratio - p.r) < 0.025) {
      const d = slideDimensions(p.size);
      return { size: p.size, width: d.width, height: d.height };
    }
  }
  const wIn = Math.round((cxEmu / EMU_PER_INCH) * 100) / 100;
  const hIn = Math.round((cyEmu / EMU_PER_INCH) * 100) / 100;
  const parsed = parseDeckSize(`${wIn}:${hIn}`);
  if (parsed) return parsed;
  return { size: '16:9', width: 1920, height: 1080 };
}

function readXfrm(
  el: Element,
  sx: number,
  sy: number,
): { x: number; y: number; w: number; h: number; rot?: number; flipH?: boolean; flipV?: boolean } | null {
  const xfrm = firstByLocal(el, 'xfrm');
  if (!xfrm) return null;
  const off = firstByLocal(xfrm, 'off');
  const ext = firstByLocal(xfrm, 'ext');
  if (!off || !ext) return null;
  const x = Math.round(Number(off.getAttribute('x') ?? 0) * sx);
  const y = Math.round(Number(off.getAttribute('y') ?? 0) * sy);
  const w = Math.max(4, Math.round(Number(ext.getAttribute('cx') ?? 0) * sx));
  const h = Math.max(4, Math.round(Number(ext.getAttribute('cy') ?? 0) * sy));
  const rotRaw = xfrm.getAttribute('rot');
  const rot = rotRaw ? Math.round(Number(rotRaw) / 60000) : undefined;
  const flipH = xfrm.getAttribute('flipH') === '1' || xfrm.getAttribute('flipH') === 'true';
  const flipV = xfrm.getAttribute('flipV') === '1' || xfrm.getAttribute('flipV') === 'true';
  return { x, y, w, h, ...(rot ? { rot } : {}), ...(flipH ? { flipH } : {}), ...(flipV ? { flipV } : {}) };
}

function mapPresetShape(prst: string | null): ShapeKind {
  switch (prst) {
    case 'roundRect':
      return 'rounded';
    case 'ellipse':
      return 'ellipse';
    case 'diamond':
      return 'diamond';
    case 'rightArrow':
      return 'arrow-right';
    case 'leftArrow':
      return 'arrow-left';
    case 'upArrow':
      return 'arrow-up';
    case 'downArrow':
      return 'arrow-down';
    case 'line':
    case 'straightConnector1':
      return 'line';
    default:
      return 'rect';
  }
}

function readHeadKind(el: Element | null): HeadKind {
  const t = el?.getAttribute('type') ?? 'none';
  if (t === 'triangle' || t === 'stealth') return 'filled';
  if (t === 'arrow') return 'open';
  if (t === 'oval') return 'dot';
  if (t === 'diamond') return 'diamond';
  return 'none';
}

function extractParagraphs(
  txBody: Element,
  theme: ThemePalette,
  rels: Map<string, RelEntry>,
  ptScale: number,
): { runs: Run[]; fontSize?: number; color?: string; align?: string; isList?: 'ul' | 'ol'; items?: Array<{ runs: Run[] }> } {
  const ps = localChildren(txBody, 'p');
  const allRuns: Run[] = [];
  const items: Array<{ runs: Run[] }> = [];
  let firstSize: number | undefined;
  let firstColor: string | undefined;
  let firstAlign: string | undefined;
  let listKind: 'ul' | 'ol' | undefined;

  ps.forEach((p, pIdx) => {
    const pPr = localChildren(p, 'pPr')[0];
    if (pPr) {
      const algn = pPr.getAttribute('algn');
      if (!firstAlign) {
        if (algn === 'ctr') firstAlign = 'center';
        else if (algn === 'r') firstAlign = 'right';
        else if (algn === 'just') firstAlign = 'justify';
      }
      if (firstByLocal(pPr, 'buAutoNum')) listKind = 'ol';
      else if (firstByLocal(pPr, 'buChar')) listKind = listKind ?? 'ul';
    }

    const pRuns: Run[] = [];
    for (const child of localChildren(p)) {
      if (child.localName === 'r' || child.localName === 'fld') {
        const t = localChildren(child, 't')[0]?.textContent ?? '';
        if (!t) continue;
        const rPr = localChildren(child, 'rPr')[0];
        const marks: NonNullable<Run['marks']> = {};
        if (rPr) {
          if (rPr.getAttribute('b') === '1') marks.b = true;
          if (rPr.getAttribute('i') === '1') marks.i = true;
          if (rPr.getAttribute('u') && rPr.getAttribute('u') !== 'none') marks.u = true;
          const sz = rPr.getAttribute('sz');
          if (sz && !firstSize) firstSize = Math.max(8, Math.min(1000, Math.round((Number(sz) / 100) * ptScale)));
          const solidFill = localChildren(rPr, 'solidFill')[0];
          const clr = readColorNode(solidFill ?? null, theme);
          if (clr) {
            if (!firstColor) firstColor = clr;
            else if (clr !== firstColor) marks.color = clr;
          }
          const hlink = localChildren(rPr, 'hlinkClick')[0];
          const rId = hlink?.getAttribute('r:id') ?? hlink?.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id');
          if (rId) {
            const rel = rels.get(rId);
            if (rel && /^https?:|^mailto:/i.test(rel.target)) marks.href = rel.target;
          }
        }
        pRuns.push(Object.keys(marks).length > 0 ? { text: t, marks } : { text: t });
      } else if (child.localName === 'br') {
        pRuns.push({ text: '\n' });
      }
    }

    if (pRuns.length > 0) {
      if (pIdx > 0 && allRuns.length > 0) allRuns.push({ text: '\n' });
      allRuns.push(...pRuns);
      items.push({ runs: pRuns });
    }
  });

  return {
    runs: allRuns,
    ...(firstSize !== undefined ? { fontSize: firstSize } : {}),
    ...(firstColor !== undefined ? { color: firstColor } : {}),
    ...(firstAlign !== undefined ? { align: firstAlign } : {}),
    ...(listKind && items.length > 1 ? { isList: listKind, items } : {}),
  };
}

function readChartXml(xml: string, theme: ThemePalette): ChartSpec | null {
  const doc = parseXml(xml);
  const plotArea = firstByLocal(doc, 'plotArea');
  if (!plotArea) return null;

  const chartKindTag = localChildren(plotArea).find((el) => el.localName.endsWith('Chart'));
  if (!chartKindTag) return null;

  let kind: ChartKind = 'column';
  let stack: 'stacked' | 'percent' | undefined;
  let radar: 'lines' | 'filled' | undefined;

  switch (chartKindTag.localName) {
    case 'barChart':
    case 'bar3DChart': {
      const dir = firstByLocal(chartKindTag, 'barDir')?.getAttribute('val');
      kind = dir === 'bar' ? 'bar' : 'column';
      const grouping = firstByLocal(chartKindTag, 'grouping')?.getAttribute('val');
      if (grouping === 'stacked') stack = 'stacked';
      else if (grouping === 'percentStacked') stack = 'percent';
      break;
    }
    case 'lineChart':
    case 'line3DChart':
      kind = 'line';
      break;
    case 'areaChart':
    case 'area3DChart':
      kind = 'area';
      break;
    case 'pieChart':
    case 'pie3DChart':
      kind = 'pie';
      break;
    case 'doughnutChart':
      kind = 'doughnut';
      break;
    case 'scatterChart':
    case 'bubbleChart':
      kind = 'scatter';
      break;
    case 'radarChart':
      kind = 'line';
      radar = 'lines';
      break;
  }

  const titleEl = firstByLocal(doc, 'title');
  const titleText = titleEl
    ? allByLocal(titleEl, 't')
        .map((t) => t.textContent ?? '')
        .join('')
        .trim()
    : undefined;

  const serEls = localChildren(chartKindTag, 'ser');
  const categories: string[] = [];
  const series: ChartSeriesSpec[] = [];

  for (let sIdx = 0; sIdx < serEls.length; sIdx++) {
    const ser = serEls[sIdx]!;
    const tx = localChildren(ser, 'tx')[0];
    const serName =
      (tx ? allByLocal(tx, 'v')[0]?.textContent ?? allByLocal(tx, 't')[0]?.textContent : null)?.trim() ||
      `Series ${sIdx + 1}`;
    const spPr = localChildren(ser, 'spPr')[0];
    const color = readColorNode(spPr ? localChildren(spPr, 'solidFill')[0] ?? null : null, theme);

    if (categories.length === 0) {
      const catEl = localChildren(ser, 'cat')[0] ?? localChildren(ser, 'xVal')[0];
      if (catEl) {
        const pts = allByLocal(catEl, 'pt');
        for (const pt of pts) {
          categories.push((firstByLocal(pt, 'v')?.textContent ?? '').trim());
        }
      }
    }

    const valEl = localChildren(ser, 'val')[0] ?? localChildren(ser, 'yVal')[0];
    const values: Array<number | null> = [];
    if (valEl) {
      const pts = allByLocal(valEl, 'pt');
      for (const pt of pts) {
        const raw = Number(firstByLocal(pt, 'v')?.textContent ?? '');
        values.push(Number.isFinite(raw) ? raw : null);
      }
    }
    if (values.length > 0) {
      series.push({ name: serName, values, ...(color ? { color } : {}) });
    }
  }

  if (series.length === 0) return null;
  const maxLen = Math.max(...series.map((s) => s.values.length));
  while (categories.length < maxLen) categories.push(`${categories.length + 1}`);
  for (const s of series) {
    while (s.values.length < categories.length) s.values.push(null);
  }

  return {
    kind,
    ...(titleText ? { title: titleText } : {}),
    ...(stack ? { stack } : {}),
    ...(radar ? { radar } : {}),
    categories,
    series,
  };
}

function readSlideTransition(slideDoc: Document): { transition?: Transition; transitionStyle?: { as: StyledTransition } } {
  const tr = firstByLocal(slideDoc, 'transition');
  if (!tr) return {};
  for (const child of localChildren(tr)) {
    switch (child.localName) {
      case 'fade':
        return child.getAttribute('thruBlk') === '1'
          ? { transitionStyle: { as: 'black' } }
          : { transition: 'fade' };
      case 'push':
        return { transition: 'push' };
      case 'cover':
      case 'pull':
        return { transitionStyle: { as: 'cover' } };
      case 'wipe':
        return { transitionStyle: { as: 'wipe' } };
      case 'split':
        return { transitionStyle: { as: 'split' } };
      case 'diamond':
        return { transitionStyle: { as: 'diamond' } };
      case 'circle':
        return { transitionStyle: { as: 'circle' } };
      case 'wheel':
        return { transitionStyle: { as: 'clock' } };
      case 'blinds':
        return { transitionStyle: { as: 'blinds' } };
      case 'zoom':
        return { transitionStyle: { as: 'zoom' } };
      case 'cube':
        return { transitionStyle: { as: 'cube' } };
    }
  }
  return {};
}

export async function parsePptxFile(bytes: Uint8Array, filename: string): Promise<ImportedDeck> {
  if (isOleCompoundFile(bytes)) {
    throw new PptxImportError(filename.toLowerCase().endsWith('.ppt') ? 'old' : 'locked');
  }

  let zip: ZipArchive;
  try {
    zip = new ZipArchive(bytes);
  } catch (err) {
    if (err instanceof ZipReadError) {
      throw new PptxImportError(err.code === 'locked' ? 'locked' : err.code === 'too_large' ? 'big' : 'damaged');
    }
    throw new PptxImportError('damaged');
  }

  const presXml = await zip.readText('ppt/presentation.xml');
  if (!presXml) throw new PptxImportError('damaged');

  const presDoc = parseXml(presXml);
  const presRels = await readRels(zip, 'ppt/presentation.xml');
  const theme = await readTheme(zip);

  const sldSz = firstByLocal(presDoc, 'sldSz');
  const cxEmu = Number(sldSz?.getAttribute('cx') ?? 12192000);
  const cyEmu = Number(sldSz?.getAttribute('cy') ?? 6858000);
  const { size, width, height } = detectDeckSize(cxEmu, cyEmu);
  const sx = width / Math.max(1, cxEmu);
  const sy = height / Math.max(1, cyEmu);
  const ptScale = (height / (cyEmu / EMU_PER_INCH)) / 72;

  const sldIdEls = allByLocal(presDoc, 'sldId');
  if (sldIdEls.length === 0) throw new PptxImportError('empty');

  const noteMap = new Map<string, Set<number>>();
  const recordNote = (key: string, slideNumber: number): void => {
    let set = noteMap.get(key);
    if (!set) {
      set = new Set();
      noteMap.set(key, set);
    }
    set.add(slideNumber);
  };

  if (sldIdEls.length > MAX_IMPORT_SLIDES) {
    recordNote('Slides at the end were left out because the file was too long', MAX_IMPORT_SLIDES);
  }

  const assetsByPath = new Map<string, ImportedAsset>();
  const assets: ImportedAsset[] = [];
  const registerAsset = async (zipPath: string, slideNum: number): Promise<ImportedAsset | null> => {
    const existing = assetsByPath.get(zipPath);
    if (existing) return existing;
    const info = mimeForExt(zipPath);
    if (!info) return null;
    const mediaBytes = await zip.readBytes(zipPath);
    if (!mediaBytes) {
      recordNote('An image couldn\u2019t be read', slideNum);
      return null;
    }
    const baseName = zipPath.split('/').pop() ?? `media-${assets.length + 1}`;
    const token = `__import_asset_${assets.length + 1}__`;
    const asset: ImportedAsset = {
      token,
      name: baseName,
      mime: info.mime,
      bytes: mediaBytes,
      kind: info.kind,
    };
    assetsByPath.set(zipPath, asset);
    assets.push(asset);
    return asset;
  };

  const slides: Slide[] = [];
  const usedSlideIds = new Set<string>();

  const slideCount = Math.min(sldIdEls.length, MAX_IMPORT_SLIDES);
  for (let sIdx = 0; sIdx < slideCount; sIdx++) {
    const slideNum = sIdx + 1;
    const rId =
      sldIdEls[sIdx]!.getAttribute('r:id') ??
      sldIdEls[sIdx]!.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id');
    const rel = rId ? presRels.get(rId) : undefined;
    const slideId = newSlideId(usedSlideIds);
    usedSlideIds.add(slideId);

    const slideXml = rel ? await zip.readText(rel.target) : null;
    if (!slideXml || !rel) {
      recordNote('A slide couldn\u2019t be read and is blank', slideNum);
      slides.push({ id: slideId, hidden: false, style: { background: '#ffffff' }, children: [], notes: '' });
      continue;
    }

    const slideDoc = parseXml(slideXml);
    const slideRels = await readRels(zip, rel.target);
    const sldEl = slideDoc.documentElement;
    const hidden = sldEl.getAttribute('show') === '0';
    const slideStyle: StyleMap = { background: theme.colors.lt1 ?? '#ffffff', color: theme.colors.dk1 ?? '#141413' };

    const bgEl = firstByLocal(slideDoc, 'bg');
    if (bgEl) {
      const bgHex = readColorNode(firstByLocal(bgEl, 'solidFill'), theme);
      if (bgHex) slideStyle.background = bgHex;
    }

    const { transition, transitionStyle } = readSlideTransition(slideDoc);
    const trEl = firstByLocal(slideDoc, 'transition');
    const advTmRaw = trEl?.getAttribute('advTm');
    const advSec = advTmRaw && Number(advTmRaw) >= 1000 ? Math.round(Number(advTmRaw) / 1000) : undefined;

    const children: SlideNode[] = [];
    const spTree = firstByLocal(slideDoc, 'spTree');

    const processElements = async (parent: Element): Promise<void> => {
      for (const el of localChildren(parent)) {
        if (el.localName === 'grpSp') {
          await processElements(el);
          continue;
        }
        if (el.localName === 'sp') {
          const box = readXfrm(el, sx, sy);
          if (!box) continue;
          const spPr = localChildren(el, 'spPr')[0];
          const prst = spPr ? firstByLocal(spPr, 'prstGeom')?.getAttribute('prst') ?? null : null;
          const fillHex = spPr ? readColorNode(localChildren(spPr, 'solidFill')[0] ?? null, theme) : undefined;
          const ln = spPr ? localChildren(spPr, 'ln')[0] : null;
          const strokeHex = ln ? readColorNode(localChildren(ln, 'solidFill')[0] ?? null, theme) : undefined;
          const strokeW = ln?.getAttribute('w') ? Math.max(1, Math.round((Number(ln.getAttribute('w')) / 12700) * ptScale)) : undefined;
          const txBody = localChildren(el, 'txBody')[0];
          const textInfo = txBody ? extractParagraphs(txBody, theme, slideRels, ptScale) : null;

          const baseStyle: StyleMap = {
            position: 'absolute',
            left: `${box.x}px`,
            top: `${box.y}px`,
            width: `${box.w}px`,
            height: `${box.h}px`,
            ...(fillHex ? { background: fillHex } : {}),
            ...(strokeHex ? { border: `${strokeW ?? 2}px solid ${strokeHex}` } : {}),
            ...(box.rot ? { transform: `rotate(${box.rot}deg)` } : {}),
          };

          const hasText = Boolean(textInfo && textInfo.runs.length > 0);
          const shapeKind = mapPresetShape(prst);

          if (hasText && (!prst || prst === 'rect') && !fillHex && !strokeHex) {
            if (textInfo!.isList && textInfo!.items) {
              children.push({
                kind: 'list',
                tag: textInfo!.isList,
                style: {
                  ...baseStyle,
                  ...(textInfo!.fontSize ? { 'font-size': `${textInfo!.fontSize}px` } : { 'font-size': '28px' }),
                  ...(textInfo!.color ? { color: textInfo!.color } : {}),
                  ...(textInfo!.align ? { 'text-align': textInfo!.align } : {}),
                },
                items: textInfo!.items,
              });
            } else {
              const isHeading = (textInfo!.fontSize ?? 0) >= 40;
              const node: TextNode = {
                kind: 'text',
                tag: isHeading ? 'h2' : 'p',
                style: {
                  ...baseStyle,
                  ...(textInfo!.fontSize ? { 'font-size': `${textInfo!.fontSize}px` } : { 'font-size': '28px' }),
                  ...(textInfo!.color ? { color: textInfo!.color } : {}),
                  ...(textInfo!.align ? { 'text-align': textInfo!.align } : {}),
                },
                runs: textInfo!.runs,
              };
              children.push(node);
            }
          } else if (fillHex || strokeHex || hasText) {
            const shape: ShapeNode = {
              kind: 'shape',
              shape: shapeKind,
              style: baseStyle,
              ...(hasText
                ? {
                    label: {
                      kind: 'text',
                      tag: 'p',
                      style: {
                        ...(textInfo!.fontSize ? { 'font-size': `${textInfo!.fontSize}px` } : { 'font-size': '24px' }),
                        ...(textInfo!.color ? { color: textInfo!.color } : {}),
                        ...(textInfo!.align ? { 'text-align': textInfo!.align } : {}),
                      },
                      runs: textInfo!.runs,
                    },
                  }
                : {}),
            };
            children.push(shape);
          }
        } else if (el.localName === 'pic') {
          const box = readXfrm(el, sx, sy);
          if (!box) continue;
          const blip = firstByLocal(el, 'blip');
          const rId =
            blip?.getAttribute('r:embed') ??
            blip?.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'embed');
          const relImg = rId ? slideRels.get(rId) : undefined;
          const asset = relImg ? await registerAsset(relImg.target, slideNum) : null;
          if (!asset) continue;
          const cNvPr = firstByLocal(el, 'cNvPr');
          const alt = cNvPr?.getAttribute('descr') || cNvPr?.getAttribute('name') || '';

          // Check for audio/video media linked from this pic.
          const audioEl = firstByLocal(el, 'audioFile');
          const videoEl = firstByLocal(el, 'videoFile');
          const mediaRelId =
            audioEl?.getAttribute('r:link') ??
            audioEl?.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'link') ??
            videoEl?.getAttribute('r:link') ??
            videoEl?.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'link');
          const mediaRel = mediaRelId ? slideRels.get(mediaRelId) : undefined;
          const mediaAsset = mediaRel ? await registerAsset(mediaRel.target, slideNum) : null;

          const flip = box.flipH && box.flipV ? 'xy' : box.flipH ? 'x' : box.flipV ? 'y' : undefined;
          const imgNode: ImageNode = {
            kind: 'image',
            src: asset.token,
            alt,
            ...(flip ? { flip } : {}),
            ...(mediaAsset ? { video: { src: mediaAsset.token } } : {}),
            style: {
              position: 'absolute',
              left: `${box.x}px`,
              top: `${box.y}px`,
              width: `${box.w}px`,
              height: `${box.h}px`,
              'object-fit': 'cover',
              ...(box.rot ? { transform: `rotate(${box.rot}deg)` } : {}),
            },
          };
          children.push(imgNode);
        } else if (el.localName === 'cxnSp') {
          const box = readXfrm(el, sx, sy);
          if (!box) continue;
          const spPr = localChildren(el, 'spPr')[0];
          const ln = spPr ? localChildren(spPr, 'ln')[0] : null;
          const strokeHex = (ln ? readColorNode(localChildren(ln, 'solidFill')[0] ?? null, theme) : undefined) ?? '#141413';
          const strokeW = ln?.getAttribute('w') ? Math.max(1, Math.round((Number(ln.getAttribute('w')) / 12700) * ptScale)) : 2;
          const headStart = readHeadKind(ln ? localChildren(ln, 'headEnd')[0] ?? null : null);
          const headEnd = readHeadKind(ln ? localChildren(ln, 'tailEnd')[0] ?? null : null);
          const x1 = box.flipH ? box.x + box.w : box.x;
          const y1 = box.flipV ? box.y + box.h : box.y;
          const x2 = box.flipH ? box.x : box.x + box.w;
          const y2 = box.flipV ? box.y : box.y + box.h;
          const conn: ConnectorNode = {
            kind: 'connector',
            points: {
              x1: { value: x1, unit: 'px' },
              y1: { value: y1, unit: 'px' },
              x2: { value: x2, unit: 'px' },
              y2: { value: y2, unit: 'px' },
            },
            headStart,
            headEnd,
            route: 'straight',
            style: { color: strokeHex, 'border-width': `${strokeW}px` },
          };
          children.push(conn);
        } else if (el.localName === 'graphicFrame') {
          const box = readXfrm(el, sx, sy);
          if (!box) continue;
          const tblEl = firstByLocal(el, 'tbl');
          if (tblEl) {
            const trEls = localChildren(tblEl, 'tr');
            const rows: TableRow[] = [];
            for (let r = 0; r < trEls.length && r < LIMITS.tableRows; r++) {
              const tcEls = localChildren(trEls[r]!, 'tc');
              const cells: TableCell[] = [];
              for (let c = 0; c < tcEls.length && c < LIMITS.tableColumns; c++) {
                const tc = tcEls[c]!;
                if (tc.getAttribute('hMerge') === '1' || tc.getAttribute('vMerge') === '1') continue;
                const txBody = localChildren(tc, 'txBody')[0];
                const info = txBody ? extractParagraphs(txBody, theme, slideRels, ptScale) : null;
                const tcPr = localChildren(tc, 'tcPr')[0];
                const fill = tcPr ? readColorNode(localChildren(tcPr, 'solidFill')[0] ?? null, theme) : undefined;
                const colspan = Number(tc.getAttribute('gridSpan') ?? 1);
                const rowspan = Number(tc.getAttribute('rowSpan') ?? 1);
                cells.push({
                  tag: r === 0 ? 'th' : 'td',
                  runs: info?.runs.length ? info.runs : [{ text: '' }],
                  ...(colspan > 1 ? { colspan } : {}),
                  ...(rowspan > 1 ? { rowspan } : {}),
                  style: {
                    ...(fill ? { background: fill } : {}),
                    ...(info?.color ? { color: info.color } : {}),
                    ...(info?.fontSize ? { 'font-size': `${info.fontSize}px` } : {}),
                    ...(info?.align ? { 'text-align': info.align } : {}),
                  },
                });
              }
              if (cells.length > 0) rows.push({ style: {}, cells });
            }
            if (rows.length > 0) {
              const tableNode: TableNode = {
                kind: 'table',
                rows,
                style: {
                  position: 'absolute',
                  left: `${box.x}px`,
                  top: `${box.y}px`,
                  width: `${box.w}px`,
                  height: `${box.h}px`,
                  'font-size': '24px',
                },
              };
              children.push(tableNode);
            }
            continue;
          }

          const chartRef = firstByLocal(el, 'chart');
          if (chartRef) {
            const rId =
              chartRef.getAttribute('r:id') ??
              chartRef.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id');
            const chartRel = rId ? slideRels.get(rId) : undefined;
            const chartXml = chartRel ? await zip.readText(chartRel.target) : null;
            const parsedChart = chartXml ? readChartXml(chartXml, theme) : null;
            if (parsedChart) {
              const chartNode: ChartNode = {
                kind: 'chart',
                chart: parsedChart,
                style: {
                  position: 'absolute',
                  left: `${box.x}px`,
                  top: `${box.y}px`,
                  width: `${box.w}px`,
                  height: `${box.h}px`,
                },
              };
              children.push(chartNode);
            } else {
              recordNote('A chart couldn\u2019t be read', slideNum);
            }
          }
        }
      }
    };

    if (spTree) await processElements(spTree);

    // Speaker notes
    let notes = '';
    const notesRel = [...slideRels.values()].find((r) => r.type.endsWith('/notesSlide'));
    if (notesRel) {
      const notesXml = await zip.readText(notesRel.target);
      if (notesXml) {
        const notesDoc = parseXml(notesXml);
        const bodies = allByLocal(notesDoc, 'txBody');
        const lines: string[] = [];
        for (const body of bodies) {
          const text = allByLocal(body, 'p')
            .map((p) =>
              allByLocal(p, 't')
                .map((t) => t.textContent ?? '')
                .join(''),
            )
            .filter((line) => line.trim() !== '' && !/^\d+$/.test(line.trim()))
            .join('\n');
          if (text) lines.push(text);
        }
        notes = lines.join('\n').slice(0, LIMITS.notes);
      }
    }

    slides.push({
      id: slideId,
      hidden,
      ...(transition ? { transition } : {}),
      ...(transitionStyle ? { transitionStyle } : {}),
      ...(advSec ? { advance: advSec } : {}),
      style: slideStyle,
      children: children.slice(0, LIMITS.elements),
      notes,
    });
  }

  const title = filename.replace(/\.[^.]+$/, '') || 'Imported presentation';
  const summaryNotes: ImportSummaryNote[] = [...noteMap.entries()].map(([key, set]) => ({
    key,
    slides: [...set].sort((a, b) => a - b),
  }));

  return { title, size, slides, assets, notes: summaryNotes };
}
