// The scanner's sound: sixteen voices, each playing the colour under its scan point. The live
// app and Export WAV both build it here, on a context of their own. App.tsx reads the picture;
// `scan` turns what it read into pitches, gates and levels. When a scan falls is
// scannerClock.ts's work. `npm run check:scanner-voices` compares it with the scanner App.tsx
// used to hold.
//
//   sixteen of: oscillator → filter → the picture's level → gate envelope → pan
//   → level for the voices sounding → muted while the Rack plays ─┬→ volume → to (the effects)
//                                                       the Rack ─┘
import { WAVE_TABLES, type ImageTrait, type SoundParam, type WaveOption } from '../lib/choices';
import { errorOnce } from '../lib/errorOnce';
import { quantizeFrequency, readColour, rgbToHsl, unisonCents, type ColourMode, type PitchMode } from '../lib/perceptual';
import { namedHue, wheelPitchClass, type HueWheel } from '../mapping/wheels';
import { Rack } from '../rack/rack';
import { RACK_VOICE_LEVEL, type RackSettings } from '../rack/settings';
import { ChangeGate } from '../voices/onChange';
import { MAX_VOICES, filterOctaves, fixedLevelLift, pitchOf, rackVoiceOf, toneName, toneWaves, type VoiceCount } from '../voices/voices';
import { loudnessWeight, voiceCountGain } from './headroom';
import { ENVELOPE_LEAD, GateEnvelope, envelopeTimes, glideTo, setVoiceLevel, startAt, type ScannerAdsr } from './scannerEnvelope';

/** What is under a scan point: its colour, 0 to 255 a channel, and its place in the picture, 0 to 1. */
export type ScanReading = { r: number; g: number; b: number; x: number; y: number };

/** The settings a scan plays by, named as in App.tsx. */
export type ScanSettings = {
  isMuted: boolean;
  baseFreq: number; freqRange: number; freqMod: number; ampMod: number; cutoffMod: number; qMod: number;
  voiceMappings: Record<SoundParam, ImageTrait>[]; voiceWaveShapes: WaveOption[]; adsr: ScannerAdsr[];
  triggerThreshold: number;
  isScaleLocked: boolean; isSequencerEnabled: boolean; adjustedScale: number[]; quantizeAmount: number;
  pitchMode: PitchMode; hueWheel: HueWheel; colourMode: ColourMode; pitchModSemis: number; rootNoteIndex: number; glide: number;
  voiceCount: VoiceCount; voicesOn: boolean[]; playOnChange: boolean; changeAmount: number;
  loudnessContour: number; autoLevel: boolean;
};

export type ScanTiming = {
  /** The step this scan is, in seconds on the context's clock. Without one it plays now. */
  at?: number;
  /** Runs what can't be scheduled, a new wave, when the scan is heard. */
  whenHeard: (run: () => void) => void;
  /** 2 leaves every other voice out, for slow devices. */
  every: number;
};

/** What a voice plays: its pitch in Hz, and the hue and brightness it read, 0 to 1. */
export type ScanNote = { hz: number; hue: number; brightness: number };

/** Every voice's note as it is scheduled, for MIDI. `strike` says whether a note starts, where that is known. */
export type OnNote = (at: number, voice: number, on: boolean, hz?: number, level?: number, strike?: boolean) => void;

export type Scanner = {
  /** The Optical Synth's volume, 0 to 1, and whether it is heard at all: not when stopped or muted. */
  setVolume: (volume: number, audible: boolean, now: number) => void;
  /** The Rack's patch, or null for the oscillators. */
  setRack: (settings: RackSettings | null) => void;
  /** Whether the Rack plays, not the oscillators. */
  rackPlaying: () => boolean;
  /**
   * Play one scan of the picture. `readings` has one for each voice that is on; a voice with
   * none keeps what it plays. Returns each sounding voice's note, and null for the others.
   */
  scan: (readings: (ScanReading | null)[], settings: ScanSettings, timing: ScanTiming) => (ScanNote | null)[];
  /** Whether voice `i`'s gate is open. */
  isOn: (i: number) => boolean;
  /** How many voices' gates are open. */
  sounding: () => number;
  /** Forget the hues seen last, so that a new way to read colour starts afresh. */
  forgetHues: () => void;
  /** Forget the pitches too: nothing of the last patch or mapping carries over. */
  renew: () => void;
  /** Let the Rack's notes go. */
  releaseRack: () => void;
  /** Close every gate and fade the oscillators out. */
  stop: (now: number) => void;
  /** Take every node apart, so that what is left of a cancelled export costs nothing. */
  disconnect: () => void;
};

export type ScannerStart = {
  rack: RackSettings | null;
  /** Where its sound goes: the scanner's effects. */
  to: AudioNode;
  onNote: OnNote;
};

export function buildScanner(ctx: BaseAudioContext, { rack: rackSettings, to, onNote }: ScannerStart): Scanner {
  const volume = ctx.createGain();
  volume.connect(to);
  const waves: Record<string, PeriodicWave> = toneWaves(ctx);
  for (const [name, { real, imag }] of Object.entries(WAVE_TABLES)) waves[name] = ctx.createPeriodicWave(new Float32Array(real), new Float32Array(imag));

  // SCANNER_LEVEL / sqrt(voices sounding) (S4), set by each scan.
  const bus = ctx.createGain();
  bus.gain.value = voiceCountGain(1, true);
  const rack = new Rack(ctx, volume);
  rack.set(rackSettings);
  bus.connect(rack.oscillators);

  const voices = Array.from({ length: MAX_VOICES }, () => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const gate = ctx.createGain();
    const envelope = new GateEnvelope(gate.gain);
    const filter = ctx.createBiquadFilter();
    const panner = ctx.createStereoPanner();
    gain.gain.value = 0;
    filter.type = 'lowpass';
    osc.connect(filter).connect(gain).connect(gate).connect(panner).connect(bus);
    osc.start();
    return {
      osc, gain, gate, envelope, filter, panner,
      on: false,
      /** Whether it has had a note: its first starts at its pitch, with nowhere to glide from. */
      heard: false,
      wave: '',
      hue: null as number | null,
      /** Semitones from its resting pitch, for a hue that has to choose between octaves. */
      offset: null as number | null,
    };
  });
  const changes = new ChangeGate();
  let count: VoiceCount = MAX_VOICES;
  let busLevel = 0;

  const sounding = () => voices.reduce((n, v) => n + (v.on ? 1 : 0), 0);
  const forgetHues = () => { for (const v of voices) v.hue = null; };
  const renew = () => { forgetHues(); for (const v of voices) v.offset = null; };

  const scan: Scanner['scan'] = (readings, s, { at, whenHeard, every }) => {
    const { voiceCount, playOnChange } = s;
    const now = ctx.currentTime;
    const envAt = Math.max(at ?? 0, now + ENVELOPE_LEAD);
    const audioNow = at === undefined ? now : envAt;
    const racked = rack.playing ? rack : null;
    if (!playOnChange) changes.forget();
    if (count !== voiceCount) { // other registers, other places on the path
      count = voiceCount;
      renew();
      changes.forget();
    }
    let weightSum = 0, weightCount = 0;
    const setLevels: ((norm: number) => void)[] = []; // once every voice's weight is known

    const play = (i: number): ScanNote | null => {
      const voice = voices[i], { osc, gain, envelope, filter, panner } = voice;
      const skipped = i % every !== 0;
      if (skipped && !voice.on) return null;
      const rackVoice = rackVoiceOf(i, voiceCount);
      if (!s.voicesOn[i] || skipped) {
        changes.forget(i);
        envelope.fade(envAt, 0.05);
        racked?.off(rackVoice, audioNow);
        voice.on = false;
        onNote(audioNow, i, false);
        return null;
      }
      const reading = readings[i];
      if (!reading) return null;

      const { r, g, b, x, y } = reading;
      const colour = readColour(r, g, b, s.colourMode, voice.hue);
      if (colour.hasHue) voice.hue = colour.hue;
      const traits: Record<ImageTrait, number> = {
        brightness: colour.brightness, hue: colour.hue, saturation: colour.saturation, lightness: colour.lightness,
        x, y, height: 1 - y,
      };
      const mapping = s.voiceMappings[i];

      const pitch = pitchOf(voiceCount, {
        mode: s.pitchMode, i, baseFreq: s.baseFreq, freqRange: s.freqRange, freqMod: s.freqMod, pitchModSemis: s.pitchModSemis,
        trait: traits[mapping.frequency], traitIsHue: mapping.frequency === 'hue', hasHue: colour.hasHue,
        rootPc: s.rootNoteIndex, prevOffset: voice.offset,
        huePc: s.hueWheel === 'even' ? undefined : wheelPitchClass(s.hueWheel, namedHue(colour.hue, s.colourMode)),
      });
      voice.offset = pitch.offset;
      let freq = pitch.freq;
      if (s.isScaleLocked || s.isSequencerEnabled) freq += (quantizeFrequency(freq, s.adjustedScale) - freq) * s.quantizeAmount;

      const amp = traits[mapping.amplitude];
      // Equal-loudness weight (S4), over the power mean of all the voices' (set below).
      const weight = loudnessWeight(freq, s.loudnessContour);
      weightSum += weight * weight; weightCount++;
      // It takes more brightness to open a gate than to keep it open, so that a voice doesn't
      // chatter where light meets dark.
      const isBright = amp > (voice.on ? Math.max(0.02, s.triggerThreshold * 0.6) : s.triggerThreshold);

      // The gate shapes the note (scannerEnvelope.ts); the picture sets its level. The bus
      // carries the overall level (voiceCountGain); each voice carries its trait and its
      // equal-loudness weight (S4). A closed gate rings out at its last level.
      const times = envelopeTimes(s.adsr[i], {
        attack: traits[mapping.attack], decay: traits[mapping.decay],
        sustain: traits[mapping.sustain], release: traits[mapping.release],
      });
      // Play on change: a note starts when the colour has changed enough, is held for its
      // attack and decay, and keeps its pitch until the next one.
      const strikes = playOnChange && isBright && changes.strikes(i, envAt, r, g, b, s.changeAmount);
      if (strikes) changes.strike(i, envAt, r, g, b, freq, times.attack + times.decay);
      if (playOnChange) freq = changes.pitch(i) ?? freq;
      const on = isBright && (!playOnChange || changes.holds(i, envAt));
      const cents = s.pitchMode === 'picture' ? unisonCents(i, voiceCount) : 0;
      const move = voice.heard ? glideTo : startAt;
      voice.heard = true;
      move(osc.frequency, freq * Math.pow(2, cents / 1200), audioNow, Math.max(0.005, s.glide));
      if (on) {
        const opening = strikes || !voice.on;
        const level = amp * weight * s.ampMod * (s.isMuted ? 0 : 1), envelopeNow = envelope.levelAt(envAt);
        setLevels.push(norm => setVoiceLevel(gain.gain, envAt, level / norm, opening, envelopeNow));
        if (opening) envelope.open(envAt, times);
        else envelope.track(envAt, times.sustain);
      } else if (voice.on) {
        envelope.close(envAt, times.release);
      }
      voice.on = on;
      const octaves = filterOctaves(i, voiceCount), pan = traits[mapping.pan] * 2 - 1;
      const struck = racked?.voice(rackVoice, audioNow, {
        hz: freq, level: Math.min(1, amp * weight * s.ampMod * RACK_VOICE_LEVEL) * (s.isMuted ? 0 : 1),
        bright: Math.max(0, Math.min(1, traits[mapping.cutoff] + octaves / 5)),
        pan, open: on, strike: playOnChange ? strikes : undefined,
      });
      onNote(struck?.at ?? envAt, i, on, struck?.hz ?? freq, amp, racked ? !!struck?.strike : playOnChange ? strikes : undefined);

      // From 800 Hz up, so that fundamentals aren't buried, and Q to 12, or it rings into noise.
      move(filter.frequency, (800 + traits[mapping.cutoff] * s.cutoffMod) * Math.pow(2, octaves), audioNow, 0.05);
      move(filter.Q, Math.min(12, traits[mapping.q] * s.qMod), audioNow, 0.05);
      move(panner.pan, pan, audioNow, 0.05);

      const chosen = s.voiceWaveShapes[i], { h } = rgbToHsl(r, g, b);
      const wave = chosen !== 'auto' ? chosen
        : voiceCount !== MAX_VOICES ? toneName(i)
        : h >= 0.33 && h < 0.66 ? 'triangle' : 'sine';
      whenHeard(() => {
        if (voice.wave === wave) return;
        if (waves[wave]) osc.setPeriodicWave(waves[wave]); else osc.type = wave as OscillatorType;
        voice.wave = wave;
      });
      return on ? { hz: freq, hue: traits.hue, brightness: traits.brightness } : null;
    };

    const notes = voices.map((_, i) => {
      // One voice that fails must not stop the others.
      try { return play(i); } catch (e) { errorOnce('Scanning error at point', i, e); return null; }
    });
    racked?.flush();

    if (weightCount) {
      const norm = Math.sqrt(weightSum / weightCount);
      for (const set of setLevels) set(norm);
    }

    // The bus (S4): divide by the root of the voices sounding. Falling fast when voices join
    // keeps the sum from overshooting; rising slowly lets releases ring out.
    let open = 0;
    for (let i = 0; i < MAX_VOICES; i += every) if (voices[i].on) open++;
    const level = voiceCountGain(open * every, s.autoLevel) * (s.autoLevel ? 1 : fixedLevelLift(voiceCount));
    if (level !== busLevel) {
      bus.gain.setTargetAtTime(level, audioNow, level < busLevel ? 0.015 : 0.25);
      busLevel = level;
    }
    return notes;
  };

  return {
    setVolume: (level, audible, now) => { volume.gain.setTargetAtTime(audible ? level : 0, now, 0.05); },
    setRack: settings => rack.set(settings),
    rackPlaying: () => rack.playing,
    scan, sounding, forgetHues, renew,
    isOn: i => voices[i].on,
    releaseRack: () => rack.release(),
    stop: (now) => {
      for (const v of voices) {
        v.on = false;
        v.envelope.fade(now + ENVELOPE_LEAD, 0.1);
      }
    },
    disconnect: () => {
      for (const { osc, filter, gain, gate, panner } of voices) for (const node of [osc, filter, gain, gate, panner]) node.disconnect();
      rack.disconnect();
      bus.disconnect();
      volume.disconnect();
    },
  };
}
