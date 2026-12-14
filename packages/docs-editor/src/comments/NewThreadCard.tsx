/** The card of a thread being written: the words it will hang on (what the cells are, on several), and its text box. */
import { annotateWord } from '@openartifactsai/editor-kit';
import { ChromeButton } from '@openartifactsai/editor-kit/react';
import { ConfirmDialog } from '@openartifactsai/ui';
import { type ReactNode, type Ref, useState } from 'react';
import { assignableIn, cancelComposer, createThread, mentionsAgent } from './actions.ts';
import { Composer, EDITORS_ONLY_SEND_BOX, type SendBoxSpec, useAssignBox } from './Composer.tsx';
import { annotate, keepMarking, marksWaiting, postWithMarks } from './marks.ts';
import { agentNeedsEditAccess, canAskAgent, rememberSend, rememberedSend, setCommentUi, useCommentUi } from './store.ts';

/**
 * The marks that go with the comment (how many, "Add marks" or "Keep marking"), and while the picture is taken or when it
 * could not be: "Try again" and "Post without picture". Nothing where marks cannot be drawn now.
 */
function MarksLine(): ReactNode {
  annotate.store(state => state.history);
  const picture = annotate.store(state => state.picture);
  if (!annotate.ready()) return null;
  const count = annotate.marks().length;
  return (
    <div className="mt-1.5 flex flex-col gap-1.5" data-comment-marks-line="">
      <div className="flex items-center gap-2 text-[12px] text-chrome-muted">
        <span className="min-w-0 flex-1 truncate" data-comment-marks-count="">{count === 0 ? '' : count === 1 ? annotateWord('oneMark') : annotateWord('marks', count)}</span>
        <ChromeButton className="h-6 shrink-0 px-2 text-[12px]" onMouseDown={event => event.preventDefault()} onClick={keepMarking}>
          {annotateWord(count === 0 ? 'addMarks' : 'keepMarking')}
        </ChromeButton>
      </div>
      {picture.status === 'busy' ? (
        <div className="text-[12px] text-chrome-muted" role="status">
          {annotateWord('capturing')}
        </div>
      ) : null}
      {picture.status === 'failed' ? (
        <div className="flex flex-col gap-1.5" role="alert" data-comment-picture-failed={picture.error}>
          <span className="text-[12px] text-red-600 dark:text-red-400">{annotateWord('captureFailed')}</span>
          <div className="flex justify-end gap-1">
            <ChromeButton className="h-6 px-2 text-[12px]" onMouseDown={event => event.preventDefault()} onClick={() => void annotate.retry()}>
              {annotateWord('tryAgain')}
            </ChromeButton>
            <ChromeButton className="h-6 bg-chrome-accent px-2 text-[12px] text-white hover:bg-chrome-accent hover:brightness-110" onMouseDown={event => event.preventDefault()} onClick={() => void annotate.postWithoutPicture()}>
              {annotateWord('postWithout')}
            </ChromeButton>
          </div>
        </div>
      ) : null}
    </div>
  );
}

/** `flat`: a row of the comments list rather than a card beside the text. */
export function NewThreadCard({ cardRef, flat = false }: { cardRef?: Ref<HTMLDivElement>; flat?: boolean }): ReactNode {
  const composer = useCommentUi(state => state.composer);
  useCommentUi(state => state.agent);
  const [busy, setBusy] = useState(false);
  const [discard, setDiscard] = useState(false);
  const assignBox = useAssignBox(!composer || (canAskAgent() && (mentionsAgent(composer.text) || (composer.send ?? rememberedSend()))) ? null : assignableIn(composer.text));
  const opened = useCommentUi(state => state.composerOpened);
  // The marks waiting change what the composer may send.
  annotate.store(state => state.history);
  const picturing = annotate.store(state => state.picture.status === 'busy');
  if (!composer) return null;
  const marked = marksWaiting();
  const setText = (text: string) => {
    const current = useCommentUi.getState().composer;
    if (current) setCommentUi({ composer: { ...current, text } });
  };
  const locked = mentionsAgent(composer.text);
  const sendBox: SendBoxSpec | undefined = canAskAgent()
    ? {
        checked: locked || (composer.send ?? rememberedSend()),
        locked,
        tag: true,
        onChange: send => {
          const current = useCommentUi.getState().composer;
          if (current) setCommentUi({ composer: { ...current, send } });
          rememberSend(send);
        },
      }
    : agentNeedsEditAccess()
      ? EDITORS_ONLY_SEND_BOX
      : undefined;
  return (
    <div
      ref={cardRef}
      className={flat ? 'bg-chrome-hover p-3 text-chrome-fg' : 'pointer-events-auto rounded-[12px] bg-chrome p-3 text-chrome-fg shadow-chrome-popup ring-1 ring-chrome-accent/50'}
      data-comment-card="new"
    >
      {composer.clamped ? <div className="mb-2 text-[12px] text-chrome-muted">Long selection — your comment will attach to the beginning of it.</div> : null}
      {composer.anchor.kind === 'cells' ? <div className="mb-2 truncate border-l-2 border-[rgb(255_196_0/0.8)] pl-2 text-[12px] text-chrome-muted">{composer.label}</div> : null}
      <Composer
        key={opened}
        autoFocus
        label="Add a comment"
        placeholder={canAskAgent() ? 'Comment, or @ to mention someone or the agent' : 'Comment, or @ to mention someone'}
        submitLabel="Comment"
        value={composer.text}
        onChange={setText}
        busy={busy || picturing}
        sendBox={sendBox}
        assignBox={assignBox?.spec}
        allowEmpty={marked}
        extra={<MarksLine />}
        onSubmit={text => {
          const current = useCommentUi.getState().composer;
          const send = sendBox?.checked ?? false;
          const assign = assignBox?.spec.checked ? assignBox.spec.who : null;
          setBusy(true);
          const posted = current && marksWaiting() ? postWithMarks(current, text, send, assign) : createThread(text, current, send, assign);
          void posted.finally(() => setBusy(false));
        }}
        onCancel={() => (composer.text.trim() ? setDiscard(true) : cancelComposer())}
      />
      <ConfirmDialog
        open={discard}
        onOpenChange={setDiscard}
        title="Discard comment?"
        description="Your unsent comment will be lost."
        confirmLabel="Discard"
        danger
        onConfirm={cancelComposer}
      />
    </div>
  );
}
