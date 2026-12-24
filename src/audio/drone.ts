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
import { isRackModel, oscillatorWave, RackSection } from '../rack/section';
import { buildDroneReverb, DroneEnvelope } from './droneEnvelope';
import { buildDroneOutput, DRONE_DRIVE } from './droneSaturation';
import { LFO_RANGES, lfoDepth, tremolo, type LfoTarget } from './headroom';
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
/** Seconds after which an LFO's depth that glides to nothing is nothing. */
const LFO_GONE = 2;
/** The LFO shuts the filter no further than this, in Hz. At nothing Chromium's filter thumps. */
const LFO_FLOOR = 60;

/** Every target's depth in its own units, all but the chosen one's 0, and the tremolo's middle. */
function lfoDepths({ lfoTarget, lfoAmount }: DroneSettings) {
  const depth = lfoDepth(lfoTarget, lfoAmount);
  const { base, swing } = tremolo(DRONE_DRIVE, lfoTarget === 'volume' ? depth : 0);
  const of = (target: LfoTarget) => target !== lfoTarget ? 0 : target === 'volume' ? swing : depth;
  return { depth, base, of };
}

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

  const lfo = ctx.createOscillator();
  lfo.type = 'sine';
  lfo.frequency.value = settings.lfoFreq;
  lfo.start();
  const floor = buildFloor(ctx, settings.cutoff);
  // A depth for each target: they have different units, so one that moved from target to target
  // would play 300 Hz of cutoff as 300 times the volume. On Volume the LFO moves the gain the
  // voices share: a tremolo.
  const swings = (Object.keys(LFO_RANGES) as LfoTarget[]).map(target => {
    const gain = ctx.createGain();
    gain.gain.value = 0;
    lfo.connect(gain);
    if (target === 'cutoff') gain.connect(floor.input);
    const from = target === 'cutoff' ? floor.output : gain;
    const params = target === 'volume' ? [shared.gain] : voices.map(v => ({
      cutoff: v.filter.frequency, pan: v.panner.pan, spread: v.osc.detune, resonance: v.filter.Q,
    })[target]);
    return { target, gain, from, params, on: false, until: 0 };
  });

  return {
    set: (s, now) => {
      const fresh = voices.map((v, i) => v.envelope.gate(now, s.enabled, s.playing, s.voices[i].adsr));
      const silent = fresh.every(Boolean); // nothing sounds yet, so what they share starts on its settings too

      // The LFO's depth is in its target's units (PLAN 6). The tremolo never takes the shared
      // gain above DRONE_DRIVE or below zero. The last target's depth glides to nothing.
      const { depth, base, of } = lfoDepths(s);
      lfo.frequency.setTargetAtTime(s.lfoFreq, now, GLIDE);
      for (const swing of swings) {
        const to = of(swing.target);
        const { gain } = swing.gain;
        // Unheard, a gain stays where it was: one that joins in does so from nothing.
        if (silent) gain.setValueAtTime(to, now);
        else { if (!swing.on) gain.setValueAtTime(0, now); gain.setTargetAtTime(to, now, GLIDE); }
        if (to > 0) {
          swing.until = Infinity;
          if (!swing.on) for (const param of swing.params) swing.from.connect(param);
          swing.on = true;
        } else if (swing.until === Infinity) swing.until = now + LFO_GONE;
        else if (swing.on && now > swing.until) { swing.from.disconnect(); swing.on = false; }
      }

      output.setSaturation(s.saturation);
      output.setVolume(s.level, now);
      reverb.setSend(s.reverbSend, now);

      rack.set(s.voices.map(v => v.type), s.rack);
      rack.bend(s.lfoFreq, s.lfoTarget === 'spread' ? depth : 0);
      // The voices' settings apply through a release too, so its tail follows the sliders. A
      // voice starting from silence starts on them; one sounding glides there.
      voices.forEach((v, i) => {
        const voice = s.voices[i];
        const glide = (param: AudioParam, value: number) => {
          if (fresh[i]) param.setValueAtTime(value, now); else param.setTargetAtTime(value, now, GLIDE);
        };
        const cents = voice.detune + (i - 1.5) * s.spread * 100;
        // A voice that goes over to the Rack fades out on the wave it had.
        if (fresh[i] || !isRackModel(voice.type)) v.osc.type = oscillatorWave(voice.type);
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

      floor.follow(s.cutoff, now, silent);

      // Only the tremolo is on the shared gain: the envelopes open and close the voices.
      if (silent) shared.gain.setValueAtTime(base, now); else shared.gain.setTargetAtTime(base, now, GLIDE);
    },
    disconnect: () => {
      for (const { envelope: _, ...nodes } of voices) for (const node of Object.values(nodes)) node.disconnect();
      for (const node of [lfo, ...swings.map(s => s.gain), ...floor.nodes, shared, effects.output, output.input, output.output, reverb.output]) node.disconnect();
      rack.disconnect();
    },
  };
}

/**
 * Keeps cutoff plus LFO at LFO_FLOOR or over. The filter adds what comes in to its cutoff, so
 * this takes the cutoff in, holds the sum up, and takes the cutoff out again.
 */
function buildFloor(ctx: BaseAudioContext, cutoff: number) {
  const RANGE = 48000; // Hz: over any cutoff and depth together
  const room = ctx.createConstantSource(), input = ctx.createGain(), hold = ctx.createWaveShaper();
  const output = ctx.createGain(), back = ctx.createGain();
  const above = (hz: number) => Math.max(0, hz - LFO_FLOOR); // a cutoff under the floor is a floor itself
  room.offset.value = above(cutoff);
  room.start();
  input.gain.value = 1 / RANGE;
  hold.curve = new Float32Array([0, 0, 1]);
  output.gain.value = RANGE;
  back.gain.value = -1 / RANGE;
  room.connect(input).connect(hold).connect(output);
  room.connect(back).connect(output);
  return {
    input, output, nodes: [room, input, hold, output, back],
    /** The filters' cutoff, moved as theirs is. */
    follow: (hz: number, now: number, atOnce: boolean) => {
      if (atOnce) room.offset.setValueAtTime(above(hz), now); else room.offset.setTargetAtTime(above(hz), now, GLIDE);
    },
  };
}
