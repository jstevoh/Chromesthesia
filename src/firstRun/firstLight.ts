import { Sunrise } from 'lucide-react';

// The patch a first visit plays (PLAN 24, roadmap 1.26), made for the demo picture. The
// points stand in a row across the picture and rise and fall as a slow wave, so it is
// plain to see what is being read; hue picks the note, in C pentatonic, and anything dark
// is silent, so stars, sun and water start and stop notes as the wave crosses them.
export const FIRST_LIGHT = {
  name: 'First Light',
  description: 'A slow wave of points rises and falls through the picture; each colour is a note.',
  icon: Sunrise,
  settings: {
    baseFreq: 130.81, freqRange: 523.25, freqMod: 200, ampMod: 0.9, cutoffMod: 3500, qMod: 2,
    scanSpeed: 0.6, scanScale: 1.0, scanCenterX: 0.5, scanCenterY: 0.5,
    formulaX: 'w*0.08 + (i + 0.5) / n * w*0.84', formulaY: 'h/2 + Math.sin(t*0.9 + i*0.55) * h*0.3',
    activePreset: 0, enabledVoices: new Array(16).fill(true) as boolean[], isSequencerEnabled: false, bpm: 72,
    scaleName: 'Pentatonic Major' as const, rootNoteIndex: 0, isEvolving: false, mutationAmount: 0.05,
    sequenceLength: 32, quantizeAmount: 1.0,
    pitchMode: 'octaves' as const, colourMode: 'oklab' as const, scaleLock: true, glide: 0.04, pitchModSemis: 12,
    loudnessContour: 0.7, autoLevel: true, triggerThreshold: 0.4,
    characterEffect: 'sweeten' as const, movementEffect: 'vibrato' as const,
    diffusionEffect: 'space' as const, textureEffect: 'filter' as const,
    characterParams: { compression: 0.4, warmth: 0.5, bass: 0.5 },
    movementParams: { rate: 0.25, depth: 0.12 },
    diffusionParams: { size: 0.8, decay: 0.8, brightness: 0.6, mix: 0.5, predelay: 0.2 },
    textureParams: { cutoff: 0.275, resonance: 0.1, mode: 0.0 },
    adsr: { attack: 0.08, decay: 0.3, sustain: 0.75, release: 0.9 },
  },
};

/** The points' colours over the demo picture: sunlight, white and lake. */
export const FIRST_LIGHT_PALETTE = ['#ffd98a', '#ffffff', '#6fe3e1'];

/** The drone patch and sequencer preset that wait behind their buttons, both in C pentatonic. */
export const FIRST_LIGHT_COMPANIONS = { drone: 'Warm Embrace', sequencer: 'Gentle Cascade' };
