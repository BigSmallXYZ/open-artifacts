/**
 * A card's links, widest role first (editor, commenter, viewer).
 *
 * - Where this panel changes the share (this network, a live site managed from here, a site's own Shell): Copy link
 *   or Turn on, and a ⋯ menu to turn it off or reset it (`LinkRow`).
 * - Elsewhere: the link to copy when there is one (`LinkLineRow`).
 * - A role the site does not offer is greyed, with why: coming soon, a paid feature (with Upgrade), the other way of
 *   sharing, or not offered.
 */

import type { ShareRole, ShareView } from '@openartifactsai/protocol';
import { MoreHorizontal, QrCode as QrIcon } from 'lucide-react';
import { useContext, useState, type ReactNode } from 'react';
import { Button, IconButton, cn } from '@openartifactsai/ui';
import { t } from '../../../../lib/i18n.ts';
import type { LinkLine } from '../../../../lib/share-targets.ts';
import { copyShareLink, invitationAddress } from '../../../actions.ts';
import { Circle, CopyButton, Label, LayersContext, LINK_TITLE, OutLink, PanelMenu, PILL, ROLE_ICON, ROLE_NOTE, ROW, type PanelMenuItem } from '../parts.tsx';
import type { ShareChange } from './People.tsx';
import { QrCode } from './QrCode.tsx';

/**
 * A role's link where this panel changes it: Copy link when on, Turn on when off, and its ⋯ menu. `copy` replaces the
 * plain copy (this network's links open it to the network first; a site's link is copied as it is). `qr` (this
 * network's card) adds a QR code of the invitation once the network is open, for a phone there to scan.
 */
export function LinkRow({ role, view, change, copy, qr }: { role: ShareRole; view: ShareView; change: ShareChange; copy?: ((role: ShareRole, url: string) => void) | undefined; qr?: boolean }) {
  const layers = useContext(LayersContext);
  const [showQr, setShowQr] = useState(false);
  const link = view.links[role];
  if (!link) return null;
  const tailnet = view.lan && view.tailnet ? view.tailnet.links[role] : undefined;
  const items: PanelMenuItem[] = [
    ...(link.on && tailnet
      ? [{ key: 'tailnet', label: t('copyTailnet'), sub: t('copyTailnetNote', { address: view.tailnet!.address }), run: () => void copyShareLink(role, tailnet) }]
      : []),
    link.on
      ? { key: 'off', label: t('turnOffLink'), sub: t('turnOffNote'), run: () => void change({ links: { [role]: false } }) }
      : { key: 'on', label: t('turnOnLink'), run: () => void change({ links: { [role]: true } }) },
    {
      key: 'reset',
      label: t('resetLink'),
      sub: t('resetNote'),
      danger: true,
      run: () =>
        layers.ask({
          title: t('resetTitle', { role: t(LINK_TITLE[role]) }),
          body: t('resetBody'),
          ok: t('resetLink'),
          run: () => void change({ reset: [role] }),
        }),
    },
  ];
  const url = link.url ?? '';
  const opens = !view.cloud && !view.lan;
  // Only an address another device can reach: none until the network is open and has one.
  const scannable = !!qr && link.on && !!url && view.lan && !!view.addresses?.length;
  return (
    <>
      <div className={ROW} title={link.on ? link.url : undefined} data-share-link={role} data-share-standing="available">
        <Circle dim={!link.on}>{ROLE_ICON[role]}</Circle>
        <div className={cn('min-w-0 flex-1', !link.on && 'opacity-50')}>
          <div className="truncate">{t(LINK_TITLE[role])}</div>
          <div className="truncate text-xs text-fg-muted">{link.on ? t(ROLE_NOTE[role]) : t('linkOff')}</div>
        </div>
        {link.on ? (
          <CopyButton
            which={role}
            url={url}
            label={opens ? t('openNetworkCopy') : t('copyLink')}
            onCopy={() => (copy ? copy(role, url) : void copyShareLink(role, url, opens))}
          />
        ) : (
          <Button size="lg" variant="soft" className={PILL} onClick={() => void change({ links: { [role]: true } })}>
            {t('turnOn')}
          </Button>
        )}
        {scannable ? (
          <IconButton
            label={showQr ? t('hideQr') : t('showQr')}
            title={showQr ? t('hideQr') : t('showQr')}
            noTooltip
            size="lg"
            aria-expanded={showQr}
            data-share-qr-toggle={role}
            icon={<QrIcon className="size-4" />}
            onClick={() => setShowQr(!showQr)}
          />
        ) : null}
        {view.cloud?.canManage !== false && (
          <PanelMenu
            items={items}
            trigger={<IconButton label={t('moreFor', { role: t(LINK_TITLE[role]) })} title={t('more')} noTooltip size="lg" icon={<MoreHorizontal className="size-4" />} />}
          />
        )}
      </div>
      {scannable && showQr ? (
        <div data-share-qr={role} className="mb-2 ml-11 flex flex-col items-start gap-1.5">
          <QrCode text={invitationAddress(role, url)} label={t('qrFor', { role: t(LINK_TITLE[role]) })} />
          <div className="text-xs text-fg-muted">{t('scanOnNetwork')}</div>
        </div>
      ) : null}
    </>
  );
}

/** A role's row where this panel does not change it: the link to copy, the link to come, or why it cannot be had. */
export function LinkLineRow({ line, which, copy }: { line: LinkLine; which: string; copy: (which: string, url: string) => void }) {
  const role = line.role;
  const sub: ReactNode = line.usable
    ? line.on
      ? t(ROLE_NOTE[role])
      : line.later
        ? t('linkLater')
        : t('linkOff')
    : (
        <>
          {line.reason ? t(line.reason) : t('shareNotOffered')}
          {line.upgradeUrl ? (
            <>
              {' · '}
              <OutLink href={line.upgradeUrl} data-share-upgrade={role}>
                {t('shareUpgrade')}
              </OutLink>
            </>
          ) : null}
        </>
      );
  const dim = !line.usable || !line.on;
  return (
    <div className={ROW} title={line.on && line.url ? line.url : undefined} data-share-link={role} data-share-standing={line.standing}>
      <Circle dim={dim}>{ROLE_ICON[role]}</Circle>
      <div className="min-w-0 flex-1">
        <div className={cn('truncate', dim && 'opacity-50')}>{t(LINK_TITLE[role])}</div>
        <div className="truncate text-xs text-fg-muted" data-share-reason={line.usable ? undefined : (line.reason ?? 'shareNotOffered')}>
          {sub}
        </div>
      </div>
      {line.copy && line.url ? <CopyButton which={which} url={line.url} onCopy={() => copy(which, line.url!)} /> : null}
    </div>
  );
}

/** The block: its label, a note for every row (people must sign in to the site), then a row per role. */
export function LinksBlock({ children, note }: { children: ReactNode; note?: string | undefined }) {
  return (
    <section data-share-block="links">
      <Label>{t('inviteLinks')}</Label>
      {note ? (
        <p data-share-links-note="" className="-mt-1 mb-1 text-xs text-fg-muted">
          {note}
        </p>
      ) : null}
      {children}
    </section>
  );
}
