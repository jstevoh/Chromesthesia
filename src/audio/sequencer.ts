// The Poly Sequencer's sound: four voices, their level, and what a step plays on them. The
// live app and Export WAV both build it here, on a context of their own. When the steps fall
// is src/lib/stepScheduler.ts's work. `npm run check:sequencer` compares it with the sequencer
// App.tsx used to hold.
//
//   four of: oscillator → filter, or a Rack voice → step envelope → pan
//   → level → bus budget → effects → the Rack's echo and reverb, if a Rack voice plays → to
import { quantizeFrequency } from '../lib/perceptual';
import { fadeOutStep, scheduleStepEnvelope } from '../lib/stepEnvelope';
import type { SeqVoice, VoiceWave } from '../presets/types';
import type { RackDials } from '../rack/bank';
import { oscillatorWave, RackSection } from '../rack/section';
import { BUS_BUDGET } from './headroom';

const VOICES = 4;
/** How fast the level gets there: the time constant, in seconds. */
const GLIDE = 0.05;

export type StepSettings = {
  /** Each voice's volume in the mixer, 0 to 1. */
  volumes: number[];
  bpm: number;
  /** The scale the notes snap to, as sorted pitch classes, or null to play them as written. */
  scale: number[] | null;
};

export type Sequencer = {
  /** The Sequencer Master, 0 to 1. */
  setLevel: (level: number, now: number) => void;
  /** Which voices play a Rack instrument, and its dials. */
  setRack: (waves: VoiceWave[], dials: RackDials) => void;
  /** Play `step` of voice `i` at `at`, whether the step is on or not. */
  playVoice: (i: number, voice: SeqVoice, step: number, at: number, settings: StepSettings) => void;
  /** Play `step` of every voice that has it on, as often as its probability says. */
  playStep: (voices: SeqVoice[], step: number, at: number, settings: StepSettings) => void;
  /** Drop what is still scheduled and fade out over 50 ms. */
  stop: (now: number) => void;
  /** Take every node apart, so that what is left of a cancelled export costs nothing. */
  disconnect: () => void;
};

export type SequencerStart = {
  level: number;
  waves: VoiceWave[];
  /** The sequencer's effects, which its sound goes through on its way `to` the master bus. */
  effects: { input: AudioNode; output: AudioNode };
  to: AudioNode;
};

/** A voice's oscillator: 'auto' is a square for the fourth, a sine for the others. */
const waveOf = (wave: VoiceWave, i: number) => wave === 'auto' ? (i === 3 ? 'square' : 'sine') : oscillatorWave(wave);

/** A step's pitch in Hz, on the scale if there is one. */
function stepFrequency(midiNote: number, scale: number[] | null) {
  if (scale) {
    const free = 440 * Math.pow(2, (midiNote - 69) / 12);
    midiNote = 69 + 12 * Math.log2(quantizeFrequency(free, scale) / 440);
  }
  return 440 * Math.pow(2, (midiNote - 69) / 12);
}

export function buildSequencer(ctx: BaseAudioContext, { level, waves, effects, to }: SequencerStart): Sequencer {
  const master = ctx.createGain();
  master.gain.value = level;
  // Its share of the headroom (PLAN 6): a fixed trim, so the sliders keep their 0-100 %.
  const trim = ctx.createGain();
  trim.gain.value = BUS_BUDGET.sequencer;
  master.connect(trim).connect(effects.input);
  const rack = new RackSection(ctx);
  rack.output(effects.output, to);

  const voices = Array.from({ length: VOICES }, (_, i) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const filter = ctx.createBiquadFilter();
    const panner = ctx.createStereoPanner();

    osc.type = waveOf(waves[i], i);
    gain.gain.value = 0;
    filter.type = 'lowpass';
    filter.frequency.value = 2000;
    panner.pan.value = i % 2 === 0 ? -0.3 : 0.3;

    // A Rack voice has a filter of its own, so it skips the oscillator's.
    osc.connect(filter);
    rack.voice(i, filter, gain);
    gain.connect(panner).connect(master);
    osc.start();
    return { osc, gain, filter, panner };
  });

  const playVoice: Sequencer['playVoice'] = (i, voice, step, at, { volumes, bpm, scale }) => {
    const { osc, gain } = voices[i];
    const freq = stepFrequency(voice.pitch[step], scale);
    const length = 60 / (bpm * 4) * (voice.duration[step] ?? 0.5); // of a 16th
    osc.type = waveOf(voice.type, i);
    osc.frequency.setValueAtTime(freq, at);
    scheduleStepEnvelope(gain.gain, at, voice.volume[step] * volumes[i], length, voice.adsr);
    rack.step(i, at, freq, voice.volume[step], length);
  };

  return {
    setLevel: (value, now) => { master.gain.setTargetAtTime(value, now, GLIDE); },
    setRack: (w, dials) => rack.set(w, dials),
    playVoice,
    playStep: (all, step, at, settings) => {
      for (let i = 0; i < VOICES; i++) {
        const voice = all[i];
        const plays = voice.steps[step] && Math.random() < (voice.probability[step] ?? 1);
        if (!plays) continue;
        // One voice that fails to schedule must not stop the others or the loop.
        try { playVoice(i, voice, step, at, settings); } catch (err) { console.warn('Sequencer voice', i, 'step', step, err); }
      }
    },
    stop: (now) => {
      for (const { gain } of voices) fadeOutStep(gain.gain, now);
      rack.release();
    },
    disconnect: () => {
      for (const { osc, gain, filter, panner } of voices) for (const node of [osc, filter, gain, panner]) node.disconnect();
      rack.disconnect();
      master.disconnect();
      trim.disconnect();
    },
  };
}

/**
 * Generative mode: each voice has a `rate` chance of a change to `step`, which is turned on or
 * off, moved by two semitones, or made longer or shorter. Returns `voices` itself if none has.
 */
export function mutateStep(voices: SeqVoice[], step: number, rate: number): SeqVoice[] {
  let changed: SeqVoice[] | null = null;
  for (let i = 0; i < voices.length; i++) {
    if (Math.random() >= rate) continue;
    changed ??= voices.map(v => ({ ...v, steps: [...v.steps], pitch: [...v.pitch], duration: [...v.duration] }));
    const voice = changed[i], r = Math.random();
    if (r < 0.4) voice.steps[step] = !voice.steps[step];
    else if (r < 0.7) voice.pitch[step] = Math.max(24, Math.min(108, voice.pitch[step] + (Math.random() > 0.5 ? 2 : -2)));
    else voice.duration[step] = Math.random() * 0.9 + 0.1;
  }
  return changed ?? voices;
}
