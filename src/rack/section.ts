// Rack voices in the drone and the sequencer (PLAN 27). A voice whose wave is a Rack
// instrument swaps its oscillator for one, in the same place in the graph, and the section
// gets the Rack's echo and reverb after its effects. Nothing loads until a voice asks for
// it; until then, and where it can't load, the oscillators keep playing.
import { isBouncing } from '../bounce/offlineClock';
import { OfflineBank } from './offlineRack';
import workletUrl from './rack.worklet.ts?worker&url';
import { BANK, type BankMessage, type RackDials } from './bank';
import { RACK_DEFAULT, RACK_MODELS, type RackEvent, type RackModel } from './settings';

export const isRackModel = (wave: string): wave is RackModel => (RACK_MODELS as readonly string[]).includes(wave);

/** The oscillator wave that plays while a Rack voice loads. */
export const oscillatorWave = (wave: string): OscillatorType => isRackModel(wave) ? (wave === 'ladder' ? 'sawtooth' : 'triangle') : wave as OscillatorType;

/** How hard the notes are struck: the bank is levelled for this. */
const STRIKE = 0.7;
const FADE = 0.03;

/** For a bounce, before its graph is made: the echo and reverb are a worklet there too. */
export async function prepareRack(ctx: BaseAudioContext, waves: string[]) {
  if (!waves.some(isRackModel)) return;
  try { await ctx.audioWorklet.addModule(workletUrl); } catch (e) { console.error('The Rack could not load; the oscillators play instead.', e); return; }
  prepared.add(ctx);
}
const prepared = new WeakSet<BaseAudioContext>();

export class RackSection {
  private bank: AudioWorkletNode | null = null;
  private offline: OfflineBank | null = null;
  private space: AudioWorkletNode | null = null;
  private loading = false;
  private models: (RackModel | null)[] = new Array(BANK).fill(null);
  private dials: RackDials | null = null;
  private oscillators: GainNode[] = [];
  private racks: GainNode[] = [];
  /** What each held voice should be sounding, so it can start when the worklet arrives. */
  private held: (RackEvent | null)[] = new Array(BANK).fill(null);
  private from: AudioNode | null = null;
  private lfo = { hz: 0, cents: 0 };
  private dry: GainNode; private wet: GainNode;

  constructor(private ctx: BaseAudioContext) {
    this.dry = ctx.createGain();
    this.wet = ctx.createGain();
    this.wet.gain.value = 0;
  }

  /** Voice `i`'s place in the graph: its oscillator, and where that or the Rack voice goes. */
  voice(i: number, oscillator: AudioNode, rackTo: AudioNode, oscillatorTo: AudioNode = rackTo) {
    const osc = this.oscillators[i] = this.ctx.createGain(), rack = this.racks[i] = this.ctx.createGain();
    rack.gain.value = 0;
    oscillator.connect(osc); osc.connect(oscillatorTo);
    rack.connect(rackTo);
  }

  /** The section's way out, which the echo and reverb join. */
  output(from: AudioNode, to: AudioNode) {
    this.from = from;
    from.connect(this.dry);
    this.dry.connect(to);
    this.wet.connect(to);
  }

  /** The drone's LFO on the voices' pitch. */
  bend(hz: number, cents: number) {
    if (hz === this.lfo.hz && cents === this.lfo.cents) return;
    this.lfo = { hz, cents };
    this.send({ bend: this.lfo });
  }

  set(waves: string[], dials: RackDials) {
    const before = this.models;
    this.models = waves.map(w => isRackModel(w) ? w : null);
    this.dials = dials;
    if (!this.bank && !this.offline) {
      if (!this.models.some(Boolean)) return;
      if (!isBouncing()) { if (!this.loading) void this.load(); return; }
      if (!prepared.has(this.ctx)) return;
      this.offline = new OfflineBank(this.ctx, this.racks);
      this.connectSpace();
      this.begin();
      return;
    }
    this.update();
    this.models.forEach((m, i) => { if (m && m !== before[i]) this.start(i); });
  }

  private async load() {
    this.loading = true;
    try {
      await this.ctx.audioWorklet.addModule(workletUrl);
      this.bank = new AudioWorkletNode(this.ctx, 'rack-bank', { numberOfInputs: 0, numberOfOutputs: BANK, outputChannelCount: new Array(BANK).fill(1) });
      this.racks.forEach((r, i) => this.bank!.connect(r, i));
      this.connectSpace();
      this.begin();
    } catch (e) {
      console.error('The Rack could not load; the oscillators play instead.', e);
    }
  }

  private connectSpace() {
    this.space = new AudioWorkletNode(this.ctx, 'rack-space', { outputChannelCount: [2], processorOptions: { ...RACK_DEFAULT, ...this.dials } });
    this.from?.connect(this.space);
    this.space.connect(this.wet);
  }

  private begin() {
    this.update();
    this.send({ bend: this.lfo });
    this.models.forEach((_, i) => this.start(i));
  }

  private update() {
    const now = this.ctx.currentTime, on = this.models.some(Boolean);
    this.send({ models: this.models, dials: this.dials!, fade: true });
    this.space!.port.postMessage({ ...RACK_DEFAULT, ...this.dials });
    this.models.forEach((m, i) => {
      this.oscillators[i].gain.setTargetAtTime(m ? 0 : 1, now, FADE);
      this.racks[i].gain.setTargetAtTime(m ? 1 : 0, now, FADE);
    });
    this.dry.gain.setTargetAtTime(on ? 0 : 1, now, FADE);
    this.wet.gain.setTargetAtTime(on ? 1 : 0, now, FADE);
  }

  private send(m: BankMessage) {
    if (this.offline) this.offline.send(m);
    else this.bank?.port.postMessage(m);
  }

  private start(i: number) {
    const e = this.held[i];
    if (e?.open && this.models[i]) this.send({ play: { ...e, at: this.ctx.currentTime, strike: true } });
  }

  /** The drone's note: held while `open`, then let go once its release, `after` seconds, is over. */
  hold(i: number, open: boolean, hz: number, after = 0) {
    const was = this.held[i], now = this.ctx.currentTime;
    if (!open && !was?.open) return;
    const e: RackEvent = { at: open ? now : now + after, voice: i, hz, level: STRIKE, bright: 0.7, pan: 0, open, strike: open && !was?.open };
    this.held[i] = e;
    if (was && was.open === open && was.hz === hz) return;
    if (this.models[i]) this.send({ play: e });
  }

  /** The sequencer's note, from `at` for `length` seconds. A louder step also opens the voice more. */
  step(i: number, at: number, hz: number, volume: number, length: number) {
    if (!this.models[i]) return;
    const e: RackEvent = { at, voice: i, hz, level: STRIKE, bright: Math.min(1, 0.35 + 0.65 * volume), pan: 0, open: true, strike: true };
    this.send({ play: e });
    this.send({ play: { ...e, at: at + length, open: false, strike: false } });
  }

  /** Lets every note go. */
  release() { this.send({ release: true }); }

  /** Takes the section's nodes apart, for a cancelled export. */
  disconnect() {
    for (const node of [...this.oscillators, ...this.racks, this.bank, this.space, this.dry, this.wet]) node?.disconnect();
  }
}
