// The Rack in a bounce (PLAN 14e, 27). The live Rack is a worklet fed by messages, which an
// offline render doesn't wait for. Here the same engine runs between the render's frames
// instead: after each one it plays up to just past the next, as a short buffer.
import { afterFrame, FRAME } from '../bounce/offlineClock';
import { RackEngine } from './engine';
import type { RackMessage } from './rack.worklet';

const BLOCK = 128;

export class OfflineRack {
  private engine: RackEngine;
  private done = 0; // samples played so far

  constructor(private ctx: BaseAudioContext, private out: AudioNode) {
    this.engine = new RackEngine(ctx.sampleRate);
    afterFrame(() => this.play());
  }

  send(m: RackMessage) {
    if ('set' in m) this.engine.set(m.set);
    else if ('play' in m) m.play.forEach((e) => this.engine.push(e));
    else this.engine.release();
  }

  private play() {
    const { ctx } = this, rate = ctx.sampleRate;
    // A frame starts on a block, up to one late: one block more reaches it. The scan's
    // notes are at least 10 ms off (ENVELOPE_LEAD), so none falls in what is played early.
    const blocks = Math.ceil((ctx.currentTime + FRAME) * rate / BLOCK) + 1 - this.done / BLOCK;
    if (blocks <= 0) return;
    const buffer = ctx.createBuffer(2, blocks * BLOCK, rate);
    const [left, right] = [buffer.getChannelData(0), buffer.getChannelData(1)];
    for (let i = 0; i < left.length; i += BLOCK) {
      this.engine.process(left.subarray(i, i + BLOCK), right.subarray(i, i + BLOCK), BLOCK, (this.done + i) / rate);
    }
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(this.out);
    source.start(this.done / rate);
    this.done += left.length;
  }
}
