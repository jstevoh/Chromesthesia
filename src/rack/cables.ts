// The Rack's cables (PLAN 27, roadmap 1.53): a moving voltage patched to a dial, as on a
// modular. Each voice has its own voltages, so sixteen points never move together. Plain
// TypeScript, like the engine.
import type { RackSettings } from './settings';
import type { Noise, Wander } from './voices';

export const CABLE_FROM = ['light', 'slow', 'steps', 'note'] as const;
export type CableFrom = (typeof CABLE_FROM)[number];
const VOICE_DIALS = ['timbre', 'tone', 'decay', 'body', 'hold'] as const;
const SPACE_DIALS = ['space', 'shimmer', 'echo'] as const;
export const CABLE_TO = [...VOICE_DIALS, ...SPACE_DIALS] as const;
export type CableTo = (typeof CABLE_TO)[number];

export interface Cable {
  /** light: how bright the point's pixel is. slow: a random voltage that glides. steps: one that jumps on a clock. note: how high the note is. */
  from: CableFrom;
  to: CableTo;
  /** -1 to 1: at 1 the voltage's full swing moves the dial its full length either way. */
  amount: number;
}
export const MAX_CABLES = 4;

/** Random steps a second from the speed dial, 0.05 to 8. The slow voltage moves at a quarter of it. */
export const cableHz = (rate: number) => 0.05 * Math.pow(160, rate);
export const CABLE_RATE = 0.45;

/** How long a jump takes: short enough to hear as a step, long enough not to click. */
const SLEW = 0.012;
export const isSpace = (to: CableTo) => (SPACE_DIALS as readonly string[]).includes(to);

export class Patchbay {
  private slow: number[]; private steps: number[]; private light: number[]; private note: number[];
  private live: RackSettings[] = [];
  private clock = 1;

  /** One set of voltages for each of `wanders`, and a last one that the space listens to. */
  constructor(private sr: number, private noise: Noise, private wanders: Wander[]) {
    const zero = () => wanders.map(() => 0);
    this.slow = zero(); this.steps = zero(); this.light = zero(); this.note = zero();
    this.target = zero();
  }
  private target: number[];

  /** Moves the voltages on by `n` samples. */
  step(n: number, s: RackSettings) {
    if (!s.cables?.length) return;
    const dt = n / this.sr, hz = cableHz(s.rate ?? CABLE_RATE);
    this.clock += dt * hz;
    const tick = this.clock >= 1;
    if (tick) this.clock %= 1;
    for (let k = 0; k < this.wanders.length; k++) {
      if (tick) this.target[k] = this.noise.next();
      this.slow[k] = this.wanders[k].step(dt * hz * 0.25);
      this.steps[k] += (this.target[k] - this.steps[k]) * (1 - Math.exp(-dt / SLEW));
    }
  }

  /** What voice `k` hears of the picture and of its own note. */
  hear(k: number, bright: number, hz: number) {
    this.light[k] = 2 * bright - 1;
    this.note[k] = Math.max(-1, Math.min(1, Math.log2(hz / 220) / 2));
    const last = this.wanders.length - 1;
    // The space hears the notes together, each new one a little.
    if (k !== last) { this.light[last] += (this.light[k] - this.light[last]) * 0.2; this.note[last] += (this.note[k] - this.note[last]) * 0.2; }
  }

  /** The dials as the cables hold them now, for voice `k`; for the space with no `k`. With no cables, `s` itself. */
  read(s: RackSettings, k = -1): RackSettings {
    if (!s.cables?.length) return s;
    const space = k < 0, i = space ? this.wanders.length - 1 : k;
    const out = Object.assign(this.live[i] ??= { ...s }, s);
    for (const c of s.cables) {
      if (isSpace(c.to) !== space) continue;
      out[c.to] = Math.max(0, Math.min(1, out[c.to] + c.amount * this[c.from][i]));
    }
    return out;
  }
}
