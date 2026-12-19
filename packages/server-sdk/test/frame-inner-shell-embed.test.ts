/**
 * The inner shell's side of embeds (client/shell.ts), in a vm (`inner-shell-vm.ts`): `embed.resolve` answered by the
 * shell itself (a snapshot's view, a page that is itself embedded, no Shell of this computer around it) or by
 * frame-host, its answer turned into the embed frame's address and the Open button's; a view-only Shell's `card=read`
 * on every frame-host address; and, when this page is the embedded one, its input down from the outer Shell and its
 * height and messages up to it.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { OUTER, innerShell, json, turns, type Any } from './inner-shell-vm.ts';

const resolve = (id: string, args: unknown) => ({ __frame_cap: true, cap: 'embed', method: 'resolve', args: [args], id, brokerGen: 3 });
const EMBED_SESSION = { grants: ['embed'], configs: { embed: {} }, capabilities: { embed: true } };
const EMBEDDED = { open_artifacts_embed: '1' };

/** The frame-host route of `/api/frame/cap` that answers `embed.resolve` with `answer`, keeping what it was asked. */
function capRoute(answer: Any, asked: Any[] = []) {
  return {
    asked,
    cap: (_: URL, init?: RequestInit) => {
      asked.push(JSON.parse(String(init?.body)));
      return json(answer);
    },
  };
}

describe('the inner shell resolves an embed', () => {
  it('answers itself for a snapshot’s view, an embedded page and a page with no Shell of this computer', async () => {
    const snapshot = await innerShell({}, { outer: true, session: { ...EMBED_SESSION, snapshot: true } });
    snapshot.page(resolve('s1', { link: 'art_b', editable: true }));
    const nested = await innerShell({}, { outer: true, query: EMBEDDED, session: EMBED_SESSION });
    nested.page(resolve('n1', { link: 'art_b', editable: true }));
    const alone = await innerShell({}, { query: EMBEDDED, session: EMBED_SESSION });
    alone.page(resolve('u1', { link: 'art_b', editable: true }));
    await turns();
    assert.equal(snapshot.repliesTo('s1')[0].error.code, 'snapshot');
    assert.equal(nested.repliesTo('n1')[0].error.code, 'nested');
    assert.equal(alone.repliesTo('u1')[0].error.code, 'unsupported', 'no outer Shell: not embedded either, and nothing to load embeds from');
    for (const shell of [snapshot, nested, alone]) assert.equal(shell.fetched.filter((f) => f.url.includes('/api/frame/cap')).length, 0, 'frame-host not asked');
  });

  it('asks frame-host with the link only, and makes the Shell’s address of what it names', async () => {
    const route = capRoute({ result: { id: 'art_b', type: 'data', title: 'Totals', part: '#totals' } });
    const shell = await innerShell({ cap: route.cap }, { outer: true, session: EMBED_SESSION });
    shell.page(resolve('r1', { link: 'open-artifacts://artifact/art_b#totals', editable: false }));
    await turns();
    assert.deepEqual(route.asked.map((body) => [body.cap, body.method, body.args]), [['embed', 'resolve', [{ link: 'open-artifacts://artifact/art_b#totals' }]]]);
    assert.deepEqual(shell.repliesTo('r1'), [{
      __frame_cap_r: true,
      id: 'r1',
      result: {
        id: 'art_b',
        type: 'data',
        title: 'Totals',
        url: `${OUTER}/a/art_b?toolbar=0&ask=0&open_artifacts_embed=1&open_artifacts_card=read#totals`,
        open: `${OUTER}/a/art_b#totals`,
      },
    }]);
  });

  it('an editable embed and a link with no part: no card, no fragment', async () => {
    const route = capRoute({ result: { id: 'art_c', type: 'page', title: 'Form', part: '' } });
    const shell = await innerShell({ cap: route.cap }, { outer: true, session: EMBED_SESSION });
    shell.page(resolve('r2', { link: 'art_c', editable: true }));
    shell.page(resolve('r3', { link: 'art_c' }));
    await turns();
    for (const id of ['r2', 'r3']) {
      assert.deepEqual(shell.repliesTo(id)[0].result, { id: 'art_c', type: 'page', title: 'Form', url: `${OUTER}/a/art_c?toolbar=0&ask=0&open_artifacts_embed=1`, open: `${OUTER}/a/art_c` }, id);
    }
  });

  it('passes frame-host’s refusal on as it is, and refuses where the view has no embed grant', async () => {
    const route = capRoute({ error: { code: 'not_found', message: 'No such artifact.' } });
    const shell = await innerShell({ cap: route.cap }, { outer: true, session: EMBED_SESSION });
    shell.page(resolve('e1', { link: 'art_zz', editable: true }));
    const ungranted = await innerShell({}, { outer: true });
    ungranted.page(resolve('e2', { link: 'art_b', editable: true }));
    await turns();
    assert.deepEqual(shell.repliesTo('e1'), [{ __frame_cap_r: true, id: 'e1', error: { code: 'not_found', message: 'No such artifact.' } }]);
    assert.equal(ungranted.repliesTo('e2')[0].error.code, 'not_granted');
  });
});

describe('a view-only Shell’s inner shell', () => {
  it('adds card=read to every frame-host address, its own query kept', async () => {
    const shell = await innerShell({ 'sample/state': () => json({ state: 'granted' }) }, { outer: true, query: { open_artifacts_card: 'read' } });
    shell.page({ __frame_cap: true, cap: 'sample', method: 'state', args: [], id: 'p1', brokerGen: 3 });
    await turns();
    const urls = shell.fetched.map((f) => f.url);
    assert.ok(urls.includes('/f/art_x/api/frame/session?card=read'), urls.join(' '));
    const state = urls.find((url) => url.startsWith('/f/art_x/api/frame/sample/state'))!;
    assert.match(state, /^\/f\/art_x\/api\/frame\/sample\/state\?client=[A-Za-z0-9]+&card=read$/);
    assert.ok(urls.every((url) => new URL(url, OUTER).searchParams.get('card') === 'read'), urls.join(' '));
    assert.equal(shell.sockets.length, 1);
    assert.match(shell.sockets[0]!, /^ws:\/\/127\.0\.0\.1:4100\/f\/art_x\/api\/frame\/events\?c=[A-Za-z0-9]+&card=read$/);
  });

  it('adds nothing otherwise', async () => {
    const shell = await innerShell({}, { outer: true, query: { open_artifacts_card: 'edit' } });
    assert.ok(shell.fetched.every((f) => !f.url.includes('card=')));
    assert.ok(!shell.sockets[0]!.includes('card='));
  });
});

describe('an embedded page’s inner shell', () => {
  const init = (shell: { toPage: Any[] }): Any => shell.toPage.filter((m) => m.__frame_init).at(-1).__frame_init;

  it('starts the page embedded, and passes each new input down', async () => {
    const shell = await innerShell({}, { outer: true, query: EMBEDDED });
    shell.page({ __frame_connect: true });
    await turns();
    assert.deepEqual(init(shell).embed, { embedded: true, input: null });
    shell.outer({ openArtifacts: 'embed_input', input: { region: 'EU' } });
    shell.outer({ openArtifacts: 'embed_input', input: { region: 'EU' } });
    shell.outer({ openArtifacts: 'embed_input', input: { region: 'US' } });
    const inputs = () => shell.toPage.filter((m) => m.__frame_embed_input);
    assert.deepEqual(inputs(), [{ __frame_embed_input: true, input: { region: 'EU' } }, { __frame_embed_input: true, input: { region: 'US' } }], 'only changes');
    shell.page({ __frame_connect: true });
    await turns();
    assert.deepEqual(init(shell).embed, { embedded: true, input: { region: 'US' } }, 'a page that connects again starts with it');
    shell.outer({ openArtifacts: 'embed_input', input: 'x'.repeat(262_144) });
    assert.equal(inputs().length, 2, 'too long');
  });

  it('passes the page’s height and messages up, checked', async () => {
    const shell = await innerShell({}, { outer: true, query: EMBEDDED });
    shell.page({ __frame_embed_size: true, height: 320.5 });
    shell.page({ __frame_embed_size: true, height: null });
    shell.page({ __frame_embed_size: true, height: -1 });
    shell.page({ __frame_embed_size: true, height: 100_001 });
    shell.page({ __frame_embed_size: true, height: '320' });
    shell.page({ __frame_embed_emit: true, data: { picked: 'row-3' } });
    shell.page({ __frame_embed_emit: true, data: 'x'.repeat(65_536) });
    shell.page({ __frame_embed_emit: true });
    const up = shell.toOuter.filter((m) => m.openArtifacts === 'embed_size' || m.openArtifacts === 'embed_emit');
    assert.deepEqual(up, [
      { openArtifacts: 'embed_size', height: 320.5, openArtifact: 'embed_size' },
      { openArtifacts: 'embed_size', height: null, openArtifact: 'embed_size' },
      { openArtifacts: 'embed_emit', data: { picked: 'row-3' }, openArtifact: 'embed_emit' },
    ]);
  });

  it('is not embedded without the parameter or without a Shell of this computer around it', async () => {
    for (const opts of [{ outer: true }, { query: EMBEDDED }]) {
      const shell = await innerShell({}, opts);
      shell.page({ __frame_connect: true });
      await turns();
      assert.equal(init(shell).embed, undefined, JSON.stringify(opts));
      shell.outer({ openArtifacts: 'embed_input', input: 1 });
      shell.page({ __frame_embed_size: true, height: 300 });
      shell.page({ __frame_embed_emit: true, data: 1 });
      assert.equal(shell.toPage.filter((m) => m.__frame_embed_input).length, 0);
      assert.equal(shell.toOuter.filter((m) => String(m.openArtifacts).startsWith('embed_')).length, 0);
    }
  });
});
