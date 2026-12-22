/** A fork's build asks the registry for the media providers of the upstream release it is built on. */
import './helpers.ts';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { compareVersions } from '@openartifactsai/harness-kit';
import { releaseOf } from '../src/media/package.ts';

test('a fork build stands for the upstream release before it; any other version is itself', () => {
  assert.equal(releaseOf('0.34.2-conducti.1'), '0.34.1');
  assert.equal(releaseOf('0.34.2-conducti.12'), '0.34.1');
  assert.equal(releaseOf('1.0.1-conducti.3'), '1.0.0');
  assert.equal(releaseOf('0.34.1'), '0.34.1');
  assert.equal(releaseOf('0.35.0-beta.1'), '0.35.0-beta.1');
  assert.equal(releaseOf('0.35.0-conducti.1'), '0.35.0-conducti.1', 'no release before a .0: left as it is');
});

test('a fork build is newer than the release it is built on and older than the next one, and its builds are in order', () => {
  assert.ok(compareVersions('0.34.2-conducti.1', '0.34.1') > 0);
  assert.ok(compareVersions('0.34.2-conducti.1', '0.34.2') < 0);
  assert.ok(compareVersions('0.34.2-conducti.2', '0.34.2-conducti.1') > 0);
  assert.ok(compareVersions('0.34.2-conducti.10', '0.34.2-conducti.9') > 0);
  assert.ok(compareVersions('0.34.3-conducti.1', '0.34.2-conducti.9') > 0);
});
