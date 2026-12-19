/**
 * Sandboxed code-frame runner for live canvas rendering and offline still capture
 * (`drawForFile` used by thumbnails, print, PDF, PPTX, HTML, and reduced motion).
 */

import { analyzeFlashSamples, meanLuminance, type FlashSample } from './flash-analysis.ts';
import { buildSceneWorkerSource, extractFrameScript } from './scene-worker.ts';
import type { WordBox, WordPose } from './words.ts';

export interface CodeFrameRunOptions {
  canvas: HTMLCanvasElement;
  width: number;
  height: number;
  sceneJs: string;
  html: string;
  slideId: string;
  fromSlideId?: string;
  playing: boolean;
  stillTime?: number;
  getBoxes?: () => Record<string, WordBox>;
  onPoses?: (poses: Record<string, WordPose>) => void;
  onFlash?: () => void;
  onError?: (message: string) => void;
}

export interface CodeFrameHandle {
  dispose(): void;
  updateBoxes(): void;
}

/** Runs a code frame on `canvas` inside a dedicated blob Web Worker. */
export function startCodeFrame(opts: CodeFrameRunOptions): CodeFrameHandle {
  const { width, height } = opts;
  opts.canvas.width = Math.max(1, Math.round(width));
  opts.canvas.height = Math.max(1, Math.round(height));

  if (typeof Worker === 'undefined' || typeof opts.canvas.transferControlToOffscreen !== 'function') {
    return { dispose() {}, updateBoxes() {} };
  }

  const frameCode = extractFrameScript(opts.html);
  const source = buildSceneWorkerSource({
    width,
    height,
    sceneJs: opts.sceneJs,
    frameCode,
    slideId: opts.slideId,
    fromSlideId: opts.fromSlideId,
  });

  const blob = new Blob([source], { type: 'application/javascript' });
  const url = URL.createObjectURL(blob);
  const worker = new Worker(url);
  const offscreen = opts.canvas.transferControlToOffscreen();

  const state = {
    disposed: false,
    ready: false,
    inFlight: false,
    seq: 0,
    rafId: 0,
    startMs: 0,
    lastMs: 0,
  };
  const samples: FlashSample[] = [];
  const probe = typeof document !== 'undefined' ? document.createElement('canvas') : null;
  if (probe) {
    probe.width = 24;
    probe.height = 14;
  }
  const probeCtx = probe?.getContext('2d', { willReadFrequently: true }) ?? null;

  const sampleFlash = (nowMs: number): void => {
    if (!probeCtx) return;
    try {
      probeCtx.drawImage(opts.canvas, 0, 0, 24, 14);
      const data = probeCtx.getImageData(0, 0, 24, 14).data;
      samples.push({ timeMs: nowMs, luminance: meanLuminance(data) });
      while (samples.length > 90) samples.shift();
      if (analyzeFlashSamples(samples).flashing) {
        opts.onFlash?.();
        dispose();
      }
    } catch {
      // Cross-origin or detached canvas: skip flash sampling.
    }
  };

  const tick = (nowMs: number): void => {
    if (state.disposed || !state.ready) return;
    if (!state.startMs) {
      state.startMs = nowMs;
      state.lastMs = nowMs;
    }
    if (!state.inFlight) {
      state.inFlight = true;
      const t = opts.playing ? (nowMs - state.startMs) / 1000 : (opts.stillTime ?? 0);
      const dt = opts.playing ? Math.min(0.1, (nowMs - state.lastMs) / 1000) : 0;
      state.lastMs = nowMs;
      worker.postMessage({ type: 'render', seq: ++state.seq, t, dt, moving: false, moveT: 1 });
    }
    if (opts.playing) {
      state.rafId = requestAnimationFrame(tick);
    }
  };

  worker.onmessage = (ev: MessageEvent) => {
    if (state.disposed) return;
    const msg = ev.data as { type?: string; poses?: Record<string, WordPose>; message?: string };
    if (msg.type === 'ready') {
      state.ready = true;
      if (opts.playing) state.rafId = requestAnimationFrame(tick);
      else tick(performance.now());
    } else if (msg.type === 'frame') {
      state.inFlight = false;
      if (msg.poses) opts.onPoses?.(msg.poses);
      if (opts.playing) sampleFlash(performance.now());
    } else if (msg.type === 'error' && msg.message) {
      state.inFlight = false;
      opts.onError?.(msg.message);
    }
  };

  worker.onerror = (ev) => {
    if (!state.disposed) opts.onError?.(ev.message || 'Code frame error');
  };

  worker.postMessage(
    {
      type: 'init',
      canvas: offscreen,
      boxes: opts.getBoxes?.() ?? {},
    },
    [offscreen],
  );

  const dispose = (): void => {
    if (state.disposed) return;
    state.disposed = true;
    if (state.rafId) cancelAnimationFrame(state.rafId);
    worker.terminate();
    URL.revokeObjectURL(url);
  };

  return {
    dispose,
    updateBoxes() {
      if (!state.disposed && state.ready) {
        worker.postMessage({ type: 'boxes', boxes: opts.getBoxes?.() ?? {} });
      }
    },
  };
}

/** Renders a single static still PNG data URL of a code frame for thumbnails, print, PDF, PPTX, and HTML exports. */
export async function drawCodeFrameStill(opts: {
  width: number;
  height: number;
  sceneJs: string;
  html: string;
  slideId: string;
  time?: number;
}): Promise<string | null> {
  if (typeof document === 'undefined' || typeof Worker === 'undefined') return null;
  const w = Math.max(1, Math.round(opts.width));
  const h = Math.max(1, Math.round(opts.height));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  if (typeof canvas.transferControlToOffscreen !== 'function') return null;

  const source = buildSceneWorkerSource({
    width: w,
    height: h,
    sceneJs: opts.sceneJs,
    frameCode: extractFrameScript(opts.html),
    slideId: opts.slideId,
  });
  const blob = new Blob([source], { type: 'application/javascript' });
  const url = URL.createObjectURL(blob);
  const worker = new Worker(url);
  const offscreen = canvas.transferControlToOffscreen();

  return await new Promise<string | null>((resolve) => {
    let settled = false;
    const finish = (dataUrl: string | null): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      worker.terminate();
      URL.revokeObjectURL(url);
      resolve(dataUrl);
    };
    const timer = setTimeout(() => finish(null), 2500);
    worker.onmessage = (ev: MessageEvent) => {
      const msg = ev.data as { type?: string };
      if (msg.type === 'ready') {
        worker.postMessage({ type: 'render', seq: 1, t: opts.time ?? 0, dt: 0, moving: false, moveT: 1 });
      } else if (msg.type === 'frame') {
        try {
          finish(canvas.toDataURL('image/png'));
        } catch {
          finish(null);
        }
      } else if (msg.type === 'error') {
        finish(null);
      }
    };
    worker.onerror = () => finish(null);
    worker.postMessage({ type: 'init', canvas: offscreen, boxes: {} }, [offscreen]);
  });
}
