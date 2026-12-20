// End-to-end test of Templates (the gallery) on the daemon's home page, in Chrome: a real daemon (in this process,
// from source, in a temporary home) whose marketplaces are folders on this computer, so nothing is asked of the
// network (the official one is not in its settings, and GitHub's addresses point at a port nobody listens on).
//
// - `team`: a folder marketplace with its lock (`marketplace build`): two templates (one on Slides with two pictures
//   and its words in Chinese, one on Docs) and a type with a page of its own.
// - `broken`: a folder that is not there yet.
// - `second`: a folder added from the Add marketplace… dialog.
//
// The Templates tab (between Artifacts and Settings) opens `#templates`: the team's cards show at once while `broken`
// says why it could not be read in its own tab, with Retry (which reads it once the folder is there). Search and the
// categories narrow the cards; a card's details show its pictures, publisher, source and SKILL.md (read when they
// open) and, beside its name, Install, Update and Uninstall, which act at once on a click (the button says
// Installing…, Updating… or Uninstalling… meanwhile; one that failed says why under the name and turns to Retry); the
// details of an update (the entry changed, its lock built again, the marketplace refreshed) say what it changes (a
// site added, SKILL.md's new line) before the click. Add marketplace… reads a folder, says how many entries it has and shows its tab. The new tiles end with the
// installed template and Browse templates…, which opens Templates. Settings → Types links there. A page in Chinese
// shows the template's Chinese words. An address naming a card (`#templates/<slug>@<marketplace>`) opens it.
//
// - `OA_E2E_SHOTS=<folder>`: the cards, a card's details (not installed, installed, an install that failed, an
//   update) and the new tiles go there.
//
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { promisify } from 'node:util';
import { after, before, describe, it } from 'node:test';
import { findChrome, launch, screenshots } from './lib/browser.mjs';
import { browserOff, removeTmp, repoRoot, tmpDir } from './lib/target.mjs';

const T = { timeout: 120000 };
const IGNORE = [/favicon\.ico/];
const BIN = path.join(repoRoot, 'packages', 'daemon', 'src', 'bin', 'open-artifacts.ts');
/** A 2×2 PNG: the cards' and the carousel's pictures. */
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAFklEQVR42mP8z8DAwMDAxMDAwMDAAAAOGAEFbB8mXgAAAABJRU5ErkJggg==', 'base64');
const GALLERY = "!!document.querySelector('[data-testid=gallery]')";
const card = key => `[data-gallery-card=${JSON.stringify(key)}]`;
const shots = screenshots();

function skip() {
  if (browserOff || !findChrome()) return 'no browser (E2E_BROWSER=0 or no Chrome)';
  if (!fs.existsSync(path.join(repoRoot, 'dist', 'daemon', 'home', 'library', 'index.html'))) return 'the home page is not built (npm run build)';
  return false;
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

/** A template on `base`: its manifest (with `extra`), its SKILL.md (with `more` at the end) and its pictures. */
function writeTemplate(dir, { slug, uid, base, name, version = '1.0.0', extra = {}, more = '' }) {
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  const description = `${name}: a template for ${base} artifacts.`;
  const manifest = { slug, uid, name, title: name, description, version, skill: 'SKILL.md', base, intents: [slug], when: `The person asks for a ${name.toLowerCase()}.`, engines: { openArtifacts: '>=1' }, ...extra };
  fs.writeFileSync(path.join(dir, 'artifact-type.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  fs.writeFileSync(path.join(dir, 'SKILL.md'), `---\nname: ${slug}\ndescription: >-\n  ${description}\n---\n\n# ${name}\n\nA template on ${base}: only what it adds.\n\n## Flow\n\n1. Ask what it is for.\n${more}`);
  for (const file of extra.gallery?.preview ?? []) {
    fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
    fs.writeFileSync(path.join(dir, file), PNG);
  }
}

/** A type with a page of its own: the `types new` page starter with `extra` in its manifest and `more` in its SKILL.md. */
async function writePageType(dir, { slug, uid, version = '1.0.0', extra = {}, more = '' }) {
  const { starterFiles } = await import('../packages/daemon/src/type-authoring.ts');
  fs.rmSync(dir, { recursive: true, force: true });
  for (const [file, text] of Object.entries(starterFiles({ id: slug, uid, name: `Team ${slug}`, template: 'page' }))) {
    fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
    fs.writeFileSync(path.join(dir, file), file === 'SKILL.md' ? text + more : text);
  }
  const manifest = JSON.parse(fs.readFileSync(path.join(dir, 'artifact-type.json'), 'utf8'));
  fs.writeFileSync(path.join(dir, 'artifact-type.json'), `${JSON.stringify({ ...manifest, version, ...extra }, null, 2)}\n`);
}

function writeMarketplace(dir, { name, title, entries }) {
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'marketplace.json'), JSON.stringify({ schema: 1, name, title, description: `${title}, for the test.`, owner: { name: 'Team Kits' }, entries: entries.map(e => ({ source: `./types/${e}` })) }, null, 2));
}

describe("the daemon's home page: Templates", { skip: skip() }, () => {
  const ctx = {};
  /** `open-artifacts …` from source, with the daemon's environment. */
  const cli = async args => {
    try {
      const { stdout, stderr } = await promisify(execFile)(process.execPath, [BIN, ...args], { cwd: ctx.workspace, env: ctx.env, timeout: 60000 });
      return { code: 0, stdout, stderr };
    } catch (e) {
      return { code: e.code, stdout: String(e.stdout ?? ''), stderr: String(e.stderr ?? '') };
    }
  };
  const build = async dir => {
    const run = await cli(['marketplace', 'build', dir]);
    assert.equal(run.code, 0, run.stdout + run.stderr);
  };
  /** A real click in the middle of the element `selector`, once it has stopped moving. */
  const clickOn = async (page, selector) => {
    assert.ok(await page.waitFor(`!!document.querySelector(${JSON.stringify(selector)})`, 15000), `nothing matches ${selector}`);
    const at = await page.evaluate(`(async () => {
      const e = document.querySelector(${JSON.stringify(selector)});
      e.scrollIntoView({ block: 'center' });
      const frame = () => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
      let last = null;
      for (let i = 0; i < 20; i++) {
        await frame();
        const r = e.getBoundingClientRect();
        const now = [r.x + r.width / 2, r.y + r.height / 2];
        if (last && last[0] === now[0] && last[1] === now[1]) return now;
        last = now;
      }
      return last;
    })()`);
    await page.click(...at);
  };
  const text = (page, selector) => page.evaluate(`document.querySelector(${JSON.stringify(selector)})?.textContent ?? null`);
  const address = page => page.evaluate('location.pathname + location.hash');
  /** The daemon's API, as the person's CLI calls it (with its token). */
  const api = async (route, body) => {
    const r = await fetch(`${ctx.daemon.origin}/api/open-artifacts.${route}`, {
      method: body ? 'POST' : 'GET',
      headers: { authorization: `Bearer ${ctx.daemon.token}`, ...(body ? { 'content-type': 'application/json' } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    const json = await r.json();
    assert.ok(r.ok, `${route}: ${JSON.stringify(json)}`);
    return json;
  };
  const installedVersion = id => {
    const file = path.join(ctx.installed, id, 'artifact-type.json');
    return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')).version : null;
  };

  before(async () => {
    const tmp = tmpDir('gallery');
    Object.assign(ctx, {
      home: path.join(tmp, 'home'),
      workspace: path.join(tmp, 'workspace'),
      installed: path.join(tmp, 'installed-types'),
      team: path.join(tmp, 'team-market'),
      broken: path.join(tmp, 'broken-market'),
      second: path.join(tmp, 'second-market'),
    });
    for (const dir of [ctx.home, ctx.workspace]) fs.mkdirSync(dir, { recursive: true });
    ctx.pollUid = randomUUID();
    writeTemplate(path.join(ctx.team, 'types', 'memo-deck'), {
      slug: 'memo-deck',
      uid: randomUUID(),
      base: 'slides',
      name: 'Memo deck',
      extra: {
        summary: 'A five-slide memo for the team.',
        author: { name: 'Team Kits' },
        gallery: { title: 'Turn a memo into five slides', summary: 'Five slides from a memo, in the team style.', category: 'presentations', tags: ['memo', 'deck'], preview: ['preview/1.png', 'preview/2.png'] },
        i18n: { 'zh-CN': { name: '备忘演示', summary: '把备忘录做成五页幻灯片。', gallery: { summary: '用团队风格把备忘录做成五页幻灯片。', tags: ['备忘', '演示'] } } },
      },
    });
    writeTemplate(path.join(ctx.team, 'types', 'weekly'), { slug: 'weekly', uid: randomUUID(), base: 'docs', name: 'Weekly report', extra: { summary: 'The weekly report, filled in from notes.', gallery: { category: 'writing', tags: ['report'] } } });
    await writePageType(path.join(ctx.team, 'types', 'poll'), { slug: 'poll', uid: ctx.pollUid, extra: { summary: 'A quick team poll.', gallery: { category: 'teams' } } });
    writeMarketplace(ctx.team, { name: 'team', title: 'Team kits', entries: ['memo-deck', 'weekly', 'poll'] });
    writeTemplate(path.join(ctx.second, 'types', 'standup'), { slug: 'standup', uid: randomUUID(), base: 'docs', name: 'Standup notes', extra: { summary: 'Standup notes in three lines.', gallery: { category: 'teams' } } });
    writeMarketplace(ctx.second, { name: 'second', title: 'Second shelf', entries: ['standup'] });
    // Only these marketplaces (the official one is not read here); the broken one a folder that is not there.
    fs.writeFileSync(
      path.join(ctx.home, 'settings.json'),
      JSON.stringify({ homeWorkspace: path.join(tmp, 'home-workspace'), marketplaces: { team: { source: { source: 'directory', path: ctx.team } }, broken: { source: { source: 'directory', path: ctx.broken } } } }),
    );
    for (const name of ['OPEN_ARTIFACTS_EXTRA_TYPES', 'OPEN_ARTIFACTS_SHELL_DIR', 'OPEN_ARTIFACTS_HOME_DIR', 'OPEN_ARTIFACTS_REMOTE', 'OPEN_ARTIFACTS_REMOTE_TOKEN', 'OPEN_ARTIFACTS_HARNESS', 'OPEN_ARTIFACTS_SESSION', 'OPEN_ARTIFACTS_TRUST_PROJECTS', 'CLAUDECODE']) delete process.env[name];
    const port = await freePort();
    const nobody = `http://127.0.0.1:${await freePort()}`;
    Object.assign(process.env, {
      OPEN_ARTIFACTS_HOME: ctx.home,
      OPEN_ARTIFACTS_USER_TYPES: path.join(tmp, 'types'),
      OPEN_ARTIFACTS_INSTALLED_TYPES: ctx.installed,
      OPEN_ARTIFACTS_TYPE_SERVER_HOME: path.join(tmp, 'servers'),
      OPEN_ARTIFACTS_PORT: String(port),
      OPEN_ARTIFACTS_OFFICIAL_SITE_URL: nobody,
      OPEN_ARTIFACTS_GITHUB_API: `${nobody}/api`,
      OPEN_ARTIFACTS_GITHUB_RAW: `${nobody}/raw`,
    });
    ctx.env = { ...process.env };
    for (const name of ['NODE_TEST_CONTEXT', 'NODE_OPTIONS']) delete ctx.env[name];
    await build(ctx.team);
    await build(ctx.second);
    const { startDaemon } = await import('../packages/daemon/src/daemon.ts');
    ctx.daemon = await startDaemon({ port, idleMs: 0, quiet: true, browse: null, harnessCli: async () => [] });
    ctx.browser = await launch({ width: 1200, height: 900 });
  });

  after(async () => {
    await ctx.browser?.close();
    await ctx.daemon?.close();
    removeTmp();
  });

  it('the Templates tab: each marketplace read on its own, one that cannot be read says so in its tab with Retry', T, async () => {
    const page = await ctx.browser.load(`${ctx.daemon.origin}/`, { ready: "!!document.querySelector('.oa-tile[data-type]')", ignore: IGNORE });
    try {
      assert.deepEqual(await page.evaluate("[...document.querySelectorAll('.oa-tabs .oa-tab')].map(t => t.textContent)"), ['Artifacts', 'Templates', 'Settings']);
      // The new tiles end with Browse templates… (nothing installed yet).
      assert.equal(await page.evaluate("document.querySelector('.oa-tiles li:last-child [data-testid=tile-browse]')?.textContent"), 'Browse templates…');
      await clickOn(page, '[data-testid=tab-gallery]');
      assert.ok(await page.waitFor(GALLERY, 10000), 'Templates did not open');
      assert.equal(await address(page), '/#templates');
      assert.ok(await page.waitFor(`!!document.querySelector('${card('memo-deck@team')}') && !!document.querySelector('${card('poll@team')}')`, 20000), `no team cards: ${await page.evaluate('document.body.innerText.slice(0, 800)')}`);
      // A card: its name, its marketplace, its line, the type it opens in, its publisher and how it stands.
      const deck = card('memo-deck@team');
      assert.equal(await text(page, `${deck} .oa-gcard-name`), 'Memo deck');
      assert.equal(await text(page, `${deck} .oa-gcard-key`), 'memo-deck@team');
      assert.equal(await text(page, `${deck} .oa-gcard-line`), 'Five slides from a memo, in the team style.');
      assert.match(await text(page, deck), /Opens in Slides/);
      assert.equal(await text(page, `${deck} .oa-gcard-by`), 'By Team Kits');
      assert.equal(await page.evaluate(`document.querySelector('${deck}').dataset.standing`), 'new');
      assert.equal(await text(page, `${deck} [data-testid=gallery-card-standing]`), 'Not installed');
      assert.match(await text(page, card('poll@team')), /Own page/);
      assert.equal(await page.evaluate(`document.querySelector('${deck} .oa-gcard-from .oa-set-tag')`), null, 'no Official mark on a marketplace that is not the official one');
      // Its first picture comes through the daemon, never from the marketplace's own address.
      assert.ok(await page.waitFor(`document.querySelector('${deck} img')?.naturalWidth > 0`, 10000), 'the picture did not load');
      assert.equal(await page.evaluate(`document.querySelector('${deck} img').getAttribute('src')`), '/api/open-artifacts.marketplaces.image?name=team&slug=memo-deck&path=preview%2F1.png');
      // The broken marketplace: the others show; its tab says why and offers Retry.
      assert.ok(await page.waitFor("document.querySelector('[data-gallery-tab=\"market:broken\"]')?.dataset.state === 'error'", 20000), 'the broken marketplace is not marked');
      assert.match(await text(page, '[data-testid=gallery-unread]'), /^1 sources? couldn’t be read/);
      await clickOn(page, '[data-gallery-tab="market:broken"]');
      assert.ok(await page.waitFor("!!document.querySelector('[data-gallery-market=broken] [data-testid=gallery-retry]')", 10000), 'no Retry in its tab');
      assert.match(await text(page, '[data-gallery-market=broken] [data-testid=gallery-source-error]'), /Couldn’t read broken: /);
      assert.equal(await page.evaluate('document.querySelectorAll("[data-gallery-card]").length'), 0);
      // The folder is there now: Retry reads it.
      fs.cpSync(ctx.second, ctx.broken, { recursive: true });
      fs.writeFileSync(path.join(ctx.broken, 'marketplace.json'), fs.readFileSync(path.join(ctx.second, 'marketplace.json'), 'utf8').replace('"second"', '"broken"'));
      await build(ctx.broken);
      await clickOn(page, '[data-gallery-market=broken] [data-testid=gallery-retry]');
      assert.ok(await page.waitFor(`!!document.querySelector('${card('standup@broken')}')`, 20000), `Retry did not read it: ${await text(page, '[data-gallery-market=broken]')}`);
      assert.equal(await page.evaluate("document.querySelector('[data-gallery-tab=\"market:broken\"]').dataset.state"), 'ready');
      await clickOn(page, '[data-gallery-tab=all]');
      await shots(page, 'templates.png');
      assert.deepEqual(page.problems, []);
    } finally {
      await page.close();
    }
  });

  it('search and the categories narrow the cards', T, async () => {
    const page = await ctx.browser.load(`${ctx.daemon.origin}/#templates`, { ready: `!!document.querySelector('${card('weekly@team')}')`, ignore: IGNORE });
    try {
      const shown = () => page.evaluate("[...document.querySelectorAll('[data-gallery-card]')].map(e => e.dataset.galleryCard).sort()");
      await clickOn(page, '[data-gallery-category=presentations]');
      assert.deepEqual(await shown(), ['memo-deck@team']);
      await clickOn(page, '[data-gallery-category=""]');
      await clickOn(page, '[data-testid=gallery-search]');
      await page.type('weekly report');
      assert.ok(await page.waitFor("document.querySelectorAll('[data-gallery-card]').length === 1", 5000));
      assert.deepEqual(await shown(), ['weekly@team']);
      await page.type(' nothing-like-it');
      assert.ok(await page.waitFor("!!document.querySelector('[data-testid=gallery-empty]')", 5000));
      assert.equal(await text(page, '[data-testid=gallery-empty]'), 'No templates match.');
      assert.deepEqual(page.problems, []);
    } finally {
      await page.close();
    }
  });

  /** Keeps every wording of the details' buttons beside the name from now on, in `window.__acts`. */
  const watchActs = page =>
    page.evaluate(`(() => {
      window.__acts = [];
      const read = () => {
        const text = document.querySelector('[data-testid=gallery-detail-actions]')?.textContent ?? '';
        if (window.__acts.at(-1) !== text) window.__acts.push(text);
      };
      read();
      new MutationObserver(read).observe(document.querySelector('[data-testid=gallery-detail]'), { subtree: true, childList: true, characterData: true, attributes: true });
    })()`);
  const acts = page => page.evaluate('window.__acts');

  it("a card's details: pictures, publisher, source, SKILL.md; Install and Uninstall beside the name act at once", T, async () => {
    const page = await ctx.browser.load(`${ctx.daemon.origin}/#templates`, { ready: `!!document.querySelector('${card('memo-deck@team')}')`, ignore: IGNORE });
    try {
      await clickOn(page, card('memo-deck@team'));
      assert.ok(await page.waitFor("!!document.querySelector('[data-testid=gallery-detail]')", 10000), 'the details did not open');
      assert.equal(await address(page), '/#templates/memo-deck%40team');
      assert.ok(await page.waitFor("!!document.querySelector('[data-testid=gallery-skill]')", 20000), `no SKILL.md: ${await text(page, '[data-testid=gallery-detail]')}`);
      assert.equal(await text(page, '[data-testid=gallery-skill]'), fs.readFileSync(path.join(ctx.team, 'types', 'memo-deck', 'SKILL.md'), 'utf8'));
      assert.equal(await text(page, '[data-testid=gallery-detail-publisher]'), 'Team Kits');
      assert.match(await text(page, '[data-testid=gallery-detail-source]'), /^memo-deck@team \(.*team-market\), at [0-9a-f]{12}$/);
      assert.equal(await text(page, '[data-testid=gallery-detail-version]'), '1.0.0');
      // Two pictures, one at a time.
      assert.equal(await page.evaluate("document.querySelector('[data-testid=gallery-pictures]').dataset.at"), '0');
      await clickOn(page, '[data-testid=gallery-picture-next]');
      assert.ok(await page.waitFor("document.querySelector('[data-testid=gallery-pictures]').dataset.at === '1'", 5000));
      assert.ok(await page.waitFor("document.querySelector('.oa-gshow-img')?.naturalWidth > 0", 10000), 'the second picture did not load');
      await shots(page, 'templates-details.png');
      // What an install brings is on screen before it: the line every agent session will be told, as it is.
      assert.equal(await text(page, '[data-testid=gallery-prompt-line]'), '- memo-deck (memo-deck@team): Memo deck. The person asks for a memo deck. Makes slides artifacts.');
      assert.match(await text(page, '[data-testid=gallery-detail]'), /Every agent session is told this line/);
      // Install is beside the name, at the top right, and the only button there; nothing is installed before the click.
      assert.equal(await text(page, '.oa-gdetail-head [data-testid=gallery-detail-actions]'), 'Install');
      const place = await page.evaluate(`(() => {
        const box = s => document.querySelector(s).getBoundingClientRect();
        const [button, name, panel] = [box('[data-testid=gallery-install]'), box('.oa-gdetail-head h2'), box('[data-testid=gallery-detail]')];
        return { right: panel.right - button.right, sameRow: button.top < name.bottom && button.bottom > name.top, after: button.left > name.left };
      })()`);
      assert.ok(place.sameRow && place.after && place.right < 40, `Install is not at the top right: ${JSON.stringify(place)}`);
      assert.equal(installedVersion('memo-deck'), null, 'nothing is installed before the click');
      // One click installs it: the button says so meanwhile, and no confirmation comes between.
      await watchActs(page);
      await clickOn(page, '[data-testid=gallery-install]');
      assert.ok(await page.waitFor(`document.querySelector('${card('memo-deck@team')}')?.dataset.standing === 'installed'`, 20000), `the card did not turn to installed: ${await text(page, '[data-testid=gallery-detail]')}`);
      assert.equal(installedVersion('memo-deck'), '1.0.0');
      assert.ok(await page.waitFor("document.querySelector('[data-testid=gallery-detail-standing]')?.textContent === 'Installed'", 10000));
      assert.ok(await page.waitFor("document.querySelector('[data-testid=gallery-detail-actions]')?.textContent === 'Uninstall'", 10000), `not Uninstall after the install: ${JSON.stringify(await acts(page))}`);
      assert.deepEqual(await acts(page), ['Install', 'Installing…', 'Uninstall'], 'Install, at work, then Uninstall, and never an Install on an installed one');
      assert.equal(await page.evaluate("!!document.querySelector('[data-step=confirm]')"), false, 'a confirmation came between');
      assert.equal(await page.evaluate("!!document.querySelector('[data-testid=gallery-action-error]')"), false);
      await shots(page, 'templates-details-installed.png');
      // One click uninstalls it, and the details stay, to install it again.
      await watchActs(page);
      await clickOn(page, '[data-testid=gallery-uninstall]');
      assert.ok(await page.waitFor(`document.querySelector('${card('memo-deck@team')}')?.dataset.standing === 'new'`, 20000), 'the card did not turn back to not installed');
      assert.equal(installedVersion('memo-deck'), null);
      assert.ok(await page.waitFor("document.querySelector('[data-testid=gallery-detail-actions]')?.textContent === 'Install'", 10000));
      assert.deepEqual(await acts(page), ['Uninstall', 'Uninstalling…', 'Install']);
      assert.equal(await text(page, '[data-testid=gallery-detail-standing]'), 'Not installed');
      assert.equal(await page.evaluate("!!document.querySelector('[data-testid=gallery-start]')"), false, 'New from this on one that is gone');
      // And again: the package the first install took is read again by this one.
      await clickOn(page, '[data-testid=gallery-install]');
      assert.ok(await page.waitFor(`document.querySelector('${card('memo-deck@team')}')?.dataset.standing === 'installed'`, 20000), `not installed again: ${await text(page, '[data-testid=gallery-action-error]')}`);
      assert.equal(installedVersion('memo-deck'), '1.0.0');
      // New from this, once the library lists its tile.
      assert.ok(await page.waitFor("!!document.querySelector('[data-testid=gallery-start]')", 20000), 'no New from this');
      await clickOn(page, '[data-testid=gallery-detail-close]');
      assert.ok(await page.waitFor("!document.querySelector('[data-testid=gallery-detail]')", 5000));
      assert.equal(await address(page), '/#templates');
      // The Installed tab has it.
      await clickOn(page, '[data-gallery-tab=installed]');
      assert.ok(await page.waitFor(`!!document.querySelector('${card('memo-deck@team')}') && !document.querySelector('${card('weekly@team')}')`, 5000));
      assert.deepEqual(page.problems, []);
    } finally {
      await page.close();
    }
  });

  it('an install or an uninstall that fails says why under the name, and its button turns to Retry', T, async () => {
    const page = await ctx.browser.load(`${ctx.daemon.origin}/#templates/weekly%40team`, { ready: "!!document.querySelector('[data-testid=gallery-skill]')", ignore: [...IGNORE, /open-artifacts\.types\.(install|uninstall)/, /404|Failed to load resource/] });
    const state = selector => page.evaluate(`document.querySelector(${JSON.stringify(selector)})?.dataset.state ?? null`);
    try {
      assert.equal(await state('[data-testid=gallery-install]'), 'idle');
      // The package the details read is gone from the daemon before the click: the install is refused.
      fs.rmSync(path.join(ctx.home, 'types-staging'), { recursive: true, force: true });
      await watchActs(page);
      await clickOn(page, '[data-testid=gallery-install]');
      assert.ok(await page.waitFor("document.querySelector('[data-testid=gallery-action-error]')?.dataset.failed === 'install'", 20000), `no word of the failed install: ${JSON.stringify(await acts(page))}`);
      assert.match(await text(page, '.oa-gdetail-top [data-testid=gallery-action-error]'), /^Could not install it: .*no longer waiting to be installed/);
      assert.equal(await state('[data-testid=gallery-install]'), 'failed');
      assert.deepEqual(await acts(page), ['Install', 'Installing…', 'Retry']);
      await shots(page, 'templates-install-failed.png');
      assert.equal(installedVersion('weekly'), null);
      assert.equal(await text(page, '[data-testid=gallery-detail-standing]'), 'Not installed');
      // Retry reads the package again and installs it; the failure's words go.
      await clickOn(page, '[data-testid=gallery-install]');
      assert.ok(await page.waitFor(`document.querySelector('${card('weekly@team')}')?.dataset.standing === 'installed'`, 20000), `Retry did not install it: ${await text(page, '[data-testid=gallery-action-error]')}`);
      assert.equal(installedVersion('weekly'), '1.0.0');
      assert.equal(await page.evaluate("!!document.querySelector('[data-testid=gallery-action-error]')"), false);
      assert.ok(await page.waitFor("document.querySelector('[data-testid=gallery-detail-actions]')?.textContent === 'Uninstall'", 10000));

      // Uninstalled from elsewhere (as the CLI would) under the page: its Uninstall is refused, and says why.
      await api('types.uninstall', { id: 'weekly' });
      await watchActs(page);
      await clickOn(page, '[data-testid=gallery-uninstall]');
      assert.ok(await page.waitFor("document.querySelector('[data-testid=gallery-action-error]')?.dataset.failed === 'uninstall'", 20000), `no word of the failed uninstall: ${JSON.stringify(await acts(page))}`);
      assert.match(await text(page, '[data-testid=gallery-action-error]'), /^Could not uninstall it: weekly is not an installed type/);
      assert.deepEqual((await acts(page)).slice(0, 3), ['Uninstall', 'Uninstalling…', 'Retry']);
      // How it stands is read again after the failure: it is not here, so the details offer Install.
      assert.ok(await page.waitFor("document.querySelector('[data-testid=gallery-detail-actions]')?.textContent === 'Install'", 20000), `the details did not catch up: ${JSON.stringify(await acts(page))}`);
      assert.equal(await text(page, '[data-testid=gallery-detail-standing]'), 'Not installed');
    } finally {
      await page.close();
    }
  });

  it("an update's details say what it changes, and Update updates at once", T, async () => {
    // poll@team installed through the daemon (as the CLI would), then changed in its marketplace.
    const preview = await api('types.preview', { entry: 'poll@team' });
    await api('types.install', { sha256: preview.sha256 });
    assert.equal(installedVersion('poll'), '1.0.0');
    await writePageType(path.join(ctx.team, 'types', 'poll'), {
      slug: 'poll',
      uid: ctx.pollUid,
      version: '1.1.0',
      extra: { summary: 'A quick team poll.', gallery: { category: 'teams' }, openArtifacts: { network: ['https://api.example.com'] } },
      more: '\nKeep it to one question.\n',
    });
    await build(ctx.team);
    const page = await ctx.browser.load(`${ctx.daemon.origin}/#templates`, { ready: `!!document.querySelector('${card('poll@team')}')`, ignore: IGNORE });
    try {
      assert.ok(await page.waitFor(`document.querySelector('${card('poll@team')}')?.dataset.standing === 'installed'`, 10000), 'the marketplace as last read');
      await clickOn(page, '[data-gallery-market-row=team] [data-testid=gallery-market-refresh]');
      assert.ok(await page.waitFor(`document.querySelector('${card('poll@team')}')?.dataset.standing === 'update'`, 20000), 'no update after Refresh');
      await clickOn(page, card('poll@team'));
      assert.ok(await page.waitFor("!!document.querySelector('[data-testid=gallery-update]')", 10000));
      assert.match(await text(page, '[data-testid=gallery-update]'), /1\.1\.0/);
      assert.match(await text(page, '[data-testid=gallery-detail-version]'), /1\.1\.0.*1\.0\.0/);
      // What it changes from the installed copy is in the details, before any click.
      assert.ok(await page.waitFor("!!document.querySelector('[data-step=info] [data-testid=type-preview-changes]')", 20000), `no changes: ${await text(page, '[data-testid=gallery-detail]')}`);
      assert.match(await text(page, '[data-testid=type-preview-changes]'), /https:\/\/api\.example\.com/);
      assert.equal(await page.evaluate("[...document.querySelectorAll('[data-testid=type-preview-skill-diff] [data-line=added]')].some(e => e.textContent.includes('Keep it to one question.'))"), true);
      assert.equal(await text(page, '[data-testid=gallery-detail-network]'), 'https://api.example.com', 'the facts are the new version’s');
      assert.equal(await text(page, '.oa-gdetail-head [data-testid=gallery-detail-actions]'), 'UninstallUpdate to 1.1.0');
      assert.equal(installedVersion('poll'), '1.0.0', 'nothing is updated before the click');
      await shots(page, 'templates-update.png');
      // One click updates it: the button says so meanwhile, and no confirmation comes between.
      await watchActs(page);
      await clickOn(page, '[data-testid=gallery-update]');
      assert.ok(await page.waitFor(`document.querySelector('${card('poll@team')}')?.dataset.standing === 'installed'`, 20000), `the card did not turn to installed: ${await text(page, '[data-testid=gallery-action-error]')}`);
      assert.equal(installedVersion('poll'), '1.1.0');
      assert.ok(await page.waitFor("document.querySelector('[data-testid=gallery-detail-actions]')?.textContent === 'Uninstall'", 10000), `Update stayed: ${JSON.stringify(await acts(page))}`);
      assert.deepEqual(await acts(page), ['UninstallUpdate to 1.1.0', 'UninstallUpdating…', 'Uninstall']);
      assert.equal(await page.evaluate("!!document.querySelector('[data-step=confirm], [data-testid=type-preview-changes], [data-testid=gallery-action-error]')"), false, 'a confirmation, or the changes of an update that is done');
      assert.deepEqual(page.problems, []);
    } finally {
      await page.close();
    }
  });

  it('a type no source lists any more is asked about before it is uninstalled, and its card goes with it', T, async () => {
    // A template installed from a marketplace that is then removed: the type stays, and only this computer lists it.
    const lone = path.join(path.dirname(ctx.team), 'lone-market');
    writeTemplate(path.join(lone, 'types', 'handover'), { slug: 'handover', uid: randomUUID(), base: 'docs', name: 'Handover notes', extra: { summary: 'Handover notes for the next shift.' } });
    writeMarketplace(lone, { name: 'lone', title: 'Lone shelf', entries: ['handover'] });
    await build(lone);
    await api('marketplaces.add', { source: lone });
    const preview = await api('types.preview', { entry: 'handover@lone' });
    await api('types.install', { sha256: preview.sha256 });
    await api('marketplaces.remove', { name: 'lone' });
    assert.equal(installedVersion('handover'), '1.0.0');
    const page = await ctx.browser.load(`${ctx.daemon.origin}/#templates`, { ready: GALLERY, ignore: IGNORE });
    try {
      assert.ok(await page.waitFor(`!!document.querySelector('${card('local:handover')}')`, 20000), `no card of its own: ${await page.evaluate("JSON.stringify([...document.querySelectorAll('[data-gallery-card]')].map(e => e.dataset.galleryCard + ' ' + e.dataset.standing))")}`);
      await clickOn(page, card('local:handover'));
      assert.ok(await page.waitFor("document.querySelector('[data-testid=gallery-detail-actions]')?.textContent === 'Uninstall'", 10000), `no Uninstall: ${await text(page, '[data-testid=gallery-detail]')}`);
      // Uninstall asks first here (Templates could not install it again); Cancel leaves it.
      await clickOn(page, '[data-testid=gallery-uninstall]');
      assert.ok(await page.waitFor("!!document.querySelector('[data-testid=gallery-uninstall-dialog]')", 10000), 'no question before the uninstall');
      assert.match(await text(page, '[data-testid=gallery-uninstall-dialog]'), /Uninstall Handover notes\?.*No source here lists it/);
      assert.equal(installedVersion('handover'), '1.0.0', 'nothing is uninstalled before the answer');
      await clickOn(page, '[data-testid=gallery-uninstall-dialog] .oa-btn:not([data-danger])');
      assert.ok(await page.waitFor("!!document.querySelector('[data-testid=gallery-detail] [data-step=info]')", 10000), 'Cancel did not go back to the details');
      assert.equal(installedVersion('handover'), '1.0.0');
      // Confirmed: it is uninstalled, the details close and its card is gone.
      await clickOn(page, '[data-testid=gallery-uninstall]');
      await clickOn(page, '[data-testid=gallery-uninstall-confirm]');
      assert.ok(await page.waitFor(`!document.querySelector('[data-testid=gallery-detail]') && !document.querySelector('${card('local:handover')}')`, 20000), `the card or its details stayed: ${await text(page, '[data-testid=gallery-action-error]')}`);
      assert.equal(installedVersion('handover'), null);
      assert.equal(await address(page), '/#templates');
      assert.equal(await page.evaluate("!!document.querySelector('[data-testid=gallery-missing]')"), false);
      assert.deepEqual(page.problems, []);
    } finally {
      await page.close();
    }
  });

  it('Add marketplace… reads a folder, says what it found and shows its tab', T, async () => {
    const page = await ctx.browser.load(`${ctx.daemon.origin}/#templates`, { ready: `!!document.querySelector('${card('weekly@team')}')`, ignore: IGNORE });
    try {
      await clickOn(page, '[data-testid=gallery-add-market]');
      await clickOn(page, '[data-testid=gallery-add-form] input[name=source]');
      await page.type(ctx.second);
      await clickOn(page, '[data-testid=gallery-add-submit]');
      assert.ok(await page.waitFor("!!document.querySelector('[data-testid=gallery-add-done]')", 20000), `not added: ${await text(page, '[data-testid=gallery-add-dialog]')}`);
      assert.equal(await text(page, '[data-testid=gallery-add-done]'), 'Added second (1 in its list).');
      assert.equal(JSON.parse(fs.readFileSync(path.join(ctx.home, 'settings.json'), 'utf8')).marketplaces.second.source.path, ctx.second);
      await clickOn(page, '[data-testid=gallery-add-show]');
      assert.ok(await page.waitFor("document.querySelector('[data-gallery-tab=\"market:second\"]')?.getAttribute('aria-current') === 'page'", 10000), 'its tab is not on screen');
      assert.ok(await page.waitFor(`!!document.querySelector('${card('standup@second')}')`, 20000), 'its entry is not shown');
      assert.equal(await text(page, '[data-gallery-market=second] h3'), 'Second shelf');
      assert.ok(await page.waitFor("!!document.querySelector('[data-gallery-market-row=second]')", 5000), 'not listed under the cards');
      assert.deepEqual(page.problems, []);
    } finally {
      await page.close();
    }
  });

  it('the new tiles end with the installed template and Browse templates…; Settings → Types links to Templates', T, async () => {
    const page = await ctx.browser.load(`${ctx.daemon.origin}/`, { ready: "!!document.querySelector('.oa-tile[data-type=memo-deck]')", ignore: IGNORE });
    try {
      const tiles = await page.evaluate("[...document.querySelectorAll('.oa-tiles .oa-tile')].map(b => b.dataset.type ?? b.dataset.testid)");
      assert.equal(tiles.at(-1), 'tile-browse');
      assert.ok(tiles.indexOf('memo-deck') > tiles.indexOf('page'), `the template after the built-in types: ${tiles}`);
      assert.equal(await text(page, '.oa-tile[data-type=memo-deck] .oa-tile-label'), 'Memo deck');
      await shots(page, 'templates-tiles.png');
      await clickOn(page, '[data-testid=tile-browse]');
      assert.ok(await page.waitFor(GALLERY, 10000), 'Browse templates… did not open Templates');
      assert.equal(await address(page), '/#templates');
      await clickOn(page, '[data-testid=tab-settings]');
      await clickOn(page, '.oa-set-nav-item[data-section=types]');
      assert.ok(await page.waitFor("!!document.querySelector('[data-testid=types-gallery-link]')", 10000), 'no link to Templates');
      assert.equal(await page.evaluate("!!document.querySelector('[data-connected-sites]')"), false, "the sites' types are in Templates now");
      await clickOn(page, '[data-testid=types-gallery-link] button');
      assert.ok(await page.waitFor(GALLERY, 10000));
      // An address naming a card opens it; the first name of the view's address too.
      await page.evaluate("location.hash = '#gallery/weekly%40team'");
      assert.ok(await page.waitFor("document.querySelector('[data-testid=gallery-detail] [data-gallery-detail]')?.dataset.galleryDetail === 'weekly@team'", 10000), 'the address did not open the card');
      assert.ok(await page.waitFor("location.hash === '#templates/weekly%40team'", 5000), 'the address is written as #templates');
      assert.deepEqual(page.problems, []);
    } finally {
      await page.close();
    }
  });

  it("a page in Chinese shows a template's Chinese words", T, async () => {
    const zh = await launch({ width: 1200, height: 900, args: ['--lang=zh-CN', '--accept-lang=zh-CN'] });
    try {
      const page = await zh.load(`${ctx.daemon.origin}/#templates`, { ready: `!!document.querySelector('${card('memo-deck@team')}')`, ignore: IGNORE });
      assert.equal(await text(page, '[data-testid=tab-gallery]'), '模板库');
      assert.equal(await text(page, `${card('memo-deck@team')} .oa-gcard-name`), '备忘演示');
      assert.equal(await text(page, `${card('memo-deck@team')} .oa-gcard-line`), '用团队风格把备忘录做成五页幻灯片。');
      assert.equal(await text(page, `${card('weekly@team')} .oa-gcard-name`), 'Weekly report', 'no Chinese words: its own');
      assert.equal(await text(page, '[data-gallery-category=presentations]'), '演示与汇报');
      assert.deepEqual(page.problems, []);
      await page.close();
    } finally {
      await zh.close();
    }
  });
});
