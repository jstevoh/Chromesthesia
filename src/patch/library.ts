import { useCallback, useEffect, useState } from 'react';
import { readStored } from './deviceStore';
import { cleanName, readPatchObject, writePatch, type Opened } from './patchFile';
import type { Patch } from './patchFormat';

// The patches saved by name on this device (roadmap 1.28): a list of patch files, newest
// first. An entry this build can't read stays in the list, so a newer build still can.

export const LIBRARY_KEY = 'chromesthesia.patches';
const MOST = 200;

type Entry = { name: string; data?: unknown };
const read = (): Entry[] => {
  try {
    const all: unknown = JSON.parse(readStored(LIBRARY_KEY) ?? '[]');
    return Array.isArray(all) ? all.filter((e): e is Entry => typeof e?.name === 'string' && e.name !== '') : [];
  } catch { return []; }
};
const write = (all: Entry[]): boolean => {
  try { localStorage.setItem(LIBRARY_KEY, JSON.stringify(all)); return true; } catch { return false; }
};

const changed = new EventTarget();

/** Saves over a patch of the same name. Returns what went wrong, or null. */
function savePatch(name: string, patch: Patch): string | null {
  const others = read().filter(e => e.name !== name);
  if (others.length >= MOST) return `There is room for ${MOST} patches. Delete one first.`;
  const ok = write([JSON.parse(writePatch(name, patch)), ...others]);
  changed.dispatchEvent(new Event('change'));
  return ok ? null : "This browser won't keep it: its storage is full or switched off. Save it to a file instead.";
}

/** Keeps a patch under a name nothing has yet, unless it is in the list already. Returns the
 *  name it is under, or null if it couldn't be kept. */
export function keepPatch(name: string, patch: Patch): string | null {
  const all = read(), data = JSON.stringify(patch), same = all.find(e => JSON.stringify(e.data) === data);
  if (same) return same.name;
  let as = cleanName(name);
  for (let n = 2; all.some(e => e.name === as); n++) as = `${cleanName(name)} ${n}`;
  return savePatch(as, patch) === null ? as : null;
}

export function useLibrary() {
  const [names, setNames] = useState<string[]>(() => read().map(e => e.name));
  const refresh = useCallback(() => setNames(read().map(e => e.name)), []);
  // Another tab may save or delete too; every change here starts from what is stored now.
  useEffect(() => {
    const onStorage = (e: StorageEvent) => { if (e.key === LIBRARY_KEY || e.key === null) refresh(); };
    window.addEventListener('storage', onStorage);
    changed.addEventListener('change', refresh);
    return () => { window.removeEventListener('storage', onStorage); changed.removeEventListener('change', refresh); };
  }, [refresh]);

  const open = (name: string): Opened => readPatchObject(read().find(e => e.name === name));
  /** Returns a way to put it back. */
  const remove = (name: string): (() => void) => {
    const all = read(), at = all.findIndex(e => e.name === name);
    write(all.filter(e => e.name !== name));
    refresh();
    return () => {
      const now = read();
      if (at < 0 || now.some(e => e.name === name)) return;
      now.splice(at, 0, all[at]);
      write(now);
      refresh();
    };
  };
  return { names, save: savePatch, open, remove };
}
