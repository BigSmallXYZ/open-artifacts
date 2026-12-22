import assert from 'node:assert/strict';
import { it } from 'node:test';
import { dictionaryFor, formatLabel, languageOf, matchLanguage } from '../src/i18n/locale.ts';

it('selects a supported language by exact tag, then by language and script only', () => {
  assert.equal(matchLanguage('es-ES-u-nu-latn'), 'es-ES');
  assert.equal(matchLanguage('es-CO'), 'es-419');
  assert.equal(matchLanguage('ja'), 'ja-JP');
  assert.equal(matchLanguage('pt-PT'), 'pt-BR');
  for (const [tag, pack] of [['zh', 'zh-Hans'], ['zh-CN', 'zh-Hans'], ['zh-SG', 'zh-Hans'], ['zh-TW', 'zh-Hant'], ['zh-HK', 'zh-Hant']]) assert.equal(matchLanguage(tag!), pack, tag);
  for (const bad of ['', '../es', 'fr-Arab', 'en']) assert.equal(matchLanguage(bad), undefined);
});

it('respects the host, explicit language and frame order', () => {
  const frameName = JSON.stringify({ lang: 'ja' });
  assert.equal(languageOf({ search: '', frameName }), 'ja');
  assert.equal(languageOf({ search: '?lang=', frameName }), '');
  assert.equal(languageOf({ search: '?lang=de', frameName }), 'de');
  assert.equal(languageOf({ host: { lang: 'es' }, search: '?lang=de', frameName }), 'es');
  assert.equal(languageOf({ search: '', frameName: 'preview' }), undefined);
});

it('uses a supplied dictionary without fetching or falling through to a second pack', async () => {
  const load = async () => { throw new Error('unexpected read'); };
  const messages = { Save: 'OK' };
  for (const host of [{ lang: 'da', settled: messages }, { lang: 'da', words: Promise.resolve(messages) }]) {
    assert.deepEqual(await dictionaryFor({ search: '?lang=fr', host }, load), { lang: 'da', messages });
  }
  let read = false;
  assert.equal((await dictionaryFor({ search: '?lang=xx' }, async () => { read = true; })).lang, 'en');
  assert.equal(read, false);
});

it('recovers from incomplete, malformed and hanging language responses', async () => {
  for (const words of [{}, null, [], { Save: '' }, { Save: false }]) {
    assert.equal((await dictionaryFor({ search: '?lang=de' }, async () => words)).lang, 'en');
  }
  let cut = false;
  await dictionaryFor({ search: '?lang=ko' }, (_language, signal) => new Promise(() => {
    signal.addEventListener('abort', () => { cut = true; });
  }), 5);
  assert.equal(cut, true);
  assert.equal(formatLabel({ '{1} {2}': '{2} {1}' }, '{1} {2}', { 1: '$1', 2: '{1}' }), '{1} $1');
  assert.equal(formatLabel({ '{1} {2}': '{2} {2}' }, '{1} {2}', { 1: 'A', 2: 'B' }), 'A B');
  assert.equal(formatLabel({}, 'constructor'), 'constructor');
});
