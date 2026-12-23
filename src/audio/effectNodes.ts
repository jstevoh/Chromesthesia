// The nodes of the effects taken out of App.tsx so far: four whose sliders used to do nothing
// (roadmap 1.49: Doubler, Cassette, Broken and Collage), and the three that mix a distorted
// sound with the clean one (1.61: Drive, Fuzz and Crush). The values come from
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

/**
 * The clean sound for the Mix of an effect whose distorted one has been through `passes`
 * oversampled shapers. Each of those is late, by an amount only the browser knows, and beside a
 * prompt clean sound the pair cancelled at some pitches. So the clean sound goes through as many
 * shapers of the same kind, which only draw a straight line. A shaper holds whatever is over 1,
 * so it goes through them at an eighth.
 */
function cleanInStep(ctx: BaseAudioContext, input: AudioNode, passes: number, oversample: OverSampleType): AudioNode[] {
  const small = ctx.createGain();
  small.gain.value = 1 / 8;
  const lines = Array.from({ length: passes }, (_, i) => {
    const line = ctx.createWaveShaper(), top = i === passes - 1 ? 8 : 1;
    // Three points would do; the checks that read curves sample many more.
    line.curve = new Float32Array(1025).map((_, k) => top * (k / 512 - 1));
    line.oversample = oversample;
    return line;
  });
  chain(input, small, ...lines);
  return [small, ...lines];
}

/** Drive and Fuzz: gain, a tanh curve, a tone filter, and a mix with the clean sound. */
const distortion = (q: number): Build => (ctx, input, output) => {
  const push = ctx.createGain(), shaper = ctx.createWaveShaper(), tone = ctx.createBiquadFilter(), level = ctx.createGain();
  const dry = ctx.createGain(), wet = ctx.createGain(), clean = cleanInStep(ctx, input, 1, '4x');
  shaper.oversample = '4x';
  tone.type = 'lowpass';
  tone.Q.value = q;
  chain(input, push, shaper, tone, level, wet, output);
  chain(clean[clean.length - 1], dry, output);
  return [push, shaper, tone, level, dry, wet, ...clean];
};

const BUILD: Record<string, Build> = {
  drive: distortion(0.7),
  fuzz: distortion(1),
  // A little saturation for warmth, then steps.
  crush: (ctx, input, output) => {
    const warm = ctx.createWaveShaper(), steps = ctx.createWaveShaper(), level = ctx.createGain();
    const dry = ctx.createGain(), wet = ctx.createGain(), clean = cleanInStep(ctx, input, 2, '2x');
    warm.oversample = steps.oversample = '2x';
    level.gain.value = 0.7;
    chain(input, warm, steps, level, wet, output);
    chain(clean[clean.length - 1], dry, output);
    return [warm, steps, level, dry, wet, ...clean];
  },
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
