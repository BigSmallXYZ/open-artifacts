/**
 * A template's "Copy prompt" (its card, its details, its start form): one sentence that has the person's agent make an
 * artifact with exactly this template, in place of the start form. The person pastes it into any app where Open
 * Artifacts is installed and says what to make after it; the agent asks for what else the template needs.
 *
 * The sentence names the template by its address, which the agent passes on as it is: a marketplace's template as
 * `open-artifacts://type/<slug>@<marketplace>` (its card's key), so the daemon finds the type installed from that
 * entry whatever its id here, and, on a computer where it is not installed, the agent gets the link that opens it for
 * the person to install; any other by its id on this computer. Nothing is installed or sent from here.
 */
import { entryKey, parseMarketplaceInstallSource, typeUrl } from '@openartifactsai/protocol';
import type { Translate } from '../i18n.ts';
import type { GalleryCard } from './logic.ts';

/** The entry a type was installed from (`types.json`'s source, `<marketplace>:<slug>@<at>`), as `<slug>@<marketplace>`; else null. */
export function entryOfInstall(installedFrom: string | undefined | null): string | null {
  const from = installedFrom ? parseMarketplaceInstallSource(installedFrom) : null;
  return from ? entryKey(from.slug, from.marketplace) : null;
}

/**
 * The address a card's prompt names it by: a marketplace's entry by its key; a type of this computer by the entry it
 * was installed from, else its id; a site's type by its id here once installed. Null: nothing names it (a site's type
 * not installed here), so it has no prompt.
 */
export function cardTypeUrl(card: Pick<GalleryCard, 'key' | 'source' | 'local'>): string | null {
  if (card.source.kind === 'marketplace') return typeUrl(card.key);
  if (!card.local) return null;
  return typeUrl(entryOfInstall(card.local.installedFrom) ?? card.local.id);
}

/** The address of an installed type's prompt, from its tile: the entry it was installed from, else its id. */
export const tileTypeUrl = (tile: { id: string; entry?: string }): string => typeUrl(tile.entry ?? tile.id);

/** The prompt, in the page's language: the template's name and address, then where the person says what to make. */
export function templatePrompt(t: Translate, name: string, url: string): string {
  return t('template.prompt', { name: name.replace(/\s+/g, ' ').trim(), url });
}
