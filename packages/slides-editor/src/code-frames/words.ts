/**
 * Measures slide text elements (`[id]`) for code-frame `words(s)` callbacks and
 * applies per-element transforms, opacity, clipping, and letter-by-letter reveals
 * during live presentation and slide transitions.
 */

export interface WordBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface WordPose {
  x?: number;
  y?: number;
  scale?: number;
  rotate?: number;
  opacity?: number;
  type?: number;
  letters?: boolean;
  masked?: boolean;
  clip?: number;
  clipOut?: number;
}

/** Measures every anchored element inside `slideRoot` in slide canvas coordinates. */
export function measureSlideWordBoxes(slideRoot: HTMLElement | null): Record<string, WordBox> {
  const out: Record<string, WordBox> = {};
  if (!slideRoot) return out;
  const rootRect = slideRoot.getBoundingClientRect();
  const scaleX = slideRoot.offsetWidth > 0 && rootRect.width > 0 ? slideRoot.offsetWidth / rootRect.width : 1;
  const scaleY = slideRoot.offsetHeight > 0 && rootRect.height > 0 ? slideRoot.offsetHeight / rootRect.height : 1;
  for (const el of Array.from(slideRoot.querySelectorAll<HTMLElement>('[data-slide-anchor]'))) {
    const id = el.getAttribute('data-slide-anchor');
    if (!id) continue;
    const rect = el.getBoundingClientRect();
    out[id] = {
      x: Math.round((rect.left - rootRect.left) * scaleX * 100) / 100,
      y: Math.round((rect.top - rootRect.top) * scaleY * 100) / 100,
      w: Math.round(rect.width * scaleX * 100) / 100,
      h: Math.round(rect.height * scaleY * 100) / 100,
    };
  }
  return out;
}

/** Applies code-frame `WordPose` transforms to anchored DOM nodes inside `slideRoot`. */
export function applyWordPoses(slideRoot: HTMLElement | null, poses: Readonly<Record<string, WordPose>>): void {
  if (!slideRoot) return;
  for (const el of Array.from(slideRoot.querySelectorAll<HTMLElement>('[data-slide-anchor]'))) {
    const id = el.getAttribute('data-slide-anchor');
    if (!id) continue;
    const pose = poses[id];
    if (!pose) {
      el.style.removeProperty('--oa-cf-transform');
      el.style.removeProperty('clip-path');
      continue;
    }
    const transforms: string[] = [];
    if (pose.x || pose.y) transforms.push(`translate(${pose.x ?? 0}px, ${pose.y ?? 0}px)`);
    if (pose.scale !== undefined && pose.scale !== 1) transforms.push(`scale(${pose.scale})`);
    if (pose.rotate) transforms.push(`rotate(${pose.rotate}deg)`);
    if (transforms.length > 0) el.style.transform = transforms.join(' ');
    if (pose.opacity !== undefined) el.style.opacity = String(Math.max(0, Math.min(1, pose.opacity)));
    if (pose.clip !== undefined) {
      const pct = Math.max(0, Math.min(100, (1 - pose.clip) * 100));
      el.style.clipPath = `inset(0 ${pct.toFixed(2)}% 0 0)`;
    } else if (pose.clipOut !== undefined) {
      const pct = Math.max(0, Math.min(100, pose.clipOut * 100));
      el.style.clipPath = `inset(0 0 0 ${pct.toFixed(2)}%)`;
    }
  }
}
