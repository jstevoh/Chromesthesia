import { Cable, CircleDot, Bell, Waves, Guitar, Activity, Music, Mountain } from 'lucide-react';
import type { ScaleName } from '../lib/perceptual';
import type { RackSettings } from './settings';

// The Rack's showcase patches (PLAN 27). Each is a small modular system: a voice, a space,
// a scale, and a path through the picture slow enough that every note has room to ring.

const only = (...on: number[]) => Array.from({ length: 16 }, (_, i) => on.includes(i));

interface Look {
  baseFreq: number; freqRange: number; scale: ScaleName; root: number; voices: boolean[];
  x: string; y: string; speed: number; threshold?: number; bpm?: number; steps?: boolean; semis?: number;
}

const patch = (name: string, description: string, icon: typeof Cable, l: Look, rack: RackSettings) => ({
  name, description, icon,
  settings: {
    baseFreq: l.baseFreq, freqRange: l.freqRange, freqMod: 200, ampMod: 1, cutoffMod: 3500, qMod: 2,
    scanSpeed: l.speed, scanScale: 1, scanCenterX: 0.5, scanCenterY: 0.5, formulaX: l.x, formulaY: l.y,
    activePreset: 0, enabledVoices: l.voices, isSequencerEnabled: l.steps ?? false, bpm: l.bpm ?? 72,
    scaleName: l.scale, rootNoteIndex: l.root, isEvolving: false, mutationAmount: 0.05, sequenceLength: 32, quantizeAmount: 1,
    pitchMode: 'octaves' as const, colourMode: 'oklab' as const, scaleLock: true, glide: 0.04, pitchModSemis: l.semis ?? 12,
    loudnessContour: 0.6, autoLevel: true, triggerThreshold: l.threshold ?? 0.3,
    characterEffect: 'none' as const, movementEffect: 'none' as const, diffusionEffect: 'none' as const, textureEffect: 'none' as const,
    characterParams: {}, movementParams: {}, diffusionParams: {}, textureParams: {},
    adsr: { attack: 0.08, decay: 0.3, sustain: 0.75, release: 0.9 },
    rack,
  },
});

const ROW = 'w*0.06 + (i + 0.5) / n * w*0.88';

export const RACK_PATCHES = [
  patch('Low Gate Garden', 'Folded sines through low pass gates: soft wooden pings over a slow folded bass.', CircleDot,
    { baseFreq: 73.42, freqRange: 587.33, scale: 'Pentatonic Minor', root: 2, voices: only(1, 3, 5, 7, 9, 13), x: ROW, y: 'h*0.5 + Math.sin(t*0.5 + i*1.9) * h*0.36', speed: 0.45 },
    { model: 'fold', bed: 'fold', timbre: 0.5, tone: 0.6, attack: 0, decay: 0.55, hold: 0, body: 0.35, drift: 0.4, level: 0.75, strum: 0.6, space: 0.35, size: 0.6, shimmer: 0, echo: 0.32, echoTime: 0.417, echoFeedback: 0.5 }),
  patch('Slow Voltage', 'Two saws a voice through a warm ladder filter, opening and closing with the light.', Waves,
    { baseFreq: 65.41, freqRange: 392, scale: 'Dorian', root: 0, voices: only(2, 5, 8, 11, 14), x: ROW, y: 'h*0.5 + Math.sin(t*0.3 + i*0.7) * h*0.34', speed: 0.3, threshold: 0.2 },
    { model: 'ladder', bed: 'none', timbre: 0.42, tone: 0.48, attack: 0.65, decay: 0.75, hold: 0.8, body: 0.6, drift: 0.7, level: 0.5, strum: 0.8, space: 0.45, size: 0.75, shimmer: 0, echo: 0.1, echoTime: 0.6, echoFeedback: 0.4 }),
  patch('Glass Strings', 'Plucked strings that ring into each other, strummed as the points cross the picture.', Guitar,
    { baseFreq: 110, freqRange: 659.26, scale: 'Pentatonic Major', root: 9, voices: only(0, 2, 4, 6, 8, 10, 13), x: ROW, y: 'h*0.5 + Math.sin(t*0.6 + i*0.8) * h*0.36', speed: 0.4 },
    { model: 'string', bed: 'ladder', timbre: 0.36, tone: 0.5, attack: 0, decay: 0.7, hold: 0, body: 0.6, drift: 0.2, level: 0.85, strum: 1, space: 0.45, size: 0.7, shimmer: 0.15, echo: 0.2, echoTime: 0.5, echoFeedback: 0.4 }),
  patch('Temple Metal', 'Struck metal with partials no harmonic bell has, in a very large room.', Bell,
    { baseFreq: 130.81, freqRange: 523.25, scale: 'Phrygian', root: 5, voices: only(1, 4, 7, 10, 14), x: 'w/2 + Math.cos(t*0.4 + i*1.3) * w*0.4', y: 'h/2 + Math.sin(t*0.31 + i*1.3) * h*0.38', speed: 0.35 },
    { model: 'bell', bed: 'fold', timbre: 0.8, tone: 0.75, attack: 0, decay: 0.75, hold: 0, body: 0.8, drift: 0.3, level: 0.5, strum: 1, space: 0.55, size: 0.9, shimmer: 0, echo: 0, echoTime: 0.5, echoFeedback: 0.3 }),
  patch('Folded Drone', 'A few low sines folded further and further, never quite repeating.', Mountain,
    { baseFreq: 73.42, freqRange: 220, scale: 'Pentatonic Minor', root: 2, voices: only(3, 7, 11, 15), x: 'w/2 + Math.sin(t*0.21 + i*1.7) * w*0.42', y: 'h/2 + Math.cos(t*0.17 + i*2.3) * h*0.4', speed: 0.3, threshold: 0.12, semis: 7 },
    { model: 'fold', bed: 'none', timbre: 0.78, tone: 0.62, attack: 0.7, decay: 0.8, hold: 0.85, body: 0.5, drift: 1, level: 0.42, strum: 0.5, space: 0.4, size: 0.85, shimmer: 0, echo: 0.15, echoTime: 0.75, echoFeedback: 0.5 }),
  patch('Bowed Horizon', 'Strings kept ringing by a soft bow, with an octave of light in the reverb.', Activity,
    { baseFreq: 98, freqRange: 392, scale: 'Lydian', root: 7, voices: only(1, 4, 7, 10, 13), x: ROW, y: 'h*0.45 + Math.sin(t*0.25 + i*0.5) * h*0.3', speed: 0.3, threshold: 0.2 },
    { model: 'string', bed: 'none', timbre: 0.15, tone: 0.4, attack: 0.5, decay: 0.85, hold: 0.9, body: 0.8, drift: 0.5, level: 0.5, strum: 1, space: 0.6, size: 0.9, shimmer: 0.45, echo: 0, echoTime: 0.5, echoFeedback: 0.3 }),
  patch('Ladder Steps', 'Sixteenth notes through a biting ladder filter, chosen by the picture.', Cable,
    { baseFreq: 110, freqRange: 330, scale: 'Minor', root: 9, voices: only(4, 11), x: 'w * ((t*0.13 + i*0.31) % 1)', y: 'h*0.5 + Math.sin(t*2.1 + i*1.1) * h*0.4', speed: 1, bpm: 112, steps: true, threshold: 0.25, semis: 19 },
    { model: 'ladder', bed: 'none', timbre: 0.78, tone: 0.5, attack: 0, decay: 0.45, hold: 0, body: 0.4, drift: 0.3, level: 0.64, strum: 0, space: 0.22, size: 0.45, shimmer: 0, echo: 0.35, echoTime: 0.402, echoFeedback: 0.5 }),
  patch('Music Box Weather', 'Small harmonic bells rolled across the sky, a held pad below.', Music,
    { baseFreq: 130.81, freqRange: 1046.5, scale: 'Pentatonic Major', root: 0, voices: only(0, 2, 3, 5, 7, 9, 14), x: ROW, y: 'h*0.42 + Math.sin(t*0.45 + i*2.4) * h*0.38', speed: 0.45 },
    { model: 'bell', bed: 'ladder', timbre: 0.12, tone: 0.65, attack: 0, decay: 0.55, hold: 0, body: 0.6, drift: 0.2, level: 1, strum: 0.8, space: 0.5, size: 0.75, shimmer: 0.35, echo: 0.3, echoTime: 0.45, echoFeedback: 0.45 }),
  // Patched with cables: these play themselves, and no bar comes round twice.
  patch('Krell Garden', 'Random voltages choose how far each note folds and how long it rings.', Cable,
    { baseFreq: 82.41, freqRange: 659.26, scale: 'Pentatonic Minor', root: 4, voices: only(1, 4, 6, 9, 11, 14), x: 'w/2 + Math.sin(t*0.37 + i*2.1) * w*0.42', y: 'h/2 + Math.cos(t*0.29 + i*1.4) * h*0.4', speed: 0.45 },
    { model: 'fold', bed: 'none', timbre: 0.45, tone: 0.5, attack: 0, decay: 0.5, hold: 0, body: 0.4, drift: 0.5, level: 0.7, strum: 0.8, space: 0.45, size: 0.8, shimmer: 0.1, echo: 0.25, echoTime: 0.52, echoFeedback: 0.5,
      cables: [{ from: 'steps', to: 'timbre', amount: 0.45 }, { from: 'steps', to: 'decay', amount: 0.4 }, { from: 'light', to: 'tone', amount: 0.3 }, { from: 'slow', to: 'echo', amount: 0.25 }], rate: 0.55 }),
  patch('Weather Machine', 'A ladder pad whose filter follows a slow random wind; the light brings in the low octave.', Waves,
    { baseFreq: 65.41, freqRange: 392, scale: 'Dorian', root: 2, voices: only(2, 5, 8, 11, 14), x: ROW, y: 'h*0.5 + Math.sin(t*0.27 + i*1.1) * h*0.36', speed: 0.3, threshold: 0.18 },
    { model: 'ladder', bed: 'none', timbre: 0.45, tone: 0.34, attack: 0.6, decay: 0.75, hold: 0.8, body: 0.5, drift: 0.8, level: 0.55, strum: 0.8, space: 0.45, size: 0.8, shimmer: 0.1, echo: 0.15, echoTime: 0.7, echoFeedback: 0.45,
      cables: [{ from: 'slow', to: 'tone', amount: 0.3 }, { from: 'slow', to: 'timbre', amount: 0.4 }, { from: 'light', to: 'body', amount: 0.3 }, { from: 'slow', to: 'shimmer', amount: 0.3 }], rate: 0.7 }),
  patch('Wind Harp', 'Strings picked by the light: bright places ring long, dark ones stop short.', Guitar,
    { baseFreq: 110, freqRange: 783.99, scale: 'Lydian', root: 7, voices: only(0, 2, 4, 6, 8, 10, 13), x: ROW, y: 'h*0.5 + Math.sin(t*0.5 + i*1.7) * h*0.38', speed: 0.42 },
    { model: 'string', bed: 'none', timbre: 0.35, tone: 0.45, attack: 0, decay: 0.55, hold: 0, body: 0.6, drift: 0.3, level: 0.95, strum: 1, space: 0.5, size: 0.8, shimmer: 0.2, echo: 0.2, echoTime: 0.6, echoFeedback: 0.45,
      cables: [{ from: 'light', to: 'decay', amount: 0.4 }, { from: 'steps', to: 'timbre', amount: 0.35 }, { from: 'note', to: 'tone', amount: -0.25 }, { from: 'slow', to: 'space', amount: 0.25 }], rate: 0.6 }),
];
