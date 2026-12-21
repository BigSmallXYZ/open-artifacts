/**
 * A template's prompt, in a box the person reads before copying it: the sentence that has their agent make an artifact
 * with the template (gallery/template-prompt.ts), with Copy beside it. The box is a text field: what is in it is what
 * Copy copies, so the person can say what to make right after the sentence, or copy it as it is and say it to their
 * agent after pasting. A template's details, its start form and an official template's install-and-start dialog show
 * it; the last one's button installs the template first (`action`).
 *
 * The box is left out of where a dialog puts the keyboard when it opens (`data-no-autofocus`, Dialog.tsx): the form's
 * own first control keeps it.
 */
import { useEffect, useId, useState } from 'react';
import type { Translate } from '../i18n.ts';
import { Icon, ICON } from '../look.tsx';

export interface PromptBoxProps {
  /** The sentence the box starts with. */
  prompt: string;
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

export function PromptBox({ prompt, t, hint, action, disabled, onCopy }: PromptBoxProps) {
  const id = useId();
  const [text, setText] = useState(prompt);
  const [copied, setCopied] = useState(false);
  useEffect(() => setText(prompt), [prompt]);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), COPIED_MS);
    return () => clearTimeout(timer);
  }, [copied]);
  const empty = text.trim() === '';
  return (
    <div className="oa-prompt" data-testid="template-prompt" data-no-autofocus="true">
      <label className="oa-prompt-title" htmlFor={id}>
        {t('template.promptTitle')}
      </label>
      <div className="oa-prompt-box">
        <textarea
          id={id}
          className="oa-prompt-text"
          data-testid="template-prompt-text"
          value={text}
          rows={2}
          dir="auto"
          spellCheck={false}
          onChange={(event) => setText(event.target.value)}
        />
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
      <p className="oa-prompt-hint" data-testid="template-prompt-hint">
        {hint}
      </p>
    </div>
  );
}
