// The Rack's settings (PLAN 27): what a patch stores and the panel shows. Every control
// runs 0 to 1 except the echo time, in seconds.

import type { Cable } from './cables';

export const RACK_MODELS = ['fold', 'ladder', 'string', 'bell'] as const;
export type RackModel = (typeof RACK_MODELS)[number];

/** The Rack's voices that play the bed when there is one: the scan points with the lowest notes. */
export const BED_FROM = 12;

export interface RackSettings {
  model: RackModel;
  /** A second instrument for the four lowest points, held and slow, under the others. */
  bed: RackModel | 'none';
  /** Fold: wavefolds and FM. Ladder: resonance and drive. String: pick hardness and place. Bell: harmonic to clangorous. */
  timbre: number;
  /** How bright the voice can open. The picture opens it further, point by point. */
  tone: number;
  attack: number;
  decay: number;
  /** How much of a note stays while its gate is open: 0 is a pluck, 1 an organ or a bow. */
  hold: number;
  /** Fold and Ladder: a sub-oscillator. String and Bell: a second, slightly detuned body. */
  body: number;
  /** Slow random drift of pitch and tone, a different one for each voice. */
  drift: number;
  /** The patch's own volume; 0.5 is unchanged. */
  level: number;
  /** Simultaneous notes roll out one after another instead of landing together. */
  strum: number;
  space: number;
  size: number;
  shimmer: number;
  echo: number;
  echoTime: number;
  echoFeedback: number;
  /** Voltages patched to the dials (cables.ts), and the speed of the random ones, 0 to 1. */
  cables?: Cable[];
  rate?: number;
}

export const RACK_DEFAULT: RackSettings = {
  model: 'fold', bed: 'none', timbre: 0.4, tone: 0.5, attack: 0, decay: 0.5, hold: 0, body: 0.3, drift: 0.3, level: 0.5, strum: 0.3,
  space: 0.35, size: 0.6, shimmer: 0, echo: 0.2, echoTime: 0.38, echoFeedback: 0.4,
};

/** One voice at one moment. `at` is on the audio clock, in seconds. */
export interface RackEvent {
  at: number;
  voice: number;
  hz: number;
  /** 0 to about 1: how loud, from the picture and the equal-loudness weight. */
  level: number;
  /** 0 to 1: how far the picture opens the voice. */
  bright: number;
  /** -1 to 1. */
  pan: number;
  open: boolean;
  strike: boolean;
}

/** The bed's own shape: the patch's tone, but slow to rise and held while its gate is open. */
export function bedOf(s: RackSettings): RackSettings {
  return s.bed === 'none' ? s : {
    ...s, model: s.bed, timbre: 0.25 + 0.4 * s.timbre, tone: 0.75 * s.tone, attack: Math.max(0.55, s.attack),
    decay: Math.max(0.7, s.decay), hold: Math.max(0.75, s.hold), body: Math.max(0.5, s.body), drift: Math.max(0.5, s.drift),
  };
}

/** The share of a scan point's weighted level a Rack voice takes, so a loud low note stays under 1. */
export const RACK_VOICE_LEVEL = 0.7;
