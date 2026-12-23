// The Rack in the audio thread (PLAN 27): takes notes and settings as messages, plays them
// at their times on the audio clock.
import { RackEngine, patchbay } from './engine';
import { VoiceBank, BANK, type BankMessage } from './bank';
import { Space } from './space';
import { RACK_DEFAULT, type RackEvent, type RackSettings } from './settings';

export type RackMessage = { set: RackSettings } | { play: RackEvent[] } | { release: true };

// The worklet scope's own names, which the DOM library doesn't have.
declare const sampleRate: number;
declare const currentTime: number;
declare function registerProcessor(name: string, processor: unknown): void;
declare class AudioWorkletProcessor { readonly port: MessagePort }

class RackProcessor extends AudioWorkletProcessor {
  private engine = new RackEngine(sampleRate);
  constructor() {
    super();
    this.port.onmessage = ({ data }: MessageEvent<RackMessage>) => {
      if ('set' in data) this.engine.set(data.set);
      else if ('play' in data) data.play.forEach(e => this.engine.push(e));
      else this.engine.release();
    };
  }
  process(_in: Float32Array[][], [out]: Float32Array[][]) {
    if (out.length > 1) this.engine.process(out[0], out[1], out[0].length, currentTime);
    return true;
  }
}
registerProcessor('rack', RackProcessor);

/** The drone's or the sequencer's voices: one output each, taking an oscillator's place. */
class BankProcessor extends AudioWorkletProcessor {
  private bank = new VoiceBank(sampleRate);
  private out: Float32Array[] = new Array(BANK);
  constructor() {
    super();
    this.port.onmessage = ({ data }: MessageEvent<BankMessage>) => this.bank.take(data);
  }
  process(_in: Float32Array[][], outputs: Float32Array[][]) {
    for (let k = 0; k < BANK; k++) this.out[k] = outputs[k][0];
    this.bank.process(this.out, this.out[0].length, currentTime);
    return true;
  }
}
registerProcessor('rack-bank', BankProcessor);

/** The Rack's echo and reverb on their own, after the drone's or the sequencer's effects. */
class SpaceProcessor extends AudioWorkletProcessor {
  private space = new Space(sampleRate);
  private bay = patchbay(sampleRate, 0, 307);
  private settings: RackSettings;
  // Its first settings come with it: a bounce doesn't wait for messages.
  constructor({ processorOptions }: { processorOptions?: RackSettings }) {
    super();
    this.settings = processorOptions ?? RACK_DEFAULT;
    this.port.onmessage = ({ data }: MessageEvent<RackSettings>) => { this.settings = data; };
  }
  process([input]: Float32Array[][], [out]: Float32Array[][]) {
    if (input.length) { out[0].set(input[0]); out[1].set(input[1] ?? input[0]); }
    this.bay.step(out[0].length, this.settings);
    this.space.process(out[0], out[1], out[0].length, this.bay.read(this.settings));
    return true;
  }
}
registerProcessor('rack-space', SpaceProcessor);
