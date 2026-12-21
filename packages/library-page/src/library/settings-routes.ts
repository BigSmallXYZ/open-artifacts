/**
 * The daemon's Library API routes the settings view calls, each with its method. A host forwards a settings call only
 * when its name is here ({@link settingsRouteOf}), with the method the table gives: the table is the whole of what the
 * view may ask for. No DOM, so a host's server side uses it too.
 */

/** Each route the settings view calls (`/api/open-artifacts.<name>`), and its method. */
export const SETTINGS_ROUTES = Object.freeze({
  'access.status': 'GET',
  'access.agent.set': 'POST',
  'models.list': 'GET',
  'models.catalog': 'GET',
  'models.set': 'POST',
  'models.remove': 'POST',
  'models.test': 'POST',
  'grants.list': 'GET',
  'grants.revoke': 'POST',
  'usage.summary': 'GET',
  'runtime.status': 'GET',
  'runtime.check': 'POST',
  'runtime.update': 'POST',
  'runtime.policy': 'POST',
  'runtime.restart': 'POST',
  types: 'GET',
  'types.sites': 'GET',
  'types.new': 'POST',
  // An artifact's card: Save as template (`asTemplate`), and lifting the restriction of a page made with someone
  // else's template (the person's own; the daemon refuses it from an agent's session).
  'types.from': 'POST',
  'artifacts.unrestrict': 'POST',
  'types.enable': 'POST',
  'types.disable': 'POST',
  'types.trust': 'POST',
  'types.preview': 'POST',
  // Export: one of the person's own types zipped (`as: "json"`, the zip in base64).
  'types.pack': 'POST',
  'types.install': 'POST',
  'types.uninstall': 'POST',
  'types.update': 'POST',
  // The gallery: the marketplaces, their entries and pictures (`LIBRARY_ROUTES.marketplaces*` in the protocol).
  marketplaces: 'GET',
  'marketplaces.entries': 'GET',
  'marketplaces.search': 'GET',
  'marketplaces.image': 'GET',
  'marketplaces.add': 'POST',
  'marketplaces.remove': 'POST',
  'marketplaces.update': 'POST',
  // Settings → Sharing: the sites artifacts are shared to (`SITES_ROUTES` in the protocol).
  sites: 'GET',
  'sites.probe': 'POST',
  'sites.add': 'POST',
  'sites.add.wait': 'POST',
  'sites.add.cancel': 'POST',
  'sites.signin': 'POST',
  'sites.signout': 'POST',
  'sites.remove': 'POST',
  'sites.default': 'POST',
  'sites.settings': 'POST',
} as const);

/** A route the settings view calls. */
export type SettingsRoute = keyof typeof SETTINGS_ROUTES;

/** The route a name is, when it is one of the table's (checked before a host forwards it); else null. */
export function settingsRouteOf(name: unknown): SettingsRoute | null {
  return typeof name === 'string' && Object.prototype.hasOwnProperty.call(SETTINGS_ROUTES, name) ? (name as SettingsRoute) : null;
}
