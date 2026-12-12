/**
 * Brush strokes in wet paint: a crayon, marker or brush stroke laid as
 * pixels by the painted looks' brush (`look-paint/brush.ts`) along its
 * smoothed line, the paper's tooth breaking it up.
 *
 * A stroke's seed (from its id) picks its hair grain, the wobble of its
 * width and where it sits on the paper's tooth, measured from its first
 * point; so the same stroke at the same scale gives the same pixels
 * wherever it lies, and a stroke being drawn matches the one it becomes.
 *
 * Paint is laid in tiles, each pixel from the whole run, so tiles meet
 * without a seam; however often a stroke goes over a tile, all of it is
 * laid.
 */

import { smoothStrokeLine } from './brush-strokes.ts';
import type { LookPoint } from './drawn-svg/look-geometry.ts';
import { brushOf, brushRun, type Brush } from './look-paint/brush.ts';
import { noiseTile, sampleNoise, seedFromText, textureTile } from './look-paint/noise.ts';
import type { Patch } from './look-paint/raster.ts';
import type { StrokeBrush } from './schema.ts';
import { brushInkColor, type ColorScheme } from './theme.ts';

/** The brushes painted wet. */
export const WET_BRUSHES = ['pencil', 'marker', 'watercolor'] as const;
export type WetBrush = (typeof WET_BRUSHES)[number];

/** True for a brush painted wet (the highlighter and the plain pen are not). */
export function isWetBrush(brush: StrokeBrush | undefined): brush is WetBrush {
  return brush === 'pencil' || brush === 'marker' || brush === 'watercolor';
}

/** A stroke's paint seed: its id hashed to 16 bits. */
export function wetStrokeSeed(id: string): number {
  return seedFromText(id) & 0xffff;
}

/**
 * How one brush paints. Lengths along the line are per board unit, so a
 * stroke looks alike at every scale; `alpha` turns the paint left on a
 * pixel into its opacity.
 */
interface WetLook {
  /** The brush, without its size, softness, taper and grain lengths. */
  brush: Partial<Brush>;
  /** Width of the soft edge: a share of the half width, at least `softPx` pixels. */
  softShare: number;
  softPx: number;
  /** Swell-in and thin-out length, in widths. */
  taper: number;
  /** Hair grain along the line and width wobble, cycles per board unit. */
  along: number;
  pace: number;
  /** Opacity: the paint's body, how much of it follows the paint left, the soft edge's extra and the most it reaches. */
  body: number;
  grain: number;
  rim: number;
  most: number;
  /** Slow blooms in the paint: how strong, and their noise cells per board unit. */
  bloom: number;
  bloomCells: number;
}

const WET_LOOKS: Readonly<Record<WetBrush, WetLook>> = {
  /** A crayon: dry, the paper's tooth showing through. */
  pencil: {
    brush: { colour: 1, strength: 1, hairs: 0.2, across: 5, tooth: 0.62, vary: 0.08 },
    softShare: 0.12,
    softPx: 0.9,
    taper: 1.1,
    along: 0.5,
    pace: 0.02,
    body: 0.66,
    grain: 0.45,
    rim: 0,
    most: 0.94,
    bloom: 0,
    bloomCells: 0,
  },
  /** A felt marker: even ink with faint streaks along the stroke. */
  marker: {
    brush: { colour: 1, strength: 1, hairs: 0.05, across: 10, tooth: 0.05, vary: 0.03 },
    softShare: 0.08,
    softPx: 1,
    taper: 0.35,
    along: 0.02,
    pace: 0.01,
    body: 0.86,
    grain: 0.6,
    rim: 0,
    most: 0.9,
    bloom: 0,
    bloomCells: 0,
  },
  /** A loaded brush: a thin wash that swells and thins, blooming, its pigment gathering along the edges. */
  watercolor: {
    brush: { colour: 1, strength: 0.95, hairs: 0.1, across: 3, tooth: 0.16, vary: 0.2 },
    softShare: 0.16,
    softPx: 1.4,
    taper: 1.4,
    along: 0.4,
    pace: 0.007,
    body: 0.36,
    grain: 0.4,
    rim: 0.42,
    most: 0.78,
    bloom: 0.11,
    bloomCells: 0.05,
  },
};

/** Paper tooth under every brush, noise cells per board unit. */
const TOOTH_CELLS = 1;
/** Opacity on a dark board, as a share of a light one. */
const DARK_SHARE = 0.95;
/** Side of a tile paint is laid in, pixels. */
const TILE = 128;
/** Longest side of a painting, pixels; a bigger one is painted at a coarser scale. */
export const MAX_WET_PX = 2048;
/** How far apart run points are: a share of the half width, kept between these many pixels. */
const RUN_SPACING = { share: 0.15, least: 1, most: 5 };
/** A run shorter than this share of its half width is painted as a dot. */
const DOT_SHARE = 0.6;

/** Everything needed to lay one stroke's paint on a grid of pixels. */
export interface WetLayout {
  /** The run, in pixels. */
  run: LookPoint[];
  brush: Brush;
  /** Picks the hair grain and the wobble (16 bits). */
  seed: number;
  /** How far paint reaches past the run, pixels. */
  reach: number;
  /** The paper's tooth and where the grid sits on it. */
  tooth: Float32Array;
  grain: readonly [number, number];
  rgb: readonly [number, number, number];
  dark: boolean;
  look: WetBrush;
  /** Pixels per board unit. */
  scale: number;
}

/** What a stroke's paint is laid from. Points are flat `[x0, y0, x1, y1, ...]`. */
export interface WetStroke {
  points: readonly number[];
  width: number;
  color: string;
  brush: WetBrush;
}

/** Where the pixel grid sits: the board point at its pixel (0, 0) and its pixels per board unit. */
export interface WetGrid {
  x: number;
  y: number;
  scale: number;
}

/** A `#rgb` or `#rrggbb` color as channels from 0 to 255 (black for anything else). */
function hexChannels(color: string): [number, number, number] {
  const hex = /^#([\da-f]{3}|[\da-f]{6})$/i.exec(color.trim())?.[1];
  if (hex === undefined) return [0, 0, 0];
  const full = hex.length === 3 ? [...hex].map((digit) => digit + digit).join('') : hex;
  return [parseInt(full.slice(0, 2), 16), parseInt(full.slice(2, 4), 16), parseInt(full.slice(4, 6), 16)];
}

/** The nearest power of two to a scale, so tooth textures come in a few sizes. */
function scaleStep(scale: number): number {
  return 2 ** Math.max(-4, Math.min(4, Math.round(Math.log2(scale))));
}

/** Readies the paper and grain textures wet paint at `scale` uses, so the first stroke does not wait for them. */
export function warmWetPaint(scale: number): void {
  textureTile('tooth', TOOTH_CELLS / scaleStep(scale));
  noiseTile('tooth');
  noiseTile('cloud');
}

/** A ring of points round `[x, y]` (a little over one turn, so its ends overlap), for a stroke too short to be a line. */
function dotRing(x: number, y: number, radius: number): LookPoint[] {
  return Array.from({ length: 17 }, (_, index): LookPoint => {
    const angle = (index / 12) * Math.PI * 2;
    return [x + Math.cos(angle) * radius, y + Math.sin(angle) * radius];
  });
}

/** A line walked in steps of `spacing` (its last point kept), so the brush's wobble bends smoothly. */
function evenlySpaced(line: readonly LookPoint[], spacing: number): LookPoint[] {
  const first = line[0];
  if (first === undefined) return [];
  const run: LookPoint[] = [first];
  let carried = 0;
  for (let index = 1; index < line.length; index++) {
    const [ax, ay] = line[index - 1]!;
    const [bx, by] = line[index]!;
    const length = Math.hypot(bx - ax, by - ay);
    let at = spacing - carried;
    for (; at <= length; at += spacing) run.push([ax + ((bx - ax) * at) / length, ay + ((by - ay) * at) / length]);
    carried = length - (at - spacing);
  }
  const last = line[line.length - 1]!;
  if (carried > spacing * 0.3) run.push(last);
  else if (run.length > 1) run[run.length - 1] = last;
  return run;
}

function runLength(run: readonly LookPoint[]): number {
  let total = 0;
  for (let index = 1; index < run.length; index++) total += Math.hypot(run[index]![0] - run[index - 1]![0], run[index]![1] - run[index - 1]![1]);
  return total;
}

/**
 * How `stroke` is laid on `grid`: its line smoothed and spaced in pixels,
 * the brush for its width, and the tooth offset that keeps its grain
 * fixed to its first point. `seed` is {@link wetStrokeSeed}.
 */
export function wetLayout(stroke: WetStroke, grid: WetGrid, seed: number, scheme: ColorScheme): WetLayout {
  const look = WET_LOOKS[stroke.brush];
  const { scale } = grid;
  const half = (stroke.width / 2) * scale;
  const soft = Math.max(look.softPx, half * look.softShare);
  const spacing = Math.min(RUN_SPACING.most, Math.max(RUN_SPACING.least, half * RUN_SPACING.share));
  let run = evenlySpaced(smoothStrokeLine(stroke.points, spacing / scale).map(([x, y]): LookPoint => [(x - grid.x) * scale, (y - grid.y) * scale]), spacing);
  const total = runLength(run);
  const dot = run.length > 0 && total < half * DOT_SHARE;
  const radius = Math.max(0.6, half * 0.12);
  if (dot) run = dotRing(run[0]![0], run[0]![1], radius);
  const brush = brushOf({
    ...look.brush,
    half: dot ? Math.max(0.5, half - radius) : half,
    soft,
    taper: dot ? 0 : Math.min(look.taper * stroke.width * scale, 0.3 * total),
    along: look.along / scale,
    pace: look.pace / scale,
  });
  const anchor = [((stroke.points[0] ?? 0) - grid.x) * scale, ((stroke.points[1] ?? 0) - grid.y) * scale];
  const step = scaleStep(scale);
  const offset = [(seed * 37) & 511, ((seed >> 5) * 53) & 511];
  return {
    run,
    brush,
    seed,
    reach: half * (1 + (look.brush.vary ?? 0)) + soft + 2,
    tooth: textureTile('tooth', TOOTH_CELLS / step),
    grain: [offset[0]! - Math.round(anchor[0]!), offset[1]! - Math.round(anchor[1]!)],
    rgb: hexChannels(brushInkColor(stroke.brush, stroke.color, scheme)),
    dark: scheme === 'dark',
    look: stroke.brush,
    scale,
  };
}

/** The pixel box paint can reach from run points `from` on (`[x0, y0, x1, y1]`, not cut to anything). */
export function wetLayoutBox(layout: WetLayout, from = 0): [number, number, number, number] {
  const box: [number, number, number, number] = [Infinity, Infinity, -Infinity, -Infinity];
  for (let index = Math.max(0, from); index < layout.run.length; index++) {
    const [x, y] = layout.run[index]!;
    box[0] = Math.min(box[0], x);
    box[1] = Math.min(box[1], y);
    box[2] = Math.max(box[2], x);
    box[3] = Math.max(box[3], y);
  }
  return [Math.floor(box[0] - layout.reach), Math.floor(box[1] - layout.reach), Math.ceil(box[2] + layout.reach), Math.ceil(box[3] + layout.reach)];
}

let scratch: { strength: Float32Array; cover: Float32Array } | undefined;

/** Paint left on one tile of the grid, as strength and cover. */
function layTile(layout: WetLayout, patch: Patch): { strength: Float32Array; cover: Float32Array } {
  const size = patch.wide * patch.tall;
  if (scratch === undefined || scratch.strength.length < size) scratch = { strength: new Float32Array(TILE * TILE), cover: new Float32Array(TILE * TILE) };
  const strength = scratch.strength.subarray(0, size);
  const cover = scratch.cover.subarray(0, size);
  strength.fill(0);
  cover.fill(0);
  brushRun(layout.run, layout.brush, layout.seed, { patch, strength, cover, tooth: layout.tooth, grain: layout.grain }, Infinity);
  return { strength, cover };
}

/**
 * The paint of a layout over `patch` (pixels of its grid), as RGBA rows:
 * the ink color, each pixel as opaque as the paint left on it.
 */
export function layWetPaint(layout: WetLayout, patch: Patch): Uint8ClampedArray<ArrayBuffer> {
  const look = WET_LOOKS[layout.look];
  const rgba = new Uint8ClampedArray(patch.wide * patch.tall * 4);
  const [r, g, b] = layout.rgb;
  const share = layout.dark ? DARK_SHARE : 1;
  const blooms = noiseTile('cloud');
  const bloomStep = look.bloomCells / layout.scale;
  for (let ty = 0; ty < patch.tall; ty += TILE)
    for (let tx = 0; tx < patch.wide; tx += TILE) {
      const tile: Patch = { x: patch.x + tx, y: patch.y + ty, wide: Math.min(TILE, patch.wide - tx), tall: Math.min(TILE, patch.tall - ty) };
      const { strength, cover } = layTile(layout, tile);
      for (let row = 0; row < tile.tall; row++)
        for (let column = 0; column < tile.wide; column++) {
          const at = row * tile.wide + column;
          const covered = cover[at]!;
          if (covered <= 0.002) continue;
          const paint = strength[at]! / Math.max(covered, 1e-3);
          let body = look.body + look.grain * (paint - 1);
          if (look.bloom > 0) body += look.bloom * sampleNoise(blooms, (tile.x + column + layout.grain[0]) * bloomStep, (tile.y + row + layout.grain[1]) * bloomStep);
          const alpha = Math.min(look.most, covered * body + look.rim * 4 * covered * (1 - covered)) * share;
          if (alpha <= 0) continue;
          const out = ((ty + row) * patch.wide + tx + column) * 4;
          rgba[out] = r;
          rgba[out + 1] = g;
          rgba[out + 2] = b;
          rgba[out + 3] = alpha * 255;
        }
    }
  return rgba;
}

/** A stroke's wet painting: where it sits (board units from the stroke's position) and its pixels (RGBA rows). */
export interface WetPainting {
  left: number;
  top: number;
  w: number;
  h: number;
  wide: number;
  tall: number;
  rgba: Uint8ClampedArray<ArrayBuffer>;
}

/**
 * Paints a stroke at `scale` pixels per board unit (coarser when it would
 * be over {@link MAX_WET_PX} across); `undefined` when it has no points.
 */
export function paintWetStroke(stroke: WetStroke, seed: number, scale: number, scheme: ColorScheme): WetPainting | undefined {
  if (stroke.points.length < 2 || !(scale > 0)) return undefined;
  let fitted = scale;
  for (;;) {
    const layout = wetLayout(stroke, { x: 0, y: 0, scale: fitted }, seed, scheme);
    const [x0, y0, x1, y1] = wetLayoutBox(layout);
    const [wide, tall] = [x1 - x0, y1 - y0];
    if (Math.max(wide, tall) > MAX_WET_PX && fitted > 1 / 64) {
      fitted /= 2;
      continue;
    }
    const rgba = layWetPaint(layout, { x: x0, y: y0, wide, tall });
    return { left: x0 / fitted, top: y0 / fitted, w: wide / fitted, h: tall / fitted, wide, tall, rgba };
  }
}
