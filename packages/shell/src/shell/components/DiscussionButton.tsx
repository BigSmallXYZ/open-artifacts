/**
 * "Discussion": where the artifact is discussed in the app that shows it (its chats, the comment threads sent to its
 * agents), as that app says (`artifacts.links`). Nothing shows while it says nothing: a browser tab has no such list.
 */
import { MessageCircle, MessagesSquare } from 'lucide-react';
import { Button, Menu, MenuItem, MenuLabel } from '@openartifactsai/ui';
import { t } from '../../lib/i18n.ts';
import { openLink } from '../actions.ts';
import { useShell } from '../store.ts';

export function DiscussionButton() {
  const links = useShell((state) => state.links);
  if (!links.length) return null;
  return (
    <Menu
      align="end"
      trigger={
        <Button size="lg" variant="ghost" title={t('discussionTitle')} icon={<MessagesSquare className="size-4" />} data-discussion-button="">
          <span className="max-sm:hidden">{t('discussionCount', { count: links.length })}</span>
        </Button>
      }
    >
      <div role="none" data-discussion-list="" className="max-w-80">
        <MenuLabel>{t('discussionTitle')}</MenuLabel>
        {links.map((link) => (
          <MenuItem key={link.key} icon={link.kind === 'comment' ? <MessageCircle className="size-4" /> : <MessagesSquare className="size-4" />} onSelect={() => void openLink(link.key)}>
            <span className="flex min-w-0 flex-col">
              <span className="truncate">{link.title}</span>
              {link.detail ? <span className="truncate text-xs text-fg-muted">{link.detail}</span> : null}
            </span>
          </MenuItem>
        ))}
      </div>
    </Menu>
  );
}
