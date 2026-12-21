// End-to-end test of a template's Use on the daemon's home page, in Chrome: a real daemon (in this process, from
// source, in a temporary home) with two marketplaces, and nothing asked of the network.
//
// - `open-artifacts`, the official marketplace, on a stand-in for GitHub (lib/fake-github.mjs) at the official
//   repository: two templates on Docs, one with a start form (the talk brief of e2e/fixtures/template-start, a picture
//   added, no site to reach) and one without.
// - `team`, a folder marketplace with its lock: a template on Slides with a start form, reaching one site.
//
// The home page shows "Start from an official template" under the new tiles, with the official templates' cards
// (Official, Based on Docs) and Browse all templates → in place of the Browse templates… tile. A template's details
// say what its start form will ask and, not installed yet, how big it is. Use on the official one opens one dialog:
// what installs first, then its form as the marketplace lists it; Install and start installs it and makes the artifact
// with what was filled in. Use on the team's shows first what it would install, read from its files (where it comes
// from, the site it reaches, its files and their size, that they match the marketplace's checksum, its SKILL.md);
// nothing is installed before Install and use, which then opens its start form. In its details, where all that is on
// screen already, Use this template installs it at the click and opens its start form.
//
// Ask your agent, the way round the form: a template's start form, its details and an official template's install
// dialog show its prompt in a box the person can add to, with Copy, which copies what is in the box. The prompt names
// the template by its marketplace entry (`open-artifacts://type/talk-brief@open-artifacts`) and asks for the person's
// preferred language. An explicit choice is remembered across templates. An agent given the prompt makes an
// artifact with exactly that template. One not installed here answers the agent `type_missing` with the link that opens
// its details, and its install dialog's Install and copy installs it and copies the box.
//
// - `OA_E2E_SHOTS=<folder>`: the home page's row, the details, the install-and-start dialog and the confirmation go there.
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
import { fakeGitHub } from './lib/fake-github.mjs';
import { until } from './lib/http.mjs';
import { browserOff, removeTmp, repoRoot, tmpDir } from './lib/target.mjs';

const T = { timeout: 120000 };
const BIN = path.join(repoRoot, 'packages', 'daemon', 'src', 'bin', 'open-artifacts.ts');
const FIXTURE = path.join(repoRoot, 'e2e', 'fixtures', 'template-start', 'talk-brief');
const OFFICIAL_REPO = 'openartifactsai/open-artifacts-templates';
/** A 2×2 PNG: the official template's picture. */
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAFklEQVR42mP8z8DAwMDAxMDAwMDAAAAOGAEFbB8mXgAAAABJRU5ErkJggg==', 'base64');
const IGNORE = [/favicon\.ico/];
const shots = screenshots();
const card = (key) => `[data-gallery-card=${JSON.stringify(key)}]`;
const HOME = "!!document.querySelector('[data-testid=home-templates] [data-testid=template-card]')";
/** Sets a `<select>` (an expression) to `value`, as the person picking it does. */
const pickIn = (select, value) =>
  `(() => { const el = ${select}; Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(el, ${JSON.stringify(value)}); el.dispatchEvent(new Event('change', { bubbles: true })); })()`;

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

/** A template folder: its manifest (with `manifest`), its SKILL.md and its pictures. */
function writeTemplate(dir, manifest, skill) {
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'artifact-type.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  fs.writeFileSync(path.join(dir, 'SKILL.md'), skill);
  for (const file of manifest.gallery?.preview ?? []) {
    fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
    fs.writeFileSync(path.join(dir, file), PNG);
  }
}

function writeMarketplace(dir, { name, title, entries }) {
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'marketplace.json'), JSON.stringify({ schema: 1, name, title, description: `${title}, for the test.`, owner: { name: title }, entries: entries.map((e) => ({ source: `./types/${e}` })) }, null, 2));
}

describe("the daemon's home page: a template's Use", { skip: skip() }, () => {
  const ctx = {};
  const cli = async (args) => {
    try {
      const { stdout, stderr } = await promisify(execFile)(process.execPath, [BIN, ...args], { cwd: ctx.workspace, env: ctx.env, timeout: 60000 });
      return { code: 0, stdout, stderr };
    } catch (e) {
      return { code: e.code, stdout: String(e.stdout ?? ''), stderr: String(e.stderr ?? '') };
    }
  };
  const build = async (dir) => {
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
  const texts = (page, selector) => page.evaluate(`[...document.querySelectorAll(${JSON.stringify(selector)})].map(e => e.textContent)`);
  const installedVersion = (id) => {
    const file = path.join(ctx.installed, id, 'artifact-type.json');
    return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')).version : null;
  };
  /** A daemon route, as the page calls it. */
  const api = async (route, body) => {
    const r = await fetch(`${ctx.daemon.origin}/api/open-artifacts.${route}`, { method: 'POST', headers: { authorization: `Bearer ${ctx.daemon.token}`, 'content-type': 'application/json' }, body: JSON.stringify(body) });
    const json = await r.json();
    assert.ok(r.ok, `${route}: ${JSON.stringify(json)}`);
    return json;
  };

  before(async () => {
    const tmp = tmpDir('template-use');
    Object.assign(ctx, {
      home: path.join(tmp, 'home'),
      workspace: path.join(tmp, 'workspace'),
      installed: path.join(tmp, 'installed-types'),
      official: path.join(tmp, 'official-repo'),
      team: path.join(tmp, 'team-market'),
    });
    for (const dir of [ctx.home, ctx.workspace]) fs.mkdirSync(dir, { recursive: true });
    // The official marketplace: the talk brief on Docs (its start form, a picture, no site), and a template with no form.
    const brief = JSON.parse(fs.readFileSync(path.join(FIXTURE, 'artifact-type.json'), 'utf8'));
    delete brief.openArtifacts;
    writeTemplate(
      path.join(ctx.official, 'types', 'talk-brief'),
      { ...brief, base: 'docs', license: 'MIT', author: { name: 'Open Artifacts' }, gallery: { category: 'writing', preview: ['preview/1.png'] } },
      fs.readFileSync(path.join(FIXTURE, 'SKILL.md'), 'utf8'),
    );
    writeTemplate(
      path.join(ctx.official, 'types', 'one-pager'),
      { slug: 'one-pager', uid: randomUUID(), name: 'One-pager', title: 'One-pager', description: 'A one-page summary.', summary: 'One page, said plainly.', version: '1.0.0', skill: 'SKILL.md', base: 'docs', intents: ['one-pager'], when: 'The person asks for a one-pager.', engines: { openArtifacts: '>=1' } },
      '---\nname: one-pager\ndescription: >-\n  A one-page summary.\n---\n\n# One-pager\n\nA template on docs.\n',
    );
    writeMarketplace(ctx.official, { name: 'open-artifacts', title: 'Open Artifacts', entries: ['talk-brief', 'one-pager'] });
    // A third party's: a memo on Slides with a start form, reaching one site.
    ctx.memoSkill = '---\nname: memo\ndescription: >-\n  A memo, as five slides.\n---\n\n# Memo\n\nA template on slides: five slides from a memo.\n';
    writeTemplate(
      path.join(ctx.team, 'types', 'memo'),
      {
        slug: 'memo',
        uid: randomUUID(),
        name: 'Memo',
        title: 'Memo',
        description: 'A memo, as five slides.',
        summary: 'Five slides from a memo.',
        version: '2.1.0',
        skill: 'SKILL.md',
        base: 'slides',
        intents: ['memo'],
        when: 'The person asks for a memo deck.',
        engines: { openArtifacts: '>=1' },
        openArtifacts: { network: ['https://api.example.com'] },
        inputs: [{ id: 'topic', label: 'Topic', type: 'text', required: true }],
      },
      ctx.memoSkill,
    );
    writeMarketplace(ctx.team, { name: 'team', title: 'Team shelf', entries: ['memo'] });
    fs.writeFileSync(
      path.join(ctx.home, 'settings.json'),
      JSON.stringify({
        homeWorkspace: path.join(tmp, 'home-workspace'),
        marketplaces: { 'open-artifacts': { source: { source: 'github', repo: OFFICIAL_REPO, ref: 'main' } }, team: { source: { source: 'directory', path: ctx.team } } },
      }),
    );
    for (const name of ['OPEN_ARTIFACTS_EXTRA_TYPES', 'OPEN_ARTIFACTS_SHELL_DIR', 'OPEN_ARTIFACTS_HOME_DIR', 'OPEN_ARTIFACTS_REMOTE', 'OPEN_ARTIFACTS_REMOTE_TOKEN', 'OPEN_ARTIFACTS_HARNESS', 'OPEN_ARTIFACTS_SESSION', 'OPEN_ARTIFACTS_TRUST_PROJECTS', 'CLAUDECODE']) delete process.env[name];
    ctx.github = fakeGitHub();
    const github = await ctx.github.listen();
    const port = await freePort();
    Object.assign(process.env, {
      OPEN_ARTIFACTS_HOME: ctx.home,
      OPEN_ARTIFACTS_USER_TYPES: path.join(tmp, 'types'),
      OPEN_ARTIFACTS_INSTALLED_TYPES: ctx.installed,
      OPEN_ARTIFACTS_TYPE_SERVER_HOME: path.join(tmp, 'servers'),
      OPEN_ARTIFACTS_PORT: String(port),
      OPEN_ARTIFACTS_OFFICIAL_SITE_URL: `http://127.0.0.1:${await freePort()}`,
      OPEN_ARTIFACTS_GITHUB_API: `${github}/api`,
      OPEN_ARTIFACTS_GITHUB_RAW: `${github}/raw`,
    });
    ctx.env = { ...process.env };
    for (const name of ['NODE_TEST_CONTEXT', 'NODE_OPTIONS']) delete ctx.env[name];
    await build(ctx.official);
    await build(ctx.team);
    ctx.github.push(OFFICIAL_REPO, ctx.official);
    const { startDaemon } = await import('../packages/daemon/src/daemon.ts');
    ctx.daemon = await startDaemon({ port, idleMs: 0, quiet: true, browse: null, harnessCli: async () => [] });
    ctx.browser = await launch({ width: 1280, height: 900 });
  });

  after(async () => {
    await ctx.browser?.close();
    await ctx.daemon?.close();
    await ctx.github?.close();
    removeTmp();
  });

  it('the home page shows the official templates on the Templates shelf under the new tiles, in place of Browse templates…', T, async () => {
    const page = await ctx.browser.load(`${ctx.daemon.origin}/`, { ready: HOME, ignore: IGNORE, timeout: 40000 });
    try {
      assert.equal(await text(page, '#oa-home-templates-title'), 'Templates');
      assert.equal(await text(page, '[data-testid=home-templates-count]'), '2 official');
      assert.deepEqual(await texts(page, '[data-testid=home-templates] .oa-gcard-name'), ['Talk brief', 'One-pager']);
      const brief = `[data-testid=home-templates] ${card('talk-brief@open-artifacts')}`;
      assert.equal(await page.evaluate(`document.querySelector('${brief}').dataset.shelf`), 'official');
      assert.equal(await text(page, `${brief} [data-testid=template-official]`), 'Official');
      // Not installed: it says what it is built on.
      assert.equal(await text(page, `${brief} [data-testid=gallery-card-standing]`), 'Based on Docs');
      assert.equal(await page.evaluate(`document.querySelector('${brief} [data-testid=gallery-card-standing]').dataset.state`), 'none');
      assert.equal(await page.evaluate(`document.querySelector('${brief} [data-testid=template-use]').getAttribute('aria-label')`), 'Use Talk brief');
      // Its entry lists no icon: it is drawn as Docs, the type it is built on.
      assert.equal(await page.evaluate(`!!document.querySelector('${brief} .oa-shelf-art svg') && document.querySelector('${brief} .oa-shelf-art').style.getPropertyValue('--oa-wash') !== ''`), true, 'not drawn as Docs');
      assert.equal(await page.evaluate("!!document.querySelector('[data-testid=tile-browse]')"), false, 'Browse all templates → stands for the tile');
      // The artifacts are under a heading of their own, with the library's tools.
      assert.equal(await text(page, '#oa-home-artifacts-title'), 'Your artifacts');
      assert.deepEqual(await page.evaluate("[...document.querySelectorAll('[data-testid=home-artifacts] .oa-tool')].map(b => b.getAttribute('aria-label'))"), ['Search artifacts', 'Sort and filter', 'List view']);
      assert.deepEqual(await page.evaluate("[...document.querySelectorAll('.oa-tabbar .oa-tool')].map(b => b.getAttribute('aria-label'))"), ['New']);
      assert.ok(ctx.github.requests.some((r) => r.path.startsWith(`/api/repos/${OFFICIAL_REPO}/`)), 'the official marketplace was read from (the stand-in for) GitHub');
      await shots(page, 'template-use-home.png');
      await clickOn(page, '[data-testid=home-templates-all]');
      assert.ok(await page.waitFor("!!document.querySelector('[data-testid=gallery]')", 10000), 'Templates did not open');
      assert.equal(await page.evaluate('location.hash'), '#templates');
      assert.deepEqual(page.problems, []);
    } finally {
      await page.close();
    }
  });

  it('the details say what the start form asks, and how big it is while not installed', T, async () => {
    const page = await ctx.browser.load(`${ctx.daemon.origin}/#templates/talk-brief%40open-artifacts`, { ready: "!!document.querySelector('[data-testid=gallery-detail] [data-step=info]')", ignore: IGNORE, timeout: 40000 });
    try {
      assert.deepEqual(await texts(page, '[data-testid=template-detail-inputs] li'), ['What the talk is about (required)', 'Time slot', 'Audience', 'More files']);
      assert.equal(await text(page, '[data-testid=gallery-detail] [data-testid=template-official]'), 'Official');
      assert.equal(await text(page, '[data-testid=gallery-detail-network]'), 'No network access, no extra capabilities');
      assert.match(await text(page, '.oa-gdetail-meta'), /^Open Artifacts.*1\.0\.0.*MIT.*Based on Docs$/);
      assert.match(await text(page, '[data-testid=template-detail-files]'), /^Not on this computer yet\. It installs when you press Install and start in its start form \([1-9]\d* files, [\d.]+ (KB|MB)\)\.$/);
      assert.equal(await text(page, '[data-testid=gallery-start]'), 'Use this template');
      assert.equal(await text(page, '[data-testid=gallery-install]'), 'Install');
      // Its SKILL.md, read when the details opened, behind Show them.
      assert.ok(await page.waitFor("!!document.querySelector('[data-testid=gallery-skill-toggle]')", 20000), 'its SKILL.md was not read');
      assert.equal(await page.evaluate("document.querySelector('[data-testid=gallery-skill]').hidden"), true);
      await clickOn(page, '[data-testid=gallery-skill-toggle]');
      assert.ok(await page.waitFor("document.querySelector('[data-testid=gallery-skill]').hidden === false", 5000));
      assert.equal(await text(page, '[data-testid=gallery-skill]'), fs.readFileSync(path.join(FIXTURE, 'SKILL.md'), 'utf8'));
      await shots(page, 'template-use-details.png');
      assert.equal(installedVersion('talk-brief'), null, 'opening the details installs nothing');
      assert.deepEqual(page.problems, []);
    } finally {
      await page.close();
    }
  });

  it('Use on an official template not installed: one dialog installs it and makes the artifact with what was filled in', T, async () => {
    const page = await ctx.browser.load(`${ctx.daemon.origin}/`, { ready: HOME, ignore: IGNORE, timeout: 40000 });
    try {
      const before = ctx.daemon.store.list().length;
      await clickOn(page, `[data-testid=home-templates] ${card('talk-brief@open-artifacts')} [data-testid=template-use]`);
      assert.ok(await page.waitFor("!!document.querySelector('[data-testid=template-start-install] form')", 10000), 'the dialog did not open');
      assert.equal(await text(page, '[data-testid=template-start-install] h2'), 'Start with Talk brief');
      assert.equal(await text(page, '.oa-gstart-line'), 'Official · Based on Docs · Makes a doc');
      assert.match(await text(page, '[data-testid=template-start-banner]'), /^Starting installs Talk brief 1\.0\.0 first, from the official marketplace: no network access, no extra capabilities\. See details$/);
      assert.deepEqual(await texts(page, '[data-testid=template-start-install] .oa-start-field .oa-field-label'), ['What the talk is about (required)', 'Time slot', 'Audience', 'More files']);
      // Nothing filled in: it says so, and nothing is installed.
      await clickOn(page, '[data-testid=template-start-submit]');
      assert.ok(await page.waitFor("!!document.querySelector('[data-testid=template-start-install] [data-field=material] .oa-field-error')", 5000), 'the empty required field is not said');
      assert.equal(installedVersion('talk-brief'), null);
      await clickOn(page, '[data-testid=template-start-install] [data-testid=start-prompts] input[value=outline]');
      await page.evaluate(pickIn("document.querySelector('[data-testid=template-start-install] [data-input=length]')", '45'));
      await clickOn(page, '[data-testid=template-start-install] textarea[data-input=material]');
      await page.type('Moving our builds to a shared cache');
      await clickOn(page, '[data-testid=template-start-install] input[data-input=audience]');
      await page.type('platform engineers');
      await shots(page, 'template-use-start.png');
      assert.deepEqual(page.problems, []);
      await clickOn(page, '[data-testid=template-start-submit]');
      assert.ok(await page.waitFor("location.pathname.startsWith('/a/')", 30000), `not on the artifact's page: ${await page.evaluate("location.href + ' ' + (document.querySelector('[role=alert]')?.textContent ?? '')")}`);
      assert.equal(installedVersion('talk-brief'), '1.0.0');
      const id = await page.evaluate("location.pathname.split('/')[2]");
      assert.equal(ctx.daemon.store.list().length, before + 1);
      const record = ctx.daemon.store.require(id);
      assert.equal(record.type, 'docs');
      assert.equal(record.template.slug, 'talk-brief');
      assert.ok(await until(() => ctx.daemon.inbox.peek('unowned').some((m) => m.artifactId === id), 10000), 'no first request waiting');
      const request = ctx.daemon.inbox.peek('unowned').find((m) => m.artifactId === id).source.requests[0].text;
      assert.match(request, /Write the outline of a 45-minute talk on Moving our builds to a shared cache, for platform engineers\./);
      assert.match(request, /\n- Time slot \(length\): 45\n/);
    } finally {
      await page.close();
    }
  });

  it("Use on a third party's template not installed: what it would install first, then its start form", T, async () => {
    const page = await ctx.browser.load(`${ctx.daemon.origin}/`, { ready: HOME, ignore: IGNORE, timeout: 40000 });
    try {
      // The official one installed by the last case says so on its card.
      assert.ok(await page.waitFor(`document.querySelector('[data-testid=home-templates] ${card('talk-brief@open-artifacts')} [data-testid=gallery-card-standing]')?.textContent === 'Installed'`, 10000), 'the card does not say Installed');
      // Installed, it leads the shelf, ahead of the official one not installed.
      assert.deepEqual(await page.evaluate("[...document.querySelectorAll('[data-testid=home-templates] [data-testid=template-card]')].map(c => c.dataset.galleryCard + ':' + c.dataset.shelf)"), ['talk-brief@open-artifacts:installed', 'one-pager@open-artifacts:official']);
      assert.equal(await text(page, '[data-testid=home-templates-count]'), '1 installed · 1 more official');
      await clickOn(page, '[data-testid=home-templates-all]');
      assert.ok(await page.waitFor(`!!document.querySelector('${card('memo@team')}')`, 20000), 'no card for the team’s template');
      assert.equal(await text(page, `${card('memo@team')} [data-testid=template-card-from]`), 'Team shelf');
      assert.equal(await page.evaluate(`!!document.querySelector('${card('memo@team')} [data-testid=template-official]')`), false);
      await clickOn(page, `${card('memo@team')} [data-testid=template-use]`);
      assert.ok(await page.waitFor("document.querySelector('[data-testid=template-confirm]')?.dataset.state === 'ready'", 20000), `its files were not read: ${await text(page, '[data-testid=template-confirm-dialog]')}`);
      assert.equal(await text(page, '[data-testid=template-confirm] h2'), 'Install Memo?');
      assert.match(await text(page, '[data-testid=template-confirm-source]'), /^From the third-party marketplace Team shelf \(.*team-market, at [0-9a-f]{12}\) · 2\.1\.0$/);
      assert.match(await text(page, '[data-testid=template-confirm-unreviewed]'), /^Open Artifacts hasn’t reviewed this template\./);
      assert.equal(await text(page, '[data-testid=template-confirm-makes]'), 'a slide deck (on the built-in Slides type)');
      assert.equal(await text(page, '[data-testid=template-confirm-network]'), 'https://api.example.com');
      assert.equal(await text(page, '[data-testid=template-confirm-capabilities]'), 'None');
      assert.match(await text(page, '[data-testid=template-confirm-files]'), /^[1-9]\d* files, [\d.]+ (KB|MB)They match the checksum its marketplace lists$/);
      assert.equal(await text(page, '[data-testid=template-confirm-verified]'), 'They match the checksum its marketplace lists');
      assert.equal(await text(page, '[data-testid=template-confirm-skill]'), ctx.memoSkill);
      assert.equal(installedVersion('memo'), null, 'nothing is installed before it is confirmed');
      await shots(page, 'template-use-confirm.png');
      await clickOn(page, '[data-testid=template-confirm-use]');
      assert.ok(await page.waitFor("!!document.querySelector('[data-testid=start-dialog] form.oa-start')", 20000), `its start form did not open: ${await page.evaluate("document.querySelector('[role=alert]')?.textContent ?? ''")}`);
      assert.equal(installedVersion('memo'), '2.1.0');
      assert.equal(await text(page, '[data-testid=start-dialog] h2'), 'Memo');
      assert.deepEqual(await texts(page, '[data-testid=start-dialog] .oa-start-field .oa-field-label'), ['Topic (required)']);
      assert.equal(await page.evaluate("!!document.querySelector('[data-testid=template-confirm-dialog]')"), false, 'the confirmation closed');
      await page.press('Escape');
      assert.ok(await page.waitFor("!document.querySelector('[data-testid=start-dialog]')", 5000));
      assert.ok(await page.waitFor(`document.querySelector('${card('memo@team')}')?.dataset.standing === 'installed'`, 20000), 'the card did not turn to installed');
      assert.deepEqual(page.problems, []);
    } finally {
      await page.close();
    }
  });

  it("Use this template in a third party's details installs it at that click, then opens its start form", T, async () => {
    // The last case installed it: uninstalled again, as the CLI would.
    await api('types.uninstall', { id: 'memo' });
    assert.equal(installedVersion('memo'), null);
    const page = await ctx.browser.load(`${ctx.daemon.origin}/#templates/memo%40team`, { ready: "!!document.querySelector('[data-testid=gallery-detail] [data-step=info]')", ignore: IGNORE, timeout: 40000 });
    try {
      assert.ok(await page.waitFor("document.querySelector('.oa-gdetail')?.dataset.standing === 'new'", 20000), 'not shown as not installed');
      // What it brings is on screen already: the site it reaches, its files, its SKILL.md; no confirmation is left to show.
      assert.ok(await page.waitFor("!!document.querySelector('[data-testid=gallery-skill-toggle]')", 20000), 'its SKILL.md was not read');
      assert.equal(await text(page, '[data-testid=gallery-detail-network]'), 'Reaches https://api.example.com');
      assert.deepEqual(await texts(page, '.oa-gdetail-head [data-testid=gallery-detail-actions] .oa-btn'), ['Use this template', 'Install']);
      assert.match(await text(page, '[data-testid=template-detail-files]'), /^Not on this computer yet\. What it brings is all here, and it installs at your click \([1-9]\d* files, [\d.]+ (KB|MB)\)\.$/);
      assert.equal(installedVersion('memo'), null, 'nothing is installed before the click');
      await clickOn(page, '[data-testid=gallery-start]');
      assert.ok(await page.waitFor("!!document.querySelector('[data-testid=start-dialog] form.oa-start')", 20000), `its start form did not open: ${await page.evaluate("document.querySelector('[data-testid=gallery-action-error], [role=alert]')?.textContent ?? ''")}`);
      assert.equal(installedVersion('memo'), '2.1.0');
      assert.equal(await page.evaluate("!!document.querySelector('[data-testid=template-confirm-dialog], [data-testid=gallery-detail]')"), false, 'no confirmation came between, and the details closed');
      assert.equal(await text(page, '[data-testid=start-dialog] h2'), 'Memo');
      assert.deepEqual(await texts(page, '[data-testid=start-dialog] .oa-start-field .oa-field-label'), ['Topic (required)']);
      assert.deepEqual(page.problems, []);
    } finally {
      await page.close();
    }
  });
  it('Ask your agent: a box with the prompt, which names the template by its entry; an agent makes it with that one, and one not installed gets the link to install it', T, async () => {
    const caller = { harness: 'e2e', session: 'copy-prompt', workspace: ctx.workspace };
    /** The Artifact tool, as an agent calls it: its answer, an error in `error`. */
    const tool = (args) => api('tools.call', { name: 'Artifact', arguments: args, caller });
    /** What the page copied, the clipboard stood in for (the page writes through navigator.clipboard). */
    const catchCopies = (page) => page.evaluate("window.copied = []; navigator.clipboard.writeText = async (value) => { window.copied.push(value); }");
    const copied = (page) => page.evaluate('window.copied');
    /** The prompt box in `scope`: its title, what is in it, its button and the line under it. */
    const box = (page, scope) =>
      page.evaluate(`(() => {
        const b = document.querySelector(${JSON.stringify(`${scope} [data-testid=template-prompt]`)});
        return b && { title: b.querySelector('label').textContent, text: b.querySelector('textarea').value, button: b.querySelector('[data-testid=template-prompt-copy]').textContent, hint: b.querySelector('[data-testid=template-prompt-hint]').textContent };
      })()`);
    /** Puts the keyboard at the end of the box in `scope`, and types `words` there. */
    const addTo = async (page, scope, words) => {
      await page.evaluate(`(() => { const a = document.querySelector(${JSON.stringify(`${scope} [data-testid=template-prompt-text]`)}); a.focus(); a.setSelectionRange(a.value.length, a.value.length); })()`);
      await page.type(words);
    };
    const chooseLanguage = (page, scope, language) =>
      page.evaluate(pickIn(`document.querySelector('${scope} [data-testid=template-prompt-language]')`, language));
    const AUTO = 'Unless I specify otherwise, use my preferred language for the entire artifact and your reply. Check my preferences, then my own words in our conversation. Ignore the language of the template prompt and source. Ask me if unsure.';
    const BRIEF = `Use the Open Artifacts template “Talk brief” (open-artifacts://type/talk-brief@open-artifacts).\n${AUTO}\nMy request:`;
    const video = ' https://example.org/watch?v=talk';
    const page = await ctx.browser.load(`${ctx.daemon.origin}/#templates`, { ready: `!!document.querySelector('${card('talk-brief@open-artifacts')}')`, ignore: IGNORE, timeout: 40000 });
    try {
      await catchCopies(page);
      // Its start form: the box above the fields, the keyboard still in the form's first control, and no other button.
      await clickOn(page, `${card('talk-brief@open-artifacts')} [data-testid=template-use]`);
      const dialog = '[data-testid=start-dialog]';
      assert.ok(await page.waitFor(`!!document.querySelector('${dialog} [data-testid=template-prompt]')`, 10000), 'no prompt box in the start form');
      assert.deepEqual(await box(page, dialog), {
        title: 'Ask your agent',
        text: BRIEF,
        button: 'Copy',
        hint: 'Add your request and copy this prompt to skip the form below. The language choice applies only to copied prompts.',
      });
      assert.equal(await page.evaluate(`!!document.querySelector('${dialog} .oa-start-body [data-testid=template-prompt] ~ .oa-start-field [data-input]')`), true, 'the box is not above the fields');
      assert.equal(await page.evaluate(`!!document.activeElement && document.activeElement !== document.body && !document.activeElement.closest('[data-testid=template-prompt]')`), true, 'the keyboard went to the box');
      assert.deepEqual(await texts(page, `${dialog} .oa-dialog-actions .oa-btn`), ['Cancel', 'Start']);
      // What is added in the box is copied with it; the form stays, the button says Copied.
      await addTo(page, dialog, video);
      await clickOn(page, `${dialog} [data-testid=template-prompt-copy]`);
      assert.ok(await page.waitFor('window.copied.length === 1', 5000), 'nothing was copied');
      assert.deepEqual(await copied(page), [BRIEF + video]);
      assert.ok(await page.waitFor(`document.querySelector('${dialog} [data-testid=template-prompt-copy]')?.textContent === 'Copied'`, 5000), 'the button does not say Copied');
      assert.ok(await page.waitFor("document.querySelector('.oa-toast-text')?.textContent === 'Prompt copied: paste it to your agent.'", 5000), `no word that it was copied: ${await text(page, '.oa-toast-text')}`);
      assert.equal(await page.evaluate(`!!document.querySelector('${dialog}')`), true, 'the form closed');
      await shots(page, 'template-use-prompt-start.png');
      // The only user input is a link. Changing language keeps it and the exact template even on an English page.
      await chooseLanguage(page, dialog, 'zh-CN');
      const chinese = '请用 Open Artifacts 模板「Talk brief」（open-artifacts://type/talk-brief@open-artifacts）。\n除非我另有指定，整份作品和回复都用简体中文。\n我的需求：';
      assert.equal((await box(page, dialog)).text, chinese + video);
      assert.ok(await page.waitFor(`document.querySelector('${dialog} [data-testid=template-prompt-copy]')?.textContent === 'Copy'`, 5000));
      await clickOn(page, `${dialog} [data-testid=template-prompt-copy]`);
      assert.deepEqual(await copied(page), [BRIEF + video, chinese + video]);
      await shots(page, 'template-use-prompt-chinese.png');
      // On a short screen the prompt scrolls with the fields, so they stay reachable.
      await page.cdp('Emulation.setDeviceMetricsOverride', { width: 660, height: 460, deviceScaleFactor: 1, mobile: false });
      assert.ok(await page.waitFor(`innerHeight === 460 && document.querySelector('${dialog} .oa-start-body').clientHeight > 100 && document.querySelector('${dialog} [data-testid=start-submit]').getBoundingClientRect().bottom <= innerHeight`, 5000));
      await page.cdp('Emulation.setDeviceMetricsOverride', { width: 420, height: 860, deviceScaleFactor: 1, mobile: false });
      assert.ok(await page.waitFor(`!!document.querySelector('${dialog}[data-panel=true]')`, 5000));
      assert.equal((await box(page, dialog)).text, chinese + video);
      assert.deepEqual(page.problems, []);
    } finally {
      await page.close();
    }

    // The agent, given the prompt: its address makes the artifact with exactly that template.
    const url = /\((open-artifacts:\/\/type\/[^)]+)\)/.exec(BRIEF)[1];
    const made = await tool({ action: 'publish', type_url: url, title: 'Cache talk', open: 'never' });
    assert.equal(made.error, undefined, JSON.stringify(made));
    const record = ctx.daemon.store.require(made.url);
    assert.equal(record.type, 'docs');
    assert.equal(record.template.slug, 'talk-brief');

    // One not installed: the agent is told only the person installs it, with the link that opens its details.
    const missing = await tool({ action: 'publish', type_url: 'open-artifacts://type/one-pager@open-artifacts', title: 'One page' });
    assert.equal(missing.error?.code, 'type_missing', JSON.stringify(missing));
    assert.match(missing.error.message, /one-pager@open-artifacts of the official marketplace is not installed on this computer\. Only the person installs templates\./);
    const link = missing.current.install_url;
    assert.ok(link.startsWith(ctx.daemon.origin) && link.endsWith('#templates/one-pager%40open-artifacts'), link);
    assert.ok(missing.error.fix.includes(link));
    assert.equal(missing.current.available[0].entry, 'one-pager@open-artifacts');
    assert.equal(installedVersion('one-pager'), null);

    // The link opens its details, with the box and Install; its Use dialog's Install and copy installs it and copies the box.
    const ONE = '请用 Open Artifacts 模板「One-pager」（open-artifacts://type/one-pager@open-artifacts）。\n除非我另有指定，整份作品和回复都用简体中文。\n我的需求：';
    const details = await ctx.browser.load(link, { ready: "!!document.querySelector('[data-testid=gallery-detail] [data-testid=template-prompt]')", ignore: IGNORE, timeout: 40000 });
    try {
      await catchCopies(details);
      assert.deepEqual(await box(details, '[data-testid=gallery-detail]'), { title: 'Ask your agent', text: ONE, button: 'Copy', hint: 'Not installed on this computer yet: your agent can use it once it is.' });
      assert.ok(await details.waitFor("!!document.querySelector('[data-testid=gallery-install]')", 20000), 'no Install in its details');
      assert.equal(await details.evaluate("document.querySelector('[data-testid=template-prompt-language]').value"), 'zh-CN');
      await clickOn(details, '[data-testid=gallery-detail] [data-testid=template-prompt-copy]');
      assert.deepEqual(await copied(details), [ONE]);
      await shots(details, 'template-use-prompt-details.png');
      await clickOn(details, '[data-testid=gallery-start]');
      const install = '[data-testid=template-start-install]';
      assert.ok(await details.waitFor(`!!document.querySelector('${install} [data-testid=template-prompt]')`, 10000), 'no prompt box in the install dialog');
      assert.deepEqual(await box(details, install), {
        title: 'Ask your agent',
        text: ONE,
        button: 'Install and copy',
        hint: 'Install and copy installs the template first. The language choice applies only to copied prompts.',
      });
      assert.deepEqual(await texts(details, `${install} .oa-dialog-actions .oa-btn`), ['Cancel', 'Install and start']);
      assert.equal(await details.evaluate('document.activeElement?.dataset.testid'), 'template-start-submit', 'the keyboard is not on Install and start');
      await shots(details, 'template-use-prompt-install.png');
      await addTo(details, install, video);
      await chooseLanguage(details, install, '');
      const automatic = `Use the Open Artifacts template “One-pager” (open-artifacts://type/one-pager@open-artifacts).\n${AUTO}\nMy request:`;
      assert.equal((await box(details, install)).text, automatic + video);
      assert.equal(await details.evaluate("localStorage.getItem('open-artifacts.template-prompt.language')"), null);
      await clickOn(details, `${install} [data-testid=template-prompt-copy]`);
      assert.ok(await details.waitFor(`!document.querySelector('${install}') && window.copied.length === 2`, 30000), `not installed and copied: ${await text(details, '[data-testid=template-start-error]')}`);
      assert.equal(installedVersion('one-pager'), '1.0.0');
      assert.deepEqual(await copied(details), [ONE, automatic + video]);
      assert.deepEqual(details.problems, []);
    } finally {
      await details.close();
    }
    const now = await tool({ action: 'publish', type_url: 'open-artifacts://type/one-pager@open-artifacts', title: 'One page', open: 'never' });
    assert.equal(now.error, undefined, JSON.stringify(now));
    assert.equal(ctx.daemon.store.require(now.url).template.slug, 'one-pager');
  });
});
