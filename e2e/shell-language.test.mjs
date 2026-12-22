// End-to-end test of the language the editors come up in, in Chrome: a real daemon (in this process, from source, in a
// temporary home) with a design and a whiteboard. The Shell speaks the browser's language; the editors in its frame
// have words of their own (35 languages), and the Shell says which to use. A language chosen in Settings → Language goes
// over the browser's, on the home page too.
//
import assert from 'node:assert/strict';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { findChrome, launch } from './lib/browser.mjs';
import { browserOff, fixtures, removeTmp, repoRoot, tmpDir } from './lib/target.mjs';

const T = { timeout: 90000 };
const IGNORE = [/favicon\.ico/];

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

/** True in the editor's frame once it has its words: its path, the language it took, and one of its buttons. */
const EDITOR = (type, lang, label) => `location.pathname.startsWith('/${type}/') && document.documentElement.lang === '${lang}'
  && !!document.querySelector('[aria-label="${label}"]')`;

describe('the editors’ language', { skip: skip() }, () => {
  const ctx = {};

  before(async () => {
    const tmp = tmpDir('shell-language');
    for (const name of ['OPEN_ARTIFACTS_EXTRA_TYPES', 'OPEN_ARTIFACTS_SHELL_DIR', 'OPEN_ARTIFACTS_HOME_DIR', 'OPEN_ARTIFACTS_REMOTE', 'OPEN_ARTIFACTS_REMOTE_TOKEN', 'OPEN_ARTIFACTS_HARNESS', 'OPEN_ARTIFACTS_SESSION']) delete process.env[name];
    Object.assign(process.env, {
      OPEN_ARTIFACTS_HOME: path.join(tmp, 'home'),
      OPEN_ARTIFACTS_USER_TYPES: path.join(tmp, 'types'),
      OPEN_ARTIFACTS_INSTALLED_TYPES: path.join(tmp, 'installed-types'),
      OPEN_ARTIFACTS_TYPE_SERVER_HOME: path.join(tmp, 'servers'),
    });
    const { startDaemon } = await import('../packages/daemon/src/daemon.ts');
    ctx.daemon = await startDaemon({ port: await freePort(), idleMs: 0, quiet: true, browse: null, harnessCli: async () => [] });

    const design = path.join(tmp, 'design');
    fs.cpSync(path.join(fixtures, 'design'), design, { recursive: true });
    ctx.design = ctx.daemon.store.create({ root: design, type: 'design', title: 'Canvas' }).id;

    const board = path.join(tmp, 'whiteboard');
    fs.mkdirSync(path.join(board, 'db', 'board'), { recursive: true });
    fs.writeFileSync(path.join(board, 'db', 'board', 'meta.json'), JSON.stringify({ title: 'Board' }));
    ctx.board = ctx.daemon.store.create({ root: board, type: 'whiteboard', title: 'Board' }).id;
  });

  after(async () => {
    await ctx.daemon?.close();
    removeTmp();
  });

  /** Opens `id`'s Shell (or, with `home`, the home page) in a Chrome set to `lang`, and runs `check` on the tab. */
  async function inBrowser(lang, check) {
    const browser = await launch({ width: 1200, height: 800, args: [`--lang=${lang}`, `--accept-lang=${lang}`] });
    try {
      const open = (id, query = '') => browser.load(`${ctx.daemon.origin}/a/${id}${query}`, { ready: "!!document.querySelector('iframe[name]')", ignore: IGNORE });
      const home = () => browser.load(`${ctx.daemon.origin}/#settings/language`, { ready: "!!document.querySelector('#oa-set-language')", ignore: IGNORE });
      await check(open, home);
    } finally {
      await browser.close();
    }
  }

  const address = page => page.evaluate("new URL(document.querySelector('iframe[name]').src).searchParams.get('lang')");

  it('opens in the browser’s language, as the Shell around it does', T, () => inBrowser('zh-CN', async open => {
    const design = await open(ctx.design);
    assert.equal(await design.evaluate('document.documentElement.lang'), 'zh-CN');
    assert.ok(await design.waitFor(EDITOR('design', 'zh-Hans', '画布工具'), 20000), 'the design editor is in Chinese');
    assert.deepEqual(design.problems, []);

    const board = await open(ctx.board);
    assert.ok(await board.waitFor(EDITOR('whiteboard', 'zh-Hans', '白板工具'), 20000), 'the whiteboard editor is in Chinese');
    assert.deepEqual(board.problems, []);
  }));

  it('takes the language the Shell’s address names over the browser’s', T, () => inBrowser('zh-CN', async open => {
    const board = await open(ctx.board, '?lang=ja-JP');
    assert.ok(await board.waitFor("location.pathname.startsWith('/whiteboard/') && document.documentElement.lang === 'ja-JP'", 20000), 'the whiteboard editor is in Japanese');
    assert.equal(await address(board), 'ja-JP');
  }));

  it('stays in English, with no language in its address, in an English browser', T, () => inBrowser('en-US', async open => {
    const board = await open(ctx.board);
    assert.ok(await board.waitFor(EDITOR('whiteboard', 'en', 'Board tools'), 20000), 'the whiteboard editor is in English');
    assert.equal(await address(board), null);
  }));

  /** Chooses a language in Settings (`''`: the browser's) and waits for the page to come back in it. */
  async function choose(page, language, shown) {
    await page.evaluate(`(() => { const select = document.querySelector('#oa-set-language'); select.value = '${language}'; select.dispatchEvent(new Event('change', { bubbles: true })); })()`);
    assert.ok(await page.waitFor(`document.querySelector('#oa-set-language')?.value === '${language}' && document.documentElement.lang === '${shown}'`, 20000), `the home page is in ${shown}`);
  }

  it('speaks the language chosen in Settings, over the browser’s, until it is left to the browser again', T, () => inBrowser('en-US', async (open, home) => {
    const settings = await home();
    assert.equal(await settings.evaluate('document.documentElement.lang'), 'en');
    await choose(settings, 'zh-CN', 'zh-CN');
    assert.ok(await settings.evaluate("document.body.innerText.includes('界面语言')"));
    assert.deepEqual(settings.problems, []);

    const board = await open(ctx.board);
    assert.equal(await board.evaluate('document.documentElement.lang'), 'zh-CN');
    assert.ok(await board.waitFor(EDITOR('whiteboard', 'zh-Hans', '白板工具'), 20000), 'the whiteboard editor is in Chinese');
    assert.equal(await address(board), 'zh-CN');

    await choose(settings, '', 'en');
    const again = await open(ctx.board);
    assert.ok(await again.waitFor(EDITOR('whiteboard', 'en', 'Board tools'), 20000), 'the whiteboard editor is in English again');
    assert.equal(await address(again), null);
  }));
});
