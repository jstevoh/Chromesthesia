// The effects of the scanner, the drone and the sequencer: a chain of four slots each. The
// live app and Export WAV both build them here, on a context of their own. effectNodes.ts has
// the effects themselves. `npm run check:effects` compares the chains with the ones App.tsx
// used to hold.
//
//   input → character → movement → diffusion → texture → output (trim)
import { buildEffect, type EffectSources } from './effectNodes';
import { dropEffect, moveEffect, type EffectNode, type Params } from './effectSettings';

const SLOTS = ['character', 'movement', 'diffusion', 'texture'] as const;
/** The effect in each slot, 'none' for none, and its sliders' settings. */
export type ChainSettings = Record<typeof SLOTS[number], { effect: string; params: Params }>;

export type EffectChain = {
  /** What goes through the chain connects here. */
  input: GainNode;
  /** What comes out. The caller connects it. */
  output: AudioNode;
  /**
   * Put these effects in the slots. An effect that is there already is only moved to its new
   * settings, and left alone if `params` is the same object. Stopped, there are none.
   */
  set: (settings: ChainSettings, playing: boolean) => void;
  /** Have the next set() build every effect afresh, so that nothing of the last patch rings on. */
  renew: () => void;
  /** The level after the effects. */
  setTrim: (gain: number, now: number) => void;
};

export type Effects = {
  scanner: EffectChain; drone: EffectChain; sequencer: EffectChain;
  /** Take every node apart, so that what is left of a cancelled export costs nothing. */
  disconnect: () => void;
};

export type EffectsStart = {
  /** The scanner's trim: its patch's level. The other two start at 1. */
  scannerTrim: number;
  /** Whether a scanner voice sounds right now, for Swell. */
  sounding: () => boolean;
};

/** One place in a chain, with nothing in it: the sound goes straight through. */
function buildSlot(ctx: BaseAudioContext, sources: EffectSources) {
  const input = ctx.createGain(), output = ctx.createGain();
  input.connect(output);
  let nodes: EffectNode[] = [], current = 'none', last: Params = {};
  const empty = () => {
    dropEffect(nodes);
    nodes = [];
    input.disconnect();
  };
  return {
    input, output,
    set(effect: string, params: Params, playing: boolean) {
      const before = last;
      last = params;
      if (current === effect && (effect === 'none' || (nodes.length > 0 && playing))) {
        if (before === params) return; // another slot's change: leave this one's nodes alone
        try {
          moveEffect(ctx, effect, nodes, input, before, params);
        } catch (e) {
          console.warn('Error updating effect:', e);
        }
        return;
      }
      empty();
      current = effect;
      if (effect === 'none' || !playing) {
        input.connect(output);
        return;
      }
      try {
        nodes = buildEffect(ctx, effect, params, input, output, sources);
      } catch (e) {
        console.error('Error setting up effect:', e);
        input.connect(output);
      }
    },
    renew() { current = ''; },
    disconnect() {
      empty();
      output.disconnect();
    },
  };
}

function buildChain(ctx: BaseAudioContext, sources: EffectSources, trim: number): EffectChain & { disconnect: () => void } {
  const slots = SLOTS.map(() => buildSlot(ctx, sources)), last = slots[slots.length - 1].output;
  slots.slice(1).forEach((slot, i) => slots[i].output.connect(slot.input));
  last.gain.value = trim;
  return {
    input: slots[0].input, output: last,
    set: (settings, playing) => SLOTS.forEach((name, i) => slots[i].set(settings[name].effect, settings[name].params, playing)),
    renew: () => slots.forEach(slot => slot.renew()),
    setTrim: (gain, now) => { last.gain.setTargetAtTime(gain, now, 0.05); },
    disconnect: () => slots.forEach(slot => slot.disconnect()),
  };
}

function whiteNoise(ctx: BaseAudioContext, seconds: number): AudioBuffer {
  const buffer = ctx.createBuffer(1, ctx.sampleRate * seconds, ctx.sampleRate), data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  return buffer;
}

/** The three chains, with no effects in them; each chain's set() puts them in. */
export function buildEffects(ctx: BaseAudioContext, { scannerTrim, sounding }: EffectsStart): Effects {
  const sources = { noise: whiteNoise(ctx, 2), sounding };
  const scanner = buildChain(ctx, sources, scannerTrim), drone = buildChain(ctx, sources, 1), sequencer = buildChain(ctx, sources, 1);
  return {
    scanner, drone, sequencer,
    disconnect: () => { for (const chain of [scanner, drone, sequencer]) chain.disconnect(); },
  };
}
