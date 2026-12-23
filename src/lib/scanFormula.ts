// The scan path's formulas, kept running whatever is typed into them (PLAN item 2).
//
// A formula is tried at a few scan times before it replaces the one that is playing, and
// is turned down, with a reason to show, if it doesn't parse, throws, or gives no number.
// One that passes and fails later is dropped for the last good one. `compile` is the only
// place that turns text into code, so roadmap 1.23's parser replaces that function alone.

export type FormulaFn = (t: number, i: number, n: number, w: number, h: number) => unknown;

/** Scan times (s) a new formula is tried at. */
const TRY_TIMES = [0, 0.37, 1.9, 7.3, 61.2];
const TRY_POINTS = 16, TRY_W = 320, TRY_H = 180;

/** Text to function. Throws on a formula that doesn't parse. */
export function compile(text: string): FormulaFn {
  if (!text.trim()) throw new Error('The formula is empty');
  const fn = new Function('t', 'i', 'n', 'w', 'h', 'Math', `return ${text.trim()}`);
  return (t, i, n, w, h) => fn(t, i, n, w, h, Math);
}

const reason = (e: unknown) => (e instanceof Error ? e.message : String(e));

/**
 * One frame's positions into `out`. A point with no number stays where `out` had it, and
 * an infinite one goes to the picture's edge when the loop clamps it. Throws if the
 * formula throws, gives something other than a number, or gives no point a finite one.
 */
function fill(fn: FormulaFn, out: Float32Array, t: number, w: number, h: number) {
  let finite = 0;
  for (let i = 0; i < out.length; i++) {
    const v = fn(t, i, out.length, w, h);
    if (typeof v !== 'number') throw new Error('The formula must give a number');
    if (Number.isFinite(v)) finite++;
    if (!Number.isNaN(v)) out[i] = v;
  }
  if (!finite) throw new Error(`No point has a position at t = ${+t.toFixed(2)}`);
}

/** One axis of the scan path. */
export class ScanFormula {
  private fn: FormulaFn;
  /** The formula that played before `fn`, for when `fn` fails after passing its try. */
  private previous: FormulaFn;
  private readonly start: FormulaFn;
  private out = new Float32Array(0);

  /** `start` plays until a formula passes, and if every one that did has failed. */
  constructor(start: FormulaFn) {
    this.start = this.fn = this.previous = start;
  }

  /** Try `text`, and play it if it works. Returns what is wrong with it, or null. */
  set(text: string): string | null {
    try {
      const fn = compile(text);
      const trial = new Float32Array(TRY_POINTS);
      for (const t of TRY_TIMES) fill(fn, trial, t, TRY_W, TRY_H);
      this.previous = this.fn;
      this.fn = fn;
      return null;
    } catch (e) {
      return reason(e);
    }
  }

  /** This frame's `n` positions. `onFail` hears why if the playing formula had to be dropped. */
  positions(t: number, n: number, w: number, h: number, onFail: (why: string) => void): Float32Array {
    if (this.out.length !== n) this.out = new Float32Array(n);
    try {
      fill(this.fn, this.out, t, w, h);
    } catch (e) {
      onFail(reason(e));
      this.fn = this.previous;
      this.previous = this.start;
      try {
        fill(this.fn, this.out, t, w, h);
      } catch {
        this.fn = this.start;
        fill(this.fn, this.out, t, w, h);
      }
    }
    return this.out;
  }
}
