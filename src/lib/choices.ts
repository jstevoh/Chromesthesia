// What a patch can choose from: the effects, the wave shapes, and what a voice reads off the
// picture. In a module of their own so the saved format (src/patch/patchFormat.ts) checks a
// patch against the same lists the menus show.

export const CHARACTER_EFFECTS = [
  { id: 'none', name: 'None', desc: 'Bypass' },
  { id: 'drive', name: 'Drive', desc: 'Tube-like drive' },
  { id: 'sweeten', name: 'Sweeten', desc: 'EQ, compression, saturation' },
  { id: 'fuzz', name: 'Fuzz', desc: 'Vintage fuzz' },
  { id: 'howl', name: 'Howl', desc: 'Resonant filter fuzz' },
  { id: 'swell', name: 'Swell', desc: 'Volume swells' },
  { id: 'crush', name: 'Crush', desc: 'Aggressive bitcrusher' },
] as const;

export const MOVEMENT_EFFECTS = [
  { id: 'none', name: 'None', desc: 'Bypass' },
  { id: 'doubler', name: 'Doubler', desc: 'Double tracking' },
  { id: 'vibrato', name: 'Vibrato', desc: 'Pitch modulation' },
  { id: 'phaser', name: 'Phaser', desc: 'Hypnotic sweeps' },
  { id: 'tremolo', name: 'Tremolo', desc: 'Amplitude modulation' },
  { id: 'pitch', name: 'Pitch', desc: 'Pitch shifting' },
  { id: 'vortex', name: 'Vortex', desc: 'Flanger/Swirl' },
] as const;

export const DIFFUSION_EFFECTS = [
  { id: 'none', name: 'None', desc: 'Bypass' },
  { id: 'cascade', name: 'Cascade', desc: 'Delay with feedback' },
  { id: 'reels', name: 'Reels', desc: 'Tape-like delay' },
  { id: 'space', name: 'Space', desc: 'Reverb' },
  { id: 'collage', name: 'Collage', desc: 'Granular delay' },
  { id: 'reverse', name: 'Reverse', desc: 'Reverse delay' },
  { id: 'echo', name: 'Echo', desc: 'Classic tape echo' },
] as const;

export const TEXTURE_EFFECTS = [
  { id: 'none', name: 'None', desc: 'Bypass' },
  { id: 'filter', name: 'Filter', desc: 'Multi-mode filter' },
  { id: 'squash', name: 'Squash', desc: 'Heavy compression' },
  { id: 'cassette', name: 'Cassette', desc: 'Tape texture' },
  { id: 'broken', name: 'Broken', desc: 'Bitcrusher/Glitch' },
  { id: 'interference', name: 'Interference', desc: 'Noise/Static' },
  { id: 'radio', name: 'Radio', desc: 'Lo-fi AM radio' },
] as const;

export const WAVE_TABLES = {
  'Organ': {
    real: [0, 1, 0.5, 0.33, 0.25, 0.2, 0.16, 0.14, 0.12],
    imag: [0, 0, 0, 0, 0, 0, 0, 0, 0]
  },
  'Brass': {
    real: [0, 1, 0.4, 0.1, 0.05, 0.02, 0.01],
    imag: [0, 0, 0, 0, 0, 0, 0]
  },
  'Strings': {
    real: [0, 1, 0.8, 0.6, 0.4, 0.2, 0.1],
    imag: [0, 0, 0, 0, 0, 0, 0]
  },
  'Electric Piano': {
    real: [0, 1, 0.2, 0.05, 0.01],
    imag: [0, 0, 0, 0, 0]
  }
};

export type EffectParams = Record<string, number>;
export type WaveOption = OscillatorType | keyof typeof WAVE_TABLES | 'auto';

/** `height` is up from the bottom edge; `y`, the older one, is down from the top. */
export type ImageTrait = 'brightness' | 'hue' | 'saturation' | 'lightness' | 'x' | 'y' | 'height';
export type SoundParam = 'frequency' | 'amplitude' | 'cutoff' | 'q' | 'pan' | 'attack' | 'decay' | 'sustain' | 'release';

export type CharacterEffect = typeof CHARACTER_EFFECTS[number]['id'];
export type MovementEffect = typeof MOVEMENT_EFFECTS[number]['id'];
export type DiffusionEffect = typeof DIFFUSION_EFFECTS[number]['id'];
export type TextureEffect = typeof TEXTURE_EFFECTS[number]['id'];
