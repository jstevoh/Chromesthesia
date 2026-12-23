// Fewer, clearer voices (PLAN 14m, research S10, roadmap 1.32). Sixteen voices over one or
// two octaves blur into a wash. With 4 or 8 of them each gets a register band and a tone of
// its own, so the ear can follow them one by one. 16 plays exactly as it always has.
//
// Pure, so scripts/voices-check.mjs can measure what the scan loop in App.tsx plays.
import { pitchClassOffset, voiceBaseFreq, voiceFrequency, type PitchInput } from '../lib/perceptual';

export const MAX_VOICES = 16;
export const VOICE_COUNTS = [4, 8, 16] as const;
export type VoiceCount = typeof VOICE_COUNTS[number];
/** The most voices a smaller count has: how many switches it needs. */
export const FEW_MAX = 8;

/**
 * The point of the scan path voice `k` follows. The path always has its sixteen places, and
 * fewer voices take every fourth or every second one: many paths set their points a fixed
 * step apart, and the first four alone would sit on top of each other.
 */
export const pathPlace = (k: number, count: VoiceCount) => k * (MAX_VOICES / count);

// ---------- Register ----------

/** Semitones between neighbouring bands, at least: with 4, one hue never gives two voices one note. */
const BAND: Record<Exclude<VoiceCount, 16>, number> = { 4: 12, 8: 7 };
/** The resting pitches stay between these, so no voice is lost on a phone or shrill. */
const LOWEST = 65, HIGHEST = 2100;
/** How far a hue may take a voice from its band's middle: half an octave, and a little so it can't flicker. */
const HUE_REACH = 7;

/** Semitones between one voice's resting pitch and the next. */
export function bandSemis(count: Exclude<VoiceCount, 16>, baseFreq: number, freqRange: number): number {
  const top = voiceBaseFreq('octaves', 0, MAX_VOICES, baseFreq, freqRange), bottom = voiceBaseFreq('octaves', MAX_VOICES - 1, MAX_VOICES, baseFreq, freqRange);
  const widest = 12 * Math.log2(HIGHEST / LOWEST) / (count - 1);
  return Math.min(widest, Math.max(BAND[count], 12 * Math.log2(top / bottom) / (count - 1)));
}

/** The middle of voice `k`'s band. The bands sit round the middle of the patch's own register, highest first. */
export function bandCentre(k: number, count: Exclude<VoiceCount, 16>, baseFreq: number, freqRange: number): number {
  const top = voiceBaseFreq('octaves', 0, MAX_VOICES, baseFreq, freqRange), bottom = voiceBaseFreq('octaves', MAX_VOICES - 1, MAX_VOICES, baseFreq, freqRange);
  const step = bandSemis(count, baseFreq, freqRange), reach = Math.pow(2, step * (count - 1) / 24);
  const middle = Math.max(LOWEST * reach, Math.min(HIGHEST / reach, Math.sqrt(top * bottom)));
  return middle * Math.pow(2, ((count - 1) / 2 - k) * step / 12);
}

/**
 * The pitch of voice `k` before the scale snaps it. In 'picture' mode the picture alone sets
 * the register, for few voices as for many: a band would make a high point play a low note.
 */
export function pitchOf(count: VoiceCount, p: Omit<PitchInput, 'n'>): { freq: number; offset: number | null } {
  if (count === 16 || (p.mode === 'picture' && !p.traitIsHue)) return voiceFrequency({ ...p, n: count });
  const f0 = bandCentre(p.i, count, p.baseFreq, p.freqRange);
  if (p.traitIsHue && p.mode !== 'linear') {
    if (p.hasHue === false) return { freq: f0 * Math.pow(2, (p.prevOffset ?? 0) / 12), offset: p.prevOffset };
    let offset = pitchClassOffset(p.huePc ?? p.rootPc + p.trait * 12, f0, p.prevOffset);
    if (offset > HUE_REACH) offset -= 12;
    if (offset < -HUE_REACH) offset += 12;
    return { freq: f0 * Math.pow(2, offset / 12), offset };
  }
  // The other traits move the voice up and down inside its band.
  const asked = p.mode === 'linear' ? 12 * Math.log2(1 + p.freqMod / f0) : p.pitchModSemis;
  const offset = (p.trait - 0.5) * Math.min(asked, bandSemis(count, p.baseFreq, p.freqRange));
  return { freq: f0 * Math.pow(2, offset / 12), offset };
}

// ---------- Tone ----------

/** Sine partials for the 'auto' wave of few voices, one set a voice, neighbours unlike. */
const PARTIALS = [
  [1, 0.12],                      // nearly a sine
  [1, 0, 0.3, 0, 0.1],            // hollow, like a clarinet
  [1, 0.45, 0.12, 0.08],          // warm
  [1, 0.3, 0.35, 0.18, 0.12, 0.06], // reedy
];
/** The name of voice `k`'s own wave. */
export const toneName = (k: number) => `voice ${k % PARTIALS.length}`;

/** Those waves, each as loud as a sine. */
export const toneWaves = (ctx: BaseAudioContext): Record<string, PeriodicWave> => Object.fromEntries(PARTIALS.map((p, k) => {
  const rms = Math.hypot(...p);
  return [toneName(k), ctx.createPeriodicWave(new Float32Array(p.length + 1), new Float32Array([0, ...p.map(a => a / rms)]), { disableNormalization: true })];
}));

const BRIGHTER = [0.2, -0.35, 0.4, -0.15];
/** Octaves on voice `k`'s filter; for the Rack, a fifth of it on `bright`. */
export const filterOctaves = (k: number, count: VoiceCount) => (count === 16 ? 0 : BRIGHTER[k % BRIGHTER.length]);

/**
 * The Rack voice that plays point `k`. Its last voices play the patch's bass (BED_FROM), so
 * the lowest of a few voices takes the last one; the rest move up and stay unused.
 */
export function rackVoiceOf(k: number, count: VoiceCount): number {
  if (count === 16 || k < count - 1) return k;
  return k === count - 1 ? MAX_VOICES - 1 : k - 1;
}

/** With Auto Level off each voice has one fixed level: fewer of them, each a little louder. */
export const fixedLevelLift = (count: VoiceCount) => Math.sqrt(MAX_VOICES / count);
