// The scanner voices' gate envelopes (PLAN item 10, roadmap 1.09).
//
// Each scanner voice has two gains in a row. The first follows the picture: the voice's
// amplitude trait, set every frame. The second is this envelope, from 0 to 1: when the
// voice's gate opens it rises over the attack, falls to sustain over the decay and
// holds; when the gate closes it falls to 0 over the release. They were one gain, and
// the picture's per-frame level replaced the attack and decay a frame after they began.
//
// The sustain level follows the picture too. It is the target of the decay, which is an
// exponential approach, so it can move at any time without restarting the decay.

/** Schedule this far ahead of `currentTime`, so an event isn't late by the time the audio thread sees it. */
export const ENVELOPE_LEAD = 0.01;

const MIN_ATTACK = 0.03; // s: shorter, and a voice gating fast on a detailed picture buzzes
const MIN_DECAY = 0.02;
const MIN_RELEASE = 0.05;
const MIN_SUSTAIN = 0.1;
const DECAY_TAUS = 4; // time constants per decay: e^-4, so within 2 % of sustain at its end
const TRACK_TAU = 0.08; // s: how fast sustain follows the picture once the decay is over
const SUSTAIN_STEP = 0.002; // smaller moves of the sustain aren't scheduled

export interface ScannerAdsr { attack: number; decay: number; sustain: number; release: number }

/**
 * Seconds and level from a voice's sliders and the traits mapped to them. The attack and
 * decay sliders end at 1 (2 s on a full trait). Some patches hold more, up to 10, which
 * would keep a voice silent for up to 20 s, so they play as the slider's end.
 */
export function envelopeTimes(adsr: ScannerAdsr, trait: ScannerAdsr): ScannerAdsr {
  return {
    attack: Math.max(MIN_ATTACK, Math.min(1, adsr.attack) * trait.attack * 2),
    decay: Math.max(MIN_DECAY, Math.min(1, adsr.decay) * trait.decay * 2),
    sustain: Math.min(1, Math.max(MIN_SUSTAIN, adsr.sustain * trait.sustain)),
    release: Math.max(MIN_RELEASE, adsr.release * trait.release * 3),
  };
}

// What is scheduled from `t0`, until the next segment: a straight line from (t0, v0) to
// (t1, v1), then an approach to `target` with time constant `tau` (0: stay at v1).
interface Segment { t0: number; v0: number; t1: number; v1: number; target: number; tau: number }

const KEEP = 1; // s: segments that ended longer ago than this are forgotten

const segmentLevel = (s: Segment, t: number) => {
  if (t < s.t1) return t <= s.t0 ? s.v0 : s.v0 + (s.v1 - s.v0) * (t - s.t0) / (s.t1 - s.t0);
  return s.tau ? s.target + (s.v1 - s.target) * Math.exp(-(t - s.t1) / s.tau) : s.v1;
};

export class GateEnvelope {
  // In time order. More than one, because a step is scheduled up to 100 ms ahead (roadmap
  // 1.07) and Stop may come before it, while the segment before it still sounds.
  private segments: Segment[] = [{ t0: 0, v0: 0, t1: 0, v1: 0, target: 0, tau: 0 }];
  private decayTau = TRACK_TAU; private decayEnd = 0;
  private stage: 'open' | 'release' | 'fade' = 'fade';

  constructor(private readonly param: AudioParam) { param.value = 0; }

  private get current() { return this.segments[this.segments.length - 1]; }

  private segmentAt(t: number): Segment {
    let i = this.segments.length - 1;
    while (i > 0 && this.segments[i].t0 > t) i--;
    return this.segments[i];
  }

  /** The envelope's level at time `t`, from what is scheduled now. */
  levelAt(t: number): number { return segmentLevel(this.segmentAt(t), t); }

  // `next` replaces everything from its start on.
  private push(next: Segment) {
    const kept = this.segments.filter((s, i) => s.t0 < next.t0 && !(this.segments[i + 1]?.t0 < next.t0 - KEEP));
    this.segments = [...kept, next];
  }

  // Drop what is scheduled from `t` on and stay at the level reached. A line running
  // through `t` is cut by a line to its own level there: Chromium starts the next ramp
  // from the cancelled one's start otherwise (see stepEnvelope.ts).
  private hold(t: number): number {
    const s = this.segmentAt(t), v = segmentLevel(s, t);
    this.param.cancelScheduledValues(t);
    if (t > s.t0 && t <= s.t1) this.param.linearRampToValueAtTime(v, t);
    else this.param.setValueAtTime(v, t);
    return v;
  }

  private approach(t: number, target: number, tau: number) {
    const v = this.levelAt(t);
    this.push({ t0: t, v0: v, t1: t, v1: v, target, tau });
    this.param.setTargetAtTime(target, t, tau);
  }

  /** The gate opens: attack to 1, then decay to sustain. */
  open(t: number, { attack, decay, sustain }: Pick<ScannerAdsr, 'attack' | 'decay' | 'sustain'>) {
    const t1 = t + attack;
    this.decayTau = decay / DECAY_TAUS;
    this.decayEnd = t1 + decay;
    this.push({ t0: t, v0: this.hold(t), t1, v1: 1, target: sustain, tau: this.decayTau });
    this.param.linearRampToValueAtTime(1, t1);
    this.param.setTargetAtTime(sustain, t1, this.decayTau);
    this.stage = 'open';
  }

  /** While the gate is open: the sustain the picture asks for now. */
  track(t: number, sustain: number) {
    const s = this.current;
    if (this.stage !== 'open' || Math.abs(sustain - s.target) < SUSTAIN_STEP) return;
    if (t < s.t1) {
      // Still attacking: the same event at the same time replaces the decay's target.
      s.target = sustain;
      this.param.setTargetAtTime(sustain, s.t1, s.tau);
    } else {
      this.approach(t, sustain, t < this.decayEnd ? this.decayTau : TRACK_TAU);
    }
  }

  /** The gate closes: down to 0 in a straight line over `release` seconds. */
  close(t: number, release: number) {
    this.push({ t0: t, v0: this.hold(t), t1: t + release, v1: 0, target: 0, tau: 0 });
    this.param.linearRampToValueAtTime(0, t + release);
    this.stage = 'release';
  }

  /** Quiet with time constant `tau`, whatever is playing (Stop, or the voice switched off). */
  fade(t: number, tau: number) {
    if (this.stage === 'fade') return;
    this.hold(t);
    this.approach(t, 0, tau);
    this.stage = 'fade';
  }
}

/**
 * The picture's level, on the voice's first gain. A voice opening from silence starts at
 * it; one still sounding moves there quickly; an open one follows it smoothly.
 */
export function setVoiceLevel(param: AudioParam, t: number, level: number, opening: boolean, envelope: number) {
  if (opening && envelope < 0.001) param.setValueAtTime(level, t);
  else param.setTargetAtTime(level, t, opening ? 0.015 : 0.08);
}

/** A voice's pitch, filter or pan follows the picture. */
export const glideTo = (param: AudioParam, value: number, t: number, tau: number) => { param.setTargetAtTime(value, t, tau); };

/** The same on a voice's first note: there at once, not gliding from the node's default (roadmap 1.59). */
export const startAt = (param: AudioParam, value: number) => { param.value = value; };
