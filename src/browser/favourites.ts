import { useCallback, useEffect, useState } from 'react';
import { readStored } from '../patch/deviceStore';

// The presets the player starred, by the catalogue's ids, on this device. An id this build
// doesn't know stays in the list, so another build still has it.
export const FAVOURITES_KEY = 'chromesthesia.favourites';

const read = (): string[] => {
  try {
    const all: unknown = JSON.parse(readStored(FAVOURITES_KEY) ?? '[]');
    return Array.isArray(all) ? all.filter(id => typeof id === 'string') : [];
  } catch { return []; }
};

export function useFavourites() {
  const [ids, setIds] = useState<ReadonlySet<string>>(() => new Set(read()));
  useEffect(() => {
    const onStorage = (e: StorageEvent) => { if (e.key === FAVOURITES_KEY || e.key === null) setIds(new Set(read())); };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);
  /** False if the browser won't keep it; the star still shows until the panel closes. */
  const toggle = useCallback((id: string): boolean => {
    let kept = true;
    setIds(was => { const now = new Set(was); if (!now.delete(id)) now.add(id); return now; });
    // Another tab may have starred something too: change what is stored now.
    const stored = new Set(read());
    if (!stored.delete(id)) stored.add(id);
    try { localStorage.setItem(FAVOURITES_KEY, JSON.stringify([...stored])); } catch { kept = false; }
    return kept;
  }, []);
  return { ids, toggle };
}
