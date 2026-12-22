/**
 * What the Shell's bar shows, from the boot, the role and the host: one model for every way the Shell is served (the
 * local owner, a type server's own Shell and its guests, a cloud site's roles, a host with its own toolbar) and for
 * the snapshot view ({@link ShellBoot.snapshot}). The bar's controls that draw nothing without data (peers, the save
 * state, the AI mark, History) are "allowed" here and still hide themselves. Pure, for `node --test`.
 */

import { SHELL_PARAMS, type ShareCloudView, type ShellBoot } from '@openartifactsai/protocol';
import { mayAsk, mayComment, roleOf } from '../lib/cloud.ts';
import { snapshotOf } from './snapshot.ts';

/** The bar's controls, each shown (or allowed) or not. */
export interface BarSlots {
  /** The mark at the left: the cloud site's brand, the snapshot view's home link (an icon), or none. */
  brand: 'site' | 'snapshot' | null;
  /** The host's home button before the title (`caps.home`): it closes the Shell, as Close does, back to the host's home. */
  home: boolean;
  /**
   * The title: the artifact menu; the snapshot view's menu (when the snapshot was updated, then the embedding page's
   * rows); or plain text (a type server's own Shell, a snapshot with nothing to put in a menu).
   */
  title: 'menu' | 'snapshot-menu' | 'text';
  /** "Agent is working…", the page's save state, the AI mark. */
  working: boolean;
  saveState: boolean;
  aiBadge: boolean;
  /** The read-only mark always, whatever the page reports (a snapshot); otherwise the save state shows it when the page says so. */
  readOnlyMark: boolean;
  peers: boolean;
  history: boolean;
  share: boolean;
  /** The comments button, and whether it only shows them (a viewer). */
  comments: 'write' | 'read' | null;
  ask: boolean;
  account: boolean;
  close: boolean;
  /** A snapshot view: its main action at the right (drawn when the embedding page set one). */
  snapshot: boolean;
  /** The usage notice under the bar. */
  usageNotice: boolean;
  /** The bar is the docs type's shorter one (`h-10`). */
  short: boolean;
}

/** What decides the bar beyond the boot. */
export interface BarContext {
  /** Close hands the page to an embedding host, without navigating to a personal library. */
  hosted?: boolean;
  /** The embedding host draws its own toolbar (`caps.toolbar`): no Close. */
  hostToolbar: boolean;
  /** The embedding host has a home to go back to (`caps.home`): a home button at the left, in place of Close. */
  hostHome?: boolean;
  /** The app that shows the Shell closes its own view (`?close=0`, {@link closeLeftToApp}): no Close. */
  appCloses?: boolean;
  /** A portal frames the site's artifact (`lib/portal.ts`): no Close, as the library cannot show there. */
  portal?: boolean;
  /** The artifact's sharing settings as the share view has them (newer than the boot's). */
  settings?: ShareCloudView['settings'] | undefined;
  canAsk?: boolean;
  /** The embedding page set rows for the snapshot view's title menu (`setSnapshotActions`). */
  snapshotRows?: boolean;
}

const APP_CLOSES_KEY = 'open-artifacts.app-closes';
const SWITCH_BY_PROJECT_KEY = 'open-artifacts.switch-by-project';

/**
 * Whether the app that shows the Shell asked for Switch artifact by project (`?switch=project`). Asked once, it holds
 * for the tab (`storage`), so the artifact the person switches to lists its own project too; another value of the
 * parameter gives the usual list back. A tab that never had the parameter keeps the usual list.
 */
export function switchByProject(search: string, storage?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null): boolean {
  const asked = new URLSearchParams(search).get(SHELL_PARAMS.switch);
  try {
    if (asked === 'project') storage?.setItem(SWITCH_BY_PROJECT_KEY, '1');
    else if (asked !== null) storage?.removeItem(SWITCH_BY_PROJECT_KEY);
    return asked === 'project' || (asked === null && storage?.getItem(SWITCH_BY_PROJECT_KEY) === '1');
  } catch {
    return asked === 'project';
  }
}

/**
 * Whether the app that shows the Shell asked for no close button (`?close=0`). Asked once, it holds for the tab
 * (`storage`, the tab's session storage), so an artifact the person switches to in the same view has none either; a
 * later `?close=1` gives the button back. A tab that never had the parameter keeps its close button.
 */
export function closeLeftToApp(search: string, storage?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null): boolean {
  const asked = new URLSearchParams(search).get(SHELL_PARAMS.close);
  try {
    if (asked === '0') storage?.setItem(APP_CLOSES_KEY, '1');
    else if (asked !== null) storage?.removeItem(APP_CLOSES_KEY);
    return asked === '0' || (asked === null && storage?.getItem(APP_CLOSES_KEY) === '1');
  } catch {
    // Storage the view refuses (a private or sandboxed one): the address alone decides.
    return asked === '0';
  }
}

/** The bar for a boot. */
export function barSlots(boot: Pick<ShellBoot, 'type' | 'typeServer' | 'cloud' | 'snapshot'>, context: BarContext): BarSlots {
  const short = boot.type === 'docs';
  const snapshot = snapshotOf(boot);
  if (snapshot) {
    return {
      brand: snapshot.brand ? 'snapshot' : null,
      home: false,
      title: snapshot.updatedAt || context.snapshotRows ? 'snapshot-menu' : 'text',
      working: false,
      saveState: false,
      aiBadge: false,
      readOnlyMark: true,
      peers: false,
      history: false,
      share: false,
      comments: null,
      ask: false,
      account: false,
      close: false,
      snapshot: true,
      usageNotice: false,
      short,
    };
  }
  const standalone = !!boot.typeServer;
  const role = roleOf(boot);
  const home = !!context.hostHome && !context.hostToolbar;
  return {
    brand: boot.cloud?.site?.brand ? 'site' : null,
    home,
    title: standalone && !short ? 'text' : 'menu',
    working: true,
    saveState: true,
    aiBadge: true,
    readOnlyMark: false,
    peers: true,
    history: true,
    share: true,
    comments: mayComment(role) ? 'write' : 'read',
    ask: !standalone && (context.canAsk ?? mayAsk(role, context.settings ?? boot.cloud?.settings)),
    account: !!boot.cloud,
    close: !(context.hostToolbar || context.appCloses || home || standalone || (boot.cloud && (!boot.cloud.user || context.portal) && !context.hosted)),
    snapshot: false,
    usageNotice: true,
    short,
  };
}
