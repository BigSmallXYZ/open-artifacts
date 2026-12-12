import type { BoxGeometry, WetGrid } from '@openartifactsai/whiteboard-core';

/** Only the short-lived fringe of a wash is sampled on this smaller grid. */
export interface WashArea extends BoxGeometry {
  wide: number;
  tall: number;
}

export interface Wash {
  area: WashArea;
  rgb: readonly [number, number, number];
  moisture: Float32Array;
}

/** Distance from the start of a new stroke to the preceding wash, in screen pixels. */
export function startsNearWash(area: WashArea, points: readonly number[], zoom: number): boolean {
  const [x, y] = points;
  const gap = 420 / zoom;
  return x > area.x - gap && y > area.y - gap && x < area.x + area.w + gap && y < area.y + area.h + gap;
}

export function washArea(box: readonly [number, number, number, number], grid: WetGrid, canvas: { width: number; height: number }, half: number): WashArea | undefined {
  const margin = Math.ceil(half * 0.35) + 2;
  const x = Math.max(0, box[0] - margin);
  const y = Math.max(0, box[1] - margin);
  const w = Math.min(canvas.width, box[2] + margin) - x;
  const h = Math.min(canvas.height, box[3] + margin) - y;
  if (w <= 0 || h <= 0) return undefined;
  const scale = Math.min(1, 640 / Math.max(w, h), 360 / Math.sqrt(w * h));
  return { x: grid.x + x / grid.scale, y: grid.y + y / grid.scale, w: w / grid.scale, h: h / grid.scale, wide: Math.ceil(w * scale), tall: Math.ceil(h * scale) };
}

/** The last wash can feed the next where their damp edges touch, even across zoom changes. */
function dampness(first: Wash, x: number, y: number): number {
  const { area } = first;
  const i = Math.floor(((x - area.x) * area.wide) / area.w);
  const j = Math.floor(((y - area.y) * area.tall) / area.h);
  return i < 0 || j < 0 || i >= area.wide || j >= area.tall ? 0 : first.moisture[j * area.wide + i]!;
}

/** Diffuse along one axis with a sliding window, treating the surrounding paper as dry. */
function spread(source: Float32Array, target: Float32Array, rows: number, length: number, stride: number, step: number, radius: number): void {
  const span = 2 * radius + 1;
  for (let row = 0; row < rows; row++) {
    const offset = row * stride;
    let sum = 0;
    for (let at = -radius; at < length; at++) {
      if (at + radius < length) sum += source[offset + (at + radius) * step]!;
      if (at > radius) sum -= source[offset + (at - radius - 1) * step]!;
      if (at >= 0) target[offset + at * step] = sum / span;
    }
  }
}

/** Turn a copy of the stroke's pixels into the bloom alone. The stroke underneath stays untouched. */
export function watercolorBloom(pixels: Uint8ClampedArray, area: WashArea, rgb: Wash['rgb'], halfWidth: number, previous?: Wash): Wash {
  const { wide, tall } = area;
  const radius = Math.max(1, Math.min(6, Math.round((halfWidth * wide * 0.22) / area.w)));
  const moisture = new Float32Array(wide * tall);
  const across = new Float32Array(wide * tall);
  for (let i = 0; i < moisture.length; i++) moisture[i] = pixels[i * 4 + 3]! / 255;
  spread(moisture, across, tall, wide, wide, 1, radius);
  spread(across, moisture, wide, tall, 1, wide, radius);
  for (let i = 0; i < moisture.length; i++) {
    const water = moisture[i]!;
    const offset = 4 * i;
    if (water < 0.003) {
      pixels[offset + 3] = 0;
      continue;
    }
    const x = area.x + (((i % wide) + 0.5) * area.w) / wide;
    const y = area.y + ((Math.floor(i / wide) + 0.5) * area.h) / tall;
    const contact = previous === undefined ? 0 : dampness(previous, x, y);
    const mix = contact / (water + contact);
    for (let channel = 0; channel < 3; channel++) {
      const fresh = rgb[channel]!;
      pixels[offset + channel] = fresh + ((previous?.rgb[channel] ?? fresh) - fresh) * mix;
    }
    const rim = water * (1 - pixels[offset + 3]! / 255);
    pixels[offset + 3] = 255 * (rim + Math.min(water, contact) * 0.65);
  }
  return { area, rgb, moisture };
}
