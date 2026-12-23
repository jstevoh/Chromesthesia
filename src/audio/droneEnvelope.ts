// The drone's envelopes and reverb (PLAN item 10, roadmap 1.08).
//
// The drone used to fade in and out at fixed rates, whatever its voices' Attack, Decay,
// Sustain and Release said. Each voice now has an envelope gain after its volume gain,
// and a second one for its sub-oscillator that moves with it. The note starts when the
// drone is turned on and is held until it is turned off: attack and decay are heard on
// the next start, sustain at once, release when the drone is turned off.

import { GateEnvelope, ENVELOPE_LEAD, type ScannerAdsr } from './scannerEnvelope';

/** Shortest attack, decay and release in seconds, so a slider at its end doesn't click. */
const MIN_TIME = 0.02;
/** Time constant of the fade when playback stops: Stop is quick whatever the release. */
const STOP_TAU = 0.3;
const SILENT = 0.001; // -60 dB

/** What a voice's sliders ask for, held to what can be played. */
export function droneTimes(adsr: ScannerAdsr): ScannerAdsr {
  return {
    attack: Math.max(MIN_TIME, adsr.attack || 0),
    decay: Math.max(MIN_TIME, adsr.decay || 0),
    sustain: Math.max(0, Math.min(1, adsr.sustain || 0)),
    release: Math.max(MIN_TIME, adsr.release || 0),
  };
}

export class DroneEnvelope {
  private readonly envelopes: GateEnvelope[];
  private open = false;

  constructor(params: AudioParam[]) { this.envelopes = params.map(p => new GateEnvelope(p)); }

  /**
   * Call with the drone's switch and the transport on every change; only a change of
   * either moves the note. True if a note starts here from silence.
   */
  gate(now: number, enabled: boolean, playing: boolean, adsr: ScannerAdsr): boolean {
    const t = now + ENVELOPE_LEAD, times = droneTimes(adsr);
    const wasOpen = this.open;
    this.open = enabled && playing;
    const fresh = this.open && !wasOpen && this.envelopes[0].levelAt(t) < SILENT;
    for (const e of this.envelopes) {
      if (this.open) { if (wasOpen) e.track(t, times.sustain); else e.open(t, times); }
      else if (!playing) e.fade(t, STOP_TAU);
      else if (wasOpen) e.close(t, times.release);
    }
    return fresh;
  }
}

export type DroneReverb = {
  output: AudioNode;
  /** Send 0 to 1, reached smoothly from `now`. */
  setSend: (send: number, now: number) => void;
};

/** The wet level at a send of 1. */
export const REVERB_WET = 1;

/**
 * A convolution reverb beside `source`, which keeps its own dry path. The impulse is made
 * and the convolver fed only once there is a send, so a drone without reverb costs nothing.
 */
export function buildDroneReverb(ctx: BaseAudioContext, source: AudioNode, impulse: () => AudioBuffer): DroneReverb {
  const convolver = ctx.createConvolver();
  const output = ctx.createGain();
  output.gain.value = 0;
  convolver.connect(output);
  let fed = false;
  return {
    output,
    setSend: (send, now) => {
      const v = Math.max(0, Math.min(1, send || 0));
      if (v > 0 !== fed) {
        fed = v > 0;
        if (fed) { convolver.buffer ??= impulse(); source.connect(convolver); }
        else source.disconnect(convolver);
      }
      output.gain.setTargetAtTime(v * REVERB_WET, now, 0.1);
    },
  };
}
