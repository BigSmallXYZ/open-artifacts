import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { recordStrokeReplay } from '../src/stroke-replay.ts';
import { paintWetStroke, wetLayout, type WetStroke, type WetPainting } from '../src/wet-strokes.ts';

const points = Array.from({ length: 21 }, (_, i) => [i * 10, 6]).flat();
const contact = (force: (n: number) => number) => points.flatMap((_, i) => (i % 2 === 0 ? [force(i / 2), i * 5, 0, 0] : []));
const record = (force: (n: number) => number) => {
  const data = recordStrokeReplay(points, contact(force), { size: 20, seed: 374, pen: true, zoom: 1 });
  assert.ok(data);
  return data;
};
const stroke: WetStroke = { points, width: 20, color: '#234a92', brush: 'marker' };
const weight = (painting: WetPainting, x: number) => {
  const col = Math.round((x - painting.left) * painting.wide / painting.w);
  let sum = 0;
  for (let row = 0; row < painting.tall; row++) sum += painting.rgba[(row * painting.wide + col) * 4 + 3]!;
  return sum;
};

describe('brush pixels from a recorded pen gesture', () => {
  it('aligns pressure with the run and keeps it through a file round trip', () => {
    const traced = { ...stroke, wet: record(i => i < 10 ? 0.01 : 1) };
    const layout = wetLayout(traced, { x: -10, y: -8, scale: 2 }, 1, 'light');
    assert.equal(layout.seed, 374);
    assert.equal(layout.brush.factors?.length, layout.run.length);
    const image = paintWetStroke(traced, 1, 2, 'light');
    assert.ok(image);
    assert.ok(weight(image, 165) > 1.6 * weight(image, 40));
    const read: WetStroke = JSON.parse(JSON.stringify(traced));
    assert.deepEqual(paintWetStroke(read, 2, 2, 'light'), image, 'a copied recording keeps its grain');
  });

  it('fits very long diagonals to a bounded surface before allocating pixels', () => {
    const huge = { ...stroke, points: [-1e6, -1e6, 1e6, 1e6] };
    assert.equal(paintWetStroke(huge, 1, Infinity, 'light'), undefined);
    const painting = paintWetStroke(huge, 1, 2, 'light');
    assert.ok(painting);
    assert.ok(painting.wide <= 2048 && painting.tall <= 2048);
    assert.ok(painting.left <= -1e6 && painting.left + painting.w >= 1e6);
    assert.ok(painting.rgba.some((value, index) => index % 4 === 3 && value > 0));
  });

  it('uses the visible line after a cut, without restoring discarded ink', () => {
    const short = { ...stroke, points: points.slice(0, 8) };
    const previous = { ...short, wet: record(() => 1) };
    assert.deepEqual(paintWetStroke(previous, 3, 2, 'light'), paintWetStroke(short, 3, 2, 'light'));
  });

  it('uses pressures on a drawing in the same way as on the board', () => {
    const wet = record(i => i < 10 ? 0.03 : 0.96);
    const edit = { tool: 'fill', style: 'marker', color: '#234a92', size: 1, unit: 1, seed: wet.seed, zoom: wet.zoom, pen: true, points: wet.points } as const;
    const image = paintWetStroke({ ...stroke, edit }, 35, 1, 'light');
    assert.ok(image);
    assert.ok(weight(image, 165) > 1.5 * weight(image, 40));
  });
});
