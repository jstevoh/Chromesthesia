import { startWallTicker } from '../lib/stepScheduler';

/**
 * Animation frames stop when the page is hidden, which is what happens as soon as a DAW is
 * in front of it. While it is, and `wanted()`, call `tick` from a timer that keeps going.
 */
export function whileHidden(wanted: () => boolean, tick: () => void): () => void {
  let stop: (() => void) | null = null;
  const change = () => {
    if (document.visibilityState === 'hidden') stop ??= startWallTicker(() => { if (wanted()) tick(); });
    else { stop?.(); stop = null; }
  };
  document.addEventListener('visibilitychange', change);
  change();
  return () => { document.removeEventListener('visibilitychange', change); stop?.(); };
}
