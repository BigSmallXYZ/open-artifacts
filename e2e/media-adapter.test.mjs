// An agent app's adapter as a media source (`caps.media`, `media.create`): a real daemon (`open-artifacts daemon run`,
// from source) with the built Whiteboard type, and a kit adapter (`createHarness({ media })`, from source) that makes
// pictures locally (a one-pixel PNG). Nothing reaches a service.
//
//  (a) Its own artifact: with no source set up, `media` without kind names the app as the image source (`via: "app"`);
//      a picture call reaches the adapter with the artifact, its session and a folder to write in, its progress comes
//      back, the picture is one of the artifact's uploads, and the usage record names the app (`way: "adapter"`).
//  (b) Another app's artifact is not answered by it (`no_source`, whose fix names `harness:<app>`) until the person
//      makes the app the image source (`media.set` `makeDefault`); `media list` names it, `doctor --harness` says which
//      kinds it makes.
//  (c) The app goes: it stays listed, not available, with why; a call fails saying it is not connected, and no other
//      source answers in its place.
//  (d) Music and video from the app (run before (c), while it is connected): a Motion film made in its session names
//      the app as their source; music comes back measured from its WAV; a video with an aspect the app does not make
//      reaches it as the nearest one it does, keeps the size and length the app gave when its bytes say none, and is
//      counted in seconds and pixels; a sound effect, which neither the app nor a source makes, is refused
//      `no_source`.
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
const APP = 'e2e-media-app';
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const built = ['whiteboard', 'motion'].filter(type => !fs.existsSync(path.join(target, type, 'scripts', 'cli.mjs')));
const skip = built.length ? `not built (npm run build): ${built.join(', ')}` : false;

/** Half a second of silence, a 16 kHz WAV. */
function wav(seconds) {
  const data = Math.round(seconds * 16000) * 2;
  const b = Buffer.alloc(44 + data);
  b.write('RIFF', 0, 'ascii');
  b.writeUInt32LE(36 + data, 4);
  b.write('WAVEfmt ', 8, 'ascii');
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20);
  b.writeUInt16LE(1, 22);
  b.writeUInt32LE(16000, 24);
  b.writeUInt32LE(32000, 28);
  b.writeUInt16LE(2, 32);
  b.writeUInt16LE(16, 34);
  b.write('data', 36, 'ascii');
  b.writeUInt32LE(data, 40);
  return b;
}
/** An MP4's first box alone: a video by its type, with nothing that says its size or length. */
const MP4_HEAD = Buffer.concat([Buffer.from([0, 0, 0, 16]), Buffer.from('ftypisom', 'ascii'), Buffer.from([0, 0, 2, 0])]);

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

describe('an agent app\'s adapter as a media source', { skip }, () => {
  const ctx = { asked: [] };
  const tool = (caller, name, args) => api(ctx.state, 'tools.call', { name, arguments: args, caller });
  const media = (caller, url, args) => tool(caller, 'Artifact', { action: 'call', url, name: 'media', ...(args ? { args } : {}) });
  const cli = (args) => run(process.execPath, [CLI, ...args], { env: ctx.env, cwd: ctx.workspace, encoding: 'utf8' });

  before(async () => {
    const root = tmpDir('media-adapter');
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
      OPEN_ARTIFACTS_REGISTRY: 'http://127.0.0.1:9/',
      npm_config_registry: 'http://127.0.0.1:9/',
    };
    for (const name of ['OPEN_ARTIFACTS_USER_TYPES', 'OPEN_ARTIFACTS_EXTRA_TYPES', 'OPEN_ARTIFACTS_SHELL_DIR', 'OPEN_ARTIFACTS_HOME_DIR', 'OPEN_ARTIFACTS_REMOTE', 'OPEN_ARTIFACTS_REMOTE_TOKEN', 'OPEN_ARTIFACTS_HARNESS', 'OPEN_ARTIFACTS_SESSION', 'OPEN_ARTIFACTS_WORKSPACE_FOLDERS_ONLY', 'OPEN_ARTIFACTS_MODELS', 'OPEN_ARTIFACTS_MEDIA_PROVIDERS', 'CLAUDECODE']) delete ctx.env[name];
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

    const { createHarness } = await import('../packages/harness-kit/src/index.ts');
    ctx.kit = await createHarness({
      harness: APP,
      agentName: 'E2E Media App',
      home: ctx.home,
      autoStart: false,
      media: {
        image: {
          caps: { aspects: ['1:1'], maxCount: 1 },
          run: async (request, context) => {
            ctx.asked.push({ request, artifact: context.artifact, session: context.session, outDir: context.outDir });
            context.onProgress(1, 1, 'Drawn');
            fs.writeFileSync(path.join(context.outDir, 'kite.png'), PNG);
            return { files: [{ path: 'kite.png' }], model: 'e2e-image-1' };
          },
        },
        music: {
          caps: { instrumental: true, seconds: { min: 0.5, max: 10 } },
          run: async (request, context) => {
            ctx.asked.push({ request, session: context.session });
            fs.writeFileSync(path.join(context.outDir, 'bed.wav'), wav(0.5));
            return { files: [{ path: 'bed.wav', n: 1 }], model: 'e2e-music-1' };
          },
        },
        video: {
          caps: { aspects: ['16:9'], resolutions: ['360p'], seconds: { min: 2, max: 4 }, audio: true },
          run: async (request, context) => {
            ctx.asked.push({ request, session: context.session });
            context.onProgress(0, undefined, 'queued');
            fs.writeFileSync(path.join(context.outDir, 'shot.mp4'), MP4_HEAD);
            return { files: [{ path: 'shot.mp4', w: 640, h: 360, dur: 4 }], model: 'e2e-video-1', revisedPrompt: `${request.prompt}, wide` };
          },
        },
      },
    });
    ctx.own = { harness: APP, session: 'media-app-1', workspace: ctx.workspace };
    await ctx.kit.attach({ session: ctx.own.session, workspace: ctx.workspace, title: 'Media app chat' });
    ctx.other = { harness: 'e2e', session: 'other-1', workspace: ctx.workspace };
  });

  after(async () => {
    ctx.kit?.close();
    if (ctx.daemon?.exitCode === null) {
      const exited = new Promise(resolve => ctx.daemon.once('exit', resolve));
      ctx.daemon.kill('SIGTERM');
      await Promise.race([exited, new Promise(resolve => setTimeout(resolve, 5000))]);
    }
    ctx.stop?.();
  });

  it('(a) its own artifact: named as the image source, a picture made and kept, the usage names the app', T, async () => {
    const board = await tool(ctx.own, 'Artifact', { action: 'publish', type_url: 'open-artifacts://type/whiteboard', title: 'Kite board', folder: 'kite-board', open: 'never' });
    assert.equal(board.error, undefined, JSON.stringify(board.error));
    ctx.board = board;
    assert.equal(board.media?.image?.name, `harness:${APP}`, JSON.stringify(board.media));
    assert.equal(board.media?.image?.via, 'app');
    assert.equal(board.media?.image?.source, 'E2E Media App');
    assert.equal(board.media?.speech, null, 'it makes no speech');

    const drawn = await media(ctx.own, board.url, { kind: 'image', prompt: 'A red kite', aspect: '16:9' });
    assert.equal(drawn.error, undefined, JSON.stringify(drawn));
    assert.equal(drawn.images.length, 1);
    assert.deepEqual([drawn.images[0].w, drawn.images[0].h], [1, 1]);
    const id = drawn.images[0].ref.match(/^\/_blob\/([0-9a-f]{32})$/)?.[1];
    assert.ok(id && fs.existsSync(path.join(board.root, '_blobs', `${id}.png`)), 'the picture is one of the artifact\'s uploads');
    const asked = ctx.asked.at(-1);
    assert.equal(asked.request.prompt, 'A red kite');
    assert.equal(asked.request.aspect, undefined, 'an aspect it does not make is dropped');
    assert.equal(asked.artifact, 'Kite board');
    assert.equal(asked.session, ctx.own.session);
    assert.equal(fs.existsSync(asked.outDir), false, 'the call\'s folder is gone');
    const records = fs.readFileSync(path.join(ctx.home, 'usage', 'models.jsonl'), 'utf8').trim().split('\n').map(line => JSON.parse(line));
    const record = records.at(-1);
    assert.deepEqual([record.kind, record.provider, record.way, record.source, record.model, record.code], ['image', `harness:${APP}`, 'adapter', 'E2E Media App', 'e2e-image-1', 'ok']);
    assert.ok(!JSON.stringify(records).includes('red kite'), 'no prompt in the usage log');
  });

  it('(b) another app\'s artifact: not answered until the person chooses the app; list and doctor name it', T, async () => {
    const other = await tool(ctx.other, 'Artifact', { action: 'publish', type_url: 'open-artifacts://type/whiteboard', title: 'Other board', folder: 'other-board', open: 'never' });
    assert.equal(other.error, undefined, JSON.stringify(other.error));
    ctx.otherBoard = other;
    assert.equal(other.media?.image, null, 'another app\'s quota is not offered');
    const refused = await media(ctx.other, other.url, { kind: 'image', prompt: 'x' });
    assert.equal(refused.error?.code, 'no_source', JSON.stringify(refused));
    assert.match(String(refused.error?.fix), new RegExp(`harness:${APP}`));

    const set = await api(ctx.state, 'media.set', { name: `harness:${APP}`, makeDefault: ['image'] });
    assert.equal(set.default?.image, `harness:${APP}`, JSON.stringify(set));
    const madeAgain = await media(ctx.other, other.url, { kind: 'image', prompt: 'A blue kite' });
    assert.equal(madeAgain.error, undefined, JSON.stringify(madeAgain));
    assert.equal(ctx.asked.at(-1).session, undefined, 'no session of another app is handed');

    const listed = await cli(['media', 'list']);
    assert.match(listed.stdout, new RegExp(`harness:${APP}: E2E Media App, the agent app's adapter, image`));
    const doctor = await cli(['doctor', '--harness', APP]).catch(error => error);
    assert.match(String(doctor.stdout), /makes image, music, video for artifacts by its adapter/);
  });

  it('(d) music and video from the app: named as their source, measured, the aspect it makes, counted', T, async () => {
    const film = await tool(ctx.own, 'Artifact', { action: 'publish', type_url: 'open-artifacts://type/motion', title: 'Kite film', folder: 'kite-film', open: 'never' });
    assert.equal(film.error, undefined, JSON.stringify(film.error));
    assert.equal(film.media?.music?.name, `harness:${APP}`, JSON.stringify(film.media));
    assert.equal(film.media?.video?.via, 'app');
    assert.equal(film.media?.sfx, null, 'it makes no sound effects');

    const bed = await media(ctx.own, film.url, { kind: 'music', prompt: 'a calm bed', seconds: 1, instrumental: true });
    assert.equal(bed.error, undefined, JSON.stringify(bed));
    assert.deepEqual(bed.clips.map(c => [c.n, c.dur, c.mime]), [[1, 0.5, 'audio/wav']]);
    assert.equal(bed.model, 'e2e-music-1');
    assert.equal(ctx.asked.at(-1).request.instrumental, true);

    const pending = await media(ctx.own, film.url, { kind: 'video', prompt: 'a kite climbing', seconds: 4, aspect: '21:9', quality: 'draft' });
    const shot = await mediaTask(pending, () => tool(ctx.own, 'Artifact', { action: 'list' }));
    assert.equal(shot.error, undefined, JSON.stringify(shot));
    assert.equal(ctx.asked.at(-1).request.aspect, '16:9', 'the nearest aspect it makes');
    assert.equal(ctx.asked.at(-1).session, ctx.own.session);
    assert.deepEqual([shot.videos[0].w, shot.videos[0].h, shot.videos[0].dur, shot.videos[0].mime], [640, 360, 4, 'video/mp4'], JSON.stringify(shot));
    assert.equal(shot.revisedPrompt, 'a kite climbing, wide');
    const records = fs.readFileSync(path.join(ctx.home, 'usage', 'models.jsonl'), 'utf8').trim().split('\n').map(line => JSON.parse(line));
    const made = records.filter(r => r.kind === 'music' || r.kind === 'video').map(r => [r.kind, r.way, r.model, r.units]);
    assert.deepEqual(made, [
      ['music', 'adapter', 'e2e-music-1', { seconds: 0.5 }],
      ['video', 'adapter', 'e2e-video-1', { seconds: 4, pixels: 640 * 360 }],
    ]);

    const none = await media(ctx.own, film.url, { kind: 'sfx', prompt: 'a door' });
    assert.equal(none.error?.code, 'no_source', JSON.stringify(none));
  });

  it('(c) the app goes: listed as not connected, and a call says so; no other source steps in', T, async () => {
    ctx.kit.close();
    let list;
    assert.ok(await until(async () => {
      list = await api(ctx.state, 'media.list');
      return list.sources.find(s => s.name === `harness:${APP}`)?.available === false;
    }, 15000), JSON.stringify(list?.sources));
    assert.match(list.sources.find(s => s.name === `harness:${APP}`).reason, /not connected/);
    const failed = await media(ctx.other, ctx.otherBoard.url, { kind: 'image', prompt: 'x' });
    assert.equal(failed.error?.code, 'upstream_error', JSON.stringify(failed));
    assert.match(failed.error.message, /not connected/);
  });
});
