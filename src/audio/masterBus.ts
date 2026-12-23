// The master bus: what the scanner, the drone and the sequencer go through together on
// their way to the speakers. The live app and Export WAV both build it here, on a context
// of their own. `npm run check:master-bus` compares it with the bus App.tsx used to hold.
//
//   input (volume) → filter → saturation → its make-up → glue compressor → dry ─┬→ play/stop
//                                                               └→ reverb → wet ┘
//   → analyser → limiter and soft clip (headroom.ts) → output
import { makeDistortionCurve } from './effectSettings';
import { buildOutputStage } from './headroom';
import { generateReverbIR } from './reverbIR';

/** The Master Bus sliders, each 0 to 1. */
export type MasterEffects = { reverbSend: number; compression: number; saturation: number; filterCutoff: number };

export type MasterBus = {
  /** Everything that sounds connects here. */
  input: GainNode;
  /** What the visuals read, before the limiter. */
  analyser: AnalyserNode;
  /** What leaves the limiter: for the speakers and the recorder. The caller connects it. */
  output: AudioNode;
  /** The volume, 0 to 1, and whether it is heard at all: not when stopped or muted. */
  setLevel: (volume: number, audible: boolean, now: number) => void;
  setEffects: (effects: MasterEffects, now: number) => void;
  /** The level no peak passes, in dB. */
  setCeiling: (db: number) => void;
  /** dB of gain the limiter is taking away right now (≥ 0). */
  reduction: () => number;
  /** Take every node apart, so that what is left of a cancelled export costs nothing. */
  disconnect: () => void;
};

export type MasterBusStart = {
  volume: number;
  playing: boolean;
  ceilingDb: number;
  /** False leaves the reverb unfed, whatever its send: it is most of an export's work. */
  reverb: boolean;
};

/** How fast a level or a slider gets there: the time constant, in seconds. */
const GLIDE = 0.05;

/** The bus with its effects neutral; setEffects gives it the sliders' values. */
export function buildMasterBus(ctx: BaseAudioContext, { volume, playing, ceilingDb, reverb }: MasterBusStart): MasterBus {
  const input = ctx.createGain();
  input.gain.value = volume;

  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = 20000; // fully open
  filter.Q.value = 0.7; // gentle slope

  const saturation = ctx.createWaveShaper();
  saturation.curve = makeDistortionCurve(1);
  saturation.oversample = '4x';
  const makeUp = ctx.createGain();

  const compressor = ctx.createDynamicsCompressor();
  compressor.threshold.value = 0;
  compressor.knee.value = 30;
  compressor.ratio.value = 1; // 1:1 = no compression
  compressor.attack.value = 0.003;
  compressor.release.value = 0.25;

  const room = ctx.createConvolver();
  room.buffer = generateReverbIR(ctx, 4, 1.2, 0.4); // 4 s, spacey
  const wet = ctx.createGain();
  wet.gain.value = 0;
  const dry = ctx.createGain();

  const gate = ctx.createGain();
  gate.gain.value = playing ? 1 : 0;
  const analyser = ctx.createAnalyser();
  analyser.fftSize = 256;
  const stage = buildOutputStage(ctx, ceilingDb);

  input.connect(filter).connect(saturation).connect(makeUp).connect(compressor);
  compressor.connect(dry).connect(gate);
  if (reverb) compressor.connect(room);
  room.connect(wet).connect(gate);
  gate.connect(analyser).connect(stage.input);

  return {
    input, analyser, output: stage.output,
    setLevel: (level, audible, now) => {
      input.gain.setTargetAtTime(audible ? level : 0, now, GLIDE);
      gate.gain.setTargetAtTime(audible ? 1 : 0, now, GLIDE);
    },
    setEffects: (e, now) => {
      wet.gain.setTargetAtTime(e.reverbSend * 0.7, now, GLIDE);
      dry.gain.setTargetAtTime(1 - e.reverbSend * 0.3, now, GLIDE);
      // From transparent at 0 to heavy glue at 1.
      compressor.threshold.value = e.compression > 0 ? -6 - e.compression * 24 : 0; // -6 to -30 dB
      compressor.ratio.value = 1 + e.compression * 5; // 1:1 to 6:1
      compressor.knee.value = 30 - e.compression * 20; // soft to hard
      // From clean at 0 to warm tape at 1, with what that adds in level taken back.
      saturation.curve = makeDistortionCurve(1 + e.saturation * 6); // tanh(1) to tanh(7)
      makeUp.gain.setTargetAtTime(1 / (1 + e.saturation * 0.5), now, GLIDE);
      // 200 Hz at 0 to 20 kHz at 1, by ear.
      filter.frequency.setTargetAtTime(Math.min(200 * Math.pow(100, e.filterCutoff), 20000), now, GLIDE);
    },
    setCeiling: stage.setCeiling,
    reduction: stage.reduction,
    disconnect: () => {
      for (const node of [input, filter, saturation, makeUp, compressor, room, wet, dry, gate, analyser, stage.output]) node.disconnect();
    },
  };
}
