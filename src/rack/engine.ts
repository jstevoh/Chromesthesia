// The Rack (PLAN 27): sixteen voices, their events on the audio clock, and the space they
// share. The worklet wraps this; the check runs it in Node.
import { BED_FROM, RACK_DEFAULT, bedOf, type RackEvent, type RackSettings } from './settings';
import { Patchbay } from './cables';
import { Noise, RackVoice, Wander, soft } from './voices';
import { Space } from './space';

/** Sets the Rack's overall level so its patches sit beside the scanner's other voices. */
export const RACK_LEVEL = 0.5;
/** The four instruments brought to one loudness. */
const TRIM = { fold: 1.1, ladder: 1.3, string: 1.8, bell: 1.5 };
const BLOCK = 128;

/** Puts an event in its place in a queue kept in time order. */
export function insert(q: RackEvent[], e: RackEvent) {
  let i = q.length;
  while (i > 0 && q[i - 1].at > e.at) i--;
  q.splice(i, 0, e);
}

/** A patchbay for `count` voices and the space they share. */
export function patchbay(sr: number, count: number, seed: number): Patchbay {
  return new Patchbay(sr, new Noise(seed), Array.from({ length: count + 1 }, (_, i) => new Wander(new Noise(seed + 1 + i), 1)));
}

export class RackEngine {
  settings: RackSettings = { ...RACK_DEFAULT };
  private bed: RackSettings = bedOf(RACK_DEFAULT);
  private voices: RackVoice[];
  private space: Space;
  private bay: Patchbay;
  private events: RackEvent[] = [];
  private mono = new Float32Array(BLOCK);
  private panNow: Float64Array;
  private crowd = 1; private gain = RACK_DEFAULT.level;

  constructor(private sr: number, count = 16) {
    this.voices = Array.from({ length: count }, (_, i) => new RackVoice(sr, i));
    this.panNow = new Float64Array(count);
    this.space = new Space(sr);
    this.bay = patchbay(sr, count, 101);
  }

  set(s: Partial<RackSettings>) {
    const old = this.settings, oldBed = this.bed;
    // A patch with no cables says nothing of them: the last one's must not stay plugged in.
    this.settings = { ...old, cables: undefined, rate: undefined, ...s };
    this.bed = bedOf(this.settings);
    this.voices.forEach((v, k) => { if ((k < BED_FROM ? old : oldBed).model !== this.of(k).model) v.silence(); });
  }

  private of(voice: number): RackSettings { return voice < BED_FROM ? this.settings : this.bed; }

  push(e: RackEvent) { insert(this.events, e); }

  /** Lets every note go and drops what is still to come. The space rings out. */
  release() { this.events.length = 0; this.voices.forEach(v => { v.open = false; }); }

  private apply(e: RackEvent) {
    const v = this.voices[e.voice];
    if (!v) return;
    v.hz = Math.min(this.sr * 0.2, Math.max(28, e.hz)); v.level = e.level; v.bright = e.bright; v.pan = e.pan; v.open = e.open;
    this.bay.hear(e.voice, e.bright, v.hz);
    if (e.strike) v.strike(this.bay.read(this.of(e.voice), e.voice));
  }

  /** Renders `n` (at most 128) samples starting at `time` seconds. */
  process(L: Float32Array, R: Float32Array, n: number, time: number) {
    L.fill(0); R.fill(0);
    this.bay.step(n, this.settings);
    let from = 0;
    while (from < n) {
      while (this.events.length && this.events[0].at <= time + (from + 0.5) / this.sr) this.apply(this.events.shift()!);
      let to = n;
      if (this.events.length) to = Math.min(n, Math.max(from + 1, Math.ceil((this.events[0].at - time) * this.sr - 0.5)));
      this.play(L, R, from, to);
      from = to;
    }
    // More notes at once are each a little quieter, as on the scanner's own bus.
    let sounding = 0;
    for (const v of this.voices) sounding += Math.min(1, v.energy * 5);
    const crowd = 1 / Math.sqrt(Math.max(1, sounding));
    const step = (crowd - this.crowd) * Math.min(1, n / (this.sr * (crowd < this.crowd ? 0.03 : 0.4))) / n;
    for (let i = 0; i < n; i++) { this.crowd += step; L[i] *= this.crowd; R[i] *= this.crowd; }
    this.space.process(L, R, n, this.bay.read(this.settings));
    for (let i = 0; i < n; i++) { this.gain += (this.settings.level - this.gain) * 0.0005; const out = RACK_LEVEL * 3 * this.gain; L[i] = soft(L[i] * out) / 1.5; R[i] = soft(R[i] * out) / 1.5; }
  }

  private play(L: Float32Array, R: Float32Array, from: number, to: number) {
    const m = to - from, mono = this.mono;
    for (let k = 0; k < this.voices.length; k++) {
      const v = this.voices[k], trim = TRIM[this.of(k).model] * (k >= BED_FROM && this.settings.bed !== 'none' ? 0.5 : 1);
      if (v.energy < 1e-5 && !v.open) { this.panNow[k] = v.pan; continue; }
      mono.fill(0, 0, m);
      v.render(mono, m, this.bay.read(this.of(k), k));
      let a = (this.panNow[k] * 0.8 + 1) * Math.PI / 4, l = Math.cos(a), r = Math.sin(a);
      this.panNow[k] += (v.pan - this.panNow[k]) * Math.min(1, m / (this.sr * 0.12));
      a = (this.panNow[k] * 0.8 + 1) * Math.PI / 4;
      const dl = (Math.cos(a) - l) / m, dr = (Math.sin(a) - r) / m;
      for (let i = 0; i < m; i++) { L[from + i] += mono[i] * trim * (l += dl); R[from + i] += mono[i] * trim * (r += dr); }
    }
  }
}
