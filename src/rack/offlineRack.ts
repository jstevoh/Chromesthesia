// The Rack in a bounce (PLAN 14e, 27). The live Rack is a worklet fed by messages, which an
// offline render doesn't wait for. Here the same engine runs between the render's frames
// instead: after each one it plays up to just past the next, as a short buffer.
import { afterFrame, FRAME } from '../bounce/offlineClock';
import { BANK, VoiceBank, type BankMessage } from './bank';
import { RackEngine } from './engine';
import type { RackMessage } from './rack.worklet';

const BLOCK = 128;

/** Plays `process` into `out` between a bounce's frames, `channels` at a time. */
export function playBetweenFrames(ctx: BaseAudioContext, out: AudioNode, channels: number, process: (out: Float32Array[], n: number, time: number) => void) {
  const rate = ctx.sampleRate;
  let done = 0; // samples played so far
  afterFrame(() => {
    // A frame starts on a block, up to one late: one block more reaches it. The scan's
    // notes are at least 10 ms off (ENVELOPE_LEAD), so none falls in what is played early.
    const blocks = Math.ceil((ctx.currentTime + FRAME) * rate / BLOCK) + 1 - done / BLOCK;
    if (blocks <= 0) return;
    const buffer = ctx.createBuffer(channels, blocks * BLOCK, rate);
    const data = Array.from({ length: channels }, (_, c) => buffer.getChannelData(c));
    for (let i = 0; i < buffer.length; i += BLOCK) process(data.map(x => x.subarray(i, i + BLOCK)), BLOCK, (done + i) / rate);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(out);
    source.start(done / rate);
    done += buffer.length;
  });
}

export class OfflineRack {
  private engine: RackEngine;

  constructor(ctx: BaseAudioContext, out: AudioNode) {
    this.engine = new RackEngine(ctx.sampleRate);
    playBetweenFrames(ctx, out, 2, ([l, r], n, time) => this.engine.process(l, r, n, time));
  }

  send(m: RackMessage) {
    if ('set' in m) this.engine.set(m.set);
    else if ('play' in m) m.play.forEach((e) => this.engine.push(e));
    else this.engine.release();
  }
}

/** The drone's or the sequencer's voices in a bounce, one output each, like their worklet. */
export class OfflineBank {
  private bank: VoiceBank;

  constructor(ctx: BaseAudioContext, outs: AudioNode[]) {
    this.bank = new VoiceBank(ctx.sampleRate);
    const split = ctx.createChannelSplitter(BANK);
    outs.forEach((out, i) => split.connect(out, i));
    playBetweenFrames(ctx, split, BANK, (out, n, time) => this.bank.process(out, n, time));
  }

  send(m: BankMessage) { this.bank.take(m); }
}
