/**
 * A template's card, in Templates' grid and in the home page's row of official templates: its picture (its first
 * preview through the daemon, else the look of the type it is built on), its name (marked Official for the official
 * marketplace's entries only), two lines of what it does, and a footer: the built-in type it is based on, where a third
 * party's comes from, and how it stands here (installed, an update waiting). Then Use, and for a template installed
 * here Copy prompt beside it (the prompt that has an agent make an artifact with it, gallery/template-prompt.ts).
 *
 * The card opens its details; Use is a button of its own beside it (never a button in a button), so the keyboard and a
 * screen reader reach both. Everything a publisher wrote is text.
 */
import { useId } from 'react';
import { isKey, type Translate } from '../i18n.ts';
import { Icon, ICON, isKnownType, TypeIcon, typeStyle } from '../look.tsx';
import { GalleryImage } from './GalleryImage.tsx';
import type { GalleryCard, TemplateCardView } from './logic.ts';

/** How many templates, in the page's words ("1 template", "3 templates"). */
export const templatesText = (t: Translate, count: number): string => (count === 1 ? t('gallery.templatesOne') : t('gallery.templatesMany', { count: String(count) }));

/** How many files, in the page's words ("1 file", "12 files"). */
export const filesText = (t: Translate, count: number): string => (count === 1 ? t('template.filesOne') : t('template.filesMany', { count: String(count) }));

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

/** A card's picture: its first preview, else the look of the type it is built on, else a generic one. */
export function CardArt({ card, size = 34 }: { card: Pick<GalleryCard, 'base' | 'images'>; size?: number }) {
  const base = card.base?.[0];
  const art =
    base && isKnownType(base) ? (
      <span className="oa-gcard-art" style={typeStyle(base)}>
        <TypeIcon type={base} size={size} />
      </span>
    ) : (
      <span className="oa-gcard-art">
        <Icon d={ICON.types} size={Math.round(size * 0.88)} />
      </span>
    );
  return card.images[0] ? <GalleryImage route={card.images[0]} alt="" className="oa-gcard-img" fallback={art} /> : art;
}

/** The Official mark, beside the name of an entry of the official marketplace. */
export function OfficialMark({ t }: { t: Translate }) {
  return (
    <span className="oa-gofficial" data-testid="template-official">
      <Icon d={ICON.tick} size={11} />
      {t('gallery.official')}
    </span>
  );
}

/** "Based on Slides", or "Own page" for a type with a page of its own. */
export const basedOnText = (base: readonly string[] | null, t: Translate): string =>
  base?.length ? t('template.basedOn', { base: base.map((id) => builtinName(t, id)).join(', ') }) : t('gallery.ownPage');

/** The words of how a card stands, when it says so ({@link TemplateCardView.state}). */
function stateText(card: GalleryCard, view: TemplateCardView, t: Translate): string {
  if (view.state === null) return '';
  if (view.state === 'update') return t('gallery.standing.update');
  return standingText(card, t);
}

export function TemplateCard({ card, view, t, canUse, onOpen, onUse, onCopy }: {
  card: GalleryCard;
  view: TemplateCardView;
  t: Translate;
  /** The page can start from it: Use shows. */
  canUse: boolean;
  onOpen(): void;
  onUse(): void;
  /** Copy prompt, beside Use: given for a template installed here (gallery/template-prompt.ts). */
  onCopy?: () => void;
}) {
  const id = useId();
  const state = stateText(card, view, t);
  return (
    <li
      className="oa-gcard"
      data-gallery-card={card.key}
      data-standing={card.standing}
      data-testid="template-card"
      {...(canUse ? { 'data-use': onCopy ? 'copy' : 'true' } : {})}
    >
      <button type="button" className="oa-gcard-open" aria-describedby={`${id}-about`} onClick={onOpen}>
        <span className="oa-gcard-pic">
          <CardArt card={card} />
        </span>
        <span className="oa-gcard-body">
          <span className="oa-gcard-title">
            <span className="oa-gcard-name" dir="auto">
              {card.name}
            </span>
            {view.official && <OfficialMark t={t} />}
          </span>
          <span id={`${id}-about`} className="oa-gcard-about">
            <span className="oa-gcard-line" dir="auto">
              {card.summary}
            </span>
            <span className="oa-gcard-foot">
              <span className="oa-gcard-base" data-testid="template-card-base">
                {basedOnText(card.base, t)}
              </span>
              {view.from && (
                <span className="oa-gcard-from" data-testid="template-card-from" dir="auto">
                  {view.from}
                </span>
              )}
              {state && (
                <span className="oa-gcard-state" data-testid="gallery-card-standing" data-state={view.state ?? undefined}>
                  {state}
                </span>
              )}
            </span>
          </span>
        </span>
      </button>
      {canUse && (
        <span className="oa-gcard-acts">
          {onCopy && (
            <button
              type="button"
              className="oa-gcard-copy"
              data-testid="template-copy-prompt"
              aria-label={t('template.copyPromptNamed', { name: card.name })}
              title={t('template.copyPrompt')}
              onClick={onCopy}
            >
              <Icon d={ICON.copy} size={15} />
            </button>
          )}
          <button type="button" className="oa-gcard-use" data-testid="template-use" aria-label={t('template.useNamed', { name: card.name })} onClick={onUse}>
            {t('template.use')}
          </button>
        </span>
      )}
    </li>
  );
}
