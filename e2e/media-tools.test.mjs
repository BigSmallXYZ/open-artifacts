// End-to-end test of a media source that binds one tool of a connector: a real daemon (in this process, from source,
// in a temporary home) whose connectors.json names a stdio MCP server (e2e/fixtures/media-tools/media-mcp.mjs, a
// "studio" that makes silent WAVs and answers a picture by address), and a local https server for that address (its
// certificate made by the test, trusted by this daemon only, its name pointed at this computer for this daemon only).
// The person binds the tools as Settings does (`media.tools`, `media.set`). Nothing reaches a service.
//
//  (a) `media.tools` lists the connector and its tools; a binding with a mapping that does not fit is refused.
//  (b) The agent: speech from the tool that writes into the folder made for its call, stored as the artifact's upload
//      with its provenance; only the bound tool and the voices tool its mapping names are called, and counted as the
//      artifact's connector calls; the daemon's log and the usage records have neither the words nor the arguments.
//  (c) Each place a file may come from: a result's audio block, and an https address (fetched, checked).
//  (d) A tool that answers a path outside the folder made for its call: refused, nothing stored.
//  (e) A source that binds a tool an agent app lends (`host:`) with no app connected: unavailable with the reason, in
//      Settings' list and in what the agent is told, and a call says it.
//  (g) Music, sound effects and video from bound tools: what the agent is told of each (in the status section and the
//      offers), a music clip written in the folder made for its call, a sound effect from a result block (its length
//      brought into the mapping's range), a video answered as a task while its job is asked after with the one tool
//      the mapping names, then stored as an upload with its provenance (the picture it starts on kept whole); only
//      the bound tools called; no prompt, argument or path in the usage records or the log.
//  (h) What a request must have and the source cannot do (a seamless loop, a sound track): refused, no tool called.
//  (f) A page's picture from the bound tool goes through the media consent dialog in the Shell (answered with the real
//      mouse), then is stored and loads from `/_blob/`.
//
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createServer } from 'node:https';
import net from 'node:net';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { api, readDaemon } from '@openartifactsai/harness-kit';
import { findChrome, launch } from './lib/browser.mjs';
import { clickOn } from './lib/host-page.mjs';
import { selfSignedCert } from './lib/self-signed-cert.mjs';
import { browserOff, removeTmp, repoRoot, tmpDir } from './lib/target.mjs';

const T = { timeout: 120000 };
const STUDIO = path.join(repoRoot, 'e2e', 'fixtures', 'media-tools', 'media-mcp.mjs');
const PAGE_FILE = path.join(repoRoot, 'e2e', 'fixtures', 'page-media', 'index.html');
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const WORDS = 'The keeper climbs the stair at dusk.';
/** In the page's own frame. */
const IN_PAGE = "location.hostname.endsWith('.frame.localhost') && !!window.runs";
const built = () => fs.existsSync(path.join(repoRoot, 'dist', 'daemon', 'shell', 'index.html'));
const skip = built() ? false : 'the Shell is not built (npm run build)';
const skipBrowser = () => (browserOff || !findChrome() ? 'no browser (E2E_BROWSER=0 or no Chrome)' : skip);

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

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, ms = 15000, what = 'a condition') {
  const end = Date.now() + ms;
  for (;;) {
    const value = await fn();
    if (value) return value;
    if (Date.now() > end) throw new Error(`timed out waiting for ${what}`);
    await sleep(100);
  }
}

const speechMap = (args, extra = {}) => ({ speech: { args: { text: '{text}', ...args }, ...extra } });

/** The status section's lines, as an agent reads them in an Artifact result's instructions. */
function statusLines(read) {
  const text = String(read.instructions ?? '');
  let at = text.indexOf('# What you can generate into this artifact');
  if (at < 0) at = text.indexOf('# What an artifact of this type can generate');
  assert.ok(at >= 0, 'the section is there');
  return text.slice(at).split('\n').filter((line) => line.startsWith('- '));
}

describe('a media source that binds a tool of a connector', { skip }, () => {
  const ctx = { logs: [], used: [], grantAsks: [], tasks: [], restore: {} };
  const call = (tool, args) => ctx.daemon.tools.call(tool, args, ctx.caller);
  const media = (args) => call('Artifact', { action: 'call', url: ctx.page.url, name: 'media', ...(args ? { args } : {}) });
  const studioCalls = () =>
    fs.existsSync(ctx.studioLog)
      ? fs.readFileSync(ctx.studioLog, 'utf8').trim().split('\n').filter(Boolean).map((line) => JSON.parse(line))
      : [];
  const useSpeech = (name) => api(ctx.state, 'media.set', { name, makeDefault: ['speech'] });
  /** An upload of the page: a page keeps its bytes as `_blobs/<id>` (another type as `_blobs/<id>.<ext>`). */
  const blobOf = (id) => ['', '.wav', '.png'].map((ext) => path.join(ctx.page.root, '_blobs', `${id}${ext}`)).find((file) => fs.existsSync(file));
  const blobsOf = () => (fs.existsSync(path.join(ctx.page.root, '_blobs')) ? fs.readdirSync(path.join(ctx.page.root, '_blobs')) : []);

  before(async () => {
    const tmp = tmpDir('media-tools');
    const workspace = path.join(tmp, 'workspace');
    fs.mkdirSync(workspace, { recursive: true });
    const set = (name, value) => {
      if (!(name in ctx.restore)) ctx.restore[name] = process.env[name];
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    };
    for (const name of ['OPEN_ARTIFACTS_EXTRA_TYPES', 'OPEN_ARTIFACTS_SHELL_DIR', 'OPEN_ARTIFACTS_HOME_DIR', 'OPEN_ARTIFACTS_REMOTE', 'OPEN_ARTIFACTS_REMOTE_TOKEN', 'OPEN_ARTIFACTS_HARNESS', 'OPEN_ARTIFACTS_SESSION', 'OPEN_ARTIFACTS_MODELS', 'OPEN_ARTIFACTS_MEDIA_PROVIDERS', 'OPEN_ARTIFACTS_CONNECTORS']) set(name, undefined);
    for (const name of Object.keys(process.env)) if (/_API_KEY$|^OPENAI_|^ELEVENLABS_|^GEMINI_|^GOOGLE_|^MINIMAX_/.test(name)) set(name, undefined);
    ctx.home = path.join(tmp, 'home');
    fs.mkdirSync(ctx.home, { recursive: true });
    set('OPEN_ARTIFACTS_HOME', ctx.home);
    set('OPEN_ARTIFACTS_USER_TYPES', path.join(tmp, 'types'));
    set('OPEN_ARTIFACTS_TYPE_SERVER_HOME', path.join(tmp, 'servers'));
    set('OPEN_ARTIFACTS_REGISTRY', 'http://127.0.0.1:9/');
    set('npm_config_registry', 'http://127.0.0.1:9/');

    // The address the picture tool answers: this test's own https server, under a name only this daemon resolves.
    const { cert, key } = selfSignedCert(['files.media.test']);
    ctx.files = createServer({ cert, key }, (req, res) => {
      if (req.url === '/a.png') return res.writeHead(200, { 'content-type': 'image/png' }).end(PNG);
      res.writeHead(404).end();
    });
    await new Promise((done) => ctx.files.listen(0, '127.0.0.1', done));
    const filesOrigin = `https://files.media.test:${ctx.files.address().port}`;

    ctx.studioLog = path.join(tmp, 'studio-calls.jsonl');
    ctx.outside = path.join(tmp, 'outside');
    fs.writeFileSync(
      path.join(ctx.home, 'connectors.json'),
      JSON.stringify({ mcpServers: { studio: { command: process.execPath, args: [STUDIO], env: { MEDIA_MCP_LOG: ctx.studioLog, MEDIA_MCP_FILES: filesOrigin, MEDIA_MCP_OUTSIDE: ctx.outside } } } }),
    );
    const { startDaemon } = await import('../packages/daemon/src/daemon.ts');
    ctx.daemon = await startDaemon({
      port: await freePort(),
      idleMs: 0,
      quiet: true,
      browse: null,
      harnessCli: async () => [],
      mediaToolFetch: { ca: cert, resolve: async () => [{ address: '127.0.0.1', family: 4 }], allowPrivateHosts: ['files.media.test'] },
    });
    const libraryEvent = ctx.daemon.libraryEvent.bind(ctx.daemon);
    ctx.daemon.libraryEvent = (event) => {
      if (event.type === 'mcp/used') ctx.used.push(event);
      if (event.type === 'grant/ask') ctx.grantAsks.push(event);
      return libraryEvent(event);
    };
    const taskEnded = ctx.daemon.taskEnded.bind(ctx.daemon);
    ctx.daemon.taskEnded = (typeId, body) => {
      ctx.tasks.push(body);
      return taskEnded(typeId, body);
    };
    const log = ctx.daemon.log.bind(ctx.daemon);
    ctx.daemon.log = (line) => {
      ctx.logs.push(String(line));
      return log(line);
    };
    ctx.state = await readDaemon(ctx.home);
    ctx.caller = { harness: 'dsh', session: 'e2e-media-tools', workspace };
    const made = await call('Artifact', { action: 'publish', type_url: 'open-artifacts://type/page', title: 'Lighthouse', capabilities: { media: true }, open: 'never' });
    assert.equal(made.error, undefined, JSON.stringify(made.error));
    await call('Artifact', { action: 'publish', url: made.url, files: { 'index.html': fs.readFileSync(PAGE_FILE, 'utf8') } });
    const record = ctx.daemon.store.require(made.url);
    ctx.page = { ...made, id: record.id, root: record.root, view: `${ctx.daemon.origin}/a/${record.id}` };
  });

  after(async () => {
    await ctx.browser?.close();
    await ctx.daemon?.close();
    ctx.files?.close();
    for (const [name, value] of Object.entries(ctx.restore)) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
    removeTmp();
  });

  it('(a) the connectors and their tools are listed; a binding whose mapping does not fit is refused', T, async () => {
    const listed = await api(ctx.state, 'media.tools', {});
    const studio = listed.servers.find((s) => s.server === 'studio');
    assert.equal(studio?.kind, 'connector');
    assert.equal(studio?.available, true);
    assert.deepEqual(studio.tools.map((t) => t.name), ['say_file', 'say_block', 'say_outside', 'draw_url', 'list_voices', 'compose', 'effect', 'film_start', 'film_status', 'secret']);
    assert.ok(listed.presets.some((p) => p.name === 'elevenlabs-speech'));
    const unmapped = await api(ctx.state, 'media.set', { name: 'bad', source: { kinds: ['image'], tool: { server: 'studio', name: 'say_file' }, map: speechMap({}) } });
    assert.equal(unmapped.code, 'invalid_argument', JSON.stringify(unmapped));
    assert.match(String(unmapped.message), /nothing of image/, JSON.stringify(unmapped));
    const otherTool = await api(ctx.state, 'media.set', { name: 'bad', source: { kinds: ['speech'], tool: { server: 'studio', name: 'say_file' }, preset: 'elevenlabs-speech' } });
    assert.equal(otherTool.code, 'invalid_argument', JSON.stringify(otherTool));
    assert.match(String(otherTool.message), /for a tool named text_to_speech/, JSON.stringify(otherTool));
    assert.equal((await api(ctx.state, 'media.list')).sources.some((s) => s.name === 'bad'), false);
  });

  it('(b) the agent speaks through the bound tool: stored as an upload, only the bound tools called, no words in logs or usage', T, async () => {
    const source = { kinds: ['speech'], label: 'Studio voice', tool: { server: 'studio', name: 'say_file' }, map: speechMap({ output_directory: '{outDir}', voice_id: '{voice}' }, { voices: { tool: 'list_voices', items: ['json[*]'], id: 'id', name: 'name' } }), speech: { voice: 'studio-calm' } };
    const saved = await api(ctx.state, 'media.set', { name: 'studio-voice', source, makeDefault: ['speech'] });
    const view = saved.sources.find((s) => s.name === 'studio-voice');
    assert.deepEqual(view.tool, { server: 'studio', name: 'say_file' });
    assert.equal(view.available, true);
    // What the agent is told: the source's name and what it can do.
    const offers = await media();
    assert.equal(offers.media?.speech?.name, 'studio-voice', JSON.stringify(offers));
    assert.deepEqual(offers.media.speech.speech?.voices?.map((v) => v.id), ['studio-calm', 'studio-bright']);
    assert.equal(offers.media.speech.speech?.timestamps, false);
    const spoken = await media({ kind: 'speech', lines: [{ text: WORDS }, { text: 'Then the lamp turns.' }] });
    assert.equal(spoken.error, undefined, JSON.stringify(spoken));
    assert.equal(spoken.clips.length, 2);
    for (const clip of spoken.clips) {
      const id = clip.ref.match(/^\/_blob\/([0-9a-f]{32})$/)?.[1];
      assert.ok(id, JSON.stringify(clip));
      assert.equal(clip.dur, 1);
      assert.ok(blobOf(id), "the clip is one of the artifact's uploads");
    }
    const provenance = JSON.parse(fs.readFileSync(path.join(ctx.page.root, '_blobs', 'media-provenance.json'), 'utf8'));
    assert.ok(JSON.stringify(provenance).includes('studio-voice'), 'its provenance names the source');
    const tools = new Set(studioCalls().map((c) => c.tool));
    assert.deepEqual([...tools].sort(), ['list_voices', 'say_file']);
    assert.deepEqual(studioCalls().find((c) => c.tool === 'say_file').args, ['output_directory', 'text', 'voice_id']);
    await until(() => ctx.used.some((e) => e.artifactId === ctx.page.id && e.server === 'studio' && e.tool === 'say_file'), 5000, 'the call counted as the artifact\'s connector call');
    const usageDir = path.join(ctx.home, 'usage');
    const usage = await until(() => {
      const text = fs.existsSync(usageDir) ? fs.readdirSync(usageDir).map((name) => fs.readFileSync(path.join(usageDir, name), 'utf8')).join('\n') : '';
      return text.includes('"provider":"studio-voice"') ? text : null;
    }, 10000, 'the usage record');
    for (const leak of ['keeper', 'output_directory', 'studio-calls']) {
      assert.equal(usage.includes(leak), false, `no ${leak} in the usage records`);
      assert.equal(ctx.logs.some((line) => line.includes(leak)), false, `no ${leak} in the log`);
    }
  });

  it('(c) a file from a result block, and a picture from an https address', T, async () => {
    await api(ctx.state, 'media.set', { name: 'studio-block', source: { kinds: ['speech'], tool: { server: 'studio', name: 'say_block' }, map: speechMap({}) } });
    await useSpeech('studio-block');
    const spoken = await media({ kind: 'speech', lines: [{ text: 'From a block.' }] });
    assert.equal(spoken.error, undefined, JSON.stringify(spoken));
    assert.equal(spoken.clips[0].mime, 'audio/wav');
    await api(ctx.state, 'media.set', { name: 'studio-pictures', source: { kinds: ['image'], tool: { server: 'studio', name: 'draw_url' }, map: { image: { args: { prompt: '{prompt}' }, result: { from: ['url'] } } } }, makeDefault: ['image'] });
    const drawn = await media({ kind: 'image', prompt: 'A dot' });
    assert.equal(drawn.error, undefined, JSON.stringify(drawn));
    const id = drawn.images[0].ref.match(/^\/_blob\/([0-9a-f]{32})$/)?.[1];
    assert.deepEqual(fs.readFileSync(blobOf(id)), PNG);
    assert.equal(drawn.images[0].w, 1);
  });

  it('(d) a path outside the folder made for the call is refused, and nothing is stored', T, async () => {
    await api(ctx.state, 'media.set', { name: 'studio-outside', source: { kinds: ['speech'], tool: { server: 'studio', name: 'say_outside' }, map: speechMap({}, { result: { from: ['dir'], paths: ['structuredContent.path'] } }) } });
    await useSpeech('studio-outside');
    const before = blobsOf().length;
    const refused = await media({ kind: 'speech', lines: [{ text: 'Not from here.' }] });
    assert.equal(refused.error?.code, 'upstream_error', JSON.stringify(refused));
    assert.match(refused.error.message, /outside the folder/);
    assert.ok(fs.existsSync(path.join(ctx.outside, 'elsewhere.wav')), 'the tool did write it');
    assert.equal(blobsOf().length, before, 'nothing was stored');
  });

  it('(e) a lent tool with no app connected: unavailable with the reason, told to the agent, and a call says it', T, async () => {
    await api(ctx.state, 'media.set', { name: 'app-voice', source: { kinds: ['speech'], tool: { server: 'host:studio-app', name: 'say_block' }, map: speechMap({}) } });
    const listed = await useSpeech('app-voice');
    const view = listed.sources.find((s) => s.name === 'app-voice');
    assert.equal(view.available, false);
    assert.match(view.reason, /No connected agent app lends the MCP server studio-app/);
    const offers = await media();
    assert.equal(offers.media.speech?.name, 'app-voice');
    assert.equal(offers.media.speech?.available, false);
    assert.match(offers.media.speech?.reason ?? '', /No connected agent app lends/);
    const refused = await media({ kind: 'speech', lines: [{ text: 'Hello?' }] });
    assert.equal(refused.error?.code, 'upstream_error', JSON.stringify(refused));
    assert.match(refused.error.message, /No connected agent app lends the MCP server studio-app/);
    await useSpeech('studio-voice');
  });

  it('(g) music, sound effects and a video from bound tools: told, made, the video waited for as a task, stored', T, async () => {
    const music = { kinds: ['music'], label: 'Studio music', tool: { server: 'studio', name: 'compose' }, map: { music: { args: { prompt: '{prompt}', length_ms: '{ms}', instrumental: '{instrumental}', output_directory: '{outDir}' }, caps: { instrumental: true, seconds: { min: 1, max: 30 } }, perCall: 1 } } };
    const sfx = { kinds: ['sfx'], label: 'Studio sounds', tool: { server: 'studio', name: 'effect' }, map: { sfx: { args: { prompt: '{prompt}', seconds: '{seconds}' }, result: { from: ['content'] }, caps: { seconds: { min: 0.5, max: 5 } }, perCall: 1 } } };
    const film = {
      kinds: ['video'],
      label: 'Studio film',
      tool: { server: 'studio', name: 'film_start' },
      map: {
        video: {
          args: { prompt: '{prompt}', start: '{firstFrame}', seconds: { $from: 'seconds', nearest: [2, 4] }, output_directory: '{outDir}' },
          caps: { firstFrame: true, seconds: { min: 2, max: 4 } },
          wait: { tool: 'film_status', args: { job: '{task}', output_directory: '{outDir}' }, task: { places: ['structuredContent.job'] }, pending: { places: ['structuredContent.state'], values: ['running'] }, every: 5 },
        },
      },
    };
    await api(ctx.state, 'media.set', { name: 'studio-music', source: music, makeDefault: ['music'] });
    await api(ctx.state, 'media.set', { name: 'studio-sounds', source: sfx, makeDefault: ['sfx'] });
    const listed = await api(ctx.state, 'media.set', { name: 'studio-film', source: film, makeDefault: ['video'] });
    for (const name of ['studio-music', 'studio-sounds', 'studio-film']) assert.equal(listed.sources.find((s) => s.name === name)?.available, true, name);

    // What the agent is told: each kind from its tool, as from any source.
    const read = await call('Artifact', { action: 'read', type_url: 'open-artifacts://type/page' });
    const lines = statusLines(read);
    const line = (kind) => lines.find((l) => l.startsWith(`- ${kind}:`)) ?? '';
    assert.deepEqual(['music', 'sfx', 'video'].map(line), [
      '- music: Studio music. Up to 4 clips a call; 1–30 s; can be instrumental only.',
      '- sfx: Studio sounds. Up to 4 a call; 0.5–5 s.',
      // A sound track is promised only when the mapping says so.
      '- video: Studio film. Takes minutes (answered as a task); 2–4 s; starts on a picture you give; no sound.',
    ], lines.join('\n'));
    const offers = await media();
    assert.deepEqual([offers.media.music?.name, offers.media.sfx?.name, offers.media.video?.name], ['studio-music', 'studio-sounds', 'studio-film']);
    assert.equal(offers.media.video.video?.firstFrame, true);
    assert.equal(offers.media.video.video?.audio, false);

    // Music: written in the folder made for its call, measured from its own bytes, kept as an upload.
    const theme = await media({ kind: 'music', prompt: 'A calm harbour theme', seconds: 2, instrumental: true });
    assert.equal(theme.error, undefined, JSON.stringify(theme));
    assert.deepEqual(theme.clips.map((c) => [c.n, c.dur, c.mime]), [[1, 2, 'audio/wav']]);
    assert.ok(blobOf(theme.clips[0].ref.slice('/_blob/'.length)), "the music is one of the artifact's uploads");
    // A sound effect from a result block; 9 seconds is more than the tool takes, so it gets its longest.
    const gull = await media({ kind: 'sfx', prompt: 'A gull cries over the water', seconds: 9 });
    assert.equal(gull.error, undefined, JSON.stringify(gull));
    assert.deepEqual(gull.clips.map((c) => [c.n, c.dur]), [[1, 5]]);

    // A video that starts on a picture of the page: answered as a task, its job asked after, then kept with the page.
    const still = await media({ kind: 'image', prompt: 'The lamp room at dusk' });
    assert.equal(still.error, undefined, JSON.stringify(still));
    const started = Date.now();
    const shot = await media({ kind: 'video', prompt: 'The lamp turns slowly', seconds: 3.5, firstFrame: still.images[0].ref });
    assert.equal(shot.pending, true, JSON.stringify(shot));
    assert.ok(shot.task, JSON.stringify(shot));
    assert.ok(Date.now() - started < 4500, `answered after ${Date.now() - started} ms`);
    const ended = await until(() => ctx.tasks.find((t) => t.task === shot.task), 60000, 'the video task to end');
    assert.equal(ended.error, undefined, JSON.stringify(ended.error));
    assert.ok(Date.now() - started >= 10000, 'asked after twice, 5 s apart at least');
    const clip = ended.result.videos[0];
    assert.deepEqual([clip.w, clip.h, clip.dur, clip.audio, clip.mime], [64, 36, 4, false, 'video/mp4'], JSON.stringify(clip));
    assert.match(clip.ref, /^\/_blob\/[0-9a-f]{32}$/);
    assert.ok(blobOf(clip.ref.slice('/_blob/'.length)), "the clip is one of the artifact's uploads");
    const provenance = JSON.parse(fs.readFileSync(path.join(ctx.page.root, '_blobs', 'media-provenance.json'), 'utf8'));
    const made = provenance.files[clip.ref];
    assert.equal(made?.kind, 'video', JSON.stringify(provenance).slice(0, 600));
    assert.equal(made.source, 'Studio film');
    assert.equal(made.request.firstFrame, still.images[0].ref, 'the picture it started on is kept whole');
    assert.equal(made.request.prompt, 'The lamp turns slowly');
    assert.equal(provenance.files[theme.clips[0].ref]?.kind, 'music');

    // Only the bound tools, and the one tool the video's mapping asks after; the video's arguments by name only.
    const calls = studioCalls();
    const film_ = calls.filter((c) => c.tool === 'film_start' || c.tool === 'film_status');
    assert.deepEqual(film_.map((c) => c.tool), ['film_start', 'film_status', 'film_status']);
    assert.deepEqual(film_[0].args, ['output_directory', 'prompt', 'seconds', 'start']);
    assert.deepEqual(film_[1].args, ['job', 'output_directory']);
    assert.equal(calls.some((c) => c.tool === 'secret'), false);
    await until(() => ctx.used.some((e) => e.artifactId === ctx.page.id && e.tool === 'film_status'), 5000, "the questions counted as the artifact's connector calls");
    const usageDir = path.join(ctx.home, 'usage');
    const usage = await until(() => {
      const text = fs.existsSync(usageDir) ? fs.readdirSync(usageDir).map((name) => fs.readFileSync(path.join(usageDir, name), 'utf8')).join('\n') : '';
      return text.includes('"provider":"studio-film"') ? text : null;
    }, 10000, 'the video usage record');
    const records = usage.trim().split('\n').filter(Boolean).map((l) => JSON.parse(l));
    assert.deepEqual(records.filter((r) => r.kind === 'video').map((r) => [r.provider, r.code, r.units]), [['studio-film', 'ok', { seconds: 4, pixels: 64 * 36 }]]);
    for (const leak of ['harbour', 'gull', 'lamp turns', 'output_directory', 'job-', 'open-artifacts-media-']) {
      assert.equal(usage.includes(leak), false, `no ${leak} in the usage records`);
      assert.equal(ctx.logs.some((l) => l.includes(leak)), false, `no ${leak} in the log`);
    }
  });

  it('(h) what a request must have and the source cannot do is refused before any tool is called', T, async () => {
    const before = studioCalls().length;
    const loop = await media({ kind: 'sfx', prompt: 'Rain on the roof', loop: true });
    assert.equal(loop.error?.code, 'unsupported', JSON.stringify(loop));
    assert.match(loop.error.message, /seamless loops/);
    const sound = await media({ kind: 'video', prompt: 'Waves', audio: true });
    assert.equal(sound.error?.code, 'unsupported', JSON.stringify(sound));
    assert.match(sound.error.message, /without sound/);
    assert.equal(studioCalls().length, before, 'no tool was called');
  });

  describe('a page', { skip: skipBrowser() }, () => {
    const STILL = "!document.querySelector('[data-starting-style], [data-ending-style]') && document.getAnimations().every(a => a.playState !== 'running')";
    const inPage = async (page, expression) => (await page.evaluateAll(`(${IN_PAGE}) ? (${expression}) : undefined`).catch(() => [])).find((v) => v !== undefined);
    async function pointOf(page, selector) {
      const rects = await page.evaluateAll(`(() => {
        if (${IN_PAGE}) { const r = document.querySelector(${JSON.stringify(selector)})?.getBoundingClientRect(); return r && { page: [r.x + r.width / 2, r.y + r.height / 2] }; }
        const f = document.querySelector('iframe'); if (!f) return undefined;
        const r = f.getBoundingClientRect(); return { frame: [r.x + f.clientLeft, r.y + f.clientTop] };
      })()`);
      const inner = rects.find((r) => r?.page)?.page;
      assert.ok(inner, `no ${selector} in the page`);
      return rects.filter((r) => r?.frame).reduce(([x, y], f) => [x + f.frame[0], y + f.frame[1]], inner);
    }

    it("(f) a page's picture from the bound tool asks in the Shell first, then is stored and loads", T, async () => {
      const drawn = studioCalls().filter((c) => c.tool === 'draw_url').length;
      ctx.browser = await launch({ width: 1280, height: 800 });
      const page = await ctx.browser.load(ctx.page.view, { ready: `(${IN_PAGE}) && document.getElementById('status')?.dataset.ready === '1'`, ignore: [/favicon\.ico/] });
      await page.colorScheme('light');
      const limits = await inPage(page, 'window.limits');
      assert.equal(limits?.image?.name, 'studio-pictures', JSON.stringify(limits));
      await page.cdp('Page.bringToFront', {});
      await page.click(...(await pointOf(page, '#picture')));
      await until(async () => ((await inPage(page, 'window.runs.length')) ?? 0) >= 1, 5000, 'the page to start a run');
      assert.ok(await page.waitFor(`window === window.top && document.querySelector('[data-grant-media]') && ${STILL}`, 20000), 'the consent dialog opens');
      assert.equal(ctx.grantAsks.filter((a) => a.artifactId === ctx.page.id).length, 1);
      assert.equal(studioCalls().filter((c) => c.tool === 'draw_url').length, drawn, 'the tool waits for the person: nothing more is drawn yet');
      await clickOn(page, "document.querySelector('[data-grant-allow]')", 'Allow this page');
      assert.ok(await page.waitFor("window === window.top && !document.querySelector('[role=dialog]')", 10000), 'the consent dialog closes');
      const run = await until(async () => {
        const value = await inPage(page, 'JSON.parse(JSON.stringify(window.runs[0] ?? null))');
        return value?.ended ? value : null;
      }, 30000, 'the run to end');
      assert.equal(run.error, undefined, JSON.stringify(run.error));
      assert.match(run.result.images[0].ref, /^\/_blob\/[0-9a-f]{32}$/);
      assert.deepEqual(run.loaded, { w: 1, h: 1 }, 'the picture loads in the page');
      assert.equal(run.provenance?.by, 'page');
      assert.equal(run.provenance?.name, 'studio-pictures');
      assert.equal(studioCalls().filter((c) => c.tool === 'draw_url').length, drawn + 1);
      assert.equal(studioCalls().some((c) => c.tool === 'secret'), false, 'a tool outside the bindings is never called');
    });
  });
});
