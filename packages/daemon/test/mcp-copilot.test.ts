import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { McpMessage } from '@openartifactsai/protocol';
import { handleMcp } from '../src/mcp.ts';
import { MCP_APP_EXTENSION, MCP_APP_MIME, VIEW_URI } from '../src/mcp-app.ts';
import { COPILOT_VIEW } from '../src/mcp-copilot.ts';

const capabilities = { extensions: { [MCP_APP_EXTENSION]: { mimeTypes: [MCP_APP_MIME] } } };
const clientInfo = { name: 'github/autopilot', version: '1.8.0' };
const url = 'open-artifacts://artifact/art_example';
const image = 'data:image/jpeg;base64,AQ==';

function client(ui: boolean | 'copilot') {
  const calls: string[] = [];
  const previews: [string, number][] = [];
  async function rpc(method: string, params: McpMessage['params'] = {}) {
    const reply = await handleMcp({ id: 1, method, params }, {
      caller: { harness: 'copilot', workspace: null, session: null }, ui, origin: 'http://127.0.0.1:3010', version: '1',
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

test('The Copilot plugin alone does not select the desktop card', async () => {
  const cli = client(false);
  assert.doesNotMatch((await cli.rpc('initialize', { clientInfo, capabilities: {} }))!.instructions, /ShowArtifact/);
  assert.deepEqual((await cli.rpc('tools/list'))!.tools, []);
  for (const host of [cli, client(true)]) {
    assert.equal(await host.rpc('resources/read', { uri: COPILOT_VIEW.uri }), undefined);
    await host.rpc('tools/call', { name: 'ArtifactPreview', arguments: { url } });
    assert.deepEqual(host.previews, []);
  }
  const app = client(true);
  const tools = (await app.rpc('tools/list'))!.tools;
  assert.equal(tools.length, 1);
  assert.equal(tools[0]._meta.ui.resourceUri, VIEW_URI);
  assert.equal((await app.rpc('tools/call', { name: 'ShowArtifact' }))!.structuredContent.note, 'live');
});

test('Copilot desktop advertises a frame-free card and one app-only helper', async () => {
  const { rpc } = client('copilot');
  assert.match((await client(false).rpc('initialize', { clientInfo, capabilities }))!.instructions, /read-only preview/);
  const [show, helper] = (await rpc('tools/list'))!.tools;
  assert.equal(show._meta.ui.resourceUri, COPILOT_VIEW.uri);
  assert.equal(helper.name, 'ArtifactPreview');
  assert.deepEqual(helper._meta.ui.visibility, ['app']);
  assert.equal(helper.annotations.readOnlyHint, true);
  const view = (await rpc('resources/read', { uri: show._meta.ui.resourceUri }))!.contents[0];
  assert.deepEqual(view._meta.ui.csp, { connectDomains: [], resourceDomains: [], frameDomains: [] });
  assert.doesNotMatch(view.text, /<iframe|innerHTML|fetch\(/);
  const shown = await rpc('tools/call', { name: 'ShowArtifact', arguments: { url } });
  assert.match(shown!.structuredContent.note, /browser/);
  assert.equal(shown!.content[1].text, 'feedback');
  assert.equal(shown!.structuredContent.image, undefined);
});

test('Card calls do not consume feedback, duplicate image data as text or accept browser parameters', async () => {
  const { rpc, calls, previews } = client('copilot');
  const preview = (args: Record<string, unknown>) => rpc('tools/call', { name: 'ArtifactPreview', arguments: args });
  for (const args of [{}, { url, page: 0 }, { url, page: 1.5 }, { url, page: null }, { url, read: 'location.href' }]) {
    assert.equal((await preview(args))!.isError, true);
  }
  assert.deepEqual((await preview({ url }))!.content, []);
  assert.deepEqual((await preview({ url, page: 2 }))!.structuredContent, { image, page: 2 });
  assert.deepEqual(previews, [[url, 1], [url, 2]]);
  assert.deepEqual(calls, []);
});
