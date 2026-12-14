// Drawing a mark with the pointer in comment mode, the same in every editor: where a press lands (a pin left by an
// earlier case takes the press and opens its thread instead of drawing), and waiting for the drawn box's canvas at the
// screen's pixels rather than reading it straight after the drag. Pins are measured once they have come to rest.
import assert from 'node:assert/strict';

/**
 * What a press at a window point lands on, through open shadow roots and same-origin frames: `pin #n`, `card`,
 * `toolbar`, `menu`, `dialog`, or null when it reaches the artifact (and the marks layer over it).
 */
export function pressLandsOn(page, [x, y]) {
  return page.evaluate(`(() => {
    let doc = document, px = ${x}, py = ${y}, el = null;
    for (let depth = 0; depth < 8; depth++) {
      el = doc.elementFromPoint(px, py);
      while (el?.shadowRoot) {
        const inner = el.shadowRoot.elementFromPoint(px, py);
        if (!inner || inner === el) break;
        el = inner;
      }
      if (el?.tagName !== 'IFRAME' || !el.contentDocument) break;
      const r = el.getBoundingClientRect();
      px -= r.left + el.clientLeft;
      py -= r.top + el.clientTop;
      doc = el.contentDocument;
    }
    const over = el?.closest('[data-comment-number], [data-comment-card], [role="toolbar"], [role="menu"], [role="dialog"]');
    if (!over) return null;
    const n = over.getAttribute('data-comment-number');
    return n ? 'pin #' + n : over.hasAttribute('data-comment-card') ? 'card' : over.getAttribute('role');
  })()`);
}

/**
 * Where every pin is now, through open shadow roots and same-origin frames, after two animation frames (or 100 ms
 * each, in a tab that draws no frames).
 */
const PINS = `(async () => {
  const frame = () => new Promise(next => { requestAnimationFrame(() => next()); setTimeout(next, 100); });
  await frame();
  await frame();
  const out = [];
  const walk = (root, dx, dy) => {
    for (const el of root.querySelectorAll('*')) {
      if (el.hasAttribute('data-comment-number')) { const r = el.getBoundingClientRect(); out.push(el.getAttribute('data-comment-number') + '@' + Math.round(r.left + dx) + ',' + Math.round(r.top + dy)); }
      if (el.shadowRoot) walk(el.shadowRoot, dx, dy);
      if (el.tagName === 'IFRAME' && el.contentDocument) { const r = el.getBoundingClientRect(); walk(el.contentDocument, dx + r.left + el.clientLeft, dy + r.top + el.clientTop); }
    }
  };
  walk(document, 0, 0);
  return out.join(' ');
})()`;

/**
 * Waits until the pins have come to rest: a pin follows its place a frame or more after a scroll, a zoom or a new
 * pixel ratio, so a point measured clear of them before then may be under one by the press.
 */
export async function pinsAtRest(page) {
  let last = await page.evaluate(PINS);
  for (let n = 0; n < 40; n++) {
    const now = await page.evaluate(PINS);
    if (now === last) return;
    last = now;
  }
  assert.fail(`the pins kept moving: ${last}`);
}

/** Fails unless a press at `from` reaches the artifact (not a pin, a card or the toolbar) once the pins are at rest. */
export async function assertClearStart(page, from) {
  await pinsAtRest(page);
  const over = await pressLandsOn(page, from);
  assert.equal(over, null, `the box would start on ${over} at ${from}`);
}

/**
 * The first point from `from` moved down `step` px at a time (at most `reach`) where a press reaches the artifact, not
 * a pin, a card or the toolbar; `to` moves with it. Fails naming what is in the way.
 */
export async function clearDrag(page, from, to, { step = 12, reach = 240 } = {}) {
  await pinsAtRest(page);
  let dy = 0;
  while (dy < reach && await pressLandsOn(page, [from[0], from[1] + dy])) dy += step;
  const start = [from[0], from[1] + dy];
  const over = await pressLandsOn(page, start);
  assert.equal(over, null, `the box would start on ${over} at ${start}`);
  return [start, [to[0], to[1] + dy]];
}

/**
 * Waits for a drag to have drawn: `canvases` (an expression for the marks layer's canvases) has one, and every one has
 * a backing store at `ratio` × its size on the page. `why` resolves what the page shows, for the failure.
 */
export async function drawnAt(page, canvases, ratio, why = async () => '') {
  const backing = `(${canvases}).map(c => [c.width, c.getBoundingClientRect().width])`;
  if (!await page.waitFor(`${backing}.length > 0`, 4000)) assert.fail(`the drag drew no box: ${await why()}`);
  if (!await page.waitFor(`${backing}.every(([w, css]) => Math.abs(w - ${ratio} * css) <= 2)`, 4000)) {
    assert.fail(`canvas not at ${ratio}× its size: ${JSON.stringify(await page.evaluate(backing))}`);
  }
}
