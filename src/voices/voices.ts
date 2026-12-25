// Fewer, clearer voices (PLAN 14m, research S10, roadmap 1.32, 1.70). Sixteen voices over one
// or two octaves blur into a wash. With fewer of them, any number down to one, each gets a
// register band and a tone of its own, so the ear can follow them one by one. 16 plays exactly
// as it always has, and so do 4 and 8, which were the only other choices at first.
//
// 16 is the most here; more than that is for the Apple app (PLAN 14m). A patch from there with
// more opens with 16, its first sixteen voices' settings being the only ones a patch holds.
//
// Pure, so scripts/voices-check.mjs can measure what the scan loop in App.tsx plays.
import { pitchClassOffset, voiceBaseFreq, voiceFrequency, type PitchInput } from '../lib/perceptual';
import { BED_FROM } from '../rack/settings';

export const MAX_VOICES = 16;
/** How many voices play: a whole number from 1 to MAX_VOICES. */
export type VoiceCount = number;
/** Every count below 16 shares one list of switches. Patches from when 8 was the most of them
 *  hold 8; it grows to 15 when a later one is switched. */
export const FEW_SAVED = 8, FEW_MAX = MAX_VOICES - 1;
/** The switches of `count` voices. One that was never touched is on. */
export const fewOn = (saved: boolean[], count: VoiceCount): boolean[] => Array.from({ length: count }, (_, i) => saved[i] ?? true);
/** The list with these voices switched so, and the ones past them as they were. */
export const switchFew = (saved: boolean[], on: boolean[]): boolean[] => [...on, ...saved.slice(on.length)];

/**
 * The point of the scan path voice `k` follows. The path always has its sixteen places, and
 * fewer voices are spread over them: many paths set their points a fixed step apart, and the
 * first four alone would sit on top of each other. Each voice takes the middle of its share,
 * so that one point alone isn't at the picture's edge. 4 and 8 take the start of theirs, as
 * they always have.
 */
export const pathPlace = (k: number, count: VoiceCount) =>
  count === 4 || count === 8 ? k * MAX_VOICES / count : Math.ceil((k + 0.5) * MAX_VOICES / count) - 1;

// ---------- Register ----------

/** Semitones between neighbouring bands, at least: an octave with 4, where one hue never gives
 *  two voices one note, more with fewer, and a fifth with 8. From there on the bands share the
 *  room 8 have. */
const band = (count: VoiceCount) => (count < 4 ? 18 : count <= 8 ? (36 + (count - 4) * 13 / 4) / (count - 1) : 49 / (count - 1));
/** The resting pitches stay between these, so no voice is lost on a phone or shrill. */
const LOWEST = 65, HIGHEST = 2100;
/** How far a hue may take a voice from its band's middle: half an octave, and a little so it can't flicker. */
const HUE_REACH = 7;

/** Semitones between one voice's resting pitch and the next. */
export function bandSemis(count: VoiceCount, baseFreq: number, freqRange: number): number {
  if (count < 2) return 12 * Math.log2(HIGHEST / LOWEST); // one voice has it all
  const top = voiceBaseFreq('octaves', 0, MAX_VOICES, baseFreq, freqRange), bottom = voiceBaseFreq('octaves', MAX_VOICES - 1, MAX_VOICES, baseFreq, freqRange);
  const widest = 12 * Math.log2(HIGHEST / LOWEST) / (count - 1);
  return Math.min(widest, Math.max(band(count), 12 * Math.log2(top / bottom) / (count - 1)));
}

/** The middle of voice `k`'s band. The bands sit round the middle of the patch's own register, highest first. */
export function bandCentre(k: number, count: VoiceCount, baseFreq: number, freqRange: number): number {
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
  if (count === MAX_VOICES || (p.mode === 'picture' && !p.traitIsHue)) return voiceFrequency({ ...p, n: count });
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
export const filterOctaves = (k: number, count: VoiceCount) => (count === MAX_VOICES ? 0 : BRIGHTER[k % BRIGHTER.length]);

/**
 * The Rack voice that plays point `k`. Its last voices play the patch's bass (BED_FROM), so
 * the lowest of a few voices takes the last one, and so does each that the twelve before the
 * bass have no room for. One voice alone plays the instrument, not the bass. The points past
 * `count` take the voices left over, so that all sixteen are let go when the count falls.
 */
export function rackVoiceOf(k: number, count: VoiceCount): number {
  const bass = bassVoices(count);
  if (k >= count) return k - bass;
  return k < count - bass ? k : MAX_VOICES - count + k;
}
/** How many of the lowest voices play the Rack's bass. */
export const bassVoices = (count: VoiceCount) => (count < 2 ? 0 : Math.max(1, count - BED_FROM));

/** With Auto Level off each voice has one fixed level: fewer of them, each a little louder. */
export const fixedLevelLift = (count: VoiceCount) => Math.sqrt(MAX_VOICES / count);
