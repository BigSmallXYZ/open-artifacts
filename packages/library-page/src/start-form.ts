/**
 * A template's start form, the logic apart from its dialog (`components/StartDialog.tsx`): which types start from one,
 * what it shows (the type's inputs and start prompts, in the page's language, cut to their limits), what it starts
 * with, what keeps it from being sent, and the start it sends ({@link StartRequest}).
 *
 * Everything shown comes from the type's publisher: plain text, cut to the protocol's limits here again (a host may
 * hand the page a type the daemon did not clean), never HTML. The values sent are the inputs' own (a choice's value,
 * not its translated name); the daemon checks them again and writes the first request to the agent from them.
 */
import {
  i18nFor,
  inputsOf,
  localizedInputs,
  localizedStartPrompts,
  START_FILE_LIMITS,
  startFileNames,
  startFilePath,
  startPromptsOf,
  TEMPLATE_LIMITS,
  type ManifestInput,
  type ManifestTemplate,
  type StartValues,
} from '@openartifactsai/protocol';
import type { TypeTile } from './library/routes.ts';
import type { StartRequest } from './store.ts';

/** A type with inputs or start prompts starts from its form; any other is made at once, as before. */
export function needsStartForm(tile: Pick<TypeTile, 'inputs' | 'templates'>): boolean {
  return (tile.inputs?.length ?? 0) > 0 || (tile.templates?.length ?? 0) > 0;
}

/** A field of the form: the input, its words in the page's language, and its choices' names. */
export type StartField = ManifestInput & { optionNames?: Record<string, string> };

/** What the form shows for `tile` in `lang` (`t('time.locale')`). */
export interface StartFormView {
  /** The type's name and what it says it makes, in the page's language when it has them. */
  name: string;
  about: string;
  fields: StartField[];
  /** Its start prompts (their names translated; the prompts are the agent's, in the type's own words). */
  prompts: ManifestTemplate[];
  /** The built-in types it can be made as, the first the default. */
  bases: string[];
}

const clip = (value: unknown, max: number): string => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : '');

/** {@link StartFormView} of a tile. */
export function startFormView(tile: TypeTile, lang: string): StartFormView {
  const words = i18nFor(tile.i18n, lang);
  const fields = localizedInputs(inputsOf({ inputs: tile.inputs }), words).map((field) => ({
    ...field,
    label: clip(field.label, TEMPLATE_LIMITS.label) || field.id,
    ...(field.placeholder ? { placeholder: clip(field.placeholder, TEMPLATE_LIMITS.placeholder) } : {}),
    ...(field.help ? { help: clip(field.help, TEMPLATE_LIMITS.help) } : {}),
    ...(field.optionNames ? { optionNames: Object.fromEntries(Object.entries(field.optionNames).map(([value, name]) => [value, clip(name, TEMPLATE_LIMITS.option) || value])) } : {}),
  }));
  const prompts = localizedStartPrompts(startPromptsOf({ templates: tile.templates }), words).map((p) => ({ ...p, name: clip(p.name, TEMPLATE_LIMITS.templateName) || p.id }));
  return {
    name: clip(words.name ?? words.title ?? tile.title, TEMPLATE_LIMITS.title) || tile.id,
    about: clip(words.summary ?? tile.summary ?? words.description ?? tile.description, TEMPLATE_LIMITS.summary),
    fields,
    prompts,
    bases: (tile.base ?? []).filter((b) => typeof b === 'string' && b !== ''),
  };
}

/** What the person has filled in so far. */
export interface StartFormState {
  /** The start prompt picked (its id); null when the type has none. */
  prompt: string | null;
  /** The base picked; null when the type has one or none. */
  base: string | null;
  /** Each input's value: text (a choice's value) or a boolean. */
  values: Record<string, string | boolean>;
  /** The files added to a `files` or `source` input, by its id. */
  files: Record<string, File[]>;
}

/** The form as it opens: the first start prompt and base (honoring the prompt's own base when listed), each input's default (a choice's first when it must have one). */
export function initialStartForm(view: StartFormView): StartFormState {
  const values: Record<string, string | boolean> = {};
  for (const field of view.fields) {
    if (field.type === 'boolean') values[field.id] = field.default === true;
    else if (field.type === 'select') {
      const options = field.options ?? [];
      const given = typeof field.default === 'string' && options.includes(field.default) ? field.default : '';
      values[field.id] = given || (field.required ? (options[0] ?? '') : '');
    } else values[field.id] = typeof field.default === 'string' ? field.default : '';
  }
  const first = view.prompts[0] ?? null;
  const base = view.bases.length > 1 ? (first?.base && view.bases.includes(first.base) ? first.base : view.bases[0]!) : null;
  return { prompt: first?.id ?? null, base, values, files: {} };
}

/** Switches to a start prompt; if that prompt names one of the template's bases, switches `base` to match. */
export function selectStartPrompt(view: StartFormView, state: StartFormState, promptId: string): StartFormState {
  const picked = view.prompts.find((p) => p.id === promptId);
  const base = view.bases.length > 1 && picked?.base && view.bases.includes(picked.base) ? picked.base : state.base;
  return { ...state, prompt: promptId, base };
}

/** Why a field keeps the form from being sent: a key of the page's words. */
export type StartProblem = 'start.needed' | 'start.notUrl' | 'start.tooLong' | 'start.tooManyFiles' | 'start.fileTooLarge';

const takesFiles = (field: Pick<ManifestInput, 'type'>): boolean => field.type === 'files' || field.type === 'source';

/** The files of the whole form, in the order of its fields, as they are sent. */
export function startFilesOf(view: StartFormView, state: StartFormState): File[] {
  return view.fields.filter(takesFiles).flatMap((field) => state.files[field.id] ?? []);
}

/**
 * What keeps each field from being sent (by input id; none: it may be sent): a required one left empty (a `source`
 * takes text or files, a `boolean` must be ticked), an address that is not http(s), a text past the limit, too many
 * files in all, a file too large.
 */
export function startFormProblems(view: StartFormView, state: StartFormState): Record<string, StartProblem> {
  const out: Record<string, StartProblem> = {};
  let count = 0;
  for (const field of view.fields) {
    const value = state.values[field.id];
    const text = typeof value === 'string' ? value.trim() : '';
    const files = takesFiles(field) ? (state.files[field.id] ?? []) : [];
    count += files.length;
    if (files.some((file) => file.size > START_FILE_LIMITS.bytes)) out[field.id] = 'start.fileTooLarge';
    else if (count > START_FILE_LIMITS.files && files.length) out[field.id] = 'start.tooManyFiles';
    else if (typeof value === 'string' && value.length > TEMPLATE_LIMITS.value) out[field.id] = 'start.tooLong';
    else if (field.type === 'url' && text && !/^https?:\/\/\S+$/i.test(text)) out[field.id] = 'start.notUrl';
    else if (field.required && (field.type === 'boolean' ? value !== true : !text && !files.length)) out[field.id] = 'start.needed';
  }
  return out;
}

/**
 * The start the form sends: its prompt and base, the values (texts trimmed; a `files` input's value the paths its files
 * are kept at, `sources/<name>`; a `source` input's its text, then those paths), and the files. The names are the ones
 * the daemon keeps them under (`startFileNames` over the same list), so the request names what the agent finds.
 */
export function startRequestOf(view: StartFormView, state: StartFormState): StartRequest {
  const files = startFilesOf(view, state);
  const kept = startFileNames(files.map((file) => file.name)).map(startFilePath);
  const values: StartValues = {};
  let at = 0;
  for (const field of view.fields) {
    const value = state.values[field.id];
    const mine = takesFiles(field) ? kept.slice(at, (at += (state.files[field.id] ?? []).length)) : [];
    if (field.type === 'boolean') {
      if (typeof value === 'boolean') values[field.id] = value;
      continue;
    }
    const text = typeof value === 'string' ? value.trim() : '';
    const joined = [text, mine.join(', ')].filter(Boolean).join('\n\n');
    if (joined) values[field.id] = joined;
  }
  return {
    ...(state.base ? { base: state.base } : {}),
    ...(state.prompt ? { prompt: state.prompt } : {}),
    values,
    ...(files.length ? { files } : {}),
  };
}

/**
 * Whether two forms ask the same (a template's form drawn from its marketplace's listing, and the one its installed
 * type draws): the same fields (id, kind, required, choices), start prompts (ids, and the base each picks) and bases,
 * in the same order.
 */
export function sameStartForm(a: StartFormView, b: StartFormView): boolean {
  const field = (f: StartField) => JSON.stringify([f.id, f.type, f.required === true, f.options ?? []]);
  const prompt = (p: ManifestTemplate) => JSON.stringify([p.id, p.base ?? '']);
  const same = (x: readonly string[], y: readonly string[]) => x.length === y.length && x.every((v, i) => v === y[i]);
  return same(a.fields.map(field), b.fields.map(field)) && same(a.prompts.map(prompt), b.prompts.map(prompt)) && same(a.bases, b.bases);
}

/**
 * The form of `to` as it opens with what was filled in on `from`: each value whose input `to` still has and that it
 * takes (a choice it still offers; a tick for a box), the files of an input that still takes files, the start prompt
 * when `to` still offers it (with the base it picks there, {@link selectStartPrompt}), and the base the person picked
 * when `to` still offers it; anything else as `to` opens. A base that was only the prompt's own pick follows the
 * prompt as `to` has it.
 */
export function carryStartForm(from: StartFormView, state: StartFormState, to: StartFormView): StartFormState {
  let next = initialStartForm(to);
  for (const field of to.fields) {
    const before = from.fields.find((f) => f.id === field.id);
    if (!before) continue;
    const value = state.values[field.id];
    if (field.type === 'boolean') {
      if (before.type === 'boolean' && typeof value === 'boolean') next.values[field.id] = value;
    } else if (typeof value === 'string' && before.type !== 'boolean') {
      if (field.type !== 'select' || (field.options ?? []).includes(value) || (value === '' && !field.required)) next.values[field.id] = value;
    }
    const files = state.files[field.id] ?? [];
    if (files.length && takesFiles(field) && takesFiles(before)) next.files[field.id] = [...files];
  }
  const wasPrompt = from.prompts.find((p) => p.id === state.prompt);
  const isPrompt = to.prompts.find((p) => p.id === state.prompt);
  if (isPrompt) next = selectStartPrompt(to, next, isPrompt.id);
  // The base the prompt picked on `from` (not the person) gives way to the one it picks on `to`.
  const promptPicked = wasPrompt?.base !== undefined && wasPrompt.base === state.base && isPrompt?.base !== undefined && to.bases.includes(isPrompt.base);
  if (state.base !== null && to.bases.length > 1 && to.bases.includes(state.base) && !promptPicked) next.base = state.base;
  return next;
}

/** A size for a file's line: KB under a megabyte, else MB with one decimal. */
export function fileSizeText(bytes: number): string {
  return bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}
