import { RACK_SEQUENCES } from '../rack/sections';
import type { SequencerPreset } from './types';

export const SEQUENCER_PRESETS: SequencerPreset[] = [
  {
    name: "Minimal Pulse",
    description: "A clean, driving 4/4 rhythm with a simple bassline.",
    bpm: 124,
    voices: [
      { name: 'Kick', type: 'sine', steps: [true, false, false, false, true, false, false, false, true, false, false, false, true, false, false, false], pitch: new Array(16).fill(36), volume: new Array(16).fill(0.8), probability: new Array(16).fill(1.0), duration: new Array(16).fill(0.1), adsr: { attack: 0.01, decay: 0.1, sustain: 0.0, release: 0.1 } },
      { name: 'Bass', type: 'triangle', steps: [false, false, true, false, false, false, true, false, false, false, true, false, false, false, true, false], pitch: [36, 36, 39, 36, 36, 36, 41, 36, 36, 36, 39, 36, 36, 36, 43, 36], volume: new Array(16).fill(0.6), probability: new Array(16).fill(0.9), duration: new Array(16).fill(0.2), adsr: { attack: 0.05, decay: 0.2, sustain: 0.3, release: 0.2 } },
      { name: 'Hats', type: 'auto', steps: [false, true, false, true, false, true, false, true, false, true, false, true, false, true, false, true], pitch: new Array(16).fill(72), volume: new Array(16).fill(0.3), probability: new Array(16).fill(0.7), duration: new Array(16).fill(0.05), adsr: { attack: 0.001, decay: 0.02, sustain: 0.0, release: 0.02 } },
      { name: 'Lead', type: 'sine', steps: [false, false, false, false, false, false, false, false, true, false, true, false, false, true, false, false], pitch: [60, 63, 65, 67, 70, 72, 75, 77, 60, 63, 65, 67, 70, 72, 75, 77], volume: new Array(16).fill(0.4), probability: new Array(16).fill(0.6), duration: new Array(16).fill(0.4), adsr: { attack: 0.1, decay: 0.3, sustain: 0.5, release: 0.4 } }
    ]
  },
  {
    name: "Dreamy Arp",
    description: "Soft, cascading melodies with long release times.",
    bpm: 90,
    voices: [
      { name: 'Low', type: 'sine', steps: [true, false, false, false, false, false, false, false, true, false, false, false, false, false, false, false], pitch: new Array(16).fill(48), volume: new Array(16).fill(0.5), probability: new Array(16).fill(1.0), duration: new Array(16).fill(0.8), adsr: { attack: 0.5, decay: 0.5, sustain: 0.5, release: 1.0 } },
      { name: 'Mid', type: 'sine', steps: [true, false, true, false, true, false, true, false, true, false, true, false, true, false, true, false], pitch: [60, 64, 67, 72, 60, 64, 67, 72, 60, 64, 67, 72, 60, 64, 67, 72], volume: new Array(16).fill(0.3), probability: new Array(16).fill(0.8), duration: new Array(16).fill(0.4), adsr: { attack: 0.2, decay: 0.4, sustain: 0.6, release: 0.8 } },
      { name: 'High', type: 'sine', steps: [false, true, false, true, false, true, false, true, false, true, false, true, false, true, false, true], pitch: [72, 76, 79, 84, 72, 76, 79, 84, 72, 76, 79, 84, 72, 76, 79, 84], volume: new Array(16).fill(0.2), probability: new Array(16).fill(0.6), duration: new Array(16).fill(0.3), adsr: { attack: 0.1, decay: 0.3, sustain: 0.5, release: 1.2 } },
      { name: 'Perc', type: 'auto', steps: [false, false, false, false, true, false, false, false, false, false, false, false, true, false, false, false], pitch: new Array(16).fill(36), volume: new Array(16).fill(0.2), probability: new Array(16).fill(0.4), duration: new Array(16).fill(0.1), adsr: { attack: 0.05, decay: 0.2, sustain: 0.1, release: 0.5 } }
    ]
  },
  {
    name: "Glitch Hop",
    description: "Complex, syncopated rhythms with varying probabilities.",
    bpm: 110,
    voices: [
      { name: 'Kick', type: 'sine', steps: [true, false, false, true, false, false, true, false, false, true, false, false, true, false, false, false], pitch: new Array(16).fill(36), volume: new Array(16).fill(0.7), probability: new Array(16).fill(1.0), duration: new Array(16).fill(0.1), adsr: { attack: 0.01, decay: 0.1, sustain: 0.0, release: 0.1 } },
      { name: 'Snare', type: 'auto', steps: [false, false, false, false, true, false, false, false, false, false, false, false, true, false, false, false], pitch: new Array(16).fill(48), volume: new Array(16).fill(0.6), probability: new Array(16).fill(0.9), duration: new Array(16).fill(0.05), adsr: { attack: 0.001, decay: 0.05, sustain: 0.0, release: 0.05 } },
      { name: 'Glitch', type: 'square', steps: [true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true], pitch: [48, 52, 55, 60, 64, 67, 72, 76, 48, 52, 55, 60, 64, 67, 72, 76], volume: new Array(16).fill(0.3), probability: [0.2, 0.4, 0.1, 0.5, 0.3, 0.6, 0.2, 0.4, 0.1, 0.5, 0.3, 0.6, 0.2, 0.4, 0.1, 0.5], duration: new Array(16).fill(0.05), adsr: { attack: 0.001, decay: 0.02, sustain: 0.1, release: 0.02 } },
      { name: 'Lead', type: 'sawtooth', steps: [false, true, false, false, true, false, true, true, false, false, true, false, false, true, false, true], pitch: [60, 62, 64, 65, 67, 69, 71, 72, 60, 62, 64, 65, 67, 69, 71, 72], volume: new Array(16).fill(0.4), probability: new Array(16).fill(0.7), duration: new Array(16).fill(0.2), adsr: { attack: 0.05, decay: 0.1, sustain: 0.4, release: 0.2 } }
    ]
  },
  {
    name: "Solar Winds",
    description: "Bright, shimmering textures that evolve over time.",
    bpm: 75,
    voices: [
      { name: 'Drone', type: 'sine', steps: [true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true], pitch: new Array(16).fill(60), volume: new Array(16).fill(0.2), probability: new Array(16).fill(1.0), duration: new Array(16).fill(1.0), adsr: { attack: 1.0, decay: 1.0, sustain: 1.0, release: 2.0 } },
      { name: 'Sparkle', type: 'sine', steps: [true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true], pitch: [72, 79, 84, 91, 96, 103, 108, 115, 72, 79, 84, 91, 96, 103, 108, 115], volume: new Array(16).fill(0.15), probability: new Array(16).fill(0.5), duration: new Array(16).fill(0.5), adsr: { attack: 0.5, decay: 0.5, sustain: 0.5, release: 1.5 } },
      { name: 'Bass', type: 'sine', steps: [true, false, false, false, true, false, false, false, true, false, false, false, true, false, false, false], pitch: new Array(16).fill(36), volume: new Array(16).fill(0.4), probability: new Array(16).fill(0.9), duration: new Array(16).fill(0.8), adsr: { attack: 0.2, decay: 0.4, sustain: 0.6, release: 0.8 } },
      { name: 'Effect', type: 'auto', steps: [false, false, true, false, false, false, true, false, false, false, true, false, false, false, true, false], pitch: new Array(16).fill(60), volume: new Array(16).fill(0.1), probability: new Array(16).fill(0.3), duration: new Array(16).fill(0.2), adsr: { attack: 0.1, decay: 0.8, sustain: 0.1, release: 0.8 } }
    ]
  },
  {
    name: "Acid Rain",
    description: "Squelchy, resonant basslines with high-energy percussion.",
    bpm: 132,
    voices: [
      { name: 'Kick', type: 'sine', steps: [true, false, false, false, true, false, false, false, true, false, false, false, true, false, false, false], pitch: [36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36], volume: new Array(16).fill(0.9), probability: new Array(16).fill(1.0), duration: new Array(16).fill(0.1), adsr: { attack: 0.005, decay: 0.15, sustain: 0.0, release: 0.1 } },
      { name: '303', type: 'sawtooth', steps: [true, true, false, true, true, false, true, true, false, true, true, false, true, true, false, true], pitch: [36, 48, 36, 39, 48, 36, 41, 48, 36, 43, 48, 36, 39, 48, 36, 41], volume: new Array(16).fill(0.6), probability: new Array(16).fill(1.0), duration: new Array(16).fill(0.2), adsr: { attack: 0.01, decay: 0.2, sustain: 0.2, release: 0.1 } },
      { name: 'Hats', type: 'auto', steps: [false, false, true, false, false, false, true, false, false, false, true, false, false, false, true, false], pitch: new Array(16).fill(72), volume: new Array(16).fill(0.4), probability: new Array(16).fill(0.8), duration: new Array(16).fill(0.05), adsr: { attack: 0.001, decay: 0.05, sustain: 0.0, release: 0.05 } },
      { name: 'Lead', type: 'square', steps: [false, false, false, false, true, true, true, true, false, false, false, false, true, true, true, true], pitch: [60, 63, 65, 67, 72, 75, 77, 84, 60, 63, 65, 67, 72, 75, 77, 84], volume: new Array(16).fill(0.3), probability: new Array(16).fill(0.7), duration: new Array(16).fill(0.1), adsr: { attack: 0.05, decay: 0.1, sustain: 0.3, release: 0.2 } }
    ]
  },
  {
    name: "Cyber Jazz",
    description: "Complex chords and syncopated rhythms with a futuristic feel.",
    bpm: 105,
    voices: [
      { name: 'Kick', type: 'sine', steps: [true, false, false, true, false, false, true, false, false, true, false, false, true, false, false, false], pitch: [36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36], volume: new Array(16).fill(0.7), probability: new Array(16).fill(1.0), duration: new Array(16).fill(0.1), adsr: { attack: 0.01, decay: 0.1, sustain: 0.0, release: 0.1 } },
      { name: 'Keys', type: 'sine', steps: [true, false, false, false, true, false, false, false, true, false, false, false, true, false, false, false], pitch: [60, 64, 67, 71, 60, 64, 67, 71, 60, 64, 67, 71, 60, 64, 67, 71], volume: new Array(16).fill(0.4), probability: new Array(16).fill(0.9), duration: new Array(16).fill(0.6), adsr: { attack: 0.2, decay: 0.4, sustain: 0.6, release: 0.8 } },
      { name: 'Bass', type: 'sine', steps: [false, true, false, false, false, true, false, false, false, true, false, false, false, true, false, false], pitch: [36, 41, 43, 48, 36, 41, 43, 48, 36, 41, 43, 48, 36, 41, 43, 48], volume: new Array(16).fill(0.5), probability: new Array(16).fill(0.8), duration: new Array(16).fill(0.3), adsr: { attack: 0.1, decay: 0.2, sustain: 0.4, release: 0.3 } },
      { name: 'Hats', type: 'auto', steps: [true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true], pitch: new Array(16).fill(72), volume: [0.1, 0.2, 0.1, 0.3, 0.1, 0.2, 0.1, 0.3, 0.1, 0.2, 0.1, 0.3, 0.1, 0.2, 0.1, 0.3], probability: new Array(16).fill(0.9), duration: new Array(16).fill(0.02), adsr: { attack: 0.001, decay: 0.01, sustain: 0.0, release: 0.01 } }
    ]
  },
  {
    name: "Ambient Drift",
    description: "Slow, evolving melodic textures.",
    bpm: 60,
    voices: [
      { name: "Pad 1", type: "sine", steps: [true, false, false, false, true, false, false, false, true, false, false, false, true, false, false, false], pitch: [48, 52, 55, 60, 48, 52, 55, 60, 48, 52, 55, 60, 48, 52, 55, 60], volume: new Array(16).fill(0.5), probability: new Array(16).fill(1.0), duration: new Array(16).fill(1.0), adsr: { attack: 2.0, decay: 1.0, sustain: 0.8, release: 3.0 } },
      { name: "Pad 2", type: "sine", steps: [false, false, true, false, false, false, true, false, false, false, true, false, false, false, true, false], pitch: [60, 64, 67, 72, 60, 64, 67, 72, 60, 64, 67, 72, 60, 64, 67, 72], volume: new Array(16).fill(0.4), probability: new Array(16).fill(0.8), duration: new Array(16).fill(1.0), adsr: { attack: 2.5, decay: 1.5, sustain: 0.7, release: 3.5 } },
      { name: "Pluck", type: "triangle", steps: [false, true, false, true, false, true, false, true, false, true, false, true, false, true, false, true], pitch: [72, 76, 79, 84, 72, 76, 79, 84, 72, 76, 79, 84, 72, 76, 79, 84], volume: new Array(16).fill(0.2), probability: new Array(16).fill(0.6), duration: new Array(16).fill(0.3), adsr: { attack: 0.01, decay: 0.3, sustain: 0.1, release: 0.5 } },
      { name: "Bass", type: "sine", steps: [true, false, false, false, false, false, false, false, true, false, false, false, false, false, false, false], pitch: [36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36], volume: new Array(16).fill(0.6), probability: new Array(16).fill(1.0), duration: new Array(16).fill(1.0), adsr: { attack: 0.5, decay: 0.5, sustain: 0.5, release: 1.0 } }
    ]
  },
  {
    name: "Techno Pulse",
    description: "Driving 4/4 beat with industrial accents.",
    bpm: 128,
    voices: [
      { name: "Kick", type: "sine", steps: [true, false, false, false, true, false, false, false, true, false, false, false, true, false, false, false], pitch: new Array(16).fill(36), volume: new Array(16).fill(0.9), probability: new Array(16).fill(1.0), duration: new Array(16).fill(0.1), adsr: { attack: 0.01, decay: 0.1, sustain: 0, release: 0.1 } },
      { name: "Clap", type: "auto", steps: [false, false, false, false, true, false, false, false, false, false, false, false, true, false, false, false], pitch: new Array(16).fill(60), volume: new Array(16).fill(0.7), probability: new Array(16).fill(0.8), duration: new Array(16).fill(0.05), adsr: { attack: 0.01, decay: 0.05, sustain: 0, release: 0.05 } },
      { name: "Hat", type: "auto", steps: [false, false, true, false, false, false, true, false, false, false, true, false, false, false, true, false], pitch: new Array(16).fill(84), volume: new Array(16).fill(0.5), probability: new Array(16).fill(0.9), duration: new Array(16).fill(0.02), adsr: { attack: 0.01, decay: 0.02, sustain: 0, release: 0.02 } },
      { name: "Synth", type: "sawtooth", steps: [true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true], pitch: [36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36].map(p => p + (Math.random() > 0.5 ? 12 : 0)), volume: new Array(16).fill(0.3), probability: new Array(16).fill(0.7), duration: new Array(16).fill(0.1), adsr: { attack: 0.01, decay: 0.05, sustain: 0.2, release: 0.1 } }
    ]
  },
  {
    name: "Gentle Cascade",
    description: "Soft descending arpeggios over a warm bass heartbeat.",
    bpm: 85,
    voices: [
      { name: "Bass", type: "sine", steps: [true, false, false, false, false, false, false, false, true, false, false, false, false, false, false, false], pitch: new Array(16).fill(40), volume: new Array(16).fill(0.5), probability: new Array(16).fill(1.0), duration: new Array(16).fill(0.6), adsr: { attack: 0.08, decay: 0.4, sustain: 0.3, release: 0.5 } },
      { name: "Arp", type: "sine", steps: [true, false, true, false, true, false, true, false, true, false, true, false, true, false, true, false], pitch: [72, 72, 69, 69, 67, 67, 64, 64, 72, 72, 69, 69, 67, 67, 64, 64], volume: [0.4, 0.3, 0.35, 0.3, 0.35, 0.3, 0.3, 0.25, 0.4, 0.3, 0.35, 0.3, 0.35, 0.3, 0.3, 0.25], probability: new Array(16).fill(0.85), duration: new Array(16).fill(0.35), adsr: { attack: 0.05, decay: 0.25, sustain: 0.2, release: 0.4 } },
      { name: "Chime", type: "triangle", steps: [false, false, false, true, false, false, false, false, false, false, false, true, false, false, false, false], pitch: [84, 84, 84, 84, 84, 84, 84, 84, 88, 88, 88, 88, 88, 88, 88, 88], volume: new Array(16).fill(0.2), probability: new Array(16).fill(0.6), duration: new Array(16).fill(0.5), adsr: { attack: 0.01, decay: 0.4, sustain: 0.1, release: 0.6 } },
      { name: "Pad", type: "sine", steps: [true, false, false, false, false, false, false, false, false, false, false, false, false, false, false, false], pitch: [60, 60, 60, 60, 60, 60, 60, 60, 64, 64, 64, 64, 64, 64, 64, 64], volume: new Array(16).fill(0.25), probability: new Array(16).fill(1.0), duration: new Array(16).fill(2.0), adsr: { attack: 1.0, decay: 0.8, sustain: 0.6, release: 1.5 } }
    ]
  },
  {
    name: "Crystalline Arp",
    description: "Sparkling ascending patterns like light through a prism.",
    bpm: 100,
    voices: [
      { name: "Bass", type: "triangle", steps: [true, false, false, false, false, false, false, false, true, false, false, false, false, false, false, false], pitch: new Array(16).fill(43), volume: new Array(16).fill(0.4), probability: new Array(16).fill(1.0), duration: new Array(16).fill(0.5), adsr: { attack: 0.05, decay: 0.3, sustain: 0.3, release: 0.4 } },
      { name: "Crystal 1", type: "sine", steps: [true, false, false, true, false, false, true, false, false, true, false, false, true, false, false, true], pitch: [60, 60, 60, 64, 64, 64, 67, 67, 67, 72, 72, 72, 76, 76, 76, 79], volume: [0.35, 0.3, 0.3, 0.35, 0.3, 0.3, 0.35, 0.3, 0.3, 0.35, 0.3, 0.3, 0.35, 0.3, 0.3, 0.35], probability: new Array(16).fill(0.9), duration: new Array(16).fill(0.3), adsr: { attack: 0.01, decay: 0.2, sustain: 0.15, release: 0.4 } },
      { name: "Crystal 2", type: "sine", steps: [false, false, true, false, false, true, false, false, true, false, false, true, false, false, true, false], pitch: [67, 67, 72, 72, 76, 76, 79, 79, 84, 84, 79, 79, 76, 76, 72, 72], volume: new Array(16).fill(0.25), probability: new Array(16).fill(0.7), duration: new Array(16).fill(0.25), adsr: { attack: 0.01, decay: 0.15, sustain: 0.1, release: 0.35 } },
      { name: "Shimmer", type: "sine", steps: [false, true, false, false, false, true, false, false, false, true, false, false, false, true, false, false], pitch: new Array(16).fill(96), volume: new Array(16).fill(0.1), probability: new Array(16).fill(0.5), duration: new Array(16).fill(0.15), adsr: { attack: 0.005, decay: 0.1, sustain: 0.0, release: 0.2 } }
    ]
  },
  {
    name: "Twilight Waltz",
    description: "A dreamy 3/4 feel with gentle melodic motion.",
    bpm: 92,
    voices: [
      { name: "Bass", type: "sine", steps: [true, false, false, false, false, false, true, false, false, false, false, false, true, false, false, false], pitch: [41, 41, 41, 41, 41, 41, 45, 45, 45, 45, 45, 45, 43, 43, 43, 43], volume: new Array(16).fill(0.45), probability: new Array(16).fill(1.0), duration: new Array(16).fill(0.5), adsr: { attack: 0.06, decay: 0.3, sustain: 0.3, release: 0.4 } },
      { name: "Melody", type: "triangle", steps: [false, false, true, false, false, true, false, false, true, false, false, true, false, false, true, false], pitch: [65, 65, 69, 69, 69, 72, 72, 72, 74, 74, 74, 72, 72, 72, 69, 69], volume: [0.35, 0.35, 0.4, 0.35, 0.35, 0.38, 0.35, 0.35, 0.4, 0.35, 0.35, 0.38, 0.35, 0.35, 0.38, 0.35], probability: new Array(16).fill(0.85), duration: new Array(16).fill(0.4), adsr: { attack: 0.04, decay: 0.25, sustain: 0.25, release: 0.5 } },
      { name: "Harmony", type: "sine", steps: [true, false, false, false, false, false, true, false, false, false, false, false, true, false, false, false], pitch: [60, 60, 60, 60, 60, 60, 64, 64, 64, 64, 64, 64, 62, 62, 62, 62], volume: new Array(16).fill(0.2), probability: new Array(16).fill(0.9), duration: new Array(16).fill(1.2), adsr: { attack: 0.5, decay: 0.5, sustain: 0.4, release: 0.8 } },
      { name: "Bell", type: "sine", steps: [false, false, false, false, false, false, false, false, false, false, false, false, false, false, false, true], pitch: new Array(16).fill(84), volume: new Array(16).fill(0.15), probability: new Array(16).fill(0.4), duration: new Array(16).fill(0.3), adsr: { attack: 0.005, decay: 0.3, sustain: 0.05, release: 0.5 } }
    ]
  },
  {
    name: "Peaceful Meadow",
    description: "Birdsong-inspired patterns over a warm harmonic bed.",
    bpm: 76,
    voices: [
      { name: "Ground", type: "sine", steps: [true, false, false, false, false, false, false, false, true, false, false, false, false, false, false, false], pitch: new Array(16).fill(48), volume: new Array(16).fill(0.4), probability: new Array(16).fill(1.0), duration: new Array(16).fill(1.5), adsr: { attack: 0.3, decay: 0.6, sustain: 0.5, release: 1.0 } },
      { name: "Harmony", type: "sine", steps: [false, false, false, false, true, false, false, false, false, false, false, false, true, false, false, false], pitch: [55, 55, 55, 55, 55, 55, 55, 55, 57, 57, 57, 57, 57, 57, 57, 57], volume: new Array(16).fill(0.3), probability: new Array(16).fill(0.9), duration: new Array(16).fill(1.0), adsr: { attack: 0.2, decay: 0.5, sustain: 0.4, release: 0.8 } },
      { name: "Bird 1", type: "sine", steps: [false, true, false, false, false, false, true, false, false, false, true, false, false, false, false, true], pitch: [84, 88, 84, 84, 84, 84, 91, 84, 84, 84, 86, 84, 84, 84, 84, 89], volume: [0.15, 0.2, 0.15, 0.15, 0.15, 0.15, 0.18, 0.15, 0.15, 0.15, 0.17, 0.15, 0.15, 0.15, 0.15, 0.2], probability: new Array(16).fill(0.5), duration: new Array(16).fill(0.12), adsr: { attack: 0.005, decay: 0.08, sustain: 0.0, release: 0.15 } },
      { name: "Bird 2", type: "triangle", steps: [false, false, false, true, false, false, false, false, false, true, false, false, false, false, true, false], pitch: [79, 79, 79, 81, 79, 79, 79, 79, 79, 83, 79, 79, 79, 79, 84, 79], volume: new Array(16).fill(0.12), probability: new Array(16).fill(0.4), duration: new Array(16).fill(0.1), adsr: { attack: 0.005, decay: 0.06, sustain: 0.0, release: 0.12 } }
    ]
  },
  {
    name: "Music Box",
    description: "Delicate plucked notes reminiscent of a vintage music box.",
    bpm: 108,
    voices: [
      { name: "Melody", type: "sine", steps: [true, false, true, false, true, false, false, true, false, true, false, true, false, false, true, false], pitch: [72, 72, 76, 76, 79, 79, 79, 84, 84, 81, 81, 79, 79, 79, 76, 76], volume: [0.4, 0.35, 0.38, 0.35, 0.4, 0.35, 0.35, 0.42, 0.38, 0.38, 0.35, 0.4, 0.35, 0.35, 0.38, 0.35], probability: new Array(16).fill(0.9), duration: new Array(16).fill(0.2), adsr: { attack: 0.005, decay: 0.2, sustain: 0.05, release: 0.4 } },
      { name: "Counter", type: "sine", steps: [false, true, false, false, false, true, false, false, false, false, true, false, false, true, false, false], pitch: [67, 64, 67, 67, 67, 69, 67, 67, 67, 67, 72, 67, 67, 69, 67, 67], volume: new Array(16).fill(0.25), probability: new Array(16).fill(0.7), duration: new Array(16).fill(0.18), adsr: { attack: 0.005, decay: 0.15, sustain: 0.05, release: 0.3 } },
      { name: "Bass", type: "triangle", steps: [true, false, false, false, false, false, false, false, true, false, false, false, false, false, false, false], pitch: [48, 48, 48, 48, 48, 48, 48, 48, 52, 52, 52, 52, 52, 52, 52, 52], volume: new Array(16).fill(0.3), probability: new Array(16).fill(1.0), duration: new Array(16).fill(0.4), adsr: { attack: 0.03, decay: 0.25, sustain: 0.2, release: 0.3 } },
      { name: "Sparkle", type: "sine", steps: [false, false, false, false, false, false, true, false, false, false, false, false, false, false, true, false], pitch: new Array(16).fill(96), volume: new Array(16).fill(0.08), probability: new Array(16).fill(0.45), duration: new Array(16).fill(0.08), adsr: { attack: 0.002, decay: 0.06, sustain: 0.0, release: 0.15 } }
    ]
  },
  {
    name: "Starlight Drift",
    description: "Slow, evolving tones that shimmer like distant stars.",
    bpm: 65,
    voices: [
      { name: "Deep", type: "sine", steps: [true, false, false, false, false, false, false, false, false, false, false, false, false, false, false, false], pitch: new Array(16).fill(36), volume: new Array(16).fill(0.45), probability: new Array(16).fill(1.0), duration: new Array(16).fill(3.0), adsr: { attack: 1.5, decay: 1.0, sustain: 0.6, release: 2.0 } },
      { name: "Tone 1", type: "sine", steps: [false, false, false, false, true, false, false, false, false, false, false, false, true, false, false, false], pitch: [55, 55, 55, 55, 55, 55, 55, 55, 57, 57, 57, 57, 57, 57, 57, 57], volume: new Array(16).fill(0.3), probability: new Array(16).fill(0.8), duration: new Array(16).fill(2.0), adsr: { attack: 1.0, decay: 0.8, sustain: 0.5, release: 1.5 } },
      { name: "Tone 2", type: "triangle", steps: [false, false, false, false, false, false, false, false, true, false, false, false, false, false, false, false], pitch: [67, 67, 67, 67, 67, 67, 67, 67, 69, 69, 69, 69, 69, 69, 69, 69], volume: new Array(16).fill(0.2), probability: new Array(16).fill(0.6), duration: new Array(16).fill(1.5), adsr: { attack: 0.8, decay: 0.6, sustain: 0.4, release: 1.2 } },
      { name: "Star", type: "sine", steps: [false, false, true, false, false, false, false, true, false, false, false, true, false, false, true, false], pitch: [84, 84, 88, 84, 84, 84, 84, 91, 84, 84, 84, 86, 84, 84, 93, 84], volume: new Array(16).fill(0.1), probability: new Array(16).fill(0.35), duration: new Array(16).fill(0.2), adsr: { attack: 0.01, decay: 0.15, sustain: 0.0, release: 0.3 } }
    ]
  }
];

// The menu's list: the plain presets, then the Rack's.
export const SEQUENCES: SequencerPreset[] = [...SEQUENCER_PRESETS, ...RACK_SEQUENCES];
