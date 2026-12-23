// The nodes of four effects whose sliders used to do nothing (roadmap 1.49): Doubler's
// Detune, Cassette's Wow, Broken's Mix and Collage's Density. The values come from
// effectSettings.ts, the table the sliders use too, so the nodes here must be returned in
// the table's order. `npm run check:dead-sliders` measures what each slider does.

import { effectValues, setValues } from './effectSettings';

type Params = Record<string, number>;
type Build = (ctx: BaseAudioContext, input: AudioNode, output: AudioNode, noise: AudioBuffer | null) => AudioNode[];

const chain = (...nodes: AudioNode[]) => nodes.reduce((from, to) => from.connect(to));

/** A sine that moves a delay's time, which bends the pitch of what goes through it. */
function bend(ctx: BaseAudioContext, delay: DelayNode): [OscillatorNode, GainNode] {
  const lfo = ctx.createOscillator(), depth = ctx.createGain();
  lfo.connect(depth).connect(delay.delayTime);
  lfo.start();
  return [lfo, depth];
}

const BUILD: Record<string, Build> = {
  // A second take beside the first: later, and never quite at its pitch.
  doubler: (ctx, input, output) => {
    const delay = ctx.createDelay(), dry = ctx.createGain(), wet = ctx.createGain();
    chain(input, dry, output);
    chain(input, delay, wet, output);
    return [delay, dry, wet, ...bend(ctx, delay)];
  },
  // Five echoes at Fibonacci times, and five more between them as Density goes past half.
  collage: (ctx, input, output) => {
    const dry = ctx.createGain();
    dry.gain.value = 0.6;
    chain(input, dry, output);
    const taps = Array.from({ length: 10 }, () => {
      const delay = ctx.createDelay(5), level = ctx.createGain();
      chain(input, delay, level, output);
      return [delay, level];
    });
    return [...taps.flat(), dry];
  },
  // Tape: less bass and treble, hiss, and a motor that does not turn evenly.
  cassette: (ctx, input, output, noise) => {
    const low = ctx.createBiquadFilter(), high = ctx.createBiquadFilter();
    low.type = 'lowpass';
    high.type = 'highpass';
    const hiss = ctx.createBufferSource(), hissFilter = ctx.createBiquadFilter(), hissLevel = ctx.createGain();
    hiss.buffer = noise;
    hiss.loop = true;
    hissFilter.type = 'highpass';
    hissFilter.frequency.value = 4000;
    chain(hiss, hissFilter, hissLevel, output);
    hiss.start();
    const tape = ctx.createDelay();
    chain(input, high, low, tape, output);
    return [low, high, hiss, hissFilter, hissLevel, tape, ...bend(ctx, tape), ...bend(ctx, tape)];
  },
  // The mix is inside the curve: the shaper is oversampled, which delays it, and a dry path
  // beside it would comb.
  broken: (ctx, input, output) => {
    const shaper = ctx.createWaveShaper(), level = ctx.createGain();
    shaper.oversample = '2x';
    chain(input, shaper, level, output);
    return [shaper, level];
  },
};

/** Connect one of these effects between `input` and `output` and return its nodes. */
export function buildEffect(ctx: BaseAudioContext, effect: string, params: Params, input: AudioNode, output: AudioNode, noise: AudioBuffer | null): AudioNode[] {
  const nodes = BUILD[effect](ctx, input, output, noise);
  effectValues(effect, params).forEach((values, i) => setValues(nodes[i], values));
  return nodes;
}
