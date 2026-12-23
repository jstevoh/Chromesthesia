// The Rack in the audio thread (PLAN 27): takes notes and settings as messages, plays them
// at their times on the audio clock.
import { RackEngine } from './engine';
import type { RackEvent, RackSettings } from './settings';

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
