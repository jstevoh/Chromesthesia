// Time and chance during a bounce (PLAN 14e, roadmap 1.42).
//
// A bounce renders the app's own sound engine in an OfflineAudioContext, so the timers
// that drive it have to run on the render's clock, not the wall's: `every()` is a
// setInterval that does both. Chance has to repeat, so that the same settings make the
// same file: while the engine's code runs for a bounce, Math.random is a seeded one.

export const FRAME = 1 / 60; // s: a bounce's frame, as long as most screens'
const SEED = 0x43485230;

/** mulberry32: small, and even enough for noise and dice. */
function seededRandom(seed: number): () => number {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface Timer { ms: number; next: number; run: () => void }

export class OfflineClock {
  private readonly timers = new Set<Timer>();
  private readonly afterFrames: (() => void)[] = [];
  private readonly random = seededRandom(SEED);
  private now = 0; // ms

  every(ms: number, run: () => void): () => void {
    const timer = { ms, next: this.now + ms, run };
    this.timers.add(timer);
    return () => { this.timers.delete(timer); };
  }

  /** Move to `seconds` and run each timer that is due, once. */
  advance(seconds: number) {
    this.now = seconds * 1000;
    for (const t of [...this.timers]) {
      if (t.next > this.now || !this.timers.has(t)) continue;
      while (t.next <= this.now) t.next += t.ms;
      t.run();
    }
  }

  afterFrame(run: () => void) { this.afterFrames.push(run); }
  endFrame() { for (const run of this.afterFrames) run(); }

  /** Run `f` with the seeded dice. Only ever synchronous, so nothing else on the page sees them. */
  roll<T>(f: () => T): T {
    const real = Math.random;
    Math.random = this.random;
    try { return f(); } finally { Math.random = real; }
  }
}

let current: OfflineClock | null = null;

export const isBouncing = () => current !== null;
export function setOfflineClock(clock: OfflineClock | null) { current = clock; }

/** In a bounce: after each frame, once every voice is set and before the sound moves on. */
export function afterFrame(run: () => void) { current?.afterFrame(run); }

/** setInterval for whatever changes the sound: in a bounce it runs on the render's clock. */
export function every(ms: number, run: () => void): () => void {
  if (current) return current.every(ms, run);
  const id = setInterval(run, ms);
  return () => clearInterval(id);
}
