/**
 * The gallery, the page's Gallery tab (under its title and tabs, in place of the library, as the settings are): a
 * search box, a tab for each source (all, installed, each marketplace, each connected site), the categories, and a
 * card for each template and type. A card opens its details (GalleryDetail.tsx). Under the cards: the marketplaces,
 * each with Refresh and Remove, Add marketplace…, and Make your own template (New type, on a built-in type).
 *
 * Each source is read on its own (useGallery.ts): one that cannot be read, or is slow, says so in its own tab with
 * Retry, and the others show at once. What a publisher wrote is text; pictures come only through the daemon.
 */
import type { MarketplaceView, TypesSite } from '@openartifactsai/protocol';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Dialog } from '../components/Dialog.tsx';
import type { Translate } from '../i18n.ts';
import { Icon, ICON, TypeIcon, typeStyle, isKnownType } from '../look.tsx';
import { NewTypeDialog } from '../settings/TypeDialogs.tsx';
import { SettingsButton, SettingsNote } from '../settings/primitives.tsx';
import { errorText, Tag, useSettings, whenText } from '../settings/shared.tsx';
import { usePage } from '../store.ts';
import { builtinName, cardFrom, GalleryDetail, standingText } from './GalleryDetail.tsx';
import { GalleryImage } from './GalleryImage.tsx';
import { addAnswerOf, categoriesOf, categoryName, filterCards, galleryCards, removeAnswerOf, type GalleryCard, type GalleryTab } from './logic.ts';
import { useGalleryData, type MarketState } from './useGallery.ts';

/** A source still reading after this long says it is slow (its own read still runs to the daemon's limit). */
const SLOW_MS = 8000;

/** Whether `loading` has gone on for longer than {@link SLOW_MS}. */
function useSlow(loading: boolean): boolean {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    setSlow(false);
    if (!loading) return;
    const timer = setTimeout(() => setSlow(true), SLOW_MS);
    return () => clearTimeout(timer);
  }, [loading]);
  return slow;
}

const hostOf = (address: string): string => {
  try {
    return new URL(address).host;
  } catch {
    return address;
  }
};

/** A card's picture: its first preview, else the look of the type it opens in, else a generic one. */
function CardArt({ card }: { card: GalleryCard }) {
  const base = card.base?.[0];
  const art = base && isKnownType(base) ? (
    <span className="oa-gcard-art" style={typeStyle(base)}>
      <TypeIcon type={base} size={34} />
    </span>
  ) : (
    <span className="oa-gcard-art">
      <Icon d={ICON.types} size={30} />
    </span>
  );
  return card.images[0] ? <GalleryImage route={card.images[0]} alt="" className="oa-gcard-img" fallback={art} /> : art;
}

function Card({ card, t, onOpen }: { card: GalleryCard; t: Translate; onOpen(): void }) {
  return (
    <li>
      <button type="button" className="oa-gcard" data-gallery-card={card.key} data-standing={card.standing} onClick={onOpen}>
        <span className="oa-gcard-pic">
          <CardArt card={card} />
        </span>
        <span className="oa-gcard-body">
          <span className="oa-gcard-name" dir="auto">
            {card.name}
          </span>
          <span className="oa-gcard-from">
            <span className="oa-gcard-key">{cardFrom(card, t)}</span>
            {card.source.kind === 'marketplace' && card.source.official && <Tag tone="accent">{t('gallery.official')}</Tag>}
          </span>
          {card.summary && (
            <span className="oa-gcard-line" dir="auto">
              {card.summary}
            </span>
          )}
          <span className="oa-set-tags">
            <Tag>{card.base ? t('gallery.opensIn', { types: card.base.map((id) => builtinName(t, id)).join(', ') }) : t('gallery.ownPage')}</Tag>
            <span className="oa-set-tag" data-testid="gallery-card-standing" data-tone={card.standing === 'update' ? 'accent' : card.standing === 'clash' ? 'warning' : undefined}>
              {standingText(card, t)}
            </span>
          </span>
          {card.publisher && (
            <span className="oa-gcard-by" dir="auto">
              {t('gallery.by', { name: card.publisher })}
            </span>
          )}
        </span>
      </button>
    </li>
  );
}

/** A source tab's head: what the source is, and why it could not be read (with Retry), or that it is slow. */
function SourceHead({ children, title, line, loading, error, onRetry, notes, t, ...rest }: {
  children?: ReactNode;
  title: ReactNode;
  line?: ReactNode;
  loading: boolean;
  error: string;
  onRetry(): void;
  notes?: readonly string[];
  t: Translate;
} & Record<`data-${string}`, string>) {
  const slow = useSlow(loading);
  return (
    <div className="oa-gsource" {...rest}>
      <h3 dir="auto">{title}</h3>
      {line && <p className="oa-gsource-line">{line}</p>}
      {children}
      {error && (
        <div className="oa-gsource-problem">
          <SettingsNote tone="danger" data-testid="gallery-source-error">
            {error}
          </SettingsNote>
          <SettingsButton disabled={loading} data-testid="gallery-retry" onClick={onRetry}>
            {loading ? t('loading') : t('gallery.retry')}
          </SettingsButton>
        </div>
      )}
      {loading && (
        <p className="oa-set-loading" role="status" data-testid="gallery-source-loading">
          <span className="oa-spinner" aria-hidden="true" />
          {slow ? t('gallery.slow', { name: typeof title === 'string' ? title : '' }) : t('loading')}
        </p>
      )}
      {notes && notes.length > 0 && (
        <details className="oa-gsource-notes" data-testid="gallery-source-notes">
          <summary>{t('gallery.notes')}</summary>
          <ul>
            {notes.map((note) => (
              <li key={note}>{note}</li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

/** Add marketplace: `owner/repo`, an address, or a folder; then what was read (its entries, its notes), or why not. */
function AddMarketDialog({ onClose, onAdded, onShow }: { onClose(): void; onAdded(): void; onShow(name: string): void }) {
  const { api, t } = useSettings();
  const [source, setSource] = useState('');
  const [as, setAs] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [added, setAdded] = useState<ReturnType<typeof addAnswerOf> | null>(null);
  const submit = async () => {
    if (busy || !source.trim()) return;
    setBusy(true);
    setError('');
    try {
      const answer = addAnswerOf(await api.call('marketplaces.add', { body: { source: source.trim(), ...(as.trim() ? { as: as.trim() } : {}) } }));
      setAdded(answer);
      onAdded();
    } catch (failure) {
      setError(t('gallery.addFailed', { error: errorText(failure) }));
    }
    setBusy(false);
  };
  return (
    <Dialog label={t('gallery.addTitle')} onClose={onClose} testId="gallery-add-dialog">
      <h2>{t('gallery.addTitle')}</h2>
      {added ? (
        <div className="oa-set-dialog-form">
          <p data-testid="gallery-add-done">{t('gallery.added', { name: added.marketplace?.name ?? '', count: String(added.entries) })}</p>
          {added.notes.length > 0 && (
            <ul className="oa-gnotes" data-testid="gallery-add-notes">
              {added.notes.map((note) => (
                <li key={note}>{note}</li>
              ))}
            </ul>
          )}
          <div className="oa-dialog-actions">
            <button type="button" className="oa-btn" onClick={onClose}>
              {t('dialog.close')}
            </button>
            {added.marketplace && (
              <button type="button" className="oa-btn" data-primary="true" data-testid="gallery-add-show" onClick={() => onShow(added.marketplace!.name)}>
                {t('gallery.show')}
              </button>
            )}
          </div>
        </div>
      ) : (
        <form
          className="oa-set-dialog-form"
          data-testid="gallery-add-form"
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          <p>{t('gallery.addHint')}</p>
          <label className="oa-set-field">
            <span className="oa-set-field-label">{t('gallery.addSource')}</span>
            <input className="oa-set-input" name="source" autoFocus value={source} placeholder="owner/repo" spellCheck={false} maxLength={2000} onChange={(event) => setSource(event.target.value)} />
          </label>
          <label className="oa-set-field">
            <span className="oa-set-field-label">{t('gallery.addAs')}</span>
            <input className="oa-set-input" name="as" value={as} spellCheck={false} maxLength={40} onChange={(event) => setAs(event.target.value.toLowerCase())} />
            <span className="oa-set-hint">{t('gallery.addAsHint')}</span>
          </label>
          {busy && (
            <p className="oa-set-loading" role="status">
              <span className="oa-spinner" aria-hidden="true" />
              {t('loading')}
            </p>
          )}
          {error && <SettingsNote tone="danger">{error}</SettingsNote>}
          <div className="oa-dialog-actions">
            <button type="button" className="oa-btn" onClick={onClose}>
              {t('dialog.cancel')}
            </button>
            <button type="submit" className="oa-btn" data-primary="true" data-testid="gallery-add-submit" disabled={busy || !source.trim()}>
              {t('gallery.add')}
            </button>
          </div>
        </form>
      )}
    </Dialog>
  );
}

/** Remove a marketplace, saying the types installed from it stay. */
function RemoveMarketDialog({ market, onClose, onRemoved }: { market: MarketplaceView; onClose(): void; onRemoved(): void }) {
  const { api, t } = useSettings();
  const showToast = usePage((s) => s.showToast);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const remove = async () => {
    setBusy(true);
    setError('');
    try {
      const out = removeAnswerOf(await api.call('marketplaces.remove', { body: { name: market.name } }));
      showToast(out.installed.length ? t('gallery.removedKept', { name: market.name, list: out.installed.join(', ') }) : t('gallery.removed', { name: market.name }));
      onRemoved();
    } catch (failure) {
      setBusy(false);
      setError(t('gallery.removeFailed', { name: market.name, error: errorText(failure) }));
    }
  };
  return (
    <Dialog label={t('gallery.removeTitle', { name: market.name })} onClose={onClose} testId="gallery-remove-dialog">
      <h2>{t('gallery.removeTitle', { name: market.name })}</h2>
      <p>{t('gallery.removeBody')}</p>
      {error && <SettingsNote tone="danger">{error}</SettingsNote>}
      <div className="oa-dialog-actions">
        <button type="button" className="oa-btn" onClick={onClose}>
          {t('dialog.cancel')}
        </button>
        <button type="button" className="oa-btn" data-danger="true" data-testid="gallery-remove-confirm" disabled={busy} onClick={() => void remove()}>
          {t('gallery.remove')}
        </button>
      </div>
    </Dialog>
  );
}

/** The view. `canCreate`: the page can start a session (a card's New from this). */
export function GalleryView({ canCreate }: { canCreate: boolean }) {
  const { t, lang } = useSettings();
  const at = usePage((s) => s.gallery);
  const install = usePage((s) => s.galleryInstall);
  const openGallery = usePage((s) => s.openGallery);
  const data = useGalleryData();
  const [tab, setTab] = useState<GalleryTab>('all');
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('');
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<MarketplaceView | null>(null);
  const [making, setMaking] = useState(false);

  const markets = data.markets ?? [];
  const sites: TypesSite[] = data.sites.sites?.sites ?? [];
  const cards = useMemo(
    () =>
      galleryCards({
        markets: markets.map((view) => ({ view: data.entries[view.name]?.view ?? view, entries: data.entries[view.name]?.entries ?? [] })),
        sites,
        locals: data.types.data?.types ?? [],
        lang,
      }),
    [markets, data.entries, sites, data.types.data, lang],
  );
  const named = (id: string) => categoryName(id, lang);
  // A tab whose source is gone (a marketplace removed) gives way to All.
  const tabs: GalleryTab[] = ['all', 'installed', ...markets.map((m) => `market:${m.name}` as const), ...sites.map((s) => `site:${s.remote}` as const)];
  const shownTab: GalleryTab = tabs.includes(tab) ? tab : 'all';
  const inTab = filterCards(cards, { tab: shownTab, query: '', category: '' });
  const categories = categoriesOf(inTab);
  const shown = filterCards(cards, { tab: shownTab, query, category: categories.includes(category) ? category : '', categoryName: named });

  const open = at ? cards.find((card) => card.key === at) : undefined;
  const settled = data.markets !== null && Object.values(data.entries).every((m) => m.status !== 'loading') && data.sites.loading === null && !data.types.loading;
  const missing = !!at && !open && settled;
  const unread = markets.filter((m) => data.entries[m.name]?.status === 'error').length + sites.filter((s) => s.error).length;
  const loadingNames = markets.filter((m) => data.entries[m.name]?.status === 'loading').map((m) => m.name);

  const market = shownTab.startsWith('market:') ? markets.find((m) => m.name === shownTab.slice('market:'.length)) : undefined;
  const marketState: MarketState | undefined = market ? data.entries[market.name] : undefined;
  const site = shownTab.startsWith('site:') ? sites.find((s) => s.remote === shownTab.slice('site:'.length)) : undefined;

  const tabLabel = (id: GalleryTab): string => {
    if (id === 'all') return t('gallery.all');
    if (id === 'installed') return t('gallery.installed');
    return id.slice(id.indexOf(':') + 1);
  };
  const tabState = (id: GalleryTab): string | undefined => {
    if (id.startsWith('market:')) return data.entries[id.slice('market:'.length)]?.status;
    if (id.startsWith('site:')) {
      const remote = id.slice('site:'.length);
      if (data.sites.loading === '*' || data.sites.loading === remote) return 'loading';
      return sites.find((s) => s.remote === remote)?.error ? 'error' : 'ready';
    }
    return undefined;
  };

  return (
    <div className="oa-gallery" data-testid="gallery">
      <div className="oa-gallery-top">
        <label className="oa-search oa-gallery-search">
          <Icon d={ICON.search} size={14} />
          <input type="search" data-testid="gallery-search" aria-label={t('gallery.search')} placeholder={t('gallery.search')} value={query} onChange={(event) => setQuery(event.target.value)} />
          {query && (
            <button type="button" aria-label={t('search.clear')} onClick={() => setQuery('')}>
              <Icon d={ICON.clear} size={12} />
            </button>
          )}
        </label>
      </div>
      <nav className="oa-gallery-sources" aria-label={t('gallery.sources')}>
        {tabs.map((id) => {
          const state = tabState(id);
          const official = id.startsWith('market:') && markets.find((m) => `market:${m.name}` === id)?.official;
          return (
            <button key={id} type="button" className="oa-gsrc" data-gallery-tab={id} data-state={state} aria-current={id === shownTab ? 'page' : undefined} onClick={() => setTab(id)}>
              {id.startsWith('site:') && <Icon d={ICON.globe} size={12} />}
              {tabLabel(id)}
              {official && <span className="oa-gsrc-mark">{t('gallery.official')}</span>}
              {state === 'loading' && <span className="oa-spinner" aria-hidden="true" />}
              {state === 'error' && <span className="oa-gsrc-problem" aria-hidden="true" />}
            </button>
          );
        })}
      </nav>
      {categories.length > 1 && (
        <div className="oa-gallery-cats" role="group" aria-label={t('gallery.categories')}>
          {['', ...categories].map((id) => (
            <button key={id || 'any'} type="button" className="oa-gcat" data-gallery-category={id} aria-pressed={(categories.includes(category) ? category : '') === id} onClick={() => setCategory(id)}>
              {id ? named(id) : t('gallery.anyCategory')}
            </button>
          ))}
        </div>
      )}
      {data.listError && (
        <div className="oa-gsource-problem">
          <SettingsNote tone="danger">{t('couldNotLoad', { error: data.listError })}</SettingsNote>
          <SettingsButton onClick={data.load}>{t('gallery.retry')}</SettingsButton>
        </div>
      )}
      {missing && (
        <SettingsNote tone="warning" data-testid="gallery-missing">
          {t('gallery.missing', { entry: at! })}
        </SettingsNote>
      )}
      {market && marketState && (
        <SourceHead
          data-gallery-market={market.name}
          title={market.title ?? market.name}
          line={
            <>
              {market.official && <Tag tone="accent">{t('gallery.official')}</Tag>}
              <span className="oa-gsource-from">
                {marketState.view.at ? t('gallery.marketSource', { source: marketState.view.sourceText, at: marketState.view.at }) : t('gallery.marketNeverRead', { source: marketState.view.sourceText })}
              </span>
              {marketState.view.readAt && <span className="oa-gsource-from"> · {whenText(marketState.view.readAt, lang, t)}</span>}
            </>
          }
          loading={marketState.status === 'loading'}
          error={marketState.status === 'error' ? t('gallery.sourceFailed', { name: market.name, error: marketState.error }) : ''}
          onRetry={() => data.loadMarket(market, true)}
          notes={marketState.notes}
          t={t}
        >
          {market.description && (
            <p className="oa-gsource-about" dir="auto">
              {market.description}
            </p>
          )}
        </SourceHead>
      )}
      {site && (
        <SourceHead
          data-connected-site={site.remote}
          title={t('connectedSiteTitle', { name: site.remote, host: hostOf(site.host) })}
          line={`${t('connectedSiteNote')} ${t('packageThirdParty')}`}
          loading={data.sites.loading === '*' || data.sites.loading === site.remote}
          error={site.error ? t('gallery.sourceFailed', { name: site.remote, error: site.error }) : ''}
          onRetry={() => data.sites.load(site.remote)}
          t={t}
        />
      )}
      {shownTab === 'all' && unread > 0 && (
        <p className="oa-gallery-status" data-testid="gallery-unread">
          {t('gallery.unread', { count: String(unread) })}
        </p>
      )}
      {(shownTab === 'all' || shownTab === 'installed') && loadingNames.length > 0 && (
        <p className="oa-set-loading" role="status">
          <span className="oa-spinner" aria-hidden="true" />
          {t('gallery.loadingSource', { name: loadingNames.join(', ') })}
        </p>
      )}
      {shown.length ? (
        <ul className="oa-gallery-grid" data-testid="gallery-cards">
          {shown.map((card) => (
            <Card key={card.key} card={card} t={t} onOpen={() => openGallery(card.key)} />
          ))}
        </ul>
      ) : (
        <p className="oa-gallery-empty" data-testid="gallery-empty">
          {inTab.length ? t('gallery.noMatch') : t('gallery.empty')}
        </p>
      )}
      <section className="oa-gallery-foot" aria-label={t('gallery.markets')}>
        <div className="oa-gallery-foot-head">
          <h2 className="oa-section-title">{t('gallery.markets')}</h2>
          <span className="oa-gallery-foot-actions">
            <SettingsButton data-testid="gallery-add-market" onClick={() => setAdding(true)}>
              <Icon d={ICON.plus} size={12} />
              {t('gallery.addMarket')}
            </SettingsButton>
            <SettingsButton data-testid="gallery-make-own" onClick={() => setMaking(true)}>
              <Icon d={ICON.types} size={12} />
              {t('gallery.makeOwn')}
            </SettingsButton>
          </span>
        </div>
        <p className="oa-set-hint">{t('gallery.marketsHint')}</p>
        {data.markets !== null && !markets.length && <p className="oa-set-hint">{t('gallery.noMarkets')}</p>}
        <ul className="oa-gmarkets">
          {markets.map((m) => {
            const state = data.entries[m.name];
            return (
              <li key={m.name} className="oa-gmarket" data-gallery-market-row={m.name}>
                <span className="oa-gmarket-text">
                  <span className="oa-gmarket-name">
                    {m.name}
                    {m.official && <Tag tone="accent">{t('gallery.official')}</Tag>}
                  </span>
                  <span className="oa-set-hint oa-set-wrap">{state?.view.sourceText || m.sourceText}</span>
                </span>
                <SettingsButton data-testid="gallery-market-refresh" disabled={state?.status === 'loading'} onClick={() => data.loadMarket(m, true)}>
                  <Icon d={ICON.refresh} size={12} />
                  {t('gallery.refresh')}
                </SettingsButton>
                <SettingsButton variant="danger" data-testid="gallery-market-remove" onClick={() => setRemoving(m)}>
                  {t('gallery.remove')}
                </SettingsButton>
              </li>
            );
          })}
        </ul>
        {data.sites.sites && !sites.length && (
          <p data-connected-sites="none" className="oa-set-hint">
            {t('connectedSitesNone')}
          </p>
        )}
        {data.sites.error && (
          <div className="oa-gsource-problem">
            <SettingsNote tone="danger">{t('connectedSitesFailed', { error: data.sites.error })}</SettingsNote>
            <SettingsButton disabled={data.sites.loading !== null} onClick={() => data.sites.load()}>
              {t('gallery.retry')}
            </SettingsButton>
          </div>
        )}
      </section>
      {open && (
        <GalleryDetail
          key={open.key}
          card={open}
          market={open.source.kind === 'marketplace' ? data.entries[open.source.name] : undefined}
          canCreate={canCreate}
          install={install}
          onClose={() => openGallery('')}
          onDone={data.standingChanged}
        />
      )}
      {adding && (
        <AddMarketDialog
          onClose={() => setAdding(false)}
          onAdded={data.load}
          onShow={(name) => {
            setAdding(false);
            setTab(`market:${name}`);
          }}
        />
      )}
      {removing && (
        <RemoveMarketDialog
          market={removing}
          onClose={() => setRemoving(null)}
          onRemoved={() => {
            setRemoving(null);
            data.load();
          }}
        />
      )}
      {making && <NewTypeDialog template onClose={() => setMaking(false)} onMade={data.types.again} />}
    </div>
  );
}
