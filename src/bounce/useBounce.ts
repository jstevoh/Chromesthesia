// Bouncing the current sound to a WAV, faster than real time (PLAN 14e, roadmap 1.42).
//
// It plays the app's own engine, not a copy of it, so a file sounds like the app whatever
// is added to either. The engine keeps its context, its nodes and its place in the picture
// in refs, and its settings reach the nodes through effects that run when playing starts.
// A bounce puts the live refs aside, builds the graph on an OfflineAudioContext, presses
// Play, and gives the engine its frames on the render's clock. Then it puts all of it back.
import { useCallback, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { OfflineClock, setOfflineClock } from './offlineClock';
import { BOUNCE_RATE, renderOffline, toWav } from './renderOffline';

interface AnyRef { current: unknown }

export interface BounceEngine {
  /** Every ref that build() or an effect fills with something of the context's. */
  graphRefs: AnyRef[];
  /** The engine's place in its performance, and where a performance starts. */
  startRefs: [ref: AnyRef, start: () => unknown][];
  /** Make the graph on this context, and put the context where the engine looks for it. */
  build: (ctx: OfflineAudioContext) => void;
  /** What the live app does each animation frame. */
  frame: (time: number) => void;
  isPlaying: boolean;
  setIsPlaying: (on: boolean) => void;
  /** Settings for the bounce (unmute); returns what puts back all that playing may change. */
  borrowSettings: () => () => void;
  /** Loads what a graph needs before it is made, such as worklets. */
  prepare?: (ctx: OfflineAudioContext) => Promise<void>;
  onDone: (wav: Blob, seconds: number) => void;
}

export type BounceState = { status: 'idle' } | { status: 'busy'; seconds: number } | { status: 'failed' };

export function useBounce(engine: BounceEngine) {
  const latest = useRef(engine);
  latest.current = engine;
  const [state, setState] = useState<BounceState>({ status: 'idle' });
  const abort = useRef<AbortController | null>(null);
  /** How much is rendered, 0 to 1. Read by the progress bar, so that the app needn't redraw. */
  const progress = useRef(0);

  const cancel = useCallback(() => abort.current?.abort(new DOMException('Cancelled', 'AbortError')), []);

  const bounce = useCallback(async (seconds: number) => {
    if (abort.current) return;
    const { signal } = abort.current = new AbortController();
    const now = () => latest.current; // the engine of the last render, not of the click
    progress.current = 0;
    setState({ status: 'busy', seconds });
    let wav: Blob | null = null, failed = false;
    try {
      const ctx = new OfflineAudioContext(2, Math.round(seconds * BOUNCE_RATE), BOUNCE_RATE);
      await now().prepare?.(ctx);
      const buffer = await perform(ctx, now, signal, (time) => { progress.current = time / seconds; });
      wav = toWav(buffer);
    } catch (e) {
      failed = !signal.aborted;
      if (failed) console.error('The bounce failed', e);
    }
    abort.current = null;
    setState({ status: failed ? 'failed' : 'idle' });
    if (wav) now().onDone(wav, seconds);
  }, []);

  return { state, progress, bounce, cancel };
}

async function perform(ctx: OfflineAudioContext, now: () => BounceEngine, signal: AbortSignal, onTime: (t: number) => void) {
  const clock = new OfflineClock();
  const wasPlaying = now().isPlaying;
  // flushSync, because the effects have to reach the graph that is in the refs right now.
  flushSync(() => now().setIsPlaying(false));
  const { graphRefs, startRefs } = now();
  const live = [...graphRefs, ...startRefs.map(([ref]) => ref)].map((ref) => ({ ref, value: ref.current }));
  const restoreSettings = now().borrowSettings();
  setOfflineClock(clock);
  try {
    for (const [ref, start] of startRefs) ref.current = start();
    clock.roll(() => {
      now().build(ctx);
      flushSync(() => now().setIsPlaying(true));
    });
    return await renderOffline({
      ctx, signal,
      onFrame: (time) => {
        clock.roll(() => flushSync(() => { clock.advance(time); }));
        clock.roll(() => { now().frame(time); clock.endFrame(); });
        onTime(time);
      },
    });
  } finally {
    flushSync(() => now().setIsPlaying(false));
    // A cancelled render runs to its end; with nothing connected that takes no time.
    if (signal.aborted) for (const { current } of graphRefs) (current as { disconnect?: () => void } | null)?.disconnect?.();
    setOfflineClock(null);
    for (const { ref, value } of live) ref.current = value;
    flushSync(restoreSettings);
    if (wasPlaying) flushSync(() => now().setIsPlaying(true));
  }
}
