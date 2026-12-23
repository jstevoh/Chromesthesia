// Starting and resuming the audio (PLAN item 8, roadmap 1.02).
//
// Browsers start an AudioContext only from a user gesture, and iOS Safari puts a running
// context into the non-standard 'interrupted' state after a phone call, Siri or a screen
// lock. A context that is not running plays nothing, so every gesture that may start
// sound calls `ensureAudio()` synchronously (it resumes before its first await), and any
// tap or key press anywhere resumes a context that was stopped behind the player's back.

/** What the app shows: no context yet, or the context's own state. */
export type AudioRunState = 'none' | 'running' | 'suspended' | 'interrupted' | 'closed';

export function runState(ctx: BaseAudioContext | null): AudioRunState {
  if (!ctx) return 'none';
  // 'interrupted' is Safari's, and not in the DOM typings.
  const s = ctx.state as string;
  return s === 'running' || s === 'suspended' || s === 'interrupted' || s === 'closed' ? s : 'suspended';
}

/** A context that is suspended or interrupted needs a resume() from a gesture. */
export function needsResume(ctx: BaseAudioContext | null): ctx is AudioContext {
  // A bounce's context is suspended between frames; resuming it is the render's to do.
  if (typeof OfflineAudioContext !== 'undefined' && ctx instanceof OfflineAudioContext) return false;
  const s = runState(ctx);
  return s === 'suspended' || s === 'interrupted';
}

/** iOS's Audio Session API (Safari 16.4 and later), not in the DOM typings. */
type AudioSession = { type: string };
const session = () => (navigator as unknown as { audioSession?: AudioSession }).audioSession;

/** The page's audio session type, or null in a browser that has none. */
export const sessionType = (): string | null => session()?.type ?? null;

function setSession(type: 'playback' | 'auto') {
  const s = session();
  if (!s) return;
  try { s.type = type; } catch { /* left as it was, which plays with silent mode off */ }
}

/**
 * Opens the camera. A 'playback' session is for output only, and Safari may refuse a
 * capture under it, so a refusal is tried once more with the session let go.
 */
export async function openCamera(constraints: MediaStreamConstraints): Promise<MediaStream> {
  try {
    return await navigator.mediaDevices.getUserMedia(constraints);
  } catch (e) {
    if ((e as DOMException)?.name !== 'InvalidStateError' || sessionType() !== 'playback') throw e;
    setSession('auto');
    try { return await navigator.mediaDevices.getUserMedia(constraints); } finally { setSession('playback'); }
  }
}

export function createAudioContext(): AudioContext {
  // An iPhone in silent mode mutes Web Audio unless the page says that sound is what it is
  // for (roadmap 1.62). Said before the context exists, so it starts out that way.
  setSession('playback');
  const C = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  return new C();
}

/**
 * Calls resume() now, inside the caller's gesture, if the context needs it. The promise
 * settles when the browser has started it; a refusal (no gesture) is swallowed, because
 * the next tap tries again.
 */
export function resumeNow(ctx: AudioContext | null): Promise<void> {
  if (!ctx || !needsResume(ctx)) return Promise.resolve();
  try {
    return ctx.resume().catch(() => {});
  } catch {
    return Promise.resolve();
  }
}

/** The events that count as a user gesture for starting audio, iOS included. */
export const GESTURE_EVENTS = ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown'] as const;

/**
 * Keeps `onState` told of the context's state, and resumes it on the next gesture
 * anywhere on the page (or when the page comes back into view) while `wantsSound()` says
 * the player expects to hear it. Returns a function that removes the listeners.
 */
export function watchAudio(
  ctx: AudioContext,
  onState: (s: AudioRunState) => void,
  wantsSound: () => boolean,
  target: Window = window,
): () => void {
  const report = () => onState(runState(ctx));
  const kick = () => { if (wantsSound()) void resumeNow(ctx).then(report); };
  ctx.addEventListener('statechange', report);
  for (const e of GESTURE_EVENTS) target.addEventListener(e, kick, { capture: true, passive: true });
  const onVisible = () => { if (target.document.visibilityState === 'visible') kick(); };
  target.document.addEventListener('visibilitychange', onVisible);
  target.addEventListener('pageshow', kick);
  report();
  return () => {
    ctx.removeEventListener('statechange', report);
    for (const e of GESTURE_EVENTS) target.removeEventListener(e, kick, { capture: true });
    target.document.removeEventListener('visibilitychange', onVisible);
    target.removeEventListener('pageshow', kick);
  };
}
