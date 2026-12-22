import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { chosenLanguage, keepLanguage, LANGUAGE_ATTRIBUTE, LANGUAGE_KEY, viewerLanguage } from '../src/lib/language.ts';

/** A window of which only what the language is read from is there. */
const win = (marked: string | null, kept: string | null, browser = 'fr-FR') => ({
  document: { documentElement: { getAttribute: (name: string) => (name === LANGUAGE_ATTRIBUTE ? marked : null) } },
  localStorage: { getItem: (key: string) => (key === LANGUAGE_KEY ? kept : null) },
  navigator: { language: browser },
});

describe('the language of the pages', () => {
  it('is the one the daemon wrote on the page, else the one kept in this browser, else the browser’s own', () => {
    assert.equal(viewerLanguage(win('zh-CN', 'en')), 'zh-CN');
    assert.equal(viewerLanguage(win(null, 'pt-BR')), 'pt-BR');
    assert.equal(viewerLanguage(win(null, null)), 'fr-FR');
    assert.equal(viewerLanguage({}), 'en');
    assert.equal(chosenLanguage(win(null, null)), null);
  });

  it('keeps a site’s choice in this browser, and forgets it', () => {
    const kept = new Map<string, string>();
    const browser = { localStorage: { setItem: (key: string, value: string) => void kept.set(key, value), removeItem: (key: string) => void kept.delete(key) } };
    keepLanguage('zh-CN', browser);
    assert.deepEqual([...kept], [[LANGUAGE_KEY, 'zh-CN']]);
    keepLanguage(null, browser);
    assert.equal(kept.size, 0);
  });

  it('takes no value the pages have no words for, and survives storage that throws', () => {
    assert.equal(chosenLanguage(win('fr', 'xx')), null);
    const blocked = { ...win(null, null), localStorage: { getItem: () => { throw new Error('blocked'); } } };
    assert.equal(chosenLanguage(blocked), null);
    assert.equal(viewerLanguage(blocked), 'fr-FR');
  });
});
