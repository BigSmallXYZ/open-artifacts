/**
 * The drawing layer: the wet paint of crayon, marker and brush strokes
 * being drawn (`services/wet-ink.ts`), above the board's items.
 */

import { useEffect, useRef } from 'react';
import { startWetInk } from '../services/wet-ink.ts';

export function WetInk() {
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const node = host.current;
    return node === null ? undefined : startWetInk(node);
  }, []);
  return <div ref={host} className="wb-wet-ink" aria-hidden />;
}
