// Play on change (PLAN 14m, roadmap 1.32): a voice sounds when the colour under its point has
// changed by more than a set amount since the note before, and is quiet over even colour.

/** s between two notes of one voice, at least: sixteenths at 125 BPM. */
const MIN_GAP = 0.12;
/** s a note is held, at least, before its release. */
const MIN_HOLD = 0.15;
export const CHANGE_RANGE = { min: 0.02, max: 0.5, usual: 0.12 };

interface Heard { r: number; g: number; b: number; at: number; until: number; freq: number }

export class ChangeGate {
  private heard: (Heard | null)[] = [];

  /** Whether voice `i` starts a note at time `at` (s) on a colour of 0 to 255 a channel. */
  strikes(i: number, at: number, r: number, g: number, b: number, amount: number): boolean {
    const h = this.heard[i];
    return !h || (at - h.at >= MIN_GAP && Math.hypot(r - h.r, g - h.g, b - h.b) / (255 * Math.sqrt(3)) > amount);
  }
  /** A note begins: it keeps this pitch, and is held for `hold` seconds. */
  strike(i: number, at: number, r: number, g: number, b: number, freq: number, hold: number) {
    this.heard[i] = { r, g, b, at, until: at + Math.max(MIN_HOLD, hold), freq };
  }
  holds(i: number, at: number): boolean { const h = this.heard[i]; return !!h && at < h.until; }
  /** The pitch of the voice's last note. */
  pitch(i: number): number | undefined { return this.heard[i]?.freq; }
  /** The next colour is a new one, whatever it is. */
  forget(i?: number) { if (i === undefined) this.heard = []; else this.heard[i] = null; }
}
