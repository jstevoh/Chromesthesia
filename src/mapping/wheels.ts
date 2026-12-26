// Colour wheels people really used, for hue to note (PLAN 14d, roadmap 1.30). They give the
// notes themselves, not steps from a root, and no two agree: a wheel is a choice, not a fact.
import { oklch, type ColourMode } from '../lib/perceptual';

export const HUE_WHEELS = ['even', 'newton', 'scriabin', 'harbisson'] as const;
export type HueWheel = typeof HUE_WHEELS[number];

/** [hue in degrees on the red 0, yellow 60, green 120, cyan 180, blue 240 circle, pitch class] */
type Spot = readonly [number, number];

/** Opticks (1704), book I part II, prop. VI: seven colours on the seven notes from D to C. */
export const NEWTON: readonly Spot[] = [[0, 2], [30, 4], [60, 5], [120, 7], [210, 9], [240, 11], [275, 0]];

/**
 * The keys of Prometheus (1910) in fifths: C red, G orange, D yellow, A green, E sky blue,
 * B pearly blue, F# bright blue, C# violet, G# lilac, F deep red. E flat and B flat were the
 * colour of steel, which is no hue, so no colour plays them.
 */
export const SCRIABIN: readonly Spot[] = [[0, 0], [30, 7], [60, 2], [120, 9], [190, 4], [215, 11], [240, 6], [270, 1], [300, 8], [335, 5]];

/** Harbisson's red: his scale puts the 360 degrees on one octave, in microtones, from F. */
export const HARBISSON_RED = 5;

const gap = (a: number, b: number) => Math.abs(((a - b) % 360 + 540) % 360 - 180);
const nearest = (spots: readonly Spot[], deg: number) => spots.reduce((a, b) => (gap(b[0], deg) < gap(a[0], deg) ? b : a))[1];

// OKLab spaces the hues otherwise (its red is at 29 degrees, its blue at 264), so its hue is
// looked up among the pure screen colours, a degree apart.
const PURE = Array.from({ length: 360 }, (_, d) => {
  const c = (n: number) => { const k = (n + d / 30) % 12; return 255 * (0.5 - 0.5 * Math.max(-1, Math.min(k - 3, 9 - k, 1))); };
  return oklch(c(0), c(8), c(4)).h * 360;
});
const NAMED = Array.from({ length: 360 }, (_, h) => PURE.reduce((best, p, d) => (gap(p, h) < gap(PURE[best], h) ? d : best), 0));

/** Where a hue the scanner read, in turns, is on the circle the wheels are written on. */
export function namedHue(hue: number, mode: ColourMode): number {
  const deg = (((hue % 1) + 1) % 1) * 360;
  if (mode === 'hsl') return deg / 360;
  const lo = Math.floor(deg) % 360, a = NAMED[lo], step = ((NAMED[(lo + 1) % 360] - a + 540) % 360) - 180;
  return ((a + step * (deg - Math.floor(deg)) + 360) % 360) / 360;
}

/** The pitch class (0 is C, fractions are microtones) a named hue plays on a wheel. */
export function wheelPitchClass(wheel: Exclude<HueWheel, 'even'>, named: number): number {
  const deg = named * 360;
  if (wheel === 'harbisson') return (HARBISSON_RED + deg / 30) % 12;
  return nearest(wheel === 'newton' ? NEWTON : SCRIABIN, deg);
}
