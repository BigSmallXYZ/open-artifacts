/**
 * The gallery's parts that run without a DOM: how it reads the daemon's marketplace answers (a publisher's words stay
 * short text, pictures only the daemon's routes), the cards (in the page's language, falling back to a type's own
 * words), the tabs, the search and the categories, what a card's button does, the new tiles' order, the store's
 * gallery state, the routes the hosts forward, its words and its CSS.
 */
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { LIBRARY_ROUTES, type GalleryEntry, type TypesSite, type TypeView } from '@openartifactsai/protocol';
import type { PageApi } from '../src/api.ts';
import {
  addAnswerOf,
  cardOffer,
  categoriesOf,
  categoryName,
  entriesAnswerOf,
  filterCards,
  galleryCards,
  galleryEntryOf,
  imageQuery,
  imageRoute,
  lastUsed,
  localCard,
  marketplacesOf,
  plainBlock,
  plainText,
  previewBody,
  removableId,
  removeAnswerOf,
  tileRow,
  tileTitle,
  type GalleryCard,
} from '../src/gallery/logic.ts';
import { GALLERY_EN, GALLERY_PT_BR, GALLERY_ZH } from '../src/gallery/words.ts';
import { en, ptBR, zh } from '../src/i18n.ts';
import { SETTINGS_ROUTES } from '../src/library/index.ts';
import type { TypeTile } from '../src/library/routes.ts';
import { pageView } from '../src/library/shape.ts';
import { createPageStore, type PageHost } from '../src/store.ts';
import { PAGE_CSS } from '../src/styles.ts';

const IMG = (slug: string, path: string, name = 'team') => imageRoute({ name, slug, path });

/** An entry as the daemon answers it, with what a test changes. */
const rawEntry = (slug: string, more: Record<string, unknown> = {}, market = 'team') => ({
  key: `${slug}@${market}`,
  marketplace: market,
  slug,
  uid: `uid-${slug}`,
  name: slug,
  version: '1.0.0',
  description: `${slug} description`,
  title: null,
  summary: `${slug} in one line`,
  category: 'writing',
  tags: [],
  needs: [],
  related: [],
  series: null,
  base: ['slides'],
  author: { name: 'Team' },
  license: 'MIT',
  homepage: null,
  inputs: [],
  templates: [],
  capabilities: [],
  network: [],
  preview: [IMG(slug, 'preview/1.webp', market)],
  icon: null,
  standing: 'new',
  local: null,
  ...more,
});
const entry = (slug: string, more: Record<string, unknown> = {}, market = 'team') => galleryEntryOf(rawEntry(slug, more, market))!;
const market = (name: string, official = false) => ({ view: { official }, entries: [] as GalleryEntry[] });
const localType = (id: string, more: Partial<TypeView> = {}) =>
  ({ id, title: id, description: `${id} type`, scope: 'user', version: '0.1.0', capabilities: [], network: [], ...more }) as TypeView;
const site = (remote: string, types: TypesSite['types'], error: string | null = null): TypesSite => ({ remote, host: `https://${remote}.example`, types, error, code: error ? 'unreachable' : null });
const siteType = (id: string, more: Partial<TypesSite['types'][number]> = {}): TypesSite['types'][number] => ({
  id,
  uid: `uid-${id}`,
  name: id,
  version: '2.0.0',
  description: `${id} on the site`,
  visibility: 'org' as never,
  publisher: { id: 'u1', name: 'Ana' },
  mine: false,
  unpublished: false,
  sha256: 'f'.repeat(64),
  bytes: 10,
  capabilities: ['fetch'],
  network: ['https://api.example.com'],
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
  page: `https://cloud.example/t/${id}`,
  standing: 'new',
  local: null,
  ...more,
});

describe('gallery: what the daemon answers, read as text', () => {
  it('cuts a publisher’s words to a length, without control characters or markup taken as markup', () => {
    assert.equal(plainText('  a\u0000b\n\tc  ', 10), 'a b c');
    assert.equal(plainText('x'.repeat(20), 10), `${'x'.repeat(9)}…`);
    assert.equal(plainText(42, 10), '');
    assert.equal(plainText('<b>bold</b>', 40), '<b>bold</b>', 'kept as the characters it is: React writes it as text');
    assert.equal(plainBlock('one\r\ntwo\u0007', 40), 'one\ntwo');
  });

  it('takes only the daemon’s own marketplaces.image routes as pictures', () => {
    const route = IMG('translate', 'preview/1.webp');
    assert.deepEqual(imageQuery(route), { name: 'team', slug: 'translate', path: 'preview/1.webp' });
    for (const bad of ['https://evil.example/x.png', 'marketplaces.image?name=Bad_Name&slug=a&path=b', 'marketplaces.image?name=team&slug=a', 'types.icon?id=x', null, 5])
      assert.equal(imageQuery(bad), null, String(bad));
    const read = entry('translate', { preview: [route, 'https://evil.example/x.png', 'javascript:alert(1)'], icon: 'https://evil.example/i.png' });
    assert.deepEqual(read.preview, [route]);
    assert.equal(read.icon, null);
  });

  it('leaves out a malformed entry or marketplace, and reads the rest', () => {
    assert.equal(galleryEntryOf({ ...rawEntry('a'), key: 'a@other' }), null, 'its key must be its slug and marketplace');
    assert.equal(galleryEntryOf({ ...rawEntry('a'), uid: 3 }), null);
    assert.equal(galleryEntryOf('nope'), null);
    const answer = entriesAnswerOf({
      marketplace: { name: 'team', source: { source: 'directory', path: '/m' }, sourceText: '/m', official: false, at: null, readAt: null, entries: 2, error: 'Could not reach it.', code: 'weird' },
      entries: [rawEntry('a'), { key: 'bad' }, rawEntry('b', { standing: 'odd', name: 'x'.repeat(200) })],
      notes: ['one', 7, 'two'],
    });
    assert.equal(answer.marketplace?.code, 'error', 'an unknown code is a plain error');
    assert.deepEqual(answer.entries.map((e) => e.slug), ['a', 'b']);
    assert.equal(answer.entries[1]!.standing, 'new');
    assert.equal(answer.entries[1]!.name.length, 80);
    assert.deepEqual(answer.notes, ['one', 'two']);
    assert.deepEqual(
      marketplacesOf({ marketplaces: [{ name: 'ok', source: { source: 'github', repo: 'o/r' }, sourceText: 'o/r', official: true }, { name: 'Bad Name', source: { source: 'url', url: 'x' } }, { name: 'nosource' }] }).map((m) => [m.name, m.official]),
      [['ok', true]],
    );
    assert.deepEqual(addAnswerOf({ marketplace: null, entries: 'x', notes: ['n'] }), { marketplace: null, entries: 0, notes: ['n'] });
    assert.deepEqual(removeAnswerOf({ removed: 'team', installed: ['a', 9] }), { removed: 'team', installed: ['a'] });
  });

  it('keeps an entry’s words in other languages, cut as its own', () => {
    const read = entry('translate', { i18n: { 'zh-CN': { name: '翻译', summary: '一句话', description: 'x'.repeat(2000), gallery: { tags: ['写作', 3] } }, 'not a tag!': { name: 'x' }, fr: 'nope' } });
    assert.deepEqual(Object.keys(read.i18n ?? {}), ['zh-CN']);
    assert.equal(read.i18n!['zh-CN']!.description!.length, 1000);
    assert.deepEqual(read.i18n!['zh-CN']!.gallery?.tags, ['写作']);
  });
});

describe('gallery: cards', () => {
  const i18n = { 'zh-CN': { name: '翻译', summary: '把文章翻成中文', gallery: { tags: ['翻译'] } } };

  it('shows an entry in the page’s language, falling back to its own words, and finds it by either', () => {
    const translate = entry('translate', { name: 'Translate', summary: 'Translate an article', tags: ['writing'], i18n });
    const [zhCard] = galleryCards({ markets: [{ ...market('team'), entries: [translate] }], sites: [], locals: [], lang: 'zh-CN' });
    assert.equal(zhCard!.name, '翻译');
    assert.equal(zhCard!.summary, '把文章翻成中文');
    assert.deepEqual(zhCard!.tags, ['翻译']);
    assert.equal(zhCard!.description, 'translate description', 'no translation of it: its own');
    assert.ok(filterCards([zhCard!], { tab: 'all', query: 'translate article', category: '' }).length, 'its own words are found too');
    // zh-TW has none of its own: the same language in another region.
    const [tw] = galleryCards({ markets: [{ ...market('team'), entries: [translate] }], sites: [], locals: [], lang: 'zh-TW' });
    assert.equal(tw!.name, '翻译');
    const [fr] = galleryCards({ markets: [{ ...market('team'), entries: [translate] }], sites: [], locals: [], lang: 'fr' });
    assert.deepEqual([fr!.name, fr!.summary, fr!.tags], ['Translate', 'Translate an article', ['writing']]);
    const [enCard] = galleryCards({ markets: [{ ...market('team'), entries: [translate] }], sites: [], locals: [], lang: 'en' });
    assert.equal(enCard!.name, 'Translate');
    assert.deepEqual(enCard!.also, [], 'no translation: nothing else to search');
  });

  it('names the marketplace on every entry, and marks only an official one’s', () => {
    const cards = galleryCards({
      markets: [
        { view: { official: true }, entries: [entry('deck', {}, 'open-artifacts')] },
        { view: { official: false }, entries: [entry('deck', {}, 'team')] },
      ],
      sites: [],
      locals: [],
    });
    assert.deepEqual(cards.map((c) => [c.key, c.source.kind === 'marketplace' && c.source.official]), [
      ['deck@open-artifacts', true],
      ['deck@team', false],
    ]);
  });

  it('adds the sites’ types and this computer’s own, each once, never a built-in type', () => {
    const installed = entry('translate', { standing: 'installed', local: { id: 'translate', version: '1.0.0', scope: 'installed', installedFrom: 'team:translate@abc' } });
    const clash = entry('poll', { standing: 'clash', local: { id: 'poll', version: '0.1.0', scope: 'user' } });
    const cards = galleryCards({
      markets: [{ ...market('team'), entries: [installed, clash] }],
      sites: [site('cloud', [siteType('survey', { standing: 'installed', local: { id: 'survey-cloud', version: '2.0.0', scope: 'installed', installedFrom: 'https://cloud.example/t/survey' } })])],
      locals: [
        localType('translate', { uid: 'uid-translate', scope: 'installed' }),
        localType('survey-cloud', { uid: 'uid-survey', scope: 'installed' }),
        localType('poll'),
        localType('poll', { scope: 'project' }),
        localType('mine', { uid: 'uid-mine', base: ['docs'] }),
        localType('slides', { scope: 'builtin' }),
        localType('docs', { source: 'builtin' as never }),
      ],
    });
    assert.deepEqual(cards.map((c) => c.key), ['translate@team', 'poll@team', 'site:cloud/survey', 'local:poll', 'local:mine']);
    const mine = cards.find((c) => c.key === 'local:mine')!;
    assert.deepEqual([mine.standing, mine.base, mine.local?.id], ['installed', ['docs'], 'mine']);
  });

  it('a site’s type says who published it, what it may use and which sites it may reach', () => {
    const [card] = galleryCards({ markets: [], sites: [site('cloud', [siteType('survey')])], locals: [] });
    assert.deepEqual([card!.publisher, card!.capabilities, card!.network, card!.base, card!.category], ['Ana', ['fetch'], ['https://api.example.com'], null, 'other']);
  });

  it('a type of this computer’s shows in the page’s language too', () => {
    const card = localCard(localType('mine', { title: 'Mine', i18n: { zh: { name: '我的', summary: '自己的' } } as never }), 'zh-CN');
    assert.deepEqual([card.name, card.summary], ['我的', '自己的']);
  });
});

describe('gallery: tabs, search and categories', () => {
  const cards = galleryCards({
    markets: [
      { view: { official: true }, entries: [entry('deck', { category: 'presentations', name: 'Tech talk' }, 'open-artifacts'), entry('digest', { category: 'writing', name: 'Podcast digest', tags: ['audio'] }, 'open-artifacts')] },
      { view: { official: false }, entries: [entry('cards', { category: 'social', standing: 'installed', local: { id: 'cards', version: '1.0.0', scope: 'installed' } })] },
    ],
    sites: [site('cloud', [siteType('survey')])],
    locals: [localType('mine', { category: 'nonsense' } as never)],
  });
  const keys = (list: GalleryCard[]) => list.map((c) => c.key);

  it('a source tab: all, installed, one marketplace, one site', () => {
    assert.equal(filterCards(cards, { tab: 'all', query: '', category: '' }).length, 5);
    assert.deepEqual(keys(filterCards(cards, { tab: 'installed', query: '', category: '' })), ['cards@team', 'local:mine']);
    assert.deepEqual(keys(filterCards(cards, { tab: 'market:open-artifacts', query: '', category: '' })), ['deck@open-artifacts', 'digest@open-artifacts']);
    assert.deepEqual(keys(filterCards(cards, { tab: 'site:cloud', query: '', category: '' })), ['site:cloud/survey']);
  });

  it('every word of a search, in any field; a category, by its id or its name', () => {
    assert.deepEqual(keys(filterCards(cards, { tab: 'all', query: 'podcast AUDIO', category: '' })), ['digest@open-artifacts']);
    assert.deepEqual(keys(filterCards(cards, { tab: 'all', query: 'podcast deck', category: '' })), []);
    assert.deepEqual(keys(filterCards(cards, { tab: 'all', query: '', category: 'presentations' })), ['deck@open-artifacts']);
    assert.deepEqual(keys(filterCards(cards, { tab: 'all', query: '演示', category: '', categoryName: (id) => categoryName(id, 'zh-CN') })), ['deck@open-artifacts']);
  });

  it('lists the categories present, in the gallery’s order, an unknown one as other', () => {
    assert.deepEqual(categoriesOf(cards), ['writing', 'social', 'presentations', 'other']);
    assert.equal(categoryName('presentations', 'zh-CN'), '演示与汇报');
    assert.equal(categoryName('presentations', 'en'), 'Presentations and reports');
    assert.equal(categoryName('nope', 'en'), 'nope');
  });
});

describe('gallery: what a card’s button does', () => {
  const card = (more: Partial<GalleryCard>): GalleryCard => ({ ...galleryCards({ markets: [{ ...market('team'), entries: [entry('translate')] }], sites: [], locals: [] })[0]!, ...more });

  it('install a new one, install another under a clashing id, nothing for one installed', () => {
    assert.equal(cardOffer(card({})), 'install');
    assert.equal(cardOffer(card({ standing: 'clash', local: { id: 'translate', version: null, scope: 'user' } })), 'install-as');
    assert.equal(cardOffer(card({ standing: 'installed', local: { id: 'translate', version: '1.0.0', scope: 'installed' } })), 'none');
    assert.equal(cardOffer(card({ standing: 'published-here', local: { id: 'translate', version: '1.0.0', scope: 'user' } })), 'none');
  });

  it('update one installed from this same entry; reinstall one that came from elsewhere', () => {
    const from = (installedFrom?: string, scope: 'installed' | 'user' = 'installed') => card({ standing: 'update', local: { id: 'translate', version: '0.9.0', scope, ...(installedFrom ? { installedFrom } : {}) } });
    assert.equal(cardOffer(from('team:translate@abc123')), 'update');
    assert.equal(cardOffer(from('other:translate@abc123')), 'reinstall');
    assert.equal(cardOffer(from('https://cloud.example/t/translate')), 'reinstall');
    assert.equal(cardOffer(from(undefined)), 'reinstall');
    assert.equal(cardOffer(from('team:translate@abc123', 'user')), 'reinstall', 'a type of the person’s own is not updated in place');
    const [onSite] = galleryCards({ markets: [], sites: [site('cloud', [siteType('survey', { standing: 'update', local: { id: 'survey', version: '1.0.0', scope: 'installed', installedFrom: 'https://cloud.example/t/survey' } })])], locals: [] });
    assert.equal(cardOffer(onSite!), 'update');
  });

  it('uninstalls only the installed type a card is here: not another type of its id, nor one never installed as a package', () => {
    assert.equal(removableId(card({})), null, 'not here');
    assert.equal(removableId(card({ standing: 'installed', local: { id: 'translate', version: '1.0.0', scope: 'installed' } })), 'translate');
    assert.equal(removableId(card({ standing: 'installed', local: { id: 'translate-team', version: '1.0.0', scope: 'installed' } })), 'translate-team', 'under the id it was installed as');
    assert.equal(removableId(card({ standing: 'update', local: { id: 'translate', version: '0.9.0', scope: 'installed' } })), 'translate');
    assert.equal(removableId(card({ standing: 'clash', local: { id: 'translate', version: null, scope: 'installed' } })), null, 'another type’s id');
    assert.equal(removableId(card({ standing: 'published-here', local: { id: 'translate', version: '1.0.0', scope: 'user' } })), null);
    assert.equal(removableId(card({ standing: 'installed', local: { id: 'translate', version: '1.0.0', scope: 'project' } })), null);
    assert.equal(removableId(localCard(localType('mine'))), null, 'a type made on this computer');
    assert.equal(removableId(localCard({ ...localType('got'), scope: 'installed', source: 'installed' })), 'got');
  });

  it('reads a package by its entry or its site page, under another id when asked', () => {
    const c = card({});
    assert.deepEqual(previewBody(c), { entry: 'translate@team' });
    assert.deepEqual(previewBody(c, '  translate-team '), { entry: 'translate@team', as: 'translate-team' });
    const [onSite] = galleryCards({ markets: [], sites: [site('cloud', [siteType('survey')])], locals: [] });
    assert.deepEqual(previewBody(onSite!), { url: 'https://cloud.example/t/survey' });
    assert.equal(previewBody(localCard(localType('mine'))), null);
  });
});

describe('gallery: the new tiles', () => {
  const tile = (id: string, more: Partial<TypeTile> = {}): TypeTile => ({ id, title: id, description: '', scope: 'user', ...more });
  const tiles = [tile('slides', { scope: 'builtin' }), tile('docs', { scope: 'builtin' }), tile('translate', { scope: 'installed', base: ['docs'] }), tile('deck', { scope: 'installed', base: ['slides'] }), tile('mine'), tile('poll')];
  const made = (type: string, createdAt: string, template?: string) => ({ type, createdAt, ...(template ? { template: { slug: template, uid: null, name: null, installed: true } } : {}) });

  it('built-in types first, then the templates and own types used last, as many as the row holds', () => {
    const artifacts = [made('docs', '2026-12-01T00:00:00Z', 'translate'), made('slides', '2026-12-10T00:00:00Z', 'deck'), made('mine', '2026-12-05T00:00:00Z'), made('docs', '2026-12-11T00:00:00Z')];
    assert.deepEqual([...lastUsed(artifacts)].sort(), [
      ['deck', Date.parse('2026-12-10T00:00:00Z')],
      ['docs', Date.parse('2026-12-11T00:00:00Z')],
      ['mine', Date.parse('2026-12-05T00:00:00Z')],
      ['slides', Date.parse('2026-12-10T00:00:00Z')],
      ['translate', Date.parse('2026-12-01T00:00:00Z')],
    ]);
    const row = tileRow(tiles, artifacts, 3);
    assert.deepEqual(row.builtin.map((t) => t.id), ['slides', 'docs']);
    assert.deepEqual(row.own.map((t) => t.id), ['deck', 'mine', 'translate']);
    assert.equal(row.more, 1);
    assert.deepEqual(tileRow(tiles, [], 2).own.map((t) => t.id), ['translate', 'deck'], 'none used yet: in the order given');
    assert.deepEqual(tileRow(tiles, artifacts, 0).own, []);
  });

  it('the artifact list keeps the template an artifact was made with', () => {
    const view = pageView({ id: 'a', type: 'docs', title: 'A', createdAt: '2026-12-01T00:00:00Z', updatedAt: '2026-12-01T00:00:00Z', template: { slug: 'translate', uid: 'u1' } } as never, 'test');
    assert.deepEqual(view.template, { slug: 'translate', uid: 'u1', name: null, installed: false });
    const none = pageView({ id: 'b', type: 'docs', title: 'B', createdAt: '2026-12-01T00:00:00Z', updatedAt: '2026-12-01T00:00:00Z', template: { slug: 5 } } as never, 'test');
    assert.equal(none.template, undefined);
  });

  it('a template tile’s name is in the page’s language', () => {
    assert.equal(tileTitle(tile('translate', { title: 'Translate', i18n: { 'zh-CN': { name: '翻译' } } }), 'zh-CN'), '翻译');
    assert.equal(tileTitle(tile('translate', { title: 'Translate', i18n: { 'zh-CN': { name: '翻译' } } }), 'pt-BR'), 'Translate');
  });
});

describe('gallery state in the store', () => {
  const store = () =>
    createPageStore({
      api: { list: async () => ({ artifacts: [], types: [] }), events: () => () => {} } as unknown as PageApi,
      host: { canCreate: () => false, visible: () => true } as unknown as PageHost,
      t: (key) => key,
      eventDelayMs: 0,
    });

  it('opens the gallery, a card’s details, the details a link asked to install; the settings and the gallery take turns', () => {
    const page = store();
    assert.deepEqual([page.getState().gallery, page.getState().galleryInstall], [null, false]);
    page.getState().openGallery();
    assert.equal(page.getState().gallery, '');
    page.getState().openGallery('translate@team', { install: true });
    assert.deepEqual([page.getState().gallery, page.getState().galleryInstall], ['translate@team', true]);
    page.getState().openGallery('translate@team');
    assert.equal(page.getState().galleryInstall, false, 'opening it again asks no install');
    page.getState().openSettings('types');
    assert.deepEqual([page.getState().settings, page.getState().gallery], ['types', null]);
    page.setState({ menuFor: 'a', dialog: { kind: 'rename', artifact: { id: 'a' } } as never });
    page.getState().openGallery();
    assert.deepEqual([page.getState().settings, page.getState().gallery, page.getState().menuFor, page.getState().dialog], [null, '', null, null]);
    page.getState().closeGallery();
    assert.equal(page.getState().gallery, null);
  });
});

describe('gallery routes, words and CSS', () => {
  it('every marketplace route is in the settings routes, so each host forwards it', () => {
    const market = Object.values(LIBRARY_ROUTES).filter((route) => route.startsWith('marketplaces'));
    assert.equal(market.length, 7);
    for (const route of market) assert.ok(route in SETTINGS_ROUTES, route);
    assert.equal(SETTINGS_ROUTES['marketplaces.image'], 'GET');
    assert.equal(SETTINGS_ROUTES['marketplaces.add'], 'POST');
  });

  it('has its words in every language, with the same placeholders, in the page’s words', () => {
    const holes = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
    for (const [key, text] of Object.entries(GALLERY_ZH)) {
      const english = (GALLERY_EN as Record<string, string>)[key];
      const portuguese = (GALLERY_PT_BR as Record<string, string>)[key];
      assert.ok(english && portuguese, key);
      assert.deepEqual(holes(english), holes(text), key);
      assert.deepEqual(holes(portuguese), holes(text), key);
      assert.equal((zh as Record<string, string>)[key], text, key);
      assert.equal((en as Record<string, string>)[key], english, key);
      assert.equal((ptBR as Record<string, string>)[key], portuguese, key);
    }
    assert.deepEqual(Object.keys(GALLERY_EN).sort(), Object.keys(GALLERY_ZH).sort());
    assert.deepEqual(Object.keys(GALLERY_PT_BR).sort(), Object.keys(GALLERY_ZH).sort());
  });

  it('styles every gallery class the view draws', () => {
    const GALLERY = fileURLToPath(new URL('../src/gallery', import.meta.url));
    const used = new Set<string>();
    for (const name of readdirSync(GALLERY).filter((n) => n.endsWith('.tsx'))) {
      const text = readFileSync(join(GALLERY, name), 'utf8');
      for (const m of text.matchAll(/className=(?:"([^"]*)"|\{([^}]*)\})/g)) {
        for (const c of (m[1] ?? m[2] ?? '').matchAll(/oa-g[a-z-]+/g)) used.add(c[0]);
      }
    }
    assert.ok(used.size > 20, `only ${used.size} classes found`);
    const missing = [...used].filter((c) => !new RegExp(`\\.${c}(?![a-z-])`).test(PAGE_CSS));
    assert.deepEqual(missing, []);
    assert.match(PAGE_CSS, /\.oa-tile\[data-browse=true\]/);
  });
});
