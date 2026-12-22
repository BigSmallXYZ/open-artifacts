/**
 * The menu of a right-click in the artifact's page (`context-menu.ts`). The page asked for it and waits to hear what
 * became of it, so every way it closes tells the page (`context_do`).
 */
import { Link2, MessageSquare, MessagesSquare, Paperclip } from 'lucide-react';
import { Menu, MenuItem, MenuSeparator } from '@openartifactsai/ui';
import { mayComment } from '../../lib/cloud.ts';
import { t, type MessageKey } from '../../lib/i18n.ts';
import { contextAsk, contextAttach, contextComment, contextCopyLink, closeContextMenu } from '../actions.ts';
import { contextRows, type ContextMenuState, type ContextRow } from '../context-menu.ts';
import { useAgentName, useMayAsk, useRole } from '../hooks.ts';
import { useShell } from '../store.ts';

/** The words of a row: about the selection, the whole artifact, or the one thing. */
function rowKey(row: ContextRow, menu: ContextMenuState): MessageKey {
  const of = menu.selection ? 'Selection' : menu.whole ? 'Whole' : '';
  if (row === 'comment') return `contextComment${of}`;
  if (row === 'attach') return `contextAttach${of}`;
  if (row === 'ask') return menu.whole ? 'contextAskWhole' : 'contextAsk';
  return menu.whole ? 'contextCopyWhole' : 'contextCopy';
}

const RUN: Record<ContextRow, (menu: ContextMenuState) => void> = {
  comment: () => contextComment(),
  attach: (menu) => void contextAttach(menu, 'attach'),
  ask: (menu) => void contextAsk(menu),
  copy: (menu) => void contextCopyLink(menu),
};

const ICON = { comment: MessageSquare, attach: Paperclip, ask: MessagesSquare, copy: Link2 } as const;

export function ContextMenu() {
  const menu = useShell((state) => state.contextMenu);
  const hostAttach = useShell((state) => state.hostAttach);
  const agent = useAgentName();
  const mayAsk = useMayAsk();
  const role = useRole();
  // The Ask pane is part of the bar: with the bar hidden, Ask is offered only through an app that holds the chat.
  const barHidden = useShell((state) => state.barHidden);
  if (!menu) return null;
  const rows = contextRows(menu, { mayComment: mayComment(role), hostAttach, mayAsk: mayAsk && !barHidden });
  return (
    <>
      {/* The page is another document: a press there reaches no menu, so this takes it and closes. */}
      <div
        className="absolute inset-0 z-10"
        onPointerDown={() => closeContextMenu()}
        onContextMenu={(event) => {
          event.preventDefault();
          closeContextMenu();
        }}
      />
      <Menu
        open
        at={{ x: menu.x, y: menu.y }}
        onOpenChange={(next) => (next ? undefined : closeContextMenu())}
        trigger={<span aria-hidden="true" className="pointer-events-none fixed size-0" style={{ left: menu.x, top: menu.y }} />}
      >
        <div role="none" data-context-menu="">
          {rows.map((row) => {
            const Icon = ICON[row];
            return (
              <span key={row} className="contents">
                {row === 'copy' && rows.length > 1 ? <MenuSeparator /> : null}
                <MenuItem icon={<Icon className="size-4" />} onSelect={() => RUN[row](menu)}>
                  {t(rowKey(row, menu), { agent })}
                </MenuItem>
              </span>
            );
          })}
        </div>
      </Menu>
    </>
  );
}
