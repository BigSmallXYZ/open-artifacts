/**
 * A template's start form: what the type asks for at its start (`inputs`), its ready-made start requests (`templates`)
 * and, for a template on several bases, which one to make. Filled in, the store makes the artifact with it
 * (`create(typeId, start)`, {@link StartRequest}); the daemon writes the first request to the agent from the values.
 *
 * A tile or a gallery card whose type {@link needsStartForm} opens this instead of making the artifact at once.
 */
import type { StartRequest } from '../store.ts';
import type { TypeTile } from '../library/routes.ts';

/** A type with inputs or start prompts starts from its form; any other is made at once, as before. */
export function needsStartForm(tile: Pick<TypeTile, 'inputs' | 'templates'>): boolean {
  return (tile.inputs?.length ?? 0) > 0 || (tile.templates?.length ?? 0) > 0;
}

export interface StartDialogProps {
  tile: TypeTile;
  /** Makes the artifact with what was filled in (the store's `create(tile.id, start)`). */
  onStart: (start: StartRequest) => void;
  onClose: () => void;
}

/** The form itself. */
export function StartDialog(_props: StartDialogProps): null {
  return null;
}
