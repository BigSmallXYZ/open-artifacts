/**
 * A template's start form, the logic apart from its dialog (`components/StartDialog.tsx`): which types start from one,
 * and what it is filled in with.
 */
import type { TypeTile } from './library/routes.ts';

/** A type with inputs or start prompts starts from its form; any other is made at once, as before. */
export function needsStartForm(tile: Pick<TypeTile, 'inputs' | 'templates'>): boolean {
  return (tile.inputs?.length ?? 0) > 0 || (tile.templates?.length ?? 0) > 0;
}
