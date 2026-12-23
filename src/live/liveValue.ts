import { useSyncExternalStore } from 'react';

/**
 * A value that changes by itself while the app plays: the sequencer's step, the sampled
 * palette, the video's place. As App state, each change would redraw the whole app (PLAN 13,
 * roadmap 1.37); here only the parts that call `useLive` redraw, and a canvas can just `get`.
 */
export type LiveValue<T> = {
  get(): T;
  set(next: T): void;
  subscribe(changed: () => void): () => void;
};

export function liveValue<T>(value: T): LiveValue<T> {
  const listeners = new Set<() => void>();
  return {
    get: () => value,
    set(next) {
      if (Object.is(next, value)) return;
      value = next;
      listeners.forEach(changed => changed());
    },
    subscribe(changed) {
      listeners.add(changed);
      return () => { listeners.delete(changed); };
    },
  };
}

/**
 * What `pick` reads from the value; the component redraws only when that changes. `pick`
 * must return a plain value or part of the value itself, not a new object.
 */
export function useLive<T, P = T>(live: LiveValue<T>, pick: (value: T) => P = v => v as unknown as P): P {
  return useSyncExternalStore(live.subscribe, () => pick(live.get()));
}
