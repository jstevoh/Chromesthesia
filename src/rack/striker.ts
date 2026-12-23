// Turns the scan points into notes for the Rack (PLAN 27). A scan point gives a pitch and
// a level many times a second; a plucked or struck instrument needs to know when to play.
// A voice is struck when its gate opens and when its note changes, and never faster than a
// player could.
import type { RackEvent } from './settings';

const MIN_GAP = 0.09; // s between strikes of one voice: sixteenths up to 160 BPM
const NEW_NOTE = 0.8; // semitones: less than the smallest step of a scale, more than drift
const ROLL = 0.045;   // s between notes that land together, at full strum

export interface ScanVoice { hz: number; level: number; bright: number; pan: number; open: boolean; /** Whether a note starts now, for a scan that decides that itself. */ strike?: boolean }

export class Striker {
  private last: { at: number; hz: number; struck: boolean; sent: boolean; due: number }[];
  private rollAt = -1; private rolled = 0;
  constructor(voices = 16) { this.last = Array.from({ length: voices }, () => ({ at: -1, hz: 0, struck: false, sent: false, due: -1 })); }

  /** The event for one voice at time `at`, or null for one that is closed and was already. */
  read(voice: number, at: number, v: ScanVoice, strum: number): RackEvent | null {
    const l = this.last[voice];
    if (!v.open && !l.sent) return null;
    const moved = l.hz === 0 || Math.abs(12 * Math.log2(v.hz / l.hz)) > NEW_NOTE;
    const strike = v.open && (v.strike ?? (!l.struck || moved)) && at - l.at >= MIN_GAP;
    // A strike that is still rolling comes first: a close that overtook it would leave the
    // note it starts held for ever.
    let when = Math.max(at, l.due);
    if (strike) {
      if (at - this.rollAt > 0.03) { this.rollAt = at; this.rolled = 0; }
      when = Math.max(when, at + this.rolled++ * ROLL * strum);
      l.due = when; l.at = at; l.struck = true;
    } else if (!v.open) l.struck = false;
    // A note keeps its pitch while a new one waits to be struck, and while it rings out.
    if (strike || (v.open && !moved)) l.hz = v.hz;
    l.sent = v.open;
    return { at: when, voice, hz: l.hz || v.hz, level: v.level, bright: v.bright, pan: v.pan, open: v.open, strike };
  }

  reset() {
    this.rollAt = -1;
    this.last.forEach(l => { l.at = l.due = -1; l.hz = 0; l.struck = l.sent = false; });
  }
}
