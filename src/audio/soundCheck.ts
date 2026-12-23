// Why there is no sound (roadmap 1.62): what the "No sound?" card reads, and what it says.
// Nothing tells a page that silent mode is on or that the volume is down, so the card says
// which side of the speaker the trouble is on, in figures that one screenshot can carry.
import { sessionType, type AudioRunState } from './audioSession';

export type SoundReading = {
  playing: boolean;
  muted: boolean;
  volume: number;
  state: AudioRunState;
  /** Whether the context's clock moves: iOS can say 'running' while it stands still. */
  moving: boolean;
  /** The peak leaving the app in dB, -Infinity for silence, NaN if the sound has broken. */
  peakDb: number;
  session: string | null;
};

/** Under this the app is as good as silent. */
const QUIET_DB = -60;

/** The first thing that explains the silence, and what to do about it. */
export function explainSilence(r: SoundReading): { cause: string; title: string; todo: string } {
  if (!r.playing) return { cause: 'stopped', title: 'Nothing is playing', todo: 'Close this and press Play.' };
  if (r.muted || r.volume === 0) return { cause: 'muted', title: 'The app is muted', todo: 'Tap the speaker at the top, or turn up the volume in the Mixer.' };
  if (r.state !== 'running') return { cause: 'paused', title: 'The browser has paused the sound', todo: 'Tap anywhere to start it again.' };
  if (!r.moving) return { cause: 'stalled', title: 'The browser’s audio is stuck', todo: 'Reload the page. If that doesn’t help, close other apps that play sound.' };
  if (Number.isNaN(r.peakDb)) return { cause: 'broken', title: 'The sound has broken', todo: 'Reload the page. This is a fault in the app.' };
  if (r.peakDb < QUIET_DB) return { cause: 'quiet', title: 'The app is making no sound', todo: 'Try another preset or a brighter picture: dark ones can be silent.' };
  const device = 'Turn up the device’s volume, and check that it isn’t playing to headphones or a speaker elsewhere.';
  return { cause: 'device', title: 'The app is making sound', todo: r.session === 'playback' ? device : `${device} On an iPhone or iPad, turn silent mode off.` };
}

/** Listens to what leaves the app. `read` gives the loudest peak since the last read. */
export function meterOutput(ctx: AudioContext, output: AudioNode) {
  const tap = ctx.createAnalyser();
  tap.fftSize = 8192; // about 170 ms at 48 kHz: more than passes between two reads
  output.connect(tap);
  const wave = new Float32Array(tap.fftSize);
  return {
    read(): number {
      tap.getFloatTimeDomainData(wave);
      let peak = 0;
      for (const x of wave) { if (!Number.isFinite(x)) return NaN; peak = Math.max(peak, Math.abs(x)); }
      return 20 * Math.log10(peak);
    },
    stop() { output.disconnect(tap); },
  };
}

/** Half a second of a plain tone, straight to the speakers past everything the app does. */
export function playTestTone(ctx: AudioContext) {
  const osc = ctx.createOscillator(), gain = ctx.createGain(), now = ctx.currentTime;
  osc.frequency.value = 660;
  gain.gain.setValueAtTime(0, now);
  gain.gain.linearRampToValueAtTime(0.3, now + 0.02);
  gain.gain.setValueAtTime(0.3, now + 0.4);
  gain.gain.linearRampToValueAtTime(0, now + 0.5);
  osc.connect(gain).connect(ctx.destination);
  osc.onended = () => gain.disconnect();
  osc.start(now);
  osc.stop(now + 0.55);
}

export const silentModeText = () => {
  const type = sessionType();
  return type === 'playback' ? 'Plays anyway' : type === null ? 'Not known here' : `Mutes the app (${type})`;
};
