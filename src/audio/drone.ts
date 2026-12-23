// The drone: four held voices, each with a sub-oscillator an octave down, sharing one LFO.
// The live app and Export WAV both build it here, on a context of their own.
// `npm run check:drone-module` compares it with the drone App.tsx used to hold.
//
//   oscillator (or Rack voice) → filter → volume → ADSR → pan ─┐
//   sub-oscillator → its volume → the same ADSR ───────────────┴→ shared gain (tremolo)
//   → the effects → saturation, then level (droneSaturation.ts) ─┬→ Rack's echo and room → to
//                                                                └→ reverb send ─────────→ to
import type { DroneVoice } from '../presets/types';
import { BANK, type RackDials } from '../rack/bank';
import { oscillatorWave, RackSection } from '../rack/section';
import { buildDroneReverb, DroneEnvelope } from './droneEnvelope';
import { buildDroneOutput, DRONE_DRIVE } from './droneSaturation';
import { lfoDepth, tremolo, type LfoTarget } from './headroom';
import { generateReverbIR } from './reverbIR';

export type DroneSettings = {
  /** The drone's switch, and the transport's: it sounds with both on. */
  enabled: boolean;
  playing: boolean;
  /** Four of them. */
  voices: DroneVoice[];
  /** Drone Gain with the preset's trim, 0 to 1. */
  level: number;
  cutoff: number; // Hz
  resonance: number;
  /** Semitones between one voice's detuning and the next's. */
  spread: number;
  lfoFreq: number; // Hz
  lfoAmount: number;
  lfoTarget: LfoTarget;
  saturation: number;
  reverbSend: number;
  subAmount: number;
  /** The dials of the voices that play the Rack's instruments. */
  rack: RackDials;
};

export type Drone = {
  /** Every setting at once, from `now`. Only a change of `enabled` or `playing` moves the notes. */
  set: (settings: DroneSettings, now: number) => void;
  /** Take every node apart, so that what is left of a cancelled export costs nothing. */
  disconnect: () => void;
};

export type DroneStart = {
  settings: DroneSettings;
  /** The effects the voices play through, between the drone's gain and its saturation. */
  effects: { input: AudioNode; output: AudioNode };
  /** Where the drone is heard: the master bus's input. */
  to: AudioNode;
};

/** How fast a setting gets there while a voice sounds: the time constant, in seconds. */
const GLIDE = 0.1;
/** Seconds a Rack voice is held on for when playback stops, while the master fades. */
const STOP_HOLD = 3;

/** The drone, silent until set() turns it on. */
export function buildDrone(ctx: BaseAudioContext, { settings, effects, to }: DroneStart): Drone {
  // The gain the voices share: they reach the effects at one drive, whatever the level.
  const shared = ctx.createGain();
  shared.gain.value = DRONE_DRIVE;
  shared.connect(effects.input);
  const output = buildDroneOutput(ctx, settings.saturation, settings.level);
  effects.output.connect(output.input);
  const rack = new RackSection(ctx);
  rack.output(output.output, to);
  // A send after the drone's level, so the tail follows it (PLAN 10).
  const reverb = buildDroneReverb(ctx, output.output, () => generateReverbIR(ctx, 4, 1.2, 0.4));
  reverb.output.connect(to);
  reverb.setSend(settings.reverbSend, ctx.currentTime);

  const voices = Array.from({ length: BANK }, (_, i) => {
    const { type, freq, detune, pan } = settings.voices[i];
    const osc = ctx.createOscillator(), filter = ctx.createBiquadFilter(), volume = ctx.createGain();
    const adsr = ctx.createGain(), panner = ctx.createStereoPanner();
    osc.type = oscillatorWave(type);
    osc.frequency.value = freq;
    osc.detune.value = detune;
    filter.type = 'lowpass';
    filter.frequency.value = settings.cutoff;
    filter.Q.value = settings.resonance;
    volume.gain.value = 0; // set as the voice opens
    panner.pan.value = pan;
    rack.voice(i, osc, filter);
    filter.connect(volume).connect(adsr).connect(panner).connect(shared);
    osc.start();

    const sub = ctx.createOscillator(), subVolume = ctx.createGain(), subAdsr = ctx.createGain();
    sub.type = 'square';
    sub.frequency.value = freq / 2;
    subVolume.gain.value = 0;
    sub.connect(subVolume).connect(subAdsr).connect(shared);
    sub.start();

    return { osc, filter, volume, adsr, panner, sub, subVolume, subAdsr, envelope: new DroneEnvelope([adsr.gain, subAdsr.gain]) };
  });

  const lfo = ctx.createOscillator(), lfoGain = ctx.createGain();
  lfo.type = 'sine';
  lfo.frequency.value = settings.lfoFreq;
  lfoGain.gain.value = settings.lfoAmount;
  lfo.connect(lfoGain);
  lfo.start();

  /** What the LFO moves. On Volume it is the gain the voices share: a tremolo. */
  const lfoParams = (target: LfoTarget): AudioParam[] => target === 'volume' ? [shared.gain] : voices.map(v => ({
    cutoff: v.filter.frequency, pan: v.panner.pan, spread: v.osc.detune, resonance: v.filter.Q,
  })[target]);

  return {
    set: (s, now) => {
      // The LFO's depth is in its target's units (PLAN 6). The tremolo never takes the shared
      // gain above DRONE_DRIVE or below zero.
      const depth = lfoDepth(s.lfoTarget, s.lfoAmount);
      const trem = tremolo(DRONE_DRIVE, s.lfoTarget === 'volume' ? depth : 0);
      lfo.frequency.setTargetAtTime(s.lfoFreq, now, GLIDE);
      lfoGain.gain.setTargetAtTime(s.lfoTarget === 'volume' ? trem.swing : depth, now, GLIDE);
      lfoGain.disconnect();
      if (depth > 0) for (const param of lfoParams(s.lfoTarget)) lfoGain.connect(param);

      output.setSaturation(s.saturation);
      output.setVolume(s.level, now);
      reverb.setSend(s.reverbSend, now);

      rack.set(s.voices.map(v => v.type), s.rack);
      rack.bend(s.lfoFreq, s.lfoTarget === 'spread' ? depth : 0);
      // The voices' settings apply through a release too, so its tail follows the sliders. A
      // voice starting from silence starts on them; one sounding glides there.
      voices.forEach((v, i) => {
        const voice = s.voices[i];
        const fresh = v.envelope.gate(now, s.enabled, s.playing, voice.adsr);
        const glide = (param: AudioParam, value: number) => {
          if (fresh) param.setValueAtTime(value, now); else param.setTargetAtTime(value, now, GLIDE);
        };
        const cents = voice.detune + (i - 1.5) * s.spread * 100;
        v.osc.type = oscillatorWave(voice.type);
        glide(v.osc.frequency, voice.freq);
        glide(v.osc.detune, cents);
        rack.hold(i, s.enabled && s.playing, voice.freq * 2 ** (cents / 1200), s.playing ? voice.adsr.release : STOP_HOLD);
        glide(v.volume.gain, voice.volume);
        glide(v.panner.pan, voice.pan);
        glide(v.filter.frequency, s.cutoff);
        glide(v.filter.Q, s.resonance);
        glide(v.sub.frequency, voice.freq / 2);
        glide(v.subVolume.gain, voice.volume * DRONE_DRIVE * s.subAmount);
      });

      // Only the tremolo is on the shared gain: the envelopes open and close the voices.
      shared.gain.setTargetAtTime(trem.base, now, GLIDE);
    },
    disconnect: () => {
      for (const { envelope: _, ...nodes } of voices) for (const node of Object.values(nodes)) node.disconnect();
      for (const node of [lfo, lfoGain, shared, effects.output, output.input, output.output, reverb.output]) node.disconnect();
      rack.disconnect();
    },
  };
}
