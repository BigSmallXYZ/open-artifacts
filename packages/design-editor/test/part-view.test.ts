import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { partFragment, partFrame, partOf, partPlays, readPartView } from '../src/lib/part-view.ts';

// #196: a canvas framed by another page at one artboard shows that artboard alone.

const index = {
  pages: [{ id: 'flows', name: 'User Flows' }],
  boards: {
    'Phone.dc.html': { is_interactive: true },
    'Poster.dc.html': {},
    'Sticker.dc.html': { is_interactive: true, frameless: true },
    'screens/Sign In.dc.html': { is_interactive: true },
  },
};

const framed = (search: string, hash: string) => ({ parent: {}, location: { search, hash } });

describe('the part view', () => {
  it('is asked for only in a frame, with design_view=part, at one artboard', () => {
    assert.equal(readPartView(framed('?design_view=part', '#artboard-poster')), true);
    assert.equal(readPartView(framed('?open_artifacts_shell=x&design_view=part', '#play-phone')), true);
    assert.equal(readPartView(framed('?design_view=part', '#page-flows')), false);
    assert.equal(readPartView(framed('?design_view=part', '')), false);
    assert.equal(readPartView(framed('', '#artboard-poster')), false);
    const top = { location: { search: '?design_view=part', hash: '#artboard-poster' } } as { parent?: unknown; location: { search: string; hash: string } };
    top.parent = top;
    assert.equal(readPartView(top as { parent: unknown; location: { search: string; hash: string } }), false);
    // #201: a preview is the same view, asked for the same way (the Shell adds design_view=part at any level).
    assert.equal(readPartView(framed('?design_view=part', '#preview-phone')), true);
    assert.equal(readPartView(framed('', '#preview-phone')), false);
  });

  it('plays an interactive artboard with a frame, and shows any other still, whichever link named it', () => {
    assert.deepEqual(partOf('#artboard-phone', index), { path: 'Phone.dc.html', play: true, preview: false });
    assert.deepEqual(partOf('#play-phone', index), { path: 'Phone.dc.html', play: true, preview: false });
    assert.deepEqual(partOf('#play-poster', index), { path: 'Poster.dc.html', play: false, preview: false });
    assert.deepEqual(partOf('#artboard-sticker', index), { path: 'Sticker.dc.html', play: false, preview: false });
    assert.deepEqual(partOf('#artboard-sign-in', index), { path: 'screens/Sign In.dc.html', play: true, preview: false });
    assert.equal(partPlays({}), false);
  });

  // #201: a preview link shows the same, and says so.
  it('shows a preview link\'s artboard the same way, as a preview', () => {
    assert.deepEqual(partOf('#preview-phone', index), { path: 'Phone.dc.html', play: true, preview: true });
    assert.deepEqual(partOf('#preview-poster', index), { path: 'Poster.dc.html', play: false, preview: true });
    assert.equal(partOf('#preview-nowhere', index), null);
  });

  it('leaves the canvas as it is for a page or an artboard that is not there', () => {
    assert.equal(partOf('#page-flows', index), null);
    assert.equal(partOf('#artboard-nowhere', index), null);
    assert.equal(partOf('#comment-1', index), null);
  });

  it('tells where it is with the link that opens the same view again', () => {
    assert.equal(partFragment({ path: 'Phone.dc.html', play: true, preview: false }, index), '#play-phone');
    assert.equal(partFragment({ path: 'Poster.dc.html', play: false, preview: false }, index), '#artboard-poster');
    assert.equal(partFragment({ path: 'screens/Sign In.dc.html', play: true, preview: false }, index), '#play-screens-sign-in');
    assert.equal(partFragment({ path: 'Phone.dc.html', play: true, preview: true }, index), '#preview-phone');
    assert.equal(partFragment({ path: 'Poster.dc.html', play: false, preview: true }, index), '#preview-poster');
    for (const shown of [
      { path: 'Phone.dc.html', play: true, preview: false },
      { path: 'Poster.dc.html', play: false, preview: false },
      { path: 'Phone.dc.html', play: true, preview: true },
      { path: 'Poster.dc.html', play: false, preview: true },
    ]) {
      assert.deepEqual(partOf(partFragment(shown, index), index), shown);
    }
  });

  it('fits the artboard in the frame, centred and never enlarged; one that fills lays out at the frame', () => {
    assert.deepEqual(partFrame({ width: 390, height: 844 }, { width: 400, height: 422 }, true), { width: 390, height: 844, scale: 0.5, left: 102.5, top: 0 });
    assert.deepEqual(partFrame({ width: 200, height: 100 }, { width: 800, height: 600 }, false), { width: 200, height: 100, scale: 1, left: 300, top: 250 });
    assert.deepEqual(partFrame({ width: 1440, height: 900, expand: 'fill' }, { width: 800, height: 600 }, true), { width: 800, height: 600, scale: 1, left: 0, top: 0 });
    assert.equal(partFrame({ width: 1440, height: 900, expand: 'fill' }, { width: 800, height: 600 }, false).scale, 800 / 1440, 'a still artboard keeps its own layout');
  });
});
