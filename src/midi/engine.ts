// Web MIDI for the app (PLAN 14b, roadmap 1.43): the browser's ports on one side, the
// controls and the scanner's voices on the other. It lives outside React, so a turning
// knob or a scan frame draws nothing by itself; the panel reads it with `subscribe`.
import { isBouncing } from '../bounce/offlineClock';
import { ControlIn } from './controlIn';
import { keyFromNotes, type Key } from './keys';
import { NoteOut, type OutMode } from './noteOut';
import { DEFAULT_BINDINGS, TARGET_IDS, type Bindings, type TargetId } from './targets';

/** A control: its value and its setter. Missing: nothing to move now (an empty effect slot). */
export type Controls = Partial<Record<TargetId, { value: number; set: (v: number) => void; label?: string }>>;
export type MidiStatus = 'off' | 'asking' | 'on' | 'refused' | 'unsupported';

interface Saved { on: boolean; output: string; mode: OutMode; channel: number; keys: boolean; bindings: Bindings }
const KEY = 'chromesthesia.midi';
const FRAME = 16; // ms: a knob sends faster than the page can draw, so only its latest value is set
const CHORD = 30; // ms for a chord's keys to land
const AHEAD = 1000; // ms: the furthest ahead a note is ever dated (the Rack's widest strum is 0.7 s)

const whole = (x: unknown, max: number): x is number => Number.isInteger(x) && (x as number) >= 0 && (x as number) <= max;

function load(): Saved {
  const s: Saved = { on: false, output: '', mode: 'one', channel: 0, keys: true, bindings: { ...DEFAULT_BINDINGS } };
  try {
    const o = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    if (!o || typeof o !== 'object') return s;
    if (typeof o.on === 'boolean') s.on = o.on;
    if (typeof o.output === 'string') s.output = o.output;
    if (o.mode === 'one' || o.mode === 'each') s.mode = o.mode;
    if (whole(o.channel, 15)) s.channel = o.channel;
    if (typeof o.keys === 'boolean') s.keys = o.keys;
    if (o.bindings && typeof o.bindings === 'object') {
      s.bindings = {};
      for (const id of TARGET_IDS) {
        const b = o.bindings[id];
        if (b && whole(b.cc, 119) && (b.ch === null || whole(b.ch, 15))) s.bindings[id] = { cc: b.cc, ch: b.ch };
      }
    }
  } catch { /* nothing saved, or storage is off */ }
  return s;
}

export class MidiEngine {
  status: MidiStatus = typeof navigator !== 'undefined' && 'requestMIDIAccess' in navigator ? 'off' : 'unsupported';
  readonly controls: ControlIn;
  readonly notes = new NoteOut((bytes, ms) => { try { this.port?.send(bytes, ms); } catch { /* unplugged */ } });
  /** What the keyboard last chose, for the panel. */
  key: Key | null = null;
  keys: boolean;
  outputName: string;
  onKey: (key: Key) => void = () => {};
  /** Turned on by the player: ask again on the next visit without a click. */
  private readonly wasOn: boolean;
  private access: MIDIAccess | null = null;
  private port: MIDIOutput | null = null;
  private targets: Controls = {};
  private pending: Partial<Record<TargetId, number>> = {};
  private flushTimer: ReturnType<typeof setTimeout> | null = null;
  private keyTimer: ReturnType<typeof setTimeout> | null = null;
  private readonly held = new Map<string, number>();
  private readonly listeners = new Set<() => void>();
  private version = 0;

  constructor() {
    const s = load();
    this.controls = new ControlIn(s.bindings);
    this.notes.mode = s.mode; this.notes.channel = s.channel;
    this.keys = s.keys; this.outputName = s.output; this.wasOn = s.on;
  }

  // ---- For React ----
  subscribe = (f: () => void) => { this.listeners.add(f); return () => { this.listeners.delete(f); }; };
  snapshot = () => this.version;
  private changed() { this.version++; this.listeners.forEach(f => f()); }
  private save(on = this.status === 'on') {
    const s: Saved = { on, output: this.outputName, mode: this.notes.mode, channel: this.notes.channel, keys: this.keys, bindings: this.controls.bindings };
    try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* storage is off */ }
  }

  /** The app's controls as just drawn. */
  update(targets: Controls, steps: Partial<Record<TargetId, number>>, onKey: (key: Key) => void) {
    const names = (t: Controls) => TARGET_IDS.map(id => t[id]?.label ?? !!t[id]).join();
    const renamed = names(targets) !== names(this.targets); // another effect in a slot
    this.targets = targets; this.onKey = onKey; this.controls.steps = steps;
    this.controls.shown(Object.fromEntries(TARGET_IDS.map(id => [id, targets[id]?.value])));
    if (renamed) this.changed();
  }
  labelOf(id: TargetId) { return this.targets[id]?.label; }
  has(id: TargetId) { return !!this.targets[id]; }

  // ---- Ports ----
  /** Connect without asking, if the player had MIDI on and the browser still allows it. */
  async resume() {
    if (this.status !== 'off' || !this.wasOn) return;
    try {
      const p = await navigator.permissions.query({ name: 'midi' as PermissionName });
      if (p.state === 'granted') await this.connect();
    } catch { /* a browser that can't say: wait for the button */ }
  }

  async connect() {
    if (this.status !== 'off' && this.status !== 'refused') return;
    this.status = 'asking'; this.changed();
    try {
      this.access = await navigator.requestMIDIAccess({ sysex: false });
      this.status = 'on';
      this.access.onstatechange = () => this.ports();
      this.ports(); this.save();
    } catch {
      this.status = 'refused'; this.changed();
    }
  }

  disconnect() {
    this.silence();
    if (this.access) {
      this.access.onstatechange = null;
      this.access.inputs.forEach(i => { i.onmidimessage = null; });
    }
    this.access = null; this.port = null; this.notes.forget(); this.held.clear();
    this.controls.learning = null;
    this.status = 'off'; this.save(); this.changed();
  }

  get inputs(): string[] { return this.access ? [...this.access.inputs.values()].filter(p => p.state === 'connected').map(p => p.name || 'MIDI input') : []; }
  get outputs(): string[] { return this.access ? [...new Set([...this.access.outputs.values()].filter(p => p.state === 'connected').map(p => p.name || 'MIDI output'))] : []; }

  private ports() {
    if (!this.access) return;
    this.access.inputs.forEach(i => { i.onmidimessage = (e) => this.receive(e, i.name ?? ''); });
    const port = [...this.access.outputs.values()].find(p => p.state === 'connected' && this.outputName && (p.name || 'MIDI output') === this.outputName) ?? null;
    if (port !== this.port) {
      if (this.port?.state === 'connected') this.silence();
      this.notes.forget();
      this.port = port;
    }
    this.changed();
  }

  setOutput(name: string) { this.outputName = name; this.ports(); this.save(); }
  setMode(mode: OutMode) { this.silence(); this.notes.mode = mode; this.save(); this.changed(); }
  setChannel(channel: number) { this.silence(); this.notes.channel = channel; this.save(); this.changed(); }
  setKeys(on: boolean) { this.keys = on; this.held.clear(); this.save(); this.changed(); }

  learn(id: TargetId | null) { this.controls.learning = id; this.changed(); }
  unbind(id: TargetId) { this.controls.bind(id, null); this.save(); this.changed(); }
  resetBindings() {
    for (const id of TARGET_IDS) this.controls.bind(id, null);
    for (const id of TARGET_IDS) { const b = DEFAULT_BINDINGS[id]; if (b) this.controls.bind(id, { ...b }); }
    this.controls.learning = null; this.save(); this.changed();
  }

  // ---- In ----
  private receive(e: MIDIMessageEvent, from: string) {
    const [status, a, b] = e.data ?? [];
    if (status === undefined || a === undefined || b === undefined) return;
    const kind = status & 0xf0, ch = status & 15;
    if (kind === 0xb0) {
      const { learned, set } = this.controls.message(ch, a, b);
      if (learned) this.save();
      Object.assign(this.pending, set);
      this.flushTimer ??= setTimeout(() => this.flush(), FRAME);
    } else if (kind === 0x90 || kind === 0x80) {
      // A virtual cable brings our own notes back in: they are not a player's keys.
      if (!this.keys || (this.port && from === this.port.name)) return;
      const id = `${from}|${ch}|${a}`;
      if (kind === 0x80 || b === 0) { this.held.delete(id); return; }
      this.held.set(id, a);
      const held = [...this.held.values()];
      if (this.keyTimer) clearTimeout(this.keyTimer);
      this.keyTimer = setTimeout(() => {
        this.key = keyFromNotes(held, a);
        this.onKey(this.key);
        this.changed();
      }, CHORD);
    }
  }

  private flush() {
    this.flushTimer = null;
    const set = this.pending;
    this.pending = {};
    for (const id of TARGET_IDS) { const v = set[id]; if (v !== undefined) this.targets[id]?.set(v); }
    this.changed();
  }

  // ---- Out ----
  get sending(): boolean { return this.port !== null; }

  /** Scanner voice `i`, for time `at` on the audio clock: when its sound is heard. */
  voice(ctx: AudioContext, at: number, i: number, on: boolean, freq = 0, level = 0, strike?: boolean) {
    // A bounce scans many times faster than it sounds: a DAW must not get its notes.
    if (!this.port || isBouncing()) return;
    this.notes.voice(i, pageTime(ctx, at), on, freq, level, strike);
  }

  silence() { this.notes.allOff(performance.now()); }
}

/** A time on the audio clock as a time on the page's, which is what MIDI output is dated by. */
export function pageTime(ctx: AudioContext, at: number): number {
  const now = performance.now(), t = ctx.getOutputTimestamp?.();
  const ms = t?.contextTime && t.performanceTime
    ? t.performanceTime + (at - t.contextTime) * 1000
    : now + (at - ctx.currentTime) * 1000;
  return Math.max(now, Math.min(now + AHEAD, ms));
}
