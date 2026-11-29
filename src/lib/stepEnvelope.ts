// Step envelopes for the drone sequencer (PLAN item 3).
//
// A step is a gate: it opens at `now` and closes `gate` seconds later. While open the
// level follows attack then decay down to sustain; when the gate closes, the level
// releases from wherever it got to and reaches 0 after `release` seconds. Every event
// is at or after `now` and in time order, so nothing throws on a fresh context and
// nothing is left holding at sustain. A retrigger starts from the level the voice is
// at, not from 0, so it doesn't click.

export interface StepAdsr {
  attack: number;
  decay: number;
  sustain: number;
  release: number;
}

const MIN_SEGMENT = 0.005; // s: shortest attack or release, so a 0 ms one doesn't click
const FADE_OUT = 0.05; // s: how fast the voices go quiet when the sequencer stops
const RELEASE_TAUS = 7; // time constants per release: e^-7 is -61 dB

const safe = (x: number, fallback: number) => (Number.isFinite(x) && x >= 0 ? x : fallback);

// What this module has scheduled on each param, so the level at a future time can be
// worked out. With the lookahead scheduler (PLAN item 7) a note is scheduled up to
// 100 ms before it plays, while the note before it is still moving; `param.value` is
// the level now, not the level then.
type Ev = { k: 'set' | 'lin' | 'tgt'; t: number; v: number; tau?: number };
const timelines = new WeakMap<AudioParam, Ev[]>();

// The level the events give at time `t` (Web Audio's rules for the three kinds used).
function levelAt(evs: Ev[], t: number, base: number): number {
  let pT = -Infinity, pV = base;
  let tgt: { v: number; tau: number } | null = null;
  const hold = (x: number) => (tgt ? tgt.v + (pV - tgt.v) * Math.exp(-(x - pT) / tgt.tau) : pV);
  for (const e of evs) {
    if (e.k === 'lin') {
      if (t < e.t) return e.t > pT && Number.isFinite(pT) ? pV + (e.v - pV) * ((t - pT) / (e.t - pT)) : pV;
      pT = e.t; pV = e.v; tgt = null;
    } else {
      if (t < e.t) return hold(t);
      const v0 = hold(e.t);
      pT = e.t;
      if (e.k === 'set') { pV = e.v; tgt = null; } else { pV = v0; tgt = { v: e.v, tau: e.tau ?? 1 }; }
    }
  }
  return hold(t);
}

function record(param: AudioParam, e: Ev) {
  const evs = timelines.get(param);
  if (evs) evs.push(e);
  if (e.k === 'set') param.setValueAtTime(e.v, e.t);
  else if (e.k === 'lin') param.linearRampToValueAtTime(e.v, e.t);
  else param.setTargetAtTime(e.v, e.t, e.tau ?? 1);
}

// Stop whatever is scheduled from `t` on and hold the level the param has at `t`, so
// the next note starts where the last one had got to. A linear ramp running through
// `t` is cut by a ramp to its own level at `t` (the same line, so no step); anything
// else by a set. This doesn't use cancelAndHoldAtTime: Chromium's followed by a ramp
// jumps (measured 0.73 in one sample), and Firefox doesn't have it.
function holdAt(param: AudioParam, t: number) {
  const evs = timelines.get(param);
  let v: number, ramp = false;
  if (evs && evs.length) {
    v = levelAt(evs, t, 0);
    const next = evs.find(e => e.t >= t);
    const prev = [...evs].reverse().find(e => e.t < t);
    ramp = !!next && next.k === 'lin' && !!prev && prev.k !== 'tgt';
  } else {
    v = param.value; // nothing of ours scheduled: the level now
  }
  if (!Number.isFinite(v)) { v = 0; ramp = false; }
  param.cancelScheduledValues(t);
  if (ramp) param.linearRampToValueAtTime(v, t);
  else param.setValueAtTime(v, t);
  // Mirror the cancel, keeping what comes before `t`: a later hold may be earlier
  // than this one (Stop while a note is waiting in the lookahead).
  const kept = (evs ?? []).filter(e => e.t < t);
  kept.push({ k: ramp ? 'lin' : 'set', t, v });
  timelines.set(param, prune(kept, t - 1));
}

// Drop events long past: everything before the last set or ramp end before `before`,
// which becomes a set at its own level (the same for every later time).
function prune(evs: Ev[], before: number): Ev[] {
  if (evs.length < 64) return evs;
  let i = -1;
  for (let j = 0; j < evs.length && evs[j].t < before; j++) if (evs[j].k !== 'tgt') i = j;
  if (i <= 0) return evs;
  return [{ k: 'set', t: evs[i].t, v: evs[i].v }, ...evs.slice(i + 1)];
}

/** The level this module has scheduled on `param` at time `t` (for checks). */
export function scheduledLevelAt(param: AudioParam, t: number): number | null {
  const evs = timelines.get(param);
  return evs && evs.length ? levelAt(evs, t, 0) : null;
}

const set = (p: AudioParam, v: number, t: number) => record(p, { k: 'set', t, v });
const lin = (p: AudioParam, v: number, t: number) => record(p, { k: 'lin', t, v });
const tgt = (p: AudioParam, v: number, t: number, tau: number) => record(p, { k: 'tgt', t, v, tau });

// Schedule one step's envelope on `param`, peaking at `peak`, with the gate open for
// `gate` seconds. Returns the time the voice is silent again.
export function scheduleStepEnvelope(
  param: AudioParam,
  now: number,
  peak: number,
  gate: number,
  adsr: StepAdsr,
): number {
  const t0 = safe(now, 0);
  const level = safe(peak, 0);
  const sustainLevel = level * Math.min(1, safe(adsr.sustain, 0));
  const attack = Math.max(MIN_SEGMENT, safe(adsr.attack, 0));
  const decay = safe(adsr.decay, 0);
  const release = Math.max(MIN_SEGMENT, safe(adsr.release, 0));
  const g = Math.max(MIN_SEGMENT, safe(gate, 0));

  holdAt(param, t0);

  // Attack (cut short if the gate closes first).
  if (g <= attack) {
    lin(param, level * (g / attack), t0 + g);
  } else {
    lin(param, level, t0 + attack);
    // Decay (cut short if the gate closes first), then hold sustain to the gate.
    const decayEnd = attack + decay;
    if (decay > 0 && g < decayEnd) {
      const f = (g - attack) / decay;
      lin(param, level + (sustainLevel - level) * f, t0 + g);
    } else {
      if (decay > 0) lin(param, sustainLevel, t0 + decayEnd);
      else set(param, sustainLevel, t0 + attack);
      set(param, sustainLevel, t0 + g);
    }
  }

  // Release: an exponential approach that is 60 dB down at the end, then exactly 0.
  // Not a linear ramp: a retrigger has to cancel the release while it runs, and
  // Chromium, cancelling a linear ramp in progress, ramps the next note from the
  // cancelled ramp's start level (a jump of 0.51 measured on Acid Rain).
  const off = t0 + g;
  const end = off + release;
  tgt(param, 0, off, release / RELEASE_TAUS);
  set(param, 0, end);
  return end;
}

// Fade a voice out over 50 ms, dropping any envelope still scheduled.
export function fadeOutStep(param: AudioParam, now: number, time = FADE_OUT): number {
  const t0 = safe(now, 0);
  const t = Math.max(MIN_SEGMENT, safe(time, FADE_OUT));
  holdAt(param, t0);
  tgt(param, 0, t0, t / RELEASE_TAUS);
  set(param, 0, t0 + t);
  return t0 + t;
}
