import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { LinkElement } from '@openartifactsai/whiteboard-core';
import { connectAskScale, connectionOverlay, offersConnection, withConnection } from '../src/lib/link-connection.ts';

const link = (preview?: LinkElement['preview']): LinkElement => ({ type: 'link', id: 'l1', x: 0, y: 0, href: 'open-artifacts://artifact/art_abcdef1234', ...(preview ? { preview } : {}) });
const shown = { w: 560, h: 360, editable: false };

describe('connecting a shown page to the board', () => {
  it('offers the switch for a shown plain page, or once a page asked, was turned down or is connected', () => {
    assert.equal(offersConnection(link(), 'page', true, false), false, 'a card shows no page to connect');
    assert.equal(offersConnection(link(shown), 'page', false, false), true);
    assert.equal(offersConnection(link(shown), 'slides', false, false), false);
    assert.equal(offersConnection(link(shown), 'slides', true, false), true);
    assert.equal(offersConnection(link(shown), 'slides', false, true), true);
    assert.equal(offersConnection(link({ ...shown, page: true }), 'docs', false, false), true);
  });

  it('asks only someone who can edit, after the page asked, until they answer; says when it is connected', () => {
    const base = { connected: false, asked: true, canEdit: true, locked: false, declined: false };
    assert.equal(connectionOverlay(base), 'ask');
    assert.equal(connectionOverlay({ ...base, asked: false }), undefined, 'a page that never asks is never asked about');
    assert.equal(connectionOverlay({ ...base, canEdit: false }), undefined);
    assert.equal(connectionOverlay({ ...base, locked: true }), undefined);
    assert.equal(connectionOverlay({ ...base, declined: true }), undefined, 'Not now holds');
    assert.equal(connectionOverlay({ ...base, connected: true, canEdit: false }), 'connected', 'viewers see it is connected');
  });

  it('scales the question to the card, never past twice its size', () => {
    assert.equal(connectAskScale(304, 134 + 46), 1);
    assert.equal(connectAskScale(304 * 4, 2000), 2);
    assert.ok(connectAskScale(152, 400) === 0.5);
  });

  it('connects and disconnects without touching the rest of the preview', () => {
    assert.deepEqual(withConnection({ ...shown, editable: true }, true), { w: 560, h: 360, editable: true, page: true });
    assert.deepEqual(withConnection({ ...shown, page: true }, false), shown);
  });
});
