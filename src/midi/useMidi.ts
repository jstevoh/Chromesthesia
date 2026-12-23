import { useEffect, useState } from 'react';
import { MidiEngine, type Controls } from './engine';
import type { Key } from './keys';
import type { TargetId } from './targets';

type Params = Record<string, number>;
export type EffectSlot = {
  slot: 'character' | 'movement' | 'diffusion' | 'texture';
  /** The settings its effect has, in order; none when the slot is empty. */
  defs: { id: string; label: string; default: number }[];
  params: Params;
  set: (f: (p: Params) => Params) => void;
};

/**
 * The app's MIDI. `controls` are the plain sliders as [value, setter]; `slots` are the
 * scanner's effects, whose first two settings a knob can move. `playing` false lets go of
 * every note; so does a change of `perf`, which leaves half the voices out of the scan.
 */
export function useMidi(p: {
  controls: Partial<Record<TargetId, [number, (v: number) => void]>>;
  slots: EffectSlot[];
  steps?: Partial<Record<TargetId, number>>;
  onKey: (key: Key) => void;
  playing: boolean;
  perf: boolean;
}): MidiEngine {
  const [midi] = useState(() => new MidiEngine());

  useEffect(() => {
    const all: Controls = {};
    for (const [id, c] of Object.entries(p.controls) as [TargetId, [number, (v: number) => void]][]) all[id] = { value: c[0], set: c[1] };
    for (const { slot, defs, params, set } of p.slots) {
      defs.slice(0, 2).forEach((d, i) => {
        all[`${slot}${i + 1}` as TargetId] = { value: params[d.id] ?? d.default, set: v => set(old => ({ ...old, [d.id]: v })), label: d.label };
      });
    }
    midi.update(all, p.steps ?? {}, p.onKey);
  });

  useEffect(() => () => midi.silence(), [midi, p.playing, p.perf]);

  useEffect(() => {
    void midi.resume();
    const leave = () => midi.silence();
    window.addEventListener('pagehide', leave);
    return () => window.removeEventListener('pagehide', leave);
  }, [midi]);

  return midi;
}
