// The nodes of every effect (roadmap 1.49, 1.61 and 1.19), which App.tsx used to build. Their
// values come from effectSettings.ts, the table the sliders use too, so the nodes here must be
// returned in the table's order, and only what no slider moves is set here.
// `npm run check:effects` compares them with the effects as App.tsx built them, and
// `npm run check:dead-sliders` measures what some of the sliders do.

import { every } from '../bounce/offlineClock';
import { effectValues, setValues, type EffectNode, type Params, type Swell } from './effectSettings';

/** What an effect needs besides its settings. */
export type EffectSources = {
  /** Two seconds of white noise, for hiss and static. */
  noise: AudioBuffer | null;
  /** Whether a scanner voice sounds right now: Swell rises while one does. */
  sounding: () => boolean;
};

type Built = {
  /** In the order of the effect's row in effectSettings.ts. */
  nodes: EffectNode[];
  /** The nodes the chain's sound goes into, and those that go on along the chain. */
  into: AudioNode[]; out: AudioNode[];
  /** The sound also goes straight on. */
  through?: boolean;
};
type Build = (ctx: BaseAudioContext, sources: EffectSources) => Built;

const chain = (...nodes: AudioNode[]) => nodes.reduce((from, to) => from.connect(to));

function gain(ctx: BaseAudioContext, level = 1): GainNode {
  const node = ctx.createGain();
  node.gain.value = level;
  return node;
}

function filter(ctx: BaseAudioContext, type: BiquadFilterType, hz = 350, q = 1): BiquadFilterNode {
  const node = ctx.createBiquadFilter();
  node.type = type;
  node.frequency.value = hz;
  node.Q.value = q;
  return node;
}

function shaper(ctx: BaseAudioContext, oversample: OverSampleType): WaveShaperNode {
  const node = ctx.createWaveShaper();
  node.oversample = oversample;
  return node;
}

function compressor(ctx: BaseAudioContext, knee: number): DynamicsCompressorNode {
  const node = ctx.createDynamicsCompressor();
  node.knee.value = knee;
  return node;
}

function delay(ctx: BaseAudioContext, longest = 1, time = 0): DelayNode {
  const node = ctx.createDelay(longest);
  node.delayTime.value = time;
  return node;
}

/** A slow wave that moves settings: a delay's time (which bends the pitch), a filter, a level. */
function lfo(ctx: BaseAudioContext, ...moved: AudioParam[]): [OscillatorNode, GainNode] {
  const wave = ctx.createOscillator(), depth = ctx.createGain();
  wave.connect(depth);
  for (const param of moved) depth.connect(param);
  wave.start();
  return [wave, depth];
}

function hiss(ctx: BaseAudioContext, noise: AudioBuffer | null): AudioBufferSourceNode {
  const node = ctx.createBufferSource();
  node.buffer = noise;
  node.loop = true;
  node.start();
  return node;
}

/**
 * The clean sound for the Mix of an effect whose distorted one has been through `passes`
 * oversampled shapers. Each of those is late, by an amount only the browser knows, and beside a
 * prompt clean sound the pair cancelled at some pitches. So the clean sound goes through as many
 * shapers of the same kind, which only draw a straight line. A shaper holds whatever is over 1,
 * so it goes through them at an eighth.
 */
function cleanInStep(ctx: BaseAudioContext, passes: number, oversample: OverSampleType): AudioNode[] {
  const small = gain(ctx, 1 / 8);
  const lines = Array.from({ length: passes }, (_, i) => {
    const line = shaper(ctx, oversample), top = i === passes - 1 ? 8 : 1;
    // Three points would do; the checks that read curves sample many more.
    line.curve = new Float32Array(1025).map((_, k) => top * (k / 512 - 1));
    return line;
  });
  chain(small, ...lines);
  return [small, ...lines];
}

/** Drive and Fuzz: gain, a tanh curve, a tone filter, and a mix with the clean sound. */
const distortion = (q: number): Build => (ctx) => {
  const push = gain(ctx), curve = shaper(ctx, '4x'), tone = filter(ctx, 'lowpass', 350, q), level = gain(ctx);
  const dry = gain(ctx), wet = gain(ctx), clean = cleanInStep(ctx, 1, '4x');
  chain(push, curve, tone, level, wet);
  chain(clean[clean.length - 1], dry);
  return { nodes: [push, curve, tone, level, dry, wet, ...clean], into: [push, clean[0]], out: [wet, dry] };
};

/** Cascade, Reels and Echo: a delay fed back through filters, and what else is in the loop. */
function echoes(ctx: BaseAudioContext, highpass: number, dryLevel: number, ...inLoop: AudioNode[]) {
  const line = delay(ctx, 5), feedback = gain(ctx), low = filter(ctx, 'lowpass'), high = filter(ctx, 'highpass', highpass);
  chain(line, low, high, ...inLoop, feedback, line);
  const dry = gain(ctx, dryLevel), wet = gain(ctx, 0.5);
  line.connect(wet);
  return { line, dry, wet, loop: [line, feedback, low, high, ...inLoop], into: [line, dry], out: [dry, wet] };
}

const BUILD: Record<string, Build> = {
  // Character
  drive: distortion(0.7),
  // Gentle compression, more bass, and warmth.
  sweeten: (ctx) => {
    const comp = compressor(ctx, 20), bass = filter(ctx, 'lowshelf', 250), warm = shaper(ctx, '4x'), level = gain(ctx, 0.85);
    comp.attack.value = 0.003;
    comp.release.value = 0.15;
    chain(comp, bass, warm, level);
    return { nodes: [comp, bass, warm, level], into: [comp], out: [level] };
  },
  fuzz: distortion(1),
  // Fuzz into a filter that rings.
  howl: (ctx) => {
    const curve = shaper(ctx, '4x'), ring = filter(ctx, 'lowpass'), level = gain(ctx);
    chain(curve, ring, level);
    return { nodes: [curve, ring, level], into: [curve], out: [level] };
  },
  // Rises while a voice sounds. The timer reads the settings, so the sliders move them.
  swell: (ctx, { sounding }) => {
    const level = gain(ctx, 0);
    const swell: Swell = {
      attack: 0, sustain: 0,
      stop: every(100, () => {
        if (sounding()) level.gain.setTargetAtTime(swell.sustain, ctx.currentTime, 0.5 + (1 - swell.attack) * 2);
        else level.gain.setTargetAtTime(0, ctx.currentTime, 0.1);
      }),
    };
    return { nodes: [level, swell], into: [level], out: [level] };
  },
  // A little saturation for warmth, then steps.
  crush: (ctx) => {
    const warm = shaper(ctx, '2x'), steps = shaper(ctx, '2x'), level = gain(ctx, 0.7);
    const dry = gain(ctx), wet = gain(ctx), clean = cleanInStep(ctx, 2, '2x');
    chain(warm, steps, level, wet);
    chain(clean[clean.length - 1], dry);
    return { nodes: [warm, steps, level, dry, wet, ...clean], into: [warm, clean[0]], out: [wet, dry] };
  },

  // Movement
  // A second take beside the first: later, and never quite at its pitch.
  doubler: (ctx) => {
    const late = delay(ctx), dry = gain(ctx), wet = gain(ctx);
    late.connect(wet);
    return { nodes: [late, dry, wet, ...lfo(ctx, late.delayTime)], into: [dry, late], out: [dry, wet] };
  },
  vibrato: (ctx) => {
    const line = delay(ctx, 1, 0.005);
    return { nodes: [line, ...lfo(ctx, line.delayTime)], into: [line], out: [line] };
  },
  // Eight stages, fed back, beside the clean sound.
  phaser: (ctx) => {
    const stages = Array.from({ length: 8 }, () => filter(ctx, 'allpass')), last = stages[7];
    const feedback = gain(ctx), dry = gain(ctx, 0.5), wet = gain(ctx, 0.5);
    chain(...stages);
    chain(last, feedback, stages[0]);
    last.connect(wet);
    return { nodes: [...stages, ...lfo(ctx, ...stages.map(s => s.frequency)), feedback, dry, wet], into: [stages[0], dry], out: [dry, wet] };
  },
  // The level is the offset and the wave together, on a gain that is 1 by itself.
  tremolo: (ctx) => {
    const level = gain(ctx), offset = ctx.createConstantSource();
    offset.connect(level.gain);
    offset.start();
    return { nodes: [level, ...lfo(ctx, level.gain), offset], into: [level], out: [level] };
  },
  pitch: (ctx) => {
    const line = delay(ctx), [wave, depth] = lfo(ctx, line.delayTime), dry = gain(ctx), wet = gain(ctx);
    wave.type = 'sawtooth';
    line.connect(wet);
    return { nodes: [line, wave, depth, dry, wet], into: [dry, line], out: [dry, wet] };
  },
  // A flanger with a lowpass in the feedback, so that it doesn't build up.
  vortex: (ctx) => {
    const line = delay(ctx, 1, 0.003), feedback = gain(ctx), soften = filter(ctx, 'lowpass', 4000);
    const dry = gain(ctx, 0.6), wet = gain(ctx, 0.4);
    chain(line, soften, feedback, line);
    line.connect(wet);
    return { nodes: [line, feedback, soften, ...lfo(ctx, line.delayTime), dry, wet], into: [line, dry], out: [dry, wet] };
  },

  // Diffusion
  cascade: (ctx) => {
    const { loop, dry, wet, into, out } = echoes(ctx, 80, 0.7);
    return { nodes: [...loop, dry, wet], into, out };
  },
  // Tape: saturation in the loop, wow and flutter.
  reels: (ctx) => {
    const { loop, line, dry, wet, into, out } = echoes(ctx, 100, 0.65, shaper(ctx, '2x'));
    return { nodes: [...loop, ...lfo(ctx, line.delayTime), ...lfo(ctx, line.delayTime), dry, wet], into, out };
  },
  // Echoes that drift in pitch.
  echo: (ctx) => {
    const { loop, line, dry, wet, into, out } = echoes(ctx, 120, 0.65);
    return { nodes: [...loop, ...lfo(ctx, line.delayTime), dry, wet], into, out };
  },
  // The highpass keeps the low end out of the reverb. swapReverb wants the reverb first, what
  // feeds it second and what it feeds last.
  space: (ctx) => {
    const reverb = ctx.createConvolver(), before = delay(ctx), high = filter(ctx, 'highpass'), dry = gain(ctx), wet = gain(ctx);
    chain(high, before, reverb, wet);
    return { nodes: [reverb, before, high, dry, wet], into: [high, dry], out: [wet, dry] };
  },
  // Five echoes at Fibonacci times, and five more between them as Density goes past half.
  collage: (ctx) => {
    const dry = gain(ctx, 0.6), taps = Array.from({ length: 10 }, () => [delay(ctx, 5), gain(ctx)] as const);
    for (const [late, level] of taps) late.connect(level);
    return { nodes: [...taps.flat(), dry], into: [dry, ...taps.map(t => t[0])], out: [dry, ...taps.map(t => t[1])] };
  },
  // A reverb that swells instead of dying away.
  reverse: (ctx) => {
    const reverb = ctx.createConvolver(), dry = gain(ctx), wet = gain(ctx);
    reverb.connect(wet);
    return { nodes: [reverb, dry, wet], into: [reverb, dry], out: [wet, dry] };
  },

  // Texture
  filter: (ctx) => {
    const node = filter(ctx, 'lowpass');
    return { nodes: [node], into: [node], out: [node] };
  },
  // Heavy compression and a little saturation.
  squash: (ctx) => {
    const comp = compressor(ctx, 10), warm = shaper(ctx, '2x'), level = gain(ctx, 0.8);
    chain(comp, warm, level);
    return { nodes: [comp, warm, level], into: [comp], out: [level] };
  },
  // Tape: less bass and treble, hiss, and a motor that does not turn evenly.
  cassette: (ctx, { noise }) => {
    const low = filter(ctx, 'lowpass'), high = filter(ctx, 'highpass'), tape = delay(ctx);
    const source = hiss(ctx, noise), bright = filter(ctx, 'highpass', 4000), level = gain(ctx);
    chain(source, bright, level);
    chain(high, low, tape);
    return { nodes: [low, high, source, bright, level, tape, ...lfo(ctx, tape.delayTime), ...lfo(ctx, tape.delayTime)], into: [high], out: [level, tape] };
  },
  // The mix is inside the curve: the shaper is oversampled, which delays it, and a dry path
  // beside it would comb.
  broken: (ctx) => {
    const curve = shaper(ctx, '2x'), level = gain(ctx);
    curve.connect(level);
    return { nodes: [curve, level], into: [curve], out: [level] };
  },
  // The sound as it is, with static beside it.
  interference: (ctx, { noise }) => {
    const source = hiss(ctx, noise), level = gain(ctx), band = filter(ctx, 'bandpass');
    chain(source, band, level);
    return { nodes: [source, level, band], into: [], out: [level], through: true };
  },
  // AM radio: a narrow band, steps, and noise.
  radio: (ctx, { noise }) => {
    const band = filter(ctx, 'bandpass'), source = hiss(ctx, noise), hum = gain(ctx), steps = shaper(ctx, '2x'), level = gain(ctx, 0.75);
    source.connect(hum);
    chain(band, steps, level);
    return { nodes: [band, source, hum, steps, level], into: [band], out: [hum, level] };
  },
};

/**
 * Connect an effect between `input` and `output` and return its nodes. They get their values
 * first: a reverb's noise takes a while to make, and the sound would go through at the wrong
 * levels meanwhile.
 */
export function buildEffect(ctx: BaseAudioContext, effect: string, params: Params, input: AudioNode, output: AudioNode, sources: EffectSources): EffectNode[] {
  const { nodes, into, out, through } = BUILD[effect](ctx, sources);
  effectValues(effect, params).forEach((values, i) => setValues(nodes[i], values));
  for (const node of out) node.connect(output);
  for (const node of into) input.connect(node);
  if (through) input.connect(output);
  return nodes;
}
