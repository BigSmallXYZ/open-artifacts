/**
 * A card's details: its pictures, what it is and who published it, where it comes from (the marketplace's repository
 * and commit, or the site), its version, what it may use and which sites it may reach (as the install confirmation
 * words them), and its SKILL.md in full, read when the details open (`types.preview`, which also stages the package).
 * Then Install, Update, Install under another id, and New from this.
 *
 * Install and Update go through the confirmation Settings → Types shows ({@link Preview}): an update reads its source
 * again and says what changes. Nothing is installed until the person confirms; a link that asks to install an entry
 * only opens that confirmation.
 */
import type { TypePackagePreview } from '@openartifactsai/protocol';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Dialog } from '../components/Dialog.tsx';
import { isKey, type Translate } from '../i18n.ts';
import { Icon, ICON } from '../look.tsx';
import { SettingsButton, SettingsNote } from '../settings/primitives.tsx';
import { errorText, Tag, useSettings } from '../settings/shared.tsx';
import { Preview } from '../settings/TypeDialogs.tsx';
import { usePage } from '../store.ts';
import { GalleryImage } from './GalleryImage.tsx';
import { cardOffer, categoryName, previewBody, type GalleryCard } from './logic.ts';
import type { MarketState } from './useGallery.ts';

/** A built-in type's name in the page's words. */
export const builtinName = (t: Translate, id: string): string => {
  const key = `type.${id}`;
  return isKey(key) ? t(key) : id;
};

/** How a card stands here, in words: installed under another id says which. */
export function standingText(card: Pick<GalleryCard, 'standing' | 'local' | 'id'>, t: Translate): string {
  if (card.standing === 'installed' && card.local && card.local.id !== card.id) return t('gallery.installedAs', { id: card.local.id });
  return t(`gallery.standing.${card.standing}` as const);
}

/** Where a card comes from, in one line: `slug@marketplace`, the site, or this computer. */
export function cardFrom(card: Pick<GalleryCard, 'source' | 'id'>, t: Translate): string {
  if (card.source.kind === 'marketplace') return `${card.id}@${card.source.name}`;
  if (card.source.kind === 'site') return `${card.id} · ${card.source.remote}`;
  return `${card.id} · ${t('gallery.local')}`;
}

/** An id to suggest for an entry whose id another type has here: `<id>-<where it comes from>`. */
export function otherId(card: Pick<GalleryCard, 'source' | 'id'>): string {
  const from = card.source.kind === 'marketplace' ? card.source.name : card.source.kind === 'site' ? card.source.remote : 'copy';
  return `${card.id}-${from}`.toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/-+/g, '-').slice(0, 64).replace(/-$/, '');
}

const hostOf = (address: string): string => {
  try {
    return new URL(address).host;
  } catch {
    return address;
  }
};

function Fact({ label, children, testId }: { label: string; children: ReactNode; testId?: string }) {
  return (
    <div className="oa-set-fact">
      <span>{label}</span>
      <span data-testid={testId} dir="auto">
        {children}
      </span>
    </div>
  );
}

/** The pictures, one at a time, with the previous and next and a dot for each. */
function Pictures({ images, t }: { images: readonly string[]; t: Translate }) {
  const [at, setAt] = useState(0);
  const n = images.length;
  const shown = Math.min(at, n - 1);
  const label = (i: number) => t('gallery.picture', { n: String(i + 1), count: String(n) });
  return (
    <div className="oa-gshow" data-testid="gallery-pictures" data-at={shown}>
      <div className="oa-gshow-frame">
        <GalleryImage key={images[shown]} route={images[shown]!} alt={label(shown)} className="oa-gshow-img" fallback={<span className="oa-gshow-empty" aria-hidden="true" />} />
      </div>
      {n > 1 && (
        <div className="oa-gshow-nav">
          <button type="button" className="oa-gshow-step" aria-label={t('gallery.prev')} data-testid="gallery-picture-prev" onClick={() => setAt((shown - 1 + n) % n)}>
            ‹
          </button>
          <span className="oa-gshow-dots">
            {images.map((route, i) => (
              <button key={route} type="button" className="oa-gshow-dot" aria-label={label(i)} aria-current={i === shown ? 'true' : undefined} onClick={() => setAt(i)} />
            ))}
          </span>
          <button type="button" className="oa-gshow-step" aria-label={t('gallery.next')} data-testid="gallery-picture-next" onClick={() => setAt((shown + 1) % n)}>
            ›
          </button>
        </div>
      )}
    </div>
  );
}

/** Its SKILL.md, read with the package when the details open. */
type SkillRead = { status: 'loading' } | { status: 'ready'; preview: TypePackagePreview } | { status: 'error'; error: string } | { status: 'none' };

/** The confirmation on screen: the preview of what installs (or updates), and how. */
type Confirming = { preview: TypePackagePreview; mode: 'install' | 'update'; as?: string };

export function GalleryDetail({
  card,
  market,
  canCreate,
  install,
  onClose,
  onDone,
}: {
  card: GalleryCard;
  /** The card's marketplace as last read (its source and commit), for one from a marketplace. */
  market?: MarketState;
  canCreate: boolean;
  /** Open at the install confirmation (a link asked for it): still the person's to confirm. */
  install: boolean;
  onClose(): void;
  /** Something was installed or updated: how the cards stand is read again. */
  onDone(): void;
}) {
  const { api, t, lang } = useSettings();
  const tiles = usePage((s) => s.types);
  const begin = usePage((s) => s.begin);
  const showToast = usePage((s) => s.showToast);
  const offer = cardOffer(card);
  const [asId, setAsId] = useState(() => (offer === 'install-as' ? otherId(card) : ''));
  const [skill, setSkill] = useState<SkillRead>({ status: 'loading' });
  const [confirming, setConfirming] = useState<Confirming | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const latest = useRef(0);

  /** Reads the package (its SKILL.md, and the staged bytes an install takes), under `as` when given. */
  const readSkill = async (as?: string): Promise<TypePackagePreview | null> => {
    const body = previewBody(card, as);
    if (!body) {
      setSkill({ status: 'none' });
      return null;
    }
    const run = ++latest.current;
    setSkill({ status: 'loading' });
    try {
      const preview = await api.call<TypePackagePreview>('types.preview', { body });
      if (run === latest.current) setSkill({ status: 'ready', preview });
      return preview;
    } catch (failure) {
      if (run === latest.current) setSkill({ status: 'error', error: errorText(failure) });
      return null;
    }
  };

  /**
   * To the confirmation: for an update, the source read again (with what changes); else the package read for the id
   * it installs as (`read`: the one just read, when the state has not caught up with it yet).
   */
  const ask = async (read: TypePackagePreview | null = skill.status === 'ready' ? skill.preview : null) => {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      if (offer === 'update' && card.local) {
        setConfirming({ preview: await api.call<TypePackagePreview>('types.update', { body: { id: card.local.id } }), mode: 'update' });
      } else {
        const as = offer === 'install-as' ? asId.trim() : offer === 'reinstall' && card.local ? card.local.id : undefined;
        if (offer === 'install-as' && !as) throw new Error(t('needTypeId'));
        const preview = read && (as === undefined || read.id === as) ? read : await readSkill(as);
        // Why it could not be read is on screen already (where its SKILL.md goes).
        if (preview) setConfirming({ preview, mode: 'install', ...(as ? { as } : {}) });
      }
    } catch (failure) {
      setError(t('couldNotReadPackage', { error: errorText(failure) }));
    }
    setBusy(false);
  };

  const confirm = async () => {
    if (!confirming || busy) return;
    setBusy(true);
    setError('');
    try {
      if (confirming.mode === 'update' && card.local) await api.call('types.update', { body: { id: card.local.id, sha256: confirming.preview.sha256 } });
      else await api.call('types.install', { body: { sha256: confirming.preview.sha256, ...(confirming.as ? { as: confirming.as } : {}) } });
      showToast(t(confirming.mode === 'update' ? 'typeUpdated' : 'typeInstalled', { type: confirming.preview.name, version: confirming.preview.version }));
      setConfirming(null);
      onDone();
      // The package is staged again for a later install: its SKILL.md stays on screen meanwhile.
    } catch (failure) {
      setError(t('couldNotInstall', { error: errorText(failure) }));
    }
    setBusy(false);
  };

  useEffect(() => {
    void readSkill(offer === 'install-as' ? asId : undefined).then((read) => {
      // A link asked for the install: its confirmation opens, and waits for the person.
      if (install && (offer === 'install' || offer === 'update' || offer === 'reinstall')) void ask(read);
    });
    // Read once per card: the id to install as is read again with its own button.
  }, [card.key]);

  const startable = canCreate && card.local !== null && card.standing !== 'clash' && tiles.some((tile) => tile.id === card.local!.id);
  const officialMark = card.source.kind === 'marketplace' && card.source.official;
  const from =
    card.source.kind === 'marketplace'
      ? market?.view.at
        ? t('gallery.fromMarket', { name: cardFrom(card, t), source: market.view.sourceText, at: market.view.at })
        : t('gallery.sourceMarket', { name: cardFrom(card, t), source: market?.view.sourceText ?? card.source.name })
      : card.source.kind === 'site'
        ? t('gallery.sourceSite', { name: card.source.remote, host: hostOf(card.source.host) })
        : (card.local?.installedFrom ?? t('gallery.sourceLocal'));
  // Under its label (Opens in): the built-in types' names, or that it has a page of its own.
  const opens = card.base ? card.base.map((id) => builtinName(t, id)).join(', ') : t('gallery.ownPage');

  if (confirming) {
    const title = confirming.mode === 'update' ? t('gallery.updateTitle') : t('gallery.confirmTitle');
    return (
      <Dialog label={title} onClose={onClose} wide testId="gallery-detail">
        <div className="oa-gdetail" data-gallery-detail={card.key} data-step="confirm">
          <h2>{title}</h2>
          <p>{t('installTypeCheck')}</p>
          <Preview preview={confirming.preview} t={t} />
          {error && <SettingsNote tone="danger">{error}</SettingsNote>}
          <div className="oa-dialog-actions">
            <button type="button" className="oa-btn" data-testid="gallery-confirm-back" onClick={() => (setConfirming(null), setError(''))}>
              {t('gallery.back')}
            </button>
            <button type="button" className="oa-btn" data-primary="true" data-testid="type-install-confirm" disabled={busy} onClick={() => void confirm()}>
              {confirming.mode === 'update' ? t('updateType') : t('installTypeAs', { id: confirming.preview.id })}
            </button>
          </div>
        </div>
      </Dialog>
    );
  }

  return (
    <Dialog label={card.name} onClose={onClose} wide testId="gallery-detail">
      <div className="oa-gdetail" data-gallery-detail={card.key} data-standing={card.standing} data-step="info">
        <div className="oa-gdetail-head">
          <h2 dir="auto">{card.name}</h2>
          <span className="oa-set-tags">
            <Tag>{cardFrom(card, t)}</Tag>
            {officialMark && <Tag tone="accent">{t('gallery.official')}</Tag>}
            <span data-testid="gallery-detail-standing" className="oa-set-tag" data-tone={card.standing === 'update' ? 'accent' : card.standing === 'clash' ? 'warning' : undefined}>
              {standingText(card, t)}
            </span>
          </span>
        </div>
        {card.images.length > 0 && <Pictures images={card.images} t={t} />}
        {card.summary && (
          <p className="oa-gdetail-line" dir="auto">
            {card.summary}
          </p>
        )}
        {card.description && card.description !== card.summary && (
          <p className="oa-gdetail-text" data-testid="gallery-detail-description" dir="auto">
            {card.description}
          </p>
        )}
        <div className="oa-gdetail-facts">
          <Fact label={t('gallery.publisher')} testId="gallery-detail-publisher">
            {card.publisher ?? t('gallery.unnamed')}
          </Fact>
          <Fact label={t('gallery.source')} testId="gallery-detail-source">
            {from}
          </Fact>
          {card.version && (
            <Fact label={t('gallery.version')} testId="gallery-detail-version">
              {card.local?.version && card.local.version !== card.version && card.standing !== 'clash' ? t('gallery.versionHere', { version: card.version, local: card.local.version }) : card.version}
            </Fact>
          )}
          <Fact label={t('gallery.opens')}>{opens}</Fact>
          {card.category !== 'other' && <Fact label={t('gallery.category')}>{categoryName(card.category, lang)}</Fact>}
          {card.tags.length > 0 && <Fact label={t('gallery.tags')}>{card.tags.join(', ')}</Fact>}
          {card.entry?.needs.length ? <Fact label={t('gallery.needs')}>{card.entry.needs.join(', ')}</Fact> : null}
          <Fact label={t('packageCapabilities')} testId="gallery-detail-capabilities">
            {card.capabilities.length ? card.capabilities.join(', ') : t('noCapabilities')}
          </Fact>
          <Fact label={t('packageNetwork')} testId="gallery-detail-network">
            {card.network.length ? card.network.join(', ') : t('noNetwork')}
          </Fact>
          {card.entry?.license && <Fact label={t('gallery.license')}>{card.entry.license}</Fact>}
          {card.entry?.homepage && <Fact label={t('gallery.homepage')}>{card.entry.homepage}</Fact>}
        </div>
        {offer === 'install-as' && (
          <div className="oa-gdetail-as">
            <SettingsNote tone="warning" data-testid="gallery-clash">
              {t('gallery.installAsHint', { id: card.local?.id ?? card.id })}
            </SettingsNote>
            <form
              className="oa-set-inline-field"
              onSubmit={(event) => {
                event.preventDefault();
                if (!busy && asId.trim()) void readSkill(asId.trim());
              }}
            >
              <input
                className="oa-set-input"
                name="as"
                aria-label={t('gallery.installAsLabel')}
                data-testid="gallery-install-as-id"
                value={asId}
                maxLength={64}
                spellCheck={false}
                onChange={(event) => setAsId(event.target.value.toLowerCase())}
              />
              <SettingsButton type="submit" disabled={busy || !asId.trim()}>
                {t('readPackage')}
              </SettingsButton>
            </form>
          </div>
        )}
        {error && <SettingsNote tone="danger">{error}</SettingsNote>}
        <div className="oa-gdetail-actions">
          {offer === 'install' && (
            <button type="button" className="oa-btn" data-primary="true" data-testid="gallery-install" disabled={busy || skill.status === 'loading'} onClick={() => void ask()}>
              <Icon d={ICON.download} size={14} />
              {t('gallery.install')}
            </button>
          )}
          {(offer === 'update' || offer === 'reinstall') && (
            <button type="button" className="oa-btn" data-primary="true" data-testid="gallery-update" disabled={busy} onClick={() => void ask()}>
              <Icon d={ICON.refresh} size={14} />
              {t('gallery.updateTo', { version: card.version ?? '' })}
            </button>
          )}
          {offer === 'install-as' && (
            <button type="button" className="oa-btn" data-primary="true" data-testid="gallery-install-as" disabled={busy || skill.status === 'loading' || !asId.trim()} onClick={() => void ask()}>
              <Icon d={ICON.download} size={14} />
              {t('gallery.installAs')}
            </button>
          )}
          {startable && (
            <button
              type="button"
              className="oa-btn"
              data-testid="gallery-start"
              onClick={() => {
                onClose();
                begin(card.local!.id);
              }}
            >
              <Icon d={ICON.plus} size={14} />
              {t('gallery.start')}
            </button>
          )}
          {card.site && (
            <a href={card.site.page} target="_blank" rel="noopener noreferrer" data-testid="site-type-page" className="oa-set-ext">
              <Icon d={ICON.external} size={12} />
              {t('siteTypeOpenPage')}
            </a>
          )}
        </div>
        <div className="oa-gdetail-skill">
          {skill.status === 'loading' ? (
            <p className="oa-set-loading" role="status" data-testid="gallery-skill-loading">
              <span className="oa-spinner" aria-hidden="true" />
              {t('gallery.skillLoading')}
            </p>
          ) : skill.status === 'error' ? (
            <SettingsNote tone="danger" data-testid="gallery-skill-error">
              {t('gallery.skillFailed', { error: skill.error })}
            </SettingsNote>
          ) : skill.status === 'none' ? (
            <p className="oa-set-hint">{t('gallery.noSkillHere')}</p>
          ) : skill.preview.skill ? (
            <>
              <p className="oa-set-hint">{t('gallery.skill')}</p>
              <pre data-testid="gallery-skill" className="oa-set-pre oa-gdetail-pre">
                {skill.preview.skill.text}
              </pre>
            </>
          ) : (
            <p className="oa-set-hint">{t('packageNoSkill')}</p>
          )}
        </div>
        <p className="oa-set-hint">{t('packageThirdParty')}</p>
        <div className="oa-dialog-actions">
          <button type="button" className="oa-btn" data-testid="gallery-detail-close" onClick={onClose}>
            {t('gallery.close')}
          </button>
        </div>
      </div>
    </Dialog>
  );
}
