// Knobs in (PLAN 14b): which control a controller message moves, learning a new one, and
// soft takeover. A knob does nothing until it reaches the control's present value, so a
// control never jumps when a patch or a finger has moved it since the knob last did.
import { DEFAULT_BINDINGS, TARGET_IDS, fromKnob, toKnob, type Binding, type Bindings, type TargetId } from './targets';

const REACHED = 3 / 127; // this close to the control's value, the knob takes hold
const SAME = 1e-6;

interface Hold { held: boolean; knob: number | null; shown: number | undefined; sent: number[] }

export class ControlIn {
  bindings: Bindings;
  learning: TargetId | null = null;
  /** Larger steps for a control, such as whole quarters for a synced scan speed. */
  steps: Partial<Record<TargetId, number>> = {};
  private readonly holds = new Map<TargetId, Hold>();

  constructor(bindings: Bindings = DEFAULT_BINDINGS) { this.bindings = { ...bindings }; }

  private hold(id: TargetId): Hold {
    let h = this.holds.get(id);
    if (!h) this.holds.set(id, h = { held: false, knob: null, shown: undefined, sent: [] });
    return h;
  }

  /** The app's values as last drawn; `undefined` for a control that isn't there now. */
  shown(values: Partial<Record<TargetId, number>>) {
    for (const id of TARGET_IDS) {
      const h = this.hold(id), v = values[id];
      if (v === h.shown) continue;
      h.shown = v;
      // A value this knob sent comes back a frame or more later. Any other was moved by
      // something else, and the knob has to reach it again.
      const mine = v === undefined ? -1 : h.sent.findIndex(s => Math.abs(s - v) < SAME);
      if (mine >= 0) h.sent.splice(0, mine + 1);
      else { h.held = false; h.sent = []; }
    }
  }

  /** Whether the knob last moved for this control is still short of its value. */
  waiting(id: TargetId): boolean {
    const h = this.hold(id);
    return !h.held && h.knob !== null && h.shown !== undefined;
  }

  bind(id: TargetId, binding: Binding | null) {
    if (binding) {
      // One knob, one control: learning a knob takes it from whatever had it.
      for (const other of TARGET_IDS) {
        const b = this.bindings[other];
        if (b && b.cc === binding.cc && (b.ch === null || binding.ch === null || b.ch === binding.ch)) delete this.bindings[other];
      }
      this.bindings[id] = binding;
    } else delete this.bindings[id];
    const h = this.hold(id);
    h.held = false; h.knob = null; h.sent = [];
  }

  /** A controller message. Returns the values to set, or `learned` when it was taken for that. */
  message(ch: number, cc: number, data: number): { learned: boolean; set: Partial<Record<TargetId, number>> } {
    const set: Partial<Record<TargetId, number>> = {};
    if (cc >= 120) return { learned: false, set }; // channel mode messages, not knobs
    if (this.learning) {
      this.bind(this.learning, { cc, ch });
      this.hold(this.learning).knob = data / 127; // where it stands, to turn from
      this.learning = null;
      return { learned: true, set };
    }
    const knob = data / 127;
    for (const id of TARGET_IDS) {
      const b = this.bindings[id];
      if (!b || b.cc !== cc || (b.ch !== null && b.ch !== ch)) continue;
      const h = this.hold(id), before = h.knob;
      h.knob = knob;
      if (h.shown === undefined) continue;
      if (!h.held) {
        const at = toKnob(id, h.shown);
        const passed = before !== null && (before - at) * (knob - at) <= 0;
        if (!passed && Math.abs(knob - at) > REACHED) continue;
        h.held = true;
      }
      const v = fromKnob(id, knob, this.steps[id]);
      h.sent.push(v);
      if (h.sent.length > 64) h.sent.shift();
      set[id] = v;
    }
    return { learned: false, set };
  }
}
