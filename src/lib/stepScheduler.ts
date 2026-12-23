// Lookahead step scheduler for the drone sequencer (PLAN item 7).
//
// Steps are placed on the audio clock (`ctx.currentTime`), not on animation frames. A
// timer (every 25 ms, from a Worker so a background tab doesn't throttle it) calls
// `poll(now)`, which schedules every step that starts in the next `lookahead` seconds
// at its exact grid time. The grid is kept across tempo and swing changes: each step's
// length is read when the step before it is scheduled.
//
// If the timer was held up for longer than `late` (a frozen tab, a long stall), the
// missed steps are skipped, not played in a burst, and the sequencer carries on in
// phase with the grid it was on.

import { every, isBouncing } from '../bounce/offlineClock';

export interface StepSchedulerOptions {
  /** Seconds from the start of `step` to the start of the next one. */
  stepDuration: (step: number) => number;
  /** Schedule `step` to start at `time` (seconds on the audio clock). */
  onStep: (step: number, time: number) => void;
  steps?: number;
  /** How far ahead to schedule, in seconds. */
  lookahead?: number;
  /** A step this late is still played (at `now`); a later one is skipped. */
  late?: number;
}

export const LOOKAHEAD = 0.1; // s
export const TICK_MS = 25;
const LATE = 0.05; // s
const MAX_SKIP = 100000;

export class StepScheduler {
  opts: StepSchedulerOptions;
  /** Audio-clock time of the next step to schedule, or null when stopped. */
  nextTime: number | null = null;
  nextStep = 0;
  /** Steps skipped because the timer was held up (for checks and the console). */
  skipped = 0;
  /** Whose clock `nextTime` is on (the AudioContext), so a new one restarts the grid. */
  clock: unknown = null;
  /** Start times of the last steps scheduled, for a part that plays on the same grid. */
  readonly recent: number[] = [];

  constructor(opts: StepSchedulerOptions) {
    this.opts = opts;
  }

  get running() {
    return this.nextTime !== null;
  }

  /** Start with `step` at `now + delay`. */
  start(now: number, step = 0, delay = 0.05) {
    this.nextTime = now + delay;
    this.nextStep = step % this.steps;
    this.recent.length = 0;
  }

  stop() {
    this.recent.length = 0;
    this.nextTime = null;
  }

  private get steps() {
    return this.opts.steps ?? 16;
  }

  private advance() {
    const d = this.opts.stepDuration(this.nextStep);
    // A broken tempo must not hang the loop: fall back to 16ths at 120 bpm.
    this.nextTime! += Number.isFinite(d) && d > 0.001 ? d : 0.125;
    this.nextStep = (this.nextStep + 1) % this.steps;
  }

  /** Schedule every step due before `now + lookahead`. Returns how many it scheduled. */
  poll(now: number): number {
    if (this.nextTime === null || !Number.isFinite(now)) return 0;
    const late = this.opts.late ?? LATE;
    let n = 0;
    while (this.nextTime < now - late && n < MAX_SKIP) {
      this.advance();
      this.skipped++;
      n++;
    }
    if (n >= MAX_SKIP) this.nextTime = now;
    let scheduled = 0;
    const horizon = now + (this.opts.lookahead ?? LOOKAHEAD);
    while (this.nextTime !== null && this.nextTime < horizon) {
      const step = this.nextStep;
      const time = Math.max(this.nextTime, now);
      this.advance();
      this.recent.push(time);
      if (this.recent.length > 32) this.recent.shift();
      this.opts.onStep(step, time);
      scheduled++;
    }
    return scheduled;
  }
}

/** The length of each step with swing: even steps longer, odd steps shorter. */
export function swungStepDuration(bpm: number, swing: number, step: number): number {
  const base = 60 / (bpm * 4);
  const s = Number.isFinite(swing) ? Math.max(-0.9, Math.min(0.9, swing)) : 0;
  return step % 2 === 0 ? base * (1 + s) : base * (1 - s);
}

// A timer that keeps going in a background tab. Workers' timers aren't throttled the
// way the page's are; if a Worker can't be made or can't load, it falls back to setInterval.
// Its address is made once and kept: Safari reads a worker's script after `new Worker`
// returns, so revoking the address straight away left it without one and nothing ticked.
const TICKER = `let id=null;onmessage=e=>{clearInterval(id);if(e.data>0)id=setInterval(()=>postMessage(0),e.data)}`;
let tickerUrl: string | null = null;

export function startWallTicker(cb: () => void, ms = TICK_MS): () => void {
  let id: ReturnType<typeof setInterval> | undefined;
  const onPage = () => { id ??= setInterval(cb, ms); };
  let w: Worker;
  try {
    tickerUrl ??= URL.createObjectURL(new Blob([TICKER], { type: 'text/javascript' }));
    w = new Worker(tickerUrl);
  } catch {
    onPage();
    return () => clearInterval(id);
  }
  w.onmessage = () => cb();
  w.onerror = onPage;
  w.postMessage(ms);
  return () => {
    w.onmessage = w.onerror = null;
    w.terminate();
    clearInterval(id);
  };
}

/** The ticker for whatever plays: in a bounce it runs on the render's clock. */
export function startTicker(cb: () => void, ms = TICK_MS): () => void {
  return isBouncing() ? every(ms, cb) : startWallTicker(cb, ms);
}
