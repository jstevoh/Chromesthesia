import { useCallback, useEffect, useRef, useState } from 'react';
import { drawDemoPicture } from './demoPicture';
import { trackFirstRun } from '../lib/analytics';

const SEEN_KEY = 'chromesthesia.firstRunDone';

// Storage can be missing or refused (private windows, blocked cookies): then every visit
// is a first one, which is harmless.
const seen = () => { try { return localStorage.getItem(SEEN_KEY) !== null; } catch { return false; } };
const markSeen = () => { try { localStorage.setItem(SEEN_KEY, '1'); } catch { /* as above */ } };

type Media = { image: string | null; videoUrl: string | null; isPlaying: boolean; setIsPlaying: (on: boolean) => void };

/**
 * The first visit (PLAN 24, roadmap 1.26): the demo picture under one "Tap to play", then
 * three hints once it plays, however it was started. A visit counts as the first until
 * something has been played on this device.
 */
export function useFirstRun({ image, videoUrl, isPlaying, setIsPlaying }: Media) {
  const [stage, setStage] = useState<'start' | 'hints' | 'off'>(() => (seen() ? 'off' : 'start'));
  const [demo, setDemo] = useState<string | null>(null);

  const openDemo = useCallback(() => {
    const url = drawDemoPicture(window.innerWidth / window.innerHeight);
    setDemo(url);
    return url;
  }, []);

  useEffect(() => {
    if (isPlaying && stage === 'start') {
      markSeen();
      setStage('hints');
      trackFirstRun('played');
    }
  }, [isPlaying, stage]);

  const closeHints = useCallback((how: 'closed' | 'own_media' | 'lucky') => {
    setStage('off');
    trackFirstRun(how);
  }, []);

  // Loading a file stops the player; from the hint, the new picture plays straight away.
  const playNext = useRef(false);
  const playWhenLoaded = useCallback(() => { playNext.current = true; }, []);
  useEffect(() => {
    if (!playNext.current) return;
    playNext.current = false;
    setIsPlaying(true);
  }, [image, videoUrl, setIsPlaying]);

  return {
    isFirstRun: stage === 'start',
    showStart: stage === 'start' && !isPlaying && demo !== null && image === demo,
    showHints: stage === 'hints',
    openDemo, closeHints, playWhenLoaded,
  };
}
