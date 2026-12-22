/**
 * A comment sent to an agent whose app takes wakes (`caps.wake`) is the app's to hand to the agent's session, and the
 * daemon's to keep until the app says it did. An app that says `delivered` has it; one that says `failed`, or quits
 * before it answers, leaves the message in the session's inbox, where the agent's next tool call finds it, once.
 */

import { tempDir, until } from './helpers.ts';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { test } from 'node:test';
import { HARNESS_PATH, HARNESS_SUBPROTOCOL } from '@openartifactsai/protocol';
import { startDaemon, type Daemon } from '../src/daemon.ts';
import { sessionKeyOf } from '../src/store.ts';

/** An app on the daemon's socket that takes wakes; `onWake` answers one, or returns `null` to say nothing. */
async function app(daemon: Daemon, harness: string, onWake: (params: { text: string; session: string | null }, quit: () => void) => { status: string } | null) {
  const ws = new WebSocket(`${daemon.origin.replace(/^http/, 'ws')}${HARNESS_PATH}`, [HARNESS_SUBPROTOCOL]);
  await new Promise<void>((ok, fail) => {
    ws.addEventListener('open', () => ok(), { once: true });
    ws.addEventListener('error', () => fail(new Error('no connection')), { once: true });
  });
  const answers = new Map<number, { result?: unknown; error?: unknown }>();
  const wakes: Array<{ text: string; session: string | null }> = [];
  ws.addEventListener('message', (event) => {
    const message = JSON.parse(String(event.data));
    if (message.method === 'wake.deliver') {
      wakes.push(message.params);
      const answer = onWake(message.params, () => ws.close());
      if (answer) ws.send(JSON.stringify({ jsonrpc: '2.0', id: message.id, result: answer }));
    } else if (message.id !== undefined && !message.method) answers.set(message.id, message);
  });
  let next = 1;
  const call = async (method: string, params: unknown) => {
    const id = next++;
    ws.send(JSON.stringify({ jsonrpc: '2.0', id, method, params }));
    await until(() => answers.has(id), 5000);
    return answers.get(id)!;
  };
  assert.equal((await call('hello', { harness, token: daemon.token, caps: { wake: {}, agentName: 'Chat App' } })).error, undefined);
  return { call, wakes, close: () => ws.close() };
}

test('an app that hands the comment to the session and says delivered has it: nothing waits', async () => {
  const daemon = await startDaemon({ port: 0, quiet: true, shellDir: tempDir('open-artifacts-shell-'), homeDir: tempDir('open-artifacts-no-home-') });
  const chat = await app(daemon, 'chat-app', () => ({ status: 'delivered' }));
  try {
    const workspace = tempDir('open-artifacts-ws-');
    const ref = { harness: 'chat-app', session: 'chat-1', workspace };
    await chat.call('session.attach', { session: 'chat-1', workspace });
    const record = daemon.store.create({ root: join(workspace, 'card'), type: 'greeter', owner: ref, title: 'Bugs' });
    const result = await daemon.wake.deliver(record.id, [], [{ id: 'r1', text: 'Is this still blocked?' }]);
    assert.equal(result.via, 'live');
    assert.equal(chat.wakes.length, 1);
    assert.ok(chat.wakes[0]!.text.includes('Is this still blocked?'));
    assert.equal(chat.wakes[0]!.session, 'chat-1');
    assert.equal(daemon.inbox.count(sessionKeyOf(ref)!), 0);
  } finally {
    chat.close();
    await daemon.close();
  }
});

test('an app that could not hand it on says failed: the comment waits for the agent’s next tool call', async () => {
  const daemon = await startDaemon({ port: 0, quiet: true, shellDir: tempDir('open-artifacts-shell-'), homeDir: tempDir('open-artifacts-no-home-') });
  const chat = await app(daemon, 'chat-app', () => ({ status: 'failed' }));
  try {
    const workspace = tempDir('open-artifacts-ws-');
    const ref = { harness: 'chat-app', session: 'chat-1', workspace };
    await chat.call('session.attach', { session: 'chat-1', workspace });
    const record = daemon.store.create({ root: join(workspace, 'card'), type: 'greeter', owner: ref, title: 'Bugs' });
    const result = await daemon.wake.deliver(record.id, [], [{ id: 'r1', text: 'Is this still blocked?' }]);
    assert.equal(result.via, 'inbox');
    assert.equal(daemon.inbox.count(sessionKeyOf(ref)!), 1);
  } finally {
    chat.close();
    await daemon.close();
  }
});

test('an app that quits with the comment in hand, before it answers: the comment waits, once, and the next tool call has it', async () => {
  const daemon = await startDaemon({ port: 0, quiet: true, shellDir: tempDir('open-artifacts-shell-'), homeDir: tempDir('open-artifacts-no-home-') });
  // It gets the wake and goes away without a word.
  const chat = await app(daemon, 'chat-app', (_params, quit) => {
    quit();
    return null;
  });
  try {
    const workspace = tempDir('open-artifacts-ws-');
    const ref = { harness: 'chat-app', session: 'chat-1', workspace };
    await chat.call('session.attach', { session: 'chat-1', workspace });
    const record = daemon.store.create({ root: join(workspace, 'card'), type: 'greeter', owner: ref, title: 'Bugs' });
    const result = await daemon.wake.deliver(record.id, [], [{ id: 'r1', text: 'Is this still blocked?' }]);
    assert.equal(chat.wakes.length, 1, 'the app had the comment in hand');
    assert.equal(result.via, 'inbox');
    const key = sessionKeyOf(ref)!;
    assert.equal(daemon.inbox.count(key), 1);
    // The agent's next tool call takes it, and only once.
    const taken = daemon.inbox.take(key);
    assert.equal(taken.length, 1);
    assert.ok(taken[0]!.text.includes('Is this still blocked?'));
    assert.equal(daemon.inbox.count(key), 0);

    // The app comes back and attaches the session again: nothing is delivered a second time.
    const again = await app(daemon, 'chat-app', () => ({ status: 'delivered' }));
    try {
      const attached = (await again.call('session.attach', { session: 'chat-1', workspace })) as { result?: { inbox?: unknown[] } };
      assert.deepEqual(attached.result?.inbox ?? [], []);
      assert.equal(again.wakes.length, 0);
    } finally {
      again.close();
    }
  } finally {
    chat.close();
    await daemon.close();
  }
});
