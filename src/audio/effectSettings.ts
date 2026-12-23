// What each effect slider sets while the effect is playing (PLAN 4, roadmap 1.45).
//
// effectNodes.ts makes an effect's nodes. This table gives, for the effect's settings, the
// values those nodes hold, in the order it returns them, so a slider can move only what it is
// for. `npm run check:effect-sliders` compares the two for every slider: moving it must leave
// the same nodes as building the effect afresh.

import { generateReverbIR } from './reverbIR';

export type Params = Record<string, number>;
/** Swell's settings, which its timer reads. It stands in a node's place in the list. */
export type Swell = { attack: number; sustain: number; stop: () => void };
export type EffectNode = AudioNode | Swell;
/** `curve` and `impulse` are recipes: the shape is made only when its recipe changes. */
type Curve = ['tanh', number] | ['steps', number, number?];
type Impulse = ['room', seconds: number, decay: number, brightness: number] | ['reverse', seconds: number];
/** The settings a table row may give a node. */
type NodeValues = {
  gain?: number, frequency?: number, Q?: number, type?: BiquadFilterType, delayTime?: number, offset?: number,
  threshold?: number, ratio?: number, attack?: number, release?: number, sustain?: number,
  curve?: Curve, impulse?: Impulse,
};

/** The texture filter's cutoff in Hz for its 0 to 1 slider: 200 to 4500, always rising. */
export function filterCutoff(v: number): number {
  return v < 0.5 ? 200 + v * 4000 : 2200 + (v - 0.5) * 4600;
}

export const filterMode = (v: number): BiquadFilterType => v < 0.33 ? 'lowpass' : v < 0.66 ? 'bandpass' : 'highpass';

const same: NodeValues = {}; // a node no slider touches
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

/** The delay swing, in seconds, that a sine of `hz` needs to bend the pitch by `cents`. */
const swing = (cents: number, hz: number) => cents / ((1200 / Math.LN2) * 2 * Math.PI * hz);
// How far each slider bends the pitch at 100 %, and how often. The swing has to stay under
// the delay it moves: 10 ms at least in Doubler, 5 ms in Cassette.
const DETUNE = { cents: 25, hz: 0.6 };
const WOW = { cents: 30, hz: 0.7 }, FLUTTER = { cents: 5, hz: 6.3 };

// Collage's echoes: five at Fibonacci times, then five between and after them, each at the
// geometric mean of its neighbours. [time, level]
const ECHOES = [0.089, 0.144, 0.233, 0.377, 0.610].map((t, i) => [t, 1 / (i + 1)])
  .concat([0.113, 0.183, 0.296, 0.480, 0.776].map((t, i) => [t, 1 / (i + 1.5)]));
const power = (levels: number[]) => levels.reduce((sum, g) => sum + g * g, 0);
const FIVE = power(ECHOES.slice(0, 5).map(e => e[1]));

/**
 * The level of each of Collage's echoes for its 0 to 1 Density: one echo at 0, five at 0.5,
 * ten at 1. They come in one after another, at the same power together, so Density changes
 * how thick the echoes are and not how loud.
 */
export function echoLevels(density: number): number[] {
  const levels = ECHOES.map(([, level], i) => level * (i === 0 ? 1 : i < 5 ? clamp01(density * 8 - (i - 1)) : clamp01((density - 0.5) * 10 - (i - 5))));
  const even = Math.sqrt(FIVE / power(levels));
  return levels.map(g => g * even);
}

// `a` is the first setting, the fallback for the effect's main one.
const TABLE: Record<string, (p: Params, a: number) => NodeValues[]> = {
  // Character
  drive: ({ drive, tone = 0.7, mix = 1 }, a) => {
    const d = drive ?? a;
    return [{ gain: 1 + d * 5 }, { curve: ['tanh', 2 + d * 8] }, { frequency: 1000 + tone * 10000 }, { gain: 0.7 / (1 + d * 2) }, { gain: 1 - mix }, { gain: mix }];
  },
  sweeten: ({ compression, warmth = 0.3, bass = 0.4 }, a) => {
    const c = compression ?? a;
    return [{ threshold: -10 - c * 20, ratio: 1.5 + c * 3 }, { gain: bass * 8 }, { curve: ['tanh', 1 + warmth * 4] }];
  },
  fuzz: ({ fuzz, tone = 0.6, mix = 0.8 }, a) => {
    const f = fuzz ?? a;
    return [{ gain: 1 + f * 3 }, { curve: ['tanh', 5 + f * 25] }, { frequency: 1000 + tone * 9000 }, { gain: 0.5 / (1 + f) }, { gain: 1 - mix }, { gain: mix }];
  },
  howl: ({ drive, frequency = 0.5, resonance = 0.5 }, a) =>
    [{ curve: ['tanh', 3 + (drive ?? a) * 12] }, { frequency: 400 + frequency * 2500, Q: 2 + resonance * 10 }, { gain: 0.4 / (1 + resonance * 0.5) }],
  swell: ({ attack, sustain = 0.7 }, a) => [same, { attack: attack ?? a, sustain }],
  crush: ({ bitDepth, saturation = 0.3, mix = 0.8 }, a) =>
    [{ curve: ['tanh', 1 + saturation * 5] }, { curve: ['steps', Math.floor(3 + (1 - (bitDepth ?? a)) * 8)] }, same, { gain: 1 - mix }, { gain: mix }],
  // Movement
  doubler: ({ delay, mix = 0.5, detune = 0.3 }, a) => [{ delayTime: 0.01 + (delay ?? a) * 0.04 }, { gain: 1 - mix }, { gain: mix },
    { frequency: DETUNE.hz }, { gain: swing(detune * DETUNE.cents, DETUNE.hz) }],
  vibrato: ({ rate, depth = 0.5 }, a) => [same, { frequency: 1 + (rate ?? a) * 6 }, { gain: 0.001 + depth * 0.004 }],
  phaser: ({ rate, depth = 0.5, feedback = 0.4 }, a) =>
    [...Array.from({ length: 8 }, () => ({ Q: 0.5 + depth * 2 })), { frequency: 0.1 + (rate ?? a) * 1.5 }, { gain: 800 + depth * 2000 }, { gain: feedback * 0.5 }],
  tremolo: ({ rate, depth = 0.5 }, a) => [same, { frequency: 1 + (rate ?? a) * 10 }, { gain: depth * 0.8 }, { offset: 1 - depth * 0.8 }],
  pitch: ({ shift, mix = 0.5 }, a) => {
    const s = shift ?? a;
    return [same, { frequency: 5 + s * 40 }, { gain: 0.005 + s * 0.005 }, { gain: 1 - mix }, { gain: mix }];
  },
  vortex: ({ rate, depth = 0.5, feedback = 0.5 }, a) =>
    [same, { gain: 0.3 + feedback * 0.45 }, same, { frequency: 0.08 + (rate ?? a) * 0.4 }, { gain: 0.001 + depth * 0.004 }],
  // Diffusion
  cascade: ({ time, feedback = 0.5, tone = 0.6 }, a) =>
    [{ delayTime: 0.2 + (time ?? a) * 0.6 }, { gain: 0.25 + feedback * 0.45 }, { frequency: 5000 - tone * 2000 }, { frequency: 80 + tone * 100 }],
  reels: ({ time, feedback = 0.5, wow = 0.4, tone = 0.6 }, a) =>
    [{ delayTime: 0.15 + (time ?? a) * 0.35 }, { gain: 0.3 + feedback * 0.4 }, { frequency: 3500 - tone * 1500 }, same, { curve: ['tanh', 1.5 + tone * 2] },
      { frequency: 0.4 + wow * 1.2 }, { gain: 0.001 + wow * 0.003 }, { frequency: 4 + wow * 3 }, { gain: 0.0002 + wow * 0.0003 }],
  echo: ({ time, feedback = 0.5, tone = 0.6, modulation = 0.3 }, a) =>
    [{ delayTime: 0.15 + (time ?? a) * 0.8 }, { gain: 0.3 + feedback * 0.45 }, { frequency: 4000 - tone * 1500 }, same,
      { frequency: 0.1 + modulation * 0.4 }, { gain: 0.002 + modulation * 0.004 }],
  space: ({ size, decay = 0.5, brightness = 0.5, mix = 0.5, predelay = 0.3 }, a) => {
    const s = size ?? a;
    return [{ impulse: ['room', 2 + s * 6, 1.5 - decay * 0.7, 0.4 + (1 - brightness) * 0.3] }, { delayTime: 0.03 + predelay * 0.05 }, { frequency: 150 + s * 100 },
      { gain: 1 - mix * 0.4 }, { gain: 0.3 + mix * 0.5 }];
  },
  collage: ({ density, spread = 0.5, mix = 0.5 }, a) =>
    echoLevels(density ?? a).flatMap((level, i): NodeValues[] => [{ delayTime: ECHOES[i][0] * (0.5 + spread * 1.5) }, { gain: 0.25 * mix * level }]),
  reverse: ({ time, mix = 0.5 }, a) => [{ impulse: ['reverse', 0.5 + (time ?? a) * 2] }, { gain: 1 - mix * 0.4 }, { gain: 0.3 + mix * 0.4 }],
  // Texture
  filter: ({ cutoff, resonance = 0.3, mode = 0 }, a) => [{ type: filterMode(mode), frequency: filterCutoff(cutoff ?? a), Q: 1 + resonance * 4 }],
  squash: ({ threshold, ratio = 0.5, attack = 0.3, release = 0.5 }, a) =>
    [{ threshold: -30 - (threshold ?? a) * 20, ratio: 4 + ratio * 12, attack: 0.001 + attack * 0.01, release: 0.05 + release * 0.15 }, { curve: ['tanh', 1 + a * 4] }],
  cassette: ({ bandwidth, noise = 0.3, wow = 0.3 }, a) => {
    const b = bandwidth ?? a;
    return [{ frequency: 6000 - b * 3000 }, { frequency: 60 + b * 100 }, same, same, { gain: 0.008 * noise },
      { delayTime: 0.005 }, { frequency: WOW.hz }, { gain: swing(wow * WOW.cents, WOW.hz) }, { frequency: FLUTTER.hz }, { gain: swing(wow * FLUTTER.cents, FLUTTER.hz) }];
  },
  broken: ({ bitDepth, mix = 0.8 }, a) => [{ curve: ['steps', Math.floor(3 + (1 - (bitDepth ?? a)) * 12), mix] }, { gain: 1 - mix * 0.2 }],
  interference: ({ frequency, amount = 0.3 }, a) => [same, { gain: 0.03 * amount }, { frequency: 2000 + (frequency ?? a) * 2000 }],
  radio: ({ bandwidth, noise = 0.3, crunch = 0.4 }, a) => {
    const b = bandwidth ?? a;
    return [{ frequency: 800 + b * 2000, Q: 2 + b * 3 }, same, { gain: 0.015 * noise }, { curve: ['steps', Math.floor(4 + (1 - crunch) * 12)] }];
  },
};

/** What each node of `effect` holds for these settings, in the builder's order. */
export const effectValues = (effect: string, p: Params): NodeValues[] => TABLE[effect]?.(p, Object.values(p)[0] ?? 0.5) ?? [];

/** `n` steps to each side of zero, mixed with a straight line by `mix`. */
function stepCurve(n: number, mix = 1): Float32Array<ArrayBuffer> {
  const curve = new Float32Array(8192);
  for (let i = 0; i < 8192; i++) {
    const x = (i * 2) / 8192 - 1;
    curve[i] = (1 - mix) * x + mix * Math.round(x * n) / n;
  }
  return curve;
}

const tanhCurves = new Map<string, Float32Array<ArrayBuffer>>();
/** A warm tanh curve, which stays between -1 and 1. */
export function makeDistortionCurve(amount: number): Float32Array<ArrayBuffer> {
  const key = amount.toFixed(2);
  let curve = tanhCurves.get(key);
  if (!curve) {
    curve = new Float32Array(8192);
    for (let i = 0; i < 8192; i++) curve[i] = Math.tanh(amount * ((i * 2) / 8192 - 1));
    tanhCurves.set(key, curve);
  }
  return curve;
}

const drawCurve = ([kind, n, mix]: Curve) => kind === 'tanh' ? makeDistortionCurve(n) : stepCurve(n, mix);

/** A node's settings by name: which ones it has is the table's to know. */
const settingsOf = (node: EffectNode) => node as unknown as Record<string, unknown>;

/** Give a new node its values, at once. For the effects built in effectNodes.ts. */
export function setValues(node: EffectNode, values: NodeValues): void {
  const held = settingsOf(node);
  for (const [key, value] of Object.entries(values)) {
    const param = held[key];
    if (key === 'curve') held.curve = drawCurve(value as Curve);
    else if (key === 'impulse') held.buffer = drawImpulse((node as ConvolverNode).context, value as Impulse);
    else if (param instanceof AudioParam) param.value = value as number;
    else held[key] = value;
  }
}

/** An impulse that swells instead of dying away, for the Reverse effect. */
export function reverseImpulse(ctx: BaseAudioContext, seconds: number): AudioBuffer {
  const length = Math.floor(ctx.sampleRate * seconds);
  const impulse = ctx.createBuffer(2, length, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const data = impulse.getChannelData(ch);
    for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * Math.pow(i / length, 1.5) * 0.8;
  }
  return impulse;
}

const drawImpulse = (ctx: BaseAudioContext, [kind, seconds, decay, brightness]: Impulse) =>
  kind === 'room' ? generateReverbIR(ctx, seconds, decay, brightness) : reverseImpulse(ctx, seconds);

// The reverbs replaced in an effect that are still ringing, by the effect's node list.
const ringing = new WeakMap<EffectNode[], { reverb: ConvolverNode; level: GainNode }[]>();
const levels = new WeakMap<ConvolverNode, GainNode>();

/**
 * Put a new impulse in a playing reverb (nodes[0]) without cutting its tail: the sound going
 * in moves to a new convolver and the old one rings out. One replaced earlier fades, so
 * nudging a slider does not pile reverbs up.
 */
export function swapReverb(ctx: BaseAudioContext, from: AudioNode, nodes: EffectNode[], to: AudioNode, impulse: AudioBuffer): void {
  const old = nodes[0] as ConvolverNode, reverb = ctx.createConvolver(), level = ctx.createGain();
  reverb.buffer = impulse;
  reverb.connect(level);
  level.connect(to);
  levels.set(reverb, level);
  from.connect(reverb);
  from.disconnect(old);
  nodes[0] = reverb;
  for (const r of ringing.get(nodes) ?? []) {
    r.level.gain.setTargetAtTime(0, ctx.currentTime, 0.1);
    setTimeout(() => { r.reverb.disconnect(); r.level.disconnect(); }, 800);
  }
  const oldLevel = levels.get(old);
  ringing.set(nodes, oldLevel ? [{ reverb: old, level: oldLevel }] : []);
  setTimeout(() => { old.disconnect(); oldLevel?.disconnect(); }, ((old.buffer?.duration ?? 0) + 0.2) * 1000);
}

const pendingImpulse = new WeakMap<EffectNode[], ReturnType<typeof setTimeout>>();
const IMPULSE_WAIT = 150; // ms after the last move: a new impulse is up to 8 s of noise to make

/** Move a playing effect from one set of settings to another, touching only what differs. */
export function moveEffect(ctx: BaseAudioContext, effect: string, nodes: EffectNode[], input: AudioNode, before: Params, after: Params): void {
  const was = effectValues(effect, before);
  effectValues(effect, after).forEach((values, i) => {
    const node = nodes[i];
    if (!node) return;
    const held = settingsOf(node);
    for (const [key, value] of Object.entries(values)) {
      if (String(was[i]?.[key as keyof NodeValues]) === String(value)) continue;
      if (key === 'curve') {
        held.curve = drawCurve(value as Curve);
      } else if (key === 'impulse') {
        clearTimeout(pendingImpulse.get(nodes));
        const recipe = value as Impulse;
        pendingImpulse.set(nodes, setTimeout(() => {
          const from = recipe[0] === 'room' ? nodes[1] as AudioNode : input;
          swapReverb(ctx, from, nodes, nodes[nodes.length - 1] as AudioNode, drawImpulse(ctx, recipe));
        }, IMPULSE_WAIT));
      } else {
        const param = held[key];
        if (param instanceof AudioParam) param.setTargetAtTime(value as number, ctx.currentTime, 0.1);
        else held[key] = value;
      }
    }
  });
}

/** Take an effect's nodes down, with its timers and the tails of its replaced reverbs. */
export function dropEffect(nodes: EffectNode[]): void {
  clearTimeout(pendingImpulse.get(nodes));
  levels.get(nodes[0] as ConvolverNode)?.disconnect();
  for (const r of ringing.get(nodes) ?? []) { r.reverb.disconnect(); r.level.disconnect(); }
  for (const node of nodes) {
    if (node instanceof AudioNode) node.disconnect();
    if ('stop' in node) (node as AudioScheduledSourceNode | Swell).stop();
  }
}
