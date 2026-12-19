/**
 * The embed channel's messages (`embed_input` from the page that embeds an artifact, `embed_size` and `embed_emit` from
 * the embedded page): what the Shell's parsers take, and what they make of the rest.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  MAX_EMBED_EMIT_BYTES,
  MAX_EMBED_HEIGHT,
  MAX_EMBED_INPUT_BYTES,
  SHELL_PARAMS,
  embedHeightOf,
  embedJsonOf,
  hostToShellOf,
  pageEmbedOf,
  shellToHostOf,
} from '../src/shell.ts';

/** A JSON string whose text (quotes included) is `bytes` long in UTF-8. */
const textOf = (bytes: number): string => 'x'.repeat(bytes - 2);

describe('embed messages', () => {
  it('names the parameter that opens the channel', () => {
    assert.equal(SHELL_PARAMS.embed, 'open_artifacts_embed');
  });

  it('embed_input: JSON input up to the limit, none read as null, anything else refused', () => {
    assert.deepEqual(hostToShellOf({ openArtifacts: 'embed_input', input: { region: 'EU', n: [1, 2] }, extra: 1 }), { openArtifacts: 'embed_input', input: { region: 'EU', n: [1, 2] } });
    assert.deepEqual(hostToShellOf({ openArtifacts: 'embed_input', input: null }), { openArtifacts: 'embed_input', input: null });
    assert.deepEqual(hostToShellOf({ openArtifacts: 'embed_input' }), { openArtifacts: 'embed_input', input: null }, 'no input is null');
    assert.deepEqual(hostToShellOf({ openArtifact: 'embed_input', input: 3 }), { openArtifacts: 'embed_input', input: 3 }, 'the envelope before the rename');
    assert.deepEqual(hostToShellOf({ openArtifacts: 'embed_input', input: textOf(MAX_EMBED_INPUT_BYTES) }), { openArtifacts: 'embed_input', input: textOf(MAX_EMBED_INPUT_BYTES) });
    assert.equal(hostToShellOf({ openArtifacts: 'embed_input', input: textOf(MAX_EMBED_INPUT_BYTES + 1) }), null, 'one byte too long');
    assert.equal(hostToShellOf({ openArtifacts: 'embed_input', input: () => 1 }), null);
    assert.equal(hostToShellOf({ openArtifacts: 'embed_input', input: 1n }), null);
  });

  it('embed_size: a finite height from 0 to the limit, or null', () => {
    for (const height of [0, 480.5, MAX_EMBED_HEIGHT, null]) {
      assert.deepEqual(pageEmbedOf({ openArtifacts: 'embed_size', height, extra: 1 }), { openArtifacts: 'embed_size', height });
      assert.deepEqual(shellToHostOf({ openArtifacts: 'embed_size', height }), { openArtifacts: 'embed_size', height });
    }
    for (const height of [-1, MAX_EMBED_HEIGHT + 1, Number.NaN, Infinity, '480', undefined]) {
      assert.equal(pageEmbedOf({ openArtifacts: 'embed_size', height }), null, String(height));
      assert.equal(shellToHostOf({ openArtifacts: 'embed_size', height }), null, String(height));
      assert.equal(embedHeightOf(height), undefined);
    }
  });

  it('embed_emit: JSON data up to the limit, made plain; anything else refused', () => {
    assert.deepEqual(pageEmbedOf({ openArtifacts: 'embed_emit', data: { picked: 'row-3' } }), { openArtifacts: 'embed_emit', data: { picked: 'row-3' } });
    assert.deepEqual(shellToHostOf({ openArtifact: 'embed_emit', data: [1, 'a'] }), { openArtifacts: 'embed_emit', data: [1, 'a'] });
    assert.deepEqual(pageEmbedOf({ openArtifacts: 'embed_emit', data: textOf(MAX_EMBED_EMIT_BYTES) }), { openArtifacts: 'embed_emit', data: textOf(MAX_EMBED_EMIT_BYTES) });
    assert.equal(pageEmbedOf({ openArtifacts: 'embed_emit', data: textOf(MAX_EMBED_EMIT_BYTES + 1) }), null);
    assert.equal(pageEmbedOf({ openArtifacts: 'embed_emit' }), null, 'no data is no message');
    const cycle: Record<string, unknown> = {};
    cycle.self = cycle;
    assert.equal(pageEmbedOf({ openArtifacts: 'embed_emit', data: cycle }), null);
    assert.equal(pageEmbedOf({ openArtifacts: 'chrome_report', report: {} }), null, 'another message');
  });

  it('counts bytes, not characters, and makes what a structured clone carried plain', () => {
    // Three bytes each in UTF-8: a text of MAX/3 such characters is past the limit with its quotes.
    const wide = '€'.repeat(Math.floor(MAX_EMBED_EMIT_BYTES / 3));
    assert.equal(embedJsonOf(wide, MAX_EMBED_EMIT_BYTES), undefined);
    assert.equal(embedJsonOf(wide.slice(1), MAX_EMBED_EMIT_BYTES), wide.slice(1));
    assert.deepEqual(embedJsonOf({ at: new Date(0), map: new Map([[1, 2]]), gone: undefined }, 1000), { at: '1970-01-01T00:00:00.000Z', map: {} });
    assert.equal(embedJsonOf(undefined, 1000), undefined);
  });
});
