// The drone's saturation and level (PLAN 5 and 6).
//
// The drone used to end in tanh(k·x) with k = saturation × 100, after its volume: silence
// at 0, a full-scale square wave from a few per cent up, and a volume slider that did
// next to nothing. Now the voices reach the shaper at one fixed drive, the shaper is
// gentle, and the volume comes after it, so the slider changes the level and not the tone.
//
// The dry/wet mix is inside the one curve rather than two paths side by side: the shaper
// is oversampled, which delays it, and a delayed copy beside a dry one would comb. The
// bypass at 0 is a straight line through the same shaper, so leaving 0 does not click.

import { BUS_BUDGET } from './headroom';

/**
 * The gain the drone's voices play into its effects and shaper at, whatever the volume
 * says: the volume slider's default, so the default drone drives them as it always did.
 */
export const DRONE_DRIVE = 0.5;

/** The curve covers ±8: resonant presets reach past ±1, where a shaper's input is clamped. */
export const SHAPER_RANGE = 8;
/** The wet signal is as loud as the dry one for an input of this size. */
const MATCH_AT = 0.3;

/** One sample through the saturation at `amount` 0 to 1: k from 1 to 5, mixed in by `amount`. */
export function saturate(x: number, amount: number): number {
  const mix = Math.max(0, Math.min(1, amount || 0));
  if (mix === 0) return x;
  const k = 1 + 4 * mix;
  return (1 - mix) * x + mix * MATCH_AT * Math.tanh(k * x) / Math.tanh(k * MATCH_AT);
}

/** An odd number of points, so silence in is exactly silence out. */
export function saturationCurve(amount: number, n = 8193): Float32Array<ArrayBuffer> {
  const curve = new Float32Array(n), mid = (n - 1) / 2;
  for (let i = 0; i < n; i++) curve[i] = saturate((i - mid) / mid * SHAPER_RANGE, amount);
  return curve;
}

export type DroneOutput = {
  input: AudioNode; output: AudioNode;
  setSaturation: (amount: number) => void;
  /** Volume 0 to 1, reached smoothly from `now`. */
  setVolume: (volume: number, now: number) => void;
};

/** input → shaper (a straight line at 0) → the drone's volume × its bus budget → output. */
export function buildDroneOutput(ctx: BaseAudioContext, saturation: number, volume: number): DroneOutput {
  const input = ctx.createGain();
  input.gain.value = 1 / SHAPER_RANGE;
  const shaper = ctx.createWaveShaper();
  shaper.oversample = '2x'; // 4x measures the same with curves this gentle
  const output = ctx.createGain();
  output.gain.value = volume * BUS_BUDGET.drone;
  input.connect(shaper); shaper.connect(output);
  let last: number | null = null;
  const setSaturation = (amount: number) => {
    if (amount === last) return;
    last = amount;
    shaper.curve = saturationCurve(amount);
  };
  setSaturation(saturation);
  return {
    input, output, setSaturation,
    setVolume: (v, now) => output.gain.setTargetAtTime(v * BUS_BUDGET.drone, now, 0.1),
  };
}
