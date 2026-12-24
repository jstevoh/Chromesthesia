// Four Rack voices that stand in for four oscillators (PLAN 27): the drone's or the
// sequencer's. Each has an output of its own, so the volume, envelope, filter, pan and
// effects that shaped the oscillator shape it too. Plain TypeScript, like the engine.
import { insert, patchbay } from './engine';
import type { Patchbay } from './cables';
import { RACK_DEFAULT, type RackEvent, type RackModel, type RackSettings } from './settings';
import { RackVoice, soft } from './voices';

export const BANK = 4;

/** What a section's panel sets, for its four voices together. */
export type RackDials = Pick<RackSettings, 'timbre' | 'tone' | 'decay' | 'hold' | 'body' | 'drift' | 'space' | 'size' | 'shimmer' | 'echo' | 'echoTime' | 'echoFeedback' | 'cables' | 'rate'>;

export const DRONE_DIALS: RackDials = { timbre: 0.35, tone: 0.5, decay: 0.7, hold: 1, body: 0.5, drift: 0.6, space: 0.45, size: 0.75, shimmer: 0.1, echo: 0, echoTime: 0.5, echoFeedback: 0.4 };
export const SEQ_DIALS: RackDials = { timbre: 0.4, tone: 0.55, decay: 0.5, hold: 0, body: 0.3, drift: 0.3, space: 0.3, size: 0.55, shimmer: 0, echo: 0.25, echoTime: 0.36, echoFeedback: 0.4 };

export type BankMessage =
  /** Which instrument each voice plays; null is silent, its oscillator playing instead. */
  | { models: (RackModel | null)[]; dials: RackDials;
      /** A voice that changes fades out first, as the drone's and the sequencer's do. Without
       * it the voice is cut, which clicks: the native bank still does (PLAN 36), and
       * check:native-rack compares the two that way. */
      fade?: boolean }
  | { play: RackEvent }
  /** The drone's LFO on the voices' pitch: its speed and its swing in cents. */
  | { bend: { hz: number; cents: number } }
  | { release: true };

/** Struck and held notes brought to about the loudness of the oscillator they replace. */
const STRUCK: Record<RackModel, number> = { fold: 1.5, ladder: 2, string: 1.8, bell: 1.6 };
const HELD: Record<RackModel, number> = { fold: 1.5, ladder: 1.8, string: 3, bell: 0.55 };

/** Seconds a sounding voice takes to fade before it gives way to another instrument or to none. */
const HANDOVER = 0.02;

export class VoiceBank {
  private voices: RackVoice[];
  /** What each voice plays, and what it was last asked for: they differ while it fades. */
  private models: (RackModel | null)[] = new Array(BANK).fill(null);
  private asked: (RackModel | null)[] = new Array(BANK).fill(null);
  private settings: RackSettings[] = Array.from({ length: BANK }, () => ({ ...RACK_DEFAULT }));
  private next: RackSettings[] = this.settings.map(s => ({ ...s }));
  /** Each voice's level in a handover, 1 outside it, and the notes that wait for its end. */
  private share: number[] = new Array(BANK).fill(1);
  private waiting: RackEvent[][] = Array.from({ length: BANK }, () => []);
  private events: RackEvent[] = [];
  private bay: Patchbay;
  private lfo = { hz: 0, cents: 0 }; private phase = 0; private swing = 0;

  constructor(private sr: number) {
    this.voices = Array.from({ length: BANK }, (_, i) => new RackVoice(sr, i + 31));
    this.voices.forEach(v => { v.follow = true; });
    this.bay = patchbay(sr, BANK, 211);
  }

  take(m: BankMessage) {
    if ('play' in m) this.push(m.play);
    else if ('bend' in m) this.lfo = m.bend;
    else if ('release' in m) { this.events.length = 0; this.waiting.forEach(w => { w.length = 0; }); this.voices.forEach(v => { v.open = false; }); }
    else this.set(m.models, m.dials, m.fade);
  }

  private set(models: (RackModel | null)[], dials: RackDials, fade = false) {
    this.asked = [...models];
    models.forEach((model, k) => {
      this.next[k] = { ...RACK_DEFAULT, ...dials, model: model ?? 'fold', attack: 0 };
      if (model === this.models[k]) { this.settings[k] = this.next[k]; this.play(k); }
      // A silent one has nothing to fade.
      else if (!fade || !this.models[k] || this.voices[k].energy < 1e-5) this.handOver(k);
    });
  }

  private leaving(k: number) { return this.asked[k] !== this.models[k]; }

  /** The voice has faded: it takes up what it was asked for. */
  private handOver(k: number) {
    this.voices[k].silence();
    this.models[k] = this.asked[k]; this.settings[k] = this.next[k]; this.share[k] = 1;
    this.play(k);
  }

  private play(k: number) { for (const e of this.waiting[k].splice(0)) this.apply(e); }

  /** A strike takes its voice over: what an earlier note still had to come is dropped. */
  private push(e: RackEvent) {
    if (e.strike) this.events = this.events.filter(o => o.voice !== e.voice || o.at < e.at);
    insert(this.events, e);
  }

  private apply(e: RackEvent) {
    if (this.leaving(e.voice)) { this.waiting[e.voice].push(e); return; }
    const v = this.voices[e.voice];
    v.hz = Math.min(this.sr * 0.2, Math.max(28, e.hz)); v.level = e.level; v.bright = e.bright; v.open = e.open;
    this.bay.hear(e.voice, e.bright, v.hz);
    if (e.strike && this.models[e.voice]) v.strike(this.bay.read(this.settings[e.voice], e.voice));
  }

  /** Writes `n` (at most 128) samples of each voice to its own output, starting at `time`. */
  process(out: Float32Array[], n: number, time: number) {
    this.phase = (this.phase + this.lfo.hz * n / this.sr) % 1;
    this.swing += (this.lfo.cents - this.swing) * Math.min(1, n / (this.sr * 0.1));
    const bend = this.swing * Math.sin(2 * Math.PI * this.phase);
    for (let k = 0; k < BANK; k++) { out[k].fill(0); this.voices[k].bend = bend; }
    this.bay.step(n, this.settings[0]);
    let from = 0;
    while (from < n) {
      while (this.events.length && this.events[0].at <= time + (from + 0.5) / this.sr) this.apply(this.events.shift()!);
      let to = n;
      if (this.events.length) to = Math.min(n, Math.max(from + 1, Math.ceil((this.events[0].at - time) * this.sr - 0.5)));
      for (let k = 0; k < BANK; k++) if (this.leaving(k)) to = Math.min(to, from + Math.max(1, Math.ceil(this.share[k] * this.sr * HANDOVER)));
      for (let k = 0; k < BANK; k++) {
        const model = this.models[k];
        if (!model) continue;
        const o = out[k].subarray(from, to), s = this.bay.read(this.settings[k], k), trim = STRUCK[model] + (HELD[model] - STRUCK[model]) * s.hold;
        this.voices[k].render(o, to - from, s);
        for (let i = 0; i < o.length; i++) o[i] = soft(o[i] * trim);
        const leaving = this.leaving(k);
        if (!leaving && this.share[k] === 1) continue;
        const move = (leaving ? -1 : 1) / (this.sr * HANDOVER);
        for (let i = 0; i < o.length; i++) o[i] *= this.share[k] = Math.max(0, Math.min(1, this.share[k] + move));
        if (leaving && this.share[k] < 1e-9) this.handOver(k);
      }
      from = to;
    }
  }
}
