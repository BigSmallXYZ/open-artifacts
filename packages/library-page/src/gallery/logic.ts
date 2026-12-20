/**
 * The gallery's data: the daemon's marketplace answers read defensively, made into cards with the connected sites'
 * types and the person's own, in the page's language where a type has its words in it, and what the view filters them
 * by (a search, a source tab, a category). Also the new tiles' order (the templates used last first). Pure (no DOM, no
 * fetch), so it runs under `node --test`.
 *
 * Everything a publisher wrote (a marketplace's title, an entry's name, summary, description, tags, author, their
 * translations) stays text, cut to a length here: the view never draws it as HTML or Markdown. Pictures are only ever
 * the daemon's `marketplaces.image` routes, never an address a publisher wrote.
 */

import {
  BUILTIN_TYPE_IDS,
  GALLERY_CATEGORIES,
  i18nFor,
  MARKETPLACE_NAME,
  parseEntryKey,
  parseMarketplaceInstallSource,
  SITE_TYPE_STANDINGS,
  type GalleryEntry,
  type ManifestAuthor,
  type ManifestI18n,
  type MarketplaceErrorCode,
  type MarketplaceSource,
  type MarketplaceView,
  type SiteTypeStanding,
  type TypeScope,
  type TypesSite,
  type TypesSiteType,
  type TypeView,
} from '@openartifactsai/protocol';
import type { PageArtifact, TypeTile } from '../library/routes.ts';

/** How long each publisher-written field may be on a card or in the details (longer is cut, with an ellipsis). */
export const GALLERY_TEXT_LIMITS = Object.freeze({ name: 80, summary: 200, description: 1000, tag: 40, tags: 12, author: 120, title: 120, note: 500 });

/** The most pictures an entry shows (a marketplace's limit is 6 previews, then the icon). */
const IMAGES_MAX = 7;
/** The most languages of an entry's words kept. */
const LANGUAGES_MAX = 20;

const str = (value: unknown): value is string => typeof value === 'string';
const record = (value: unknown): Record<string, unknown> | null => (value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null);
const SCOPES: readonly TypeScope[] = ['project', 'user', 'extra', 'installed', 'builtin'];
const CODES: readonly MarketplaceErrorCode[] = ['unreachable', 'timeout', 'not_found', 'invalid', 'conflict', 'error'];

/** One line of a publisher's words: control characters out, spaces folded, cut to `max`. */
export function plainText(value: unknown, max: number): string {
  if (!str(value)) return '';
  // eslint-disable-next-line no-control-regex
  const flat = value.replace(/[\u0000-\u001f\u007f\u2028\u2029]+/g, ' ').replace(/\s+/g, ' ').trim();
  return flat.length > max ? `${flat.slice(0, max - 1).trimEnd()}…` : flat;
}

/** Several lines of a publisher's words (a description): line breaks kept, other control characters out, cut to `max`. */
export function plainBlock(value: unknown, max: number): string {
  if (!str(value)) return '';
  // eslint-disable-next-line no-control-regex
  const clean = value.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0009\u000b-\u001f\u007f]+/g, ' ').trim();
  return clean.length > max ? `${clean.slice(0, max - 1).trimEnd()}…` : clean;
}

const words = (value: unknown, max: number, count: number): string[] =>
  (Array.isArray(value) ? value : []).map((v) => plainText(v, max)).filter(Boolean).slice(0, count);

/** A `marketplaces.image?name=&slug=&path=` route of the daemon's: its query, or null for anything else. */
export function imageQuery(route: unknown): { name: string; slug: string; path: string } | null {
  if (!str(route) || !route.startsWith('marketplaces.image?') || route.length > 1000) return null;
  const params = new URLSearchParams(route.slice('marketplaces.image?'.length));
  const name = params.get('name') ?? '';
  const slug = params.get('slug') ?? '';
  const path = params.get('path') ?? '';
  if (!MARKETPLACE_NAME.test(name) || !slug || !path) return null;
  return { name, slug, path };
}

/** The route again, from its query: the one form {@link imageQuery} reads. */
export const imageRoute = (q: { name: string; slug: string; path: string }): string =>
  `marketplaces.image?${new URLSearchParams({ name: q.name, slug: q.slug, path: q.path })}`;

function authorOf(value: unknown): ManifestAuthor | null {
  const v = record(value);
  if (!v) return null;
  const name = plainText(v.name, GALLERY_TEXT_LIMITS.author);
  return name ? { name, ...(str(v.url) ? { url: plainText(v.url, 300) } : {}) } : null;
}

function sourceOf(value: unknown): MarketplaceSource | null {
  const v = record(value);
  if (!v) return null;
  if (v.source === 'github' && str(v.repo)) return { source: 'github', repo: v.repo, ...(str(v.path) ? { path: v.path } : {}), ...(str(v.ref) ? { ref: v.ref } : {}) };
  if (v.source === 'url' && str(v.url)) return { source: 'url', url: v.url };
  if (v.source === 'directory' && str(v.path)) return { source: 'directory', path: v.path };
  return null;
}

/** One marketplace of `marketplaces` (or an answer's `marketplace`), or null when it is malformed. */
export function marketplaceViewOf(value: unknown): MarketplaceView | null {
  const v = record(value);
  if (!v || !str(v.name) || !MARKETPLACE_NAME.test(v.name)) return null;
  const source = sourceOf(v.source);
  if (!source) return null;
  const error = str(v.error) && v.error ? plainBlock(v.error, GALLERY_TEXT_LIMITS.note) : null;
  return {
    name: v.name,
    title: plainText(v.title, GALLERY_TEXT_LIMITS.title) || null,
    description: plainBlock(v.description, GALLERY_TEXT_LIMITS.summary) || null,
    owner: authorOf(v.owner),
    source,
    sourceText: plainText(v.sourceText, 300),
    official: v.official === true,
    at: str(v.at) && v.at ? plainText(v.at, 80) : null,
    readAt: str(v.readAt) && v.readAt ? v.readAt : null,
    entries: typeof v.entries === 'number' && Number.isFinite(v.entries) ? v.entries : null,
    error,
    code: error ? ((CODES as readonly unknown[]).includes(v.code) ? (v.code as MarketplaceErrorCode) : 'error') : null,
  };
}

/** `GET marketplaces`: the marketplaces, malformed ones left out. */
export function marketplacesOf(value: unknown): MarketplaceView[] {
  const list = record(value)?.marketplaces;
  return (Array.isArray(list) ? list : []).map(marketplaceViewOf).filter((m): m is MarketplaceView => m !== null);
}

const localOf = (value: unknown): GalleryEntry['local'] => {
  const v = record(value);
  if (!v || !str(v.id)) return null;
  return {
    id: v.id,
    version: str(v.version) ? v.version : null,
    scope: (SCOPES as readonly unknown[]).includes(v.scope) ? (v.scope as TypeScope) : 'user',
    ...(str(v.installedFrom) ? { installedFrom: v.installedFrom } : {}),
  };
};

/** The card's words of an `i18n` (`name`, `title`, `summary`, `description`, the gallery's), cut as the type's own. */
export function i18nOf(value: unknown): ManifestI18n | undefined {
  const v = record(value);
  if (!v) return undefined;
  const out: ManifestI18n = {};
  for (const [lang, raw] of Object.entries(v)) {
    if (Object.keys(out).length >= LANGUAGES_MAX) break;
    const w = record(raw);
    if (!w || !/^[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8}){0,2}$/.test(lang)) continue;
    const g = record(w.gallery);
    const one: ManifestI18n[string] = {};
    const name = plainText(w.name, GALLERY_TEXT_LIMITS.name);
    const title = plainText(w.title, GALLERY_TEXT_LIMITS.title);
    const summary = plainText(w.summary, GALLERY_TEXT_LIMITS.summary);
    const description = plainBlock(w.description, GALLERY_TEXT_LIMITS.description);
    if (name) one.name = name;
    if (title) one.title = title;
    if (summary) one.summary = summary;
    if (description) one.description = description;
    if (g) {
      const gTitle = plainText(g.title, GALLERY_TEXT_LIMITS.title);
      const gSummary = plainText(g.summary, GALLERY_TEXT_LIMITS.summary);
      const tags = words(g.tags, GALLERY_TEXT_LIMITS.tag, GALLERY_TEXT_LIMITS.tags);
      const gallery = { ...(gTitle ? { title: gTitle } : {}), ...(gSummary ? { summary: gSummary } : {}), ...(tags.length ? { tags } : {}) };
      if (Object.keys(gallery).length) one.gallery = gallery;
    }
    if (Object.keys(one).length) out[lang] = one;
  }
  return Object.keys(out).length ? out : undefined;
}

/** One entry of `marketplaces.entries` or `marketplaces.search`, or null when it is malformed. */
export function galleryEntryOf(value: unknown): GalleryEntry | null {
  const v = record(value);
  if (!v || !str(v.key) || !str(v.slug) || !str(v.marketplace) || !str(v.uid) || !str(v.version)) return null;
  const key = parseEntryKey(v.key);
  if (!key || key.slug !== v.slug || key.marketplace !== v.marketplace) return null;
  const images = (Array.isArray(v.preview) ? v.preview : []).filter((route): route is string => imageQuery(route) !== null).slice(0, IMAGES_MAX);
  const base = Array.isArray(v.base) ? v.base.filter(str).slice(0, 8) : null;
  const i18n = i18nOf(v.i18n);
  return {
    key: v.key,
    marketplace: v.marketplace,
    slug: v.slug,
    uid: v.uid,
    name: plainText(v.name, GALLERY_TEXT_LIMITS.name) || v.slug,
    version: plainText(v.version, 40),
    description: plainBlock(v.description, GALLERY_TEXT_LIMITS.description),
    title: plainText(v.title, GALLERY_TEXT_LIMITS.title) || null,
    summary: plainText(v.summary, GALLERY_TEXT_LIMITS.summary) || null,
    category: plainText(v.category, 40) || null,
    tags: words(v.tags, GALLERY_TEXT_LIMITS.tag, GALLERY_TEXT_LIMITS.tags),
    needs: words(v.needs, GALLERY_TEXT_LIMITS.tag, GALLERY_TEXT_LIMITS.tags),
    related: words(v.related, 64, GALLERY_TEXT_LIMITS.tags),
    series: plainText(v.series, GALLERY_TEXT_LIMITS.tag) || null,
    base: base && base.length ? base : null,
    author: authorOf(v.author),
    license: plainText(v.license, 60) || null,
    homepage: plainText(v.homepage, 300) || null,
    // What a start asks for is the start form's (it reads the installed type's own).
    inputs: [],
    templates: [],
    capabilities: words(v.capabilities, 80, 50),
    network: words(v.network, 200, 50),
    preview: images,
    icon: imageQuery(v.icon) ? (v.icon as string) : null,
    ...(i18n ? { i18n } : {}),
    standing: (SITE_TYPE_STANDINGS as readonly unknown[]).includes(v.standing) ? (v.standing as SiteTypeStanding) : 'new',
    local: localOf(v.local),
  };
}

/** `GET marketplaces.entries`: the marketplace as it stands, its entries, and the notes of its last read. */
export function entriesAnswerOf(value: unknown): { marketplace: MarketplaceView | null; entries: GalleryEntry[]; notes: string[] } {
  const v = record(value) ?? {};
  return {
    marketplace: marketplaceViewOf(v.marketplace),
    entries: (Array.isArray(v.entries) ? v.entries : []).map(galleryEntryOf).filter((e): e is GalleryEntry => e !== null),
    notes: words(v.notes, GALLERY_TEXT_LIMITS.note, 20),
  };
}

/** `POST marketplaces.add` (and `marketplaces.update {name}`): the marketplace as now read, its count, its notes. */
export function addAnswerOf(value: unknown): { marketplace: MarketplaceView | null; entries: number; notes: string[] } {
  const v = record(value) ?? {};
  return {
    marketplace: marketplaceViewOf(v.marketplace),
    entries: typeof v.entries === 'number' && Number.isFinite(v.entries) ? v.entries : 0,
    notes: words(v.notes, GALLERY_TEXT_LIMITS.note, 20),
  };
}

/** `POST marketplaces.remove`: the one removed, and the types installed from it (they stay). */
export function removeAnswerOf(value: unknown): { removed: string; installed: string[] } {
  const v = record(value) ?? {};
  return { removed: str(v.removed) ? v.removed : '', installed: words(v.installed, 64, 200) };
}

// ---- cards ----------------------------------------------------------------------------------------------------------

/** Where a card comes from: a marketplace, a connected site, or this computer only. */
export type GallerySource = { kind: 'marketplace'; name: string; official: boolean } | { kind: 'site'; remote: string; host: string } | { kind: 'local' };

/** One card of the gallery: a marketplace entry, a connected site's type, or a type of this computer's of neither. */
export interface GalleryCard {
  /** Unique among the cards: an entry's `<slug>@<marketplace>`, `site:<remote>/<id>`, `local:<id>`. */
  key: string;
  source: GallerySource;
  /** The slug (an entry), the id (a site's type, a local one). */
  id: string;
  uid: string | null;
  /** In the page's language where the type has its words in it, else its own. */
  name: string;
  /** The card's one line. */
  summary: string;
  description: string;
  /** Its own words, when the ones above are a translation: the search finds those too. */
  also: string[];
  /** Who published it (an entry's author, a site's publisher), or null. */
  publisher: string | null;
  /** A {@link GALLERY_CATEGORIES} id: an unknown or missing one is `other`. */
  category: string;
  tags: string[];
  /** A template's built-in types; null for a type with a page of its own. */
  base: string[] | null;
  /** `marketplaces.image` routes: the previews, else the icon. */
  images: string[];
  version: string | null;
  standing: SiteTypeStanding;
  /** The type of this computer it is matched with, as the daemon matched it. */
  local: { id: string; version: string | null; scope: TypeScope; installedFrom?: string } | null;
  capabilities: string[];
  network: string[];
  entry?: GalleryEntry;
  site?: TypesSiteType;
  type?: TypeView;
}

const CATEGORY_IDS = new Set(GALLERY_CATEGORIES.map((c) => c.id));

/** A category as the gallery files it: a known id, else `other`. */
export const galleryCategoryOf = (category: unknown): string => (str(category) && CATEGORY_IDS.has(category) ? category : 'other');

/** The card's words in `lang` from a type's `i18n`, each falling back to its own. */
function wordsIn(
  i18n: ManifestI18n | undefined,
  lang: string,
  own: { name: string; title: string | null; summary: string | null; description: string; tags: string[] },
): { name: string; summary: string; description: string; tags: string[]; also: string[] } {
  const w = i18nFor(i18n, lang);
  const line = (...choices: Array<string | null | undefined>) => choices.find((c) => c && c.trim()) ?? '';
  const name = plainText(w.name, GALLERY_TEXT_LIMITS.name) || own.name;
  const summary = plainText(line(w.gallery?.summary, w.summary, w.gallery?.title, w.title, own.summary, own.title, own.description), GALLERY_TEXT_LIMITS.summary);
  const description = plainBlock(w.description, GALLERY_TEXT_LIMITS.description) || own.description;
  const tags = w.gallery?.tags?.length ? words(w.gallery.tags, GALLERY_TEXT_LIMITS.tag, GALLERY_TEXT_LIMITS.tags) : own.tags;
  const also = Object.keys(w).length ? [own.name, own.title ?? '', own.summary ?? '', own.description, ...own.tags].filter(Boolean) : [];
  return { name, summary, description, tags, also };
}

/** A marketplace entry's card, in `lang`. */
export function entryCard(entry: GalleryEntry, market?: Pick<MarketplaceView, 'official'>, lang = 'en'): GalleryCard {
  const said = wordsIn(entry.i18n, lang, { name: entry.name, title: entry.title, summary: entry.summary, description: entry.description, tags: entry.tags });
  return {
    key: entry.key,
    source: { kind: 'marketplace', name: entry.marketplace, official: market?.official === true },
    id: entry.slug,
    uid: entry.uid,
    ...said,
    publisher: entry.author?.name ?? null,
    category: galleryCategoryOf(entry.category),
    base: entry.base,
    images: entry.preview.length ? entry.preview : entry.icon ? [entry.icon] : [],
    version: entry.version,
    standing: entry.standing,
    local: entry.local,
    capabilities: entry.capabilities,
    network: entry.network,
    entry,
  };
}

/** A connected site's type's card. Sites list no category, translations or pictures. */
export function siteCard(type: TypesSiteType, site: Pick<TypesSite, 'remote' | 'host'>): GalleryCard {
  return {
    key: `site:${site.remote}/${type.id}`,
    source: { kind: 'site', remote: site.remote, host: site.host },
    id: type.id,
    uid: type.uid,
    name: plainText(type.name, GALLERY_TEXT_LIMITS.name) || type.id,
    summary: plainText(type.description, GALLERY_TEXT_LIMITS.summary),
    description: plainBlock(type.description, GALLERY_TEXT_LIMITS.description),
    also: [],
    publisher: type.publisher.name ? plainText(type.publisher.name, GALLERY_TEXT_LIMITS.author) : null,
    category: 'other',
    tags: [],
    base: null,
    images: [],
    version: type.version,
    standing: type.standing,
    local: type.local ? { id: type.local.id, version: type.local.version, scope: type.local.scope, ...(type.local.installedFrom ? { installedFrom: type.local.installedFrom } : {}) } : null,
    capabilities: type.capabilities,
    network: type.network,
    site: type,
  };
}

/** A built-in type (by its scope or source, or by its id where the host sent neither). */
export const isBuiltin = (type: { id: string; scope?: string; source?: string }): boolean =>
  type.scope === 'builtin' || type.source === 'builtin' || (type.scope === undefined && type.source === undefined && BUILTIN_TYPE_IDS.includes(type.id));

/** A type of this computer's own (not built in), as a card of its own, in `lang`. */
export function localCard(type: TypeView, lang = 'en'): GalleryCard {
  const own = {
    name: plainText(type.title, GALLERY_TEXT_LIMITS.name) || type.id,
    title: plainText(type.gallery?.title, GALLERY_TEXT_LIMITS.title) || null,
    summary: plainText(type.summary ?? type.gallery?.summary, GALLERY_TEXT_LIMITS.summary) || null,
    description: plainBlock(type.description, GALLERY_TEXT_LIMITS.description),
    tags: words(type.gallery?.tags, GALLERY_TEXT_LIMITS.tag, GALLERY_TEXT_LIMITS.tags),
  };
  return {
    key: `local:${type.id}`,
    source: { kind: 'local' },
    id: type.id,
    uid: type.uid ?? null,
    ...wordsIn(i18nOf(type.i18n), lang, own),
    publisher: type.author?.name ? plainText(type.author.name, GALLERY_TEXT_LIMITS.author) : null,
    category: galleryCategoryOf(type.category ?? type.gallery?.category),
    base: type.base?.length ? type.base : null,
    images: [],
    version: type.version,
    standing: 'installed',
    local: { id: type.id, version: type.version, scope: type.scope, ...(type.installedFrom ? { installedFrom: type.installedFrom } : {}) },
    capabilities: type.capabilities ?? [],
    network: type.network ?? [],
    type,
  };
}

/**
 * Every card, in `lang`: each marketplace's entries (in the order the marketplaces are listed), each site's types,
 * then this computer's own types that none of them is (matched by uid, or by the id an entry or a site's type is
 * installed as). Built-in types are never cards. A type found twice (a project's shadowed copy) is one card.
 */
export function galleryCards(input: {
  markets: ReadonlyArray<{ view: Pick<MarketplaceView, 'official'>; entries: readonly GalleryEntry[] }>;
  sites: readonly TypesSite[];
  locals: readonly TypeView[];
  lang?: string;
}): GalleryCard[] {
  const lang = input.lang ?? 'en';
  const cards: GalleryCard[] = [];
  for (const market of input.markets) for (const entry of market.entries) cards.push(entryCard(entry, market.view, lang));
  for (const site of input.sites) for (const type of site.types) cards.push(siteCard(type, site));
  const same = cards.filter((c) => c.local && c.standing !== 'clash');
  const uids = new Set(same.map((c) => c.uid).filter(str));
  const ids = new Set(same.map((c) => c.local!.id));
  const seen = new Set<string>();
  for (const type of input.locals) {
    if (isBuiltin(type) || seen.has(type.id) || ids.has(type.id) || (type.uid && uids.has(type.uid))) continue;
    seen.add(type.id);
    cards.push(localCard(type, lang));
  }
  return cards;
}

// ---- what the view shows --------------------------------------------------------------------------------------------

/** A source tab: all, the installed ones, one marketplace (`market:<name>`), one connected site (`site:<remote>`). */
export type GalleryTab = 'all' | 'installed' | `market:${string}` | `site:${string}`;

/** On this computer: installed, an update waiting, published from here, or a type of its own. */
export const isInstalledCard = (card: Pick<GalleryCard, 'standing' | 'local'>): boolean =>
  card.local !== null && (card.standing === 'installed' || card.standing === 'update' || card.standing === 'published-here');

/** Whether a card is under a source tab. */
export function inTab(card: GalleryCard, tab: GalleryTab): boolean {
  if (tab === 'all') return true;
  if (tab === 'installed') return isInstalledCard(card);
  if (tab.startsWith('market:')) return card.source.kind === 'marketplace' && card.source.name === tab.slice('market:'.length);
  return card.source.kind === 'site' && card.source.remote === tab.slice('site:'.length);
}

/** Whether every word of `query` is in the card's name, line, description, tags, category, id, publisher or own words. */
export function matchesQuery(card: GalleryCard, query: string, categoryName: (id: string) => string = (id) => id): boolean {
  const asked = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!asked.length) return true;
  const text = [card.name, card.summary, card.description, card.id, card.key, card.publisher ?? '', card.category, categoryName(card.category), ...card.tags, ...(card.base ?? []), ...card.also]
    .join('\n')
    .toLowerCase();
  return asked.every((word) => text.includes(word));
}

/** The cards a tab, a search and a category (`''`: any) leave. */
export function filterCards(cards: readonly GalleryCard[], o: { tab: GalleryTab; query: string; category: string; categoryName?: (id: string) => string }): GalleryCard[] {
  return cards.filter((card) => inTab(card, o.tab) && (!o.category || card.category === o.category) && matchesQuery(card, o.query, o.categoryName));
}

/** The categories some of `cards` are in, in the gallery's order (`other` last). */
export function categoriesOf(cards: readonly GalleryCard[]): string[] {
  const present = new Set(cards.map((c) => c.category));
  return GALLERY_CATEGORIES.map((c) => c.id).filter((id) => present.has(id));
}

/** A category's name in the page's language (Simplified Chinese for `zh*`, English otherwise). */
export function categoryName(id: string, lang: string): string {
  const known = GALLERY_CATEGORIES.find((c) => c.id === id);
  if (!known) return id;
  return lang.toLowerCase().startsWith('zh') ? known.zh : known.en;
}

/**
 * What the card's button does here, by how it stands:
 * - `install`: not here yet;
 * - `update`: the type installed from this same source, updated in place (`types.update {id, sha256}`); `reinstall`:
 *   a newer version of the same type that came from elsewhere, installed from here under its id. The details say
 *   what either changes from the copy here;
 * - `install-as`: its id is another type's here: installed under another id;
 * - `none`: installed, or published from this computer.
 */
export function cardOffer(card: Pick<GalleryCard, 'standing' | 'local' | 'source' | 'id' | 'site'>): 'install' | 'update' | 'reinstall' | 'install-as' | 'none' {
  switch (card.standing) {
    case 'new':
      return 'install';
    case 'clash':
      return 'install-as';
    case 'update': {
      const from = card.local?.installedFrom;
      if (card.local?.scope !== 'installed' || !from) return 'reinstall';
      if (card.source.kind === 'marketplace') {
        const was = parseMarketplaceInstallSource(from);
        return was && was.marketplace === card.source.name && was.slug === card.id ? 'update' : 'reinstall';
      }
      if (card.source.kind === 'site') return card.site && from === card.site.page ? 'update' : 'reinstall';
      return 'update';
    }
    default:
      return 'none';
  }
}

/**
 * The id Uninstall takes for a card: the installed type it is here (`types.uninstall {id}`), or null: not here, another
 * type's id (a clash), or a type that was not installed as a package (a project's, one made here, a published one).
 */
export const removableId = (card: Pick<GalleryCard, 'standing' | 'local'>): string | null =>
  card.local !== null && card.standing !== 'clash' && card.local.scope === 'installed' ? card.local.id : null;

/** What a card's `types.preview` is asked with: its entry, or a site's type's page; null for a type of this computer's. */
export function previewBody(card: Pick<GalleryCard, 'entry' | 'site'>, as?: string): { entry: string; as?: string } | { url: string; as?: string } | null {
  const named = as?.trim() ? { as: as.trim() } : {};
  if (card.entry) return { entry: card.entry.key, ...named };
  if (card.site) return { url: card.site.page, ...named };
  return null;
}

// ---- the new tiles --------------------------------------------------------------------------------------------------

/**
 * When each type was last used to make an artifact, by tile id: the newest `createdAt` of the artifacts made with it
 * as a template (`template.slug`), or of it (a type with its own page).
 */
export function lastUsed(artifacts: readonly Pick<PageArtifact, 'type' | 'createdAt' | 'template'>[]): Map<string, number> {
  const out = new Map<string, number>();
  const note = (id: string, at: number) => {
    if (Number.isFinite(at) && at > (out.get(id) ?? -Infinity)) out.set(id, at);
  };
  for (const a of artifacts) {
    const at = Date.parse(a.createdAt);
    if (a.template?.slug) note(a.template.slug, at);
    note(a.type, at);
  }
  return out;
}

/**
 * The new tiles: the built-in types (as given), then the installed templates and the person's own types, the ones used
 * last first (then the rest in the order given), at most `room` of them; `more` counts the ones left out (the gallery's
 * Installed tab has them all).
 */
export function tileRow(tiles: readonly TypeTile[], artifacts: readonly Pick<PageArtifact, 'type' | 'createdAt' | 'template'>[], room: number): { builtin: TypeTile[]; own: TypeTile[]; more: number } {
  const builtin = tiles.filter((tile) => isBuiltin(tile));
  const used = lastUsed(artifacts);
  const own = tiles
    .filter((tile) => !isBuiltin(tile))
    .map((tile, at) => ({ tile, at, used: used.get(tile.id) ?? -Infinity }))
    .sort((a, b) => b.used - a.used || a.at - b.at)
    .map((x) => x.tile);
  const shown = own.slice(0, Math.max(0, room));
  return { builtin, own: shown, more: own.length - shown.length };
}

/** A tile's name in `lang` (a type's `i18n`), else its own title. */
export const tileTitle = (tile: Pick<TypeTile, 'title' | 'i18n'>, lang: string): string => plainText(i18nFor(tile.i18n, lang).name, GALLERY_TEXT_LIMITS.name) || tile.title;
