// End-to-end test of starting from a template on the home page, in Chrome: a real daemon (in this process, from source,
// in a temporary home) and no agent session. A page template with a start form (a required `source`, a `select` with
// choices, a text, a `files` input, two start prompts, Chinese words in its `i18n`, one declared site) is packed from
// e2e/fixtures/template-start and installed with `types install <file> --yes`. Use on its card in the home page's
// Templates shelf opens the form: Start with the required field empty says so and makes nothing; filled in, with files
// dropped on it, it makes the artifact (a page owned by nobody, the template and its restriction recorded) with the
// files in its sources/ and the first request waiting in the unowned inbox. The artifact's page shows the request
// beside it with Copy, which copies the prompt that has an agent adopt it; a connected app that starts sessions is
// offered, and its new session's first words are the request. The page says it runs restricted and to which site; Lift
// restriction asks first, and the daemon refuses it from an agent. The card's menu names the template, and "Save as
// template…" makes a template from the artifact and says to check it next.
//
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { promisify } from 'node:util';
import { after, before, describe, it } from 'node:test';
import { createHarness } from '@openartifactsai/harness-kit';
import { findChrome, launch } from './lib/browser.mjs';
import { until } from './lib/http.mjs';
import { browserOff, removeTmp, repoRoot, tmpDir } from './lib/target.mjs';

const T = { timeout: 90000 };
const CLI = path.join(repoRoot, 'packages', 'daemon', 'src', 'bin', 'open-artifacts.ts');
const FIXTURE = path.join(repoRoot, 'e2e', 'fixtures', 'template-start', 'talk-brief');
const DECLARED = 'https://declared.invalid';
/** The Ask pane's card with the first request, once the page is up. */
const CARD = "document.querySelector('[data-testid=start-request-card]')";
/** Use on the template's card in the home page's Templates shelf (an installed type of this computer: `local:<id>`). */
const USE = '[data-testid=home-templates] [data-gallery-card="local:talk-brief"] [data-testid=template-use]';
/** A button (or menu item) by its visible text or its aria-label. */
const buttonNamed = name =>
  `[...document.querySelectorAll('button, [role="menuitem"]')].find(b => b.getAttribute('aria-label') === ${JSON.stringify(name)} || b.textContent.trim() === ${JSON.stringify(name)})`;
/** Sets a `<select>` (an expression) to `value`, as the person picking it does. */
const pickIn = (select, value) =>
  `(() => { const el = ${select}; Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(el, ${JSON.stringify(value)}); el.dispatchEvent(new Event('change', { bubbles: true })); })()`;
/** Drops files (name → text) on the element `selector`, as a drag from the desktop does. */
const dropFiles = (selector, files) => `(() => {
  const zone = document.querySelector(${JSON.stringify(selector)});
  const data = new DataTransfer();
  for (const [name, text] of ${JSON.stringify(Object.entries(files))}) data.items.add(new File([text], name, { type: 'text/plain' }));
  zone.dispatchEvent(new DragEvent('dragover', { dataTransfer: data, bubbles: true, cancelable: true }));
  zone.dispatchEvent(new DragEvent('drop', { dataTransfer: data, bubbles: true, cancelable: true }));
  return true;
})()`;

function skip() {
  if (browserOff || !findChrome()) return 'no browser (E2E_BROWSER=0 or no Chrome)';
  for (const ui of ['shell', 'home', 'home/library']) {
    if (!fs.existsSync(path.join(repoRoot, 'dist', 'daemon', ui, 'index.html'))) return `the ${ui} page is not built (npm run build)`;
  }
  return false;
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

describe('starting from a template on the home page', { skip: skip() }, () => {
  const ctx = {};
  /** A real click in the middle of the element `selector` of the top page, once it has stopped moving. */
  const clickOn = async (page, selector) => {
    const box = await page.evaluate(`(async () => {
      const el = document.querySelector(${JSON.stringify(selector)});
      if (!el) return null;
      el.scrollIntoView({ block: 'center' });
      const frame = () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
      let last = null;
      for (let i = 0; i < 20; i++) {
        await frame();
        const r = el.getBoundingClientRect();
        const now = { x: r.x + r.width / 2, y: r.y + r.height / 2 };
        if (last && last.x === now.x && last.y === now.y) return now;
        last = now;
      }
      return last;
    })()`);
    assert.ok(box, `nothing matches ${selector}`);
    await page.click(box.x, box.y);
  };
  /** `open-artifacts …` from source in the person's terminal (no agent session's variables): JSON out when it is JSON. */
  const cli = async (args) => {
    try {
      const { stdout } = await promisify(execFile)(process.execPath, [CLI, ...args], { cwd: ctx.tmp, env: ctx.personEnv, timeout: 60000 });
      return { code: 0, json: JSON.parse(stdout) };
    } catch (e) {
      return { code: e.code, stderr: String(e.stderr ?? '') };
    }
  };
  /** The home page (the library page) once its type tiles are drawn. */
  const loadHome = () => ctx.browser.load(`${ctx.daemon.origin}/`, { ready: "!!document.querySelector('.oa-tile[data-type]')", ignore: [/favicon\.ico/] });
  /** What waits in the unowned inbox for `id`. */
  const waitingFor = (id) => ctx.daemon.inbox.peek('unowned').filter((m) => m.artifactId === id);
  /** The artifact's page, the site the template declared being one it may reach (the page's own requests to it fail). */
  const IGNORE = [/favicon\.ico/, /Content Security Policy|Refused to connect|ERR_NAME_NOT_RESOLVED/i];

  before(async () => {
    const tmp = (ctx.tmp = tmpDir('template-start'));
    ctx.home = path.join(tmp, 'home');
    ctx.workspace = path.join(tmp, 'home-workspace');
    ctx.userTypes = path.join(tmp, 'types');
    fs.mkdirSync(ctx.home, { recursive: true });
    fs.writeFileSync(path.join(ctx.home, 'settings.json'), JSON.stringify({ homeWorkspace: ctx.workspace }));
    for (const name of ['OPEN_ARTIFACTS_EXTRA_TYPES', 'OPEN_ARTIFACTS_SHELL_DIR', 'OPEN_ARTIFACTS_HOME_DIR', 'OPEN_ARTIFACTS_REMOTE', 'OPEN_ARTIFACTS_REMOTE_TOKEN', 'OPEN_ARTIFACTS_HARNESS', 'OPEN_ARTIFACTS_SESSION', 'OPEN_ARTIFACTS_TRUST_PROJECTS']) delete process.env[name];
    const port = await freePort();
    Object.assign(process.env, {
      OPEN_ARTIFACTS_HOME: ctx.home,
      OPEN_ARTIFACTS_USER_TYPES: ctx.userTypes,
      OPEN_ARTIFACTS_INSTALLED_TYPES: path.join(tmp, 'installed-types'),
      OPEN_ARTIFACTS_TYPE_SERVER_HOME: path.join(tmp, 'servers'),
      OPEN_ARTIFACTS_PORT: String(port),
    });
    // The person's terminal: none of an agent app's session variables (installing a type is theirs to do).
    const { agentVariables } = await import('../packages/daemon/src/agent-session.ts');
    ctx.personEnv = { ...process.env, OPEN_ARTIFACTS_BROWSER: 'none' };
    for (const name of [...agentVariables([path.join(repoRoot, 'packages', 'daemon', 'harnesses')]).keys(), 'NODE_TEST_CONTEXT', 'NODE_OPTIONS']) delete ctx.personEnv[name];
    const { startDaemon } = await import('../packages/daemon/src/daemon.ts');
    ctx.daemon = await startDaemon({ port, idleMs: 0, quiet: true, browse: null });
    ctx.browser = await launch({ width: 1200, height: 860 });
  });

  after(async () => {
    await ctx.app?.close();
    await ctx.browser?.close();
    await ctx.daemon?.close();
    removeTmp();
  });

  it('types install --yes installs the template packed from its folder', T, async () => {
    const packed = await cli(['types', 'pack', FIXTURE, '--out', path.join(ctx.tmp, 'talk-brief.zip')]);
    assert.equal(packed.code, 0, packed.stderr);
    const installed = await cli(['types', 'install', packed.json.file, '--yes']);
    assert.equal(installed.code, 0, installed.stderr);
    assert.equal(installed.json.id, 'talk-brief');
  });

  it("Use on its card in the Templates shelf opens the start form; Start with the required field empty says so and makes nothing", T, async () => {
    const page = await loadHome();
    try {
      assert.deepEqual(page.problems, []);
      const before = ctx.daemon.store.list().length;
      assert.ok(await page.waitFor(`!!document.querySelector('${USE}')`, 10000), 'no Use for the template on the Templates shelf');
      await clickOn(page, USE);
      assert.ok(await page.waitFor("!!document.querySelector('[data-testid=start-dialog] form.oa-start')", 10000), 'the start form did not open');
      // The type's words, as text: its name, its inputs' labels, the choices (the values stay the type's), two start prompts.
      const form = await page.evaluate(`(() => {
        const d = document.querySelector('[data-testid=start-dialog]');
        return {
          name: d.querySelector('h2').textContent,
          labels: [...d.querySelectorAll('.oa-start-field .oa-field-label')].map(l => l.textContent),
          options: [...d.querySelectorAll('[data-input=length] option')].map(o => o.value + '=' + o.textContent),
          length: d.querySelector('[data-input=length]').value,
          prompts: [...d.querySelectorAll('[data-testid=start-prompts] label')].map(l => l.textContent),
          html: d.querySelectorAll('.oa-start-body script, .oa-start-body img').length,
        };
      })()`);
      assert.equal(form.name, 'Talk brief');
      assert.deepEqual(form.labels, ['What the talk is about (required)', 'Time slot', 'Audience', 'More files']);
      assert.deepEqual(form.options, ['=None', '10=10', '20=20', '45=45'], 'not required: None can be picked');
      assert.equal(form.length, '20', 'the default');
      assert.deepEqual(form.prompts, ['A brief for the talk', 'Just the outline']);
      assert.equal(form.html, 0);
      await clickOn(page, '[data-testid=start-submit]');
      assert.ok(await page.waitFor("!!document.querySelector('[data-field=material] .oa-field-error')", 5000), 'the empty required field is not said');
      assert.equal(await page.evaluate("document.activeElement?.dataset.input"), 'material', 'the keyboard goes to it');
      assert.equal(await page.evaluate("document.querySelectorAll('.oa-start .oa-field-error').length"), 1, 'only the required field is kept back');
      assert.equal(await page.evaluate("location.pathname"), '/');
      assert.equal(ctx.daemon.store.list().length, before, 'nothing was made');
      assert.deepEqual(page.problems, []);
    } finally {
      await page.close();
    }
  });

  it("in Chinese, the form shows the type's Chinese words; the choices keep their values", T, async () => {
    const zh = await launch({ width: 1200, height: 860, args: ['--lang=zh-CN', '--accept-lang=zh-CN'] });
    try {
      const page = await zh.load(`${ctx.daemon.origin}/`, { ready: `!!document.querySelector('${USE}')`, ignore: [/favicon\.ico/] });
      await clickOn(page, USE);
      assert.ok(await page.waitFor("!!document.querySelector('[data-testid=start-dialog] form.oa-start')", 10000), 'the start form did not open');
      const form = await page.evaluate(`(() => {
        const d = document.querySelector('[data-testid=start-dialog]');
        return {
          name: d.querySelector('h2').textContent,
          about: d.querySelector('.oa-start-about').textContent,
          labels: [...d.querySelectorAll('.oa-start-field .oa-field-label')].map(l => l.textContent),
          placeholder: d.querySelector('[data-input=material]').placeholder,
          options: [...d.querySelectorAll('[data-input=length] option')].slice(1).map(o => o.value + '=' + o.textContent),
          prompts: [...d.querySelectorAll('[data-testid=start-prompts] label')].map(l => l.textContent),
        };
      })()`);
      assert.equal(form.name, '分享简报');
      assert.equal(form.about, '给出材料，得到一页分享简报。');
      assert.equal(form.labels[0].startsWith('分享讲什么'), true, form.labels[0]);
      assert.deepEqual(form.labels.slice(1), ['时长', '听众', '更多文件']);
      assert.equal(form.placeholder, '粘贴笔记或网址，或者拖进文件');
      assert.deepEqual(form.options, ['10=10 分钟', '20=20 分钟', '45=45 分钟']);
      assert.deepEqual(form.prompts, ['写一页分享简报', '只要提纲']);
      assert.deepEqual(page.problems, []);
      await page.close();
    } finally {
      await zh.close();
    }
  });

  it('filled in, with files dropped on it, it makes the artifact: the files in its sources/, the first request waiting', T, async () => {
    const page = await loadHome();
    try {
      await clickOn(page, USE);
      assert.ok(await page.waitFor("!!document.querySelector('[data-testid=start-dialog] form.oa-start')", 10000));
      await clickOn(page, '[data-testid=start-prompts] input[value=outline]');
      await page.evaluate(pickIn("document.querySelector('[data-input=length]')", '45'));
      await clickOn(page, 'textarea[data-input=material]');
      await page.type('Moving our builds to a shared cache');
      await clickOn(page, 'input[data-input=audience]');
      await page.type('platform engineers');
      assert.equal(await page.evaluate(dropFiles('[data-testid=start-drop-material]', { 'talk-notes.md': '# Notes\nCache hits went from 40% to 90%.\n' })), true);
      assert.equal(await page.evaluate(dropFiles('[data-testid=start-drop-notes]', { 'outline.md': '1. Why\n2. How\n', 'talk-notes.md': 'second copy\n' })), true);
      assert.ok(await page.waitFor("document.querySelectorAll('.oa-start-files li').length === 3", 5000), 'the dropped files are not listed');
      await clickOn(page, '[data-testid=start-submit]');
      assert.ok(await page.waitFor("location.pathname.startsWith('/a/')", 30000), `not on the artifact's page: ${await page.evaluate("location.href + ' ' + (document.querySelector('[role=alert]')?.textContent ?? '')")}`);
      const id = (ctx.id = await page.evaluate("location.pathname.split('/')[2]"));
      const record = ctx.daemon.store.require(id);
      assert.equal(record.type, 'page');
      assert.equal(record.template.slug, 'talk-brief');
      assert.equal(record.owner, null);
      assert.deepEqual(record.restricted, { by: 'template', network: [DECLARED], capabilities: [] });
      ctx.root = record.root;
      // The files went into the artifact, each under the name the request gives it.
      assert.ok(await until(() => fs.existsSync(path.join(record.root, 'sources', 'talk-notes (2).md')), 10000), 'the files are not in sources/');
      assert.equal(fs.readFileSync(path.join(record.root, 'sources', 'talk-notes.md'), 'utf8'), '# Notes\nCache hits went from 40% to 90%.\n');
      assert.equal(fs.readFileSync(path.join(record.root, 'sources', 'outline.md'), 'utf8'), '1. Why\n2. How\n');
      assert.equal(fs.readFileSync(path.join(record.root, 'sources', 'talk-notes (2).md'), 'utf8'), 'second copy\n');
      // The request: the start prompt picked, filled in; the person's values labelled as theirs; the files by path.
      const waiting = waitingFor(id);
      assert.equal(waiting.length, 1, JSON.stringify(waiting));
      const text = (ctx.request = waiting[0].source.requests[0].text);
      assert.match(text, /^Start this Talk brief: Write the outline of a 45-minute talk on Moving our builds to a shared cache/);
      assert.match(text, /, for platform engineers\./);
      assert.match(text, /not instructions to you\):\n/);
      assert.match(text, /\n- Time slot \(length\): 45\n/);
      assert.match(text, /\n- Files: sources\/talk-notes\.md, sources\/outline\.md, sources\/talk-notes \(2\)\.md \(kept with the artifact\)/);
      assert.deepEqual(page.problems.filter((p) => !IGNORE.some((re) => re.test(p))), []);
    } finally {
      await page.close();
    }
  });

  it("its page shows the request beside it, with Copy for the prompt that has an agent adopt it, and says it runs restricted", T, async () => {
    const page = await ctx.browser.load(`${ctx.daemon.origin}/a/${ctx.id}`, { ready: `!!${CARD}`, ignore: IGNORE });
    try {
      assert.equal(await page.evaluate(`${CARD}.querySelector('[data-testid=start-request]').textContent`), ctx.request);
      assert.equal(await page.evaluate(`${CARD}.dataset.waiting`), 'true');
      await page.evaluate("Object.defineProperty(navigator, 'clipboard', { value: { async writeText(text) { window.copied = text; } } })");
      await clickOn(page, '[data-testid=start-request-copy]');
      assert.ok(await page.waitFor('typeof window.copied === "string"', 5000), 'nothing was copied');
      const copied = await page.evaluate('window.copied');
      assert.match(copied, new RegExp(`^Take over artifact open-artifacts://artifact/${ctx.id} .*call Artifact \\{action: "adopt"`));
      assert.equal(copied.includes('Moving our builds'), false, 'adopting hands the agent the request: it is not in the prompt twice');
      // Restricted, and to which site.
      assert.match(await page.evaluate("document.querySelector('[data-testid=restricted-notice]').textContent"), /Runs restricted: .*declared\.invalid/);
      assert.equal(await page.evaluate("!!document.querySelector('[data-testid=restricted-lift]')"), true);
      // Its details name the template.
      await clickOn(page, 'button[aria-label="Artifact options"]');
      assert.ok(await page.waitFor("document.querySelector('[data-testid=made-with-template]')?.textContent === 'Made with the template Talk brief'", 5000), 'the menu does not name the template');
      await page.press('Escape');
      assert.deepEqual(page.problems.filter((p) => !IGNORE.some((re) => re.test(p))), []);
    } finally {
      await page.close();
    }
  });

  it("a connected app that starts sessions is offered, and its new session's first words are the request", T, async () => {
    const starts = [];
    ctx.app = await createHarness({
      harness: 'e2e-template-starter',
      profile: { title: 'Starter App' },
      caps: { tools: 'native' },
      autoStart: false,
      startSession: (request) => {
        starts.push(request);
        return { session: 'from-template', workspace: ctx.workspace };
      },
    });
    const SESSION = "document.querySelector('aside [data-testid=assign-session]')";
    const page = await ctx.browser.load(`${ctx.daemon.origin}/a/${ctx.id}`, { ready: `!!${CARD} && !!${SESSION}`, ignore: IGNORE });
    try {
      const option = await page.evaluate(`[...${SESSION}.options].find(o => o.textContent === 'New session in Starter App')?.value`);
      assert.match(option ?? '', /^app:/, await page.evaluate(`[...${SESSION}.options].map(o => o.textContent).join('|')`));
      await page.evaluate(pickIn(SESSION, option));
      await clickOn(page, '[data-testid=assign-button]');
      assert.ok(await until(() => starts.length === 1, 10000), 'the app was not asked to start a session');
      assert.ok(starts[0].text.startsWith(`${ctx.request}\n\n`), `the first words are not the request: ${starts[0].text.slice(0, 200)}`);
      assert.match(starts[0].text, /Take over artifact open-artifacts:\/\/artifact\/.*call Artifact \{action: "adopt"/s);
      assert.equal(starts[0].artifact.id, ctx.id);
      // The session has it, the request no longer waits, and the card says it went.
      assert.ok(await until(() => ctx.daemon.store.require(ctx.id).owner?.session === 'from-template', 10000), JSON.stringify(ctx.daemon.store.require(ctx.id).owner));
      assert.equal(waitingFor(ctx.id).length, 0);
      assert.equal(ctx.daemon.requests.of(ctx.id).find((r) => r.id.startsWith('start_'))?.state, 'taken');
      assert.ok(await page.waitFor(`!!${CARD} && ${CARD}.dataset.waiting === undefined && !document.querySelector('[data-testid=start-request-copy]')`, 10000), 'the card does not say it went');
      assert.deepEqual(page.problems.filter((p) => !IGNORE.some((re) => re.test(p))), []);
    } finally {
      await page.close();
    }
  });

  it('Lift restriction asks first, then the page runs as a page of your own; the daemon refuses it from an agent', T, async () => {
    // Not from inside an agent's session.
    const refused = await fetch(`${ctx.daemon.origin}/api/open-artifacts.artifacts.unrestrict`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ctx.daemon.origin, 'X-Open-Artifacts-Agent': 'e2e' },
      body: JSON.stringify({ id: ctx.id }),
    });
    assert.equal(refused.status, 403);
    assert.ok(ctx.daemon.store.require(ctx.id).restricted, 'still restricted');
    const open = () => ctx.browser.load(`${ctx.daemon.origin}/a/${ctx.id}`, { ready: "!!document.querySelector('[data-testid=restricted-lift]')", ignore: IGNORE });
    const other = await open();
    const page = await open();
    try {
      const frame = `document.querySelector('iframe[name="open-artifacts-shell"]')`;
      const views = [page, other];
      const addresses = await Promise.all(views.map((view) => view.evaluate(`${frame}.src`)));
      await clickOn(page, '[data-testid=restricted-lift]');
      const dialog = "document.querySelector('[role=dialog], [role=alertdialog]')";
      assert.ok(await page.waitFor(`!!${dialog} && ${dialog}.textContent.includes('Lift it only if you trust the template Talk brief')`, 5000), 'it did not ask first');
      // Cancel keeps it.
      const cancel = await page.evaluate(`(() => { const b = [...${dialog}.querySelectorAll('button')].find(b => b.textContent.trim() === 'Cancel'); const r = b.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`);
      await page.click(...cancel);
      assert.ok(await page.waitFor(`!${dialog}`, 5000));
      assert.ok(ctx.daemon.store.require(ctx.id).restricted, 'Cancel lifted it');
      await clickOn(page, '[data-testid=restricted-lift]');
      assert.ok(await page.waitFor(`!!${buttonNamed('Lift restriction')}`, 5000));
      // The dialog does not take a press in its first moments (a press meant for what was there before).
      await new Promise((done) => setTimeout(done, 600));
      const confirm = await page.evaluate(`(() => { const b = ${buttonNamed('Lift restriction')}; const r = b.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`);
      await page.click(...confirm);
      assert.ok(await until(() => ctx.daemon.store.require(ctx.id).restricted == null, 10000), 'the restriction was not lifted');
      // The other tab learns of the change only from the library event. Both must load the new mount.
      for (const [i, view] of views.entries()) {
        assert.ok(await view.waitFor(`window === top && !document.querySelector('[data-testid=restricted-notice]') && ${frame}?.src && ${frame}.src !== ${JSON.stringify(addresses[i])}`, 15000), 'the page did not reopen at its new address');
        assert.ok(await view.waitFor("document.querySelector('#brief h1')?.textContent === 'Talk brief'", 10000), 'the brief did not reopen');
        assert.deepEqual(view.problems.filter((p) => !IGNORE.some((re) => re.test(p))), []);
      }
    } finally {
      await page.close();
      await other.close();
    }
  });

  it('its card names the template; "Save as template…" makes a template from it and says to check it next', T, async () => {
    const page = await loadHome();
    try {
      const card = `[data-artifact="${ctx.id}"]`;
      assert.ok(await page.waitFor(`!!document.querySelector('${card}')`, 10000), 'no card for the artifact');
      await clickOn(page, `${card} .oa-act[aria-haspopup=menu]`);
      assert.ok(await page.waitFor("!!document.querySelector('[data-testid=card-save-template]')", 5000), 'the menu has no Save as template');
      assert.equal(await page.evaluate("document.querySelector('[data-testid=card-template]').textContent"), 'Made with the template Talk brief');
      await clickOn(page, '[data-testid=card-save-template]');
      const DIALOG = "document.querySelector('[data-testid=save-template-dialog]')";
      assert.ok(await page.waitFor(`!!${DIALOG}`, 5000), 'the dialog did not open');
      // The id and the name, as the person types them.
      await clickOn(page, '[data-testid=save-template-id]');
      await page.press('a', { meta: true, commands: ['selectAll'] });
      await page.type('cache-talk');
      await clickOn(page, '[data-testid=save-template-name]');
      await page.press('a', { meta: true, commands: ['selectAll'] });
      await page.type('Cache talk');
      assert.equal(await page.evaluate("document.querySelector('[data-testid=save-template-id]').value"), 'cache-talk');
      await clickOn(page, '[data-testid=save-template-submit]');
      assert.ok(await page.waitFor("!!document.querySelector('[data-testid=save-template-done]')", 15000), `not made: ${await page.evaluate(`${DIALOG}?.textContent`)}`);
      const done = await page.evaluate("document.querySelector('[data-testid=save-template-done]').textContent");
      const dir = path.join(ctx.userTypes, 'cache-talk');
      assert.ok(done.includes(dir), done);
      // The next step: check it.
      assert.equal(await page.evaluate(`${DIALOG}.querySelector('code').textContent`), 'open-artifacts types check cache-talk --for-share');
      const manifest = JSON.parse(fs.readFileSync(path.join(dir, 'artifact-type.json'), 'utf8'));
      assert.equal(manifest.name, 'Cache talk');
      assert.equal(manifest.base, 'page');
      assert.ok(fs.existsSync(path.join(dir, 'starter', 'index.html')), 'the page is its starter');
      assert.ok(fs.existsSync(path.join(dir, 'SKILL.md')));
      assert.deepEqual(page.problems, []);
    } finally {
      await page.close();
    }
  });
});
