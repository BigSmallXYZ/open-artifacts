/**
 * A template's prompt, with the output language for the agent (gallery/template-prompt.ts) and Copy beside it.
 * Copy takes exactly what is shown, so the person can add their request here or say it to their
 * agent after pasting. A template's details, its start form and an official template's install-and-start dialog show
 * it; the last one's button installs the template first (`action`).
 *
 * The box is left out of where a dialog puts the keyboard when it opens (`data-no-autofocus`, Dialog.tsx): the form's
 * own first control keeps it.
 */
import { useEffect, useId, useState } from 'react';
import { changePromptLanguage, PROMPT_LANGUAGES, readPromptLanguage, savePromptLanguage, templatePrompt, type PromptLanguage } from '../gallery/template-prompt.ts';
import type { Translate } from '../i18n.ts';
import { Icon, ICON } from '../look.tsx';

export interface PromptBoxProps {
  name: string;
  url: string;
  t: Translate;
  /** Under the box: what to do with it. */
  hint: string;
  /** The button's words, when it does more than copy (Install and copy). */
  action?: string;
  disabled?: boolean;
  /** Copies `text`, what is in the box now: true once it is copied. */
  onCopy(text: string): Promise<boolean>;
}

/** How long the button says Copied. */
const COPIED_MS = 2000;

export function PromptBox({ name, url, t, hint, action, disabled, onCopy }: PromptBoxProps) {
  const id = useId();
  const [language, setLanguage] = useState(readPromptLanguage);
  const [edited, setEdited] = useState<string | null>(null);
  const prompt = templatePrompt(t, name, url, language);
  const text = edited ?? prompt;
  const [copied, setCopied] = useState(false);
  useEffect(() => setCopied(false), [text]);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), COPIED_MS);
    return () => clearTimeout(timer);
  }, [copied]);
  function chooseLanguage(next: PromptLanguage) {
    setEdited(changePromptLanguage(t, { name, url }, text, language, next));
    setLanguage(next);
    savePromptLanguage(next);
  }
  const empty = text.trim() === '';
  return (
    <div className="oa-prompt" data-testid="template-prompt" data-no-autofocus="true">
      <div className="oa-prompt-head">
        <label className="oa-prompt-title" htmlFor={id}>{t('template.promptTitle')}</label>
        <label className="oa-prompt-language" title={t('template.languageHint')}>
          {t('template.outputLanguage')}
          <select data-testid="template-prompt-language" disabled={disabled} value={language} onChange={(event) => chooseLanguage(event.target.value as PromptLanguage)}>
            <option value="">{t('template.autoLanguage')}</option>
            {Object.entries(PROMPT_LANGUAGES).map(([code, label]) => <option key={code} value={code} lang={code}>{label}</option>)}
          </select>
        </label>
      </div>
      <textarea
        id={id}
        className="oa-prompt-text"
        data-testid="template-prompt-text"
        value={text}
        rows={4}
        dir="auto"
        spellCheck={false}
        onChange={(event) => setEdited(event.target.value)}
      />
      <div className="oa-prompt-footer">
        <p className="oa-prompt-hint" data-testid="template-prompt-hint">{hint}</p>
        <button
          type="button"
          className="oa-btn"
          data-testid="template-prompt-copy"
          data-copied={copied || undefined}
          disabled={disabled || empty}
          onClick={() => void onCopy(text).then((done) => done && setCopied(true))}
        >
          <Icon d={copied ? ICON.tick : ICON.copy} size={14} />
          {copied ? t('template.copied') : (action ?? t('template.copy'))}
        </button>
      </div>
    </div>
  );
}
