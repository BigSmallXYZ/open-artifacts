import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { goToSite, inPortal } from '../src/lib/portal.ts';

/** A window, framed or not, that records where it was sent. */
function windowOf(framed: boolean) {
  const went: string[] = [];
  const win = {
    parent: undefined as unknown,
    open: (url: string, target: string, features: string) => (went.push(`open ${url} ${target} ${features}`), null),
    location: { assign: (url: string) => void went.push(`assign ${url}`) },
  };
  win.parent = framed ? {} : win;
  return { win: win as unknown as Parameters<typeof inPortal>[1], went };
}

describe('a site’s artifact in a portal', () => {
  const cloud = { user: null };

  it('opens the site’s other pages in a new tab, as they refuse the frame', () => {
    const { win, went } = windowOf(true);
    assert.equal(inPortal(cloud, win), true);
    goToSite('/', cloud, win);
    assert.deepEqual(went, ['open / _blank noopener']);
  });

  it('goes there in place from a tab of its own, and in an app that frames this computer’s Shell', () => {
    for (const [framed, boot] of [[false, cloud], [true, undefined]] as const) {
      const { win, went } = windowOf(framed);
      assert.equal(inPortal(boot, win), false);
      goToSite('/', boot, win);
      assert.deepEqual(went, ['assign /']);
    }
  });
});
