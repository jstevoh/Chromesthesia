import { Activity, BookOpen, Circle, Clock, Cloud, Cpu, Droplets, Eye, Layers, Music, Sparkles, Target, Waves, Wind, Zap } from 'lucide-react';
import { FIRST_LIGHT } from '../firstRun/firstLight';
import { RACK_PATCHES } from '../rack/patches';

// The scanner's patches: the image to sound settings, effects and envelope of each.
export const PATCHES = [
  {
    name: "Ethereal Clouds",
    description: "Lush, evolving ambient textures using circular scanning and deep space reverb.",
    icon: Sparkles,
    settings: {
      baseFreq: 220,
      freqRange: 440,
      freqMod: 100,
      ampMod: 0.8,
      cutoffMod: 2000,
      qMod: 5,
      scanSpeed: 0.5,
      scanScale: 1.5,
      scanCenterX: 0.5,
      scanCenterY: 0.5,
      formulaX: "w/2 + Math.cos(t + i*0.2) * (h/3)",
      formulaY: "h/2 + Math.sin(t + i*0.2) * (h/3)",
      activePreset: 2,
      enabledVoices: [true, true, true, true, false, false, false, false, true, true, true, true, false, false, false, false],
      isSequencerEnabled: false,
      bpm: 60,
      scaleName: 'Pentatonic Major' as const,
      rootNoteIndex: 0,
      isEvolving: true,
      mutationAmount: 0.05,
      sequenceLength: 32,
      quantizeAmount: 1.0,
      characterEffect: 'sweeten' as const,
      movementEffect: 'vibrato' as const,
      diffusionEffect: 'space' as const,
      textureEffect: 'filter' as const,
      characterParams: { compression: 0.6, warmth: 0.5, bass: 0.7 },
      movementParams: { rate: 0.2, depth: 0.4 },
      diffusionParams: { size: 0.85, decay: 0.9, brightness: 0.6, mix: 0.8, predelay: 0.4 },
      textureParams: { cutoff: 0.35, resonance: 0.2, mode: 0.0 },
      adsr: { attack: 0.8, decay: 0.4, sustain: 0.7, release: 1.5 }
    },
    droneSettings: {
      isDroneEnabled: true,
      isDroneSequencerEnabled: true,
      droneMasterVolume: 0.4,
      droneFilterCutoff: 800,
      droneFilterResonance: 2,
      droneVoices: [
        { type: 'sine', freq: 55, volume: 0.6, detune: 2, pan: -0.4, adsr: { attack: 1.0, decay: 0.5, sustain: 0.8, release: 2.0 } },
        { type: 'sine', freq: 110, volume: 0.4, detune: -2, pan: 0.4, adsr: { attack: 1.5, decay: 0.8, sustain: 0.7, release: 2.5 } },
        { type: 'sine', freq: 164.81, volume: 0.3, detune: 0, pan: -0.2, adsr: { attack: 2.0, decay: 1.0, sustain: 0.6, release: 3.0 } },
        { type: 'sine', freq: 220, volume: 0.2, detune: 4, pan: 0.2, adsr: { attack: 2.5, decay: 1.2, sustain: 0.5, release: 3.5 } }
      ],
      droneSequencerBpm: 60,
      droneSequencerLinkToMatrix: true,
      droneSequencerVoices: [
        { name: 'Sub', type: 'sine', steps: [true, false, false, false, true, false, false, false, true, false, false, false, true, false, false, false], pitch: [36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36], volume: [0.8, 0.5, 0.5, 0.5, 0.8, 0.5, 0.5, 0.5, 0.8, 0.5, 0.5, 0.5, 0.8, 0.5, 0.5, 0.5], adsr: { attack: 0.1, decay: 0.2, sustain: 0.5, release: 0.5 } },
        { name: 'Bass', type: 'sine', steps: [false, false, true, false, false, false, true, false, false, false, true, false, false, false, true, false], pitch: [48, 48, 48, 48, 48, 48, 48, 48, 48, 48, 48, 48, 48, 48, 48, 48], volume: [0.5, 0.5, 0.6, 0.5, 0.5, 0.5, 0.6, 0.5, 0.5, 0.5, 0.6, 0.5, 0.5, 0.5, 0.6, 0.5], adsr: { attack: 0.05, decay: 0.1, sustain: 0.3, release: 0.2 } },
        { name: 'Pad', type: 'sine', steps: [true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true], pitch: [60, 60, 60, 60, 60, 60, 60, 60, 60, 60, 60, 60, 60, 60, 60, 60], volume: [0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2], adsr: { attack: 0.5, decay: 0.5, sustain: 1.0, release: 1.0 } },
        { name: 'Perc', type: 'auto', steps: [false, false, false, false, false, false, false, false, false, false, false, false, false, false, false, false], pitch: [36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36], volume: [0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5], adsr: { attack: 0.01, decay: 0.05, sustain: 0.1, release: 0.1 } }
      ]
    }
  },
  {
    name: "Neon Pulse",
    description: "Driving rhythmic sequence with aggressive drive and synchronized delays.",
    icon: Zap,
    settings: {
      baseFreq: 110,
      freqRange: 220,
      freqMod: 300,
      ampMod: 0.8,
      cutoffMod: 5000,
      qMod: 6,
      scanSpeed: 2.0,
      scanScale: 0.8,
      scanCenterX: 0.5,
      scanCenterY: 0.5,
      formulaX: "(t * 500) % w",
      formulaY: "(i / n) * h",
      activePreset: 0,
      enabledVoices: [true, false, true, false, true, false, true, false, true, false, true, false, true, false, true, false],
      isSequencerEnabled: true,
      bpm: 128,
      scaleName: 'Minor' as const,
      rootNoteIndex: 2,
      isEvolving: false,
      mutationAmount: 0.2,
      sequenceLength: 16,
      quantizeAmount: 1.0,
      characterEffect: 'drive' as const,
      movementEffect: 'tremolo' as const,
      diffusionEffect: 'cascade' as const,
      textureEffect: 'squash' as const,
      characterParams: { drive: 0.3, tone: 0.7, mix: 0.5 },
      movementParams: { rate: 0.5, depth: 0.5 },
      diffusionParams: { time: 0.3, feedback: 0.3, tone: 0.7 },
      textureParams: { threshold: 0.6, ratio: 0.5, attack: 0.01, release: 0.2 },
      adsr: { attack: 0.05, decay: 0.25, sustain: 0.5, release: 0.3 }
    },
    droneSettings: {
      isDroneEnabled: true,
      isDroneSequencerEnabled: true,
      droneMasterVolume: 0.5,
      droneFilterCutoff: 1200,
      droneFilterResonance: 5,
      droneVoices: [
        { type: 'sawtooth', freq: 55, volume: 0.4, detune: 10, pan: -0.5, adsr: { attack: 0.01, decay: 0.1, sustain: 0.5, release: 0.1 } },
        { type: 'sawtooth', freq: 55, volume: 0.4, detune: -10, pan: 0.5, adsr: { attack: 0.01, decay: 0.1, sustain: 0.5, release: 0.1 } },
        { type: 'square', freq: 110, volume: 0.3, detune: 5, pan: -0.2, adsr: { attack: 0.05, decay: 0.2, sustain: 0.4, release: 0.2 } },
        { type: 'square', freq: 110, volume: 0.3, detune: -5, pan: 0.2, adsr: { attack: 0.05, decay: 0.2, sustain: 0.4, release: 0.2 } }
      ],
      droneSequencerBpm: 128,
      droneSequencerLinkToMatrix: true,
      droneSequencerVoices: [
        { name: 'Sub', type: 'sine', steps: [true, false, false, false, true, false, false, false, true, false, false, false, true, false, false, false], pitch: [36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36], volume: [1.0, 0.5, 0.5, 0.5, 1.0, 0.5, 0.5, 0.5, 1.0, 0.5, 0.5, 0.5, 1.0, 0.5, 0.5, 0.5], adsr: { attack: 0.01, decay: 0.1, sustain: 0.2, release: 0.1 } },
        { name: 'Bass', type: 'sawtooth', steps: [false, false, true, false, false, false, true, false, false, false, true, false, false, false, true, false], pitch: [36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36], volume: [0.8, 0.5, 0.8, 0.5, 0.8, 0.5, 0.8, 0.5, 0.8, 0.5, 0.8, 0.5, 0.8, 0.5, 0.8, 0.5], adsr: { attack: 0.01, decay: 0.1, sustain: 0.3, release: 0.1 } },
        { name: 'Lead', type: 'square', steps: [true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true], pitch: [48, 51, 53, 55, 58, 60, 63, 65, 67, 70, 72, 75, 77, 79, 82, 84], volume: [0.4, 0.4, 0.4, 0.4, 0.4, 0.4, 0.4, 0.4, 0.4, 0.4, 0.4, 0.4, 0.4, 0.4, 0.4, 0.4], adsr: { attack: 0.01, decay: 0.05, sustain: 0.2, release: 0.05 } },
        { name: 'Perc', type: 'auto', steps: [true, false, true, false, true, false, true, false, true, false, true, false, true, false, true, false], pitch: [36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36], volume: [0.6, 0.5, 0.6, 0.5, 0.6, 0.5, 0.6, 0.5, 0.6, 0.5, 0.6, 0.5, 0.6, 0.5, 0.6, 0.5], adsr: { attack: 0.001, decay: 0.02, sustain: 0.0, release: 0.02 } }
      ]
    }
  },
  {
    name: "Midnight Synthwave",
    description: "Driving, cinematic 80s-inspired sequence with deep bass and tape-like textures.",
    icon: Music,
    settings: {
      baseFreq: 82.41,
      freqRange: 329.63,
      freqMod: 200,
      ampMod: 0.8,
      cutoffMod: 3500,
      qMod: 6,
      scanSpeed: 1.0,
      scanScale: 1.0,
      scanCenterX: 0.5,
      scanCenterY: 0.5,
      formulaX: "(t * 500) % w",
      formulaY: "(i / n) * h",
      activePreset: 0,
      enabledVoices: [true, false, true, false, true, false, true, false, true, false, true, false, true, false, true, false],
      isSequencerEnabled: true,
      bpm: 115,
      scaleName: 'Minor' as const,
      rootNoteIndex: 4,
      isEvolving: true,
      mutationAmount: 0.1,
      sequenceLength: 32,
      quantizeAmount: 1.0,
      characterEffect: 'drive' as const,
      movementEffect: 'doubler' as const,
      diffusionEffect: 'reels' as const,
      textureEffect: 'cassette' as const,
      characterParams: { drive: 0.2, tone: 0.6, mix: 0.45 },
      movementParams: { delay: 0.3, mix: 0.4, detune: 0.3 },
      diffusionParams: { time: 0.5, feedback: 0.3, wow: 0.3, tone: 0.55 },
      textureParams: { bandwidth: 0.5, noise: 0.15, wow: 0.3 },
      adsr: { attack: 0.1, decay: 0.35, sustain: 0.5, release: 0.5 }
    },
    droneSettings: {
      isDroneEnabled: true,
      isDroneSequencerEnabled: true,
      droneMasterVolume: 0.6,
      droneFilterCutoff: 600,
      droneFilterResonance: 3,
      droneVoices: [
        { type: 'sawtooth', freq: 41.2, volume: 0.7, detune: 5, pan: -0.3, adsr: { attack: 0.1, decay: 0.2, sustain: 0.8, release: 0.5 } },
        { type: 'sawtooth', freq: 82.41, volume: 0.5, detune: -5, pan: 0.3, adsr: { attack: 0.1, decay: 0.2, sustain: 0.8, release: 0.5 } },
        { type: 'triangle', freq: 123.47, volume: 0.4, detune: 0, pan: 0.0, adsr: { attack: 0.2, decay: 0.4, sustain: 0.6, release: 0.8 } },
        { type: 'sine', freq: 164.81, volume: 0.3, detune: 2, pan: 0.5, adsr: { attack: 0.3, decay: 0.5, sustain: 0.5, release: 1.0 } }
      ],
      droneSequencerBpm: 115,
      droneSequencerLinkToMatrix: true,
      droneSequencerVoices: [
        { name: 'Sub', type: 'sine', steps: [true, false, false, false, true, false, false, false, true, false, false, false, true, false, false, false], pitch: [28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28], volume: [0.9, 0.5, 0.5, 0.5, 0.9, 0.5, 0.5, 0.5, 0.9, 0.5, 0.5, 0.5, 0.9, 0.5, 0.5, 0.5], adsr: { attack: 0.05, decay: 0.1, sustain: 0.4, release: 0.2 } },
        { name: 'Bass', type: 'sawtooth', steps: [true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true], pitch: [40, 40, 40, 40, 43, 43, 43, 43, 45, 45, 45, 45, 40, 40, 40, 40], volume: [0.6, 0.5, 0.6, 0.5, 0.6, 0.5, 0.6, 0.5, 0.6, 0.5, 0.6, 0.5, 0.6, 0.5, 0.6, 0.5], adsr: { attack: 0.02, decay: 0.1, sustain: 0.3, release: 0.1 } },
        { name: 'Lead', type: 'triangle', steps: [false, false, false, false, true, true, false, false, true, true, false, false, true, true, false, false], pitch: [64, 64, 64, 64, 67, 67, 67, 67, 69, 69, 69, 69, 64, 64, 64, 64], volume: [0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5], adsr: { attack: 0.1, decay: 0.2, sustain: 0.5, release: 0.3 } },
        { name: 'Perc', type: 'auto', steps: [false, false, true, false, false, false, true, false, false, false, true, false, false, false, true, false], pitch: [36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36], volume: [0.7, 0.5, 0.7, 0.5, 0.7, 0.5, 0.7, 0.5, 0.7, 0.5, 0.7, 0.5, 0.7, 0.5, 0.7, 0.5], adsr: { attack: 0.005, decay: 0.05, sustain: 0.0, release: 0.05 } }
      ]
    }
  },
  {
    name: "Celestial Helix",
    description: "Shimmering, generative melodies following a double helix path with lush space reverb.",
    icon: Sparkles,
    settings: {
      baseFreq: 440,
      freqRange: 880,
      freqMod: 200,
      ampMod: 0.8,
      cutoffMod: 5000,
      qMod: 5,
      scanSpeed: 0.8,
      scanScale: 1.2,
      scanCenterX: 0.5,
      scanCenterY: 0.5,
      formulaX: "w/2 + Math.sin(t * 4 + (i%2)*Math.PI + i*0.2) * (w/4)",
      formulaY: "(t * 200 + i*20) % h",
      activePreset: 6,
      enabledVoices: [true, true, true, true, false, false, false, false, true, true, true, true, false, false, false, false],
      isSequencerEnabled: true,
      bpm: 90,
      scaleName: 'Lydian' as const,
      rootNoteIndex: 0,
      isEvolving: true,
      mutationAmount: 0.15,
      sequenceLength: 32,
      quantizeAmount: 1.0,
      characterEffect: 'sweeten' as const,
      movementEffect: 'vibrato' as const,
      diffusionEffect: 'space' as const,
      textureEffect: 'filter' as const,
      characterParams: { compression: 0.3, warmth: 0.4, bass: 0.2 },
      movementParams: { rate: 0.6, depth: 0.7 },
      diffusionParams: { size: 0.9, decay: 0.85, brightness: 0.7, mix: 0.85, predelay: 0.3 },
      textureParams: { cutoff: 0.25, resonance: 0.15, mode: 0.0 },
      adsr: { attack: 0.4, decay: 0.6, sustain: 0.6, release: 1.2 }
    },
    droneSettings: {
      isDroneEnabled: true,
      isDroneSequencerEnabled: true,
      droneMasterVolume: 0.3,
      droneFilterCutoff: 3000,
      droneFilterResonance: 8,
      droneVoices: [
        { type: 'sine', freq: 440, volume: 0.4, detune: 0, pan: -0.6, adsr: { attack: 2.0, decay: 1.0, sustain: 0.7, release: 2.0 } },
        { type: 'sine', freq: 659.25, volume: 0.3, detune: 5, pan: 0.6, adsr: { attack: 2.5, decay: 1.2, sustain: 0.6, release: 2.5 } },
        { type: 'sine', freq: 880, volume: 0.2, detune: -5, pan: -0.2, adsr: { attack: 3.0, decay: 1.5, sustain: 0.5, release: 3.0 } },
        { type: 'triangle', freq: 220, volume: 0.5, detune: 2, pan: 0.2, adsr: { attack: 1.5, decay: 0.8, sustain: 0.8, release: 1.5 } }
      ],
      droneSequencerBpm: 90,
      droneSequencerLinkToMatrix: true,
      droneSequencerVoices: [
        { name: 'Sub', type: 'sine', steps: [true, false, false, false, true, false, false, false, true, false, false, false, true, false, false, false], pitch: [36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36], volume: [0.6, 0.4, 0.4, 0.4, 0.6, 0.4, 0.4, 0.4, 0.6, 0.4, 0.4, 0.4, 0.6, 0.4, 0.4, 0.4], adsr: { attack: 0.2, decay: 0.3, sustain: 0.5, release: 0.5 } },
        { name: 'Bass', type: 'sine', steps: [false, false, true, false, false, false, true, false, false, false, true, false, false, false, true, false], pitch: [48, 48, 48, 48, 48, 48, 48, 48, 48, 48, 48, 48, 48, 48, 48, 48], volume: [0.4, 0.4, 0.5, 0.4, 0.4, 0.4, 0.5, 0.4, 0.4, 0.4, 0.5, 0.4, 0.4, 0.4, 0.5, 0.4], adsr: { attack: 0.1, decay: 0.2, sustain: 0.4, release: 0.3 } },
        { name: 'Lead', type: 'sine', steps: [true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true], pitch: [72, 76, 79, 84, 88, 91, 96, 100, 103, 108, 112, 115, 120, 124, 127, 132], volume: [0.3, 0.3, 0.3, 0.3, 0.3, 0.3, 0.3, 0.3, 0.3, 0.3, 0.3, 0.3, 0.3, 0.3, 0.3, 0.3], adsr: { attack: 0.8, decay: 0.8, sustain: 1.0, release: 1.0 } },
        { name: 'Perc', type: 'auto', steps: [false, false, false, false, true, false, false, false, false, false, false, false, true, false, false, false], pitch: [36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36], volume: [0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5], adsr: { attack: 0.05, decay: 0.2, sustain: 0.1, release: 0.2 } }
      ]
    }
  },
  {
    name: "Deep Sea Echo",
    description: "Submerged, pressure-heavy textures with long, dark reverberations.",
    icon: Waves,
    settings: {
      baseFreq: 41.2, freqRange: 164.81, freqMod: 50, ampMod: 0.5, cutoffMod: 400, qMod: 2,
      scanSpeed: 0.2, scanScale: 2.0, scanCenterX: 0.5, scanCenterY: 0.5,
      formulaX: "w/2 + Math.cos(t*0.1) * w/4", formulaY: "h/2 + Math.sin(t*0.1) * h/4",
      activePreset: 2, enabledVoices: new Array(16).fill(true), isSequencerEnabled: false, bpm: 40,
      scaleName: 'Minor' as const, rootNoteIndex: 4, isEvolving: true, mutationAmount: 0.02,
      sequenceLength: 32, quantizeAmount: 1.0, characterEffect: 'howl' as const,
      movementEffect: 'vortex' as const, diffusionEffect: 'space' as const, textureEffect: 'filter' as const,
      characterParams: { drive: 0.3, frequency: 0.3, resonance: 0.4 },
      movementParams: { rate: 0.15, depth: 0.3, feedback: 0.35 },
      diffusionParams: { size: 1.0, decay: 0.95, brightness: 0.3, mix: 0.9, predelay: 0.5 },
      textureParams: { cutoff: 0.075, resonance: 0.4, mode: 0.0 },
      adsr: { attack: 2.0, decay: 1.0, sustain: 0.8, release: 4.0 }
    }
  },
  {
    name: "Solar Flare",
    description: "Intense, radiating heat with aggressive harmonic distortion.",
    icon: Zap,
    settings: {
      baseFreq: 110, freqRange: 880, freqMod: 500, ampMod: 1.0, cutoffMod: 8000, qMod: 8,
      scanSpeed: 3.0, scanScale: 0.5, scanCenterX: 0.5, scanCenterY: 0.5,
      formulaX: "w/2 + Math.tan(t) * 10", formulaY: "h/2 + Math.sin(t*10) * h/2",
      activePreset: 0, enabledVoices: [true, false, true, false, true, false, true, false, true, false, true, false, true, false, true, false],
      isSequencerEnabled: true, bpm: 140, scaleName: 'Pentatonic Minor' as const, rootNoteIndex: 9,
      isEvolving: false, mutationAmount: 0.3, sequenceLength: 16, quantizeAmount: 1.0,
      characterEffect: 'drive' as const, movementEffect: 'tremolo' as const, diffusionEffect: 'cascade' as const, textureEffect: 'squash' as const,
      characterParams: { drive: 0.35, tone: 0.7, mix: 0.5 },
      movementParams: { rate: 0.6, depth: 0.5 },
      diffusionParams: { time: 0.2, feedback: 0.25, tone: 0.8 },
      textureParams: { threshold: 0.6, ratio: 0.5, attack: 0.01, release: 0.15 },
      adsr: { attack: 0.08, decay: 0.15, sustain: 0.3, release: 0.2 }
    }
  },
  {
    name: "Crystal Lattice",
    description: "Pure, geometric tones with precise, mathematical reflections.",
    icon: Layers,
    settings: {
      baseFreq: 880, freqRange: 1760, freqMod: 100, ampMod: 0.8, cutoffMod: 10000, qMod: 10,
      scanSpeed: 0.5, scanScale: 1.0, scanCenterX: 0.5, scanCenterY: 0.5,
      formulaX: "((i*w/n) + t*100) % w", formulaY: "((i*h/n) + t*50) % h",
      activePreset: 1, enabledVoices: new Array(16).fill(true), isSequencerEnabled: true, bpm: 120,
      scaleName: 'Major' as const, rootNoteIndex: 0, isEvolving: false, mutationAmount: 0.05,
      sequenceLength: 16, quantizeAmount: 1.0, characterEffect: 'sweeten' as const,
      movementEffect: 'doubler' as const, diffusionEffect: 'echo' as const, textureEffect: 'none' as const,
      characterParams: { compression: 0.4, warmth: 0.2, bass: 0.1 },
      movementParams: { delay: 0.2, mix: 0.3, detune: 0.1 },
      diffusionParams: { time: 0.4, feedback: 0.3, tone: 0.8, modulation: 0.2 },
      textureParams: {},
      adsr: { attack: 0.05, decay: 0.2, sustain: 0.1, release: 0.2 }
    }
  },
  {
    name: "Ghost Machine",
    description: "Haunting, mechanical whispers from a forgotten era.",
    icon: Activity,
    settings: {
      baseFreq: 220, freqRange: 440, freqMod: 150, ampMod: 0.75, cutoffMod: 2000, qMod: 5,
      scanSpeed: 0.4, scanScale: 1.5, scanCenterX: 0.5, scanCenterY: 0.5,
      formulaX: "w/2 + Math.sin(t*0.5) * w/3", formulaY: "h/2 + Math.cos(t*0.7) * h/3",
      activePreset: 4, enabledVoices: [true, true, false, false, true, true, false, false, true, true, false, false, true, true, false, false],
      isSequencerEnabled: true, bpm: 75, scaleName: 'Minor' as const, rootNoteIndex: 2,
      isEvolving: true, mutationAmount: 0.1, sequenceLength: 32, quantizeAmount: 0.5,
      characterEffect: 'sweeten' as const, movementEffect: 'vibrato' as const, diffusionEffect: 'reverse' as const, textureEffect: 'cassette' as const,
      characterParams: { compression: 0.5, warmth: 0.4, bass: 0.3 },
      movementParams: { rate: 0.3, depth: 0.35 },
      diffusionParams: { time: 0.6, mix: 0.6 },
      textureParams: { bandwidth: 0.4, noise: 0.15, wow: 0.3 },
      adsr: { attack: 0.5, decay: 0.5, sustain: 0.3, release: 1.0 }
    }
  },
  {
    name: "Emerald Forest",
    description: "Lush, organic growth patterns with shimmering canopy light.",
    icon: Wind,
    settings: {
      baseFreq: 329.63, freqRange: 659.25, freqMod: 120, ampMod: 0.9, cutoffMod: 3000, qMod: 5,
      scanSpeed: 0.6, scanScale: 1.3, scanCenterX: 0.5, scanCenterY: 0.5,
      formulaX: "w/2 + Math.sin(t + i*0.5) * w/4", formulaY: "h/2 + Math.cos(t*0.8 + i*0.3) * h/4",
      activePreset: 2, enabledVoices: new Array(16).fill(true), isSequencerEnabled: false, bpm: 80,
      scaleName: 'Lydian' as const, rootNoteIndex: 5, isEvolving: true, mutationAmount: 0.08,
      sequenceLength: 32, quantizeAmount: 1.0, characterEffect: 'sweeten' as const,
      movementEffect: 'phaser' as const, diffusionEffect: 'space' as const, textureEffect: 'filter' as const,
      characterParams: { compression: 0.4, warmth: 0.6, bass: 0.5 },
      movementParams: { rate: 0.3, depth: 0.5, feedback: 0.4 },
      diffusionParams: { size: 0.8, decay: 0.85, brightness: 0.55, mix: 0.75, predelay: 0.35 },
      textureParams: { cutoff: 0.4, resonance: 0.25, mode: 0.0 },
      adsr: { attack: 1.0, decay: 0.8, sustain: 0.6, release: 2.0 }
    }
  },
  {
    name: "Crimson Tide",
    description: "Powerful, surging low-end with rhythmic wave-like motion.",
    icon: Waves,
    settings: {
      baseFreq: 55, freqRange: 110, freqMod: 200, ampMod: 0.75, cutoffMod: 1200, qMod: 6,
      scanSpeed: 1.2, scanScale: 0.9, scanCenterX: 0.5, scanCenterY: 0.5,
      formulaX: "(t * 100) % w", formulaY: "h/2 + Math.sin(t*2) * h/3",
      activePreset: 0, enabledVoices: [true, true, true, true, false, false, false, false, true, true, true, true, false, false, false, false],
      isSequencerEnabled: true, bpm: 110, scaleName: 'Phrygian' as const, rootNoteIndex: 0,
      isEvolving: false, mutationAmount: 0.15, sequenceLength: 16, quantizeAmount: 1.0,
      characterEffect: 'drive' as const, movementEffect: 'tremolo' as const, diffusionEffect: 'cascade' as const, textureEffect: 'squash' as const,
      characterParams: { drive: 0.25, tone: 0.5, mix: 0.45 },
      movementParams: { rate: 0.4, depth: 0.5 },
      diffusionParams: { time: 0.35, feedback: 0.25, tone: 0.5 },
      textureParams: { threshold: 0.5, ratio: 0.6, attack: 0.02, release: 0.3 },
      adsr: { attack: 0.1, decay: 0.3, sustain: 0.5, release: 0.4 }
    }
  },
  {
    name: "Stardust Memory",
    description: "Flickering, distant light patterns with cosmic delay trails.",
    icon: Sparkles,
    settings: {
      baseFreq: 1320, freqRange: 2640, freqMod: 50, ampMod: 0.7, cutoffMod: 12000, qMod: 10,
      scanSpeed: 0.3, scanScale: 1.8, scanCenterX: 0.5, scanCenterY: 0.5,
      formulaX: "Math.random() * w", formulaY: "Math.random() * h",
      activePreset: 5, enabledVoices: [true, false, false, true, false, true, true, false, true, false, false, true, false, true, true, false],
      isSequencerEnabled: true, bpm: 60, scaleName: 'Mixolydian' as const, rootNoteIndex: 7,
      isEvolving: true, mutationAmount: 0.2, sequenceLength: 64, quantizeAmount: 0.2,
      characterEffect: 'sweeten' as const, movementEffect: 'vibrato' as const, diffusionEffect: 'collage' as const, textureEffect: 'filter' as const,
      characterParams: { compression: 0.3, warmth: 0.4, bass: 0.2 },
      movementParams: { rate: 0.5, depth: 0.5 },
      diffusionParams: { density: 0.7, spread: 0.8, mix: 0.8 },
      textureParams: { cutoff: 0.175, resonance: 0.15, mode: 0.0 },
      adsr: { attack: 0.08, decay: 0.15, sustain: 0.2, release: 0.6 }
    }
  },
  {
    name: "Binary Sunset",
    description: "Warm, nostalgic digital landscape with evolving horizons.",
    icon: Music,
    settings: {
      baseFreq: 164.81, freqRange: 329.63, freqMod: 180, ampMod: 0.8, cutoffMod: 2500, qMod: 5,
      scanSpeed: 0.7, scanScale: 1.1, scanCenterX: 0.5, scanCenterY: 0.5,
      formulaX: "(t * 50) % w", formulaY: "h/2 + Math.cos(t*0.5) * h/4",
      activePreset: 0, enabledVoices: new Array(16).fill(true), isSequencerEnabled: true, bpm: 95,
      scaleName: 'Major' as const, rootNoteIndex: 4, isEvolving: true, mutationAmount: 0.05,
      sequenceLength: 32, quantizeAmount: 1.0, characterEffect: 'sweeten' as const,
      movementEffect: 'doubler' as const, diffusionEffect: 'reels' as const, textureEffect: 'cassette' as const,
      characterParams: { compression: 0.5, warmth: 0.6, bass: 0.5 },
      movementParams: { delay: 0.3, mix: 0.4, detune: 0.2 },
      diffusionParams: { time: 0.5, feedback: 0.3, wow: 0.25, tone: 0.55 },
      textureParams: { bandwidth: 0.5, noise: 0.12, wow: 0.25 },
      adsr: { attack: 0.5, decay: 0.4, sustain: 0.6, release: 1.0 }
    }
  },
  {
    name: "Arctic Wind",
    description: "Cold, whistling textures with icy, crystalline reflections.",
    icon: Wind,
    settings: {
      baseFreq: 660, freqRange: 1320, freqMod: 300, ampMod: 0.7, cutoffMod: 6000, qMod: 5,
      scanSpeed: 1.5, scanScale: 1.4, scanCenterX: 0.5, scanCenterY: 0.5,
      formulaX: "w/2 + Math.sin(t*2) * w/2", formulaY: "h/2 + Math.cos(t*3) * h/2",
      activePreset: 3, enabledVoices: [true, true, true, true, true, true, true, true, false, false, false, false, false, false, false, false],
      isSequencerEnabled: false, bpm: 120, scaleName: 'Aeolian' as const, rootNoteIndex: 0,
      isEvolving: true, mutationAmount: 0.12, sequenceLength: 32, quantizeAmount: 1.0,
      characterEffect: 'howl' as const, movementEffect: 'vortex' as const, diffusionEffect: 'space' as const, textureEffect: 'filter' as const,
      characterParams: { drive: 0.2, frequency: 0.6, resonance: 0.3 },
      movementParams: { rate: 0.3, depth: 0.4, feedback: 0.3 },
      diffusionParams: { size: 0.9, decay: 0.8, brightness: 0.7, mix: 0.85, predelay: 0.2 },
      textureParams: { cutoff: 0.3, resonance: 0.2, mode: 0.0 },
      adsr: { attack: 1.5, decay: 1.0, sustain: 0.7, release: 3.0 }
    }
  },
  {
    name: "Volcanic Ash",
    description: "Gritty, dark textures with explosive rhythmic bursts.",
    icon: Activity,
    settings: {
      baseFreq: 82.41, freqRange: 164.81, freqMod: 200, ampMod: 0.7, cutoffMod: 1500, qMod: 5,
      scanSpeed: 2.5, scanScale: 0.7, scanCenterX: 0.5, scanCenterY: 0.5,
      formulaX: "Math.random() * 50", formulaY: "(t * 1000) % h",
      activePreset: 0, enabledVoices: [true, false, true, false, true, false, true, false, true, false, true, false, true, false, true, false],
      isSequencerEnabled: true, bpm: 150, scaleName: 'Locrian' as const, rootNoteIndex: 1,
      isEvolving: false, mutationAmount: 0.25, sequenceLength: 16, quantizeAmount: 1.0,
      characterEffect: 'drive' as const, movementEffect: 'tremolo' as const, diffusionEffect: 'cascade' as const, textureEffect: 'filter' as const,
      characterParams: { drive: 0.3, tone: 0.45, mix: 0.5 },
      movementParams: { rate: 0.6, depth: 0.5 },
      diffusionParams: { time: 0.2, feedback: 0.2, tone: 0.4 },
      textureParams: { cutoff: 0.35, resonance: 0.2, mode: 0.0 },
      adsr: { attack: 0.1, decay: 0.2, sustain: 0.3, release: 0.3 }
    }
  },
  {
    name: "Digital Rain",
    description: "Cascading, rhythmic pulses inspired by vertical data streams.",
    icon: Cloud,
    settings: {
      baseFreq: 440, freqRange: 880, freqMod: 250, ampMod: 0.7, cutoffMod: 4500, qMod: 5,
      scanSpeed: 1.8, scanScale: 0.6, scanCenterX: 0.5, scanCenterY: 0.5,
      formulaX: "(i * w / n)", formulaY: "(t * 800 + i * 50) % h",
      activePreset: 0, enabledVoices: [true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true],
      isSequencerEnabled: true, bpm: 135, scaleName: 'Minor' as const, rootNoteIndex: 0,
      isEvolving: false, mutationAmount: 0.1, sequenceLength: 16, quantizeAmount: 1.0,
      characterEffect: 'sweeten' as const, movementEffect: 'tremolo' as const, diffusionEffect: 'echo' as const, textureEffect: 'filter' as const,
      characterParams: { compression: 0.4, warmth: 0.3, bass: 0.4 },
      movementParams: { rate: 0.5, depth: 0.45 },
      diffusionParams: { time: 0.3, feedback: 0.3, tone: 0.6, modulation: 0.3 },
      textureParams: { cutoff: 0.075, resonance: 0.15, mode: 0.0 },
      adsr: { attack: 0.06, decay: 0.15, sustain: 0.3, release: 0.2 }
    }
  },
  {
    name: "Prism Shard",
    description: "Multi-faceted, bright harmonic reflections with rapid shifts.",
    icon: Target,
    settings: {
      baseFreq: 1760, freqRange: 3520, freqMod: 150, ampMod: 0.9, cutoffMod: 15000, qMod: 10,
      scanSpeed: 0.9, scanScale: 0.4, scanCenterX: 0.5, scanCenterY: 0.5,
      formulaX: "w/2 + Math.sin(t*5 + i) * w/3", formulaY: "h/2 + Math.cos(t*4 + i) * h/3",
      activePreset: 6, enabledVoices: [true, false, true, false, true, false, true, false, true, false, true, false, true, false, true, false],
      isSequencerEnabled: true, bpm: 160, scaleName: 'Major' as const, rootNoteIndex: 0,
      isEvolving: true, mutationAmount: 0.15, sequenceLength: 32, quantizeAmount: 1.0,
      characterEffect: 'none' as const, movementEffect: 'vibrato' as const, diffusionEffect: 'collage' as const, textureEffect: 'none' as const,
      characterParams: {},
      movementParams: { rate: 0.7, depth: 0.8 },
      diffusionParams: { density: 0.5, spread: 0.6, mix: 0.7 },
      textureParams: {},
      adsr: { attack: 0.02, decay: 0.1, sustain: 0.1, release: 0.2 }
    }
  },
  {
    name: "Gravity Well",
    description: "Dense, collapsing low-end that pulls surrounding frequencies in.",
    icon: Circle,
    settings: {
      baseFreq: 30.87, freqRange: 123.47, freqMod: 80, ampMod: 0.6, cutoffMod: 300, qMod: 4,
      scanSpeed: 0.1, scanScale: 2.5, scanCenterX: 0.5, scanCenterY: 0.5,
      formulaX: "w/2 + Math.cos(t*0.05) * w/10", formulaY: "h/2 + Math.sin(t*0.05) * h/10",
      activePreset: 2, enabledVoices: new Array(16).fill(true), isSequencerEnabled: false, bpm: 30,
      scaleName: 'Minor' as const, rootNoteIndex: 11, isEvolving: true, mutationAmount: 0.01,
      sequenceLength: 32, quantizeAmount: 1.0, characterEffect: 'howl' as const,
      movementEffect: 'vortex' as const, diffusionEffect: 'space' as const, textureEffect: 'filter' as const,
      characterParams: { drive: 0.3, frequency: 0.2, resonance: 0.4 },
      movementParams: { rate: 0.1, depth: 0.2, feedback: 0.3 },
      diffusionParams: { size: 1.0, decay: 1.0, brightness: 0.2, mix: 0.95, predelay: 0.6 },
      textureParams: { cutoff: 0.475, resonance: 0.5, mode: 0.0 },
      adsr: { attack: 5.0, decay: 2.0, sustain: 0.9, release: 8.0 }
    }
  },
  {
    name: "Plasma Storm",
    description: "Highly energetic, unstable electrical discharges with rapid modulation.",
    icon: Zap,
    settings: {
      baseFreq: 220, freqRange: 1760, freqMod: 300, ampMod: 0.7, cutoffMod: 9000, qMod: 5,
      scanSpeed: 4.0, scanScale: 0.3, scanCenterX: 0.5, scanCenterY: 0.5,
      formulaX: "Math.random() * w", formulaY: "(t * 2000) % h",
      activePreset: 0, enabledVoices: [true, true, false, true, true, false, true, true, false, true, true, false, true, true, false, true],
      isSequencerEnabled: true, bpm: 180, scaleName: 'Diminished' as const, rootNoteIndex: 0,
      isEvolving: false, mutationAmount: 0.4, sequenceLength: 16, quantizeAmount: 1.0,
      characterEffect: 'drive' as const, movementEffect: 'tremolo' as const, diffusionEffect: 'reverse' as const, textureEffect: 'filter' as const,
      characterParams: { drive: 0.35, tone: 0.6, mix: 0.5 },
      movementParams: { rate: 0.7, depth: 0.5 },
      diffusionParams: { time: 0.4, mix: 0.5 },
      textureParams: { cutoff: 0.275, resonance: 0.15, mode: 0.0 },
      adsr: { attack: 0.06, decay: 0.15, sustain: 0.25, release: 0.15 }
    }
  },
  {
    name: "Ancient Echoes",
    description: "Dusty, resonant textures reminiscent of stone chambers and old spirits.",
    icon: BookOpen,
    settings: {
      baseFreq: 110, freqRange: 220, freqMod: 100, ampMod: 0.7, cutoffMod: 1000, qMod: 5,
      scanSpeed: 0.3, scanScale: 1.6, scanCenterX: 0.5, scanCenterY: 0.5,
      formulaX: "w/2 + Math.sin(t*0.2) * w/4", formulaY: "h/2 + Math.cos(t*0.3) * h/4",
      activePreset: 4, enabledVoices: [true, false, false, false, true, false, false, false, true, false, false, false, true, false, false, false],
      isSequencerEnabled: true, bpm: 50, scaleName: 'Dorian' as const, rootNoteIndex: 9,
      isEvolving: true, mutationAmount: 0.05, sequenceLength: 32, quantizeAmount: 0.8,
      characterEffect: 'howl' as const, movementEffect: 'phaser' as const, diffusionEffect: 'space' as const, textureEffect: 'cassette' as const,
      characterParams: { drive: 0.2, frequency: 0.4, resonance: 0.3 },
      movementParams: { rate: 0.15, depth: 0.25, feedback: 0.3 },
      diffusionParams: { size: 0.95, decay: 0.9, brightness: 0.4, mix: 0.85, predelay: 0.5 },
      textureParams: { bandwidth: 0.45, noise: 0.1, wow: 0.3 },
      adsr: { attack: 1.5, decay: 1.0, sustain: 0.5, release: 2.5 }
    }
  },
  {
    name: "Cybernetic Dreams",
    description: "Glitched, evolving digital consciousness with rhythmic logic.",
    icon: Cpu,
    settings: {
      baseFreq: 440, freqRange: 880, freqMod: 300, ampMod: 0.7, cutoffMod: 5500, qMod: 5,
      scanSpeed: 1.4, scanScale: 0.8, scanCenterX: 0.5, scanCenterY: 0.5,
      formulaX: "(t * 400) % w", formulaY: "(Math.floor(t * 10) % 10) * h / 10",
      activePreset: 0, enabledVoices: [true, false, true, true, false, true, true, false, true, true, false, true, true, false, true, true],
      isSequencerEnabled: true, bpm: 124, scaleName: 'Minor' as const, rootNoteIndex: 0,
      isEvolving: true, mutationAmount: 0.2, sequenceLength: 16, quantizeAmount: 1.0,
      characterEffect: 'sweeten' as const, movementEffect: 'vortex' as const, diffusionEffect: 'cascade' as const, textureEffect: 'filter' as const,
      characterParams: { compression: 0.5, warmth: 0.35, bass: 0.4 },
      movementParams: { rate: 0.4, depth: 0.4, feedback: 0.3 },
      diffusionParams: { time: 0.25, feedback: 0.3, tone: 0.6 },
      textureParams: { cutoff: 0.075, resonance: 0.15, mode: 0.0 },
      adsr: { attack: 0.06, decay: 0.15, sustain: 0.4, release: 0.3 }
    }
  },
  {
    name: "Golden Hour",
    description: "Warm, saturated ambient glow with gentle harmonic movement.",
    icon: Clock,
    settings: {
      baseFreq: 220, freqRange: 440, freqMod: 80, ampMod: 0.9, cutoffMod: 2200, qMod: 4,
      scanSpeed: 0.4, scanScale: 1.2, scanCenterX: 0.5, scanCenterY: 0.5,
      formulaX: "w/2 + Math.sin(t*0.3) * w/5", formulaY: "h/2 + Math.cos(t*0.4) * h/5",
      activePreset: 2, enabledVoices: new Array(16).fill(true), isSequencerEnabled: false, bpm: 70,
      scaleName: 'Major' as const, rootNoteIndex: 7, isEvolving: true, mutationAmount: 0.04,
      sequenceLength: 32, quantizeAmount: 1.0, characterEffect: 'sweeten' as const,
      movementEffect: 'doubler' as const, diffusionEffect: 'reels' as const, textureEffect: 'filter' as const,
      characterParams: { compression: 0.7, warmth: 0.8, bass: 0.6 },
      movementParams: { delay: 0.3, mix: 0.35, detune: 0.2 },
      diffusionParams: { time: 0.55, feedback: 0.25, wow: 0.2, tone: 0.6 },
      textureParams: { cutoff: 0.45, resonance: 0.2, mode: 0.0 },
      adsr: { attack: 1.2, decay: 0.6, sustain: 0.7, release: 1.8 }
    }
  },
  {
    name: "Void Walker",
    description: "Empty, vast spaces with occasional rhythmic anomalies.",
    icon: Eye,
    settings: {
      baseFreq: 27.5, freqRange: 55, freqMod: 30, ampMod: 0.4, cutoffMod: 200, qMod: 2,
      scanSpeed: 0.05, scanScale: 3.0, scanCenterX: 0.5, scanCenterY: 0.5,
      formulaX: "w/2 + Math.cos(t*0.02) * w/2", formulaY: "h/2 + Math.sin(t*0.02) * h/2",
      activePreset: 2, enabledVoices: [true, false, false, false, false, false, false, false, true, false, false, false, false, false, false, false],
      isSequencerEnabled: false, bpm: 20, scaleName: 'Minor' as const, rootNoteIndex: 9,
      isEvolving: true, mutationAmount: 0.01, sequenceLength: 64, quantizeAmount: 1.0,
      characterEffect: 'howl' as const, movementEffect: 'none' as const, diffusionEffect: 'space' as const, textureEffect: 'filter' as const,
      characterParams: { drive: 0.25, frequency: 0.15, resonance: 0.35 },
      movementParams: {},
      diffusionParams: { size: 1.0, decay: 1.0, brightness: 0.15, mix: 0.9, predelay: 0.7 },
      textureParams: { cutoff: 0.3, resonance: 0.1, mode: 0.0 },
      adsr: { attack: 10.0, decay: 5.0, sustain: 0.8, release: 15.0 }
    }
  },
  {
    name: "Supernova",
    description: "Blinding, explosive harmonic expansion with massive trails.",
    icon: Sparkles,
    settings: {
      baseFreq: 440, freqRange: 3520, freqMod: 400, ampMod: 0.7, cutoffMod: 12000, qMod: 5,
      scanSpeed: 5.0, scanScale: 0.2, scanCenterX: 0.5, scanCenterY: 0.5,
      formulaX: "w/2 + Math.tan(t*2) * 5", formulaY: "h/2 + Math.tan(t*3) * 5",
      activePreset: 0, enabledVoices: [true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true],
      isSequencerEnabled: true, bpm: 170, scaleName: 'Major' as const, rootNoteIndex: 0,
      isEvolving: false, mutationAmount: 0.5, sequenceLength: 16, quantizeAmount: 1.0,
      characterEffect: 'drive' as const, movementEffect: 'vibrato' as const, diffusionEffect: 'space' as const, textureEffect: 'filter' as const,
      characterParams: { drive: 0.35, tone: 0.65, mix: 0.5 },
      movementParams: { rate: 0.6, depth: 0.5 },
      diffusionParams: { size: 0.8, decay: 0.85, brightness: 0.7, mix: 0.8, predelay: 0.1 },
      textureParams: { cutoff: 0.275, resonance: 0.15, mode: 0.0 },
      adsr: { attack: 0.06, decay: 0.2, sustain: 0.4, release: 0.2 }
    }
  },
  {
    name: "Bioluminescence",
    description: "Soft, pulsing organic light patterns with gentle rhythmic flow.",
    icon: Activity,
    settings: {
      baseFreq: 523.25, freqRange: 1046.5, freqMod: 150, ampMod: 1.1, cutoffMod: 3500, qMod: 10,
      scanSpeed: 0.5, scanScale: 1.1, scanCenterX: 0.5, scanCenterY: 0.5,
      formulaX: "w/2 + Math.sin(t + i*0.4) * w/6", formulaY: "h/2 + Math.cos(t*0.6 + i*0.2) * h/6",
      activePreset: 2, enabledVoices: [true, true, true, true, false, false, false, false, true, true, true, true, false, false, false, false],
      isSequencerEnabled: true, bpm: 85, scaleName: 'Lydian' as const, rootNoteIndex: 0,
      isEvolving: true, mutationAmount: 0.06, sequenceLength: 32, quantizeAmount: 1.0,
      characterEffect: 'sweeten' as const, movementEffect: 'phaser' as const, diffusionEffect: 'space' as const, textureEffect: 'filter' as const,
      characterParams: { compression: 0.35, warmth: 0.4, bass: 0.3 },
      movementParams: { rate: 0.35, depth: 0.45, feedback: 0.3 },
      diffusionParams: { size: 0.85, decay: 0.9, brightness: 0.6, mix: 0.8, predelay: 0.3 },
      textureParams: { cutoff: 0.3, resonance: 0.15, mode: 0.0 },
      adsr: { attack: 0.8, decay: 0.6, sustain: 0.5, release: 1.5 }
    }
  },
  {
    name: "Moonlit Garden",
    description: "Gentle, luminous tones drifting through a peaceful night garden.",
    icon: Sparkles,
    settings: {
      baseFreq: 261.63, freqRange: 523.25, freqMod: 80, ampMod: 0.7, cutoffMod: 2500, qMod: 4,
      scanSpeed: 0.35, scanScale: 1.3, scanCenterX: 0.5, scanCenterY: 0.5,
      formulaX: "w/2 + Math.sin(t*0.3 + i*0.4) * w/4", formulaY: "h/2 + Math.cos(t*0.2 + i*0.3) * h/4",
      activePreset: 2, enabledVoices: new Array(16).fill(true), isSequencerEnabled: false, bpm: 65,
      scaleName: 'Lydian' as const, rootNoteIndex: 5, isEvolving: true, mutationAmount: 0.04,
      sequenceLength: 32, quantizeAmount: 1.0,
      characterEffect: 'sweeten' as const, movementEffect: 'vibrato' as const,
      diffusionEffect: 'space' as const, textureEffect: 'filter' as const,
      characterParams: { compression: 0.5, warmth: 0.7, bass: 0.6 },
      movementParams: { rate: 0.15, depth: 0.35 },
      diffusionParams: { size: 0.9, decay: 0.92, brightness: 0.55, mix: 0.85, predelay: 0.4 },
      textureParams: { cutoff: 0.3, resonance: 0.15, mode: 0.0 },
      adsr: { attack: 1.5, decay: 0.8, sustain: 0.7, release: 2.5 }
    },
    droneSettings: {
      isDroneEnabled: true, isDroneSequencerEnabled: false,
      droneMasterVolume: 0.35, droneFilterCutoff: 1200, droneFilterResonance: 2,
      droneVoices: [
        { type: 'sine', freq: 130.81, volume: 0.5, detune: 2, pan: -0.4, adsr: { attack: 2.0, decay: 1.0, sustain: 0.8, release: 3.0 } },
        { type: 'sine', freq: 196.0, volume: 0.4, detune: -2, pan: 0.4, adsr: { attack: 2.5, decay: 1.5, sustain: 0.7, release: 3.5 } },
        { type: 'sine', freq: 261.63, volume: 0.3, detune: 3, pan: -0.2, adsr: { attack: 3.0, decay: 2.0, sustain: 0.6, release: 4.0 } },
        { type: 'triangle', freq: 392.0, volume: 0.2, detune: -1, pan: 0.2, adsr: { attack: 3.5, decay: 2.5, sustain: 0.5, release: 4.5 } }
      ],
      droneSequencerBpm: 65, droneSequencerLinkToMatrix: true,
      droneSequencerVoices: [
        { name: 'Sub', type: 'sine', steps: new Array(16).fill(false), pitch: new Array(16).fill(36), volume: new Array(16).fill(0.3), adsr: { attack: 0.5, decay: 0.3, sustain: 0.5, release: 1.0 } },
        { name: 'Bass', type: 'sine', steps: new Array(16).fill(false), pitch: new Array(16).fill(48), volume: new Array(16).fill(0.3), adsr: { attack: 0.3, decay: 0.2, sustain: 0.4, release: 0.5 } },
        { name: 'Pad', type: 'sine', steps: new Array(16).fill(false), pitch: new Array(16).fill(60), volume: new Array(16).fill(0.2), adsr: { attack: 1.0, decay: 0.5, sustain: 0.8, release: 1.5 } },
        { name: 'Perc', type: 'auto', steps: new Array(16).fill(false), pitch: new Array(16).fill(36), volume: new Array(16).fill(0.1), adsr: { attack: 0.05, decay: 0.1, sustain: 0.1, release: 0.2 } }
      ]
    }
  },
  {
    name: "Silk Threads",
    description: "Warm, woven textures with vintage tape character and gentle motion.",
    icon: Music,
    settings: {
      baseFreq: 196.0, freqRange: 392.0, freqMod: 100, ampMod: 0.8, cutoffMod: 2000, qMod: 3,
      scanSpeed: 0.45, scanScale: 1.15, scanCenterX: 0.5, scanCenterY: 0.5,
      formulaX: "w/2 + Math.sin(t*0.4 + i*0.3) * w/5", formulaY: "h/2 + Math.cos(t*0.5 + i*0.25) * h/5",
      activePreset: 2, enabledVoices: new Array(16).fill(true), isSequencerEnabled: false, bpm: 72,
      scaleName: 'Major' as const, rootNoteIndex: 7, isEvolving: true, mutationAmount: 0.05,
      sequenceLength: 32, quantizeAmount: 1.0,
      characterEffect: 'sweeten' as const, movementEffect: 'phaser' as const,
      diffusionEffect: 'reels' as const, textureEffect: 'cassette' as const,
      characterParams: { compression: 0.6, warmth: 0.8, bass: 0.5 },
      movementParams: { rate: 0.2, depth: 0.4, feedback: 0.3 },
      diffusionParams: { time: 0.5, feedback: 0.45, wow: 0.35, tone: 0.6 },
      textureParams: { bandwidth: 0.55, noise: 0.2, wow: 0.3 },
      adsr: { attack: 1.0, decay: 0.6, sustain: 0.7, release: 2.0 }
    }
  },
  {
    name: "Aurora Borealis",
    description: "Shimmering, wide-stereo harmonic waves dancing across the sky.",
    icon: Sparkles,
    settings: {
      baseFreq: 329.63, freqRange: 659.25, freqMod: 120, ampMod: 0.9, cutoffMod: 3500, qMod: 6,
      scanSpeed: 0.3, scanScale: 1.4, scanCenterX: 0.5, scanCenterY: 0.5,
      formulaX: "w/2 + Math.sin(t*0.2 + i*0.6) * w/3", formulaY: "h/2 + Math.cos(t*0.15 + i*0.5) * h/3",
      activePreset: 6, enabledVoices: new Array(16).fill(true), isSequencerEnabled: false, bpm: 55,
      scaleName: 'Pentatonic Major' as const, rootNoteIndex: 0, isEvolving: true, mutationAmount: 0.06,
      sequenceLength: 32, quantizeAmount: 1.0,
      characterEffect: 'sweeten' as const, movementEffect: 'doubler' as const,
      diffusionEffect: 'space' as const, textureEffect: 'filter' as const,
      characterParams: { compression: 0.4, warmth: 0.5, bass: 0.4 },
      movementParams: { delay: 0.4, mix: 0.5, detune: 0.35 },
      diffusionParams: { size: 0.95, decay: 0.9, brightness: 0.65, mix: 0.9, predelay: 0.35 },
      textureParams: { cutoff: 0.25, resonance: 0.1, mode: 0.0 },
      adsr: { attack: 2.0, decay: 1.0, sustain: 0.75, release: 3.5 }
    }
  },
  {
    name: "Glass Cathedral",
    description: "Pure, crystalline tones resonating in vast reverberant space.",
    icon: Layers,
    settings: {
      baseFreq: 440.0, freqRange: 880.0, freqMod: 60, ampMod: 0.6, cutoffMod: 4000, qMod: 8,
      scanSpeed: 0.25, scanScale: 1.5, scanCenterX: 0.5, scanCenterY: 0.5,
      formulaX: "w/2 + Math.cos(t*0.15 + i*0.5) * w/4", formulaY: "h/2 + Math.sin(t*0.1 + i*0.4) * h/4",
      activePreset: 2, enabledVoices: [true, true, true, true, false, false, false, false, true, true, true, true, false, false, false, false],
      isSequencerEnabled: false, bpm: 50,
      scaleName: 'Lydian' as const, rootNoteIndex: 0, isEvolving: true, mutationAmount: 0.03,
      sequenceLength: 32, quantizeAmount: 1.0,
      characterEffect: 'none' as const, movementEffect: 'vibrato' as const,
      diffusionEffect: 'space' as const, textureEffect: 'none' as const,
      characterParams: {},
      movementParams: { rate: 0.1, depth: 0.25 },
      diffusionParams: { size: 1.0, decay: 0.95, brightness: 0.5, mix: 0.9, predelay: 0.5 },
      textureParams: {},
      adsr: { attack: 2.5, decay: 1.5, sustain: 0.8, release: 4.0 }
    }
  },
  {
    name: "Velvet Dusk",
    description: "Rich, warm tones fading into a soft twilight glow.",
    icon: Clock,
    settings: {
      baseFreq: 146.83, freqRange: 293.66, freqMod: 90, ampMod: 0.55, cutoffMod: 1800, qMod: 4,
      scanSpeed: 0.4, scanScale: 1.2, scanCenterX: 0.5, scanCenterY: 0.5,
      formulaX: "w/2 + Math.sin(t*0.35 + i*0.35) * w/4", formulaY: "h/2 + Math.cos(t*0.25 + i*0.3) * h/4",
      activePreset: 2, enabledVoices: new Array(16).fill(true), isSequencerEnabled: false, bpm: 68,
      scaleName: 'Dorian' as const, rootNoteIndex: 2, isEvolving: true, mutationAmount: 0.05,
      sequenceLength: 32, quantizeAmount: 1.0,
      characterEffect: 'sweeten' as const, movementEffect: 'tremolo' as const,
      diffusionEffect: 'reels' as const, textureEffect: 'filter' as const,
      characterParams: { compression: 0.4, warmth: 0.6, bass: 0.55 },
      movementParams: { rate: 0.15, depth: 0.25 },
      diffusionParams: { time: 0.45, feedback: 0.25, wow: 0.2, tone: 0.6 },
      textureParams: { cutoff: 0.45, resonance: 0.15, mode: 0.0 },
      adsr: { attack: 1.5, decay: 0.8, sustain: 0.6, release: 2.5 }
    }
  },
  {
    name: "Cloud Nine",
    description: "Weightless, floating pads with endless reverb and gentle shimmer.",
    icon: Cloud,
    settings: {
      baseFreq: 293.66, freqRange: 587.33, freqMod: 70, ampMod: 0.65, cutoffMod: 2800, qMod: 3,
      scanSpeed: 0.2, scanScale: 1.6, scanCenterX: 0.5, scanCenterY: 0.5,
      formulaX: "w/2 + Math.sin(t*0.1 + i*0.5) * w/3", formulaY: "h/2 + Math.cos(t*0.08 + i*0.4) * h/3",
      activePreset: 2, enabledVoices: new Array(16).fill(true), isSequencerEnabled: false, bpm: 48,
      scaleName: 'Pentatonic Major' as const, rootNoteIndex: 0, isEvolving: true, mutationAmount: 0.03,
      sequenceLength: 32, quantizeAmount: 1.0,
      characterEffect: 'sweeten' as const, movementEffect: 'phaser' as const,
      diffusionEffect: 'space' as const, textureEffect: 'filter' as const,
      characterParams: { compression: 0.55, warmth: 0.65, bass: 0.5 },
      movementParams: { rate: 0.1, depth: 0.3, feedback: 0.25 },
      diffusionParams: { size: 1.0, decay: 0.95, brightness: 0.5, mix: 0.92, predelay: 0.5 },
      textureParams: { cutoff: 0.2, resonance: 0.1, mode: 0.0 },
      adsr: { attack: 3.0, decay: 1.5, sustain: 0.8, release: 5.0 }
    }
  },
  {
    name: "Dewdrop Morning",
    description: "Fresh, bright plucks and gentle pads welcoming a new day.",
    icon: Wind,
    settings: {
      baseFreq: 392.0, freqRange: 784.0, freqMod: 100, ampMod: 0.8, cutoffMod: 3200, qMod: 5,
      scanSpeed: 0.5, scanScale: 1.1, scanCenterX: 0.5, scanCenterY: 0.5,
      formulaX: "w/2 + Math.sin(t*0.5 + i*0.4) * w/5", formulaY: "h/2 + Math.cos(t*0.4 + i*0.35) * h/5",
      activePreset: 2, enabledVoices: new Array(16).fill(true), isSequencerEnabled: true, bpm: 82,
      scaleName: 'Major' as const, rootNoteIndex: 0, isEvolving: true, mutationAmount: 0.04,
      sequenceLength: 32, quantizeAmount: 1.0,
      characterEffect: 'sweeten' as const, movementEffect: 'vibrato' as const,
      diffusionEffect: 'echo' as const, textureEffect: 'filter' as const,
      characterParams: { compression: 0.4, warmth: 0.3, bass: 0.3 },
      movementParams: { rate: 0.35, depth: 0.3 },
      diffusionParams: { time: 0.35, feedback: 0.35, tone: 0.75, modulation: 0.25 },
      textureParams: { cutoff: 0.45, resonance: 0.15, mode: 0.0 },
      adsr: { attack: 0.3, decay: 0.4, sustain: 0.5, release: 1.0 }
    },
    droneSettings: {
      isDroneEnabled: true, isDroneSequencerEnabled: true,
      droneMasterVolume: 0.3, droneFilterCutoff: 2000, droneFilterResonance: 2,
      droneVoices: [
        { type: 'sine', freq: 196.0, volume: 0.4, detune: 1, pan: -0.3, adsr: { attack: 1.5, decay: 0.8, sustain: 0.7, release: 2.5 } },
        { type: 'sine', freq: 293.66, volume: 0.3, detune: -1, pan: 0.3, adsr: { attack: 2.0, decay: 1.0, sustain: 0.6, release: 3.0 } },
        { type: 'triangle', freq: 392.0, volume: 0.25, detune: 2, pan: -0.2, adsr: { attack: 2.5, decay: 1.5, sustain: 0.5, release: 3.5 } },
        { type: 'sine', freq: 523.25, volume: 0.15, detune: 0, pan: 0.2, adsr: { attack: 3.0, decay: 2.0, sustain: 0.4, release: 4.0 } }
      ],
      droneSequencerBpm: 82, droneSequencerLinkToMatrix: true,
      droneSequencerVoices: [
        { name: 'Sub', type: 'sine', steps: [true, false, false, false, true, false, false, false, true, false, false, false, true, false, false, false], pitch: new Array(16).fill(48), volume: new Array(16).fill(0.4), adsr: { attack: 0.2, decay: 0.3, sustain: 0.5, release: 0.5 } },
        { name: 'Bass', type: 'sine', steps: [false, false, true, false, false, false, true, false, false, false, true, false, false, false, true, false], pitch: [48, 48, 52, 48, 48, 48, 55, 48, 48, 48, 52, 48, 48, 48, 55, 48], volume: new Array(16).fill(0.3), adsr: { attack: 0.1, decay: 0.2, sustain: 0.4, release: 0.4 } },
        { name: 'Lead', type: 'sine', steps: [false, true, false, true, false, true, false, true, false, true, false, true, false, true, false, true], pitch: [60, 64, 67, 72, 76, 72, 67, 64, 60, 64, 67, 72, 76, 72, 67, 64], volume: new Array(16).fill(0.2), adsr: { attack: 0.05, decay: 0.2, sustain: 0.3, release: 0.5 } },
        { name: 'Perc', type: 'auto', steps: [false, false, false, false, true, false, false, false, false, false, false, false, true, false, false, false], pitch: new Array(16).fill(36), volume: new Array(16).fill(0.15), adsr: { attack: 0.02, decay: 0.1, sustain: 0.1, release: 0.2 } }
      ]
    }
  },
  {
    name: "Midnight Lullaby",
    description: "Tender, intimate tones wrapped in soft warmth and gentle motion.",
    icon: Music,
    settings: {
      baseFreq: 174.61, freqRange: 349.23, freqMod: 60, ampMod: 0.6, cutoffMod: 1500, qMod: 3,
      scanSpeed: 0.25, scanScale: 1.3, scanCenterX: 0.5, scanCenterY: 0.5,
      formulaX: "w/2 + Math.sin(t*0.15 + i*0.35) * w/4", formulaY: "h/2 + Math.cos(t*0.12 + i*0.3) * h/4",
      activePreset: 2, enabledVoices: [true, true, true, true, false, false, false, false, true, true, true, true, false, false, false, false],
      isSequencerEnabled: false, bpm: 55,
      scaleName: 'Minor' as const, rootNoteIndex: 5, isEvolving: true, mutationAmount: 0.03,
      sequenceLength: 32, quantizeAmount: 1.0,
      characterEffect: 'sweeten' as const, movementEffect: 'doubler' as const,
      diffusionEffect: 'space' as const, textureEffect: 'cassette' as const,
      characterParams: { compression: 0.6, warmth: 0.75, bass: 0.55 },
      movementParams: { delay: 0.35, mix: 0.4, detune: 0.15 },
      diffusionParams: { size: 0.9, decay: 0.88, brightness: 0.4, mix: 0.8, predelay: 0.4 },
      textureParams: { bandwidth: 0.45, noise: 0.15, wow: 0.25 },
      adsr: { attack: 2.0, decay: 1.0, sustain: 0.7, release: 3.0 }
    }
  },
  {
    // Showcase for PLAN 16 and 17: hue picks the note (red is the root), greys keep
    // still, and everything is snapped to C pentatonic with a slow glide between notes.
    name: "Colour Wheel",
    description: "Hue plays the note, red is the root and greys stay still; always in key.",
    icon: Sparkles,
    settings: {
      baseFreq: 130.81, freqRange: 392, freqMod: 200, ampMod: 0.8, cutoffMod: 3000, qMod: 3,
      scanSpeed: 0.3, scanScale: 1.0, scanCenterX: 0.5, scanCenterY: 0.5,
      formulaX: "w/2 + Math.sin(t*0.7 + i*0.39) * w*0.42", formulaY: "h/2 + Math.cos(t*0.5 + i*0.61) * h*0.42",
      activePreset: 2, enabledVoices: new Array(16).fill(true), isSequencerEnabled: false, bpm: 72,
      scaleName: 'Pentatonic Major' as const, rootNoteIndex: 0, isEvolving: false, mutationAmount: 0.05,
      sequenceLength: 32, quantizeAmount: 1.0,
      pitchMode: 'octaves' as const, colourMode: 'oklab' as const, scaleLock: true, glide: 0.12, pitchModSemis: 12,
      characterEffect: 'sweeten' as const, movementEffect: 'vibrato' as const,
      diffusionEffect: 'space' as const, textureEffect: 'filter' as const,
      characterParams: { compression: 0.5, warmth: 0.6, bass: 0.5 },
      movementParams: { rate: 0.2, depth: 0.2 },
      diffusionParams: { size: 0.8, decay: 0.85, brightness: 0.6, mix: 0.6, predelay: 0.3 },
      textureParams: { cutoff: 0.4, resonance: 0.15, mode: 0.0 },
      adsr: { attack: 0.3, decay: 0.4, sustain: 0.7, release: 1.2 }
    }
  },
  {
    // Showcase for PLAN 16 and 17: a vertical line of voices sweeps left and right;
    // lighter (OKLab) is higher, in equal semitones, snapped to D Dorian.
    name: "Even Steps",
    description: "Lighter is higher: a line of voices sweeps the picture in even, in-key steps.",
    icon: Zap,
    settings: {
      baseFreq: 146.83, freqRange: 880, freqMod: 200, ampMod: 0.8, cutoffMod: 4000, qMod: 4,
      scanSpeed: 0.4, scanScale: 1.0, scanCenterX: 0.5, scanCenterY: 0.5,
      formulaX: "w/2 + Math.sin(t*0.6) * w*0.45", formulaY: "(i + 0.5) * h / n",
      activePreset: 0, enabledVoices: new Array(16).fill(true), isSequencerEnabled: false, bpm: 90,
      scaleName: 'Dorian' as const, rootNoteIndex: 2, isEvolving: false, mutationAmount: 0.05,
      sequenceLength: 32, quantizeAmount: 1.0,
      pitchMode: 'octaves' as const, colourMode: 'oklab' as const, scaleLock: true, glide: 0.03, pitchModSemis: 12,
      characterEffect: 'sweeten' as const, movementEffect: 'doubler' as const,
      diffusionEffect: 'space' as const, textureEffect: 'filter' as const,
      characterParams: { compression: 0.5, warmth: 0.5, bass: 0.5 },
      movementParams: { delay: 0.3, mix: 0.3, detune: 0.2 },
      diffusionParams: { size: 0.6, decay: 0.7, brightness: 0.6, mix: 0.45, predelay: 0.2 },
      textureParams: { cutoff: 0.075, resonance: 0.1, mode: 0.0 },
      adsr: { attack: 0.05, decay: 0.2, sustain: 0.8, release: 0.4 }
    },
    mapping: { frequency: 'lightness' as const, amplitude: 'brightness' as const }
  },
  {
    // Showcase for PLAN 6 and S4: sixteen fixed pitches over five and a half octaves,
    // E1 to C7, each lifted by the equal-loudness contour so the low end is heard.
    name: "Deep to Bright",
    description: "E1 to C7 in one line of voices, each as loud to the ear as the next.",
    icon: Waves,
    settings: {
      baseFreq: 41.2, freqRange: 2052, freqMod: 0, ampMod: 1.0, cutoffMod: 6000, qMod: 2,
      scanSpeed: 0.3, scanScale: 1.0, scanCenterX: 0.5, scanCenterY: 0.5,
      formulaX: "w/2 + Math.sin(t*0.5) * w*0.4", formulaY: "(i + 0.5) * h / n",
      activePreset: 0, enabledVoices: new Array(16).fill(true), isSequencerEnabled: false, bpm: 80,
      scaleName: 'Pentatonic Minor' as const, rootNoteIndex: 4, isEvolving: false, mutationAmount: 0.05,
      sequenceLength: 32, quantizeAmount: 1.0,
      pitchMode: 'octaves' as const, colourMode: 'oklab' as const, scaleLock: true, glide: 0.08, pitchModSemis: 0,
      loudnessContour: 1.0, autoLevel: true, triggerThreshold: 0.1,
      characterEffect: 'sweeten' as const, movementEffect: 'none' as const,
      diffusionEffect: 'space' as const, textureEffect: 'filter' as const,
      characterParams: { compression: 0.4, warmth: 0.5, bass: 0.5 },
      movementParams: { rate: 0.2, depth: 0.2 },
      diffusionParams: { size: 0.6, decay: 0.7, brightness: 0.5, mix: 0.35, predelay: 0.2 },
      textureParams: { cutoff: 0.652, resonance: 0.1, mode: 0.0 },
      adsr: { attack: 0.2, decay: 0.3, sustain: 0.8, release: 0.8 }
    },
    mapping: { frequency: 'y' as const, amplitude: 'brightness' as const }
  },
  {
    // Showcase for S4's Auto Level: only the brightest spots sound, so one to a handful of
    // voices play at a time, and a lone highlight is as clear as a crowd of them.
    name: "Highlights",
    description: "Only the brightest spots sing; one alone is as clear as a crowd.",
    icon: Sparkles,
    settings: {
      baseFreq: 196, freqRange: 1100, freqMod: 200, ampMod: 1.0, cutoffMod: 5000, qMod: 3,
      scanSpeed: 0.35, scanScale: 1.0, scanCenterX: 0.5, scanCenterY: 0.5,
      formulaX: "w/2 + Math.sin(t*0.37 + i*1.7) * w*0.46", formulaY: "h/2 + Math.cos(t*0.29 + i*2.3) * h*0.46",
      activePreset: 2, enabledVoices: new Array(16).fill(true), isSequencerEnabled: false, bpm: 80,
      scaleName: 'Pentatonic Major' as const, rootNoteIndex: 7, isEvolving: false, mutationAmount: 0.05,
      sequenceLength: 32, quantizeAmount: 1.0,
      pitchMode: 'octaves' as const, colourMode: 'oklab' as const, scaleLock: true, glide: 0.06, pitchModSemis: 12,
      loudnessContour: 0.7, autoLevel: true, triggerThreshold: 0.6,
      characterEffect: 'sweeten' as const, movementEffect: 'vibrato' as const,
      diffusionEffect: 'space' as const, textureEffect: 'filter' as const,
      characterParams: { compression: 0.3, warmth: 0.5, bass: 0.4 },
      movementParams: { rate: 0.3, depth: 0.15 },
      diffusionParams: { size: 0.85, decay: 0.85, brightness: 0.7, mix: 0.55, predelay: 0.3 },
      textureParams: { cutoff: 0.275, resonance: 0.1, mode: 0.0 },
      adsr: { attack: 0.08, decay: 0.3, sustain: 0.7, release: 1.0 }
    }
  },
  {
    // Showcase for PLAN 14m (S10): four voices an octave apart, each with a tone of its own.
    name: "Quartet",
    description: "Four voices, from bass to treble, each following a point of its own.",
    icon: Music,
    settings: {
      baseFreq: 98, freqRange: 784, freqMod: 200, ampMod: 1.0, cutoffMod: 4500, qMod: 3,
      scanSpeed: 0.35, scanScale: 1.0, scanCenterX: 0.5, scanCenterY: 0.5,
      formulaX: "w*0.14 + (i + 0.5) / n * w*0.8", formulaY: "h/2 + Math.sin(t*0.45 + i*1.3) * h*0.38",
      activePreset: 1, enabledVoices: new Array(16).fill(true), voiceCount: 4 as const, isSequencerEnabled: false, bpm: 72,
      scaleName: 'Dorian' as const, rootNoteIndex: 7, isEvolving: false, mutationAmount: 0.05,
      sequenceLength: 32, quantizeAmount: 1.0,
      pitchMode: 'octaves' as const, colourMode: 'oklab' as const, scaleLock: true, glide: 0.07, pitchModSemis: 12,
      characterEffect: 'sweeten' as const, movementEffect: 'vibrato' as const,
      diffusionEffect: 'space' as const, textureEffect: 'filter' as const,
      characterParams: { compression: 0.3, warmth: 0.6, bass: 0.4 },
      movementParams: { rate: 0.3, depth: 0.12 },
      diffusionParams: { size: 0.75, decay: 0.75, brightness: 0.55, mix: 0.4, predelay: 0.25 },
      textureParams: { cutoff: 0.6, resonance: 0.1, mode: 0.0 },
      adsr: { attack: 0.15, decay: 0.3, sustain: 0.8, release: 0.9 }
    }
  },
  {
    // Showcase for PLAN 14m's Play on change: eight points cross the picture, and each one
    // sounds a short note only where the colour under it changes.
    name: "Skipping Stones",
    description: "Eight points skim the picture and ring only where its colours change.",
    icon: Droplets,
    settings: {
      baseFreq: 196, freqRange: 1175, freqMod: 200, ampMod: 1.0, cutoffMod: 5500, qMod: 2,
      scanSpeed: 0.5, scanScale: 1.0, scanCenterX: 0.5, scanCenterY: 0.5,
      formulaX: "w/2 + Math.sin(t*0.4 + i*0.39) * w*0.46", formulaY: "(i + 0.5) * h / n",
      activePreset: 0, enabledVoices: new Array(16).fill(true), voiceCount: 8 as const, playOnChange: true, changeAmount: 0.1,
      isSequencerEnabled: false, bpm: 84,
      scaleName: 'Pentatonic Major' as const, rootNoteIndex: 2, isEvolving: false, mutationAmount: 0.05,
      sequenceLength: 32, quantizeAmount: 1.0,
      pitchMode: 'octaves' as const, colourMode: 'oklab' as const, scaleLock: true, glide: 0.005, pitchModSemis: 12,
      triggerThreshold: 0.05,
      characterEffect: 'sweeten' as const, movementEffect: 'none' as const,
      diffusionEffect: 'space' as const, textureEffect: 'filter' as const,
      characterParams: { compression: 0.3, warmth: 0.5, bass: 0.4 },
      movementParams: { rate: 0.2, depth: 0.2 },
      diffusionParams: { size: 0.85, decay: 0.8, brightness: 0.65, mix: 0.45, predelay: 0.2 },
      textureParams: { cutoff: 0.7, resonance: 0.1, mode: 0.0 },
      adsr: { attack: 0.02, decay: 0.25, sustain: 0.35, release: 0.9 }
    }
  },
  ...RACK_PATCHES,
  FIRST_LIGHT
];
