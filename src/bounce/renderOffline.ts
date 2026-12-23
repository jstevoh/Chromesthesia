// The render loop of a bounce (PLAN 14e, roadmap 1.42): an OfflineAudioContext that stops
// 60 times a second of sound, where the live app has an animation frame, so the engine can
// set its voices for the next frame. It knows nothing of what plays; see useBounce.ts.
import { encodePcm24, wavHeader } from '../audio/wavCapture';
import { FRAME } from './offlineClock';

export const BOUNCE_RATE = 48000; // Hz: always, so a file doesn't depend on the device's output
const QUANTUM = 128; // samples: Web Audio's block, where a render can pause
const FADE = 0.03; // s: at the end, so cutting a held note doesn't click
const CHUNK = 1 << 16; // frames encoded at a time

/** Firefox can't pause an offline render (bug 1265406), so it can't bounce. */
export const canBounce = () =>
  typeof OfflineAudioContext !== 'undefined' && 'suspend' in OfflineAudioContext.prototype;

export interface OfflineRender {
  ctx: OfflineAudioContext;
  /** Called at time 0 and then every FRAME of sound, with the render paused. */
  onFrame: (time: number) => void;
  signal: AbortSignal;
}

/** Render `ctx` to its end. Rejects with what onFrame threw, or with the abort reason. */
export async function renderOffline({ ctx, onFrame, signal }: OfflineRender): Promise<AudioBuffer> {
  let failure: unknown = null;
  let frame = 0;
  // Each pause books the next one: booking them all first costs a long render dearly.
  const step = () => {
    if (signal.aborted) failure = signal.reason;
    if (failure === null) {
      try { onFrame(ctx.currentTime); } catch (e) { failure = e ?? new Error('bounce'); }
    }
    // A render can't be stopped. Unbooked, it runs to its end without us.
    if (failure !== null) return;
    const next = ++frame * FRAME;
    if (next * ctx.sampleRate < ctx.length - QUANTUM) void ctx.suspend(next).then(() => { step(); return ctx.resume(); });
  };
  step();
  if (failure !== null) throw failure;
  const aborted = new Promise<never>((_, reject) => {
    signal.addEventListener('abort', () => reject(signal.reason), { once: true });
  });
  const buffer = await Promise.race([ctx.startRendering(), aborted]);
  if (failure !== null) throw failure;
  return buffer;
}

/** A 24-bit stereo WAV of the render, its last moment faded out. */
export function toWav(buffer: AudioBuffer): Blob {
  const n = buffer.length, fade = Math.min(n, Math.round(FADE * buffer.sampleRate));
  const left = buffer.getChannelData(0), right = buffer.getChannelData(buffer.numberOfChannels > 1 ? 1 : 0);
  const parts: BlobPart[] = [wavHeader(n, buffer.sampleRate)];
  for (let from = 0; from < n; from += CHUNK) {
    const frames = Math.min(CHUNK, n - from), x = new Float32Array(frames * 2);
    for (let i = 0; i < frames; i++) {
      const at = from + i, g = Math.min(1, (n - 1 - at) / fade);
      x[2 * i] = left[at] * g;
      x[2 * i + 1] = right[at] * g;
    }
    parts.push(encodePcm24(x));
  }
  return new Blob(parts, { type: 'audio/wav' });
}
