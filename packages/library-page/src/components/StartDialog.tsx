/**
 * A template's start form: what the type asks for at its start (`inputs`), its ready-made start requests (`templates`)
 * and, for a template on several bases, which one to make. Filled in, the store makes the artifact with it
 * (`create(typeId, start)`, {@link StartRequest}); the daemon writes the first request to the agent from the values.
 *
 * A tile or a gallery card whose type needs one (`needsStartForm`, start-form.ts) opens this through the store's
 * `begin` instead of making the artifact at once. Its controls ({@link StartFields}, {@link useStartForm}) are also the
 * form of an official template's install-and-start dialog (gallery/TemplateUse.tsx), drawn from the marketplace's
 * listing before the template is installed.
 *
 * On a narrow page (a side panel) the form takes the whole page: back, the name (and Official for an official
 * template's), its picture, what it is and what it is based on, the fields, then the note and Start at the foot.
 *
 * Copy prompt, beside Cancel and Start, is the way round the form: it copies the sentence that has the person's agent
 * make an artifact with this template (gallery/template-prompt.ts) and closes the form; the agent asks for what the
 * template needs.
 *
 * Every word the type's publisher wrote (names, labels, placeholders, help, choices) is shown as text, cut to its limit
 * (start-form.ts): React puts it in as text, never as HTML. A `source` input is one box: type or paste text or an
 * address, or drop files on it (or pick them); a `files` input takes files only. The files become part of the artifact.
 */
import { useMemo, useRef, useState, type Dispatch, type DragEvent, type ReactNode, type SetStateAction } from 'react';
import { START_FILE_LIMITS, TEMPLATE_LIMITS } from '@openartifactsai/protocol';
import type { StartRequest } from '../store.ts';
import type { TypeTile } from '../library/routes.ts';
import { usePageEnv } from '../env.tsx';
import { isKey, type Translate } from '../i18n.ts';
import { Doodle, Icon, ICON, TileIcon, tileLook, TypeIcon, typeStyle } from '../look.tsx';
import { usePage } from '../store.ts';
import { basedOnText, CardArt, OfficialMark } from '../gallery/TemplateCard.tsx';
import { cardTypeUrl, templatePrompt, tileTypeUrl } from '../gallery/template-prompt.ts';
import { fileSizeText, initialStartForm, selectStartPrompt, startFormProblems, startFormView, startRequestOf, type StartField, type StartFormState, type StartFormView, type StartProblem } from '../start-form.ts';
import { Dialog } from './Dialog.tsx';
import { PanelBar, useNarrow } from './Panel.tsx';
import { sentences } from '../narrow.ts';

export interface StartDialogProps {
  tile: TypeTile;
  /** What the form opens with (something filled in already); the form's own defaults without it. */
  initial?: StartFormState | null;
  /** Makes the artifact with what was filled in (the store's `create(tile.id, start)`). */
  onStart: (start: StartRequest) => void;
  onClose: () => void;
}

const typeName = (t: Translate, id: string): string => {
  const key = `type.${id}`;
  return isKey(key) ? t(key) : id;
};

/** A start form's state: what is filled in, what keeps it from being sent, and whether the person has tried to send it. */
export interface StartFormHandle {
  view: StartFormView;
  state: StartFormState;
  setState: Dispatch<SetStateAction<StartFormState>>;
  problems: Record<string, StartProblem>;
  tried: boolean;
  /**
   * The person sends it: the problems show from now on, and when there are some the keyboard goes to the first field
   * that keeps it back (in `root`). Answers whether it may be sent.
   */
  send(root: HTMLElement | null): boolean;
}

/** The state of `view`'s form, opened with `initial` when given (else the form's own defaults). */
export function useStartForm(view: StartFormView, initial?: StartFormState | null): StartFormHandle {
  const [state, setState] = useState<StartFormState>(() => initial ?? initialStartForm(view));
  // Problems show once the person has tried to start: not while they are still filling the form in.
  const [tried, setTried] = useState(false);
  const problems = startFormProblems(view, state);
  return {
    view,
    state,
    setState,
    problems,
    tried,
    send(root) {
      setTried(true);
      const first = view.fields.find((field) => problems[field.id]);
      if (!first) return true;
      root?.querySelector<HTMLElement>(`[data-input="${first.id}"]`)?.focus();
      return false;
    },
  };
}

/** The form's controls: its start prompts, its base (several), and each of its inputs. */
export function StartFields({ form, t }: { form: StartFormHandle; t: Translate }) {
  const { view, state, setState, problems, tried } = form;
  const setValue = (id: string, value: string | boolean) => setState((s) => ({ ...s, values: { ...s.values, [id]: value } }));
  const addFiles = (id: string, list: FileList | readonly File[] | null) => {
    const added = [...(list ?? [])];
    if (added.length) setState((s) => ({ ...s, files: { ...s.files, [id]: [...(s.files[id] ?? []), ...added] } }));
  };
  const dropFile = (id: string, index: number) => setState((s) => ({ ...s, files: { ...s.files, [id]: (s.files[id] ?? []).filter((_, i) => i !== index) } }));
  return (
    <>
      {view.prompts.length > 1 && (
        <fieldset className="oa-start-choice" data-testid="start-prompts">
          <legend className="oa-field-label">{t('start.prompt')}</legend>
          {view.prompts.map((p) => (
            <label key={p.id} className="oa-start-radio">
              <input type="radio" name="oa-start-prompt" value={p.id} checked={state.prompt === p.id} onChange={() => setState((s) => selectStartPrompt(view, s, p.id))} />
              <span>{p.name}</span>
            </label>
          ))}
        </fieldset>
      )}
      {view.bases.length > 1 && (
        <>
          <label className="oa-field-label" htmlFor="oa-start-base">
            {t('start.base')}
          </label>
          <select id="oa-start-base" className="oa-start-select" data-testid="start-base" value={state.base ?? ''} onChange={(event) => setState((s) => ({ ...s, base: event.target.value }))}>
            {view.bases.map((base) => (
              <option key={base} value={base}>
                {typeName(t, base)}
              </option>
            ))}
          </select>
        </>
      )}
      {view.fields.map((field) => (
        <Field
          key={field.id}
          field={field}
          t={t}
          value={state.values[field.id]}
          files={state.files[field.id] ?? []}
          problem={tried ? problems[field.id] : undefined}
          onValue={(value) => setValue(field.id, value)}
          onFiles={(list) => addFiles(field.id, list)}
          onDropFile={(index) => dropFile(field.id, index)}
        />
      ))}
    </>
  );
}

/** The form itself. */
export function StartDialog({ tile, initial, onStart, onClose }: StartDialogProps) {
  const { t, api } = usePageEnv();
  const lang = t('time.locale');
  const view = useMemo(() => startFormView(tile, lang), [tile, lang]);
  const form = useStartForm(view, initial);
  const root = useRef<HTMLFormElement>(null);
  const narrow = useNarrow();
  const card = usePage((s) => (s.startCard?.local?.id === tile.id || s.startCard?.id === tile.id ? s.startCard : null));
  const copyPrompt = usePage((s) => s.copyPrompt);
  // Copy prompt: in place of the form, the sentence that has an agent make it with this template (template-prompt.ts).
  const copy = (
    <button
      type="button"
      className="oa-btn oa-start-copy"
      data-testid="start-copy-prompt"
      title={t('template.promptHint')}
      onClick={() => {
        const url = (card && cardTypeUrl(card)) ?? tileTypeUrl(tile);
        void copyPrompt(templatePrompt(t, view.name, url)).then((copied) => copied && onClose());
      }}
    >
      <Icon d={ICON.copy} size={14} />
      {t('template.copyPrompt')}
    </button>
  );
  const submit = (
    <button type="submit" className="oa-btn" data-primary="true" data-testid="start-submit">
      {t('start.submit')}
    </button>
  );

  if (narrow) {
    const base = tile.base?.find((id) => id) ?? null;
    const art = base ?? tile.id;
    const line = sentences([view.about, tile.base?.length ? t('template.lineInstalled', { based: basedOnText(tile.base, t) }) : '']);
    return (
      <Dialog label={t('start.title', { name: view.name })} onClose={onClose} wide panel testId="start-dialog">
        <form
          ref={root}
          className="oa-start"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            if (form.send(root.current)) onStart(startRequestOf(view, form.state));
          }}
        >
          <PanelBar title={view.name} onBack={onClose} t={t} mark={card?.source.kind === 'marketplace' && card.source.official ? <OfficialMark t={t} /> : null} />
          <div className="oa-pbody">
            <div className="oa-ppic">
              {card && card.images.length > 0 ? (
                <CardArt card={card} size={40} />
              ) : (
                <span className="oa-ppic-art" style={typeStyle(art)}>
                  <Doodle type={art} />
                  <TypeIcon type={art} size={40} />
                </span>
              )}
            </div>
            {line && (
              <p className="oa-pline" data-testid="panel-line" dir="auto">
                {line}
              </p>
            )}
            <StartFields form={form} t={t} />
          </div>
          <footer className="oa-pfoot">
            <p className="oa-start-note">{t('start.note')}</p>
            {submit}
            {copy}
          </footer>
        </form>
      </Dialog>
    );
  }

  return (
    <Dialog label={t('start.title', { name: view.name })} onClose={onClose} wide testId="start-dialog">
      <form
        ref={root}
        className="oa-start"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          if (form.send(root.current)) onStart(startRequestOf(view, form.state));
        }}
      >
        <div className="oa-dialog-head">
          <span className="oa-glyph" style={typeStyle(tileLook(tile))}>
            <TileIcon tile={tile} size={20} src={tile.icon && api.typeIconUrl ? api.typeIconUrl(tile.id) : null} />
          </span>
          <h2>{view.name}</h2>
        </div>
        {view.about && <p className="oa-start-about">{view.about}</p>}
        <div className="oa-start-body">
          <StartFields form={form} t={t} />
        </div>
        <p className="oa-start-note">{t('start.note')}</p>
        <div className="oa-dialog-actions">
          {copy}
          <button type="button" className="oa-btn" onClick={onClose}>
            {t('dialog.cancel')}
          </button>
          {submit}
        </div>
      </form>
    </Dialog>
  );
}

/** One input: its label (and whether it is required), the control its kind takes, its help, and what keeps it back. */
function Field({ field, t, value, files, problem, onValue, onFiles, onDropFile }: {
  field: StartField;
  t: Translate;
  value: string | boolean | undefined;
  files: readonly File[];
  problem: string | undefined;
  onValue(value: string | boolean): void;
  onFiles(list: FileList | readonly File[] | null): void;
  onDropFile(index: number): void;
}) {
  const id = `oa-start-${field.id}`;
  const described = [field.help ? `${id}-help` : '', problem ? `${id}-problem` : ''].filter(Boolean).join(' ') || undefined;
  const common = {
    id,
    'data-input': field.id,
    'aria-describedby': described,
    ...(problem ? { 'aria-invalid': true as const } : {}),
    ...(field.required ? { 'aria-required': true as const } : {}),
  };
  const text = typeof value === 'string' ? value : '';
  const label = (
    <>
      {field.label}
      {field.required && <span className="oa-start-required"> {t('start.requiredMark')}</span>}
    </>
  );
  let control: ReactNode;
  switch (field.type) {
    case 'boolean':
      return (
        <div className="oa-start-field" data-field={field.id}>
          <label className="oa-start-check">
            <input type="checkbox" {...common} checked={value === true} onChange={(event) => onValue(event.target.checked)} />
            <span>{label}</span>
          </label>
          <FieldNotes id={id} help={field.help} problem={problem} t={t} />
        </div>
      );
    case 'select':
      control = (
        <select {...common} className="oa-start-select" value={text} onChange={(event) => onValue(event.target.value)}>
          {!field.required && <option value="">{t('start.none')}</option>}
          {(field.options ?? []).map((option) => (
            <option key={option} value={option}>
              {field.optionNames?.[option] ?? option}
            </option>
          ))}
        </select>
      );
      break;
    case 'longtext':
      control = <textarea {...common} className="oa-start-text" rows={4} value={text} placeholder={field.placeholder} maxLength={TEMPLATE_LIMITS.value} onChange={(event) => onValue(event.target.value)} />;
      break;
    case 'files':
      control = <Files field={field} files={files} t={t} onFiles={onFiles} onDropFile={onDropFile} common={common} />;
      break;
    case 'source':
      control = (
        <Files field={field} files={files} t={t} onFiles={onFiles} onDropFile={onDropFile}>
          <textarea {...common} className="oa-start-text" rows={4} value={text} placeholder={field.placeholder ?? t('start.sourcePlaceholder')} maxLength={TEMPLATE_LIMITS.value} onChange={(event) => onValue(event.target.value)} />
        </Files>
      );
      break;
    default:
      control = (
        <input
          {...common}
          type={field.type === 'url' ? 'url' : 'text'}
          value={text}
          placeholder={field.placeholder}
          maxLength={TEMPLATE_LIMITS.value}
          autoComplete="off"
          spellCheck={field.type !== 'url'}
          onChange={(event) => onValue(event.target.value)}
        />
      );
  }
  return (
    <div className="oa-start-field" data-field={field.id}>
      {field.type === 'files' ? <span className="oa-field-label" id={`${id}-label`}>{label}</span> : <label className="oa-field-label" htmlFor={id}>{label}</label>}
      {control}
      <FieldNotes id={id} help={field.help} problem={problem} t={t} />
    </div>
  );
}

function FieldNotes({ id, help, problem, t }: { id: string; help?: string; problem?: string; t: Translate }) {
  return (
    <>
      {help && (
        <p id={`${id}-help`} className="oa-start-help">
          {help}
        </p>
      )}
      {problem && isKey(problem) && (
        <p id={`${id}-problem`} className="oa-field-error" role="alert">
          {t(problem, { files: String(START_FILE_LIMITS.files), size: `${START_FILE_LIMITS.bytes / 1024 / 1024} MB` })}
        </p>
      )}
    </>
  );
}

/**
 * Where files go: a drop zone with an Add files button and the files added, each with Remove. For a `source` input the
 * text box inside it takes the drop too.
 */
function Files({ field, files, t, onFiles, onDropFile, children, common }: {
  field: StartField;
  files: readonly File[];
  t: Translate;
  onFiles(list: FileList | readonly File[] | null): void;
  onDropFile(index: number): void;
  children?: ReactNode;
  /** The `files` input's own attributes (its id, what describes it), on its Add files button. */
  common?: Record<string, unknown>;
}) {
  const picker = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const carriesFiles = (event: DragEvent) => [...event.dataTransfer.types].includes('Files');
  return (
    <div
      className="oa-start-drop"
      data-over={over ? 'true' : undefined}
      data-testid={`start-drop-${field.id}`}
      onDragOver={(event) => {
        if (!carriesFiles(event)) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = 'copy';
        setOver(true);
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOver(false);
      }}
      onDrop={(event) => {
        if (!carriesFiles(event)) return;
        event.preventDefault();
        setOver(false);
        onFiles(event.dataTransfer.files);
      }}
    >
      {children}
      <div className="oa-start-drop-row">
        <button
          type="button"
          className="oa-btn"
          {...(common ?? {})}
          aria-labelledby={common ? `oa-start-${field.id}-label oa-start-${field.id}-add` : undefined}
          onClick={() => picker.current?.click()}
        >
          <Icon d={ICON.plus} />
          <span id={`oa-start-${field.id}-add`}>{t('start.addFiles')}</span>
        </button>
        <span className="oa-start-drop-hint">{t(field.type === 'source' ? 'start.dropSource' : 'start.dropFiles')}</span>
        <input
          ref={picker}
          type="file"
          multiple
          hidden
          data-testid={`start-files-${field.id}`}
          onChange={(event) => {
            onFiles(event.target.files);
            event.target.value = '';
          }}
        />
      </div>
      {files.length > 0 && (
        <ul className="oa-start-files">
          {files.map((file, index) => (
            <li key={`${file.name}-${index}`}>
              <span className="oa-start-file-name">{file.name}</span>
              <span className="oa-start-file-size">{fileSizeText(file.size)}</span>
              <button type="button" className="oa-start-remove" aria-label={t('start.removeFile', { name: file.name })} onClick={() => onDropFile(index)}>
                <Icon d={ICON.clear} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
