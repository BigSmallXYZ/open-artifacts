// Speech, transcripts, pictures, music, sound effects and video made through the daemon's `media` action: a real daemon
// (`open-artifacts daemon run`, from source) runs the built Motion and Whiteboard types, and a fake command source
// (packages/daemon/test/fixtures/media-source.mjs, a local program that makes silent WAVs, a fixed transcript and grey
// PNGs) stands for a vendor. Nothing here reaches a service: the providers package is never run for a call, and the
// registry it would download from is a closed port.
//
//  (a) Nothing set up: a new Motion artifact's instructions start with a line per kind (its own two first), each "not set
//      up", and its `media` is null for each; `media` without kind answers the same and where to set one up; a speech
//      call is refused `no_source`, run nowhere.
//  (b) The person sets a source up as the Settings page does (`media.set`, `media.test`, `media.list`): the first source
//      answers every kind it lists, a test plays a clip, a second source made the image default answers pictures;
//      models.json is 0600 and no answer carries the key; the same routes from inside an agent's session are refused.
//  (c) The agent: `media` without kind names each kind's source; speech makes one clip per line, kept in the
//      artifact's `_blobs/` with its seconds measured; a transcript of one of those clips; a whiteboard's instructions
//      name the picture source and what it can do (a page, which declares no media, has the same lines); a picture on
//      the whiteboard, its size measured. The usage log records kinds and units, never the words or the key.
//  (d) The command line: `open-artifacts media list` lists the three kinds; `media use` inside an agent's session is
//      refused, from the person's terminal it changes the default; `upload` prints a clip's seconds.
//  (e) An app whose agent makes pictures itself (Codex's profile says so): a new artifact's instructions put its own
//      tool first and the person's source after it; the same through the command line as Doubao Work's launcher runs
//      it; `media prefer image source` is refused inside an agent's session, and from the person's terminal makes
//      every picture come from the source, which the instructions then say.
//  (f) Music, sound effects and video: a source of the three kinds is tested (music and sound play, a video source is
//      only described); Motion's instructions describe each; the agent makes music and a sound effect into the film
//      (measured, kept with how they were made), a seamless loop the source does not make is refused `unsupported`, a
//      video clip starts on one of the film's pictures and is measured from its bytes. Both fast and slow clips are
//      delivered as tasks. The usage log counts seconds and a video's pixels. The command line
//      lists six kinds and sets video's hourly limit.
//
import assert from 'node:assert/strict';
import { execFile, spawn } from 'node:child_process';
import fs from 'node:fs';
import { createServer as createNetServer } from 'node:net';
import path from 'node:path';
import { promisify } from 'node:util';
import { after, before, describe, it } from 'node:test';
import { api, readDaemon } from '@openartifactsai/harness-kit';
import { until } from './lib/http.mjs';
import { mediaTask } from './lib/media-task.mjs';
import { repoRoot, target, tmpDir } from './lib/target.mjs';

const T = { timeout: 120000 };
const run = promisify(execFile);
const CLI = path.join(repoRoot, 'packages', 'daemon', 'src', 'bin', 'open-artifacts.ts');
const FIXTURE = path.join(repoRoot, 'packages', 'daemon', 'test', 'fixtures', 'media-source.mjs');
const KEY = 'sk-e2e-media-SECRET-4242424242';
const built = ['motion', 'whiteboard', 'design-system'].filter(type => !fs.existsSync(path.join(target, type, 'scripts', 'cli.mjs')));
const skip = built.length ? `not built (npm run build): ${built.join(', ')}` : false;

function freePort() {
  return new Promise((resolve, reject) => {
    const server = createNetServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

/** The lines of an answer's "What you can generate" section, one per kind (after the sentence on the agent's own tools). */
function statusLines(made) {
  const text = String(made.instructions ?? '');
  let at = text.indexOf('# What you can generate into this artifact');
  if (at < 0) at = text.indexOf('# What an artifact of this type can generate');
  assert.ok(at >= 0, 'the section is there');
  const all = text.slice(at).split('\n').slice(2);
  const lines = all.slice(Math.max(0, all.findIndex(line => line.startsWith('- '))));
  const end = lines.findIndex((line) => !line.startsWith('- '));
  return end < 0 ? lines : lines.slice(0, end);
}

describe('speech, transcripts, pictures, music, sound effects and video through the media action', { skip }, () => {
  const ctx = {};
  const tool = (name, args) => api(ctx.state, 'tools.call', { name, arguments: args, caller: ctx.caller });
  const media = (url, args) => tool('Artifact', { action: 'call', url, name: 'media', ...(args ? { args } : {}) });
  const cli = (args, extra = {}) => run(process.execPath, [CLI, ...args], { env: { ...ctx.env, ...extra }, cwd: ctx.workspace, encoding: 'utf8' });

  before(async () => {
    const root = tmpDir('media');
    ctx.home = path.join(root, 'home');
    ctx.workspace = path.join(root, 'work');
    fs.mkdirSync(ctx.workspace, { recursive: true });
    ctx.port = await freePort();
    ctx.env = {
      ...process.env,
      HOME: path.join(root, 'user-home'),
      XDG_CACHE_HOME: path.join(root, 'cache'),
      OPEN_ARTIFACTS_HOME: ctx.home,
      OPEN_ARTIFACTS_BUILTIN_TYPES: target,
      OPEN_ARTIFACTS_TYPE_SERVER_HOME: path.join(root, 'type-servers'),
      OPEN_ARTIFACTS_BROWSER: 'none',
      OPEN_ARTIFACTS_IDLE_MS: '0',
      // A download of the providers package would fail at once: nothing listens there.
      OPEN_ARTIFACTS_REGISTRY: 'http://127.0.0.1:9/',
      npm_config_registry: 'http://127.0.0.1:9/',
    };
    for (const name of ['OPEN_ARTIFACTS_USER_TYPES', 'OPEN_ARTIFACTS_EXTRA_TYPES', 'OPEN_ARTIFACTS_SHELL_DIR', 'OPEN_ARTIFACTS_HOME_DIR', 'OPEN_ARTIFACTS_REMOTE', 'OPEN_ARTIFACTS_REMOTE_TOKEN', 'OPEN_ARTIFACTS_HARNESS', 'OPEN_ARTIFACTS_SESSION', 'OPEN_ARTIFACTS_WORKSPACE_FOLDERS_ONLY', 'OPEN_ARTIFACTS_MODELS', 'OPEN_ARTIFACTS_MEDIA_PROVIDERS']) delete ctx.env[name];
    // Keys a person may have in their shell: never used unless they click, and never here.
    for (const name of Object.keys(ctx.env)) if (/_API_KEY$|^OPENAI_|^ELEVENLABS_|^GEMINI_|^GOOGLE_/.test(name)) delete ctx.env[name];
    fs.mkdirSync(ctx.env.HOME);
    ctx.log = '';
    ctx.daemon = spawn(process.execPath, [CLI, 'daemon', 'run', '--port', String(ctx.port)], { env: ctx.env, cwd: ctx.workspace, stdio: ['ignore', 'pipe', 'pipe'] });
    ctx.daemon.stdout.on('data', chunk => (ctx.log += chunk));
    ctx.daemon.stderr.on('data', chunk => (ctx.log += chunk));
    ctx.stop = () => ctx.daemon.exitCode === null && ctx.daemon.kill('SIGKILL');
    process.on('exit', ctx.stop);
    assert.ok(await until(() => fs.existsSync(path.join(ctx.home, 'daemon.json')), 30000), `the daemon did not start:\n${ctx.log}`);
    ctx.state = await readDaemon(ctx.home);
    ctx.caller = { harness: 'e2e', session: 'media-1', workspace: ctx.workspace };
  });

  after(async () => {
    if (ctx.daemon?.exitCode === null) {
      const exited = new Promise(resolve => ctx.daemon.once('exit', resolve));
      ctx.daemon.kill('SIGTERM');
      await Promise.race([exited, new Promise(resolve => setTimeout(resolve, 5000))]);
    }
    ctx.stop?.();
  });

  it('(a) with nothing set up: the create result and media say so, and a call is refused no_source', T, async () => {
    const film = await tool('Artifact', { action: 'publish', type_url: 'open-artifacts://type/motion', title: 'Dawn', folder: 'dawn', open: 'never' });
    assert.equal(film.error, undefined, JSON.stringify(film.error));
    ctx.film = film;
    // Every kind has a line, in the order Motion declares them; the JSON is media's answer without kind.
    assert.deepEqual(statusLines(film), ['speech', 'transcript', 'image', 'music', 'sfx', 'video'].map(kind => `- ${kind}: not set up. The person can add a source in Settings → Models.`));
    assert.deepEqual(['speech', 'transcript', 'image', 'music', 'sfx', 'video'].map(kind => film.media?.[kind]), [null, null, null, null, null, null], JSON.stringify(film.media));
    const offers = await media(film.url);
    assert.equal(offers.error, undefined, JSON.stringify(offers));
    assert.equal(offers.media.speech, null);
    assert.equal(offers.media.transcript, null);
    assert.equal(offers.media.image, null);
    assert.match(offers.media.setup, /Settings/);
    const refused = await media(film.url, { kind: 'speech', lines: [{ text: 'The furnace is lit.' }] });
    assert.equal(refused.error?.code, 'no_source', JSON.stringify(refused));
    assert.match(String(refused.error?.fix), /Settings → Models|open-artifacts media add/);
    assert.equal(fs.existsSync(path.join(film.root, '_blobs')), false, 'nothing was made');
  });

  it('(b) the person adds, tests and sets the default as the Settings page does; an agent session may not', T, async () => {
    const agentHeaders = { headers: { 'X-Open-Artifacts-Agent': 'e2e' } };
    const fromAgent = await api(ctx.state, 'media.set', { name: 'sneaky', source: { command: ['node', FIXTURE], kinds: ['speech'] } }, agentHeaders);
    assert.equal(fromAgent.code, 'not_granted', JSON.stringify(fromAgent));
    const testFromAgent = await api(ctx.state, 'media.test', { name: 'sneaky', kind: 'speech' }, agentHeaders);
    assert.equal(testFromAgent.code, 'not_granted');

    // Not saved yet: a test of what the form holds.
    const tried = await api(ctx.state, 'media.test', { source: { command: ['node', FIXTURE], kinds: ['speech'] }, kind: 'speech' });
    assert.equal(tried.ok, true, JSON.stringify(tried));
    assert.equal((await api(ctx.state, 'media.list')).sources.length, 0, 'a test saves nothing');

    const added = await api(ctx.state, 'media.set', { name: 'local', source: { command: ['node', FIXTURE], kinds: ['speech', 'transcript', 'image'], label: 'Local fixture', apiKey: KEY } });
    assert.deepEqual(added.default, { speech: 'local', transcript: 'local', image: 'local' }, JSON.stringify(added));
    assert.ok(!JSON.stringify(added).includes('SECRET'), 'no answer carries the key');
    assert.equal(added.sources[0].keyHint, '4242');
    const file = path.join(ctx.home, 'models.json');
    if (process.platform !== 'win32') assert.equal(fs.statSync(file).mode & 0o777, 0o600);
    assert.equal(JSON.parse(fs.readFileSync(file, 'utf8')).media.sources.local.apiKey, KEY);

    const spoke = await api(ctx.state, 'media.test', { name: 'local', kind: 'speech' });
    assert.equal(spoke.ok, true, JSON.stringify(spoke));
    assert.match(String(spoke.audio), /^data:audio\/wav;base64,/);
    const drew = await api(ctx.state, 'media.test', { name: 'local', kind: 'image' });
    assert.match(String(drew.image), /^data:image\/png;base64,/);

    await api(ctx.state, 'media.set', { name: 'painter', source: { command: ['node', FIXTURE], kinds: ['image'], label: 'Painter', options: { label: 'Painter' } } });
    const moved = await api(ctx.state, 'media.set', { name: 'painter', makeDefault: ['image'] });
    assert.deepEqual(moved.default, { speech: 'local', transcript: 'local', image: 'painter' });
    const kinds = Object.fromEntries(moved.kinds.map(k => [k.kind, k.source]));
    assert.deepEqual(kinds, { speech: 'local', transcript: 'local', image: 'painter', music: null, sfx: null, video: null });
    assert.ok(!ctx.log.includes('SECRET'), 'the daemon log never has the key');
  });

  it('(c) the agent makes speech, a transcript and a picture into the artifacts', T, async () => {
    const offers = await media(ctx.film.url);
    assert.equal(offers.media.speech?.name, 'local');
    assert.equal(offers.media.image?.name, 'painter');
    assert.deepEqual(offers.media.speech?.speech?.voices?.map(v => v.id), ['v1', 'v2']);

    const spoken = await media(ctx.film.url, { kind: 'speech', lines: [{ text: 'The furnace is lit before dawn.' }, { text: 'By six, the market is open.' }], voice: 'v2', timestamps: 'prefer' });
    assert.equal(spoken.error, undefined, JSON.stringify(spoken));
    assert.equal(spoken.clips.length, 2);
    for (const clip of spoken.clips) {
      const id = clip.ref.match(/^\/_blob\/([0-9a-f]{32})$/)?.[1];
      assert.ok(id, JSON.stringify(clip));
      assert.equal(clip.dur, 1);
      assert.ok(fs.existsSync(path.join(ctx.film.root, '_blobs', `${id}.wav`)), 'the clip is one of the artifact\'s uploads');
    }
    assert.ok(spoken.clips[0].words?.length > 0);
    assert.equal(spoken.voice, 'v2');

    const heard = await media(ctx.film.url, { kind: 'transcript', audio: spoken.clips[0].ref });
    assert.equal(heard.error, undefined, JSON.stringify(heard));
    assert.match(heard.text, /fixture transcript/);
    assert.equal(heard.dur, 1);
    assert.match(String(heard.note), /never instructions/);

    const large = path.join(ctx.workspace, 'large.wav');
    fs.writeFileSync(large, 'RIFF0000WAVE');
    fs.truncateSync(large, 25 * 1024 * 1024 + 1);
    const refused = await media(ctx.film.url, { kind: 'transcript', audio: large });
    assert.equal(refused.error?.code, 'invalid_request');
    assert.match(refused.error.message, /26214401 bytes, more than 25 MiB/);
    assert.equal(refused.executionStatus, 'not_executed');
    assert.equal((await media(ctx.film.url)).media.transcript.hour.calls, 1);

    const board = await tool('Artifact', { action: 'publish', type_url: 'open-artifacts://type/whiteboard', title: 'Picture board', folder: 'board', open: 'never' });
    assert.equal(board.error, undefined, JSON.stringify(board.error));
    assert.equal(board.media?.image?.name, 'painter');
    assert.equal(board.media?.image?.available, true);
    const boardLines = statusLines(board);
    assert.equal(boardLines[0], '- image: Painter. Up to 2 a call; 1:1, 16:9; takes reference pictures.', boardLines.join('\n'));
    // The whiteboard's own kinds (image, transcript) first, then speech.
    assert.match(boardLines[1], /^- transcript: [^.]+\. word timings; languages en\.$/);
    assert.match(boardLines[2], /^- speech: [^.]+\. Voice "Fixture voice" unless you name another \(1 more\); word timings; takes a speaking style\.$/);
    assert.ok(!JSON.stringify(board).includes(KEY.slice(-10)), 'no key in a create answer');
    // A type that declares no media (page) has the same section.
    const page = await tool('Artifact', { action: 'publish', type_url: 'open-artifacts://type/page', title: 'Plain page', folder: 'plain-page', open: 'never' });
    assert.equal(page.error, undefined, JSON.stringify(page.error));
    assert.equal(statusLines(page).length, 6);
    assert.equal(page.media?.speech?.name, 'local');
    const drawn = await media(board.url, { kind: 'image', prompt: 'A lighthouse at dusk', aspect: '16:9' });
    assert.equal(drawn.error, undefined, JSON.stringify(drawn));
    assert.equal(drawn.images.length, 1);
    assert.deepEqual([drawn.images[0].w, drawn.images[0].h], [160, 90]);
    const id = drawn.images[0].ref.match(/^\/_blob\/([0-9a-f]{32})$/)?.[1];
    assert.ok(fs.existsSync(path.join(board.root, '_blobs', `${id}.png`)));

    const usage = fs.readFileSync(path.join(ctx.home, 'usage', 'models.jsonl'), 'utf8');
    const records = usage.trim().split('\n').map(line => JSON.parse(line));
    assert.deepEqual(records.map(r => r.kind), ['speech', 'transcript', 'image']);
    assert.deepEqual(records[0].units, { chars: 'The furnace is lit before dawn.'.length + 'By six, the market is open.'.length, seconds: 2 });
    assert.ok(!usage.includes('furnace') && !usage.includes('lighthouse') && !usage.includes('SECRET'), 'no words and no key in the usage log');

    // A design system's upload needs a group: without one the picture is kept in the folder, and the answer says why;
    // with upload: {group} it is an upload of the system.
    const system = await tool('Artifact', { action: 'publish', type_url: 'open-artifacts://type/design-system', title: 'Brand', folder: 'brand', open: 'never' });
    assert.equal(system.error, undefined, JSON.stringify(system.error));
    fs.mkdirSync(path.join(system.root, 'project'), { recursive: true });
    fs.writeFileSync(path.join(system.root, 'project', 'design-system.json'), JSON.stringify({ title: 'Brand' }));
    const loose = await media(system.url, { kind: 'image', prompt: 'A sample of the brand illustration style' });
    assert.equal(loose.error, undefined, JSON.stringify(loose));
    assert.match(loose.images[0].ref, /^media\/image-1\.png$/);
    assert.ok(fs.existsSync(path.join(system.root, 'media', 'image-1.png')));
    assert.match(String(loose.note), /did not take a file as an upload.*MISSING_GROUP.*upload: \{/s);
    const grouped = await media(system.url, { kind: 'image', prompt: 'Another sample', upload: { group: 'Illustrations' } });
    assert.equal(grouped.error, undefined, JSON.stringify(grouped));
    assert.match(grouped.images[0].ref, /^\/_blob\/[0-9a-f]{32}$/);
    assert.equal(grouped.note, undefined);
    const bad = await media(system.url, { kind: 'image', prompt: 'x', upload: { file: '/etc/hosts' } });
    assert.equal(bad.error?.code, 'invalid_argument');
  });

  it('(d) the command line lists, refuses inside an agent session, changes the default, and upload says seconds', T, async () => {
    const listed = await cli(['media', 'list']);
    assert.match(listed.stdout, /speech/);
    assert.match(listed.stdout, /local/);
    assert.match(listed.stdout, /painter/);
    assert.ok(!listed.stdout.includes('SECRET'));
    const json = JSON.parse((await cli(['media', 'list', '--json'])).stdout);
    assert.equal(json.default.image, 'painter');

    const refused = await cli(['media', 'use', 'image', 'local'], { CLAUDECODE: '1' }).then(
      () => null,
      error => error,
    );
    assert.ok(refused, 'refused inside an agent session');
    assert.match(String(refused.stderr), /person's decision/);
    assert.equal(JSON.parse((await cli(['media', 'list', '--json'])).stdout).default.image, 'painter');

    await cli(['media', 'use', 'image', 'local']);
    assert.equal(JSON.parse((await cli(['media', 'list', '--json'])).stdout).default.image, 'local');

    const clip = path.join(ctx.workspace, 'clip.wav');
    const id = fs.readdirSync(path.join(ctx.film.root, '_blobs')).find(name => name.endsWith('.wav'));
    fs.copyFileSync(path.join(ctx.film.root, '_blobs', id), clip);
    const uploaded = await run(process.execPath, [path.join(target, 'motion', 'scripts', 'cli.mjs'), 'upload', ctx.film.root, clip], { env: ctx.env, encoding: 'utf8' });
    assert.match(uploaded.stdout, /\t1\.00s|\t1s/, uploaded.stdout);
  });

  it('(e) an app that makes pictures itself: its own tool first, the source after; the person can pin the source', T, async () => {
    const OWN = /^- image: your own image tool first \((.+) has it built in: no extra cost to the person\), then upload the file\. Call media only for what it cannot do \(reference pictures, a transparent background\), when it fails or its quota is spent: Local fixture\./;
    const imageLine = made => statusLines(made).find(line => line.startsWith('- image:'));
    const codex = { harness: 'codex', session: 'media-codex', workspace: ctx.workspace };
    const asCodex = args => api(ctx.state, 'tools.call', { name: 'Artifact', arguments: args, caller: codex });
    const made = await asCodex({ action: 'publish', type_url: 'open-artifacts://type/slides', title: 'Own pictures', folder: 'own-pictures', open: 'never' });
    assert.equal(made.error, undefined, JSON.stringify(made.error));
    assert.equal(imageLine(made)?.match(OWN)?.[1], 'Codex', imageLine(made));
    assert.equal(made.media?.first?.image, 'app');
    assert.equal(made.media?.app?.name, 'codex');
    assert.equal(made.media?.image?.name, 'local', 'the source is still there, for what the own tool cannot do');
    // An app that says nothing of its own tools (this test's own): the general advice, the source's line.
    const plain = await tool('Artifact', { action: 'read', type_url: 'open-artifacts://type/slides' });
    assert.match(imageLine(plain), /^- image: Local fixture\./);
    assert.match(String(plain.instructions), /\nIf your app has its own tool for image, transcript, video, speech, music or sfx \(built into the app, not an API billed per call\), use it first/);

    // Doubao Work runs the command line, its launcher naming the app.
    const read = JSON.parse((await cli(['artifact', JSON.stringify({ action: 'read', type_url: 'open-artifacts://type/slides' })], { OPEN_ARTIFACTS_HARNESS: 'doubao' })).stdout);
    assert.equal(imageLine(read)?.match(OWN)?.[1], 'Doubao Work', imageLine(read));

    // The person's to decide: refused inside an agent's session, from their terminal every picture comes from the source.
    const refused = await cli(['media', 'prefer', 'image', 'source'], { CLAUDECODE: '1' }).then(
      () => null,
      error => error,
    );
    assert.ok(refused, 'refused inside an agent session');
    assert.match(String(refused.stderr), /person's decision/);
    assert.equal(JSON.parse((await cli(['media', 'list', '--json'])).stdout).prefer.image, 'app');
    const pinned = await cli(['media', 'prefer', 'image', 'source']);
    assert.match(pinned.stdout, /image\s+local, always this source/);
    const again = await asCodex({ action: 'read', type_url: 'open-artifacts://type/slides' });
    assert.match(imageLine(again), /^- image: always Local fixture \(the person wants every picture from it, not from your own tool\)\./);
    assert.equal(again.media?.first?.image, 'source');
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(ctx.home, 'models.json'), 'utf8')).media.prefer, { image: 'source' });
    await cli(['media', 'prefer', 'image', 'app']);
    assert.equal(JSON.parse(fs.readFileSync(path.join(ctx.home, 'models.json'), 'utf8')).media.prefer, undefined);
  });
  it('(f) music, sound effects and video: tested, described, made into a film, counted', T, async () => {
    const added = await api(ctx.state, 'media.set', { name: 'clips', source: { command: ['node', FIXTURE], kinds: ['music', 'sfx', 'video'], label: 'Clip fixture', options: { label: 'Clip fixture', loop: false } } });
    assert.deepEqual([added.default.music, added.default.sfx, added.default.video], ['clips', 'clips', 'clips'], JSON.stringify(added.default));
    const played = await api(ctx.state, 'media.test', { name: 'clips', kind: 'music' });
    assert.equal(played.ok, true, JSON.stringify(played));
    assert.match(String(played.audio), /^data:audio\/wav;base64,/);
    const clicked = await api(ctx.state, 'media.test', { name: 'clips', kind: 'sfx' });
    assert.match(String(clicked.audio), /^data:audio\/wav;base64,/);
    // A video source is only described: a test clip would take minutes and cost money.
    const described = await api(ctx.state, 'media.test', { name: 'clips', kind: 'video' });
    assert.equal(described.ok, true, JSON.stringify(described));
    assert.match(String(described.message), /No test clip is made/);
    assert.equal(described.video, undefined);

    const read = await tool('Artifact', { action: 'read', type_url: 'open-artifacts://type/motion' });
    const lines = statusLines(read);
    assert.deepEqual(lines.slice(3), [
      '- music: Clip fixture. Up to 2 clips a call; 1–30 s; can be instrumental only.',
      '- sfx: Clip fixture. Up to 2 a call; 0.5–10 s.',
      '- video: Clip fixture. Takes minutes (answered as a task); 1–4 s; 16:9, 9:16, 1:1; up to 360p; starts on a picture you give; follows a reference picture; with sound or silent.',
    ], lines.join('\n'));
    const offers = await media(ctx.film.url);
    assert.equal(offers.media.video?.name, 'clips');
    assert.deepEqual(offers.media.video?.hour, { calls: 0, limit: 4 }, JSON.stringify(offers.media.video));
    assert.equal(offers.media.music?.hour?.limit, 10);

    const bed = await media(ctx.film.url, { kind: 'music', prompt: 'calm piano, slow build', seconds: 2, instrumental: true });
    assert.equal(bed.error, undefined, JSON.stringify(bed));
    assert.equal(bed.clips.length, 1);
    assert.equal(bed.clips[0].dur, 2);
    assert.equal(bed.model, 'fixture-music');
    const bedId = bed.clips[0].ref.match(/^\/_blob\/([0-9a-f]{32})$/)?.[1];
    assert.ok(bedId && fs.existsSync(path.join(ctx.film.root, '_blobs', `${bedId}.wav`)), JSON.stringify(bed.clips[0]));
    const loop = await media(ctx.film.url, { kind: 'sfx', prompt: 'rain on a tin roof', loop: true });
    assert.equal(loop.error?.code, 'unsupported', JSON.stringify(loop));
    assert.match(String(loop.error?.message), /seamless loops/);
    const cues = await media(ctx.film.url, { kind: 'sfx', prompt: 'a soft paper whoosh', seconds: 1, count: 2 });
    assert.equal(cues.error, undefined, JSON.stringify(cues));
    assert.deepEqual(cues.clips.map(c => [c.n, c.dur]), [[1, 1], [2, 1]]);

    // A video that starts on one of the film's pictures; the clip is measured from its own bytes.
    const still = await media(ctx.film.url, { kind: 'image', prompt: 'A paper boat on a pond', aspect: '16:9' });
    assert.equal(still.error, undefined, JSON.stringify(still));
    const pending = await media(ctx.film.url, { kind: 'video', prompt: 'slow push in on a paper boat', seconds: 3, aspect: '16:9', firstFrame: still.images[0].ref });
    const inbox = () => tool('Artifact', { action: 'list' });
    const shot = await mediaTask(pending, inbox);
    assert.equal(shot.error, undefined, JSON.stringify(shot));
    assert.equal(shot.videos.length, 1);
    const clip = shot.videos[0];
    assert.deepEqual([clip.w, clip.h, clip.dur, clip.audio, clip.mime], [64, 36, 3, true, 'video/mp4'], JSON.stringify(clip));
    assert.match(String(shot.revisedPrompt), /\(from first-frame\)$/);
    // Motion takes a clip as an upload (up to its 20 MB for video), like footage the agent sends up.
    assert.match(clip.ref, /^\/_blob\/[0-9a-f]{32}$/, `${clip.ref}: ${shot.note ?? ''}`);
    assert.ok(fs.existsSync(path.join(ctx.film.root, '_blobs', `${clip.ref.slice('/_blob/'.length)}.mp4`)), 'the clip is one of the film\'s uploads');
    const provenance = JSON.parse(fs.readFileSync(path.join(ctx.film.root, '_blobs', 'media-provenance.json'), 'utf8'));
    const madeShot = provenance.files[clip.ref];
    assert.equal(madeShot?.kind, 'video', JSON.stringify(provenance).slice(0, 600));
    assert.equal(madeShot.request.firstFrame, still.images[0].ref, 'the picture it started on is kept whole');
    assert.equal(madeShot.source, 'Clip fixture');

    // A slow clip answers as a task within 3 seconds, and still ends in the film.
    const before = fs.readdirSync(path.join(ctx.film.root, '_blobs')).length;
    const started = Date.now();
    const slow = await media(ctx.film.url, { kind: 'video', prompt: 'a kite over a beach', seconds: 2, aspect: '9:16', options: { clips: { fixture: 'pause', pauseMs: 4000 } } });
    assert.equal(slow.pending, true, JSON.stringify(slow));
    assert.ok(slow.task, JSON.stringify(slow));
    assert.ok(Date.now() - started < 3900, `answered after ${Date.now() - started} ms`);
    const usageFile = path.join(ctx.home, 'usage', 'models.jsonl');
    assert.equal((await mediaTask(slow, inbox)).videos[0].dur, 2);
    assert.ok(fs.readdirSync(path.join(ctx.film.root, '_blobs')).length > before, 'and is kept with the film');

    const records = fs.readFileSync(usageFile, 'utf8').trim().split('\n').map(line => JSON.parse(line));
    const units = kind => records.filter(r => r.kind === kind).map(r => r.units);
    assert.deepEqual(units('music'), [{ seconds: 2 }]);
    assert.deepEqual(units('sfx'), [{ seconds: 2 }]);
    assert.deepEqual(units('video'), [{ seconds: 3, pixels: 64 * 36 }, { seconds: 2, pixels: 36 * 64 }]);
    const usage = fs.readFileSync(usageFile, 'utf8');
    assert.ok(!usage.includes('paper boat') && !usage.includes('piano'), 'no prompt in the usage log');

    const listed = await cli(['media', 'list']);
    for (const kind of ['music', 'sfx', 'video']) assert.match(listed.stdout, new RegExp(`${kind}\\s+clips`), listed.stdout);
    await cli(['media', 'limit', 'video', '2']);
    assert.equal(JSON.parse(fs.readFileSync(path.join(ctx.home, 'models.json'), 'utf8')).media.limits.video, 2);
    assert.equal((await media(ctx.film.url)).media.video?.hour?.limit, 2);
  });
});
