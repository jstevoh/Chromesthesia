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

// Stop whatever is scheduled after `now` and hold the level the param is at. This
// reads `param.value` rather than using cancelAndHoldAtTime: Chromium's
// cancelAndHoldAtTime followed by a ramp jumps (measured 0.73 in one sample), and
// Firefox doesn't have it.
function holdAt(param: AudioParam, now: number) {
  const v = param.value;
  param.cancelScheduledValues(now);
  param.setValueAtTime(Number.isFinite(v) ? v : 0, now);
}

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
    param.linearRampToValueAtTime(level * (g / attack), t0 + g);
  } else {
    param.linearRampToValueAtTime(level, t0 + attack);
    // Decay (cut short if the gate closes first), then hold sustain to the gate.
    const decayEnd = attack + decay;
    if (decay > 0 && g < decayEnd) {
      const f = (g - attack) / decay;
      param.linearRampToValueAtTime(level + (sustainLevel - level) * f, t0 + g);
    } else {
      if (decay > 0) param.linearRampToValueAtTime(sustainLevel, t0 + decayEnd);
      else param.setValueAtTime(sustainLevel, t0 + attack);
      param.setValueAtTime(sustainLevel, t0 + g);
    }
  }

  // Release: an exponential approach that is 60 dB down at the end, then exactly 0.
  // Not a linear ramp: a retrigger has to cancel the release while it runs, and
  // Chromium, cancelling a linear ramp in progress, ramps the next note from the
  // cancelled ramp's start level (a jump of 0.51 measured on Acid Rain).
  const off = t0 + g;
  const end = off + release;
  param.setTargetAtTime(0, off, release / RELEASE_TAUS);
  param.setValueAtTime(0, end);
  return end;
}

// Fade a voice out over 50 ms, dropping any envelope still scheduled.
export function fadeOutStep(param: AudioParam, now: number, time = FADE_OUT): number {
  const t0 = safe(now, 0);
  const t = Math.max(MIN_SEGMENT, safe(time, FADE_OUT));
  holdAt(param, t0);
  param.setTargetAtTime(0, t0, t / RELEASE_TAUS);
  param.setValueAtTime(0, t0 + t);
  return t0 + t;
}
