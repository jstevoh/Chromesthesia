// Perceptual pitch and colour for the scanner (research suggestions S1 and S2).
//
// S1: the sixteen voices are spaced in equal semitones rather than equal hertz,
//     traits bend pitch in semitones, and the scale can snap the scanner whether
//     or not the step sequencer runs.
// S2: colour is read in OKLab (Ottosson 2020). "Brightness" is Rec. 709 luma, the
//     hue is weighted by chroma so greys have no hue to play, and hue is treated
//     as a circle that maps to pitch class with no jump at red.
//
// Everything here is pure so that scripts/perceptual-check.mjs can measure it in
// headless Chromium exactly as the scan loop in App.tsx runs it.

/** 'picture': every voice covers the whole register, so the picture alone sets the pitch. */
export type PitchMode = 'octaves' | 'linear' | 'picture';
export type ColourMode = 'oklab' | 'hsl';

export const SCALES = {
  'Chromatic': [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
  'Major': [0, 2, 4, 5, 7, 9, 11],
  'Minor': [0, 2, 3, 5, 7, 8, 10],
  'Pentatonic Major': [0, 2, 4, 7, 9],
  'Pentatonic Minor': [0, 3, 5, 7, 10],
  'Blues': [0, 3, 5, 6, 7, 10],
  'Dorian': [0, 2, 3, 5, 7, 9, 10],
  'Phrygian': [0, 1, 3, 5, 7, 8, 10],
  'Lydian': [0, 2, 4, 6, 7, 9, 11],
  'Mixolydian': [0, 2, 4, 5, 7, 9, 10],
  'Aeolian': [0, 2, 3, 5, 7, 8, 10],
  'Locrian': [0, 1, 3, 5, 6, 8, 10],
  // Whole-half octatonic. The Plasma Storm patch has always asked for it.
  'Diminished': [0, 2, 3, 5, 6, 8, 9, 11],
};
export type ScaleName = keyof typeof SCALES;

/** Snap a frequency to the nearest note of a scale given as sorted pitch classes. */
export function quantizeFrequency(freq: number, adjustedScale: number[]) {
  if (!(freq > 0) || adjustedScale.length === 0) return freq;
  const midiNote = 69 + 12 * Math.log2(freq / 440);
  const octave = Math.floor(midiNote / 12);
  const noteInOctave = midiNote - octave * 12;
  let best = adjustedScale[0];
  let bestDiff = Infinity;
  // Candidates one octave either side, so the nearest note across a boundary wins.
  for (const n of adjustedScale) {
    for (const c of [n - 12, n, n + 12]) {
      const d = Math.abs(noteInOctave - c);
      // A note midway between two (C# in C pentatonic) always goes the same way, not by rounding.
      if (d < bestDiff - 1e-6) { bestDiff = d; best = c; }
    }
  }
  return 440 * Math.pow(2, (octave * 12 + best - 69) / 12);
}

// ---------- Colour ----------

const lin = (c: number) => {
  c /= 255;
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
};

/** OKLab lightness (0..1), chroma (0..~0.32) and hue angle in turns (0..1). */
export function oklch(r: number, g: number, b: number) {
  const R = lin(r), G = lin(g), B = lin(b);
  const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B);
  const m = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B);
  const s = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B);
  const L = 0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s;
  const A = 1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s;
  const Bb = 0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s;
  const C = Math.hypot(A, Bb);
  let h = Math.atan2(Bb, A) / (2 * Math.PI);
  if (h < 0) h += 1;
  return { L, C, h };
}

/** Rec. 709 luma of gamma-encoded RGB, 0..1. Green reads ten times brighter than blue. */
export const luma709 = (r: number, g: number, b: number) => (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;

export function rgbToHsl(r: number, g: number, b: number) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  let h = 0, s = 0;
  const l = (max + min) / 2;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case r: h = (g - b) / d + (g < b ? 6 : 0); break;
      case g: h = (b - r) / d + 2; break;
      case b: h = (r - g) / d + 4; break;
    }
    h /= 6;
  }
  return { h, s, l };
}

/** Chroma below LO has no hue at all; above HI the hue counts in full. */
export const CHROMA_LO = 0.02;
export const CHROMA_HI = 0.07;
/** The most saturated sRGB colours reach about this OKLab chroma. */
export const CHROMA_MAX = 0.32;

export function hueWeight(C: number) {
  const x = Math.min(1, Math.max(0, (C - CHROMA_LO) / (CHROMA_HI - CHROMA_LO)));
  return x * x * (3 - 2 * x);
}

/** Signed shortest distance from a to b on the unit circle, in -0.5..0.5. */
export const circDiff = (a: number, b: number) => ((((b - a) % 1) + 1.5) % 1) - 0.5;

export type ColourTraits = {
  brightness: number; hue: number; saturation: number; lightness: number;
  /** False until this voice has seen a colour with any chroma: greys have no hue. */
  hasHue: boolean;
};

/**
 * Read a pixel's colour traits. `prevHue` is this voice's hue from the previous
 * frame (null at first). In OKLab mode the hue moves toward the pixel's hue only as
 * far as its chroma allows, so a grey pixel keeps the hue it had and noise in grey
 * areas cannot move the pitch.
 */
export function readColour(r: number, g: number, b: number, mode: ColourMode, prevHue: number | null): ColourTraits {
  if (mode === 'hsl') {
    const hsl = rgbToHsl(r, g, b);
    return { brightness: (r + g + b) / (3 * 255), hue: hsl.h, saturation: hsl.s, lightness: hsl.l, hasHue: true };
  }
  const { L, C, h } = oklch(r, g, b);
  const w = hueWeight(C);
  if (prevHue === null && w === 0) {
    return { brightness: luma709(r, g, b), hue: 0, saturation: Math.min(1, C / CHROMA_MAX), lightness: Math.min(1, Math.max(0, L)), hasHue: false };
  }
  const base = prevHue ?? h;
  const hue = (((base + w * circDiff(base, h)) % 1) + 1) % 1;
  return {
    hasHue: true,
    brightness: luma709(r, g, b),
    hue,
    saturation: Math.min(1, C / CHROMA_MAX),
    lightness: Math.min(1, Math.max(0, L)),
  };
}

// ---------- Pitch ----------

/**
 * The resting frequency of voice i of n. Both modes put the top voice (i = 0) at
 * baseFreq + freqRange and the bottom one at baseFreq + freqRange / n, so a patch keeps
 * its register; 'linear' spaces the voices in equal hertz (the old behaviour), 'octaves'
 * in equal semitones, and 'picture' rests them all in the middle.
 */
export function voiceBaseFreq(mode: PitchMode, i: number, n: number, baseFreq: number, freqRange: number) {
  if (mode === 'linear' || n < 2) return baseFreq + (n - i) * (freqRange / n);
  if (mode === 'picture') return Math.sqrt(baseFreq * (baseFreq + freqRange));
  const bottom = baseFreq + freqRange / n;
  const top = baseFreq + freqRange;
  return bottom * Math.pow(top / bottom, (n - 1 - i) / (n - 1));
}

/**
 * Cents to put on voice i in 'picture' mode, where points level with each other play one
 * note: a few cents apart they add up like a section, not cancel by the luck of their phase.
 */
export const unisonCents = (i: number, n: number) => (n < 2 ? 0 : ((i * (n % 7 ? 7 : 5)) % n - (n - 1) / 2) * 16 / (n - 1));

/** Semitones between neighbouring voices in 'octaves' mode. */
export function voiceSpacingSemis(n: number, baseFreq: number, freqRange: number) {
  if (n < 2) return 0;
  return (12 * Math.log2((baseFreq + freqRange) / (baseFreq + freqRange / n))) / (n - 1);
}

const midiOf = (f: number) => 69 + 12 * Math.log2(f / 440);

/** Hue offsets stay within this many semitones of the voice's resting pitch. */
export const HUE_WINDOW = 12;

/**
 * Hue as pitch class: red is the root, and the circle of hues is the twelve notes.
 * Of the octaves that have that pitch class, take the one nearest the voice's
 * previous offset, so a hue crossing red glides through it instead of jumping an
 * octave. Returns semitones above (or below) the voice's resting pitch.
 */
export function huePitchOffset(hue: number, rootPc: number, voiceFreq: number, prevOffset: number | null) {
  return pitchClassOffset(rootPc + hue * 12, voiceFreq, prevOffset);
}

/** The same for a pitch class already known, such as a colour wheel's. */
export function pitchClassOffset(pc: number, voiceFreq: number, prevOffset: number | null) {
  const target = pc - midiOf(voiceFreq);
  const ref = prevOffset ?? 0;
  let o = target + 12 * Math.round((ref - target) / 12);
  if (o > HUE_WINDOW) o -= 12;
  if (o < -HUE_WINDOW) o += 12;
  return o;
}

export type PitchInput = {
  mode: PitchMode;
  i: number; n: number;
  baseFreq: number; freqRange: number;
  /** Linear mode: hertz added at trait = 1. */
  freqMod: number;
  /** Octave mode: semitones added at trait = 1 (traits other than hue). */
  pitchModSemis: number;
  trait: number;
  traitIsHue: boolean;
  /** With traitIsHue: false while the pixel has never had a hue, which leaves the pitch at rest. */
  hasHue?: boolean;
  rootPc: number;
  /** With traitIsHue: the pitch class a colour wheel gives this hue, in place of the even circle. */
  huePc?: number;
  prevOffset: number | null;
};

/** The voice's frequency before scale snapping, and (octave mode) its offset in semitones. */
export function voiceFrequency(p: PitchInput): { freq: number; offset: number | null } {
  const f0 = voiceBaseFreq(p.mode, p.i, p.n, p.baseFreq, p.freqRange);
  if (p.mode === 'linear') return { freq: f0 + p.trait * p.freqMod, offset: null };
  if (p.mode === 'picture' && !p.traitIsHue) {
    return { freq: p.baseFreq * Math.pow((p.baseFreq + p.freqRange) / p.baseFreq, p.trait), offset: null };
  }
  const offset = p.traitIsHue
    ? (p.hasHue === false ? (p.prevOffset ?? 0) : pitchClassOffset(p.huePc ?? p.rootPc + p.trait * 12, f0, p.prevOffset))
    : p.trait * p.pitchModSemis;
  return { freq: f0 * Math.pow(2, offset / 12), offset };
}

// ---------- Evolution ----------

// The evolution timer used to clamp baseFreq to 20..440 and freqRange to 0.1..4 Hz,
// so a patch with evolution on lost its spread on the first tick (880 Hz became 4).
// Both now drift by a few per cent and keep to their sliders' ranges.
export function evolveBaseFreq(prev: number, rand: number, mutation: number) {
  return Math.round(Math.max(20, Math.min(1000, prev * (1 + (rand - 0.5) * 0.04 * mutation))));
}
export function evolveFreqRange(prev: number, rand: number, mutation: number) {
  return Math.round(Math.max(0, Math.min(2000, prev * (1 + (rand - 0.5) * 0.1 * mutation))));
}

export const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
