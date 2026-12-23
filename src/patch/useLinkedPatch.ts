import { useCallback, useEffect, useRef, useState } from 'react';
import { keepPatch } from './library';
import type { OpenedPatch } from './patchFile';
import type { Patch } from './patchFormat';

const hasPatch = (hash: string) => hash.startsWith('#patch='); // patchLink.ts's MARK
/** Its own file, because most visits neither make nor open a link. */
export const linkCode = () => import('./patchLink');

type Options = {
  /** The sound to keep before a link's takes its place, or null if there is none of the player's own. */
  current: (arriving: boolean) => Patch | null;
  /** `arriving` is true when the page was opened on the link, not already in use. */
  onOpen: (opened: OpenedPatch, arriving: boolean) => void;
  isPlaying: boolean;
  /** Whether the sound is being remembered: until then the address keeps the patch for a reload. */
  remembering: boolean;
};
export type LinkNews = { name: string; keptAs: string | null; skipped: number } | { problem: string };

/** Opens the patch in the address (roadmap 1.33), on arrival or when a link is pasted over the page. */
export function useLinkedPatch(options: Options) {
  const latest = useRef(options);
  latest.current = options;
  const [news, setNews] = useState<LinkNews | null>(null);
  const [waiting, setWaiting] = useState(false);
  const [done, setDone] = useState(0);

  useEffect(() => {
    let left = false;
    const open = async (arriving: boolean) => {
      const hash = location.hash;
      if (!hasPatch(hash)) return;
      const found = await linkCode().then(m => m.readLink(hash), () => ({ problem: "The link couldn't be opened: part of the app didn't load. Reload the page to try again." }));
      if (left || location.hash !== hash) return;
      if ('problem' in found) setNews(found);
      else {
        const { current, onOpen, isPlaying } = latest.current;
        const mine = current(arriving), keptAs = mine && keepPatch(`Before ${found.name}`, mine);
        onOpen(found, arriving);
        setNews({ name: found.name, keptAs, skipped: found.skipped });
        setWaiting(!isPlaying);
      }
      setDone(n => n + 1);
    };
    void open(true);
    const onHash = () => { void open(false); };
    window.addEventListener('hashchange', onHash);
    return () => { left = true; window.removeEventListener('hashchange', onHash); };
  }, []);

  const { isPlaying, remembering } = options;
  useEffect(() => {
    if (!isPlaying || !waiting) return;
    setWaiting(false);
    setNews(null);
  }, [isPlaying, waiting]);
  // Then the address is plain again, so a reload opens the sound as it was left, not the link's.
  useEffect(() => {
    if (done && remembering && hasPatch(location.hash)) history.replaceState(history.state, '', location.pathname + location.search);
  }, [done, remembering]);

  return { news, waiting, dismiss: useCallback(() => setNews(null), []) };
}
