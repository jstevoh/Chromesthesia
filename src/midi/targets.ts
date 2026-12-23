// What a MIDI knob can move (PLAN 14b, roadmap 1.43): each control's range, how a knob's
// travel maps to it, and the controller number it answers to before anything is learned.

export const TARGETS = {
  scanSpeed: { label: 'Scan speed', min: 0.1, max: 5, step: 0.01, log: true },
  scanCenterX: { label: 'Centre across', min: 0, max: 1, step: 0.001 },
  scanCenterY: { label: 'Centre down', min: 0, max: 1, step: 0.001 },
  scanScale: { label: 'Scan scale', min: 0.1, max: 3, step: 0.01, log: true },
  triggerThreshold: { label: 'Trigger threshold', min: 0, max: 0.5, step: 0.005 },
  bpm: { label: 'Tempo', min: 40, max: 240, step: 1 },
  volume: { label: 'Master volume', min: 0, max: 1, step: 0.001 },
  synthVolume: { label: 'Scanner volume', min: 0, max: 1, step: 0.001 },
  droneVolume: { label: 'Drone volume', min: 0, max: 1, step: 0.001 },
  seqVolume: { label: 'Sequencer volume', min: 0, max: 1, step: 0.001 },
  reverb: { label: 'Reverb', min: 0, max: 1, step: 0.001 },
  compression: { label: 'Glue compression', min: 0, max: 1, step: 0.001 },
  saturation: { label: 'Saturation', min: 0, max: 1, step: 0.001 },
  filter: { label: 'Master filter', min: 0, max: 1, step: 0.001 },
  // The first two settings of whatever effect each scanner slot holds.
  character1: { label: 'Character 1', min: 0, max: 1, step: 0.001 },
  character2: { label: 'Character 2', min: 0, max: 1, step: 0.001 },
  movement1: { label: 'Movement 1', min: 0, max: 1, step: 0.001 },
  movement2: { label: 'Movement 2', min: 0, max: 1, step: 0.001 },
  diffusion1: { label: 'Diffusion 1', min: 0, max: 1, step: 0.001 },
  diffusion2: { label: 'Diffusion 2', min: 0, max: 1, step: 0.001 },
  texture1: { label: 'Texture 1', min: 0, max: 1, step: 0.001 },
  texture2: { label: 'Texture 2', min: 0, max: 1, step: 0.001 },
} satisfies Record<string, { label: string; min: number; max: number; step: number; log?: boolean }>;

export type TargetId = keyof typeof TARGETS;
export const TARGET_IDS = Object.keys(TARGETS) as TargetId[];

/** A controller number, on one channel (0 to 15) or on any (null). */
export interface Binding { cc: number; ch: number | null }
export type Bindings = Partial<Record<TargetId, Binding>>;

// Where MIDI gives a controller a meaning, that one: 1 mod wheel, 7 volume, 74 brightness,
// 91 reverb. 16 to 19 are its "general purpose" knobs. The rest are learned.
export const DEFAULT_BINDINGS: Bindings = {
  scanSpeed: { cc: 16, ch: null },
  scanCenterX: { cc: 17, ch: null },
  scanCenterY: { cc: 18, ch: null },
  scanScale: { cc: 1, ch: null },
  volume: { cc: 7, ch: null },
  filter: { cc: 74, ch: null },
  reverb: { cc: 91, ch: null },
};

type Spec = { min: number; max: number; step: number; log?: boolean };
const clamp01 = (x: number) => Math.max(0, Math.min(1, x));

/** A control's value as knob travel, 0 to 1. */
export function toKnob(id: TargetId, value: number): number {
  const s: Spec = TARGETS[id];
  if (s.log) return clamp01(Math.log(Math.max(s.min, value) / s.min) / Math.log(s.max / s.min));
  return clamp01((value - s.min) / (s.max - s.min));
}

/** Knob travel as the control's value, on its steps (`step` replaces them if given). */
export function fromKnob(id: TargetId, knob: number, step?: number): number {
  const s: Spec = TARGETS[id], by = step ?? s.step, k = clamp01(knob);
  const v = s.log ? s.min * Math.pow(s.max / s.min, k) : s.min + (s.max - s.min) * k;
  const low = Math.max(s.min, s.min > 0 && by > s.min ? by : s.min);
  return Number(Math.max(low, Math.min(s.max, Math.round(v / by) * by)).toFixed(6));
}
