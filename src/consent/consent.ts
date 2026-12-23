import { useSyncExternalStore } from 'react';

// Whether this device lets its visits be counted (PLAN 28, roadmap 1.39). Nothing of Google
// Analytics is loaded until the answer is yes. The answer is also read and changed by
// public/privacy.js, in another tab, so both must use this key and these two words.
const KEY = 'chromesthesia.analytics';
export type Answer = 'yes' | 'no' | 'ask';

const listeners = new Set<() => void>();

function read(): Answer {
  try {
    const kept = localStorage.getItem(KEY);
    if (kept === 'yes' || kept === 'no') return kept;
  } catch {
    return 'no'; // Storage refused: the answer could not be kept, so asking would repeat on every visit.
  }
  // The browser's own "don't share my data" setting is an answer already.
  return (navigator as Navigator & { globalPrivacyControl?: boolean }).globalPrivacyControl ? 'no' : 'ask';
}

let answer = read();
const set = (next: Answer) => {
  if (next === answer) return;
  answer = next;
  listeners.forEach(f => f());
};

export function giveAnswer(next: 'yes' | 'no') {
  try { localStorage.setItem(KEY, next); } catch { /* it lasts this visit */ }
  set(next);
}

const subscribe = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f); }; };
export const useAnswer = () => useSyncExternalStore(subscribe, () => answer);

/** Calls back with the answer now and each time it changes, here or on the privacy page. */
export function followAnswer(f: (answer: Answer) => void) {
  window.addEventListener('storage', e => { if (e.key === KEY || e.key === null) set(read()); });
  subscribe(() => f(answer));
  f(answer);
}
