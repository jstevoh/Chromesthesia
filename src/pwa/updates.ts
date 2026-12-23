/// <reference types="vite/client" />
import { useSyncExternalStore } from 'react';

// Starts the service worker (sw.js) and tells a page that has been open for a while when a
// newer version is ready. Opening or reloading the app online always gives the newest one, so
// this is for a tab or an installed app that stays open for days.

const LOOK_EVERY_MS = 60 * 60_000;
const START_AFTER_MS = 3000; // the first picture and the first sound come before keeping a copy

let ready = false;
const listeners = new Set<() => void>();
const set = (to: boolean) => { ready = to; listeners.forEach(f => f()); };

/** The page's own scripts and styles. Their names carry a hash, so another build has others. */
const ownFiles = () => [...document.querySelectorAll('script[src], link[rel="stylesheet"]')]
  .map(e => e.getAttribute('src') ?? e.getAttribute('href') ?? '')
  .filter(f => f.startsWith('/assets/'));

async function compare() {
  try {
    const page = await (await fetch('/')).text();
    if (ownFiles().some(f => !page.includes(f))) set(true);
  } catch { /* offline: the next look will tell */ }
}

export function startServiceWorker() {
  // A native shell's web view may have none; it carries its own copy of the build.
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  navigator.serviceWorker.addEventListener('controllerchange', () => { void compare(); });
  const start = async () => {
    try {
      const registration = await navigator.serviceWorker.register('/sw.js');
      let looked = Date.now();
      document.addEventListener('visibilitychange', () => {
        if (document.hidden || Date.now() - looked < LOOK_EVERY_MS) return;
        looked = Date.now();
        registration.update().catch(() => { looked = 0; }); // offline: look again next time
      });
    } catch { /* refused (private window, storage off): the app works, online only */ }
  };
  const later = () => setTimeout(start, START_AFTER_MS);
  if (document.readyState === 'complete') later();
  else window.addEventListener('load', later, { once: true });
}

const subscribe = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f); }; };
export const useUpdateReady = () => useSyncExternalStore(subscribe, () => ready);
export const dismissUpdate = () => set(false);
