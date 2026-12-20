/**
 * A card's details: its pictures, what it is and who published it, where it comes from (the marketplace's repository
 * and commit, or the site), its version, what it may use and which sites it may reach (as Settings → Types' install
 * confirmation words them), and its SKILL.md in full, read when the details open (`types.preview`, which also stages
 * the package).
 * Beside its name: Install (or Install under another id), Update, and Uninstall; under the facts, New from this.
 *
 * Install, Update and Uninstall act at once, on the person's click: the button says it is installing, updating or
 * uninstalling, and one that failed says why under the name and turns to Retry. What installs is the package these
 * details were read from (its capabilities, its sites, the line agents are told, its SKILL.md and, for an update, what
 * it changes from the installed copy are all on screen by then). A link that asks to install an entry only opens its
 * details; the click is the person's. A type no source here lists is asked about before it is uninstalled: these
 * details could not install it again.
 */
import type { TypePackagePreview } from '@openartifactsai/protocol';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Dialog } from '../components/Dialog.tsx';
import { isKey, type Translate } from '../i18n.ts';
import { Icon, ICON } from '../look.tsx';
import { SettingsButton, SettingsNote } from '../settings/primitives.tsx';
import { errorText, Tag, useSettings } from '../settings/shared.tsx';
import { Changes } from '../settings/TypeDialogs.tsx';
import { usePage } from '../store.ts';
import { GalleryImage } from './GalleryImage.tsx';
import { cardOffer, categoryName, previewBody, removableId, type GalleryCard } from './logic.ts';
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

/** What the details are doing now. */
type Doing = 'installing' | 'updating' | 'uninstalling' | null;

/** How the card stands after what was just done here, until the sources are read again and say so themselves. */
type Settled = Pick<GalleryCard, 'standing' | 'local'>;

/** A button of the head: its words, or that it is at work, or Retry after it failed. */
function ActButton({
  testId,
  icon,
  label,
  working,
  failed,
  primary,
  disabled,
  onClick,
  t,
}: {
  testId: string;
  icon: string;
  label: string;
  /** The words while it is at work ('' when it is not). */
  working: string;
  failed: boolean;
  primary?: boolean;
  disabled: boolean;
  onClick(): void;
  t: Translate;
}) {
  return (
    <button
      type="button"
      className="oa-btn"
      data-primary={primary ? 'true' : undefined}
      data-testid={testId}
      data-state={working ? 'working' : failed ? 'failed' : 'idle'}
      aria-busy={working ? 'true' : undefined}
      disabled={disabled}
      onClick={onClick}
    >
      {working ? <span className="oa-spinner" aria-hidden="true" /> : <Icon d={failed ? ICON.refresh : icon} size={14} />}
      {working || (failed ? t('gallery.retry') : label)}
    </button>
  );
}

export function GalleryDetail({
  card,
  market,
  canCreate,
  onClose,
  onDone,
}: {
  card: GalleryCard;
  /** The card's marketplace as last read (its source and commit), for one from a marketplace. */
  market?: MarketState;
  canCreate: boolean;
  onClose(): void;
  /** Something was installed, updated or uninstalled (or could not be): how the cards stand is read again. */
  onDone(): void;
}) {
  const { api, t, lang } = useSettings();
  const tiles = usePage((s) => s.types);
  const begin = usePage((s) => s.begin);
  const showToast = usePage((s) => s.showToast);
  const [settled, setSettled] = useState<Settled | null>(null);
  // The card as it stands now: as just installed or uninstalled here, until the sources say so themselves.
  const now: GalleryCard = settled ? { ...card, ...settled } : card;
  const offer = cardOffer(now);
  const removable = removableId(now);
  const [asId, setAsId] = useState(() => (offer === 'install-as' ? otherId(card) : ''));
  const [skill, setSkill] = useState<SkillRead>({ status: 'loading' });
  const [asking, setAsking] = useState(false);
  const [doing, setDoing] = useState<Doing>(null);
  const [failed, setFailed] = useState<{ what: 'install' | 'uninstall' | 'update'; text: string } | null>(null);
  const busy = doing !== null;
  const latest = useRef(0);
  // The package read is no longer staged (an install or update took it, or was refused): the next one reads it again.
  const spent = useRef(false);

  // The sources were read again: how the card stands is theirs to say.
  const stands = `${card.standing}:${card.local?.id ?? ''}:${card.local?.version ?? ''}`;
  useEffect(() => setSettled(null), [stands]);

  /**
   * Reads the package (its SKILL.md, and the staged bytes an install takes), under `as` when given; null for a type
   * of this computer's that no source lists. A failed read says so where its SKILL.md goes, and throws.
   */
  const read = async (as?: string): Promise<TypePackagePreview | null> => {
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
      spent.current = false;
      return preview;
    } catch (failure) {
      if (run === latest.current) setSkill({ status: 'error', error: errorText(failure) });
      throw failure;
    }
  };

  /** Installs it now, under the id given when another type has its own: the package on screen, read again if it has to be. */
  const installNow = async () => {
    if (busy || (offer !== 'install' && offer !== 'install-as')) return;
    const as = offer === 'install-as' ? asId.trim() : undefined;
    if (offer === 'install-as' && !as) return;
    setDoing('installing');
    setFailed(null);
    let step: 'couldNotReadPackage' | 'couldNotInstall' = 'couldNotReadPackage';
    try {
      const have = skill.status === 'ready' && !spent.current && (as === undefined || skill.preview.id === as) ? skill.preview : null;
      const preview = have ?? (await read(as));
      if (!preview) throw new Error(t('gallery.noSkillHere'));
      step = 'couldNotInstall';
      spent.current = true;
      await api.call('types.install', { body: { sha256: preview.sha256, ...(as ? { as } : {}) } });
      showToast(t('typeInstalled', { type: preview.name, version: preview.version }));
      setSettled({ standing: 'installed', local: { id: preview.id, version: preview.version, scope: 'installed' } });
      onDone();
    } catch (failure) {
      setFailed({ what: 'install', text: t(step, { error: errorText(failure) }) });
      // How it stands here may be why (installed meanwhile from elsewhere): read again.
      if (step === 'couldNotInstall') onDone();
    }
    setDoing(null);
  };

  /** Uninstalls it now. One a source lists stays open, to install again; one of this computer's only is gone with its card. */
  const uninstallNow = async () => {
    if (busy || !removable) return;
    setAsking(false);
    setDoing('uninstalling');
    setFailed(null);
    try {
      await api.call('types.uninstall', { body: { id: removable } });
      showToast(t('typeUninstalled', { type: card.name }));
      onDone();
      if (card.source.kind === 'local') return onClose();
      setSettled({ standing: 'new', local: null });
    } catch (failure) {
      setFailed({ what: 'uninstall', text: t('couldNotUninstall', { error: errorText(failure) }) });
      // How it stands here may be why (uninstalled meanwhile from elsewhere): read again.
      onDone();
    }
    setDoing(null);
  };

  /**
   * Updates it now, under the id it has here: the package on screen (the entry as these details read it, with what it
   * changes), read again if it has to be. One installed from this same source is updated in place; one that came from
   * elsewhere is installed over from here.
   */
  const updateNow = async () => {
    if (busy || !card.local || (offer !== 'update' && offer !== 'reinstall')) return;
    const id = card.local.id;
    setDoing('updating');
    setFailed(null);
    let step: 'couldNotReadPackage' | 'couldNotInstall' = 'couldNotReadPackage';
    try {
      const have = skill.status === 'ready' && !spent.current && skill.preview.id === id ? skill.preview : null;
      const preview = have ?? (await read(id));
      if (!preview) throw new Error(t('gallery.noSkillHere'));
      step = 'couldNotInstall';
      spent.current = true;
      if (offer === 'update') await api.call('types.update', { body: { id, sha256: preview.sha256 } });
      else await api.call('types.install', { body: { sha256: preview.sha256, as: id } });
      showToast(t('typeUpdated', { type: preview.name, version: preview.version }));
      setSettled({ standing: 'installed', local: { id: preview.id, version: preview.version, scope: 'installed' } });
      onDone();
    } catch (failure) {
      setFailed({ what: 'update', text: t(step, { error: errorText(failure) }) });
      // How it stands here may be why (updated or uninstalled meanwhile from elsewhere): read again.
      if (step === 'couldNotInstall') onDone();
    }
    setDoing(null);
  };

  useEffect(() => {
    // Under the id it has here (an update says what it changes from that copy), or the one suggested for a clash.
    const as = offer === 'install-as' ? asId : (offer === 'update' || offer === 'reinstall') && card.local ? card.local.id : undefined;
    // Why it could not be read is on screen (where its SKILL.md goes).
    void read(as).catch(() => undefined);
    // Read once per card: the id to install as is read again with its own button.
  }, [card.key]);

  const startable = canCreate && now.local !== null && now.standing !== 'clash' && tiles.some((tile) => tile.id === now.local!.id);
  // What installs is the package read, so its own capabilities and sites are the ones on screen once it is read.
  const staged = (offer === 'install' || offer === 'install-as') && skill.status === 'ready' ? skill.preview : null;
  const capabilities = staged?.capabilities ?? card.capabilities;
  const network = staged?.network ?? card.network;
  // An update: what it changes from the copy installed here, as the package read says.
  const updating = (offer === 'update' || offer === 'reinstall') && skill.status === 'ready' ? skill.preview : null;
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

  if (asking) {
    return (
      <Dialog label={t('uninstallType')} onClose={() => setAsking(false)} testId="gallery-uninstall-dialog">
        <h2>{t('uninstallType')}</h2>
        <p>{t('uninstallConfirm', { type: card.name })}</p>
        <p>{t('gallery.uninstallLocal')}</p>
        <div className="oa-dialog-actions">
          <button type="button" className="oa-btn" onClick={() => setAsking(false)}>
            {t('dialog.cancel')}
          </button>
          <button type="button" className="oa-btn" data-danger="true" data-testid="gallery-uninstall-confirm" onClick={() => void uninstallNow()}>
            {t('uninstallType')}
          </button>
        </div>
      </Dialog>
    );
  }

  return (
    // The keyboard goes to the panel, not to its first button: a key held from opening the card must not press Uninstall.
    <Dialog label={card.name} onClose={onClose} wide testId="gallery-detail" initialFocus="panel">
      <div className="oa-gdetail" data-gallery-detail={card.key} data-standing={now.standing} data-step="info" data-doing={doing ?? undefined}>
        <div className="oa-gdetail-top">
          <div className="oa-gdetail-head">
            <div className="oa-gdetail-title">
              <h2 dir="auto">{card.name}</h2>
              <span className="oa-set-tags">
                <Tag>{cardFrom(card, t)}</Tag>
                {officialMark && <Tag tone="accent">{t('gallery.official')}</Tag>}
                <span data-testid="gallery-detail-standing" className="oa-set-tag" data-tone={now.standing === 'update' ? 'accent' : now.standing === 'clash' ? 'warning' : undefined}>
                  {standingText(now, t)}
                </span>
              </span>
            </div>
            <div className="oa-gdetail-do" data-testid="gallery-detail-actions">
              {removable && (
                <ActButton
                  testId="gallery-uninstall"
                  icon={ICON.trash}
                  label={t('uninstallType')}
                  working={doing === 'uninstalling' ? t('gallery.uninstalling') : ''}
                  failed={failed?.what === 'uninstall'}
                  disabled={busy}
                  onClick={() => (card.source.kind === 'local' ? setAsking(true) : void uninstallNow())}
                  t={t}
                />
              )}
              {(offer === 'install' || offer === 'install-as') && (
                <ActButton
                  testId={offer === 'install' ? 'gallery-install' : 'gallery-install-as'}
                  icon={ICON.download}
                  label={t('gallery.install')}
                  working={doing === 'installing' ? t('gallery.installing') : ''}
                  failed={failed?.what === 'install'}
                  primary
                  // One whose read failed can be pressed: it reads the package again, then installs it.
                  disabled={busy || skill.status === 'loading' || (offer === 'install-as' && !asId.trim())}
                  onClick={() => void installNow()}
                  t={t}
                />
              )}
              {(offer === 'update' || offer === 'reinstall') && (
                <ActButton
                  testId="gallery-update"
                  icon={ICON.refresh}
                  label={t('gallery.updateTo', { version: card.version ?? '' })}
                  working={doing === 'updating' ? t('gallery.updating') : ''}
                  failed={failed?.what === 'update'}
                  primary
                  // One whose read failed can be pressed: it reads the package again, then updates.
                  disabled={busy || skill.status === 'loading'}
                  onClick={() => void updateNow()}
                  t={t}
                />
              )}
            </div>
          </div>
          {failed && (
            <SettingsNote tone="danger" data-testid="gallery-action-error" data-failed={failed.what}>
              {failed.text}
            </SettingsNote>
          )}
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
            {capabilities.length ? capabilities.join(', ') : t('noCapabilities')}
          </Fact>
          <Fact label={t('packageNetwork')} testId="gallery-detail-network">
            {network.length ? network.join(', ') : t('noNetwork')}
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
                if (!busy && asId.trim()) void read(asId.trim()).catch(() => undefined);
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
        {updating?.changes && <Changes changes={updating.changes} t={t} />}
        {(staged ?? updating)?.warnings.map((warning) => (
          <SettingsNote key={warning} tone="warning" data-testid="gallery-detail-warning">
            {warning}
          </SettingsNote>
        ))}
        {(startable || card.site) && (
          <div className="oa-gdetail-actions">
            {startable && (
              <button
                type="button"
                className="oa-btn"
                data-testid="gallery-start"
                disabled={busy}
                onClick={() => {
                  onClose();
                  begin(now.local!.id);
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
        )}
        {skill.status === 'ready' && skill.preview.promptLine && (
          <div className="oa-gdetail-skill">
            <p className="oa-set-hint">{t('gallery.promptLine')}</p>
            <pre data-testid="gallery-prompt-line" className="oa-set-pre">
              {skill.preview.promptLine}
            </pre>
          </div>
        )}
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
