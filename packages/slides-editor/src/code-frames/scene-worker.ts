/**
 * Builds the isolated Web Worker script that evaluates a slide's code frame
 * (`<x-embed>` calling `frame({ draw, words, from })`) together with optional
 * shared helpers from `project/scene.js`.
 *
 * The worker receives a transferred `OffscreenCanvas` (or draws command batches
 * onto a local 2D context) and runs without DOM, network, storage, or parent
 * window access.
 */

export interface SceneWorkerOptions {
  width: number;
  height: number;
  sceneJs: string;
  frameCode: string;
  slideId: string;
  fromSlideId?: string;
}

/** Extracts JS body from `<x-embed>` HTML (inline `<script>` body or bare JS calling `frame(...)`). */
export function extractFrameScript(html: string): string {
  const scripts: string[] = [];
  const re = /<script\b[^>]*>([\s\S]*?)<\/script>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html)) !== null) {
    if (m[1]?.trim()) scripts.push(m[1]);
  }
  return scripts.length > 0 ? scripts.join('\n') : html;
}

/** Generates the standalone blob-worker source for one code frame. */
export function buildSceneWorkerSource(opts: SceneWorkerOptions): string {
  const W = Math.max(1, Math.round(opts.width));
  const H = Math.max(1, Math.round(opts.height));
  const preamble = `
"use strict";
const W = ${W};
const H = ${H};
const TAU = Math.PI * 2;
const clamp = (v, lo = 0, hi = 1) => (v < lo ? lo : v > hi ? hi : v);
const lerp = (a, b, t) => a + (b - a) * t;
const seg = (t, a, b) => (b <= a ? (t >= b ? 1 : 0) : clamp((t - a) / (b - a), 0, 1));
const ease = {
  linear: (t) => clamp(t),
  in: (t) => { const c = clamp(t); return c * c * c; },
  out: (t) => { const c = 1 - clamp(t); return 1 - c * c * c; },
  inOut: (t) => { const c = clamp(t); return c < 0.5 ? 4 * c * c * c : 1 - Math.pow(-2 * c + 2, 3) / 2; },
  back: (t) => { const c = clamp(t); const s = 1.70158; return 1 + (s + 1) * Math.pow(c - 1, 3) + s * Math.pow(c - 1, 2); },
};
function rng(seed = 1) {
  let s = (Math.floor(seed) >>> 0) || 1;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function noise(x, y = 0, z = 0) {
  const hash = (a, b, c) => {
    let h = Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263) + Math.imul(c | 0, 2147483647);
    h = (h ^ (h >>> 13)) >>> 0;
    h = Math.imul(h, 1274126177) >>> 0;
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
  const fx = x - ix, fy = y - iy, fz = z - iz;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy), w = fz * fz * (3 - 2 * fz);
  const n000 = hash(ix, iy, iz), n100 = hash(ix + 1, iy, iz);
  const n010 = hash(ix, iy + 1, iz), n110 = hash(ix + 1, iy + 1, iz);
  const n001 = hash(ix, iy, iz + 1), n101 = hash(ix + 1, iy, iz + 1);
  const n011 = hash(ix, iy + 1, iz + 1), n111 = hash(ix + 1, iy + 1, iz + 1);
  return lerp(
    lerp(lerp(n000, n100, u), lerp(n010, n110, u), v),
    lerp(lerp(n001, n101, u), lerp(n011, n111, u), v),
    w,
  );
}
function layer(w = W, h = H) {
  const c = new OffscreenCanvas(Math.max(1, Math.round(w)), Math.max(1, Math.round(h)));
  return { canvas: c, ctx: c.getContext('2d') };
}
let registered = null;
let sharedAnyMove = null;
function frame(spec) {
  registered = spec && typeof spec === 'object' ? spec : null;
}
function anyMove(fn) {
  sharedAnyMove = typeof fn === 'function' ? fn : null;
}
function twins(fromMap, toMap, t) {
  const out = {};
  if (!fromMap || !toMap) return out;
  for (const id of Object.keys(toMap)) {
    const a = fromMap[id];
    const b = toMap[id];
    if (!a || !b) continue;
    out[id] = {
      x: lerp(a.x - b.x, 0, t),
      y: lerp(a.y - b.y, 0, t),
      scale: lerp((a.w || 1) / (b.w || 1), 1, t),
    };
  }
  return out;
}
// Restrict ambient network and dynamic code APIs inside the frame worker.
for (const blocked of ['fetch', 'XMLHttpRequest', 'WebSocket', 'EventSource', 'importScripts']) {
  try { Object.defineProperty(self, blocked, { value: undefined, configurable: false }); } catch {}
}
`;

  const runner = `
let canvas = null;
let ctx = null;
let wordBoxes = {};
let fromWordBoxes = {};
let slideId = ${JSON.stringify(opts.slideId)};
let fromSlideId = ${JSON.stringify(opts.fromSlideId ?? '')};

function buildState(t, dt, moving, moveT) {
  const poses = {};
  const api = {
    t, dt, W, H, moving, moveT, slideId, fromSlideId,
    boxes: wordBoxes,
    fromBoxes: fromWordBoxes,
    word(id, pose) {
      if (id && pose && typeof pose === 'object') poses[id] = pose;
    },
    twins(p) {
      const m = twins(fromWordBoxes, wordBoxes, p === undefined ? moveT : p);
      for (const [k, v] of Object.entries(m)) poses[k] = v;
      return m;
    },
  };
  return { api, poses };
}

self.onmessage = (ev) => {
  const msg = ev.data;
  if (!msg || typeof msg !== 'object') return;
  if (msg.type === 'init') {
    canvas = msg.canvas || null;
    ctx = canvas ? canvas.getContext('2d') : null;
    wordBoxes = msg.boxes || {};
    fromWordBoxes = msg.fromBoxes || {};
    self.postMessage({ type: 'ready', hasFrame: Boolean(registered) });
    return;
  }
  if (msg.type === 'boxes') {
    wordBoxes = msg.boxes || {};
    if (msg.fromBoxes) fromWordBoxes = msg.fromBoxes;
    return;
  }
  if (msg.type === 'render') {
    if (!ctx || !registered) {
      self.postMessage({ type: 'frame', seq: msg.seq, poses: {} });
      return;
    }
    try {
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, W, H);
      const { api, poses } = buildState(msg.t || 0, msg.dt || 0, Boolean(msg.moving), msg.moveT ?? 1);
      if (msg.moving && registered.from && typeof registered.from === 'function') {
        registered.from(ctx, api);
      } else if (msg.moving && sharedAnyMove) {
        sharedAnyMove(ctx, api);
      } else if (typeof registered.draw === 'function') {
        registered.draw(ctx, api);
      }
      if (typeof registered.words === 'function') {
        registered.words(api);
      }
      ctx.restore();
      self.postMessage({ type: 'frame', seq: msg.seq, poses });
    } catch (err) {
      try { ctx.restore(); } catch {}
      self.postMessage({ type: 'error', message: String(err && err.message ? err.message : err) });
    }
  }
};
`;

  return [preamble, opts.sceneJs || '', opts.frameCode || '', runner].join('\n;\n');
}
