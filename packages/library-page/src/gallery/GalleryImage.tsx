/**
 * One of the gallery's pictures. Only ever a `marketplaces.image` route of the daemon's (`imageQuery` checks it): on
 * the daemon's own page the `<img>` loads the route itself (`SettingsApi.imageUrl`); on another host's page the route
 * is asked with `as=json` through the host and the `data:` URL it answers is shown. The page never asks a
 * marketplace's host for anything.
 */
import { useEffect, useState, type ReactNode } from 'react';
import type { SettingsApi } from '../api.ts';
import { useSettings } from '../settings/shared.tsx';
import { imageQuery, imageRoute } from './logic.ts';

/** The `data:` URLs read through a host, by route: a picture is asked once while the page is open. */
const read = new Map<string, Promise<string | null>>();
/** The most pictures kept. */
const READ_MAX = 120;

/** The address to show a route's picture at: the host's own, or a `data:` URL read through it; null for none. */
export function imageSource(api: SettingsApi, route: string): string | Promise<string | null> | null {
  const q = imageQuery(route);
  if (!q) return null;
  const clean = imageRoute(q);
  if (api.imageUrl) return api.imageUrl(clean);
  let pending = read.get(clean);
  if (!pending) {
    if (read.size >= READ_MAX) read.delete(read.keys().next().value!);
    pending = api.call<{ type?: unknown; dataUrl?: unknown }>('marketplaces.image', { query: { ...q, as: 'json' } }).then(
      // Only a picture's data: URL: anything else is not shown.
      (answer) => (typeof answer?.dataUrl === 'string' && /^data:image\/(?:png|jpeg|webp|gif|svg\+xml);base64,/.test(answer.dataUrl) ? answer.dataUrl : null),
      () => null,
    );
    read.set(clean, pending);
    // A failure may be the network's: asked again the next time it is shown.
    void pending.then((url) => url === null && read.get(clean) === pending && read.delete(clean));
  }
  return pending;
}

/** The picture of `route`, or `fallback` while it loads and when it cannot be shown. */
export function GalleryImage({ route, alt, className, fallback = null }: { route: string; alt: string; className?: string; fallback?: ReactNode }) {
  const { api } = useSettings();
  const [src, setSrc] = useState<string | null>(() => {
    const now = imageSource(api, route);
    return typeof now === 'string' ? now : null;
  });
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    setFailed(false);
    const now = imageSource(api, route);
    if (now === null || typeof now === 'string') {
      setSrc(now);
      return;
    }
    let live = true;
    setSrc(null);
    void now.then((url) => live && setSrc(url));
    return () => {
      live = false;
    };
  }, [api, route]);
  if (!src || failed) return <>{fallback}</>;
  return <img className={className} src={src} alt={alt} loading="lazy" decoding="async" draggable={false} referrerPolicy="no-referrer" onError={() => setFailed(true)} />;
}
