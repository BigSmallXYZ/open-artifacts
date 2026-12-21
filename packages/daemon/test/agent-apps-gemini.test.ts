/**
 * The Gemini app: where it is (its `.app`, macOS only), what the engine reads in its store of MCP servers (read-only:
 * whether it runs Open Artifacts, with which line, with which access), and what an action does: the light plugin
 * copied whole to `<home>/gemini/open-artifacts/` with its install mark, the line Gemini is given
 * (`/bin/sh <that folder>/mcp.sh`), which an update leaves as it is; and the steps by hand.
 */

import { manifestAt, world, type World } from './agent-apps-helpers.ts';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { join, posix } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { agentText, type AgentAppStatus } from '../src/agent-apps/contract.ts';
import type { AgentsContext } from '../src/agent-apps/context.ts';
import { commandKind, geminiCommand, geminiServers, runsOpenArtifacts } from '../src/agent-apps/drivers/gemini.ts';
import { INSTALL_MARK } from '../src/agent-apps/drivers/copy.ts';
import { guideFor, inspect, runAgentAction } from '../src/agent-apps/engine.ts';
import { driverOf } from '../src/agent-apps/registry.ts';

const codes = (status: AgentAppStatus): string[] => status.notes.map((note) => note.code);
const statusOf = async (ctx: AgentsContext): Promise<AgentAppStatus> => (await inspect(ctx, driverOf('gemini')!)).status;
/** Where the engine puts the plugin. */
const pluginOf = (w: World): string => join(w.home, 'gemini', 'open-artifacts');

/** A context on macOS whose Applications folder holds `Gemini.app`. */
function onMac(w: World, ctx: AgentsContext = w.ctx): AgentsContext {
  const apps = join(w.userHome, '..', 'Applications');
  mkdirSync(join(apps, 'Gemini.app'), { recursive: true });
  return { ...ctx, platform: 'darwin', appDirs: [apps] };
}

/** Gemini's store of MCP servers, as its Core Data model lays it out (the columns the engine reads, and the rest). */
function geminiStore(w: World, servers: Array<{ name: string; command: string; access?: boolean; bundled?: boolean }>): void {
  const dir = join(w.userHome, 'Library', 'Application Support', 'com.google.GeminiMacOS', 'Data');
  mkdirSync(dir, { recursive: true });
  const file = join(dir, 'custom-local-mcp-servers.store');
  rmSync(file, { force: true });
  const db = new DatabaseSync(file);
  db.exec(
    'CREATE TABLE ZPERSISTENTCUSTOMLOCALMCPSERVER ( Z_PK INTEGER PRIMARY KEY, Z_ENT INTEGER, Z_OPT INTEGER, ZISBUNDLED INTEGER, ZCOMMAND VARCHAR, ZID VARCHAR, ZNAME VARCHAR, ZSERVERDESCRIPTION VARCHAR, ZARGUMENTS BLOB, ZENVIRONMENTVARIABLES BLOB, ZSANDBOXCONFIGDATA BLOB, ZSUPPORTEDOPERATIONSDATA BLOB )',
  );
  const insert = db.prepare('INSERT INTO ZPERSISTENTCUSTOMLOCALMCPSERVER (ZISBUNDLED, ZCOMMAND, ZID, ZNAME, ZSANDBOXCONFIGDATA) VALUES (?, ?, ?, ?, ?)');
  servers.forEach((server, index) => {
    const access = server.access ?? true;
    const sandbox = { allowAllFileExecutes: access, allowNetwork: true, allowAllFileWrites: access, allowAllFileReads: access };
    insert.run(server.bundled ? 1 : 0, server.command, `id-${index}`, server.name, Buffer.from(JSON.stringify(sandbox)));
  });
  db.close();
}

const NPX = '/usr/bin/env PATH=/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin npx -y @openartifactsai/cli@latest mcp --harness gemini';
const ANTIGRAVITY = '/opt/homebrew/bin/node /Users/me/.gemini/config/plugins/open-artifacts/skills/open-artifacts/scripts/open-artifacts.mjs mcp';

// ---- where it is

test('gemini: found by Gemini.app on macOS only; nothing changed while it is not here', async () => {
  const w = world();
  const none = await statusOf(w.ctx);
  assert.deepEqual([none.app.found, none.method, none.title, none.actions, codes(none)], [false, 'copy', 'Gemini', ['guide'], ['app-not-found']]);
  assert.equal((await runAgentAction(w.ctx, 'gemini', 'install')).error?.code, 'not_available');
  assert.equal(existsSync(join(w.home, 'gemini')), false);

  const ctx = onMac(w);
  const found = await statusOf(ctx);
  assert.deepEqual(found.app, { found: true, by: 'bundle', cli: null, bundle: posix.join(ctx.appDirs[0]!, 'Gemini.app') });
  assert.deepEqual([found.plugin.state, found.actions, codes(found)], ['absent', ['install', 'guide'], []]);

  // Its support folder alone is not looked for on another system: the app is made for macOS only.
  mkdirSync(join(w.userHome, 'Library', 'Application Support', 'com.google.GeminiMacOS'), { recursive: true });
  for (const platform of ['linux', 'win32'] as const) assert.equal((await statusOf({ ...w.ctx, platform })).app.found, false, platform);
  assert.equal((await statusOf({ ...w.ctx, platform: 'darwin' })).app.by, 'config', 'macOS: its support folder');
});

// ---- what Gemini runs

test('gemini: the lines Gemini runs, read from its store; the servers it brings and other servers are left out', () => {
  const w = world();
  const ctx = onMac(w);
  assert.deepEqual(geminiServers(ctx), [], 'no store: Gemini keeps no server yet');
  geminiStore(w, [
    { name: 'Git', command: 'git_mcp_server', bundled: true },
    { name: 'Notes', command: '/usr/local/bin/notes-mcp' },
    { name: 'Open Artifacts', command: ANTIGRAVITY },
    { name: 'OA npx', command: NPX, access: false },
  ]);
  assert.deepEqual(geminiServers(ctx), [
    { name: 'Notes', command: '/usr/local/bin/notes-mcp', fullAccess: true },
    { name: 'Open Artifacts', command: ANTIGRAVITY, fullAccess: true },
    { name: 'OA npx', command: NPX, fullAccess: false },
  ]);
  assert.equal(geminiServers({ ...ctx, platform: 'linux' }), null, 'not looked for on another system');

  assert.deepEqual([NPX, ANTIGRAVITY, 'open-artifact mcp', '/usr/local/bin/notes-mcp'].map(runsOpenArtifacts), [true, true, true, false]);
  assert.equal(commandKind(ctx, geminiCommand(ctx)), 'here');
  assert.equal(commandKind(ctx, NPX), 'npx-latest');
  assert.equal(commandKind(ctx, 'npx -y @openartifactsai/cli mcp'), 'npx-latest');
  assert.equal(commandKind(ctx, 'npx -y @openartifactsai/cli@0.31.0 mcp --harness gemini'), 'npx-pinned');
  assert.equal(commandKind(ctx, ANTIGRAVITY), 'other');
  assert.equal(geminiCommand(ctx), `/bin/sh ${join(pluginOf(w), 'mcp.sh')}`);
});

test('gemini: with nothing installed here, what Gemini runs is said: npx, another copy, no --harness, no file access', async () => {
  const w = world();
  const ctx = onMac(w);
  geminiStore(w, [{ name: 'Open Artifacts', command: NPX }]);
  const npx = await statusOf(ctx);
  assert.deepEqual([npx.plugin.state, npx.actions], ['absent', ['install', 'guide']]);
  assert.deepEqual(npx.notes, [{ code: 'gemini-npx', args: { command: NPX } }]);

  geminiStore(w, [{ name: 'Open Artifacts', command: ANTIGRAVITY, access: false }]);
  const other = await statusOf(ctx);
  assert.deepEqual(other.notes, [
    { code: 'gemini-runs', args: { command: ANTIGRAVITY, ours: geminiCommand(ctx) } },
    { code: 'gemini-no-harness', args: { name: 'Open Artifacts' } },
    { code: 'gemini-file-access', args: { name: 'Open Artifacts' } },
  ]);
  assert.equal(agentText(other.notes[1]!), 'Gemini’s connector Open Artifacts runs Open Artifacts without --harness gemini, so Gemini misses its own rules: add it to the end of the Command.');
});

// ---- what an action does

test('gemini: install copies the light plugin into the Open Artifacts home, and Gemini is given its mcp.sh; update and uninstall', async () => {
  const w = world();
  const old = onMac(w, w.withVersion('0.24.0'));
  const installed = await runAgentAction(old, 'gemini', 'install');
  assert.equal(installed.ok, true, JSON.stringify(installed.error));
  const dir = pluginOf(w);
  for (const file of ['plugin.json', 'mcp.sh', INSTALL_MARK, join('skills', 'open-artifacts', 'SKILL.md'), join('skills', 'open-artifacts', 'scripts', 'open-artifacts.mjs')]) {
    assert.equal(existsSync(join(dir, file)), true, file);
  }
  assert.equal(existsSync(join(dir, 'skills', 'open-artifacts', 'vendor')), false, 'a light plugin: no runtime inside');
  assert.deepEqual(installed.next, [{ code: 'gemini-restart' }]);
  assert.deepEqual([installed.app!.plugin.state, installed.app!.plugin.version, installed.app!.plugin.source], ['current', '0.24.0', 'managed']);
  // Gemini does not run it yet: the line to give it.
  assert.deepEqual(installed.app!.notes, [{ code: 'gemini-not-added', args: { command: geminiCommand(old) } }]);
  assert.deepEqual(installed.app!.actions, ['uninstall', 'repair', 'guide']);

  // Once Gemini runs that line, there is nothing to say.
  geminiStore(w, [{ name: 'Open Artifacts', command: geminiCommand(old) }]);
  assert.deepEqual(codes(await statusOf(old)), []);
  // A line of another copy, or without file access, is said.
  geminiStore(w, [{ name: 'OA', command: NPX }]);
  assert.deepEqual((await statusOf(old)).notes, [{ code: 'gemini-other-command', args: { command: NPX, ours: geminiCommand(old) } }]);
  geminiStore(w, [{ name: 'OA', command: geminiCommand(old), access: false }]);
  assert.deepEqual(codes(await statusOf(old)), ['gemini-file-access']);
  geminiStore(w, [{ name: 'Open Artifacts', command: geminiCommand(old) }]);

  // A newer runtime: an update replaces the folder; the line Gemini runs stays the same.
  const ctx = onMac(w, w.withVersion('0.26.0'));
  const before = await statusOf(ctx);
  assert.deepEqual([before.plugin.state, before.actions[0]], ['outdated', 'update']);
  const updated = await runAgentAction(ctx, 'gemini', 'update');
  assert.equal(updated.ok, true, JSON.stringify(updated.error));
  assert.deepEqual([updated.app!.plugin.state, updated.app!.plugin.version, codes(updated.app!)], ['current', '0.26.0', []]);
  assert.equal((JSON.parse(readFileSync(join(dir, 'plugin.json'), 'utf8')) as { version: string }).version, '0.26.0');
  assert.equal(geminiCommand(ctx), geminiCommand(old));
  assert.deepEqual(updated.next, [{ code: 'gemini-restart' }]);
  assert.equal(agentText(updated.next[0]!), 'Quit and reopen Gemini: its next chat starts this version.');

  const removed = await runAgentAction(ctx, 'gemini', 'uninstall');
  assert.equal(removed.ok, true, JSON.stringify(removed.error));
  assert.equal(existsSync(dir), false);
  assert.deepEqual(removed.next, [{ code: 'gemini-remove-connector' }]);
});

test('gemini: a folder there that holds another plugin is left alone', async () => {
  const w = world();
  const ctx = onMac(w);
  manifestAt(pluginOf(w), 'plugin.json', 'someone-else', '1.0.0');
  const status = await statusOf(ctx);
  assert.deepEqual([status.actions, codes(status)], [['guide'], ['foreign-folder']]);
});

test('gemini: the steps by hand give the line to paste', async () => {
  const w = world();
  const ctx = onMac(w);
  const guide = await guideFor(ctx, 'gemini');
  assert.deepEqual(
    guide.steps.map((step) => step.code),
    ['guide-gemini-install', 'guide-gemini-connectors', 'guide-gemini-command', 'guide-gemini-access'],
  );
  assert.equal(guide.steps[0]!.command, 'open-artifacts agents install gemini');
  assert.equal(guide.steps[2]!.command, geminiCommand(ctx));
  assert.equal(agentText(guide.steps[2]!), `Leave Local MCP selected, name it Open Artifacts, and paste this as its Command: ${geminiCommand(ctx)}`);
});
