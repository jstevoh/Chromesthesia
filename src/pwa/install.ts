import { useSyncExternalStore } from 'react';

/** Chrome's and Edge's offer to install; not in TypeScript's own types. */
interface InstallPromptEvent extends Event { prompt(): Promise<{ outcome: 'accepted' | 'dismissed' }> }

let offer: InstallPromptEvent | null = null;
const listeners = new Set<() => void>();
const set = (to: InstallPromptEvent | null) => { offer = to; listeners.forEach(f => f()); };

/** The offer comes once, early, so this runs before the app draws. */
export function watchForInstall() {
  window.addEventListener('beforeinstallprompt', e => {
    e.preventDefault(); // Chrome's own bar on Android would cover the footer
    set(e as InstallPromptEvent);
  });
  window.addEventListener('appinstalled', () => set(null));
}

export async function install() {
  const o = offer;
  set(null); // an offer can be used once
  await o?.prompt();
}

const subscribe = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f); }; };

export type InstallWay = 'button' | 'iphone' | 'mac-safari' | null;
/** How this browser installs the app; null when it can't, or when this is the installed app. */
export function useInstallWay(): InstallWay {
  const offered = useSyncExternalStore(subscribe, () => offer !== null);
  if (window.matchMedia('(display-mode: standalone)').matches || ('standalone' in navigator && navigator.standalone)) return null;
  if (offered) return 'button';
  const ua = navigator.userAgent, mac = /Macintosh/.test(ua);
  // An iPad calls itself a Mac.
  if (/iPhone|iPad|iPod/.test(ua) || (mac && navigator.maxTouchPoints > 1)) return 'iphone';
  return mac && /Version\/.*Safari/.test(ua) ? 'mac-safari' : null;
}
