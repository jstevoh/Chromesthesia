// Notes out (PLAN 14b): the scanner's sixteen voices as MIDI notes. A voice's gate opening
// is a note-on, with the picture's level as its velocity; its gate closing is a note-off;
// and a pitch that moves to another semitone while the gate is open is a new note.
//
// The Rack (src/rack) strikes its voices by rules of its own and spreads a chord out in
// time, so with it playing a strike is the note, at the strike's own time and pitch.
//
// 'one' puts every voice on one channel, each pitch rounded to its nearest note. 'each'
// gives every point a channel of its own, with pitch bend for what is between the notes.

export type OutMode = 'one' | 'each';
export type Send = (bytes: number[], ms: number) => void;

const MOVED = 0.6; // semitones from the note before it changes: past half, so it can't flicker
const SHORTEST = 50; // ms: a voice sliding over the picture changes note at most this often
const BEND_RANGE = 2; // semitones: what a synth bends by unless told otherwise
const BEND_STEP = 0.05; // semitones, and
const BEND_GAP = 20; // ms: smaller or sooner bends aren't sent, so sixteen fit down a MIDI cable

interface Voice { note: number; ch: number; since: number; bend: number; bent: number }

export class NoteOut {
  mode: OutMode = 'one';
  /** The channel for 'one', 0 to 15. */
  channel = 0;
  private readonly voices = new Map<number, Voice>();
  private readonly holding = new Map<number, number>(); // voices on each channel's note
  private readonly freed = new Map<number, number>(); // when each key was last let go of
  private last = 0; // the latest time sent for: an off must not overtake it

  constructor(private readonly send: Send) {}

  get sounding(): number { return this.voices.size; }

  private emit(bytes: number[], ms: number) { this.last = Math.max(this.last, ms); this.send(bytes, ms); }

  private start(i: number, midi: number, level: number, at: number) {
    const note = Math.round(midi), ch = this.mode === 'each' ? i % 16 : this.channel;
    const ms = Math.max(at, this.freed.get(ch * 128 + note) ?? 0);
    const v: Voice = { note, ch, since: ms, bend: 0, bent: ms };
    if (this.mode === 'each') { v.bend = midi - note; this.emit(this.bendBytes(ch, v.bend), ms); }
    const key = ch * 128 + note, n = this.holding.get(key) ?? 0;
    this.holding.set(key, n + 1);
    // Two points on one note of one channel are one key held down: played once, let go once.
    if (n === 0) this.emit([0x90 | ch, note, Math.max(1, Math.min(127, Math.round(level * 127)))], ms);
    this.voices.set(i, v);
  }

  private end(i: number, at: number) {
    const v = this.voices.get(i);
    if (!v) return;
    const ms = Math.max(at, v.since); // a strummed note may not have begun yet
    this.voices.delete(i);
    const key = v.ch * 128 + v.note, n = (this.holding.get(key) ?? 1) - 1;
    if (n > 0) { this.holding.set(key, n); return; }
    this.holding.delete(key);
    this.freed.set(key, ms);
    this.emit([0x80 | v.ch, v.note, 0], ms);
  }

  private bendBytes(ch: number, semis: number) {
    const x = Math.max(0, Math.min(16383, Math.round(8192 + semis / BEND_RANGE * 8192)));
    return [0xe0 | ch, x & 127, x >> 7];
  }

  /**
   * Voice `i` as the scan leaves it, for time `ms` on the page's clock. `strike` says
   * whether a new note begins, for a voice that decides that itself (the Rack's).
   */
  voice(i: number, ms: number, on: boolean, freq: number, level: number, strike?: boolean) {
    const midi = freq > 0 ? 69 + 12 * Math.log2(freq / 440) : NaN;
    if (!on || !(midi > -0.5 && midi < 127.5)) { this.end(i, ms); return; }
    const v = this.voices.get(i);
    if (strike) { this.end(i, ms); this.start(i, midi, level, ms); return; }
    if (!v) { if (strike === undefined) this.start(i, midi, level, ms); return; }
    if (Math.abs(midi - v.note) > MOVED) {
      if (strike === false) return;
      if (ms - v.since < SHORTEST) return;
      this.end(i, ms);
      this.start(i, midi, level, ms);
    } else if (this.mode === 'each' && Math.abs(midi - v.note - v.bend) >= BEND_STEP && ms - v.bent >= BEND_GAP) {
      v.bend = midi - v.note; v.bent = ms;
      this.emit(this.bendBytes(v.ch, v.bend), ms);
    }
  }

  /** Let go of everything, after whatever is already on its way. */
  allOff(ms: number) {
    const at = Math.max(ms, this.last);
    for (const i of [...this.voices.keys()]) this.end(i, at);
  }

  /** The port is gone: nothing to let go of. */
  forget() { this.voices.clear(); this.holding.clear(); this.freed.clear(); this.last = 0; }
}
