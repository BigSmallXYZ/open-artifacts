/**
 * The home page's "Start from an official template", under the new tiles: one row of the official marketplace's
 * templates (as many as fit, never wrapping), each card as Templates shows it, and Browse all templates →. Shown only
 * with the official marketplace here, read well, listing something (`officialCards`): otherwise nothing at all, and
 * the new tiles keep their Browse templates… tile.
 *
 * It reads the marketplaces, then the official one's entries as last read (the daemon reads it from GitHub the first
 * time). A read that failed is not tried again until the page is shown again; one that worked is read again (no fetch)
 * when the library's types change or a template dialog installs something, so the cards say how they stand.
 *
 * On a narrow page (a side panel) the same templates are a list of rows instead (`HomeTemplateRows`): a picture, the
 * name with Official, its line, and Use, which does what a card's Use does.
 */
import type { GalleryEntry, MarketplaceView } from '@openartifactsai/protocol';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { SettingsApi } from '../api.ts';
import type { Translate } from '../i18n.ts';
import { usePage } from '../store.ts';
import { entriesAnswerOf, marketplacesOf, officialCards, rowColumns, templateCardView, type GalleryCard } from './logic.ts';
import { CardArt, OfficialMark, TemplateCard } from './TemplateCard.tsx';

/** The official marketplace's cards for the home page; null while unread, and when the section is not shown. */
export function useOfficialTemplates(api: SettingsApi | undefined, enabled: boolean, lang: string): { cards: GalleryCard[] | null; title: string | null } {
  const types = usePage((s) => s.types);
  const templateChanges = usePage((s) => s.templateChanges);
  const typesKey = useMemo(() => types.map((tile) => tile.id).join(' '), [types]);
  const [read, setRead] = useState<{ markets: MarketplaceView[]; marketplace: MarketplaceView | null; entries: GalleryEntry[] } | null>(null);
  const [failed, setFailed] = useState(false);
  const run = useRef(0);

  // Away from the home page (Templates, Settings, a folder): a read that failed is tried again on coming back.
  useEffect(() => {
    if (!enabled) setFailed(false);
  }, [enabled]);

  useEffect(() => {
    if (!api || !enabled || failed) return;
    const now = ++run.current;
    const fail = () => now === run.current && (setFailed(true), setRead(null));
    void (async () => {
      try {
        const markets = marketplacesOf(await api.call<unknown>('marketplaces'));
        const official = markets.find((m) => m.official);
        if (!official) return now === run.current && setRead({ markets, marketplace: null, entries: [] });
        const answer = entriesAnswerOf(await api.call<unknown>('marketplaces.entries', { query: { name: official.name } }));
        if (now !== run.current) return;
        // A read that failed is not tried again while the page stays: each try would ask GitHub again.
        if (answer.marketplace?.error) return fail();
        setRead({ markets, marketplace: answer.marketplace, entries: answer.entries });
      } catch {
        fail();
      }
    })();
  }, [api, enabled, failed, typesKey, templateChanges]);

  const cards = useMemo(() => (enabled && read ? officialCards(read.markets, read, lang) : null), [enabled, read, lang]);
  return { cards, title: read?.marketplace?.title ?? null };
}

/** The section. */
export function HomeTemplates({ cards, title, t, canCreate }: { cards: GalleryCard[]; title: string | null; t: Translate; canCreate: boolean }) {
  const openGallery = usePage((s) => s.openGallery);
  const startTemplate = usePage((s) => s.startTemplate);
  const list = useRef<HTMLUListElement>(null);
  const [columns, setColumns] = useState(4);

  useLayoutEffect(() => {
    const box = list.current;
    if (!box) return;
    // As many as `.oa-home-templates-row` fits (cards at least 240px wide, 20px apart).
    const measure = () => setColumns(rowColumns(box.clientWidth));
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(box);
    return () => observer.disconnect();
  }, []);

  return (
    <section className="oa-home-templates" data-testid="home-templates" aria-labelledby="oa-home-templates-title">
      <div className="oa-home-templates-head">
        <div className="oa-home-templates-words">
          <h2 id="oa-home-templates-title">{t('home.templates')}</h2>
          <p>{t('home.templatesLine')}</p>
        </div>
        <button type="button" className="oa-glink" data-testid="home-templates-all" onClick={() => openGallery()}>
          {t('home.templatesAll')}
        </button>
      </div>
      <ul ref={list} className="oa-home-templates-row" style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}>
        {cards.slice(0, columns).map((card) => (
          <TemplateCard
            key={card.key}
            card={card}
            view={templateCardView(card, () => title)}
            t={t}
            canUse={canCreate}
            onOpen={() => openGallery(card.key)}
            onUse={() => startTemplate(card, { marketTitle: title })}
          />
        ))}
      </ul>
    </section>
  );
}

/** How many official templates the narrow home lists. */
export const HOME_ROWS = 4;

/** The section on a narrow page: "Official templates", All templates ›, and a row for each of the first ones. */
export function HomeTemplateRows({ cards, title, t, canCreate }: { cards: GalleryCard[]; title: string | null; t: Translate; canCreate: boolean }) {
  const openGallery = usePage((s) => s.openGallery);
  const startTemplate = usePage((s) => s.startTemplate);
  return (
    <section className="oa-nsection" data-testid="narrow-templates" aria-labelledby="oa-narrow-templates-title">
      <div className="oa-nsection-head">
        <h2 id="oa-narrow-templates-title" className="oa-nsection-title">
          {t('home.templatesShort')}
        </h2>
        <button type="button" className="oa-nlink" data-testid="narrow-templates-all" onClick={() => openGallery()}>
          {t('home.templatesAllShort')}
        </button>
      </div>
      <ul className="oa-ntemplates">
        {cards.slice(0, HOME_ROWS).map((card) => {
          const view = templateCardView(card, () => title);
          return (
            <li key={card.key} className="oa-ntemplate" data-testid="narrow-template" data-gallery-card={card.key} data-standing={card.standing}>
              <button type="button" className="oa-ntemplate-open" onClick={() => openGallery(card.key)}>
                <span className="oa-ntemplate-pic">
                  <CardArt card={card} size={20} />
                </span>
                <span className="oa-ntemplate-text">
                  <span className="oa-ntemplate-name">
                    <span dir="auto">{card.name}</span>
                    {view.official && <OfficialMark t={t} />}
                  </span>
                  <span className="oa-ntemplate-line" dir="auto">
                    {card.summary}
                  </span>
                </span>
              </button>
              {canCreate && (
                <button type="button" className="oa-ntemplate-use" data-testid="template-use" aria-label={t('template.useNamed', { name: card.name })} onClick={() => startTemplate(card, { marketTitle: title })}>
                  {t('template.use')}
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
