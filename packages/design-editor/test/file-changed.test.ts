import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import { answerFileChanged, awaitingAnswer, onFileChangedAnswer, resetFileChanged, takeAnswer, useFileChanged, waitForAnswer } from '../src/services/file-changed.ts';
import { useDocument } from '../src/state/document.ts';

describe('an artboard changed outside the editor', () => {
  let released: [string, string | null][] = [];
  beforeEach(() => {
    resetFileChanged();
    released = [];
    onFileChangedAnswer((board, hash) => released.push([board, hash]));
  });

  it('goes ahead at once when nothing is unsaved', () => {
    assert.equal(waitForAnswer('a.dc.html', 'h1', 'h0', 0), false);
    assert.equal(useFileChanged.getState().board, null);
  });

  it('waits for an answer while edits are unsaved, holding the artboard out of saves', () => {
    assert.equal(waitForAnswer('a.dc.html', 'h1', 'h0', 2), true);
    assert.equal(useFileChanged.getState().board, 'a.dc.html');
    assert.ok(awaitingAnswer('a.dc.html'));
    // A newer change while asking waits too, for the newest version.
    assert.equal(waitForAnswer('a.dc.html', 'h2', 'h0', 2), true);
    answerFileChanged('reload');
    assert.deepEqual(released, [['a.dc.html', 'h2']]);
    assert.equal(awaitingAnswer('a.dc.html'), false);
    assert.equal(useFileChanged.getState().board, null);
    // Applied again, it goes through with the answer.
    assert.equal(waitForAnswer('a.dc.html', 'h2', 'h0', 2), false);
    assert.equal(takeAnswer('a.dc.html'), 'reload');
    assert.equal(takeAnswer('a.dc.html'), undefined);
  });

  it('does not ask again about the version the answer took in', () => {
    waitForAnswer('a.dc.html', 'h1', 'h0', 1);
    answerFileChanged('keep');
    assert.equal(waitForAnswer('a.dc.html', 'h1', 'h0', 1), false);
    takeAnswer('a.dc.html');
    // A save sent before the merge comes back refused over the same version.
    assert.equal(waitForAnswer('a.dc.html', 'h1', 'h1', 1), false);
    assert.equal(useFileChanged.getState().board, null);
    // A newer version is a new question.
    assert.equal(waitForAnswer('a.dc.html', 'h2', 'h1', 1), true);
  });

  it('asks about one artboard at a time', () => {
    waitForAnswer('a.dc.html', 'h1', 'h0', 1);
    waitForAnswer('b.dc.html', 'h1', 'h0', 1);
    assert.equal(useFileChanged.getState().board, 'a.dc.html');
    answerFileChanged('keep');
    assert.equal(useFileChanged.getState().board, 'b.dc.html');
  });
});

describe('taking their version of an artboard', () => {
  const doc = () => useDocument.getState();
  const load = () => {
    doc().load({ title: 'T', readOnly: false, canvas: { text: '{}', hash: '1' }, boards: { 'a.dc.html': { text: '<p>A</p>', hash: 'a' } } });
    doc().editBoard('a.dc.html', { kind: 'source', text: '<p>Ours</p>' });
  };

  it('keeps our unsaved edits on top of theirs by default', () => {
    load();
    doc().remoteBoard('a.dc.html', '<p>Theirs</p>', 'b');
    assert.equal(doc().boards['a.dc.html']?.source, '<p>Ours</p>');
    assert.equal(doc().boards['a.dc.html']?.pending.length, 1);
  });

  it('drops them when asked to discard', () => {
    load();
    doc().remoteBoard('a.dc.html', '<p>Theirs</p>', 'b', undefined, 'discard');
    assert.deepEqual(doc().boards['a.dc.html'], { source: '<p>Theirs</p>', saved: '<p>Theirs</p>', hash: 'b', pending: [] });
  });
});
