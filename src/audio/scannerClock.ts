// The scanner's step clock (PLAN item 7, roadmap 1.07).
//
// With the Step Sequencer on, the scanner samples the picture once per 16th note and
// plays what it finds exactly on the step, on the audio clock. It used to round its scan
// phase down instead, on animation frames: a step then lasted a 16th divided by the scan
// speed, so it was on the tempo only at one speed, and it drifted from everything else.
//
// On its own the scanner runs a StepScheduler at the global tempo. When the drone
// sequencer is synced to global, there is one grid, not two at the same tempo: the
// scanner plays on the drone sequencer's steps (its swing included), and a drone
// sequencer that starts second starts on the scanner's next step (`nextOn`).

import { StepScheduler, LOOKAHEAD } from '../lib/stepScheduler';

const LATE = 0.05; // s: as StepScheduler's, a step missed by more than this is skipped
const SAME = 0.001; // s: two times this close are one step
const DUE = 0.0125; // s: half the ticker's 25 ms, so what waits for a step is early or late by at most that

export interface ScannerStep {
  /** When the step plays, in seconds on the audio clock. */
  time: number;
  /** Seconds since the step before: how far the scan moves. */
  seconds: number;
}

export class ScannerClock {
  private clock: unknown = null;
  private last: number | null = null;
  private base = 0.125;
  private onStep: (step: ScannerStep) => void = () => {};
  private readonly own = new StepScheduler({ stepDuration: () => this.base, onStep: (_, time) => this.take(time) });
  private waiting: { time: number; run: () => void }[] = [];

  private take(time: number) {
    const seconds = this.last === null ? this.base : Math.max(0, time - this.last);
    this.last = time;
    this.onStep({ time, seconds });
  }

  /**
   * Play every step due in the lookahead. `clock` is the AudioContext `now` is read from;
   * `leader` is the drone sequencer's scheduler when it is synced to global, else null.
   */
  poll(now: number, clock: unknown, bpm: number, leader: StepScheduler | null, onStep: (step: ScannerStep) => void) {
    this.base = bpm > 0 ? 60 / (bpm * 4) : 0.125;
    this.onStep = onStep;
    if (this.clock !== clock) { this.clock = clock; this.last = null; this.own.stop(); }
    if (leader?.running && leader.clock === clock) {
      for (const time of [...leader.recent]) {
        if (time >= now - LATE && (this.last === null || time > this.last + SAME)) this.take(Math.max(time, now));
      }
      this.own.nextTime = leader.nextTime; // carry on from here if the leader stops
      return;
    }
    if (!this.own.running) this.own.start(now);
    this.own.poll(now);
  }

  /** The next step's time on `clock`, or null when the scanner isn't stepping on it. */
  nextOn(clock: unknown): number | null {
    return this.clock === clock ? this.own.nextTime : null;
  }

  /** Whether a step already scheduled is still to play: the voices are its until then. */
  pending(now: number): boolean {
    return this.last !== null && this.last > now && this.last <= now + 2 * LOOKAHEAD;
  }

  /** Run `run` when `time` is heard, for what Web Audio can't schedule (wave, drawing). */
  at(time: number, run: () => void) { this.waiting.push({ time, run }); }

  /** Run what is due. Called from the ticker and from the animation frame. */
  flush(now: number) {
    while (this.waiting.length && this.waiting[0].time <= now + DUE) this.waiting.shift()!.run();
  }

  /** Forget the grid. Steps already scheduled still count as `pending`. */
  stop() { this.own.stop(); }

  /** Start from nothing, for another context's clock (a bounce's, and the live one after it). */
  reset() { this.clock = null; this.last = null; this.waiting = []; this.own.stop(); }

  /** Drop what waits for steps that will not be heard. */
  clear() { this.waiting = []; }
}
