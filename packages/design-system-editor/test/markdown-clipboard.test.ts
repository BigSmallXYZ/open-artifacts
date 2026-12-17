import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { raised } from '../src/lib/markdown-clipboard.ts';

describe('pasted raised numbers', () => {
  it('writes digits and signs raised', () => {
    assert.equal(raised('3'), '\u00b3');
    assert.equal(raised('-12'), '\u207b\u00b9\u00b2');
    assert.equal(raised('\u22122'), '\u207b\u00b2');
    assert.equal(raised('a1'), 'a\u00b9', 'letters stay as they are');
  });
});
