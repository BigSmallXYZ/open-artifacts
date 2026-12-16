// A portal on a sibling host, the site, and the editor on a separate content site. Only the site gets the cookie.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import fs from 'node:fs';
import { createServer } from 'node:http';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { findChrome, launch, screenshots } from './lib/browser.mjs';
import { freePort } from './lib/cloudflare.mjs';
import { abilities, writeNote } from './lib/host-page.mjs';
import { browserOff, fixtures, removeTmp, repoRoot, tmpDir } from './lib/target.mjs';

const T = { timeout: 120000 };
const DRAWN = '!!document.querySelector(".wb-elements [data-wb-id]")';
const shots = screenshots();
const built = ['dist/daemon/shell/index.html', 'dist/daemon/frame-host/client/shell.html', 'dist/server/editors/whiteboard/index.html'];
const skip = browserOff || !findChrome() ? 'no browser' : built.every(f => fs.existsSync(path.join(repoRoot, f))) ? false : 'run npm run build first';

describe('individual artifacts in a trusted portal', { skip }, () => {
  let browser, host, portal, app, allowed, other, cross, board, poll, cookie;
  const sessions = new Map();

  before(async () => {
    const { parseConfig } = await import('../packages/host/src/core/config.ts');
    const { sessionCookie } = await import('../packages/host/src/core/http.ts');
    const { startHost, parseNodeEnv } = await import('../packages/host/src/node/index.ts');
    portal = createServer((req, res) => {
      const src = req.url === '/nested' ? allowed : app + (req.url === '/poll' ? '/a/' + poll : req.url === '/library' ? '/' : '/a/' + board);
      res.writeHead(200, { 'content-type': 'text/html', 'cache-control': 'no-store' });
      res.end(`<!doctype html><link rel="icon" href="data:,"><script>
        window.received = [];
        addEventListener("message", e => { if (e.origin === ${JSON.stringify(app)}) received.push(e.data?.openArtifacts); });
        </script><style>body{font:16px system-ui}iframe{width:100%;height:88vh;border:1px solid #ccc}</style>
        <p>Internal portal</p><iframe src="${src}"></iframe>`);
    });
    portal.listen(0, '127.0.0.1');
    await once(portal, 'listening');
    [allowed, other, cross] = ['portal.oa', 'other.oa', 'portal.other'].map(name => `http://${name}.localhost:${portal.address().port}`);
    const port = await freePort();
    app = `http://app.oa.localhost:${port}`;
    const env = {
      OA_APP_ORIGIN: app, OA_CONTENT_ORIGIN: `http://{id}.content.localhost:${port}`,
      OA_DATA_DIR: tmpDir('host-portal'), OA_BIND: '127.0.0.1', OA_PORT: String(port),
      OA_SIGNING_KEYS: randomBytes(32).toString('hex'), OA_OWNER_KEY: randomBytes(32).toString('hex'),
      OA_FRAME_ANCESTORS: `${allowed},${cross}`,
    };
    const importFolder = folder => {
      const cli = path.join(repoRoot, 'packages/host/src/node/main.ts');
      const result = execFileSync(process.execPath, [cli, 'import', folder], { env: { ...process.env, ...env }, encoding: 'utf8', timeout: 60000 });
      const id = /as (art_[0-9a-z]+)/.exec(result)?.[1];
      assert.ok(id, result);
      return id;
    };
    board = importFolder(path.join(repoRoot, 'test-artifacts/whiteboard/elements'));
    const folder = tmpDir('portal-poll');
    fs.cpSync(path.join(fixtures, 'page-site'), folder, { recursive: true });
    fs.writeFileSync(path.join(folder, '.artifact.json'), JSON.stringify({ type: 'page', capabilities: { db: {}, user: true } }));
    poll = importFolder(folder);
    const config = parseConfig(env);
    cookie = sessionCookie(config);
    host = await startHost({ config, env: parseNodeEnv(env), uiDir: path.join(repoRoot, 'dist/daemon'), log: () => {} });
    const { catalog } = host;
    const { ownerUser } = await catalog.getArtifact(board);
    for (const role of ['owner', 'editor', 'commenter', 'viewer']) {
      const userId = role === 'owner' ? ownerUser : (await catalog.createUser({ name: 'Test ' + role })).id;
      if (role !== 'owner') {
        for (const artifactId of [board, poll]) await catalog.upsertGrant({ artifactId, subjectKind: 'user', subject: userId, role, createdBy: ownerUser });
      }
      sessions.set(role, (await catalog.createSession({ userId, ttlMs: 600000 })).token);
    }
    browser = await launch();
  });

  after(async () => {
    await browser?.close();
    await host?.stop();
    if (portal?.listening) await new Promise(resolve => portal.close(resolve));
    removeTmp();
  });

  // Install the session exactly as the site would after top-level sign-in.
  async function signIn(role) {
    const tab = await browser.load(app + '/auth/sign-in', { settle: 0 });
    await tab.cdp('Network.setCookie', { name: cookie.name, value: sessions.get(role), url: app, ...cookie.options });
    await tab.close();
  }

  it('keeps every role and saves edits without starting the local host protocol', T, async () => {
    for (const [role, comment, edit] of [['owner', 200, 200], ['editor', 200, 200], ['commenter', 200, 403], ['viewer', 403, 403]]) {
      await signIn(role);
      const tab = await browser.load(allowed, { ready: DRAWN, ignore: [/favicon\.ico/] });
      assert.ok((await tab.evaluateAll(DRAWN)).includes(true), 'the editor must draw in the portal');
      await tab.evaluate(`document.querySelector('iframe').contentWindow.postMessage({openArtifacts:'host_hello', caps:{}, agentName:'Portal'}, ${JSON.stringify(app)})`);
      assert.deepEqual(await abilities(tab), { role, comment, edit });
      if (role === 'editor') assert.equal(await writeNote(tab, 'kept', 'Saved from the portal'), 200);
      if (role === 'viewer') assert.ok(await tab.waitFor(`document.querySelector('[data-wb-id="kept"]')`, 10000));
      assert.deepEqual(await tab.evaluate('window.received'), []);
      await shots(tab, `portal-${role}.png`);
      await tab.close();
    }
  });

  it('lets an editor update a Page on its separate page host', T, async () => {
    await signIn('editor');
    const tab = await browser.load(allowed + '/poll', { ready: '!!window.pageTest' });
    const answers = await tab.evaluateAll(`window.pageTest && document.getElementById('me').textContent`);
    assert.ok(answers.includes(JSON.stringify({ owner: false, canEdit: true })), 'the editor should be able to update the poll');
    assert.ok((await tab.evaluateAll(`window.pageTest?.ask('Where should we meet?')`)).includes('ok'));
    assert.ok(await tab.waitFor(`document.getElementById('question')?.textContent === 'Where should we meet?'`));
    await shots(tab, 'portal-page.png');
    await tab.close();
  });

  it('blocks the library, an unlisted ancestor and a sign-in redirect even on a listed cross-site portal', T, async () => {
    await signIn('viewer');
    for (const url of [allowed + '/library', other, other + '/nested', cross]) {
      const tab = await browser.load(url);
      assert.ok(tab.problems.some(problem => problem.includes('frame-ancestors')), url);
      assert.ok(!(await tab.evaluateAll(DRAWN)).includes(true), url);
      assert.equal([...tab.urls].some(u => u.startsWith(app + '/auth/sign-in')), url === cross, url);
      await tab.close();
    }
  });
});
