// End-to-end test of marketplaces, from the command line (no browser): a daemon run from source (its own process, with
// its own temporary home, types folders, home workspace and port). A folder marketplace is written and its lock built
// (`marketplace build`, then `--check`); `marketplace add` adds it, `types search` finds its entry and `types install
// <slug>@<marketplace> --yes` installs it, which `types list` names. Then the entry changes: `--check` says the lock is
// out of date, `marketplace build` writes it again, `marketplace update` reads it, `types search` says an update is
// there, and `types update` says what changed (a site added, SKILL.md's new line) before installing it. Inside an
// agent's session adding a marketplace is refused, and quickstart names an entry that fits as available. Last, a
// local server stands in for GitHub (its API and raw files): a marketplace without a lock is added from owner/repo
// (its files listed by git/trees) and one of its entries installed, with no credentials sent.
//
import assert from 'node:assert/strict';
import { execFile, spawn } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import path from 'node:path';
import { promisify } from 'node:util';
import { after, before, describe, it } from 'node:test';
import { removeTmp, repoRoot, tmpDir } from './lib/target.mjs';

const T = { timeout: 90000 };
const BIN = path.join(repoRoot, 'packages', 'daemon', 'src', 'bin', 'open-artifacts.ts');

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

/** A stand-in for GitHub: `/api/repos/<o>/<r>/commits/<ref>` and `/git/trees/<commit>`, `/raw/<o>/<r>/<commit>/<path>`. */
function fakeGitHub() {
  const repos = new Map(); // "<o>/<r>" -> { commit, dir }
  const requests = [];
  const walk = (root, dir = root, out = []) => {
    for (const name of fs.readdirSync(dir).sort()) {
      const full = path.join(dir, name);
      const rel = path.relative(root, full).split(path.sep).join('/');
      if (fs.statSync(full).isDirectory()) {
        out.push({ path: rel, mode: '040000', type: 'tree' });
        walk(root, full, out);
      } else out.push({ path: rel, mode: '100644', type: 'blob', size: fs.statSync(full).size });
    }
    return out;
  };
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://x');
    requests.push({ path: url.pathname + url.search, headers: req.headers });
    const send = (status, body) => res.writeHead(status).end(body);
    let m = /^\/api\/repos\/([^/]+\/[^/]+)\/commits\/(.+)$/.exec(url.pathname);
    if (m) return repos.has(m[1]) && req.headers.accept === 'application/vnd.github.sha' ? send(200, repos.get(m[1]).commit) : send(404, '{}');
    m = /^\/api\/repos\/([^/]+\/[^/]+)\/git\/trees\/([0-9a-f]+)$/.exec(url.pathname);
    if (m) {
      const repo = repos.get(m[1]);
      return repo?.commit === m[2] ? send(200, JSON.stringify({ sha: m[2], tree: walk(repo.dir), truncated: false })) : send(404, '{}');
    }
    m = /^\/raw\/([^/]+\/[^/]+)\/([0-9a-f]+)\/(.+)$/.exec(url.pathname);
    const repo = m && repos.get(m[1]);
    const file = repo?.commit === m?.[2] ? path.join(repo.dir, ...decodeURIComponent(m[3]).split('/')) : null;
    if (file && fs.existsSync(file) && fs.statSync(file).isFile()) return send(200, fs.readFileSync(file));
    send(404, '404: Not Found');
  });
  return {
    server,
    requests,
    push(repo, dir) {
      const commit = createHash('sha1').update(`${repo}${Date.now()}${Math.random()}`).digest('hex');
      repos.set(repo, { commit, dir });
      return commit;
    },
  };
}

/** The environment of one computer, everything under `root`; agent session variables are left out (the person's terminal). */
async function computer(root, agentVariables, github) {
  const c = { root, home: path.join(root, 'home'), types: path.join(root, 'user-types'), installed: path.join(root, 'installed-types'), workspace: path.join(root, 'home-workspace'), cwd: path.join(root, 'cwd') };
  for (const dir of [c.home, c.types, c.installed, c.workspace, c.cwd]) fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(c.home, 'settings.json'), JSON.stringify({ homeWorkspace: c.workspace }));
  c.port = await freePort();
  const env = { ...process.env };
  for (const name of ['NODE_TEST_CONTEXT', 'NODE_OPTIONS', 'OPEN_ARTIFACTS_EXTRA_TYPES', 'OPEN_ARTIFACTS_SHELL_DIR', 'OPEN_ARTIFACTS_HOME_DIR', 'OPEN_ARTIFACTS_REMOTE', 'OPEN_ARTIFACTS_REMOTE_TOKEN', 'OPEN_ARTIFACTS_HARNESS', 'OPEN_ARTIFACTS_SESSION', 'OPEN_ARTIFACTS_TRUST_PROJECTS', ...agentVariables]) delete env[name];
  Object.assign(env, {
    OPEN_ARTIFACTS_HOME: c.home,
    OPEN_ARTIFACTS_USER_TYPES: c.types,
    OPEN_ARTIFACTS_INSTALLED_TYPES: c.installed,
    OPEN_ARTIFACTS_TYPE_SERVER_HOME: path.join(root, 'servers'),
    OPEN_ARTIFACTS_PORT: String(c.port),
    OPEN_ARTIFACTS_IDLE_MS: '0',
    OPEN_ARTIFACTS_BROWSER: 'none',
    // GitHub is the stand-in: nothing of this suite reaches the real one (the official marketplace is never read).
    OPEN_ARTIFACTS_GITHUB_API: `${github}/api`,
    OPEN_ARTIFACTS_GITHUB_RAW: `${github}/raw`,
  });
  c.env = env;
  return c;
}

async function startDaemon(c) {
  c.child = spawn(process.execPath, [BIN, 'daemon', 'run', '--port', String(c.port)], { cwd: c.cwd, env: c.env, stdio: ['ignore', 'ignore', 'pipe'] });
  let stderr = '';
  c.child.stderr.on('data', chunk => (stderr += chunk));
  const end = Date.now() + 30000;
  for (;;) {
    try {
      c.state = JSON.parse(fs.readFileSync(path.join(c.home, 'daemon.json'), 'utf8'));
      const r = await fetch(`${c.state.url}/api/open-artifacts.types`, { headers: { Authorization: `Bearer ${c.state.token}` } });
      if (r.ok) return;
    } catch {}
    if (c.child.exitCode !== null || Date.now() > end) throw new Error(`the daemon of ${c.root} did not start: ${stderr}`);
    await new Promise(done => setTimeout(done, 100));
  }
}

function stopDaemon(c) {
  if (!c?.child || c.child.exitCode !== null) return Promise.resolve();
  return new Promise(done => {
    c.child.once('exit', done);
    c.child.kill('SIGTERM');
    setTimeout(() => (c.child.kill('SIGKILL'), done()), 5000).unref();
  });
}

/** `open-artifacts …` from source in `c`'s own working folder: its exit code, output and errors. */
const cli = async (c, args, env = {}) => {
  try {
    const { stdout, stderr } = await promisify(execFile)(process.execPath, [BIN, ...args], { cwd: c.cwd, env: { ...c.env, ...env }, timeout: 60000 });
    return { code: 0, stdout, stderr };
  } catch (e) {
    return { code: e.code, stdout: String(e.stdout ?? ''), stderr: String(e.stderr ?? '') };
  }
};
const json = run => {
  assert.equal(run.code, 0, run.stderr);
  return JSON.parse(run.stdout);
};

/** A page type to share at `dir`, the `types new` page starter with `extra` in its manifest and `more` at the end of its SKILL.md. */
async function writeEntry(dir, { slug, uid, version = '1.0.0', extra = {}, more = '' }) {
  const { starterFiles } = await import('../packages/daemon/src/type-authoring.ts');
  fs.rmSync(dir, { recursive: true, force: true });
  for (const [file, text] of Object.entries(starterFiles({ id: slug, uid, name: `Team ${slug}`, template: 'page' }))) {
    fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
    fs.writeFileSync(path.join(dir, file), file === 'SKILL.md' ? text + more : text);
  }
  const manifest = JSON.parse(fs.readFileSync(path.join(dir, 'artifact-type.json'), 'utf8'));
  fs.writeFileSync(path.join(dir, 'artifact-type.json'), `${JSON.stringify({ ...manifest, version, ...extra }, null, 2)}\n`);
}

describe('marketplaces from the command line', () => {
  const ctx = {};

  before(async () => {
    ctx.gh = fakeGitHub();
    await new Promise(done => ctx.gh.server.listen(0, '127.0.0.1', done));
    const { agentVariables } = await import('../packages/daemon/src/agent-session.ts');
    const agents = [...agentVariables([path.join(repoRoot, 'packages', 'daemon', 'harnesses')]).keys()];
    ctx.c = await computer(tmpDir('marketplaces'), agents, `http://127.0.0.1:${ctx.gh.server.address().port}`);
    ctx.market = path.join(ctx.c.root, 'team-market');
    ctx.uid = randomUUID();
    await writeEntry(path.join(ctx.market, 'types', 'memo'), { slug: 'memo', uid: ctx.uid, extra: { summary: 'A one-page team memo.', intents: ['team memo'] } });
    await writeEntry(path.join(ctx.market, 'types', 'retro'), { slug: 'retro', uid: randomUUID(), extra: { summary: 'A sprint retrospective.', intents: ['sprint retrospective'] } });
    fs.writeFileSync(path.join(ctx.market, 'marketplace.json'), JSON.stringify({ schema: 1, name: 'team', title: 'Team kits', entries: [{ source: './types/memo' }, { source: './types/retro' }] }, null, 2));
    await startDaemon(ctx.c);
  });

  after(async () => {
    await stopDaemon(ctx.c);
    ctx.gh.server.close();
    removeTmp();
  });

  it('builds the lock of a folder marketplace, adds it, finds its entry and installs it', T, async () => {
    const c = ctx.c;
    let run = await cli(c, ['marketplace', 'build', ctx.market]);
    assert.equal(run.code, 0, run.stderr);
    assert.match(run.stdout, /Wrote .*marketplace\.lock\.json \(2 entries\)/);
    const lock = JSON.parse(fs.readFileSync(path.join(ctx.market, 'marketplace.lock.json'), 'utf8'));
    assert.deepEqual(lock.entries.map(e => e.slug), ['memo', 'retro']);
    assert.ok(lock.entries[0].files.some(f => f.path === 'SKILL.md' && /^[0-9a-f]{64}$/.test(f.sha256)));
    run = await cli(c, ['marketplace', 'build', ctx.market, '--check']);
    assert.equal(run.code, 0, run.stdout + run.stderr);

    // Inside an agent's session, adding one is the person's to do.
    run = await cli(c, ['marketplace', 'add', ctx.market], { CLAUDECODE: '1' });
    assert.notEqual(run.code, 0);
    assert.match(run.stderr, /Adding a marketplace is the person's decision/);

    const added = json(await cli(c, ['marketplace', 'add', ctx.market, '--json']));
    assert.equal(added.marketplace.name, 'team');
    assert.equal(added.marketplace.title, 'Team kits');
    assert.equal(added.entries, 2);
    const listed = await cli(c, ['marketplace', 'list']);
    assert.match(listed.stdout, /^open-artifacts \(official\)\topenartifactsai\/open-artifacts-templates#main\tnot read yet$/m);
    assert.match(listed.stdout, new RegExp(`^team\\t${ctx.market.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\t2 entries`, 'm'));

    const found = json(await cli(c, ['types', 'search', 'memo', '--json']));
    assert.equal(found.entries[0].key, 'memo@team');
    assert.equal(found.entries[0].standing, 'new');
    assert.equal(found.entries[0].summary, 'A one-page team memo.');
    assert.deepEqual(found.unread, ['open-artifacts']);

    const installed = json(await cli(c, ['types', 'install', 'memo@team', '--yes']));
    assert.equal(installed.id, 'memo');
    assert.ok(fs.existsSync(path.join(c.installed, 'memo', 'SKILL.md')));
    const memo = json(await cli(c, ['types', 'list'])).find(t => t.id === 'memo');
    assert.equal(memo.marketplace, 'team');
    assert.match(memo.installedFrom, /^team:memo@[0-9a-f]{12}$/);
    const index = JSON.parse(fs.readFileSync(path.join(c.home, 'types.json'), 'utf8')).types.memo;
    assert.equal(index.marketplace.name, 'team');
    assert.equal(index.digest, lock.entries[0].digest);
  });

  it('says what an update changes before installing it', T, async () => {
    const c = ctx.c;
    await writeEntry(path.join(ctx.market, 'types', 'memo'), {
      slug: 'memo',
      uid: ctx.uid,
      version: '1.1.0',
      extra: { summary: 'A one-page team memo.', intents: ['team memo'], openArtifacts: { network: ['https://api.example.com'] } },
      more: '\nKeep it to one page.\n',
    });
    let run = await cli(c, ['marketplace', 'build', ctx.market, '--check']);
    assert.equal(run.code, 1, run.stdout + run.stderr);
    assert.match(run.stdout, /out of date:\n {2}memo: changed/);
    run = await cli(c, ['marketplace', 'build', ctx.market]);
    assert.equal(run.code, 0, run.stderr);
    run = await cli(c, ['marketplace', 'update', 'team']);
    assert.equal(run.code, 0, run.stderr);

    const found = json(await cli(c, ['types', 'search', 'memo', '--json']));
    assert.equal(found.entries[0].standing, 'update');
    assert.equal(found.entries[0].version, '1.1.0');

    // Without --yes and no terminal: the preview, what changed, and nothing installed.
    run = await cli(c, ['types', 'update', 'memo']);
    assert.notEqual(run.code, 0);
    assert.match(run.stderr, /marketplace: {2}team, .*: entry memo at [0-9a-f]{12}/);
    assert.match(run.stderr, /changes: {6}capabilities unchanged/);
    assert.match(run.stderr, /network \+ https:\/\/api\.example\.com/);
    assert.match(run.stderr, /SKILL\.md changed \(\d+ lines?\):\n(?: {18}.*\n)*? {18}\+ Keep it to one page\./);
    assert.equal(json(await cli(c, ['types', 'list'])).find(t => t.id === 'memo').version, '1.0.0');

    run = await cli(c, ['types', 'update', 'memo', '--yes']);
    assert.equal(run.code, 0, run.stderr);
    assert.equal(json(await cli(c, ['types', 'list'])).find(t => t.id === 'memo').version, '1.1.0');
    assert.equal(json(await cli(c, ['types', 'search', 'memo', '--json'])).entries[0].standing, 'installed');
  });

  it('quickstart names an entry that fits as available, for the person to install', T, async () => {
    const c = ctx.c;
    const r = await fetch(`${c.state.url}/api/open-artifacts.tools.call`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${c.state.token}` },
      body: JSON.stringify({ name: 'Artifact', arguments: { action: 'quickstart', intent: 'sprint retrospective' }, caller: { harness: 'dsh', session: 'e2e-marketplaces', workspace: c.workspace } }),
    });
    const out = await r.json();
    assert.equal(out.recommended, null, JSON.stringify(out));
    assert.equal(out.available[0].entry, 'retro@team');
    assert.match(out.available_note, /you cannot install it/);
  });

  it('adds a marketplace from GitHub (a stand-in) without a lock and installs one of its entries', T, async () => {
    const c = ctx.c;
    const repo = path.join(c.root, 'acme-repo');
    await writeEntry(path.join(repo, 'kits', 'zine'), { slug: 'zine', uid: randomUUID(), extra: { summary: 'A folded zine.' } });
    // No lock: the daemon lists the entry's files with git/trees and reads its manifest from raw.
    fs.writeFileSync(path.join(repo, 'marketplace.json'), JSON.stringify({ schema: 1, name: 'acme', entries: [{ source: './kits/zine' }] }));
    const commit = ctx.gh.push('acme/kits', repo);
    const added = json(await cli(c, ['marketplace', 'add', 'acme/kits', '--json']));
    assert.equal(added.marketplace.name, 'acme');
    assert.equal(added.marketplace.at, commit);
    assert.equal(added.entries, 1);
    const installed = json(await cli(c, ['types', 'install', 'zine@acme', '--yes']));
    assert.equal(installed.id, 'zine');
    const zine = json(await cli(c, ['types', 'list'])).find(t => t.id === 'zine');
    assert.equal(zine.marketplace, 'acme');
    assert.equal(zine.installedFrom, `acme:zine@${commit}`);
    const paths = ctx.gh.requests.map(r => r.path);
    assert.ok(paths.includes('/api/repos/acme/kits/commits/HEAD'), paths.join('\n'));
    assert.ok(paths.includes(`/api/repos/acme/kits/git/trees/${commit}?recursive=1`), paths.join('\n'));
    assert.ok(paths.includes(`/raw/acme/kits/${commit}/kits/zine/SKILL.md`), paths.join('\n'));
    assert.ok(!paths.some(p => /archive|tarball|zipball/.test(p)), 'never a whole archive of the repository');
    for (const r of ctx.gh.requests) {
      assert.equal(r.headers.cookie, undefined);
      assert.equal(r.headers.authorization, undefined);
    }
    // Removing it keeps what was installed from it.
    const removed = json(await cli(c, ['marketplace', 'remove', 'acme', '--json']));
    assert.deepEqual(removed, { removed: 'acme', installed: ['zine'] });
    assert.ok(fs.existsSync(path.join(c.installed, 'zine')));
  });
});
