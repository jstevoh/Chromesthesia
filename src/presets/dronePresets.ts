import { RACK_DRONES } from '../rack/sections';
import type { DronePreset } from './types';

export const DRONE_PRESETS: DronePreset[] = [
  {
    name: "Deep Space",
    description: "Low-frequency rumbles and ethereal high-frequency sparkles.",
    cutoff: 400,
    resonance: 4,
    spread: 0.8,
    voices: [
      { type: 'sine', freq: 55, volume: 0.6, detune: 2, pan: -0.4, adsr: { attack: 1.0, decay: 0.5, sustain: 0.8, release: 2.0 } },
      { type: 'sine', freq: 110, volume: 0.4, detune: -2, pan: 0.4, adsr: { attack: 1.5, decay: 0.8, sustain: 0.7, release: 2.5 } },
      { type: 'sine', freq: 164.81, volume: 0.3, detune: 0, pan: -0.2, adsr: { attack: 2.0, decay: 1.0, sustain: 0.6, release: 3.0 } },
      { type: 'sine', freq: 220, volume: 0.2, detune: 4, pan: 0.2, adsr: { attack: 2.5, decay: 1.2, sustain: 0.5, release: 3.5 } }
    ]
  },
  {
    name: "Industrial Hum",
    description: "Gritty, resonant textures with a mechanical feel.",
    cutoff: 1200,
    resonance: 8,
    spread: 0.3,
    voices: [
      { type: 'square', freq: 60, volume: 0.5, detune: 10, pan: -0.2, adsr: { attack: 0.1, decay: 0.2, sustain: 0.9, release: 0.5 } },
      { type: 'sawtooth', freq: 120, volume: 0.3, detune: -10, pan: 0.2, adsr: { attack: 0.2, decay: 0.3, sustain: 0.8, release: 0.6 } },
      { type: 'square', freq: 180, volume: 0.2, detune: 5, pan: -0.5, adsr: { attack: 0.3, decay: 0.4, sustain: 0.7, release: 0.7 } },
      { type: 'sawtooth', freq: 240, volume: 0.1, detune: -5, pan: 0.5, adsr: { attack: 0.4, decay: 0.5, sustain: 0.6, release: 0.8 } }
    ]
  },
  {
    name: "Angelic Choir",
    description: "Soft, harmonic sine waves creating a peaceful atmosphere.",
    cutoff: 2500,
    resonance: 1,
    spread: 0.9,
    voices: [
      { type: 'sine', freq: 220, volume: 0.4, detune: 1, pan: -0.6, adsr: { attack: 2.0, decay: 1.0, sustain: 1.0, release: 4.0 } },
      { type: 'sine', freq: 330, volume: 0.3, detune: -1, pan: 0.6, adsr: { attack: 2.5, decay: 1.5, sustain: 0.9, release: 4.5 } },
      { type: 'sine', freq: 440, volume: 0.2, detune: 2, pan: -0.3, adsr: { attack: 3.0, decay: 2.0, sustain: 0.8, release: 5.0 } },
      { type: 'sine', freq: 660, volume: 0.1, detune: -2, pan: 0.3, adsr: { attack: 3.5, decay: 2.5, sustain: 0.7, release: 5.5 } }
    ]
  },
  {
    name: "Vortex",
    description: "Swirling, detuned saw waves with wide stereo spread.",
    cutoff: 800,
    resonance: 12,
    spread: 1.0,
    voices: [
      { type: 'sawtooth', freq: 82.41, volume: 0.5, detune: 15, pan: -0.8, adsr: { attack: 0.5, decay: 0.5, sustain: 0.7, release: 1.0 } },
      { type: 'sawtooth', freq: 164.81, volume: 0.4, detune: -15, pan: 0.8, adsr: { attack: 0.6, decay: 0.6, sustain: 0.6, release: 1.2 } },
      { type: 'sawtooth', freq: 246.94, volume: 0.3, detune: 10, pan: -0.4, adsr: { attack: 0.7, decay: 0.7, sustain: 0.5, release: 1.4 } },
      { type: 'sawtooth', freq: 329.63, volume: 0.2, detune: -10, pan: 0.4, adsr: { attack: 0.8, decay: 0.8, sustain: 0.4, release: 1.6 } }
    ]
  },
  {
    name: "Subterranean",
    description: "Ultra-low frequency rumbles from deep below the earth.",
    cutoff: 200,
    resonance: 6,
    spread: 0.5,
    voices: [
      { type: 'triangle', freq: 30, volume: 0.7, detune: 3, pan: -0.3, adsr: { attack: 2.0, decay: 1.0, sustain: 0.9, release: 3.0 } },
      { type: 'sine', freq: 45, volume: 0.6, detune: -2, pan: 0.3, adsr: { attack: 2.5, decay: 1.5, sustain: 0.85, release: 3.5 } },
      { type: 'triangle', freq: 60, volume: 0.5, detune: 1, pan: -0.5, adsr: { attack: 3.0, decay: 2.0, sustain: 0.8, release: 4.0 } },
      { type: 'sine', freq: 80, volume: 0.4, detune: -1, pan: 0.5, adsr: { attack: 3.5, decay: 2.5, sustain: 0.75, release: 4.5 } }
    ]
  },
  {
    name: "Crystal Caves",
    description: "High-pitched shimmering tones with crystalline detune.",
    cutoff: 4000,
    resonance: 2,
    spread: 0.7,
    voices: [
      { type: 'triangle', freq: 880, volume: 0.3, detune: 20, pan: -0.6, adsr: { attack: 0.8, decay: 0.4, sustain: 0.6, release: 1.5 } },
      { type: 'triangle', freq: 1200, volume: 0.25, detune: -25, pan: 0.6, adsr: { attack: 1.0, decay: 0.5, sustain: 0.5, release: 1.8 } },
      { type: 'triangle', freq: 1600, volume: 0.2, detune: 30, pan: -0.3, adsr: { attack: 1.2, decay: 0.6, sustain: 0.4, release: 2.0 } },
      { type: 'triangle', freq: 2000, volume: 0.15, detune: -18, pan: 0.3, adsr: { attack: 1.5, decay: 0.8, sustain: 0.3, release: 2.5 } }
    ]
  },
  {
    name: "Dark Matter",
    description: "Thick, dissonant square waves creating an ominous wall of sound.",
    cutoff: 600,
    resonance: 10,
    spread: 0.4,
    voices: [
      { type: 'square', freq: 40, volume: 0.6, detune: 25, pan: -0.4, adsr: { attack: 0.3, decay: 0.2, sustain: 0.95, release: 0.8 } },
      { type: 'square', freq: 42, volume: 0.55, detune: -30, pan: 0.4, adsr: { attack: 0.35, decay: 0.25, sustain: 0.9, release: 0.9 } },
      { type: 'square', freq: 80, volume: 0.4, detune: 18, pan: -0.2, adsr: { attack: 0.4, decay: 0.3, sustain: 0.85, release: 1.0 } },
      { type: 'square', freq: 100, volume: 0.35, detune: -22, pan: 0.2, adsr: { attack: 0.5, decay: 0.35, sustain: 0.8, release: 1.2 } }
    ]
  },
  {
    name: "Solar Wind",
    description: "Gentle sawtooth currents sweeping across the stereo field.",
    cutoff: 1800,
    resonance: 3,
    spread: 1.0,
    voices: [
      { type: 'sawtooth', freq: 150, volume: 0.35, detune: 5, pan: -0.9, adsr: { attack: 1.5, decay: 0.8, sustain: 0.7, release: 2.5 } },
      { type: 'sawtooth', freq: 225, volume: 0.3, detune: -7, pan: 0.9, adsr: { attack: 2.0, decay: 1.0, sustain: 0.6, release: 3.0 } },
      { type: 'sawtooth', freq: 337, volume: 0.25, detune: 3, pan: -0.5, adsr: { attack: 2.5, decay: 1.2, sustain: 0.55, release: 3.5 } },
      { type: 'sawtooth', freq: 500, volume: 0.2, detune: -4, pan: 0.5, adsr: { attack: 3.0, decay: 1.5, sustain: 0.5, release: 4.0 } }
    ]
  },
  {
    name: "Tibetan Bowl",
    description: "Pure sine harmonics in perfect ratios evoking singing bowls.",
    cutoff: 3500,
    resonance: 1,
    spread: 0.6,
    voices: [
      { type: 'sine', freq: 130.81, volume: 0.5, detune: 0, pan: -0.4, adsr: { attack: 4.0, decay: 2.0, sustain: 0.9, release: 6.0 } },
      { type: 'sine', freq: 261.63, volume: 0.4, detune: 1, pan: 0.4, adsr: { attack: 4.5, decay: 2.5, sustain: 0.85, release: 6.5 } },
      { type: 'sine', freq: 392.44, volume: 0.3, detune: -1, pan: -0.2, adsr: { attack: 5.0, decay: 3.0, sustain: 0.8, release: 7.0 } },
      { type: 'sine', freq: 523.25, volume: 0.25, detune: 0, pan: 0.2, adsr: { attack: 5.5, decay: 3.5, sustain: 0.75, release: 7.5 } }
    ]
  },
  {
    name: "Machine Room",
    description: "Aggressive mechanical squares with tight panning and heavy resonance.",
    cutoff: 900,
    resonance: 14,
    spread: 0.2,
    voices: [
      { type: 'square', freq: 50, volume: 0.6, detune: 0, pan: -0.15, adsr: { attack: 0.02, decay: 0.05, sustain: 0.95, release: 0.1 } },
      { type: 'square', freq: 100, volume: 0.5, detune: 3, pan: 0.15, adsr: { attack: 0.02, decay: 0.05, sustain: 0.9, release: 0.1 } },
      { type: 'square', freq: 150, volume: 0.4, detune: -3, pan: -0.1, adsr: { attack: 0.03, decay: 0.06, sustain: 0.85, release: 0.12 } },
      { type: 'square', freq: 200, volume: 0.3, detune: 5, pan: 0.1, adsr: { attack: 0.03, decay: 0.06, sustain: 0.8, release: 0.12 } }
    ]
  },
  {
    name: "Northern Lights",
    description: "Slowly evolving sine and triangle blend with aurora-like movement.",
    cutoff: 2000,
    resonance: 2.5,
    spread: 0.9,
    voices: [
      { type: 'sine', freq: 180, volume: 0.4, detune: 25, pan: -0.7, adsr: { attack: 5.0, decay: 3.0, sustain: 0.7, release: 7.0 } },
      { type: 'triangle', freq: 270, volume: 0.35, detune: -30, pan: 0.7, adsr: { attack: 6.0, decay: 3.5, sustain: 0.65, release: 8.0 } },
      { type: 'sine', freq: 400, volume: 0.3, detune: 20, pan: -0.4, adsr: { attack: 7.0, decay: 4.0, sustain: 0.6, release: 9.0 } },
      { type: 'triangle', freq: 600, volume: 0.2, detune: -35, pan: 0.4, adsr: { attack: 8.0, decay: 5.0, sustain: 0.55, release: 10.0 } }
    ]
  },
  {
    name: "Tectonic Plates",
    description: "Very low frequency rumbles at the threshold of hearing.",
    cutoff: 100,
    resonance: 5,
    spread: 0.3,
    voices: [
      { type: 'sine', freq: 20, volume: 0.8, detune: 2, pan: -0.2, adsr: { attack: 4.0, decay: 2.0, sustain: 0.95, release: 5.0 } },
      { type: 'triangle', freq: 30, volume: 0.7, detune: -3, pan: 0.2, adsr: { attack: 4.5, decay: 2.5, sustain: 0.9, release: 5.5 } },
      { type: 'sine', freq: 40, volume: 0.6, detune: 1, pan: -0.3, adsr: { attack: 5.0, decay: 3.0, sustain: 0.85, release: 6.0 } },
      { type: 'triangle', freq: 55, volume: 0.5, detune: -2, pan: 0.3, adsr: { attack: 5.5, decay: 3.5, sustain: 0.8, release: 6.5 } }
    ]
  },
  {
    // Showcase for PLAN 6: the volume LFO as a tremolo on the drone's bus, in percent.
    // At 70 % the drone swings between 30 % and 100 % of its level and never above it;
    // the same slider used to swing each voice's gain by up to ±1000.
    name: "Tremolo Choir",
    description: "A warm chord pulsing at 4 Hz, 70 % deep, never over its level.",
    cutoff: 1800,
    resonance: 2,
    spread: 0.2,
    lfo: { freq: 4, amount: 0.7, target: 'volume' as const },
    saturation: 0.05,
    voices: [
      { type: 'triangle', freq: 130.81, volume: 0.5, detune: -3, pan: -0.4, adsr: { attack: 1.0, decay: 0.5, sustain: 0.8, release: 2.0 } },
      { type: 'sine', freq: 196.0, volume: 0.4, detune: 3, pan: 0.4, adsr: { attack: 1.0, decay: 0.5, sustain: 0.8, release: 2.0 } },
      { type: 'sine', freq: 329.63, volume: 0.3, detune: -2, pan: -0.2, adsr: { attack: 1.0, decay: 0.5, sustain: 0.8, release: 2.0 } },
      { type: 'triangle', freq: 493.88, volume: 0.2, detune: 2, pan: 0.2, adsr: { attack: 1.0, decay: 0.5, sustain: 0.8, release: 2.0 } }
    ]
  }
];

// The menu's list: the plain presets, then the Rack's.
export const DRONES: DronePreset[] = [...DRONE_PRESETS, ...RACK_DRONES];
