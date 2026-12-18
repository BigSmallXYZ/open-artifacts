/**
 * The page type's `capture`: a web page mirrored into an artifact's folder. Headless Chrome (a fresh profile: no
 * cookies or sign-ins of anyone's) loads the page, scrolls to its end so lazy pictures load, takes screenshots screen
 * by screen, and runs the collector of `from-a-page.md` (capture-scripts.ts). Node then downloads every file the page
 * shows (`inPage`), with no cookies, checking each answer is the kind of file it stands for (an HTML error page is
 * never kept as a picture), within limits per file, in all and in time; rewrites each stylesheet's `url(…)` and
 * `@import` to the local copies; and the page rewrites its own rendered markup the same way (REWRITE).
 *
 * Nothing is written here: {@link captureWebPage} answers the files and the page, and the action (frame/capture-action.ts)
 * writes them. Node only, and this computer only: a hosted site never imports it.
 */

import { createHash } from 'node:crypto';
import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { posix } from 'node:path';
import { OpenArtifactsError } from '@openartifactsai/protocol';
import { COLLECTOR, HOLD, REWRITE } from './capture-scripts.ts';
import { withChromePage, type ChromePage } from './snapshot.ts';

/** The limits of one capture. */
export interface CaptureLimits {
  /** One file, bytes: 16 MiB, the most a Cloudflare site takes. */
  fileBytes: number;
  /** All the files together, bytes. */
  totalBytes: number;
  /** How many files. */
  files: number;
  /** The whole capture, Chrome's start included, ms. Under the daemon's 90 s for an action. */
  timeoutMs: number;
  /** One download, ms. */
  fetchMs: number;
  /** Screenshots, one per screen from the top. */
  screens: number;
  /** Downloads at once. */
  concurrency: number;
}

export const CAPTURE_LIMITS: CaptureLimits = {
  fileBytes: 16 * 1024 * 1024,
  totalBytes: 100 * 1024 * 1024,
  files: 400,
  timeoutMs: 65_000,
  fetchMs: 20_000,
  screens: 12,
  concurrency: 6,
};

/** What a downloaded file is, by its answer. */
export type FileKind = 'stylesheet' | 'script' | 'font' | 'image' | 'media' | 'track' | 'other' | 'html' | 'json';

/** Where each kind goes under `assets/`. */
export const KIND_DIRS: Record<string, string> = {
  stylesheet: 'css',
  script: 'js',
  font: 'fonts',
  image: 'img',
  media: 'media',
  track: 'media',
  other: 'files',
};

/** What the collector answers. */
export interface Collected {
  url: string;
  title: string;
  lang: string;
  svgs: number;
  canvases: number;
  sheets: { href: string | null; rules?: number; unreadable?: true }[];
  inPage: string[];
  cssOnly: string[];
  fetched: string[];
}

/** A file the capture keeps. */
export interface CapturedFile {
  /** Its path in the artifact's folder, `assets/<kind>/<name>`. */
  path: string;
  url: string;
  kind: FileKind;
  bytes: Buffer;
}

/** A file the capture did not keep, and why (`reason` is a code, `detail` says it in words). */
export interface LeftOut {
  url: string;
  reason:
    | 'css_only'
    | 'embedded_page'
    | 'private_address'
    | 'too_large'
    | 'total_limit'
    | 'file_limit'
    | 'http_error'
    | 'not_a_file'
    | 'wrong_type'
    | 'failed'
    | 'timeout'
    | 'not_saved';
  detail: string;
}

export interface CaptureRequest {
  source: string;
  width: number;
  height: number;
  /**
   * Whether the capture may write a file at this path of the artifact's folder: `free` (nothing there, or a file an
   * earlier capture wrote and nobody changed since), or the bytes of what is there now (another file: kept unless it is
   * the same bytes).
   */
  existing(path: string): 'free' | Buffer;
  limits?: Partial<CaptureLimits>;
}

export interface CaptureOutcome {
  /** Where the page ended up (after redirects). */
  url: string;
  title: string;
  lang: string;
  svgs: number;
  canvases: number;
  /** The rendered page, every reference relative to the artifact's folder (as index.html's are), its scripts off. */
  html: string;
  files: CapturedFile[];
  leftOut: LeftOut[];
  /** PNGs, one per screen from the top. */
  shots: Buffer[];
  collected: Collected;
  /** Other requests the browser made (the page's data, its API, tracking): not files the page shows. */
  otherRequests: string[];
  notes: string[];
}

const sleep = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms));
const MB = (n: number): string => `${(n / 1024 / 1024).toFixed(1)} MB`;
/** An address without its `#fragment`: one file. */
export const fileKey = (url: string): string => url.split('#')[0]!;

// ---- what a file is ------------------------------------------------------------------------------------------------

const ascii = (bytes: Buffer, from: number, to: number): string => bytes.subarray(from, to).toString('latin1');

/** What a downloaded file is, by its first bytes and its `Content-Type`. */
export function classify(bytes: Buffer, contentType: string): FileKind {
  const type = contentType.split(';')[0]!.trim().toLowerCase();
  const b = bytes;
  if (b.length >= 8 && b[0] === 0x89 && ascii(b, 1, 4) === 'PNG') return 'image';
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image';
  if (ascii(b, 0, 4) === 'GIF8' || ascii(b, 0, 2) === 'BM') return 'image';
  if (ascii(b, 0, 4) === 'RIFF' && ascii(b, 8, 12) === 'WEBP') return 'image';
  if (ascii(b, 0, 4) === 'RIFF' && ascii(b, 8, 12) === 'WAVE') return 'media';
  if (b.length >= 4 && b[0] === 0 && b[1] === 0 && b[2] === 1 && b[3] === 0) return 'image'; // .ico
  if (ascii(b, 4, 8) === 'ftyp') return /^(avif|avis|heic|heix|mif1|msf1)$/.test(ascii(b, 8, 12)) ? 'image' : 'media';
  if (['wOFF', 'wOF2', 'OTTO', 'true', 'ttcf'].includes(ascii(b, 0, 4))) return 'font';
  if (b.length >= 4 && b[0] === 0 && b[1] === 1 && b[2] === 0 && b[3] === 0) return 'font';
  if (b.length >= 4 && b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) return 'media'; // WebM
  if (['OggS', 'fLaC'].includes(ascii(b, 0, 4)) || ascii(b, 0, 3) === 'ID3') return 'media';
  const head = b.subarray(0, 2048).toString('utf8').replace(/^\uFEFF/, '').trimStart();
  if (/^<(!doctype\s+html|html[\s>]|head[\s>]|body[\s>])/i.test(head)) return 'html';
  if (/^(<\?xml[^>]*>\s*)?(<!--[\s\S]*?-->\s*)*(<!doctype\s+svg[^>]*>\s*)?<svg[\s>]/i.test(head) || type === 'image/svg+xml') return 'image';
  if (head.startsWith('WEBVTT') || type === 'text/vtt') return 'track';
  if (type === 'text/html' || type === 'application/xhtml+xml') return 'html';
  if (type === 'application/json' || type.endsWith('+json')) return 'json';
  if (type === 'text/css') return 'stylesheet';
  if (/(java|ecma)script/.test(type)) return 'script';
  if (type.startsWith('image/')) return 'image';
  if (type.startsWith('font/') || /^application\/(x-)?font-|^application\/vnd\.ms-fontobject$/.test(type)) return 'font';
  if (type.startsWith('video/') || type.startsWith('audio/')) return 'media';
  return 'other';
}

/** Whether a file of `kind` may stand where `expected` was named (a stylesheet, a font, a picture, a script). */
function fits(kind: FileKind, expected: Expect | undefined, contentType: string): FileKind | null {
  const textual = /^(text\/plain|application\/octet-stream|binary\/octet-stream)?$/i.test(contentType.split(';')[0]!.trim());
  if (kind === 'html' || kind === 'json') return null;
  // A picture, a video or a file of no known kind: text there is an error message, not the file.
  if (!expected) return kind === 'other' && /^text\//i.test(contentType) ? null : kind;
  if (expected === 'stylesheet') return kind === 'stylesheet' || (kind === 'other' && textual) ? 'stylesheet' : null;
  if (expected === 'script') return kind === 'script' || (kind === 'other' && textual) ? 'script' : null;
  if (expected === 'font') return kind === 'font' || (kind === 'other' && textual) ? 'font' : null;
  if (expected === 'image') return kind === 'image' ? 'image' : null;
  return kind;
}

type Expect = 'stylesheet' | 'script' | 'font' | 'image';

// ---- names ---------------------------------------------------------------------------------------------------------

const EXTENSIONS: Record<string, string> = {
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/gif': '.gif',
  'image/webp': '.webp',
  'image/avif': '.avif',
  'image/svg+xml': '.svg',
  'image/x-icon': '.ico',
  'image/vnd.microsoft.icon': '.ico',
  'image/bmp': '.bmp',
  'font/woff2': '.woff2',
  'font/woff': '.woff',
  'font/ttf': '.ttf',
  'font/otf': '.otf',
  'application/font-woff': '.woff',
  'application/font-woff2': '.woff2',
  'application/vnd.ms-fontobject': '.eot',
  'text/css': '.css',
  'text/javascript': '.js',
  'application/javascript': '.js',
  'application/x-javascript': '.js',
  'video/mp4': '.mp4',
  'video/webm': '.webm',
  'audio/mpeg': '.mp3',
  'audio/ogg': '.ogg',
  'audio/wav': '.wav',
  'text/vtt': '.vtt',
};

/** The extensions each kind may keep from its address. */
const KIND_EXTENSIONS: Record<string, string[]> = {
  stylesheet: ['.css'],
  script: ['.js', '.mjs', '.cjs'],
  font: ['.woff2', '.woff', '.ttf', '.otf', '.eot', '.ttc'],
  image: ['.png', '.jpg', '.jpeg', '.gif', '.webp', '.avif', '.svg', '.ico', '.bmp', '.heic', '.jxl', '.apng'],
  media: ['.mp4', '.webm', '.mov', '.m4v', '.ogv', '.mp3', '.m4a', '.ogg', '.oga', '.wav', '.flac', '.aac', '.opus'],
  track: ['.vtt', '.srt'],
};

/** The extension a file gets from its first bytes, when its name has none of its kind's. */
function sniffedExtension(bytes: Buffer, kind: FileKind): string | null {
  if (kind === 'image') {
    if (bytes[0] === 0x89) return '.png';
    if (bytes[0] === 0xff) return '.jpg';
    if (ascii(bytes, 0, 4) === 'GIF8') return '.gif';
    if (ascii(bytes, 8, 12) === 'WEBP') return '.webp';
    if (ascii(bytes, 4, 8) === 'ftyp') return '.avif';
    if (bytes[0] === 0 && bytes[2] === 1) return '.ico';
    if (/<svg[\s>]/i.test(bytes.subarray(0, 2048).toString('utf8'))) return '.svg';
  }
  if (kind === 'font') return ({ wOF2: '.woff2', wOFF: '.woff', OTTO: '.otf' } as Record<string, string>)[ascii(bytes, 0, 4)] ?? '.ttf';
  if (kind === 'media' && ascii(bytes, 4, 8) === 'ftyp') return '.mp4';
  if (kind === 'media' && bytes[0] === 0x1a) return '.webm';
  return null;
}

const RESERVED_WINDOWS = /^(con|prn|aux|nul|com\d|lpt\d)$/i;

/**
 * A file's name in its folder: the last part of its address (or of an address in its query, as an image service's
 * `?url=/images/hero.png`), letters, digits, `.`, `_` and `-` only, with an extension of its kind.
 */
export function fileNameFor(address: string, kind: FileKind, contentType: string, bytes: Buffer = Buffer.alloc(0)): string {
  const url = new URL(address);
  const last = (path: string): string => {
    const parts = path.split('/').filter(Boolean);
    try {
      return decodeURIComponent(parts.at(-1) ?? '');
    } catch {
      return parts.at(-1) ?? '';
    }
  };
  const allowed = KIND_EXTENSIONS[kind] ?? [];
  const extOf = (name: string): string => (name.match(/\.[A-Za-z0-9]{1,6}$/)?.[0] ?? '').toLowerCase();
  let name = last(url.pathname);
  if (!allowed.includes(extOf(name))) {
    for (const value of url.searchParams.values()) {
      const inner = last(value.split('?')[0]!);
      if (allowed.includes(extOf(inner))) {
        name = inner;
        break;
      }
    }
  }
  let ext = extOf(name);
  let stem = ext ? name.slice(0, -ext.length) : name;
  if (!allowed.includes(ext) && kind !== 'other') {
    stem = name;
    ext = EXTENSIONS[contentType.split(';')[0]!.trim().toLowerCase()] ?? sniffedExtension(bytes, kind) ?? (allowed[0] ?? '');
  }
  stem = stem.replace(/[^A-Za-z0-9._-]+/g, '-').replace(/-{2,}/g, '-').replace(/^[-._]+|[-._]+$/g, '');
  if (!stem) stem = kind === 'stylesheet' ? 'style' : kind === 'script' ? 'script' : 'file';
  if (RESERVED_WINDOWS.test(stem)) stem = `f-${stem}`;
  return `${stem.slice(0, 80)}${ext.replace(/[^A-Za-z0-9.]/g, '')}`;
}

/** `name` with a short hash of `address` before its extension: another file of the same name. */
function hashedName(name: string, address: string): string {
  const hash = createHash('sha256').update(address).digest('hex').slice(0, 8);
  const dot = name.lastIndexOf('.');
  return dot > 0 ? `${name.slice(0, dot)}-${hash}${name.slice(dot)}` : `${name}-${hash}`;
}

// ---- stylesheets ---------------------------------------------------------------------------------------------------

/** One reference in a stylesheet: where its address is in the text, and what it names. */
interface CssReference {
  start: number;
  end: number;
  value: string;
  expect: Expect;
}

const CSS_REFERENCE = /@import\s+(?:url\(\s*(['"]?)([^'")]+)\1\s*\)|(['"])([^'"]+)\3)|url\(\s*(['"]?)([^'")]+)\5\s*\)/g;

/** The addresses a stylesheet names: `@import` (a stylesheet), a `url(…)` in `@font-face` (a font), any other (a picture). */
export function cssReferences(text: string): CssReference[] {
  const faces: [number, number][] = [];
  for (const m of text.matchAll(/@font-face\s*\{[^}]*\}/gi)) faces.push([m.index!, m.index! + m[0].length]);
  const out: CssReference[] = [];
  for (const m of text.matchAll(CSS_REFERENCE)) {
    const value = m[2] ?? m[4] ?? m[6]!;
    if (/^\s*(data:|#)/i.test(value)) continue;
    const at = m.index! + m[0].lastIndexOf(value);
    const expect: Expect = m[0].startsWith('@') ? 'stylesheet' : faces.some(([a, b]) => m.index! > a && m.index! < b) ? 'font' : 'image';
    out.push({ start: at, end: at + value.length, value, expect });
  }
  return out;
}

/** Each reference of a stylesheet at `sheetUrl` rewritten by `to` (given its absolute address); `null` keeps the text. */
export function rewriteCss(text: string, sheetUrl: string, to: (absolute: string) => string | null): string {
  let out = '';
  let at = 0;
  for (const ref of cssReferences(text)) {
    let absolute: string;
    try {
      absolute = new URL(ref.value.trim(), sheetUrl).href;
    } catch {
      continue;
    }
    const replacement = to(absolute);
    if (replacement === null) continue;
    out += text.slice(at, ref.start) + replacement;
    at = ref.end;
  }
  return out + text.slice(at);
}

// ---- where a file is -----------------------------------------------------------------------------------------------

/** Whether `ip` is this computer or its local network: loopback, private, link-local, shared or unspecified. */
export function isPrivateAddress(ip: string): boolean {
  const mapped = ip.toLowerCase().match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
  if (mapped) return isPrivateAddress(mapped[1]!);
  if (isIP(ip) === 4) {
    const [a, b] = ip.split('.').map(Number) as [number, number];
    return a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127);
  }
  if (isIP(ip) === 6) {
    const low = ip.toLowerCase();
    return low === '::' || low === '::1' || /^f[cd]/.test(low) || /^fe[89ab]/.test(low);
  }
  return false;
}

/** Whether `hostname` is, or resolves to, an address of this computer or its local network (unresolved: no). */
export async function privateHost(hostname: string): Promise<boolean> {
  const host = hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (host === 'localhost' || host.endsWith('.localhost')) return true;
  if (isIP(host)) return isPrivateAddress(host);
  try {
    return (await lookup(host, { all: true })).some((entry) => isPrivateAddress(entry.address));
  } catch {
    return false;
  }
}

// ---- the capture ---------------------------------------------------------------------------------------------------

/** Counts the page's requests under way, to wait until the network has been quiet a moment. */
function networkWatch(page: ChromePage): { quiet(maxMs: number): Promise<void> } {
  const open = new Set<string>();
  let last = Date.now();
  page.on((method, params) => {
    const id = String(params.requestId ?? '');
    if (method === 'Network.requestWillBeSent') open.add(id);
    else if (method === 'Network.loadingFinished' || method === 'Network.loadingFailed') open.delete(id);
    else return;
    last = Date.now();
  });
  return {
    async quiet(maxMs) {
      const until = Date.now() + maxMs;
      while (Date.now() < until) {
        if (open.size === 0 && Date.now() - last >= 600) return;
        await sleep(100);
      }
    },
  };
}

interface Download {
  url: string;
  expect?: Expect;
}

interface Fetched {
  status: number;
  contentType: string;
  bytes: Buffer;
}

/**
 * Downloads `url` with no cookies, up to `maxBytes` (`too_large` past it), following at most 5 redirects to http(s)
 * addresses, each of which `blocked` may refuse (`private_address`).
 */
async function fetchFile(
  url: string, headers: Record<string, string>, maxBytes: number, timeoutMs: number, blocked: (address: string) => Promise<boolean>,
): Promise<Fetched | 'too_large' | 'private_address'> {
  const signal = AbortSignal.timeout(Math.max(1000, timeoutMs));
  let address = url;
  let response: Response;
  for (let hop = 0; ; hop++) {
    if (await blocked(address)) return 'private_address';
    response = await fetch(address, { headers, redirect: 'manual', credentials: 'omit', signal });
    const location = response.status >= 300 && response.status < 400 ? response.headers.get('location') : null;
    if (!location) break;
    await response.body?.cancel().catch(() => undefined);
    if (hop >= 5) throw new Error('too many redirects');
    const next = new URL(location, address);
    if (next.protocol !== 'http:' && next.protocol !== 'https:') throw new Error(`redirected to a ${next.protocol} address`);
    address = next.href;
  }
  const length = Number(response.headers.get('content-length') ?? '');
  if (Number.isFinite(length) && length > maxBytes) {
    await response.body?.cancel().catch(() => undefined);
    return 'too_large';
  }
  const chunks: Buffer[] = [];
  let size = 0;
  if (response.body) {
    const reader = response.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) {
        await reader.cancel().catch(() => undefined);
        return 'too_large';
      }
      chunks.push(Buffer.from(value));
    }
  }
  return { status: response.status, contentType: response.headers.get('content-type') ?? '', bytes: Buffer.concat(chunks) };
}

/** Loads `request.source` in a fresh headless Chrome and answers the page and its files (nothing is written). */
export async function captureWebPage(chrome: string, request: CaptureRequest): Promise<CaptureOutcome> {
  const limits = { ...CAPTURE_LIMITS, ...request.limits };
  const started = Date.now();
  const deadline = started + limits.timeoutMs;
  const notes: string[] = [];
  const leftOut: LeftOut[] = [];
  const leave = (url: string, reason: LeftOut['reason'], detail: string): void => void leftOut.push({ url, reason, detail });

  return withChromePage(chrome, { width: request.width, height: request.height, timeoutMs: limits.timeoutMs + 5000, timeoutMessage: 'the page took too long' }, async (page) => {
    // The page's own Content-Security-Policy would refuse the capture's scripts their DOMParser (Trusted Types).
    await page.send('Page.setBypassCSP', { enabled: true });
    await page.send('Network.enable');
    const network = networkWatch(page);
    const loaded = page.loaded();
    const navigated = (await page.send('Page.navigate', { url: request.source })) as { errorText?: string };
    if (navigated.errorText) throw new OpenArtifactsError('failed', `${request.source} did not load: ${navigated.errorText}.`, { status: 502 });
    await Promise.race([loaded, sleep(15_000)]);
    await network.quiet(5000);

    // Down to the end in steps, so lazy pictures and on-scroll parts load, then back to the top.
    const scrollUntil = Math.min(Date.now() + 20_000, deadline - 40_000);
    for (let step = 0; step < 120 && Date.now() < scrollUntil; step++) {
      const atEnd = await page.evaluate('window.scrollBy(0, Math.round(innerHeight * 0.85)), window.scrollY + innerHeight >= document.documentElement.scrollHeight - 2');
      await sleep(150);
      if (atEnd === true) break;
    }
    await network.quiet(4000);
    await page.evaluate('window.scrollTo(0, 0), 1');
    await sleep(400);

    // The collector and what the capture needs besides; the rendered page is held in the page for the rewrite.
    const collectedText = await page.evaluate(COLLECTOR);
    const heldText = await page.evaluate(HOLD);
    if (typeof collectedText !== 'string' || typeof heldText !== 'string') throw new OpenArtifactsError('failed', `${request.source}: the page could not be read.`, { status: 502 });
    const collected = JSON.parse(collectedText) as Collected;
    const held = JSON.parse(heldText) as { url: string; base: string; agent: string; contentType: string; status: number; frames: string[]; scripts: string[]; height: number };
    if (!/^https?:/i.test(held.url)) throw new OpenArtifactsError('failed', `${request.source} did not load (Chrome shows ${held.url.split(':')[0]}:).`, { status: 502 });
    if (held.contentType !== 'text/html' && held.contentType !== 'application/xhtml+xml') {
      throw new OpenArtifactsError('invalid_argument', `${request.source} is not a web page (${held.contentType}).`, { status: 400 });
    }
    if (held.status >= 400) {
      throw new OpenArtifactsError('failed', `${request.source} answered HTTP ${held.status}: nothing was captured.`, {
        status: 502,
        fix: 'A site may refuse a headless browser. Open the page in a browser of your own and follow from-a-page.md, or ask the person to save the page.',
      });
    }
    if (held.url !== fileKey(request.source)) notes.push(`The page moved to ${held.url}.`);

    // Screenshots, one per screen from the top.
    const shots: Buffer[] = [];
    const screens = Math.max(1, Math.ceil(held.height / request.height));
    for (let i = 0; i < Math.min(screens, limits.screens) && Date.now() < deadline - 30_000; i++) {
      await page.evaluate(`window.scrollTo(0, ${i * request.height}), 1`);
      await sleep(i === 0 ? 200 : 350);
      const { data } = (await page.send('Page.captureScreenshot', { format: 'png' })) as { data: string };
      shots.push(Buffer.from(data, 'base64'));
    }
    if (screens > shots.length) notes.push(`The page is ${screens} screens long: the screenshots show the first ${shots.length}.`);
    await page.evaluate('window.scrollTo(0, 0), 1');

    // ---- downloads ----
    const shown = new Set([...collected.inPage, ...collected.fetched].map(fileKey));
    const frames = new Set(held.frames.map(fileKey));
    const scripts = new Set(held.scripts.map(fileKey));
    const sheets = new Set(collected.sheets.map((s) => s.href).filter((h): h is string => !!h).map(fileKey));
    const queued = new Map<string, Download>();
    let wave: Download[] = [];
    const enqueue = (address: string, expect?: Expect): void => {
      const key = fileKey(address);
      if (queued.has(key)) return;
      if (!/^https?:/i.test(key)) return;
      const item = { url: key, ...(expect ? { expect } : {}) };
      queued.set(key, item);
      wave.push(item);
    };
    for (const address of collected.inPage) {
      const key = fileKey(address);
      if (frames.has(key) && !sheets.has(key) && !scripts.has(key)) {
        if (!queued.has(key)) leave(key, 'embedded_page', 'An embedded page (iframe): it stays at its own address.');
        queued.set(key, { url: key });
        continue;
      }
      enqueue(key, sheets.has(key) ? 'stylesheet' : scripts.has(key) ? 'script' : undefined);
    }
    for (const address of collected.cssOnly) {
      leave(fileKey(address), 'css_only', 'Named only by stylesheet rules that match nothing on this page (a hover, another width, the site\'s other pages): left at its address in the stylesheet.');
    }
    const origin = new URL(held.url).origin;
    // A page on the internet that names a file on this computer or its network gets nothing from there, as Chrome's
    // own Private Network Access refuses it; a page that is itself here (a local server) may.
    const sourceIsLocal = await privateHost(new URL(held.url).hostname);
    const hosts = new Map<string, Promise<boolean>>();
    const blocked = (address: string): Promise<boolean> => {
      if (sourceIsLocal) return Promise.resolve(false);
      const host = new URL(address).hostname;
      if (!hosts.has(host)) hosts.set(host, privateHost(host));
      return hosts.get(host)!;
    };
    const headers = (expect?: Expect): Record<string, string> => ({
      'User-Agent': held.agent,
      Referer: `${origin}/`,
      Accept: expect === 'stylesheet' ? 'text/css,*/*;q=0.1' : expect === 'image' ? 'image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8' : '*/*',
    });
    const kept: { url: string; kind: FileKind; contentType: string; bytes: Buffer }[] = [];
    let total = 0;
    const downloadUntil = deadline - 8000;
    const fetchOne = async (item: Download): Promise<void> => {
      const left = downloadUntil - Date.now();
      if (left <= 1000) return leave(item.url, 'timeout', 'The capture ran out of time before this file.');
      if (kept.length >= limits.files) return leave(item.url, 'file_limit', `The capture keeps at most ${limits.files} files.`);
      let got: Fetched | 'too_large' | 'private_address';
      try {
        got = await fetchFile(item.url, headers(item.expect), limits.fileBytes, Math.min(limits.fetchMs, left), blocked);
      } catch (error) {
        const timedOut = error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError');
        return leave(item.url, timedOut ? 'timeout' : 'failed', timedOut ? 'The download took too long.' : `The download failed: ${error instanceof Error ? (error.cause instanceof Error ? error.cause.message : error.message) : String(error)}.`);
      }
      if (got === 'private_address') return leave(item.url, 'private_address', 'On this computer or its local network, named by a page that is not (or redirected there): not downloaded.');
      if (got === 'too_large') return leave(item.url, 'too_large', `Over ${MB(limits.fileBytes)}, the most one file may have (a Cloudflare site refuses bigger files).`);
      if (got.status < 200 || got.status > 299) return leave(item.url, 'http_error', `The server answered HTTP ${got.status}.`);
      const kind = classify(got.bytes, got.contentType);
      const as = fits(kind, item.expect, got.contentType);
      if (!as) {
        return kind === 'html' || kind === 'json'
          ? leave(item.url, 'not_a_file', `The server answered with ${kind === 'html' ? 'an HTML page' : 'JSON'} (${got.contentType || 'no type'}), not the file the page names: an error or sign-in page.`)
          : leave(item.url, 'wrong_type', `Named as ${item.expect === 'image' ? 'a picture' : `a ${item.expect}`}, but the server sent ${got.contentType || 'a file of no type'}.`);
      }
      if (total + got.bytes.length > limits.totalBytes) return leave(item.url, 'total_limit', `The capture keeps at most ${MB(limits.totalBytes)} in all.`);
      total += got.bytes.length;
      kept.push({ url: item.url, kind: as, contentType: got.contentType, bytes: got.bytes });
      if (as === 'stylesheet') {
        for (const ref of cssReferences(got.bytes.toString('utf8'))) {
          let absolute: string;
          try {
            absolute = fileKey(new URL(ref.value.trim(), item.url).href);
          } catch {
            continue;
          }
          // An @import is part of the sheet; a font or a picture only when the page shows it (or the browser loaded it).
          if (ref.expect === 'stylesheet' || shown.has(absolute)) enqueue(absolute, ref.expect);
        }
      }
    };
    while (wave.length) {
      const current = wave;
      wave = [];
      let next = 0;
      const worker = async (): Promise<void> => {
        while (next < current.length) await fetchOne(current[next++]!);
      };
      await Promise.all(Array.from({ length: Math.min(limits.concurrency, current.length) }, worker));
    }

    // ---- names, then the stylesheets and the page pointed at them ----
    // In the order the page names them, so the same page gives the same names.
    const order = [...queued.keys()];
    kept.sort((a, b) => order.indexOf(a.url) - order.indexOf(b.url));
    const taken = new Set<string>();
    const local = new Map<string, string>();
    const files: CapturedFile[] = [];
    for (const file of kept) {
      const dir = `assets/${KIND_DIRS[file.kind] ?? 'files'}`;
      const name = fileNameFor(file.url, file.kind, file.contentType, file.bytes);
      let path = `${dir}/${name}`;
      const free = (candidate: string): boolean => {
        if (taken.has(candidate.toLowerCase())) return false;
        const there = request.existing(candidate);
        // A stylesheet's bytes change below, so only a file an earlier capture wrote may be written over.
        return there === 'free' || (file.kind !== 'stylesheet' && there.equals(file.bytes));
      };
      if (!free(path)) path = `${dir}/${hashedName(name, file.url)}`;
      taken.add(path.toLowerCase());
      local.set(file.url, path);
      files.push({ path, url: file.url, kind: file.kind, bytes: file.bytes });
    }
    for (const file of files) {
      if (file.kind !== 'stylesheet') continue;
      const from = posix.dirname(file.path);
      const text = rewriteCss(file.bytes.toString('utf8').replace(/^\uFEFF/, ''), file.url, (absolute) => {
        const hash = absolute.includes('#') ? absolute.slice(absolute.indexOf('#')) : '';
        const path = local.get(fileKey(absolute));
        return path ? posix.relative(from, path) + hash : absolute;
      });
      file.bytes = Buffer.from(text, 'utf8');
    }
    const rewritten = await page.evaluate(`${REWRITE}(${JSON.stringify(Object.fromEntries(local))})`);
    if (typeof rewritten !== 'string') throw new OpenArtifactsError('failed', `${request.source}: the page could not be rewritten.`, { status: 500 });
    const { html, left } = JSON.parse(rewritten) as { html: string; left: string[] };
    const listed = new Set(leftOut.map((l) => l.url));
    for (const address of left) {
      if (!listed.has(fileKey(address))) leave(fileKey(address), 'not_saved', 'Not among the files the page shows: it stays at its address.');
      listed.add(fileKey(address));
    }
    const otherRequests = collected.fetched.filter((address) => !local.has(fileKey(address)));
    return { url: held.url, title: collected.title, lang: collected.lang, svgs: collected.svgs, canvases: collected.canvases, html, files, leftOut, shots, collected, otherRequests, notes };
  });
}
