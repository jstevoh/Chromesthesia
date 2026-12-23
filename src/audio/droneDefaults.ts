// The drone as the app starts it, and as Reset leaves it (roadmap 1.56).
import type { LfoTarget } from './headroom';

export const DRONE_DEFAULTS = {
  volume: 0.5,
  cutoff: 2000,
  resonance: 1,
  spread: 0.1,
  lfoFreq: 0.5,
  lfoAmount: 0,
  lfoTarget: 'cutoff' as LfoTarget,
  saturation: 0,
  reverbSend: 0,
  subAmount: 0,
};

/** Four sines, on the first four harmonics of a low A. */
export const defaultDroneVoices = () => Array.from({ length: 4 }, (_, i) => ({
  type: 'sine' as const,
  freq: 55 * (i + 1),
  volume: 0.5,
  detune: 0,
  pan: i % 2 === 0 ? -0.5 : 0.5,
  adsr: { attack: 0.1, decay: 0.2, sustain: 0.7, release: 1.0 },
}));
