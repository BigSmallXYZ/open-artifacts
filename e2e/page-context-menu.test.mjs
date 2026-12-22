// End-to-end test of the menu of a right-click in a page, in Chrome: a real daemon (in this process, from source, in a
// temporary home) with a `page` artifact that looks like a board of cards.
//
//  (a) A right-click on a card opens the Shell's menu at the pointer, about that card (it is outlined): Comment, Ask
//      and Copy link. With no app that holds a chat connected there is no "Attach to chat".
//  (b) Comment starts a comment on that card, as a click in comment mode would: the thread is stored on its id.
//  (c) A press on the page closes the menu and takes the outline away; Shift keeps the browser's own menu.
//  (d) With an adapter that says `caps.attach`, "Attach to chat" shows and sends `view/attach` with the card to it.
//  (e) `?at=#id` opens the page scrolled to that thing, marked for a moment.
//  (f) A page with a menu of its own keeps it: the Shell draws none.
//  (g) Once that app says where the artifact is discussed, the bar lists it under "Discussion", and a row the person
//      opens goes back to the app.
//
import assert from 'node:assert/strict';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { findChrome, launch } from './lib/browser.mjs';
import { browserOff, removeTmp, repoRoot, tmpDir } from './lib/target.mjs';

const T = { timeout: 60000 };
/** In the page's own frame. */
const IN_PAGE = "location.hostname.endsWith('.frame.localhost')";
const IN_SHELL = "!!document.getElementById('comments-ui')";

function skip() {
  if (browserOff || !findChrome()) return 'no browser (E2E_BROWSER=0 or no Chrome)';
  return fs.existsSync(path.join(repoRoot, 'dist', 'daemon', 'shell', 'index.html')) ? false : 'the Shell is not built (npm run build)';
}

/** A TCP port nobody listens on now. */
function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

const sleep = ms => new Promise(r => setTimeout(r, ms));

/** A board: cards with ids, one without, a tall filler, a card far down, and a box that keeps its own menu. */
const PAGE = `<!doctype html><html><head><meta charset="utf-8"><title>Bugs</title>
<style>
  body { margin: 0; font: 14px/1.4 system-ui, sans-serif; background: #f5f3ee; color: #24231f; }
  main { padding: 24px; display: flex; flex-direction: column; gap: 10px; width: 320px; }
  .card { background: #fff; border: 1px solid #e2ded5; border-radius: 8px; padding: 10px 12px; }
  .tag { display: inline-block; font-size: 11px; background: #efece4; border-radius: 999px; padding: 1px 6px; }
  .tall { height: 1400px; }
</style></head><body>
<main>
  <div class="card" id="bug-142">Webcam on Windows loses the video <span class="tag">windows</span></div>
  <div class="card">Sign-in fails behind a proxy</div>
  <div class="card" id="own-menu">Keeps its own menu</div>
  <div class="tall"></div>
  <div class="card" id="bug-900">Far down the page</div>
</main>
<script>
  document.getElementById('own-menu').addEventListener('contextmenu', (event) => { event.preventDefault(); window.__own = (window.__own || 0) + 1; });
</script>
</body></html>`;

describe('the menu of a right-click in a page', { skip: skip() }, () => {
  const ctx = {};
  const call = async (tool, args) => {
    const out = await ctx.daemon.tools.call(tool, args, ctx.caller);
    assert.equal(out.error, undefined, JSON.stringify(out.error));
    return out;
  };
  const deep = sel => `((sel) => { const out = []; const walk = r => { for (const el of r.querySelectorAll('*')) { if (el.matches(sel)) out.push(el); if (el.shadowRoot) walk(el.shadowRoot); } }; walk(document); return out; })(${JSON.stringify(sel)})`;
  const inFrame = async (where, expression) => (await ctx.page.evaluateAll(`(${where}) ? (${expression}) : undefined`).catch(() => [])).find(v => v !== undefined);
  const inPage = expression => inFrame(IN_PAGE, expression);
  const inShell = expression => inFrame(IN_SHELL, expression);
  const until = async (fn, ms = 10000) => {
    const end = Date.now() + ms;
    for (;;) {
      const value = await fn();
      if (value || Date.now() > end) return value;
      await sleep(100);
    }
  };
  /** Where the page's frame is on the tab: through the Shell's frame and the inner shell's. */
  const frameOffset = async () => {
    const rects = await ctx.page.evaluateAll(`(() => { const f = document.querySelector('iframe'); if (!f || ${IN_PAGE}) return undefined; const r = f.getBoundingClientRect(); return [r.x + f.clientLeft, r.y + f.clientTop]; })()`);
    return rects.filter(Boolean).reduce(([x, y], f) => [x + f[0], y + f[1]], [0, 0]);
  };
  const boxOf = sel => inPage(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; })()`);
  /** A right-click on an element of the page, a little inside it; the point on the tab. */
  const rightClickOn = async (sel, inset = [14, 14]) => {
    const box = await boxOf(sel);
    assert.ok(box, `no ${sel}`);
    const [fx, fy] = await frameOffset();
    const at = [fx + box.x + inset[0], fy + box.y + inset[1]];
    await ctx.page.rightClick(...at);
    return { at, box };
  };
  const rows = () => ctx.page.evaluate("[...document.querySelectorAll('[data-context-menu] [role=menuitem]')].map(e => e.textContent.trim())");
  const menuOpen = "!!document.querySelector('[data-context-menu]')";
  const pick = text => ctx.page.evaluate(`([...document.querySelectorAll('[data-context-menu] [role=menuitem]')].find(e => e.textContent.trim() === ${JSON.stringify(text)})?.click(), 1)`);
  /** The outline the page draws around the thing a menu or a link is about, as a box in the page, or null. */
  const outline = () => inPage(`(() => { const b = [...document.documentElement.children].find(e => e.getAttribute('aria-hidden') === 'true' && e.style.position === 'fixed' && e.style.display !== 'none'); if (!b) return null; const r = b.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; })()`);
  const threads = () => {
    const file = path.join(ctx.root, 'comments.json');
    return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')).threads : [];
  };
  /** An adapter on the daemon's socket, subscribed: the events it hears. */
  const adapter = async (harness, caps) => {
    const { HARNESS_PATH, HARNESS_SUBPROTOCOL } = await import('../packages/protocol/src/harness.ts');
    const ws = new WebSocket(`${ctx.daemon.origin.replace(/^http/, 'ws')}${HARNESS_PATH}`, [HARNESS_SUBPROTOCOL]);
    await new Promise((ok, fail) => {
      ws.addEventListener('open', () => ok(), { once: true });
      ws.addEventListener('error', () => fail(new Error('no connection')), { once: true });
    });
    const events = [];
    const answers = new Map();
    ws.addEventListener('message', (event) => {
      const message = JSON.parse(String(event.data));
      if (message.method === 'event') events.push(message.params);
      else if (message.id !== undefined && !message.method) answers.set(message.id, message);
    });
    let next = 1;
    const ask = async (method, params) => {
      const id = next++;
      ws.send(JSON.stringify({ jsonrpc: '2.0', id, method, params }));
      assert.ok(await until(() => answers.has(id), 5000), `${method} was not answered`);
      return answers.get(id);
    };
    assert.equal((await ask('hello', { harness, token: ctx.daemon.token, caps })).error, undefined);
    await ask('subscribe', { on: true });
    return { events, ask, close: () => ws.close() };
  };

  before(async () => {
    const tmp = tmpDir('page-context-menu');
    const workspace = path.join(tmp, 'workspace');
    fs.mkdirSync(workspace, { recursive: true });
    for (const name of ['OPEN_ARTIFACTS_EXTRA_TYPES', 'OPEN_ARTIFACTS_SHELL_DIR', 'OPEN_ARTIFACTS_HOME_DIR', 'OPEN_ARTIFACTS_REMOTE', 'OPEN_ARTIFACTS_REMOTE_TOKEN', 'OPEN_ARTIFACTS_HARNESS', 'OPEN_ARTIFACTS_SESSION']) delete process.env[name];
    Object.assign(process.env, {
      OPEN_ARTIFACTS_HOME: path.join(tmp, 'home'),
      OPEN_ARTIFACTS_USER_TYPES: path.join(tmp, 'types'),
      OPEN_ARTIFACTS_TYPE_SERVER_HOME: path.join(tmp, 'servers'),
    });
    const { startDaemon } = await import('../packages/daemon/src/daemon.ts');
    ctx.daemon = await startDaemon({ port: await freePort(), idleMs: 0, quiet: true, browse: null });
    ctx.caller = { harness: 'dsh', session: 'e2e-page-context-menu', workspace };
    const made = await call('Artifact', { action: 'publish', type_url: 'open-artifacts://type/page', title: 'Untitled page', capabilities: { comments: true }, open: 'never' });
    await call('Artifact', { action: 'publish', url: made.url, files: { 'index.html': PAGE } });
    ctx.url = made.url;
    ctx.root = made.root;
    ctx.id = ctx.daemon.store.require(made.url).id;
    ctx.browser = await launch({ width: 1100, height: 760 });
    ctx.page = await ctx.browser.load(`${ctx.daemon.origin}/a/${ctx.id}`, { ready: `${IN_PAGE} && !!document.getElementById('bug-142')`, ignore: [/favicon\.ico/] });
    assert.ok(await ctx.page.waitFor("!!document.querySelector('[data-comments-button] button')", 10000), 'the Shell offers no comments');
  });

  after(async () => {
    ctx.chat?.close();
    await ctx.page?.close();
    await ctx.browser?.close();
    await ctx.daemon?.close();
    removeTmp();
  });

  it('opens at the pointer about the card under it, without Attach when no app holds a chat', T, async () => {
    // The click lands on the tag inside the card: the menu is about the card, not the tag.
    const tag = await boxOf('#bug-142 .tag');
    const card = await boxOf('#bug-142');
    const { at } = await rightClickOn('#bug-142', [tag.x - card.x + 4, tag.y - card.y + 4]);
    assert.ok(await ctx.page.waitFor(menuOpen, 6000), 'no menu');
    assert.deepEqual(await rows(), ['Comment', 'Ask Agent about this', 'Copy link to this']);
    const popup = await ctx.page.evaluate("(() => { const r = document.querySelector('[data-context-menu]').closest('[role=menu]').getBoundingClientRect(); return [r.left, r.top]; })()");
    assert.ok(Math.abs(popup[0] - at[0]) < 24 && Math.abs(popup[1] - at[1]) < 24, `the menu is at ${popup}, the pointer at ${at}`);
    const marked = await until(outline, 4000);
    assert.ok(marked && Math.abs(marked.w - card.w) <= 1 && Math.abs(marked.h - card.h) <= 1, `the card is not outlined: ${JSON.stringify({ marked, card })}`);
  });

  it('a press on the page closes it and takes the outline away', T, async () => {
    const [fx, fy] = await frameOffset();
    await ctx.page.click(fx + 700, fy + 300);
    assert.ok(await ctx.page.waitFor(`!(${menuOpen})`, 4000), 'the menu stayed open');
    assert.ok(await until(async () => !(await outline()), 4000), 'the outline stayed');
  });

  it('Comment starts a comment on that card, stored on its id', T, async () => {
    await rightClickOn('#bug-142');
    assert.ok(await ctx.page.waitFor(menuOpen, 6000), 'no menu');
    await pick('Comment');
    const composer = `${deep('textarea')}.find(t => !t.closest('[data-comment-marks-line]'))`;
    assert.ok(await until(() => inShell(`!!${composer}`), 6000), 'no composer');
    assert.ok(await until(() => inShell(`${composer} === ${composer}?.getRootNode().activeElement`), 4000), 'the composer has no focus');
    await ctx.page.type('Still blocked?');
    await ctx.page.press('Enter');
    const thread = await until(() => threads().find(t => t.messages.some(m => m.text === 'Still blocked?')), 10000);
    assert.ok(thread, 'the comment was not posted');
    assert.equal(thread.location.target.id, 'bug-142');
    // Out of comment mode again for what follows.
    const commenting = "document.querySelector('[data-comments-button] button')?.getAttribute('aria-pressed') === 'true'";
    if (await ctx.page.evaluate(commenting)) await ctx.page.evaluate("document.querySelector('[data-comments-button] button').click(); 1");
    assert.ok(await ctx.page.waitFor(`!(${commenting})`, 6000), 'comment mode stayed on');
  });

  it('a page’s own menu stays the page’s', T, async () => {
    await rightClickOn('#own-menu');
    assert.ok(await until(() => inPage('window.__own === 1'), 4000), 'the page did not get its contextmenu');
    await sleep(400);
    assert.equal(await ctx.page.evaluate(menuOpen), false);
  });

  it('with an app that holds a chat, Attach to chat sends it the card', T, async () => {
    ctx.chat = await adapter('chat-app', { attach: true, agentName: 'Chat App' });
    const plain = await adapter('plain-app', {});
    try {
      await rightClickOn('#bug-142');
      assert.ok(await ctx.page.waitFor(menuOpen, 6000), 'no menu');
      assert.ok(await until(async () => (await rows()).includes('Attach to chat'), 6000), `no Attach: ${JSON.stringify(await rows())}`);
      await pick('Attach to chat');
      const event = await until(() => ctx.chat.events.find(e => e.type === 'view/attach'), 6000);
      assert.ok(event, 'no view/attach');
      assert.equal(event.id, ctx.id);
      assert.equal(event.action, 'attach');
      assert.equal(event.element.id, 'bug-142');
      assert.equal(event.element.file, 'index.html');
      assert.ok(event.element.text.startsWith('Webcam on Windows loses the video'), event.element.text);
      assert.ok(event.element.box.w > 100);
      assert.equal(plain.events.some(e => e.type === 'view/attach'), false, 'an app that holds no chat heard it');
      assert.ok(await ctx.page.waitFor(`!(${menuOpen})`, 4000), 'the menu stayed open');
      // A card with no id goes by a selector that finds it.
      await rightClickOn('main > .card:nth-of-type(2)');
      assert.ok(await ctx.page.waitFor(menuOpen, 6000), 'no menu');
      await pick('Attach to chat');
      const second = await until(() => ctx.chat.events.filter(e => e.type === 'view/attach')[1], 6000);
      assert.ok(second?.element?.selector, JSON.stringify(second));
      assert.equal(await inPage(`document.querySelector(${JSON.stringify(second.element.selector)})?.textContent`), 'Sign-in fails behind a proxy');
    } finally {
      plain.close();
    }
  });

  it('Discussion lists where the app says the artifact is discussed, and a row opened goes back to the app', T, async () => {
    const button = "document.querySelector('[data-discussion-button]')";
    assert.equal(await ctx.page.evaluate(`!!${button}`), false, 'a Discussion button with nothing to list');
    const set = await ctx.chat.ask('artifact.links', {
      id: ctx.id,
      links: [
        { key: 'chat:windows', kind: 'chat', title: 'Windows build', detail: 'card "Webcam on Windows" · 2 messages', at: 200 },
        { key: 'c_1', kind: 'comment', title: 'Bug Handler', detail: 'comment #1 · answered', at: 100 },
      ],
    });
    assert.deepEqual(set.result, { ok: true, count: 2 });
    assert.ok(await ctx.page.waitFor(`!!${button}`, 6000), 'no Discussion button');
    assert.ok((await ctx.page.evaluate(`${button}.textContent`)).includes('2'), 'the button does not count the rows');
    await ctx.page.evaluate(`(${button}.click(), 1)`);
    const listed = "[...document.querySelectorAll('[data-discussion-list] [role=menuitem]')].map(e => e.textContent)";
    assert.ok(await ctx.page.waitFor("document.querySelectorAll('[data-discussion-list] [role=menuitem]').length === 2", 6000), 'no rows');
    const texts = await ctx.page.evaluate(listed);
    assert.ok(texts[0].includes('Windows build') && texts[0].includes('2 messages'), texts[0]);
    assert.ok(texts[1].includes('Bug Handler'), texts[1]);
    await ctx.page.evaluate("(document.querySelector('[data-discussion-list] [role=menuitem]').click(), 1)");
    const opened = await until(() => ctx.chat.events.find(e => e.type === 'view/link-open'), 6000);
    assert.deepEqual(opened, { type: 'view/link-open', id: ctx.id, key: 'chat:windows' });
    // The app takes its list back: the button goes.
    await ctx.chat.ask('artifact.links', { id: ctx.id, links: [] });
    assert.ok(await ctx.page.waitFor(`!${button}`, 6000), 'the button stayed');
  });

  it('with the bar hidden (a card in an app) the menu still opens, and Attach still reaches the app', T, async () => {
    await ctx.page.close();
    ctx.page = await ctx.browser.load(`${ctx.daemon.origin}/a/${ctx.id}?toolbar=0`, { ready: `${IN_PAGE} && !!document.getElementById('bug-142')`, ignore: [/favicon\.ico/] });
    assert.equal(await ctx.page.evaluate("!!document.querySelector('header[aria-label]')"), false, 'the bar shows');
    const before = ctx.chat.events.filter(e => e.type === 'view/attach').length;
    // The inner shell hears what the Shell draws a moment after the page is ready: a click before that keeps the browser's menu.
    assert.ok(await until(async () => {
      await rightClickOn('#bug-142');
      return ctx.page.waitFor(menuOpen, 1500);
    }, 10000), 'no menu with the bar hidden');
    assert.ok(await until(async () => (await rows()).includes('Attach to chat'), 6000), `no Attach: ${JSON.stringify(await rows())}`);
    assert.ok((await rows()).includes('Ask Chat App about this') || (await rows()).some(r => r.startsWith('Ask ')), JSON.stringify(await rows()));
    await pick('Attach to chat');
    const event = await until(() => ctx.chat.events.filter(e => e.type === 'view/attach')[before], 6000);
    assert.equal(event?.element?.id, 'bug-142');
  });

  it('?at=#id opens the page scrolled to that thing, marked for a moment', T, async () => {
    await ctx.page.close();
    ctx.page = await ctx.browser.load(`${ctx.daemon.origin}/a/${ctx.id}?at=${encodeURIComponent('#bug-900')}`, { ready: `${IN_PAGE} && !!document.getElementById('bug-900')`, ignore: [/favicon\.ico/] });
    assert.ok(await until(() => inPage('scrollY > 400'), 8000), 'the page did not scroll');
    const marked = await until(outline, 6000);
    const card = await boxOf('#bug-900');
    assert.ok(marked && Math.abs(marked.y - card.y) <= 2 && Math.abs(marked.h - card.h) <= 2, `not marked: ${JSON.stringify({ marked, card })}`);
    assert.ok(await until(async () => !(await outline()), 6000), 'the mark stayed');
  });
});
