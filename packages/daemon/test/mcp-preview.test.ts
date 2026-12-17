import assert from 'node:assert/strict';
import type { IncomingMessage } from 'node:http';
import { test } from 'node:test';
import type { McpMessage } from '@openartifactsai/protocol';
import { handleMcp, previewBridgeReply, uiFromRequest, uiHeaders } from '../src/mcp.ts';
import { MCP_APP_EXTENSION, MCP_APP_MIME, VIEW_URI, clientAppMode, type McpAppMode } from '../src/mcp-app.ts';
import { LEGACY_COPILOT_URI, PREVIEW_VIEW } from '../src/mcp-preview.ts';

const capabilities = { extensions: { [MCP_APP_EXTENSION]: { mimeTypes: [MCP_APP_MIME, 'text/html+skybridge'] } } };
const desktops = [
  { name: 'github/autopilot', version: '1.8.0' },
  { name: 'codex-mcp-client', title: 'Codex', version: '0.178.0-alpha.5' },
  { name: 'claude-ai', version: '0.1.0' },
  { name: 'local-agent-mode-Open Artifacts', version: '1.0.0' },
  { name: 'opencode', version: '2.5.1' },
];
const url = 'open-artifacts://artifact/art_example';
const image = 'data:image/jpeg;base64,AQ==';

function client(ui: McpAppMode) {
  const calls: string[] = [];
  const previews: [string, number][] = [];
  async function rpc(method: string, params: McpMessage['params'] = {}) {
    const reply = await handleMcp({ id: 1, method, params }, {
      caller: { harness: 'mcp', workspace: null, session: null }, ui, origin: 'http://127.0.0.1:3010', version: '1',
      tools: {
        definitions: () => [],
        instructions: () => 'Make artifacts.',
        call: async (name) => {
          calls.push(name);
          return { url, note: 'live', messages: ['feedback'] };
        },
      },
      preview: async (address, page) => {
        previews.push([address, page]);
        return { image, page };
      },
    });
    return reply?.result as Record<string, any> | undefined;
  }
  return { calls, previews, rpc };
}

test('Hosts negotiate a card only for the MCP Apps MIME type', () => {
  for (const info of desktops) {
    assert.equal(clientAppMode(info, {}), false);
    assert.equal(clientAppMode(info, { extensions: { [MCP_APP_EXTENSION]: { mimeTypes: ['text/html'] } } }), false);
    assert.equal(clientAppMode(info, capabilities), 'preview');
  }
  for (const name of ['Visual Studio Code', 'vscode-agent-host', 'antigravity-client', 'cursor-vscode', 'Cursor', 'claude-code', 'other']) {
    assert.equal(clientAppMode({ name }, capabilities), 'live', name);
  }
  assert.equal(clientAppMode(null, capabilities), 'live');
});

test('OpenCode companion serves just the card and forwards only negotiated preview calls', async () => {
  const headers = uiHeaders({ name: 'opencode' }, capabilities);
  const reply = (method: string, params: McpMessage['params'] = {}, ui = headers) =>
    previewBridgeReply({ id: 1, method, params }, ui, '1');
  const init = await reply('initialize');
  assert.match((init!.result as { instructions: string }).instructions, /read-only preview/);
  const list = (await reply('tools/list'))!.result as { tools: { name: string }[] };
  assert.deepEqual(list.tools.map(tool => tool.name), ['ShowArtifact', 'ArtifactPreview']);
  assert.deepEqual((await reply('resources/list'))!.result, { resources: [PREVIEW_VIEW] });
  assert.ok((await reply('resources/read', { uri: PREVIEW_VIEW.uri }))!.result);
  assert.ok((await reply('resources/read', { uri: VIEW_URI }))!.error);
  for (const name of ['ShowArtifact', 'ArtifactPreview']) {
    assert.equal(await reply('tools/call', { name }), undefined);
  }
  for (const name of ['Artifact', 'ArtifactData', 'ArtifactComments']) {
    assert.equal(((await reply('tools/call', { name }))!.result as { isError: boolean }).isError, true);
  }
  for (const ui of [{}, uiHeaders({ name: 'other' }, capabilities)]) {
    assert.deepEqual((await reply('tools/list', {}, ui))!.result, { tools: [] });
    assert.deepEqual((await reply('resources/list', {}, ui))!.result, { resources: [] });
    const blocked = await reply('tools/call', { name: 'ShowArtifact' }, ui);
    assert.equal((blocked!.result as { isError: boolean }).isError, true);
  }
  assert.equal(await previewBridgeReply({ method: 'notifications/initialized' }, headers, '1'), null);
});

test('The bridge selects a preview only with UI support and accepts earlier desktop bridges', () => {
  const mode = (headers: Record<string, string>) => uiFromRequest({ headers } as IncomingMessage);
  const ui = { 'x-open-artifacts-ui': '1' };
  const codex = { 'x-open-artifacts-harness': 'codex' };
  const legacy = { 'x-open-artifacts-copilot-app': '1' };
  const preview = { 'x-open-artifacts-preview': '1' };
  for (const info of desktops) {
    assert.deepEqual(uiHeaders(info, {}), {});
    const headers = uiHeaders(info, capabilities);
    assert.equal(mode(headers), 'preview');
    assert.equal(headers['x-open-artifacts-copilot-app'], info.name === 'github/autopilot' ? '1' : undefined);
  }
  assert.equal(mode({ ...codex, ...uiHeaders({ name: 'other' }, capabilities) }), 'live');
  for (const headers of [codex, legacy, preview]) {
    assert.equal(mode(headers), false);
    assert.equal(mode({ ...ui, ...headers }), 'preview');
  }
  assert.equal(mode({ ...ui, ...codex, 'x-open-artifacts-preview': '0' }), 'live');
  assert.equal(mode({ ...ui, 'x-open-artifacts-harness': 'copilot' }), 'live');
});

test('Plain clients and live embeds do not receive the desktop preview tool', async () => {
  const cli = client(false);
  for (const clientInfo of desktops) {
    assert.doesNotMatch((await cli.rpc('initialize', { clientInfo, capabilities: {} }))!.instructions, /ShowArtifact/);
  }
  assert.deepEqual((await cli.rpc('tools/list'))!.tools, []);
  for (const host of [cli, client('live')]) {
    assert.equal(await host.rpc('resources/read', { uri: PREVIEW_VIEW.uri }), undefined);
    await host.rpc('tools/call', { name: 'ArtifactPreview', arguments: { url } });
    assert.deepEqual(host.previews, []);
  }
  const app = client('live');
  const tools = (await app.rpc('tools/list'))!.tools;
  assert.equal(tools.length, 1);
  assert.equal(tools[0]._meta.ui.resourceUri, VIEW_URI);
  assert.equal((await app.rpc('tools/call', { name: 'ShowArtifact' }))!.structuredContent.note, 'live');
});

test('The desktop hosts share a frame-free card and one app-only helper', async () => {
  const { rpc } = client('preview');
  for (const clientInfo of desktops) {
    assert.match((await client(false).rpc('initialize', { clientInfo, capabilities }))!.instructions, /read-only preview/);
  }
  assert.deepEqual((await rpc('resources/list'))!.resources, [PREVIEW_VIEW]);
  const [show, helper] = (await rpc('tools/list'))!.tools;
  assert.equal(show._meta.ui.resourceUri, 'ui://open-artifacts/preview.html');
  assert.equal(helper.name, 'ArtifactPreview');
  assert.deepEqual(helper._meta.ui.visibility, ['app']);
  assert.equal(helper.annotations.readOnlyHint, true);
  const view = (await rpc('resources/read', { uri: show._meta.ui.resourceUri }))!.contents[0];
  for (const uri of [LEGACY_COPILOT_URI, VIEW_URI]) {
    const cached = (await rpc('resources/read', { uri }))!.contents[0];
    assert.equal(cached.uri, uri);
    assert.equal(cached.text, view.text);
  }
  assert.deepEqual(view._meta.ui.csp, { connectDomains: [], resourceDomains: [], frameDomains: [] });
  assert.doesNotMatch(view.text, /<iframe|innerHTML|fetch\(/);
  const shown = await rpc('tools/call', { name: 'ShowArtifact', arguments: { url } });
  assert.match(shown!.structuredContent.note, /browser/);
  assert.equal(shown!.content[1].text, 'feedback');
  assert.equal(shown!.structuredContent.image, undefined);
});

test('Card calls do not consume feedback, duplicate image data as text or accept browser parameters', async () => {
  const { rpc, calls, previews } = client('preview');
  const preview = (args: Record<string, unknown>) => rpc('tools/call', { name: 'ArtifactPreview', arguments: args });
  for (const args of [{}, { url, page: 0 }, { url, page: 1.5 }, { url, page: null }, { url, read: 'location.href' }]) {
    assert.equal((await preview(args))!.isError, true);
  }
  assert.deepEqual((await preview({ url }))!.content, []);
  assert.deepEqual((await preview({ url, page: 2 }))!.structuredContent, { image, page: 2 });
  assert.deepEqual(previews, [[url, 1], [url, 2]]);
  assert.deepEqual(calls, []);
});
