// The same library on another device. TLS, a real browser login and editor origins on separate ports of one name.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash, randomInt, X509Certificate } from 'node:crypto';
import fs from 'node:fs';
import https from 'node:https';
import net from 'node:net';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { findChrome, launch } from './lib/browser.mjs';
import { run } from './lib/cli.mjs';
import { browserOff, removeTmp, repoRoot, skipFor, tmpDir } from './lib/target.mjs';

const T = { timeout: 90000 };
const skip = skipFor('slides') || (spawnSync('openssl', ['version']).status === 0 ? false : 'no openssl for a temporary TLS certificate');
const browser = { ...T, skip: browserOff || !findChrome() ? 'no Chrome' : false };

// Keep a port occupied immediately above the library. Stay outside the usual client ephemeral port range.
async function reservePorts() {
  const listen = (port) => new Promise((resolve, reject) => {
    const s = net.createServer();
    s.once('error', reject).listen(port, '127.0.0.1', () => resolve(s));
  });
  for (let i = 0; i < 20; i++) {
    const port = randomInt(17000, 30000);
    const library = await listen(port).catch(() => null);
    if (!library) continue;
    const busy = await listen(port + 1).catch(() => null);
    await new Promise(resolve => library.close(resolve));
    if (busy) return { port, busy };
  }
  throw new Error('Could not reserve two adjacent test ports.');
}

describe('HTTPS owner library', { skip }, () => {
  let daemon, tmp, origin, cert, key, ca, port, busy, cliEnv;
  const caller = { harness: 'dsh', session: 'e2e-owner', workspace: null };
  const tool = async (args) => {
    const result = await daemon.tools.call('Artifact', args, caller);
    assert.equal(result.error, undefined, JSON.stringify(result.error));
    return result;
  };
  const cli = async (...args) => {
    const result = await run(path.join(repoRoot, 'packages/daemon/src/bin/open-artifacts.ts'), ['access', ...args, '--json'], { env: cliEnv });
    assert.equal(result.code, 0, result.stderr);
    return result.json;
  };
  const send = (address, { headers, body, method = body ? 'POST' : 'GET' } = {}) => new Promise((resolve, reject) => {
    const request = https.request(address, {
      method, headers, servername: 'library.test', agent: false, ca, lookup: (_name, opts, cb) => opts.all ? cb(null, [{ address: '127.0.0.1', family: 4 }]) : cb(null, '127.0.0.1', 4),
    }, res => {
      let text = '';
      res.on('data', data => text += data);
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, text }));
    });
    request.on('error', reject);
    request.end(body);
  });
  const login = code => send(origin, { headers: { origin, 'content-type': 'application/x-www-form-urlencoded' }, body: 'code=' + code });
  before(async () => {
    tmp = tmpDir('owner-access');
    cert = path.join(tmp, 'cert.pem');
    key = path.join(tmp, 'key.pem');
    const config = path.join(tmp, 'openssl.cnf');
    fs.writeFileSync(config, '[req]\nprompt=no\ndistinguished_name=dn\nx509_extensions=ext\n[dn]\nCN=library.test\n[ext]\nsubjectAltName=DNS:library.test,IP:127.0.0.1\n');
    execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1', '-keyout', key, '-out', cert, '-config', config], { stdio: 'pipe' });
    ca = fs.readFileSync(cert);
    Object.assign(process.env, {
      OPEN_ARTIFACTS_HOME: path.join(tmp, 'home'), OPEN_ARTIFACTS_USER_TYPES: path.join(tmp, 'types'),
      OPEN_ARTIFACTS_TYPE_SERVER_HOME: path.join(tmp, 'servers'), OPEN_ARTIFACTS_HOME_WORKSPACE: path.join(tmp, 'library'),
      OPEN_ARTIFACTS_BROWSER: 'none',
    });
    const { agentVariables } = await import('../packages/daemon/src/agent-session.ts');
    cliEnv = { ...process.env };
    for (const name of agentVariables([path.join(repoRoot, 'packages/daemon/harnesses')]).keys()) delete cliEnv[name];
    const { startDaemon } = await import('../packages/daemon/src/daemon.ts');
    daemon = await startDaemon({ port: 0, idleMs: 0, quiet: true, browse: null });
    ({ port, busy } = await reservePorts());
    origin = `https://library.test:${port}`;
    assert.deepEqual(await cli('status'), { enabled: false });
    const invalid = await run(path.join(repoRoot, 'packages/daemon/src/bin/open-artifacts.ts'), [
      'access', 'enable', '--host', '127.0.0.1', '--name', 'mismatch.test', '--port', String(port), '--cert', cert, '--key', key,
    ], { env: cliEnv });
    assert.equal(invalid.code, 1);
    assert.match(invalid.stderr, /certificate must be valid/);
    assert.deepEqual(await cli('status'), { enabled: false });
    const access = await cli('enable', '--host', '127.0.0.1', '--port', String(port), '--name', 'library.test', '--cert', cert, '--key', key);
    assert.equal(access.origin, origin);
    assert.ok(access.loginCode);
  });
  after(async () => {
    busy?.close();
    daemon?.close();
    await daemon?.drained();
    removeTmp();
  });

  it('only one use per code. No daemon control, no auth by Host or a loopback token', T, async () => {
    const listUrl = origin + '/api/open-artifacts.artifacts';
    assert.equal((await send(listUrl)).status, 401);
    assert.equal((await send(listUrl, { headers: { authorization: 'Bearer ' + daemon.token } })).status, 401);
    assert.equal((await send(listUrl, { headers: { host: 'localhost:' + port } })).status, 421);
    assert.equal((await login('incorrect')).status, 401);
    const first = await cli('code');
    // Twelve characters in groups of four, without the letters people mistake for digits.
    assert.match(first.loginCode, /^[0-9A-HJKMNP-TV-Z]{4}(?:-[0-9A-HJKMNP-TV-Z]{4}){2}$/);
    const second = await cli('code');
    assert.equal((await login(first.loginCode)).status, 401);
    // Typed back on a phone: lower case, spaces for dashes, O for 0 and I or L for 1 all work.
    const typed = second.loginCode.toLowerCase().replaceAll('-', ' ').replaceAll('0', 'o').replaceAll('1', 'l');
    const signed = await login(encodeURIComponent(typed));
    assert.equal(signed.status, 303);
    const header = signed.headers['set-cookie'][0];
    assert.match(header, /HttpOnly; Secure; SameSite=Strict/);
    const cookie = header.split(';')[0];
    assert.equal((await login(second.loginCode)).status, 401);
    assert.equal((await send(listUrl, { headers: { cookie } })).status, 200);
    assert.equal((await send(listUrl, { headers: { cookie, origin: 'https://elsewhere.invalid' } })).status, 403);
    for (const route of ['/mcp', '/__harness', '/api/open-artifacts.owner.access', '/api/open-artifacts.tools.call', '/api/open-artifacts.config.set']) {
      assert.equal((await send(origin + route, { headers: { cookie } })).status, 404, route);
    }
    assert.equal((await cli('status')).loginCode, undefined);
    assert.ok(!fs.readFileSync(path.join(tmp, 'home/logs/daemon.log'), 'utf8').includes(second.loginCode));
  });

  it("media settings reach the library over HTTPS for the person; an agent's session is refused there too", T, async () => {
    const cookie = (await login((await cli('code')).loginCode)).headers['set-cookie'][0].split(';')[0];
    const api = route => origin + '/api/open-artifacts.' + route;
    const listed = await send(api('media.list'), { headers: { cookie } });
    assert.equal(listed.status, 200, listed.text);
    assert.ok(Array.isArray(JSON.parse(listed.text).kinds));
    const post = (route, body, extra = {}) => send(api(route), { headers: { cookie, origin, 'content-type': 'application/json', ...extra }, body: JSON.stringify(body) });
    const set = await post('media.set', { limits: { image: 7 } });
    assert.equal(set.status, 200, set.text);
    assert.equal(JSON.parse(set.text).limits.image, 7);
    const agent = { 'x-open-artifacts-agent': 'dsh session e2e-owner' };
    for (const [route, body] of [['media.set', { limits: { image: 1 } }], ['media.tools', {}], ['media.artifact', { id: 'art_x', kind: 'image' }], ['grants.answer', { id: 'x', answer: 'allow' }]]) {
      const refused = await post(route, body, agent);
      assert.equal(refused.status, 403, `${route}: ${refused.text}`);
      assert.equal(JSON.parse(refused.text).code, 'not_granted', route);
    }
    assert.equal(JSON.parse((await send(api('media.list'), { headers: { cookie } })).text).limits.image, 7, 'nothing the agent sent was kept');
  });

  it('cancels a code after five wrong tries', T, async () => {
    const { loginCode } = await cli('code');
    for (let i = 0; i < 5; i++) {
      const wrong = await login('ZZZZ-ZZZZ-ZZZ' + i);
      assert.equal(wrong.status, 401);
      assert.match(wrong.text, /role=alert/);
    }
    assert.equal((await login(loginCode)).status, 401, 'the code must stop working after five wrong tries');
    assert.match(fs.readFileSync(path.join(tmp, 'home/logs/daemon.log'), 'utf8'), /sign-in code was cancelled after 5 wrong tries/);
    assert.equal((await login((await cli('code')).loginCode)).status, 303);
  });

  it('signs out only this browser and shows connection status without secrets', T, async () => {
    const cookie = async () => (await login((await cli('code')).loginCode)).headers['set-cookie'][0].split(';')[0];
    const first = { cookie: await cookie() };
    const other = { cookie: await cookie() };
    const route = '/api/open-artifacts.access.status';
    const status = origin + route;
    assert.deepEqual(JSON.parse((await send(status, { headers: first })).text), {
      agentAccess: 'protected', remote: { origin, signedIn: true },
    });
    assert.deepEqual(await (await fetch(daemon.origin + route)).json(), {
      agentAccess: 'protected', remote: { origin, signedIn: false },
    });
    const signOut = origin + '/_open-artifacts/sign-out';
    assert.equal((await send(signOut, { headers: first })).status, 403);
    assert.equal((await send(signOut, { headers: { ...first, origin: 'https://other.invalid' }, method: 'POST' })).status, 403);
    const signedOut = await send(signOut, { headers: { ...first, origin }, method: 'POST' });
    assert.equal(signedOut.status, 303);
    assert.match(signedOut.headers['set-cookie'][0], /Max-Age=0/);
    assert.equal((await send(status, { headers: first })).status, 401);
    assert.equal((await send(status, { headers: other })).status, 200);
    assert.equal((await cli('status')).enabled, true);
  });

  it('expires unused codes after five minutes and browser sessions after twelve hours', T, async t => {
    const first = await cli('code');
    const now = Date.now();
    let clock = now;
    t.mock.method(Date, 'now', () => clock);
    clock += 5 * 60_000;
    assert.equal((await login(first.loginCode)).status, 401);
    const signed = await login((await cli('code')).loginCode);
    assert.equal(signed.status, 303);
    const cookie = signed.headers['set-cookie'][0].split(';')[0];
    const list = origin + '/api/open-artifacts.artifacts';
    assert.equal((await send(list, { headers: { cookie } })).status, 200);
    clock += 12 * 60 * 60_000;
    assert.equal((await send(list, { headers: { cookie } })).status, 401);
  });

  it('signs in, changes delegation, opens slides and a frame page and receives a live change', browser, async () => {
    const spki = new X509Certificate(ca).publicKey.export({ format: 'der', type: 'spki' });
    const pin = createHash('sha256').update(spki).digest('base64');
    const chrome = await launch({ args: ['--host-resolver-rules=MAP library.test 127.0.0.1', '--no-proxy-server', '--ignore-certificate-errors-spki-list=' + pin] });
    const report = async tab => JSON.stringify([tab.problems, await tab.evaluateAll('[location.href, document.body?.innerText.slice(0, 220)]')]);
    try {
      const { loginCode } = await cli('code');
      const home = await chrome.load(origin + '/#settings/access', { ready: '!!document.querySelector("input[name=code]")' });
      await home.evaluate(`document.querySelector('input').value = ${JSON.stringify(loginCode)}; document.querySelector('form').requestSubmit()`);
      assert.ok(await home.waitFor('!!document.querySelector("#oa-agent-access")', 15000), await report(home));
      await home.evaluate("const menu = document.querySelector('#oa-agent-access'); menu.value = 'sharing'; menu.dispatchEvent(new Event('change', { bubbles: true }))");
      assert.equal(daemon.settings.agentAccess, 'protected');
      await home.evaluate("[...document.querySelectorAll('button')].find(b => b.textContent === 'Save permissions').click()");
      assert.ok(await home.waitFor("!!document.querySelector('#oa-agent-detail ~ [role=status]') && document.querySelector('#oa-agent-access').value === 'sharing'", 6000), await report(home));
      assert.equal(daemon.settings.agentAccess, 'sharing');
      assert.deepEqual(home.problems, []);
      assert.ok(await home.waitFor(`!!document.querySelector('[data-testid=remote-access][data-state=signed-in] form[action="/_open-artifacts/sign-out"] button')`, 5000));


      const deck = await tool({ action: 'publish', type_url: 'open-artifacts://type/slides', title: 'Remote deck', open: 'never' });
      await tool({ action: 'publish', url: deck.url, files: {
        'project/deck.json': JSON.stringify({ v: 5, lists: 'css', size: '16:9', title: 'Remote deck', order: ['cover'], cover: 'cover', format: { v: 1, shared: [] }, sections: {}, faces: {}, designSystems: [] }),
        'project/slides/cover.html': '<section id="cover"><h1>Remote deck</h1></section>',
      } });
      const page = await tool({ action: 'publish', type_url: 'open-artifacts://type/page', title: 'Remote page', open: 'never' });
      const update = word => tool({ action: 'publish', url: page.url, files: { 'index.html': `<!doctype html><title>Remote</title><h1 id="word">${word}</h1>` } });
      await update('first');
      const open = artifact => chrome.load(origin + '/a/' + daemon.store.require(artifact.url).id, { ignore: [/favicon\.ico/, /open-artifacts\.artifact\.share/] });
      const slides = await open(deck);
      assert.ok(await slides.waitFor("!!document.querySelector('[data-open-artifacts-thumbs] [data-slide-index]')", 15000), await report(slides));
      // The editor asks the Shell for both capabilities. Each request crosses from the library to the editor's port.
      const [limits] = (await slides.evaluateAll(`(async () => {
        if (!document.querySelector('[data-open-artifacts-thumbs] [data-slide-index]')) return null;
        const read = async name => {
          try { return await (await window.openartifacts.use(name)).limits(); }
          catch (e) { return { code: e.code, message: e.message }; }
        };
        return { media: await read('media'), sample: await read('sample') };
      })()`)).filter(Boolean);
      assert.equal(limits?.media.image, null, JSON.stringify(limits));
      assert.ok(limits.sample.maxPromptBytes > 0, JSON.stringify(limits));
      // Exercise the Shell broker's cross-port JSON write (including a real credential-free CORS preflight).
      const edit = await slides.evaluate(`(async () => {
        const editor = document.querySelector('iframe[name="open-artifacts-shell"]').src;
        const response = await fetch(new URL('_api/publish', editor), {
          method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ client: 'owner-browser', files: {
            'project/slides/cover.html': { content: '<section id="cover"><h1>Saved remotely</h1></section>' },
          } }),
        });
        return [response.status, await response.text()];
      })()`);
      assert.equal(edit[0], 200, JSON.stringify(edit));
      assert.match(fs.readFileSync(path.join(daemon.store.require(deck.url).root, 'project/slides/cover.html'), 'utf8'), /Saved remotely/);
      assert.deepEqual(slides.problems, []);
      await slides.close();
      const tab = await open(page);
      assert.ok(await tab.waitFor("document.getElementById('word')?.textContent === 'first'", 15000), await report(tab));
      const origins = new Set(await tab.evaluateAll('location.origin'));
      assert.equal(origins.size, 3, await report(tab));
      for (const at of origins) {
        assert.equal(new URL(at).hostname, 'library.test');
        assert.notEqual(Number(new URL(at).port), port + 1, 'the occupied port must be skipped');
        if (at !== origin) assert.equal((await send(at)).status, 401);
      }
      await update('second');
      assert.ok(await tab.waitFor("document.getElementById('word')?.textContent === 'second'", 15000), await report(tab));
      assert.deepEqual(tab.problems, []);
      await tab.close();
      await home.evaluate(`document.querySelector('form[action="/_open-artifacts/sign-out"] button').click()`);
      assert.ok(await home.waitFor('!!document.querySelector("input[name=code]")', 10000), await report(home));
      await home.close();
    } finally {
      await chrome.close();
    }
  });

  it('restores the address after restart without keeping codes or sessions', T, async () => {
    const { startDaemon } = await import('../packages/daemon/src/daemon.ts');
    const signed = await login((await cli('code')).loginCode);
    const cookie = signed.headers['set-cookie'][0].split(';')[0];
    const { loginCode } = await cli('code');
    const before = (await cli('status')).listening;
    const list = origin + '/api/open-artifacts.artifacts';
    assert.equal((await send(list, { headers: { cookie } })).status, 200);
    daemon.close();
    await daemon.drained();
    daemon = await startDaemon({ port: 0, idleMs: 0, quiet: true, browse: null });
    const status = await cli('status');
    assert.equal(status.origin, origin);
    assert.deepEqual(status.listening, [port]);
    assert.equal((await login(loginCode)).status, 401);
    assert.equal((await send(list, { headers: { cookie } })).status, 401);
    const fresh = await login((await cli('code')).loginCode);
    const headers = { cookie: fresh.headers['set-cookie'][0].split(';')[0] };
    const entries = JSON.parse((await send(list, { headers })).text).artifacts;
    for (const { id } of entries) {
      const view = await send(origin + '/api/open-artifacts.artifacts.boot?id=' + id, { headers });
      assert.equal(view.status, 200);
      const boot = JSON.parse(view.text);
      assert.equal(boot.problem, null);
      assert.ok(before.includes(Number(new URL(boot.page).port)));
    }
  });

  it('disabling closes every listener and leaves the local daemon working', T, async () => {
    const { listening } = await cli('status');
    const signed = await login((await cli('code')).loginCode);
    const cookie = signed.headers['set-cookie'][0].split(';')[0];
    const stream = await new Promise((resolve, reject) => {
      const req = https.get(`https://127.0.0.1:${port}/api/open-artifacts.events`, {
        ca, headers: { cookie, host: new URL(origin).host }, agent: false,
      }, resolve);
      req.on('error', reject);
    });
    assert.equal(stream.statusCode, 200);
    const closed = new Promise(resolve => stream.once('close', resolve));
    stream.resume();
    assert.deepEqual(await cli('disable'), { enabled: false });
    await closed;
    for (const port of listening) await assert.rejects(send(`https://library.test:${port}`));
    assert.equal((await fetch(daemon.origin)).status, 200);
  });

  it('cancels a pending enable when the daemon closes', T, async () => {
    const { OwnerAccess } = await import('../packages/daemon/src/owner-access.ts');
    const access = new OwnerAccess({ log() {} });
    const opening = access.command('enable', { host: '127.0.0.1', name: 'library.test', port, lastPort: port + 10, cert, key });
    access.close();
    await assert.rejects(opening, /disabled/);
    assert.deepEqual(await access.command('status'), { enabled: false });
    assert.equal(fs.existsSync(path.join(tmp, 'home', 'owner-access.json')), false);
    await assert.rejects(send(origin), { code: 'ECONNREFUSED' });
  });

  it('an invalid certificate or damaged origin map leaves only the local daemon running', T, async () => {
    const { startDaemon } = await import('../packages/daemon/src/daemon.ts');
    const restart = async () => {
      daemon.close();
      await daemon.drained();
      daemon = await startDaemon({ port: 0, idleMs: 0, quiet: true, browse: null });
      assert.equal((await fetch(daemon.origin)).status, 200);
      const status = await cli('status');
      assert.equal(status.enabled, false);
      await assert.rejects(send(origin), { code: 'ECONNREFUSED' });
      return status.problem;
    };
    await cli('enable', '--host', '127.0.0.1', '--name', 'library.test', '--port', String(port), '--cert', cert, '--key', key);
    fs.writeFileSync(path.join(tmp, 'home', 'owner-ports.json'), '{"7":"bad"}');
    assert.match(await restart(), /Invalid owner port assignment/);
    fs.unlinkSync(cert);
    assert.match(await restart(), /Cannot read --cert .*ENOENT/);
    // Settings says why remote access is off, on this computer.
    const status = await (await fetch(daemon.origin + '/api/open-artifacts.access.status')).json();
    assert.deepEqual(status.remote, { origin: null, signedIn: false, problem: (await cli('status')).problem });
    fs.writeFileSync(path.join(tmp, 'home', 'owner-access.json'), '{');
    assert.match(await restart(), /--host|settings|JSON/i);
    assert.deepEqual(await cli('disable'), { enabled: false });
    assert.equal(fs.existsSync(path.join(tmp, 'home', 'owner-access.json')), false);
  });
});
