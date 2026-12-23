import type { DronePatch } from './types';

// Whole drone scenes, with a sequence. No menu lists them yet: I'm Feeling Lucky picks one.
export const DRONE_PATCHES: DronePatch[] = [
  {
    name: "Deep Space Drone",
    description: "Low frequency sine waves with slow evolving filters and wide spread.",
    settings: {
      isDroneEnabled: true,
      isDroneSequencerEnabled: true,
      droneMasterVolume: 0.6,
      droneFilterCutoff: 150,
      droneFilterResonance: 4,
      droneSpread: 0.15,
      droneLfoFreq: 0.05,
      droneLfoAmount: 300,
      droneLfoTarget: 'cutoff',
      droneSaturation: 0.2,
      droneReverbSend: 0.4,
      droneSubAmount: 0.3,
      droneVoices: [
        { type: 'sine', freq: 55, volume: 0.8, detune: 0, pan: -0.2, adsr: { attack: 1.5, decay: 0.5, sustain: 0.8, release: 2.0 } },
        { type: 'sine', freq: 110, volume: 0.4, detune: 5, pan: 0.2, adsr: { attack: 2.0, decay: 0.8, sustain: 0.6, release: 2.5 } },
        { type: 'triangle', freq: 82.41, volume: 0.3, detune: -3, pan: -0.5, adsr: { attack: 1.0, decay: 0.4, sustain: 0.5, release: 1.5 } },
        { type: 'sine', freq: 41.2, volume: 0.5, detune: 0, pan: 0.5, adsr: { attack: 3.0, decay: 1.0, sustain: 0.9, release: 3.0 } }
      ],
      droneSequencerBpm: 60,
      droneSequencerSwing: 0,
      droneSequencerLinkToMatrix: true,
      droneSequencerVoices: [
        { name: 'Sub', type: 'sine', steps: [true, false, false, false, true, false, false, false, true, false, false, false, true, false, false, false], pitch: [36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36], volume: [0.8, 0.5, 0.5, 0.5, 0.8, 0.5, 0.5, 0.5, 0.8, 0.5, 0.5, 0.5, 0.8, 0.5, 0.5, 0.5], probability: new Array(16).fill(1.0), duration: new Array(16).fill(0.8), adsr: { attack: 0.1, decay: 0.2, sustain: 0.5, release: 0.5 } },
        { name: 'Bass', type: 'triangle', steps: [false, false, true, false, false, false, true, false, false, false, true, false, false, false, true, false], pitch: [48, 48, 48, 48, 48, 48, 48, 48, 48, 48, 48, 48, 48, 48, 48, 48], volume: [0.5, 0.5, 0.6, 0.5, 0.5, 0.5, 0.6, 0.5, 0.5, 0.5, 0.6, 0.5, 0.5, 0.5, 0.6, 0.5], probability: new Array(16).fill(0.9), duration: new Array(16).fill(0.4), adsr: { attack: 0.05, decay: 0.1, sustain: 0.3, release: 0.2 } },
        { name: 'Pad', type: 'sine', steps: [true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true], pitch: [60, 60, 60, 60, 60, 60, 60, 60, 60, 60, 60, 60, 60, 60, 60, 60], volume: [0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2], probability: new Array(16).fill(0.7), duration: new Array(16).fill(1.0), adsr: { attack: 0.5, decay: 0.5, sustain: 1.0, release: 1.0 } },
        { name: 'Perc', type: 'auto', steps: [false, false, false, false, false, false, false, false, false, false, false, false, false, false, false, false], pitch: [36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36], volume: [0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5], probability: new Array(16).fill(0.5), duration: new Array(16).fill(0.1), adsr: { attack: 0.01, decay: 0.05, sustain: 0.1, release: 0.1 } }
      ]
    }
  },
  {
    name: "Techno Grit",
    description: "Aggressive square waves with a driving 16th note sequence and rhythmic LFO.",
    settings: {
      isDroneEnabled: true,
      isDroneSequencerEnabled: true,
      droneMasterVolume: 0.45,
      droneFilterCutoff: 1200,
      droneFilterResonance: 3,
      droneSpread: 0.05,
      droneLfoFreq: 1.5,
      droneLfoAmount: 350,
      droneLfoTarget: 'cutoff',
      droneSaturation: 0.25,
      droneReverbSend: 0.2,
      droneSubAmount: 0.5,
      droneVoices: [
        { type: 'square', freq: 55, volume: 0.5, detune: 10, pan: -0.3, adsr: { attack: 0.01, decay: 0.1, sustain: 0.6, release: 0.1 } },
        { type: 'square', freq: 55, volume: 0.5, detune: -10, pan: 0.3, adsr: { attack: 0.01, decay: 0.1, sustain: 0.6, release: 0.1 } },
        { type: 'sawtooth', freq: 110, volume: 0.3, detune: 5, pan: -0.5, adsr: { attack: 0.05, decay: 0.2, sustain: 0.4, release: 0.2 } },
        { type: 'square', freq: 110, volume: 0.3, detune: -5, pan: 0.5, adsr: { attack: 0.05, decay: 0.2, sustain: 0.4, release: 0.2 } }
      ],
      droneSequencerBpm: 128,
      droneSequencerSwing: 0.1,
      droneSequencerLinkToMatrix: true,
      droneSequencerVoices: [
        { name: 'Sub', type: 'sine', steps: [true, false, false, false, true, false, false, false, true, false, false, false, true, false, false, false], pitch: [36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36], volume: [1.0, 0.5, 0.5, 0.5, 1.0, 0.5, 0.5, 0.5, 1.0, 0.5, 0.5, 0.5, 1.0, 0.5, 0.5, 0.5], probability: new Array(16).fill(1.0), duration: new Array(16).fill(0.2), adsr: { attack: 0.01, decay: 0.1, sustain: 0.2, release: 0.1 } },
        { name: 'Bass', type: 'square', steps: [true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true], pitch: [36, 36, 36, 36, 39, 39, 39, 39, 41, 41, 41, 41, 36, 36, 36, 36], volume: [0.8, 0.6, 0.8, 0.6, 0.8, 0.6, 0.8, 0.6, 0.8, 0.6, 0.8, 0.6, 0.8, 0.6, 0.8, 0.6], probability: new Array(16).fill(1.0), duration: new Array(16).fill(0.1), adsr: { attack: 0.01, decay: 0.05, sustain: 0.3, release: 0.05 } },
        { name: 'Lead', type: 'sawtooth', steps: [false, false, true, false, false, false, true, false, false, false, true, false, false, false, true, false], pitch: [48, 48, 48, 48, 48, 48, 48, 48, 48, 48, 48, 48, 48, 48, 48, 48], volume: [0.6, 0.5, 0.6, 0.5, 0.6, 0.5, 0.6, 0.5, 0.6, 0.5, 0.6, 0.5, 0.6, 0.5, 0.6, 0.5], probability: new Array(16).fill(0.8), duration: new Array(16).fill(0.3), adsr: { attack: 0.01, decay: 0.1, sustain: 0.4, release: 0.1 } },
        { name: 'Perc', type: 'auto', steps: [true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true], pitch: [36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36], volume: [0.4, 0.3, 0.4, 0.3, 0.4, 0.3, 0.4, 0.3, 0.4, 0.3, 0.4, 0.3, 0.4, 0.3, 0.4, 0.3], probability: new Array(16).fill(0.6), duration: new Array(16).fill(0.05), adsr: { attack: 0.001, decay: 0.02, sustain: 0.0, release: 0.02 } }
      ]
    }
  },
  {
    name: "Ambient Shimmer",
    description: "High frequency sine waves with melodic sequencer and long release.",
    settings: {
      isDroneEnabled: true,
      isDroneSequencerEnabled: true,
      droneMasterVolume: 0.4,
      droneFilterCutoff: 2500,
      droneFilterResonance: 2,
      droneSpread: 0.3,
      droneLfoFreq: 0.2,
      droneLfoAmount: 0.5,
      droneLfoTarget: 'pan',
      droneSaturation: 0.1,
      droneReverbSend: 0.8,
      droneSubAmount: 0.1,
      droneVoices: [
        { type: 'sine', freq: 440, volume: 0.4, detune: 0, pan: -0.5, adsr: { attack: 2.0, decay: 1.0, sustain: 0.7, release: 3.0 } },
        { type: 'sine', freq: 659.25, volume: 0.3, detune: 5, pan: 0.5, adsr: { attack: 2.5, decay: 1.2, sustain: 0.6, release: 3.5 } },
        { type: 'sine', freq: 880, volume: 0.2, detune: -5, pan: -0.2, adsr: { attack: 3.0, decay: 1.5, sustain: 0.5, release: 4.0 } },
        { type: 'triangle', freq: 220, volume: 0.5, detune: 2, pan: 0.2, adsr: { attack: 1.5, decay: 0.8, sustain: 0.8, release: 2.5 } }
      ],
      droneSequencerBpm: 80,
      droneSequencerSwing: 0,
      droneSequencerLinkToMatrix: true,
      droneSequencerVoices: [
        { name: 'Sub', type: 'sine', steps: [true, false, false, false, true, false, false, false, true, false, false, false, true, false, false, false], pitch: [36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36], volume: [0.5, 0.3, 0.3, 0.3, 0.5, 0.3, 0.3, 0.3, 0.5, 0.3, 0.3, 0.3, 0.5, 0.3, 0.3, 0.3], probability: new Array(16).fill(1.0), duration: new Array(16).fill(0.9), adsr: { attack: 0.5, decay: 0.5, sustain: 0.5, release: 1.0 } },
        { name: 'Bass', type: 'sine', steps: [false, false, true, false, false, false, true, false, false, false, true, false, false, false, true, false], pitch: [48, 48, 48, 48, 48, 48, 48, 48, 48, 48, 48, 48, 48, 48, 48, 48], volume: [0.3, 0.3, 0.4, 0.3, 0.3, 0.3, 0.4, 0.3, 0.3, 0.3, 0.4, 0.3, 0.3, 0.3, 0.4, 0.3], probability: new Array(16).fill(0.9), duration: new Array(16).fill(0.5), adsr: { attack: 0.3, decay: 0.3, sustain: 0.4, release: 0.8 } },
        { name: 'Lead', type: 'sine', steps: [true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true], pitch: [60, 64, 67, 72, 76, 79, 84, 88, 91, 96, 100, 103, 108, 112, 115, 120], volume: [0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2], probability: new Array(16).fill(0.7), duration: new Array(16).fill(1.0), adsr: { attack: 1.0, decay: 1.0, sustain: 1.0, release: 2.0 } },
        { name: 'Perc', type: 'auto', steps: [false, false, false, false, true, false, false, false, false, false, false, false, true, false, false, false], pitch: [36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36], volume: [0.4, 0.4, 0.4, 0.4, 0.4, 0.4, 0.4, 0.4, 0.4, 0.4, 0.4, 0.4, 0.4, 0.4, 0.4, 0.4], probability: new Array(16).fill(0.5), duration: new Array(16).fill(0.2), adsr: { attack: 0.1, decay: 0.5, sustain: 0.1, release: 0.5 } }
      ]
    }
  },
  {
    name: "Industrial Pulse",
    description: "Sawtooth drones with a heavy, distorted rhythmic sequence and aggressive LFO.",
    settings: {
      isDroneEnabled: true,
      isDroneSequencerEnabled: true,
      droneMasterVolume: 0.45,
      droneFilterCutoff: 600,
      droneFilterResonance: 3,
      droneSpread: 0.1,
      droneLfoFreq: 2.0,
      droneLfoAmount: 400,
      droneLfoTarget: 'cutoff',
      droneSaturation: 0.3,
      droneReverbSend: 0.4,
      droneSubAmount: 0.4,
      droneVoices: [
        { type: 'sawtooth', freq: 41.2, volume: 0.5, detune: 8, pan: -0.4, adsr: { attack: 0.3, decay: 0.3, sustain: 0.7, release: 0.8 } },
        { type: 'sawtooth', freq: 41.2, volume: 0.5, detune: -8, pan: 0.4, adsr: { attack: 0.3, decay: 0.3, sustain: 0.7, release: 0.8 } },
        { type: 'triangle', freq: 82.41, volume: 0.4, detune: 4, pan: -0.2, adsr: { attack: 0.4, decay: 0.4, sustain: 0.6, release: 1.0 } },
        { type: 'sine', freq: 123.47, volume: 0.3, detune: 0, pan: 0.2, adsr: { attack: 0.5, decay: 0.5, sustain: 0.5, release: 1.2 } }
      ],
      droneSequencerBpm: 100,
      droneSequencerSwing: 0.2,
      droneSequencerLinkToMatrix: true,
      droneSequencerVoices: [
        { name: 'Sub', type: 'sine', steps: [true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true], pitch: [28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28], volume: [1.0, 0.8, 1.0, 0.8, 1.0, 0.8, 1.0, 0.8, 1.0, 0.8, 1.0, 0.8, 1.0, 0.8, 1.0, 0.8], probability: new Array(16).fill(1.0), duration: new Array(16).fill(0.1), adsr: { attack: 0.01, decay: 0.1, sustain: 0.5, release: 0.1 } },
        { name: 'Bass', type: 'sawtooth', steps: [true, false, true, false, true, false, true, false, true, false, true, false, true, false, true, false], pitch: [40, 40, 40, 40, 40, 40, 40, 40, 40, 40, 40, 40, 40, 40, 40, 40], volume: [0.9, 0.5, 0.9, 0.5, 0.9, 0.5, 0.9, 0.5, 0.9, 0.5, 0.9, 0.5, 0.9, 0.5, 0.9, 0.5], probability: new Array(16).fill(1.0), duration: new Array(16).fill(0.1), adsr: { attack: 0.01, decay: 0.1, sustain: 0.4, release: 0.1 } },
        { name: 'Lead', type: 'square', steps: [false, false, false, false, true, false, false, false, false, false, false, false, true, false, false, false], pitch: [52, 52, 52, 52, 55, 55, 55, 55, 52, 52, 52, 52, 55, 55, 55, 55], volume: [0.7, 0.5, 0.7, 0.5, 0.7, 0.5, 0.7, 0.5, 0.7, 0.5, 0.7, 0.5, 0.7, 0.5, 0.7, 0.5], probability: new Array(16).fill(0.8), duration: new Array(16).fill(0.2), adsr: { attack: 0.05, decay: 0.2, sustain: 0.3, release: 0.2 } },
        { name: 'Perc', type: 'auto', steps: [true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true], pitch: [36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36], volume: [0.6, 0.4, 0.6, 0.4, 0.6, 0.4, 0.6, 0.4, 0.6, 0.4, 0.6, 0.4, 0.6, 0.4, 0.6, 0.4], probability: new Array(16).fill(0.6), duration: new Array(16).fill(0.05), adsr: { attack: 0.005, decay: 0.03, sustain: 0.0, release: 0.03 } }
      ]
    }
  },
  {
    name: "Ethereal Waves",
    description: "Wide spread oscillators with slow volume LFO and probabilistic sequencing.",
    settings: {
      isDroneEnabled: true,
      isDroneSequencerEnabled: true,
      droneMasterVolume: 0.5,
      droneFilterCutoff: 3000,
      droneFilterResonance: 1.5,
      droneSpread: 0.8,
      droneLfoFreq: 0.1,
      droneLfoAmount: 0.8,
      droneLfoTarget: 'volume',
      droneSaturation: 0.3,
      droneReverbSend: 0.6,
      droneSubAmount: 0.2,
      droneVoices: [
        { type: 'sine', freq: 220, volume: 0.5, detune: 0, pan: -0.8, adsr: { attack: 4.0, decay: 2.0, sustain: 0.8, release: 5.0 } },
        { type: 'sine', freq: 330, volume: 0.4, detune: 10, pan: 0.8, adsr: { attack: 5.0, decay: 2.5, sustain: 0.7, release: 6.0 } },
        { type: 'sine', freq: 440, volume: 0.3, detune: -10, pan: -0.4, adsr: { attack: 6.0, decay: 3.0, sustain: 0.6, release: 7.0 } },
        { type: 'sine', freq: 110, volume: 0.6, detune: 0, pan: 0.4, adsr: { attack: 3.0, decay: 1.5, sustain: 0.9, release: 4.0 } }
      ],
      droneSequencerBpm: 45,
      droneSequencerSwing: 0,
      droneSequencerLinkToMatrix: true,
      droneSequencerVoices: [
        { name: 'Lead', type: 'sine', steps: [true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true], pitch: [72, 74, 76, 79, 81, 84, 86, 88, 91, 93, 96, 98, 100, 103, 105, 108], volume: [0.3, 0.2, 0.3, 0.2, 0.3, 0.2, 0.3, 0.2, 0.3, 0.2, 0.3, 0.2, 0.3, 0.2, 0.3, 0.2], probability: [0.4, 0.2, 0.5, 0.3, 0.6, 0.4, 0.7, 0.5, 0.8, 0.6, 0.9, 0.7, 1.0, 0.8, 0.9, 0.7], duration: new Array(16).fill(1.0), adsr: { attack: 2.0, decay: 1.0, sustain: 1.0, release: 3.0 } },
        { name: 'Bass', type: 'sine', steps: [true, false, false, false, true, false, false, false, true, false, false, false, true, false, false, false], pitch: [48, 48, 48, 48, 48, 48, 48, 48, 48, 48, 48, 48, 48, 48, 48, 48], volume: [0.4, 0.3, 0.3, 0.3, 0.4, 0.3, 0.3, 0.3, 0.4, 0.3, 0.3, 0.3, 0.4, 0.3, 0.3, 0.3], probability: new Array(16).fill(1.0), duration: new Array(16).fill(0.8), adsr: { attack: 1.0, decay: 1.0, sustain: 0.8, release: 2.0 } },
        { name: 'Pad', type: 'sine', steps: [true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true], pitch: [60, 60, 60, 60, 60, 60, 60, 60, 60, 60, 60, 60, 60, 60, 60, 60], volume: [0.1, 0.1, 0.1, 0.1, 0.1, 0.1, 0.1, 0.1, 0.1, 0.1, 0.1, 0.1, 0.1, 0.1, 0.1, 0.1], probability: new Array(16).fill(0.6), duration: new Array(16).fill(1.0), adsr: { attack: 3.0, decay: 3.0, sustain: 1.0, release: 4.0 } },
        { name: 'Perc', type: 'auto', steps: [false, false, false, false, false, false, false, false, false, false, false, false, false, false, false, false], pitch: [36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36], volume: [0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2], probability: new Array(16).fill(0.3), duration: new Array(16).fill(0.1), adsr: { attack: 0.5, decay: 0.5, sustain: 0.1, release: 0.5 } }
      ]
    }
  },
  {
    name: "Cosmic Cathedral",
    description: "Wide reverby drone with slow arpeggiated sequencer and celestial sine waves.",
    settings: {
      isDroneEnabled: true,
      isDroneSequencerEnabled: true,
      droneMasterVolume: 0.45,
      droneFilterCutoff: 2200,
      droneFilterResonance: 2.5,
      droneSpread: 0.7,
      droneLfoFreq: 0.08,
      droneLfoAmount: 400,
      droneLfoTarget: 'cutoff',
      droneSaturation: 0.15,
      droneReverbSend: 0.9,
      droneSubAmount: 0.2,
      droneVoices: [
        { type: 'sine', freq: 130.81, volume: 0.5, detune: 3, pan: -0.6, adsr: { attack: 3.0, decay: 1.5, sustain: 0.8, release: 5.0 } },
        { type: 'sine', freq: 196.0, volume: 0.4, detune: -3, pan: 0.6, adsr: { attack: 3.5, decay: 2.0, sustain: 0.7, release: 5.5 } },
        { type: 'sine', freq: 261.63, volume: 0.3, detune: 5, pan: -0.3, adsr: { attack: 4.0, decay: 2.5, sustain: 0.6, release: 6.0 } },
        { type: 'triangle', freq: 65.41, volume: 0.6, detune: 0, pan: 0.3, adsr: { attack: 2.5, decay: 1.0, sustain: 0.9, release: 4.0 } }
      ],
      droneSequencerBpm: 70,
      droneSequencerSwing: 0.05,
      droneSequencerLinkToMatrix: true,
      droneSequencerVoices: [
        { name: 'Sub', type: 'sine', steps: [true, false, false, false, false, false, false, false, true, false, false, false, false, false, false, false], pitch: [36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36], volume: [0.6, 0.3, 0.3, 0.3, 0.3, 0.3, 0.3, 0.3, 0.6, 0.3, 0.3, 0.3, 0.3, 0.3, 0.3, 0.3], probability: new Array(16).fill(1.0), duration: new Array(16).fill(1.0), adsr: { attack: 0.8, decay: 0.5, sustain: 0.7, release: 1.5 } },
        { name: 'Bass', type: 'sine', steps: [false, false, false, false, true, false, false, false, false, false, false, false, true, false, false, false], pitch: [48, 48, 48, 48, 52, 52, 52, 52, 48, 48, 48, 48, 55, 55, 55, 55], volume: [0.4, 0.3, 0.3, 0.3, 0.5, 0.3, 0.3, 0.3, 0.4, 0.3, 0.3, 0.3, 0.5, 0.3, 0.3, 0.3], probability: new Array(16).fill(0.9), duration: new Array(16).fill(0.8), adsr: { attack: 0.5, decay: 0.4, sustain: 0.6, release: 1.0 } },
        { name: 'Lead', type: 'sine', steps: [true, false, true, false, true, false, true, false, true, false, true, false, true, false, true, false], pitch: [60, 60, 64, 64, 67, 67, 72, 72, 76, 76, 72, 72, 67, 67, 64, 64], volume: [0.25, 0.2, 0.25, 0.2, 0.25, 0.2, 0.25, 0.2, 0.25, 0.2, 0.25, 0.2, 0.25, 0.2, 0.25, 0.2], probability: new Array(16).fill(0.7), duration: new Array(16).fill(1.0), adsr: { attack: 1.5, decay: 1.0, sustain: 0.8, release: 2.5 } },
        { name: 'Perc', type: 'auto', steps: [false, false, false, false, false, false, false, false, false, false, false, false, false, false, false, false], pitch: [36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36], volume: [0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2], probability: new Array(16).fill(0.3), duration: new Array(16).fill(0.2), adsr: { attack: 0.3, decay: 0.3, sustain: 0.1, release: 0.5 } }
      ]
    }
  },
  {
    name: "Neon Underground",
    description: "Punchy sawtooth and square waves with fast glitchy sequencer and high saturation.",
    settings: {
      isDroneEnabled: true,
      isDroneSequencerEnabled: true,
      droneMasterVolume: 0.45,
      droneFilterCutoff: 1800,
      droneFilterResonance: 3,
      droneSpread: 0.1,
      droneLfoFreq: 2.0,
      droneLfoAmount: 350,
      droneLfoTarget: 'cutoff',
      droneSaturation: 0.3,
      droneReverbSend: 0.25,
      droneSubAmount: 0.35,
      droneVoices: [
        { type: 'sawtooth', freq: 55, volume: 0.45, detune: 5, pan: -0.3, adsr: { attack: 0.05, decay: 0.15, sustain: 0.6, release: 0.3 } },
        { type: 'triangle', freq: 55, volume: 0.4, detune: -5, pan: 0.3, adsr: { attack: 0.05, decay: 0.15, sustain: 0.6, release: 0.3 } },
        { type: 'sawtooth', freq: 110, volume: 0.3, detune: 6, pan: -0.5, adsr: { attack: 0.08, decay: 0.2, sustain: 0.5, release: 0.4 } },
        { type: 'sine', freq: 110, volume: 0.25, detune: -6, pan: 0.5, adsr: { attack: 0.08, decay: 0.2, sustain: 0.5, release: 0.4 } }
      ],
      droneSequencerBpm: 140,
      droneSequencerSwing: 0.15,
      droneSequencerLinkToMatrix: true,
      droneSequencerVoices: [
        { name: 'Sub', type: 'sine', steps: [true, false, false, true, false, false, true, false, true, false, false, true, false, false, true, false], pitch: [30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30], volume: [1.0, 0.5, 0.5, 0.8, 0.5, 0.5, 1.0, 0.5, 0.9, 0.5, 0.5, 0.8, 0.5, 0.5, 1.0, 0.5], probability: new Array(16).fill(1.0), duration: new Array(16).fill(0.1), adsr: { attack: 0.005, decay: 0.05, sustain: 0.3, release: 0.05 } },
        { name: 'Bass', type: 'square', steps: [true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true], pitch: [36, 36, 39, 36, 41, 36, 39, 36, 36, 36, 39, 36, 43, 36, 41, 36], volume: [0.8, 0.5, 0.7, 0.5, 0.8, 0.5, 0.7, 0.5, 0.8, 0.5, 0.7, 0.5, 0.9, 0.5, 0.7, 0.5], probability: new Array(16).fill(1.0), duration: new Array(16).fill(0.08), adsr: { attack: 0.005, decay: 0.03, sustain: 0.4, release: 0.03 } },
        { name: 'Lead', type: 'sawtooth', steps: [false, true, false, true, false, true, false, true, false, true, false, true, false, true, false, true], pitch: [48, 51, 48, 53, 48, 55, 48, 53, 48, 51, 48, 53, 48, 56, 48, 53], volume: [0.5, 0.6, 0.5, 0.7, 0.5, 0.6, 0.5, 0.7, 0.5, 0.6, 0.5, 0.7, 0.5, 0.8, 0.5, 0.7], probability: [1.0, 0.9, 1.0, 0.8, 1.0, 0.7, 1.0, 0.9, 1.0, 0.9, 1.0, 0.8, 1.0, 0.6, 1.0, 0.9], duration: new Array(16).fill(0.15), adsr: { attack: 0.005, decay: 0.05, sustain: 0.5, release: 0.08 } },
        { name: 'Perc', type: 'auto', steps: [true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true], pitch: [42, 38, 42, 38, 42, 38, 42, 38, 42, 38, 42, 38, 42, 38, 42, 38], volume: [0.5, 0.3, 0.5, 0.3, 0.5, 0.3, 0.5, 0.3, 0.5, 0.3, 0.5, 0.3, 0.5, 0.3, 0.5, 0.3], probability: [1.0, 0.5, 0.8, 0.4, 1.0, 0.5, 0.8, 0.4, 1.0, 0.5, 0.8, 0.4, 1.0, 0.5, 0.8, 0.4], duration: new Array(16).fill(0.03), adsr: { attack: 0.001, decay: 0.02, sustain: 0.0, release: 0.02 } }
      ]
    }
  },
  {
    name: "Frozen Tundra",
    description: "Sparse, cold sine tones with minimal sequencing and wide stereo field.",
    settings: {
      isDroneEnabled: true,
      isDroneSequencerEnabled: true,
      droneMasterVolume: 0.35,
      droneFilterCutoff: 350,
      droneFilterResonance: 3,
      droneSpread: 0.95,
      droneLfoFreq: 0.03,
      droneLfoAmount: 150,
      droneLfoTarget: 'cutoff',
      droneSaturation: 0.05,
      droneReverbSend: 0.85,
      droneSubAmount: 0.15,
      droneVoices: [
        { type: 'sine', freq: 73.42, volume: 0.4, detune: 1, pan: -0.9, adsr: { attack: 5.0, decay: 3.0, sustain: 0.7, release: 8.0 } },
        { type: 'sine', freq: 110.0, volume: 0.3, detune: -1, pan: 0.9, adsr: { attack: 6.0, decay: 3.5, sustain: 0.6, release: 9.0 } },
        { type: 'triangle', freq: 146.83, volume: 0.2, detune: 2, pan: -0.5, adsr: { attack: 7.0, decay: 4.0, sustain: 0.5, release: 10.0 } },
        { type: 'sine', freq: 55.0, volume: 0.5, detune: 0, pan: 0.0, adsr: { attack: 4.0, decay: 2.0, sustain: 0.8, release: 7.0 } }
      ],
      droneSequencerBpm: 50,
      droneSequencerSwing: 0,
      droneSequencerLinkToMatrix: true,
      droneSequencerVoices: [
        { name: 'Sub', type: 'sine', steps: [true, false, false, false, false, false, false, false, false, false, false, false, false, false, false, false], pitch: [36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36], volume: [0.5, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2], probability: new Array(16).fill(1.0), duration: new Array(16).fill(1.0), adsr: { attack: 1.5, decay: 1.0, sustain: 0.6, release: 3.0 } },
        { name: 'Bass', type: 'sine', steps: [false, false, false, false, false, false, false, false, true, false, false, false, false, false, false, false], pitch: [48, 48, 48, 48, 48, 48, 48, 48, 50, 50, 50, 50, 48, 48, 48, 48], volume: [0.3, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.35, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2], probability: new Array(16).fill(0.8), duration: new Array(16).fill(0.9), adsr: { attack: 1.0, decay: 0.8, sustain: 0.5, release: 2.0 } },
        { name: 'Pad', type: 'sine', steps: [true, false, false, false, false, false, false, false, true, false, false, false, false, false, false, false], pitch: [60, 60, 60, 60, 60, 60, 60, 60, 64, 64, 64, 64, 60, 60, 60, 60], volume: [0.15, 0.1, 0.1, 0.1, 0.1, 0.1, 0.1, 0.1, 0.15, 0.1, 0.1, 0.1, 0.1, 0.1, 0.1, 0.1], probability: new Array(16).fill(0.6), duration: new Array(16).fill(1.0), adsr: { attack: 3.0, decay: 2.0, sustain: 0.9, release: 5.0 } },
        { name: 'Perc', type: 'auto', steps: [false, false, false, false, false, false, false, false, false, false, false, false, true, false, false, false], pitch: [36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36], volume: [0.15, 0.1, 0.1, 0.1, 0.1, 0.1, 0.1, 0.1, 0.1, 0.1, 0.1, 0.1, 0.2, 0.1, 0.1, 0.1], probability: new Array(16).fill(0.4), duration: new Array(16).fill(0.3), adsr: { attack: 0.2, decay: 0.3, sustain: 0.1, release: 0.5 } }
      ]
    }
  },
  {
    name: "Volcanic Rumble",
    description: "Deep aggressive bass with driving rhythm, high saturation, and square/sawtooth waves.",
    settings: {
      isDroneEnabled: true,
      isDroneSequencerEnabled: true,
      droneMasterVolume: 0.45,
      droneFilterCutoff: 800,
      droneFilterResonance: 3,
      droneSpread: 0.06,
      droneLfoFreq: 1.0,
      droneLfoAmount: 300,
      droneLfoTarget: 'cutoff',
      droneSaturation: 0.25,
      droneReverbSend: 0.35,
      droneSubAmount: 0.45,
      droneVoices: [
        { type: 'sine', freq: 36.71, volume: 0.55, detune: 3, pan: -0.2, adsr: { attack: 0.15, decay: 0.3, sustain: 0.7, release: 0.6 } },
        { type: 'triangle', freq: 36.71, volume: 0.5, detune: -3, pan: 0.2, adsr: { attack: 0.15, decay: 0.3, sustain: 0.7, release: 0.6 } },
        { type: 'sine', freq: 73.42, volume: 0.35, detune: 5, pan: -0.4, adsr: { attack: 0.2, decay: 0.3, sustain: 0.6, release: 0.8 } },
        { type: 'triangle', freq: 55.0, volume: 0.4, detune: -2, pan: 0.4, adsr: { attack: 0.2, decay: 0.35, sustain: 0.65, release: 0.8 } }
      ],
      droneSequencerBpm: 110,
      droneSequencerSwing: 0.25,
      droneSequencerLinkToMatrix: true,
      droneSequencerVoices: [
        { name: 'Sub', type: 'sine', steps: [true, false, true, false, true, false, true, false, true, false, true, false, true, false, true, false], pitch: [24, 24, 24, 24, 24, 24, 24, 24, 24, 24, 24, 24, 24, 24, 24, 24], volume: [1.0, 0.6, 0.9, 0.6, 1.0, 0.6, 0.9, 0.6, 1.0, 0.6, 0.9, 0.6, 1.0, 0.6, 0.9, 0.6], probability: new Array(16).fill(1.0), duration: new Array(16).fill(0.15), adsr: { attack: 0.01, decay: 0.08, sustain: 0.4, release: 0.08 } },
        { name: 'Bass', type: 'sawtooth', steps: [true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true], pitch: [36, 36, 36, 36, 38, 38, 38, 38, 36, 36, 36, 36, 41, 41, 41, 41], volume: [0.9, 0.6, 0.8, 0.6, 0.9, 0.6, 0.8, 0.6, 0.9, 0.6, 0.8, 0.6, 1.0, 0.7, 0.9, 0.6], probability: new Array(16).fill(1.0), duration: new Array(16).fill(0.1), adsr: { attack: 0.01, decay: 0.06, sustain: 0.5, release: 0.06 } },
        { name: 'Lead', type: 'square', steps: [false, false, false, true, false, false, false, true, false, false, false, true, false, false, true, true], pitch: [48, 48, 48, 48, 48, 48, 48, 51, 48, 48, 48, 53, 48, 48, 48, 48], volume: [0.5, 0.4, 0.5, 0.7, 0.5, 0.4, 0.5, 0.7, 0.5, 0.4, 0.5, 0.8, 0.5, 0.4, 0.7, 0.7], probability: new Array(16).fill(0.9), duration: new Array(16).fill(0.12), adsr: { attack: 0.01, decay: 0.08, sustain: 0.4, release: 0.1 } },
        { name: 'Perc', type: 'auto', steps: [true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true], pitch: [36, 40, 36, 40, 36, 40, 36, 40, 36, 40, 36, 40, 36, 40, 36, 40], volume: [0.7, 0.4, 0.6, 0.4, 0.7, 0.4, 0.6, 0.4, 0.7, 0.4, 0.6, 0.4, 0.7, 0.4, 0.6, 0.4], probability: [1.0, 0.7, 0.9, 0.6, 1.0, 0.7, 0.9, 0.6, 1.0, 0.7, 0.9, 0.6, 1.0, 0.7, 0.9, 0.6], duration: new Array(16).fill(0.04), adsr: { attack: 0.002, decay: 0.02, sustain: 0.0, release: 0.02 } }
      ]
    }
  },
  {
    name: "Stellar Nursery",
    description: "Ethereal high-frequency tones with probabilistic sequencing and gentle sine/triangle blend.",
    settings: {
      isDroneEnabled: true,
      isDroneSequencerEnabled: true,
      droneMasterVolume: 0.4,
      droneFilterCutoff: 3200,
      droneFilterResonance: 1.8,
      droneSpread: 0.85,
      droneLfoFreq: 0.12,
      droneLfoAmount: 0.6,
      droneLfoTarget: 'pan',
      droneSaturation: 0.1,
      droneReverbSend: 0.75,
      droneSubAmount: 0.1,
      droneVoices: [
        { type: 'sine', freq: 523.25, volume: 0.35, detune: 4, pan: -0.7, adsr: { attack: 3.0, decay: 2.0, sustain: 0.7, release: 5.0 } },
        { type: 'triangle', freq: 659.25, volume: 0.25, detune: -4, pan: 0.7, adsr: { attack: 3.5, decay: 2.5, sustain: 0.6, release: 5.5 } },
        { type: 'sine', freq: 783.99, volume: 0.2, detune: 7, pan: -0.4, adsr: { attack: 4.0, decay: 3.0, sustain: 0.5, release: 6.0 } },
        { type: 'triangle', freq: 392.0, volume: 0.4, detune: -2, pan: 0.4, adsr: { attack: 2.5, decay: 1.5, sustain: 0.8, release: 4.5 } }
      ],
      droneSequencerBpm: 90,
      droneSequencerSwing: 0,
      droneSequencerLinkToMatrix: true,
      droneSequencerVoices: [
        { name: 'Sub', type: 'sine', steps: [true, false, false, false, false, false, false, false, true, false, false, false, false, false, false, false], pitch: [48, 48, 48, 48, 48, 48, 48, 48, 48, 48, 48, 48, 48, 48, 48, 48], volume: [0.4, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.4, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2], probability: new Array(16).fill(0.8), duration: new Array(16).fill(1.0), adsr: { attack: 0.8, decay: 0.5, sustain: 0.6, release: 1.5 } },
        { name: 'Bass', type: 'triangle', steps: [false, false, true, false, false, false, true, false, false, false, true, false, false, false, true, false], pitch: [60, 60, 64, 60, 60, 60, 67, 60, 60, 60, 64, 60, 60, 60, 72, 60], volume: [0.2, 0.2, 0.3, 0.2, 0.2, 0.2, 0.3, 0.2, 0.2, 0.2, 0.3, 0.2, 0.2, 0.2, 0.35, 0.2], probability: new Array(16).fill(0.7), duration: new Array(16).fill(0.8), adsr: { attack: 0.5, decay: 0.4, sustain: 0.5, release: 1.0 } },
        { name: 'Lead', type: 'sine', steps: [true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true], pitch: [72, 76, 79, 84, 79, 76, 72, 67, 72, 76, 79, 84, 88, 84, 79, 76], volume: [0.2, 0.15, 0.2, 0.15, 0.2, 0.15, 0.2, 0.15, 0.2, 0.15, 0.2, 0.15, 0.25, 0.15, 0.2, 0.15], probability: [0.5, 0.3, 0.6, 0.4, 0.7, 0.3, 0.5, 0.2, 0.6, 0.4, 0.7, 0.5, 0.8, 0.3, 0.5, 0.4], duration: new Array(16).fill(1.0), adsr: { attack: 1.5, decay: 1.0, sustain: 0.8, release: 2.5 } },
        { name: 'Perc', type: 'auto', steps: [false, false, false, true, false, false, false, true, false, false, false, true, false, false, false, true], pitch: [36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36], volume: [0.15, 0.1, 0.1, 0.2, 0.1, 0.1, 0.1, 0.2, 0.1, 0.1, 0.1, 0.2, 0.1, 0.1, 0.1, 0.25], probability: [0.3, 0.2, 0.2, 0.6, 0.3, 0.2, 0.2, 0.6, 0.3, 0.2, 0.2, 0.6, 0.3, 0.2, 0.2, 0.7], duration: new Array(16).fill(0.15), adsr: { attack: 0.1, decay: 0.2, sustain: 0.1, release: 0.3 } }
      ]
    }
  },
  {
    name: "Warm Embrace",
    description: "Gentle sine chord with lush harmony and soft LFO movement.",
    settings: {
      isDroneEnabled: true, isDroneSequencerEnabled: false,
      droneMasterVolume: 0.4, droneFilterCutoff: 1500, droneFilterResonance: 1.5,
      droneSpread: 0.6, droneLfoFreq: 0.08, droneLfoAmount: 200, droneLfoTarget: 'cutoff',
      droneSaturation: 0.1, droneReverbSend: 0.7, droneSubAmount: 0.2,
      droneVoices: [
        { type: 'sine', freq: 130.81, volume: 0.5, detune: 1, pan: -0.3, adsr: { attack: 3.0, decay: 1.5, sustain: 0.85, release: 4.0 } },
        { type: 'sine', freq: 164.81, volume: 0.4, detune: -1, pan: 0.3, adsr: { attack: 3.5, decay: 2.0, sustain: 0.8, release: 4.5 } },
        { type: 'sine', freq: 196.0, volume: 0.35, detune: 2, pan: -0.5, adsr: { attack: 4.0, decay: 2.5, sustain: 0.75, release: 5.0 } },
        { type: 'triangle', freq: 261.63, volume: 0.25, detune: 0, pan: 0.5, adsr: { attack: 4.5, decay: 3.0, sustain: 0.7, release: 5.5 } }
      ],
      droneSequencerBpm: 60, droneSequencerSwing: 0, droneSequencerLinkToMatrix: true,
      droneSequencerVoices: [
        { name: 'Sub', type: 'sine', steps: new Array(16).fill(false), pitch: new Array(16).fill(36), volume: new Array(16).fill(0.3), probability: new Array(16).fill(1.0), duration: new Array(16).fill(1.0), adsr: { attack: 0.5, decay: 0.3, sustain: 0.5, release: 1.0 } },
        { name: 'Bass', type: 'sine', steps: new Array(16).fill(false), pitch: new Array(16).fill(48), volume: new Array(16).fill(0.2), probability: new Array(16).fill(1.0), duration: new Array(16).fill(1.0), adsr: { attack: 0.3, decay: 0.2, sustain: 0.4, release: 0.5 } },
        { name: 'Pad', type: 'sine', steps: new Array(16).fill(false), pitch: new Array(16).fill(60), volume: new Array(16).fill(0.1), probability: new Array(16).fill(1.0), duration: new Array(16).fill(1.0), adsr: { attack: 1.0, decay: 0.5, sustain: 0.8, release: 1.5 } },
        { name: 'Perc', type: 'auto', steps: new Array(16).fill(false), pitch: new Array(16).fill(36), volume: new Array(16).fill(0.1), probability: new Array(16).fill(1.0), duration: new Array(16).fill(0.5), adsr: { attack: 0.05, decay: 0.1, sustain: 0.1, release: 0.2 } }
      ]
    }
  },
  {
    name: "Ocean Lullaby",
    description: "Gentle wave-like sine oscillations with slow pan LFO and wide stereo.",
    settings: {
      isDroneEnabled: true, isDroneSequencerEnabled: true,
      droneMasterVolume: 0.35, droneFilterCutoff: 1000, droneFilterResonance: 2,
      droneSpread: 0.9, droneLfoFreq: 0.05, droneLfoAmount: 0.7, droneLfoTarget: 'pan',
      droneSaturation: 0.05, droneReverbSend: 0.85, droneSubAmount: 0.15,
      droneVoices: [
        { type: 'sine', freq: 110, volume: 0.45, detune: 2, pan: -0.6, adsr: { attack: 4.0, decay: 2.0, sustain: 0.8, release: 5.0 } },
        { type: 'sine', freq: 164.81, volume: 0.35, detune: -2, pan: 0.6, adsr: { attack: 5.0, decay: 2.5, sustain: 0.7, release: 6.0 } },
        { type: 'triangle', freq: 220, volume: 0.25, detune: 3, pan: -0.3, adsr: { attack: 6.0, decay: 3.0, sustain: 0.6, release: 7.0 } },
        { type: 'sine', freq: 82.41, volume: 0.55, detune: 0, pan: 0.0, adsr: { attack: 3.0, decay: 1.5, sustain: 0.9, release: 4.0 } }
      ],
      droneSequencerBpm: 55, droneSequencerSwing: 0, droneSequencerLinkToMatrix: true,
      droneSequencerVoices: [
        { name: 'Sub', type: 'sine', steps: [true, false, false, false, false, false, false, false, true, false, false, false, false, false, false, false], pitch: new Array(16).fill(36), volume: [0.4, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.4, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2], probability: new Array(16).fill(1.0), duration: new Array(16).fill(1.0), adsr: { attack: 1.0, decay: 0.5, sustain: 0.7, release: 2.0 } },
        { name: 'Wave', type: 'sine', steps: [true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true], pitch: [48, 50, 52, 55, 57, 55, 52, 50, 48, 50, 52, 55, 57, 55, 52, 50], volume: new Array(16).fill(0.15), probability: new Array(16).fill(0.7), duration: new Array(16).fill(0.8), adsr: { attack: 1.5, decay: 1.0, sustain: 0.8, release: 2.5 } },
        { name: 'Chime', type: 'triangle', steps: [false, false, false, true, false, false, false, true, false, false, false, true, false, false, false, true], pitch: [72, 72, 72, 76, 72, 72, 72, 79, 72, 72, 72, 76, 72, 72, 72, 72], volume: new Array(16).fill(0.1), probability: new Array(16).fill(0.4), duration: new Array(16).fill(0.3), adsr: { attack: 0.05, decay: 0.3, sustain: 0.2, release: 0.8 } },
        { name: 'Perc', type: 'auto', steps: new Array(16).fill(false), pitch: new Array(16).fill(36), volume: new Array(16).fill(0.1), probability: new Array(16).fill(0.3), duration: new Array(16).fill(0.2), adsr: { attack: 0.1, decay: 0.2, sustain: 0.1, release: 0.3 } }
      ]
    }
  },
  {
    name: "Healing Bells",
    description: "Pure harmonic sine tones with bell-like intervals and gentle reverb.",
    settings: {
      isDroneEnabled: true, isDroneSequencerEnabled: true,
      droneMasterVolume: 0.35, droneFilterCutoff: 3500, droneFilterResonance: 1,
      droneSpread: 0.7, droneLfoFreq: 0.06, droneLfoAmount: 100, droneLfoTarget: 'cutoff',
      droneSaturation: 0.05, droneReverbSend: 0.9, droneSubAmount: 0.1,
      droneVoices: [
        { type: 'sine', freq: 261.63, volume: 0.4, detune: 0, pan: -0.5, adsr: { attack: 3.0, decay: 2.0, sustain: 0.7, release: 5.0 } },
        { type: 'sine', freq: 329.63, volume: 0.35, detune: 1, pan: 0.5, adsr: { attack: 3.5, decay: 2.5, sustain: 0.65, release: 5.5 } },
        { type: 'sine', freq: 392.0, volume: 0.3, detune: -1, pan: -0.3, adsr: { attack: 4.0, decay: 3.0, sustain: 0.6, release: 6.0 } },
        { type: 'sine', freq: 523.25, volume: 0.2, detune: 0, pan: 0.3, adsr: { attack: 4.5, decay: 3.5, sustain: 0.55, release: 6.5 } }
      ],
      droneSequencerBpm: 70, droneSequencerSwing: 0, droneSequencerLinkToMatrix: true,
      droneSequencerVoices: [
        { name: 'Root', type: 'sine', steps: [true, false, false, false, false, false, false, false, true, false, false, false, false, false, false, false], pitch: new Array(16).fill(48), volume: [0.5, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.5, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2], probability: new Array(16).fill(1.0), duration: new Array(16).fill(1.0), adsr: { attack: 0.8, decay: 0.5, sustain: 0.7, release: 1.5 } },
        { name: 'Bell 1', type: 'sine', steps: [false, false, true, false, false, false, true, false, false, false, true, false, false, false, true, false], pitch: [60, 60, 64, 60, 60, 60, 67, 60, 60, 60, 64, 60, 60, 60, 72, 60], volume: new Array(16).fill(0.2), probability: new Array(16).fill(0.7), duration: new Array(16).fill(0.5), adsr: { attack: 0.02, decay: 0.5, sustain: 0.3, release: 1.5 } },
        { name: 'Bell 2', type: 'sine', steps: [false, false, false, true, false, false, false, true, false, false, false, true, false, false, false, true], pitch: [67, 67, 67, 72, 67, 67, 67, 76, 67, 67, 67, 72, 67, 67, 67, 67], volume: new Array(16).fill(0.15), probability: new Array(16).fill(0.5), duration: new Array(16).fill(0.4), adsr: { attack: 0.01, decay: 0.4, sustain: 0.2, release: 1.2 } },
        { name: 'Perc', type: 'auto', steps: new Array(16).fill(false), pitch: new Array(16).fill(36), volume: new Array(16).fill(0.1), probability: new Array(16).fill(0.2), duration: new Array(16).fill(0.2), adsr: { attack: 0.05, decay: 0.1, sustain: 0.1, release: 0.3 } }
      ]
    }
  },
  {
    name: "Starlit Canopy",
    description: "Twinkling high-frequency tones beneath a warm low drone blanket.",
    settings: {
      isDroneEnabled: true, isDroneSequencerEnabled: true,
      droneMasterVolume: 0.4, droneFilterCutoff: 2800, droneFilterResonance: 1.5,
      droneSpread: 0.8, droneLfoFreq: 0.04, droneLfoAmount: 0.5, droneLfoTarget: 'volume',
      droneSaturation: 0.08, droneReverbSend: 0.8, droneSubAmount: 0.2,
      droneVoices: [
        { type: 'sine', freq: 65.41, volume: 0.6, detune: 1, pan: -0.2, adsr: { attack: 3.0, decay: 1.5, sustain: 0.85, release: 4.0 } },
        { type: 'sine', freq: 130.81, volume: 0.4, detune: -1, pan: 0.2, adsr: { attack: 3.5, decay: 2.0, sustain: 0.8, release: 4.5 } },
        { type: 'triangle', freq: 196.0, volume: 0.3, detune: 2, pan: -0.4, adsr: { attack: 4.0, decay: 2.5, sustain: 0.7, release: 5.0 } },
        { type: 'sine', freq: 261.63, volume: 0.2, detune: 0, pan: 0.4, adsr: { attack: 4.5, decay: 3.0, sustain: 0.65, release: 5.5 } }
      ],
      droneSequencerBpm: 80, droneSequencerSwing: 0, droneSequencerLinkToMatrix: true,
      droneSequencerVoices: [
        { name: 'Bass', type: 'sine', steps: [true, false, false, false, true, false, false, false, true, false, false, false, true, false, false, false], pitch: new Array(16).fill(36), volume: [0.5, 0.3, 0.3, 0.3, 0.5, 0.3, 0.3, 0.3, 0.5, 0.3, 0.3, 0.3, 0.5, 0.3, 0.3, 0.3], probability: new Array(16).fill(1.0), duration: new Array(16).fill(0.8), adsr: { attack: 0.3, decay: 0.3, sustain: 0.5, release: 0.8 } },
        { name: 'Pad', type: 'sine', steps: [true, false, false, false, false, false, false, false, true, false, false, false, false, false, false, false], pitch: [48, 48, 48, 48, 48, 48, 48, 48, 52, 52, 52, 52, 52, 52, 52, 52], volume: new Array(16).fill(0.2), probability: new Array(16).fill(0.8), duration: new Array(16).fill(1.0), adsr: { attack: 2.0, decay: 1.0, sustain: 0.8, release: 3.0 } },
        { name: 'Twinkle', type: 'sine', steps: [true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true], pitch: [72, 79, 84, 76, 72, 84, 79, 76, 72, 79, 84, 76, 72, 84, 79, 76], volume: new Array(16).fill(0.1), probability: [0.3, 0.2, 0.4, 0.2, 0.3, 0.4, 0.2, 0.3, 0.3, 0.2, 0.4, 0.2, 0.3, 0.4, 0.2, 0.3], duration: new Array(16).fill(0.2), adsr: { attack: 0.01, decay: 0.2, sustain: 0.1, release: 0.5 } },
        { name: 'Perc', type: 'auto', steps: [false, false, false, false, false, false, false, false, false, false, false, false, true, false, false, false], pitch: new Array(16).fill(36), volume: new Array(16).fill(0.1), probability: new Array(16).fill(0.3), duration: new Array(16).fill(0.15), adsr: { attack: 0.05, decay: 0.15, sustain: 0.1, release: 0.3 } }
      ]
    }
  }
];
