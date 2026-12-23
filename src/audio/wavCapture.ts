// WAV recording (PLAN 9): an AudioWorklet copies the output's samples as they are played,
// and they are written as 24-bit PCM at the context's own rate. Nothing is encoded or
// resampled, and a busy main thread only delays the copies, it does not drop them.

/** A recording in progress. Its file goes to the callback it was started with. */
export type Capture = { stop: () => void };

const PROCESSOR = 'chromesthesia-pcm-capture';
const CHANNELS = 2;
/** Frames in each message from the audio thread (about 170 ms at 48 kHz). */
const FRAMES = 8192;
const BYTES_PER_FRAME = CHANNELS * 3;
const HEADER_BYTES = 44;
/** A WAV's sizes are 32-bit, so it ends at 4 GB: about four hours of 48 kHz stereo. */
const MAX_FRAMES = Math.floor((0xffffffff - HEADER_BYTES) / BYTES_PER_FRAME) - FRAMES;

// Loaded from a blob, like the sequencer's timer, so it needs no file of its own.
const WORKLET = `registerProcessor('${PROCESSOR}', class extends AudioWorkletProcessor {
  constructor() {
    super();
    this.buf = new Float32Array(${FRAMES * CHANNELS}); this.n = 0; this.done = false;
    this.port.onmessage = () => {
      if (this.done) return;
      this.done = true;
      this.send(this.buf.slice(0, this.n));
      this.port.postMessage(null);
    };
  }
  send(b) { this.port.postMessage(b, [b.buffer]); }
  process(inputs, outputs) {
    if (this.done) return false;
    const l = inputs[0][0], r = inputs[0][1] || l, frames = outputs[0][0].length;
    for (let i = 0; i < frames; i++) {
      this.buf[this.n++] = l ? l[i] : 0;
      this.buf[this.n++] = r ? r[i] : 0;
      if (this.n === this.buf.length) { this.send(this.buf); this.buf = new Float32Array(${FRAMES * CHANNELS}); this.n = 0; }
    }
    return true;
  }
});`;

const loaded = new WeakMap<BaseAudioContext, Promise<void>>();
function loadWorklet(ctx: BaseAudioContext): Promise<void> {
  let p = loaded.get(ctx);
  if (!p) {
    const url = URL.createObjectURL(new Blob([WORKLET], { type: 'text/javascript' }));
    p = ctx.audioWorklet.addModule(url).finally(() => URL.revokeObjectURL(url));
    p.catch(() => loaded.delete(ctx)); // so the next recording tries again
    loaded.set(ctx, p);
  }
  return p;
}

/** Interleaved floats to little-endian 24-bit samples. */
export function encodePcm24(x: Float32Array): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(x.length * 3);
  for (let i = 0, o = 0; i < x.length; i++) {
    const v = Math.round(Math.max(-1, Math.min(1, x[i])) * 0x7fffff);
    out[o++] = v; out[o++] = v >> 8; out[o++] = v >> 16;
  }
  return out;
}

export function wavHeader(frames: number, sampleRate: number): Uint8Array<ArrayBuffer> {
  const h = new Uint8Array(HEADER_BYTES), d = new DataView(h.buffer), bytes = frames * BYTES_PER_FRAME;
  const text = (at: number, s: string) => { for (let i = 0; i < s.length; i++) h[at + i] = s.charCodeAt(i); };
  text(0, 'RIFF'); d.setUint32(4, HEADER_BYTES - 8 + bytes, true); text(8, 'WAVE');
  text(12, 'fmt '); d.setUint32(16, 16, true); d.setUint16(20, 1, true); d.setUint16(22, CHANNELS, true);
  d.setUint32(24, sampleRate, true); d.setUint32(28, sampleRate * BYTES_PER_FRAME, true);
  d.setUint16(32, BYTES_PER_FRAME, true); d.setUint16(34, 24, true);
  text(36, 'data'); d.setUint32(40, bytes, true);
  return h;
}

/** Record what `source` puts out until stop(), then hand over a WAV. */
export async function startWavCapture(ctx: BaseAudioContext, source: AudioNode, onDone: (wav: Blob) => void): Promise<Capture> {
  await loadWorklet(ctx);
  const node = new AudioWorkletNode(ctx, PROCESSOR, {
    numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [CHANNELS],
    channelCount: CHANNELS, channelCountMode: 'explicit',
  });
  let parts: BlobPart[] = [], frames = 0, stopping = false, finished = false;
  const finish = () => {
    if (finished) return;
    finished = true;
    source.disconnect(node);
    node.disconnect();
    node.port.close();
    onDone(new Blob([wavHeader(frames, ctx.sampleRate), ...parts], { type: 'audio/wav' }));
  };
  const stop = () => {
    if (stopping) return;
    stopping = true;
    node.port.postMessage('stop');
    // A context iOS has interrupted may not answer; keep what has arrived.
    setTimeout(finish, 1000);
  };
  node.port.onmessage = (e: MessageEvent<Float32Array | null>) => {
    if (finished) return;
    if (!e.data) return finish();
    parts.push(encodePcm24(e.data));
    frames += e.data.length / CHANNELS;
    // Now and then, hand the samples to a Blob, which the browser can keep on disk.
    if (parts.length >= 64) parts = [new Blob(parts)];
    if (frames >= MAX_FRAMES) stop();
  };
  source.connect(node);
  node.connect(ctx.destination); // silent, but a node that leads nowhere may not be run
  return { stop };
}
