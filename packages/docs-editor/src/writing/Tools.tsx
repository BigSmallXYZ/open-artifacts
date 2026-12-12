import { ChromeButton, ChromeMenu, ChromeMenuItem, ChromeMenuLabel, ChromeMenuSeparator } from '@openartifactsai/editor-kit/react';
import { BookOpenCheck, Sparkles } from 'lucide-react';
import { type ReactNode } from 'react';
import { maybeSession } from '../app/session.ts';
import { useDocs } from '../app/store.ts';
import { useEditor } from '../editor/format.ts';
import type { MenuHold } from '../selbar/FormatControls.tsx';
import { useSuggestMode } from '../suggest/mode.ts';
import { LABELS, type Tool } from './requests.ts';
import { openWork } from './store.ts';

function item(tool: Tool, reason?: string): ReactNode {
  return (
    <ChromeMenuItem key={tool} disabled={!!reason} reason={reason} onSelect={() => openWork(tool)}>
      {LABELS[tool]}
    </ChromeMenuItem>
  );
}

export function WritingMenu({ hold }: { hold: MenuHold }): ReactNode {
  const suggesting = useSuggestMode(state => state.suggesting);
  if (!maybeSession()?.sample || suggesting) return null;
  const label = 'Ask Agent about the selection';
  return (
    <ChromeMenu
      side={hold.side}
      tip={{ label }}
      onOpenChange={open => hold.onMenu('writing', open)}
      trigger={
        <ChromeButton square aria-label={label}>
          <Sparkles className="size-4 text-chrome-accent" />
        </ChromeButton>
      }
    >
      {item('clear')}
      {item('spell')}
      {item('short')}
      {item('versions')}
      {item('steel')}
      <ChromeMenuSeparator />
      {item('change')}
    </ChromeMenu>
  );
}

export function ReviewMenu(): ReactNode {
  const ready = useEditor(state => !!state.view);
  const selected = useEditor(state => state.state && !state.state.selection.empty);
  const editing = useDocs(state => state.writable) && !selected;
  const suggesting = useSuggestMode(state => state.suggesting);
  if (!ready || !maybeSession()?.sample) return null;
  return (
    <ChromeMenu
      tip={{ label: 'Review' }}
      align="end"
      trigger={
        <ChromeButton square aria-label="Review">
          <BookOpenCheck className="size-4" />
        </ChromeButton>
      }
    >
      <ChromeMenuLabel>This tab</ChromeMenuLabel>
      {item('review')}
      {item('facts')}
      {item('second')}
      {item('summary')}
      <ChromeMenuSeparator />
      {item('catchUp')}
      {item('turn')}
      <ChromeMenuSeparator />
      {item('continue', suggesting ? 'Switch to Editing to continue writing' : editing ? undefined : 'Put the cursor in an editable paragraph')}
    </ChromeMenu>
  );
}
