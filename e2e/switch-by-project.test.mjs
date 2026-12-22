// End-to-end test of Switch artifact by project, in Chrome: a real daemon (in this process, from source, in a
// temporary home) where one session made artifacts for two projects, as an app with one session for all its projects
// does.
//
//  (a) A browser tab keeps the usual list: "In this session", with both projects' artifacts in it.
//  (b) With `?switch=project` the list is the project's own, under its name, the most recently updated first, and the
//      number beside Switch artifact is that list's.
//  (c) "All artifacts" opens the whole list in the menu: the tab stays on the artifact. The same row goes back.
//  (d) A row switches the view; the next artifact lists its own project without being asked again, and the place the
//      first address named (`at`) is not carried over.
//
import assert from 'node:assert/strict';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { findChrome, launch } from './lib/browser.mjs';
import { browserOff, removeTmp, repoRoot, tmpDir } from './lib/target.mjs';

const T = { timeout: 60000 };
const IN_PAGE = "location.hostname.endsWith('.frame.localhost')";

function skip() {
  if (browserOff || !findChrome()) return 'no browser (E2E_BROWSER=0 or no Chrome)';
  return fs.existsSync(path.join(repoRoot, 'dist', 'daemon', 'shell', 'index.html')) ? false : 'the Shell is not built (npm run build)';
}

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
const page = title => `<!doctype html><html><head><meta charset="utf-8"><title>${title}</title></head><body><h1 id="name">${title}</h1></body></html>`;

describe('Switch artifact by project', { skip: skip() }, () => {
  const ctx = { ids: {} };
  const TITLE = `document.querySelector('button[aria-label="Artifact options"]')`;
  const item = text => `[...document.querySelectorAll('[role=menuitem]')].find(e => e.textContent.includes(${JSON.stringify(text)}))`;
  const until = async (fn, ms = 10000) => {
    const end = Date.now() + ms;
    for (;;) {
      const value = await fn();
      if (value || Date.now() > end) return value;
      await sleep(100);
    }
  };
  const press = async (tab, selector, what) => {
    const at = await until(() => tab.evaluate(`(() => { const r = (${selector})?.getBoundingClientRect(); return r?.width ? [r.x + r.width / 2, r.y + r.height / 2] : null; })()`));
    assert.ok(at, `nothing to press: ${what}`);
    await tab.click(at[0], at[1]);
  };
  const openSwitch = async (tab) => {
    await press(tab, TITLE, 'the title menu');
    await press(tab, item('Switch artifact'), 'Switch artifact');
    assert.ok(await tab.waitFor("!!document.querySelector('[data-switch-to]')", 8000), 'no list');
  };
  const listed = tab => tab.evaluate("[...document.querySelectorAll('[data-switch-to]')].map(e => e.getAttribute('data-switch-to'))");
  const labels = tab => tab.evaluate("[...document.querySelectorAll('[role=menu]')].at(-1).innerText");
  const open = (id, search = '') => ctx.browser.load(`${ctx.daemon.origin}/a/${id}${search}`, { ready: `${IN_PAGE} && !!document.getElementById('name')`, ignore: [/favicon\.ico/] });

  before(async () => {
    const tmp = tmpDir('switch-by-project');
    for (const name of ['OPEN_ARTIFACTS_EXTRA_TYPES', 'OPEN_ARTIFACTS_SHELL_DIR', 'OPEN_ARTIFACTS_HOME_DIR', 'OPEN_ARTIFACTS_REMOTE', 'OPEN_ARTIFACTS_REMOTE_TOKEN', 'OPEN_ARTIFACTS_HARNESS', 'OPEN_ARTIFACTS_SESSION']) delete process.env[name];
    Object.assign(process.env, {
      OPEN_ARTIFACTS_HOME: path.join(tmp, 'home'),
      OPEN_ARTIFACTS_USER_TYPES: path.join(tmp, 'types'),
      OPEN_ARTIFACTS_TYPE_SERVER_HOME: path.join(tmp, 'servers'),
    });
    const { startDaemon } = await import('../packages/daemon/src/daemon.ts');
    ctx.daemon = await startDaemon({ port: await freePort(), idleMs: 0, quiet: true, browse: null });
    const make = async (project, title) => {
      const workspace = path.join(tmp, project);
      fs.mkdirSync(workspace, { recursive: true });
      const caller = { harness: 'dsh', session: 'one-for-all', workspace };
      const made = await ctx.daemon.tools.call('Artifact', { action: 'publish', type_url: 'open-artifacts://type/page', title, open: 'never' }, caller);
      assert.equal(made.error, undefined, JSON.stringify(made.error));
      const sent = await ctx.daemon.tools.call('Artifact', { action: 'publish', url: made.url, files: { 'index.html': page(title) } }, caller);
      assert.equal(sent.error, undefined, JSON.stringify(sent.error));
      const record = ctx.daemon.store.require(made.url);
      // Each temporary folder is a project of its own, whatever checkout the test runs in.
      ctx.daemon.store.update(record.id, { project: workspace });
      ctx.ids[title] = record.id;
      await sleep(30);
    };
    await make('Bundle', 'Bugs');
    await make('Liberta', 'Docs');
    await make('Bundle', 'Approvals');
    await make('Liberta', 'Plans');
    ctx.browser = await launch({ width: 1100, height: 760 });
  });

  after(async () => {
    await ctx.browser?.close();
    await ctx.daemon?.close();
    removeTmp();
  });

  it('a browser tab keeps the list of the session, which mixes the projects', T, async () => {
    const tab = await open(ctx.ids.Bugs);
    await openSwitch(tab);
    assert.match(await labels(tab), /In this session/);
    assert.deepEqual(new Set(await listed(tab)), new Set(Object.values(ctx.ids)));
    await tab.close();
  });

  it('lists the project of the artifact, counts it, opens everything in the menu and switches', T, async () => {
    const tab = await open(ctx.ids.Bugs, '?close=0&switch=project&at=%23name');
    await press(tab, TITLE, 'the title menu');
    assert.ok(await until(() => tab.evaluate(`(${item('Switch artifact')})?.textContent.trim() === 'Switch artifact2'`)), `the count is not the project's: ${await tab.evaluate(`(${item('Switch artifact')})?.textContent`)}`);
    await press(tab, item('Switch artifact'), 'Switch artifact');
    assert.ok(await tab.waitFor("!!document.querySelector('[data-switch-to]')", 8000), 'no list');
    assert.match(await labels(tab), /In Bundle/);
    assert.doesNotMatch(await labels(tab), /In this session/);
    assert.deepEqual(await listed(tab), [ctx.ids.Approvals, ctx.ids.Bugs]);

    await press(tab, "document.querySelector('[data-switch-all]')", 'All artifacts');
    assert.ok(await until(async () => (await listed(tab)).length === 4), 'the whole list did not open');
    assert.deepEqual(await listed(tab), [ctx.ids.Plans, ctx.ids.Approvals, ctx.ids.Docs, ctx.ids.Bugs]);
    assert.equal(new URL(await tab.evaluate('location.href')).pathname, `/a/${ctx.ids.Bugs}`, 'the view left the artifact');
    assert.match(await labels(tab), /Back to Bundle/);
    await press(tab, "document.querySelector('[data-switch-all]')", 'Back to Bundle');
    assert.ok(await until(async () => (await listed(tab)).length === 2), 'the project list did not come back');

    await press(tab, "document.querySelector('[data-switch-all]')", 'All artifacts');
    await press(tab, `document.querySelector('[data-switch-to="${ctx.ids.Docs}"]')`, 'Docs');
    assert.ok(await tab.waitFor(`location.pathname === '/a/${ctx.ids.Docs}' && !!document.querySelector('button[aria-label="Artifact options"]')`, 15000), 'the view did not switch');
    const at = new URL(await tab.evaluate('location.href'));
    assert.equal(at.searchParams.get('at'), null, 'the place in the first artifact was carried over');
    assert.equal(at.searchParams.get('close'), '0');
    await openSwitch(tab);
    assert.match(await labels(tab), /In Liberta/);
    assert.deepEqual(await listed(tab), [ctx.ids.Plans, ctx.ids.Docs]);
    await tab.close();
  });
});
