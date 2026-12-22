/**
 * The menu of a right-click in the page (`context-menu.ts`): what the page's `context_menu` becomes, which rows show
 * for whom, what "Attach to chat" carries and what "Copy link" copies.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { attachElementOf, contextRows, placeAddress, placeLink, readContextMenu, type ContextMenuState } from '../src/shell/context-menu.ts';

const frame = { left: 0, top: 44, width: 800, height: 600 };
const card = {
  openArtifacts: 'context_menu',
  at: { x: 310, y: 120 },
  label: 'Webcam on Windows: video is lost after returning from the browser',
  place: { target: { id: 'bug-142', kind: 'listitem', label: 'Webcam on Windows', bounds: [300, 100, 180, 64] }, space: { kind: 'page', unit: 'px', width: 800, at: { file: 'index.html', view: 'board' } } },
  own: true,
  comments: true,
};

describe('a context_menu from the page', () => {
  it('is placed in the Shell’s viewport, under the bar, and kept inside the page’s box', () => {
    const menu = readContextMenu(card, frame)!;
    assert.deepEqual([menu.x, menu.y], [310, 164]);
    assert.equal(menu.whole, false);
    assert.equal(menu.own, true);
    assert.equal(menu.comments, true);
    assert.equal(menu.place.target?.id, 'bug-142');
    const far = readContextMenu({ ...card, at: { x: 5000, y: -20 } }, frame)!;
    assert.deepEqual([far.x, far.y], [800, 44]);
  });

  it('with no one thing is about the whole artifact, and carries no words of the page', () => {
    const menu = readContextMenu({ openArtifacts: 'context_menu', at: { x: 10, y: 10 }, whole: true, label: 'ignored', comments: true }, frame)!;
    assert.equal(menu.whole, true);
    assert.equal(menu.label, '');
    assert.deepEqual(menu.place, {});
    assert.equal(readContextMenu({ ...card, place: undefined }, frame)!.whole, true, 'no place: the page itself');
  });

  it('is refused without a point, and its words are cut', () => {
    assert.equal(readContextMenu({ openArtifacts: 'context_menu' }, frame), null);
    assert.equal(readContextMenu({ ...card, at: { x: 'a', y: 1 } }, frame), null);
    assert.equal(readContextMenu(null, frame), null);
    const long = readContextMenu({ ...card, label: 'x'.repeat(900), selection: `  two\n words ${'y'.repeat(900)}` }, frame)!;
    assert.equal(long.label.length, 200);
    assert.equal(long.selection.length, 200);
    assert.ok(long.selection.startsWith('two words '));
  });
});

describe('the rows', () => {
  const menu = readContextMenu(card, frame)!;
  it('in a browser tab: Comment, Ask and Copy link, and no Attach (there is no chat to attach to)', () => {
    assert.deepEqual(contextRows(menu, { mayComment: true, hostAttach: false, mayAsk: true }), ['comment', 'ask', 'copy']);
  });
  it('with an app that holds the chat: Attach too, and Ask even where the Ask pane is not offered', () => {
    assert.deepEqual(contextRows(menu, { mayComment: true, hostAttach: true, mayAsk: false }), ['comment', 'attach', 'ask', 'copy']);
  });
  it('a viewer, or a page that takes no comments: Copy link alone', () => {
    assert.deepEqual(contextRows(menu, { mayComment: false, hostAttach: false, mayAsk: false }), ['copy']);
    assert.deepEqual(contextRows({ comments: false }, { mayComment: true, hostAttach: false, mayAsk: false }), ['copy']);
  });
});

describe('what Attach carries', () => {
  it('an element by its own id, with its role, words, file, view and box', () => {
    assert.deepEqual(attachElementOf(readContextMenu(card, frame)!), {
      id: 'bug-142',
      role: 'listitem',
      label: 'Webcam on Windows',
      text: 'Webcam on Windows: video is lost after returning from the browser',
      file: 'index.html',
      view: 'board',
      box: { x: 300, y: 100, w: 180, h: 64 },
    });
  });
  it('an element with no id by the page’s selector for it; the whole artifact as nothing', () => {
    const bare = readContextMenu({ ...card, own: false, place: { target: { id: '#board > li:nth-of-type(3)' } } }, frame)!;
    assert.deepEqual(attachElementOf(bare), { selector: '#board > li:nth-of-type(3)', text: card.label });
    assert.equal(attachElementOf(readContextMenu({ at: { x: 1, y: 1 }, whole: true }, frame)!), undefined);
  });
});

describe('Copy link', () => {
  const at = (menu: ContextMenuState): string | null => new URL(placeLink('http://127.0.0.1:4800/a/art_1?close=0&toolbar=0&comment=c_9#old', menu)).searchParams.get('at');
  it('is the Shell’s address at the thing, in its view, without what belongs to this view of the artifact', () => {
    const menu = readContextMenu(card, frame)!;
    assert.equal(placeLink('http://127.0.0.1:4800/a/art_1?close=0&toolbar=0&comment=c_9#old', menu), 'http://127.0.0.1:4800/a/art_1?at=%23bug-142#board');
    assert.equal(placeAddress(menu), '#bug-142');
  });
  it('names an element with no id by its selector, and the whole artifact by nothing', () => {
    assert.equal(at(readContextMenu({ ...card, own: false, place: { target: { id: 'main > p:nth-of-type(2)' } } }, frame)!), 'main > p:nth-of-type(2)');
    assert.equal(placeLink('http://127.0.0.1:4800/a/art_1?close=0#x', readContextMenu({ at: { x: 1, y: 1 }, whole: true }, frame)!), 'http://127.0.0.1:4800/a/art_1');
  });
});
