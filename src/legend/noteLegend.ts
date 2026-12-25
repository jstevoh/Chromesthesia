// What the legend says and where the note names go (PLAN 14n, roadmap 1.31). Pure, so
// scripts/legend-check.mjs can hold it against the scan loop's own pitch functions.
import { NOTE_NAMES, circDiff, quantizeFrequency, type ColourMode, type PitchMode } from '../lib/perceptual';
import type { ImageTrait } from '../lib/choices';
import { wheelPitchClass, type HueWheel } from '../mapping/wheels';

export type Trait = ImageTrait;

/** The nearest note to a frequency, with its octave: 440 is A4. */
export function noteName(freq: number) {
  const midi = Math.round(69 + 12 * Math.log2(freq / 440));
  return `${NOTE_NAMES[((midi % 12) + 12) % 12]}${Math.floor(midi / 12) - 1}`;
}

/** A stretch of the colour circle that plays one note; hues in turns, `from` may be negative. */
export type HueArc = { note: string; from: number; to: number };

/**
 * The notes round the colour circle: hue 0 is the root and a whole turn is an octave, so
 * a hue plays the scale note nearest to it. `scale` is the scale's pitch classes with the
 * root already added, or null when nothing snaps the pitch.
 */
export function hueArcs(rootPc: number, scale: number[] | null): HueArc[] {
  const steps = [...new Set((scale?.length ? scale : NOTE_NAMES.map((_, i) => i)).map(pc => (pc - rootPc + 12) % 12))].sort((a, b) => a - b);
  return steps.map((s, k) => {
    const before = k ? steps[k - 1] : steps[steps.length - 1] - 12;
    const after = k < steps.length - 1 ? steps[k + 1] : steps[0] + 12;
    return { note: NOTE_NAMES[(s + rootPc) % 12], from: (before + s) / 24, to: (s + after) / 24 };
  });
}

const SAMPLES = 720;
/** The same for a wheel of someone's own, on the circle it is written on (see namedHue). */
export function wheelArcs(wheel: Exclude<HueWheel, 'even'>, scale: number[] | null): HueArc[] {
  const notes = Array.from({ length: SAMPLES }, (_, k) => {
    const freq = 440 * Math.pow(2, (wheelPitchClass(wheel, (k + 0.5) / SAMPLES) - 9) / 12);
    return noteName(scale ? quantizeFrequency(freq, scale) : freq).replace(/-?\d+$/, '');
  });
  const start = notes.findIndex((note, k) => note !== notes.at(k - 1));
  if (start < 0) return [{ note: notes[0], from: 0, to: 1 }];
  const arcs: HueArc[] = [];
  for (let j = 0; j < SAMPLES; j++) {
    const k = start + j, note = notes[k % SAMPLES], last = arcs.at(-1);
    if (last?.note === note) last.to = (k + 1) / SAMPLES; else arcs.push({ note, from: k / SAMPLES, to: (k + 1) / SAMPLES });
  }
  return arcs;
}

/** The arc a hue falls in. */
export const arcAt = (arcs: HueArc[], hue: number) =>
  arcs.find(a => Math.abs(circDiff((a.from + a.to) / 2, hue)) <= (a.to - a.from) / 2 + 1e-9);

/** A colour to paint a hue with, in the space the scanner reads hue in. */
export const hueCss = (hue: number, mode: ColourMode) =>
  mode === 'oklab' ? `oklch(0.75 0.15 ${(hue * 360).toFixed(1)})` : `hsl(${(hue * 360).toFixed(1)} 85% 60%)`;

export const HIGHER: Record<Trait, string> = {
  hue: 'Colour bends the pitch',
  brightness: 'Brighter is higher',
  lightness: 'Lighter is higher',
  saturation: 'More vivid is higher',
  x: 'Further right is higher',
  // The scan loop's y grows downwards, so this is what is heard.
  y: 'Lower down is higher',
  height: 'Higher up is higher',
};
export const LOUDER: Record<Trait, string> = {
  hue: 'Colour sets how loud',
  brightness: 'Brighter is louder',
  lightness: 'Lighter is louder',
  saturation: 'More vivid is louder',
  x: 'Further right is louder',
  y: 'Lower down is louder',
  height: 'Higher up is louder',
};

export const STILL = 'Each point holds one note';

export type LegendInput = {
  mappings: { frequency: Trait; amplitude: Trait }[];
  enabled: boolean[];
  pitchMode: PitchMode; pitchModSemis: number; freqMod: number; freqRange: number;
  hueWheel: HueWheel;
};
export type Legend = { kind: 'wheel' | 'ramp' | 'still'; trait: Trait; pitch: string; loud: string };

export const WHOSE: Record<HueWheel, string> = {
  even: 'Colour picks the note',
  newton: 'Newton’s colours pick the note',
  scriabin: 'Scriabin’s colours pick the note',
  harbisson: 'Harbisson’s colours pick the note',
};

const mostUsed = (traits: Trait[]) => {
  const count = (t: Trait) => traits.filter(x => x === t).length;
  return traits.reduce((best, t) => (count(t) > count(best) ? t : best), traits[0]);
};

/** The legend for the current sound. Voices can be mapped one by one: the most used trait speaks. */
export function describeSound({ mappings, enabled, pitchMode, pitchModSemis, freqMod, freqRange, hueWheel }: LegendInput): Legend {
  const on = mappings.filter((_, i) => enabled[i]);
  const voices = on.length ? on : mappings;
  const trait = mostUsed(voices.map(m => m.frequency));
  const loud = LOUDER[mostUsed(voices.map(m => m.amplitude))];
  if (trait === 'hue' && pitchMode !== 'linear') return { kind: 'wheel', trait, pitch: WHOSE[hueWheel], loud };
  const reach = { octaves: pitchModSemis, linear: freqMod, picture: freqRange }[pitchMode];
  if (!reach) return { kind: 'still', trait, pitch: STILL, loud };
  return { kind: 'ramp', trait, pitch: HIGHER[trait], loud };
}

// ---------- Where the names go ----------

export type Rect = { x: number; y: number; w: number; h: number };
export type NamedPoint = { x: number; y: number; w: number };
type Side = 0 | 1 | 2 | 3; // right, left, above, below

const hit = (a: Rect, b: Rect) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/**
 * A box beside each point for its name: none over another name, off the screen or on
 * something in `clear` (the legend, the header). A name keeps the side it had last time
 * while that still fits, so it doesn't hop about; one with no free side is left out.
 */
export function placeNames(points: (NamedPoint | null)[], h: number, gap: number, screen: Rect, clear: Rect[], sides: (Side | undefined)[]): (Rect | null)[] {
  const taken: Rect[] = [];
  return points.map((p, i) => {
    if (!p) { sides[i] = undefined; return null; }
    const at: Rect[] = [
      { x: p.x + gap, y: p.y - h / 2, w: p.w, h },
      { x: p.x - gap - p.w, y: p.y - h / 2, w: p.w, h },
      { x: p.x - p.w / 2, y: p.y - gap - h, w: p.w, h },
      { x: p.x - p.w / 2, y: p.y + gap, w: p.w, h },
    ];
    const last = sides[i];
    const order: Side[] = last === undefined ? [0, 1, 2, 3] : [last, ...([0, 1, 2, 3] as Side[]).filter(s => s !== last)];
    const side = order.find(s => {
      const r = at[s];
      return r.x >= screen.x && r.y >= screen.y && r.x + r.w <= screen.x + screen.w && r.y + r.h <= screen.y + screen.h
        && !taken.some(t => hit(r, t)) && !clear.some(c => hit(r, c));
    });
    sides[i] = side;
    if (side === undefined) return null;
    taken.push(at[side]);
    return at[side];
  });
}
