/**
 * A template's details, two columns: its pictures, large, with the previous and next and a strip of them; then its
 * name (marked Official for the official marketplace's), one line of where it comes from, its version and license and
 * what it is based on, what it does, what its start form will ask, and a box of facts: whether it reaches any site,
 * the capabilities it uses, and its SKILL.md behind Show (read when the details open, `types.preview`, which also
 * stages the package). Then Use this template (as the card's Use), and Install only, Update, or Install under another
 * id; a note says when it is not installed yet and how big it is.
 *
 * Install only: an official template installs at once; a third party's shows first what it would install
 * (TemplateUse.tsx), as its Use does. Update and Install under another id go through the confirmation Settings → Types
 * shows ({@link Preview}): an update reads its source again and says what changes. A link that asks to install an
 * entry only opens a confirmation: nothing is installed until the person confirms.
 */
import type { TypePackagePreview } from '@openartifactsai/protocol';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Dialog } from '../components/Dialog.tsx';
import { PanelBar, useNarrow } from '../components/Panel.tsx';
import type { Translate } from '../i18n.ts';
import { Icon, ICON } from '../look.tsx';
import { SettingsButton, SettingsNote } from '../settings/primitives.tsx';
import { errorText, useSettings } from '../settings/shared.tsx';
import { Preview } from '../settings/TypeDialogs.tsx';
import { fileSizeText } from '../start-form.ts';
import { usePage } from '../store.ts';
import { GalleryImage } from './GalleryImage.tsx';
import { askedOf, cardOffer, cardStartView, previewBody, templateFlow, type GalleryCard } from './logic.ts';
import { basedOnText, CardArt, filesText, OfficialMark, standingText } from './TemplateCard.tsx';
import { installCard, TemplateConfirm } from './TemplateUse.tsx';
import type { MarketState } from './useGallery.ts';

export { builtinName, standingText } from './TemplateCard.tsx';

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

/** The pictures, one at a time and large, with the previous and next over it and a strip of them under it. */
function Pictures({ images, t }: { images: readonly string[]; t: Translate }) {
  const [at, setAt] = useState(0);
  const n = images.length;
  const shown = Math.min(at, n - 1);
  const label = (i: number) => t('gallery.picture', { n: String(i + 1), count: String(n) });
  return (
    <div className="oa-gshow" data-testid="gallery-pictures" data-at={shown}>
      <div className="oa-gshow-frame">
        <GalleryImage key={images[shown]} route={images[shown]!} alt={label(shown)} className="oa-gshow-img" fallback={<span className="oa-gshow-empty" aria-hidden="true" />} />
        {n > 1 && (
          <>
            <button type="button" className="oa-gshow-step" data-side="prev" aria-label={t('gallery.prev')} data-testid="gallery-picture-prev" onClick={() => setAt((shown - 1 + n) % n)}>
              <Icon d="M10 3.5 5.5 8l4.5 4.5" size={16} />
            </button>
            <button type="button" className="oa-gshow-step" data-side="next" aria-label={t('gallery.next')} data-testid="gallery-picture-next" onClick={() => setAt((shown + 1) % n)}>
              <Icon d="m6 3.5 4.5 4.5L6 12.5" size={16} />
            </button>
          </>
        )}
      </div>
      {n > 1 && (
        <div className="oa-gshow-strip">
          {images.map((route, i) => (
            <button key={route} type="button" className="oa-gshow-thumb" aria-label={label(i)} aria-current={i === shown ? 'true' : undefined} onClick={() => setAt(i)}>
              <GalleryImage route={route} alt="" className="oa-gshow-thumb-img" fallback={<span className="oa-gshow-empty" aria-hidden="true" />} />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** Its SKILL.md, read with the package when the details open. */
type SkillRead = { status: 'loading' } | { status: 'ready'; preview: TypePackagePreview } | { status: 'error'; error: string } | { status: 'none' };

/**
 * The step on screen past the details: the confirmation of a third party's install (`template`, TemplateUse.tsx), or
 * Settings → Types' confirmation of an update or an install under another id (`settings`).
 */
type Confirming = { kind: 'template'; use: boolean } | { kind: 'settings'; preview: TypePackagePreview; mode: 'install' | 'update'; as?: string };

export function GalleryDetail({
  card,
  market,
  marketTitle = null,
  canCreate,
  install,
  onClose,
  onDone,
}: {
  card: GalleryCard;
  /** The card's marketplace as last read (its source and commit), for one from a marketplace. */
  market?: MarketState;
  /** Its marketplace's title, when it has one. */
  marketTitle?: string | null;
  canCreate: boolean;
  /** Open at the install confirmation (a link asked for it): still the person's to confirm. */
  install: boolean;
  onClose(): void;
  /** Something was installed or updated: how the cards stand is read again. */
  onDone(): void;
}) {
  const { api, t, lang } = useSettings();
  const tiles = usePage((s) => s.types);
  const startTemplate = usePage((s) => s.startTemplate);
  const startInstalled = usePage((s) => s.startInstalled);
  const showToast = usePage((s) => s.showToast);
  // A narrow page (a side panel): the details, and each step past them, take the whole page.
  const narrow = useNarrow();
  const offer = cardOffer(card);
  const flow = templateFlow(card);
  const official = card.source.kind === 'marketplace' && card.source.official;
  const [asId, setAsId] = useState(() => (offer === 'install-as' ? otherId(card) : ''));
  const [skill, setSkill] = useState<SkillRead>({ status: 'loading' });
  const [showSkill, setShowSkill] = useState(false);
  const [confirming, setConfirming] = useState<Confirming | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const latest = useRef(0);
  const id = useId();

  const tile = card.local ? tiles.find((one) => one.id === card.local!.id) : undefined;
  const asked = useMemo(() => askedOf(cardStartView(card, tile, lang)), [card, tile, lang]);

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
   * To Settings → Types' confirmation: for an update, the source read again (with what changes); else the package
   * read for the id it installs as (`read`: the one just read, when the state has not caught up with it yet).
   */
  const ask = async (read: TypePackagePreview | null = skill.status === 'ready' ? skill.preview : null) => {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      if (offer === 'update' && card.local) {
        setConfirming({ kind: 'settings', preview: await api.call<TypePackagePreview>('types.update', { body: { id: card.local.id } }), mode: 'update' });
      } else {
        const as = offer === 'install-as' ? asId.trim() : offer === 'reinstall' && card.local ? card.local.id : undefined;
        if (offer === 'install-as' && !as) throw new Error(t('needTypeId'));
        const preview = read && (as === undefined || read.id === as) ? read : await readSkill(as);
        // Why it could not be read is on screen already (where its SKILL.md goes).
        if (preview) setConfirming({ kind: 'settings', preview, mode: 'install', ...(as ? { as } : {}) });
      }
    } catch (failure) {
      setError(t('couldNotReadPackage', { error: errorText(failure) }));
    }
    setBusy(false);
  };

  const confirm = async () => {
    if (confirming?.kind !== 'settings' || busy) return;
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

  /** Install only: an official template's installs now; a third party's shows what it would install first. */
  const installOnly = async () => {
    if (busy) return;
    if (!official) return setConfirming({ kind: 'template', use: false });
    setBusy(true);
    setError('');
    try {
      const installed = await installCard(api, card, skill.status === 'ready' ? skill.preview : null);
      showToast(t('typeInstalled', { type: installed.name, version: installed.version }));
      onDone();
    } catch (failure) {
      setError(t('couldNotInstall', { error: errorText(failure) }));
    }
    setBusy(false);
  };

  /** Use this template: as the card's Use; a third party's confirmation shows here, on what was read already. */
  const use = () => {
    if (flow === 'confirm') return setConfirming({ kind: 'template', use: true });
    onClose();
    startTemplate(card, { marketTitle });
  };

  useEffect(() => {
    void readSkill(offer === 'install-as' ? asId : undefined).then((read) => {
      // A link asked for the install: its confirmation opens, and waits for the person.
      if (!install) return;
      if (offer === 'install') setConfirming({ kind: 'template', use: false });
      else if (offer === 'update' || offer === 'reinstall') void ask(read);
    });
    // Read once per card: the id to install as is read again with its own button.
  }, [card.key]);

  if (confirming?.kind === 'template') {
    return (
      <Dialog label={t('template.confirmTitle', { name: card.name })} onClose={onClose} wide panel={narrow} testId="gallery-detail">
        <div className="oa-gdetail" data-gallery-detail={card.key} data-step="confirm">
          <TemplateConfirm
            card={card}
            marketTitle={marketTitle}
            initial={skill.status === 'ready' ? skill.preview : null}
            canUse={canCreate}
            onCancel={() => setConfirming(null)}
            onInstalled={(preview, start) => {
              onDone();
              if (start) {
                onClose();
                void startInstalled(preview.id, undefined, card);
              } else {
                showToast(t('typeInstalled', { type: preview.name, version: preview.version }));
                setConfirming(null);
              }
            }}
          />
        </div>
      </Dialog>
    );
  }

  if (confirming) {
    const title = confirming.mode === 'update' ? t('gallery.updateTitle') : t('gallery.confirmTitle');
    const back = () => (setConfirming(null), setError(''));
    const content = (
      <>
        <p>{t('installTypeCheck')}</p>
        <Preview preview={confirming.preview} t={t} />
        {error && <SettingsNote tone="danger">{error}</SettingsNote>}
      </>
    );
    const go = (
      <button type="button" className="oa-btn" data-primary="true" data-testid="type-install-confirm" disabled={busy} onClick={() => void confirm()}>
        {confirming.mode === 'update' ? t('updateType') : t('installTypeAs', { id: confirming.preview.id })}
      </button>
    );
    return (
      <Dialog label={title} onClose={onClose} wide panel={narrow} testId="gallery-detail">
        <div className="oa-gdetail" data-gallery-detail={card.key} data-step="confirm">
          {narrow ? (
            <>
              <PanelBar title={title} onBack={back} t={t} />
              <div className="oa-pbody">{content}</div>
              <footer className="oa-pfoot">{go}</footer>
            </>
          ) : (
            <>
              <h2>{title}</h2>
              {content}
              <div className="oa-dialog-actions">
                <button type="button" className="oa-btn" data-testid="gallery-confirm-back" onClick={back}>
                  {t('gallery.back')}
                </button>
                {go}
              </div>
            </>
          )}
        </div>
      </Dialog>
    );
  }

  const source =
    card.source.kind === 'marketplace'
      ? marketTitle || card.source.name
      : card.source.kind === 'site'
        ? t('gallery.sourceSite', { name: card.source.remote, host: hostOf(card.source.host) })
        : (card.local?.installedFrom ?? t('gallery.sourceLocal'));
  // Its full source on hover: the marketplace's repository and the commit it was read at.
  const sourceTitle =
    card.source.kind === 'marketplace'
      ? market?.view.at
        ? t('gallery.fromMarket', { name: cardFrom(card, t), source: market.view.sourceText, at: market.view.at })
        : t('gallery.sourceMarket', { name: cardFrom(card, t), source: market?.view.sourceText ?? card.source.name })
      : undefined;
  const version =
    card.version && card.local?.version && card.local.version !== card.version && card.standing !== 'clash'
      ? t('gallery.versionHere', { version: card.version, local: card.local.version })
      : card.version;
  const startable = canCreate && flow !== 'details' && (flow !== 'begin' || tile !== undefined);
  const installed = flow === 'begin';
  const preview = skill.status === 'ready' ? skill.preview : null;
  // Its size: as its marketplace lists it, else as read now; never "0 files".
  const files = card.files ?? (preview && preview.files > 0 ? { count: preview.files, bytes: preview.bytes } : null);
  const quiet = !card.network.length && !card.capabilities.length;
  const skillText = preview?.skill?.text ?? null;
  const foot = (
    <div className="oa-gdetail-foot">
      <div className="oa-gdetail-actions">
        {startable && (
          <button type="button" className="oa-btn" data-primary="true" data-testid="gallery-start" disabled={busy} onClick={use}>
            {t('gallery.start')}
          </button>
        )}
        {offer === 'install' && (
          <button type="button" className="oa-btn" data-testid="gallery-install" disabled={busy || (!official && skill.status === 'loading')} onClick={() => void installOnly()}>
            {t('gallery.install')}
          </button>
        )}
        {(offer === 'update' || offer === 'reinstall') && (
          <button type="button" className="oa-btn" data-testid="gallery-update" disabled={busy} onClick={() => void ask()}>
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
        {card.site && (
          <a href={card.site.page} target="_blank" rel="noopener noreferrer" data-testid="site-type-page" className="oa-set-ext">
            <Icon d={ICON.external} size={12} />
            {t('siteTypeOpenPage')}
          </a>
        )}
      </div>
      {!installed && offer === 'install' && (
        <p className="oa-gdetail-note" data-testid="template-detail-files">
          {t(official ? 'template.notInstalledStart' : 'template.notInstalledConfirm', {
            files: files && files.count > 0 ? t('template.filesPart', { files: filesText(t, files.count), size: fileSizeText(files.bytes) }) : '',
          })}
        </p>
      )}
      {!official && <p className="oa-gdetail-note">{t('packageThirdParty')}</p>}
    </div>
  );

  return (
    <Dialog label={card.name} onClose={onClose} wide panel={narrow} testId="gallery-detail" className="oa-gdetail-dialog">
      {narrow ? (
        <PanelBar title={card.name} onBack={onClose} t={t} mark={official ? <OfficialMark t={t} /> : null} />
      ) : (
        <button type="button" className="oa-gdetail-close" aria-label={t('gallery.close')} data-testid="gallery-detail-close" onClick={onClose}>
          <Icon d={ICON.clear} size={14} />
        </button>
      )}
      <div className="oa-gdetail" data-gallery-detail={card.key} data-standing={card.standing} data-step="info">
        <div className="oa-gdetail-media">
          {card.images.length > 0 ? (
            <Pictures images={card.images} t={t} />
          ) : (
            <div className="oa-gshow-frame oa-gdetail-art">
              <CardArt card={card} size={56} />
            </div>
          )}
        </div>
        <div className="oa-gdetail-info">
          <div className="oa-gdetail-head">
            <div className="oa-gdetail-title">
              {/* The bar names it on a narrow page. */}
              {!narrow && (
                <h2 id={`${id}-name`} dir="auto">
                  {card.name}
                </h2>
              )}
              {!narrow && official && <OfficialMark t={t} />}
              {card.standing !== 'new' && (
                <span data-testid="gallery-detail-standing" className="oa-set-tag" data-tone={card.standing === 'update' ? 'accent' : card.standing === 'clash' ? 'warning' : 'success'}>
                  {card.standing === 'update' ? t('gallery.standing.update') : standingText(card, t)}
                </span>
              )}
            </div>
            <p className="oa-gdetail-meta">
              <span data-testid="gallery-detail-source" title={sourceTitle} dir="auto">
                {source}
              </span>
              {card.publisher && card.publisher !== source && (
                <span data-testid="gallery-detail-publisher" dir="auto">
                  {card.publisher}
                </span>
              )}
              {version && <span data-testid="gallery-detail-version">{version}</span>}
              {card.entry?.license && <span data-testid="gallery-detail-license">{card.entry.license}</span>}
              <span data-testid="gallery-detail-base">{basedOnText(card.base, t)}</span>
            </p>
          </div>
          {(card.description || card.summary) && (
            <p className="oa-gdetail-text" data-testid="gallery-detail-description" dir="auto">
              {card.description || card.summary}
            </p>
          )}
          {asked.length > 0 && (
            <div className="oa-gdetail-asks">
              <h3>{t('template.asks')}</h3>
              <ul className="oa-gdetail-chips" data-testid="template-detail-inputs">
                {asked.map((input) => (
                  <li key={input.id} data-input={input.id} data-required={input.required ? 'true' : undefined} dir="auto">
                    {input.required ? t('template.required', { label: input.label }) : input.label}
                  </li>
                ))}
              </ul>
            </div>
          )}
          <ul className="oa-gdetail-box">
            {quiet ? (
              <li data-tone="safe">
                <Icon d={ICON.shield} size={14} />
                <span data-testid="gallery-detail-network">{t('template.offlineNoCaps')}</span>
              </li>
            ) : (
              <>
                <li data-tone={card.network.length ? undefined : 'safe'}>
                  <Icon d={ICON.globe} size={14} />
                  <span data-testid="gallery-detail-network">{card.network.length ? t('template.reaches', { list: card.network.join(', ') }) : t('template.offline')}</span>
                </li>
                <li data-tone={card.capabilities.length ? undefined : 'safe'}>
                  <Icon d={ICON.key} size={14} />
                  <span data-testid="gallery-detail-capabilities">{card.capabilities.length ? t('template.caps', { list: card.capabilities.join(', ') }) : t('template.noCaps')}</span>
                </li>
              </>
            )}
            <li>
              <Icon d={ICON.info} size={14} />
              <span className="oa-gdetail-skill-row">
                {t('template.skillRow')}
                {skill.status === 'loading' && (
                  <span className="oa-set-loading" role="status" data-testid="gallery-skill-loading">
                    <span className="oa-spinner" aria-hidden="true" />
                    {t('gallery.skillLoading')}
                  </span>
                )}
                {skill.status === 'ready' && skillText !== null && (
                  <>
                    {' · '}
                    <button type="button" className="oa-glink" aria-expanded={showSkill} aria-controls={`${id}-skill`} data-testid="gallery-skill-toggle" onClick={() => setShowSkill((open) => !open)}>
                      {showSkill ? t('template.skillHide') : t('template.skillShow')}
                    </button>
                  </>
                )}
                {skill.status === 'ready' && skillText === null && <> · {t('packageNoSkill')}</>}
                {skill.status === 'none' && <> · {t('gallery.noSkillHere')}</>}
              </span>
            </li>
          </ul>
          {skill.status === 'error' && (
            <SettingsNote tone="danger" data-testid="gallery-skill-error">
              {t('gallery.skillFailed', { error: skill.error })}
            </SettingsNote>
          )}
          {skillText !== null && (
            <pre id={`${id}-skill`} data-testid="gallery-skill" className="oa-set-pre oa-gdetail-pre" hidden={!showSkill}>
              {skillText}
            </pre>
          )}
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
          {!narrow && foot}
        </div>
      </div>
      {narrow && <footer className="oa-pfoot oa-gdetail-pfoot">{foot}</footer>}
    </Dialog>
  );
}
