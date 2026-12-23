import { useEffect, useRef } from 'react';
import { toSaved } from './patchFormat';

export const PATCH_KEY = 'chromesthesia.patch';
export const SETTINGS_KEY = 'chromesthesia.settings';

/** Storage can be missing or refused (private windows, blocked cookies): nothing is remembered then. */
export const readStored = (key: string): string | null => { try { return localStorage.getItem(key); } catch { return null; } };

const EVERY_MS = 1000;

/**
 * Keeps `value` on the device while `on`: once a second if a field has changed, and when the
 * page is hidden or left, which is the last a phone hears of a page. A look once a second
 * rather than a wait for quiet, because evolution never stops changing things.
 */
export function useAutosave<T extends object>(key: string, value: T, on: boolean) {
  const latest = useRef(value);
  latest.current = value;
  useEffect(() => {
    if (!on) return;
    let written: T | null = null;
    const save = () => {
      const now = latest.current, before = written;
      if (before && (Object.keys(now) as (keyof T)[]).every(k => now[k] === before[k])) return;
      written = now;
      try { localStorage.setItem(key, toSaved(now)); } catch { /* full or refused: as above */ }
    };
    const onHide = () => { if (document.visibilityState === 'hidden') save(); };
    const timer = setInterval(save, EVERY_MS);
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('pagehide', save);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('pagehide', save);
    };
  }, [key, on]);
}
