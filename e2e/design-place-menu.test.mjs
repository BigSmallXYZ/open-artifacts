// End-to-end test of the design canvas's own right-click menu where an app holds the chat, in Chrome: a real daemon (in
// this process, from source, in a temporary home) with a design artifact of one artboard, opened in the daemon's Shell.
//
//  (a) The menu has Comment, and "Add to chat" as before; no "Ask <agent>" row of an app, since none holds a chat.
//  (b) With an adapter that says `caps.attach`, the Shell tells the editor (`chrome_hello`'s `attach`): "Add to chat"
//      sends that app the thing that was right-clicked (`view/attach`, naming its artboard), and "Ask <agent>" sends it
//      with `action: "ask"`. Another adapter hears none of it.
//  (c) Comment starts a comment on that thing: the composer opens.
//
import assert from 'node:assert/strict';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { findChrome, launch } from './lib/browser.mjs';
import { browserOff, removeTmp, repoRoot, tmpDir } from './lib/target.mjs';

const T = { timeout: 90000 };
/** In the design editor's frame. */
const BOARD = `document.querySelector('[data-board="Main.dc.html"]')`;
const IN_EDITOR = `!!${BOARD}`;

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

const CANVAS = JSON.stringify({
  v: 3,
  createdOnFiles: { v: 1, at: '2026-12-22T00:00:00Z' },
  title: 'Menu canvas',
  launch: { view: 'canvas' },
  pages: [],
  boards: { 'Main.dc.html': { x: 0, y: 0, w: 480, h: 320, title: 'Sign in' } },
  order: ['Main.dc.html'],
  notes: {},
  designSystems: [],
});

const BOARD_FILE = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Sign in</title>
<script src="./support.js"></script>
</head>
<body>
<x-dc>
<helmet>
<style>
body{margin:0}
</style>
</helmet>
<div style="width: 480px; height: 320px; box-sizing: border-box; padding: 48px; background: #f5f3ee; font-family: system-ui, sans-serif">
<h1 style="margin: 0; font-size: 40px; color: #24231f">Welcome back</h1>
</div>
</x-dc>
<script type="text/x-dc" data-dc-script data-props='{"$preview":{"width":480,"height":320}}'>
class Component extends DCLogic {
renderVals() {
return {};
}
}
</script>
</body>
</html>
`;

describe('the design canvas menu where an app holds the chat', { skip: skip() }, () => {
  const ctx = {};
  const call = async (tool, args) => {
    const out = await ctx.daemon.tools.call(tool, args, ctx.caller);
    assert.equal(out.error, undefined, JSON.stringify(out.error));
    return out;
  };
  const inEditor = async expression => (await ctx.page.evaluateAll(`(${IN_EDITOR}) ? (${expression}) : undefined`).catch(() => [])).find(v => v !== undefined);
  const until = async (fn, ms = 10000) => {
    const end = Date.now() + ms;
    for (;;) {
      const value = await fn();
      if (value || Date.now() > end) return value;
      await sleep(100);
    }
  };
  /** The middle of the artboard on the tab, moved by the frames the editor sits in. */
  const boardPoint = async () => {
    const rects = await ctx.page.evaluateAll(`(() => {
      if (${IN_EDITOR}) { const r = ${BOARD}.getBoundingClientRect(); return { page: [r.x + r.width / 2, r.y + r.height / 2] }; }
      const f = document.querySelector('iframe'); if (!f) return undefined;
      const r = f.getBoundingClientRect(); return { frame: [r.x + f.clientLeft, r.y + f.clientTop] };
    })()`);
    const inner = rects.find(r => r?.page)?.page;
    assert.ok(inner, 'no artboard in the editor');
    return rects.filter(r => r?.frame).reduce(([x, y], f) => [x + f.frame[0], y + f.frame[1]], inner);
  };
  const items = () => inEditor(`[...document.querySelectorAll('[role="menuitem"]')].map(e => e.textContent.trim())`);
  const openMenu = async () => {
    const at = await boardPoint();
    await ctx.page.rightClick(...at);
    assert.ok(await until(async () => ((await items()) ?? []).length > 0, 8000), 'the menu did not open');
    return (await items()) ?? [];
  };
  const closeMenu = async () => {
    await ctx.page.press('Escape');
    await until(async () => !((await items()) ?? []).length, 5000);
  };
  const pick = text => inEditor(`([...document.querySelectorAll('[role="menuitem"]')].find(e => e.textContent.trim() === ${JSON.stringify(text)})?.click(), 1)`);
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
    return { events, close: () => ws.close() };
  };

  before(async () => {
    const tmp = tmpDir('design-place-menu');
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
    ctx.caller = { harness: 'dsh', session: 'e2e-design-place-menu', workspace };
    const made = await call('Artifact', { action: 'publish', type_url: 'open-artifacts://type/design', title: 'Menu canvas', open: 'never' });
    fs.mkdirSync(path.join(made.root, 'project'), { recursive: true });
    fs.writeFileSync(path.join(made.root, 'project', 'canvas.json'), CANVAS);
    fs.writeFileSync(path.join(made.root, 'project', 'Main.dc.html'), BOARD_FILE);
    ctx.id = ctx.daemon.store.require(made.url).id;
    ctx.browser = await launch({ width: 1280, height: 820 });
    ctx.page = await ctx.browser.load(`${ctx.daemon.origin}/a/${ctx.id}`, { ready: IN_EDITOR, ignore: [/favicon\.ico/] });
    // The artboard has drawn and the view has settled.
    assert.ok(await until(() => inEditor(`${BOARD}.getBoundingClientRect().width > 100`), 20000), 'the artboard did not draw');
    await sleep(800);
  });

  after(async () => {
    ctx.chat?.close();
    await ctx.page?.close();
    await ctx.browser?.close();
    await ctx.daemon?.close();
    removeTmp();
  });

  it('has Comment and Add to chat, and no row of an app while none holds a chat', T, async () => {
    const rows = await openMenu();
    assert.ok(rows.includes('Comment'), JSON.stringify(rows));
    assert.ok(rows.includes('Add to chat'), JSON.stringify(rows));
    assert.equal(rows.some(r => r.startsWith('Ask ')), false, JSON.stringify(rows));
    await closeMenu();
  });

  it('with an app that holds a chat, Add to chat and Ask hand it the thing that was right-clicked', T, async () => {
    ctx.chat = await adapter('chat-app', { attach: true, agentName: 'Chat App' });
    const plain = await adapter('plain-app', {});
    try {
      // The Shell hears of the app and tells the editor; the menu then has the app's Ask row.
      const rows = await until(async () => {
        const now = await openMenu();
        if (now.some(r => r.startsWith('Ask '))) return now;
        await closeMenu();
        await sleep(300);
        return null;
      }, 20000);
      assert.ok(rows, `no Ask row: ${JSON.stringify(await items())}`);
      await pick('Add to chat');
      const attached = await until(() => ctx.chat.events.find(e => e.type === 'view/attach'), 6000);
      assert.ok(attached, 'no view/attach');
      assert.equal(attached.id, ctx.id);
      assert.equal(attached.action, 'attach');
      assert.ok(attached.element?.id?.startsWith('Main.dc.html'), JSON.stringify(attached));
      assert.equal(attached.element.file, 'Main.dc.html');
      // The composer of the page did not open: the chat is the app's.
      assert.equal(await inEditor(`!!document.querySelector('textarea[aria-label="Ask the agent"]')`), false);

      const again = await openMenu();
      await pick(again.find(r => r.startsWith('Ask ')));
      const asked = await until(() => ctx.chat.events.filter(e => e.type === 'view/attach')[1], 6000);
      assert.equal(asked?.action, 'ask');
      assert.ok(asked.element?.id?.startsWith('Main.dc.html'), JSON.stringify(asked));
      assert.equal(plain.events.some(e => e.type === 'view/attach'), false, 'an app that holds no chat heard it');
    } finally {
      plain.close();
    }
  });

  it('Comment starts a comment on that thing', T, async () => {
    await openMenu();
    await pick('Comment');
    // Comment mode is on, as the Shell's button shows, and the composer is open on the thing (the comment layer keeps
    // its views in a shadow root).
    assert.ok(await ctx.page.waitFor("document.querySelector('[data-comments-button] button')?.getAttribute('aria-pressed') === 'true'", 8000), 'comment mode is not on');
    const composer = `((sel) => { const out = []; const walk = r => { for (const el of r.querySelectorAll('*')) { if (el.matches(sel)) out.push(el); if (el.shadowRoot) walk(el.shadowRoot); } }; walk(document); return out; })('textarea, [contenteditable="true"], [role="textbox"]').length > 0`;
    assert.ok(await until(() => inEditor(composer), 8000), 'no comment composer');
  });
});
