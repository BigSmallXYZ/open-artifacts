/** The files of a run: inputs the daemon hands over by name, outputs written into `outDir` and nowhere else. */

import { readFile, stat, writeFile } from 'node:fs/promises';
import { basename, extname, join } from 'node:path';
import type { MediaCommandInput } from '@openartifactsai/protocol';
import { base64ToBytes } from './base64.ts';
import { MediaFailure } from './failure.ts';

/** An input file read: its bytes, type and name. */
export interface InputFile {
  name: string;
  path: string;
  mime: string;
  bytes: Uint8Array;
  /** The file's own name (what a multipart upload calls it). */
  fileName: string;
}

/** The input a request names (`audio: "audio"`), read; `invalid_request` when there is none or it is too large. */
export async function readInput(inputs: readonly MediaCommandInput[], name: string, most: number, what: string): Promise<InputFile> {
  const input = inputs.find((entry) => entry.name === name);
  if (!input) throw new MediaFailure('invalid_request', `${what}: no input named "${name}" was handed over.`);
  let size: number;
  try {
    size = (await stat(input.path)).size;
  } catch {
    throw new MediaFailure('invalid_request', `${what}: the file of input "${name}" cannot be read.`);
  }
  if (size > most) throw new MediaFailure('invalid_request', `${what}: ${Math.ceil(size / 1024 / 1024)} MB, more than the ${Math.floor(most / 1024 / 1024)} MB a call takes.`);
  const bytes = new Uint8Array(await readFile(input.path));
  const mime = input.mime || 'application/octet-stream';
  return { name: input.name, path: input.path, mime, bytes, fileName: uploadName(basename(input.path) || input.name, mime) };
}

/** The name a file is uploaded under: its own, with an extension from its type when it has none (vendors go by it). */
export function uploadName(fileName: string, mime: string): string {
  if (extname(fileName)) return fileName;
  const ext = extensionOf(mime, '');
  return ext ? `${fileName}.${ext}` : fileName;
}

/** The file extension of a MIME type, for the files a run writes. */
export function extensionOf(mime: string, fallback: string): string {
  const type = mime.split(';')[0]!.trim().toLowerCase();
  const known: Record<string, string> = {
    'audio/wav': 'wav',
    'audio/x-wav': 'wav',
    'audio/wave': 'wav',
    'audio/mpeg': 'mp3',
    'audio/mp3': 'mp3',
    'audio/mp4': 'm4a',
    'audio/x-m4a': 'm4a',
    'audio/aac': 'aac',
    'audio/webm': 'webm',
    'audio/ogg': 'ogg',
    'audio/flac': 'flac',
    'audio/x-flac': 'flac',
    'video/mp4': 'mp4',
    'video/webm': 'webm',
    'video/quicktime': 'mov',
    'image/png': 'png',
    'image/jpeg': 'jpg',
    'image/webp': 'webp',
    'image/gif': 'gif',
  };
  return known[type] ?? fallback;
}

/** Writes a file named `name` into `outDir`; its absolute path. */
export async function writeOut(outDir: string, name: string, bytes: Uint8Array): Promise<string> {
  if (name !== basename(name) || name.startsWith('.')) throw new Error(`not a file name: ${name}`);
  const path = join(outDir, name);
  await writeFile(path, bytes);
  return path;
}

/** The type of a picture from its first bytes (PNG, JPEG, WebP, GIF), or null. */
export function sniffImage(bytes: Uint8Array): string | null {
  if (bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return 'image/png';
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
  if (bytes.length >= 12 && String.fromCharCode(...bytes.subarray(0, 4)) === 'RIFF' && String.fromCharCode(...bytes.subarray(8, 12)) === 'WEBP') return 'image/webp';
  if (bytes.length >= 6 && String.fromCharCode(...bytes.subarray(0, 3)) === 'GIF') return 'image/gif';
  return null;
}

/** The type of a sound from its first bytes (MP3 with an ID3 tag or a frame sync, WAV), or null. */
export function sniffAudio(bytes: Uint8Array): string | null {
  if (bytes.length >= 3 && String.fromCharCode(...bytes.subarray(0, 3)) === 'ID3') return 'audio/mpeg';
  // A frame sync (11 bits set) with a layer (AAC's ADTS has none).
  if (bytes.length >= 2 && bytes[0] === 0xff && (bytes[1]! & 0xe0) === 0xe0 && (bytes[1]! & 0x06) !== 0) return 'audio/mpeg';
  if (bytes.length >= 12 && String.fromCharCode(...bytes.subarray(0, 4)) === 'RIFF' && String.fromCharCode(...bytes.subarray(8, 12)) === 'WAVE') return 'audio/wav';
  return null;
}

/** The type of a video from its first bytes (MP4, QuickTime, WebM), or null. */
export function sniffVideo(bytes: Uint8Array): string | null {
  if (bytes.length >= 12 && String.fromCharCode(...bytes.subarray(4, 8)) === 'ftyp') return String.fromCharCode(...bytes.subarray(8, 12)) === 'qt  ' ? 'video/quicktime' : 'video/mp4';
  if (bytes.length >= 4 && bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3) return 'video/webm';
  return null;
}

/** A file's type: what its bytes say, else what the vendor said when it is of the same family, else `fallback`. */
export function typeOf(bytes: Uint8Array, said: string | undefined, family: 'audio' | 'video', fallback: string): string {
  const sniffed = family === 'audio' ? sniffAudio(bytes) : sniffVideo(bytes);
  if (sniffed) return sniffed;
  const type = said?.split(';')[0]?.trim().toLowerCase();
  return type?.startsWith(`${family}/`) ? type : fallback;
}

/** Bytes from base64 (`upstream_error` when the vendor's answer holds none). */
export function fromBase64(data: unknown, label: string, what: string): Uint8Array {
  if (typeof data !== 'string' || !data) throw new MediaFailure('upstream_error', `${label} answered no ${what}.`);
  return base64ToBytes(data);
}
