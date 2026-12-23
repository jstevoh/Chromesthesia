// The Rack as the app sees it (PLAN 27). It loads when a patch first asks for it. Until
// then, and in a browser that can't load it, the scanner's own oscillators keep playing.
import workletUrl from './rack.worklet.ts?worker&url';
import type { RackMessage } from './rack.worklet';
import type { RackEvent, RackSettings } from './settings';
import { isBouncing } from '../bounce/offlineClock';
import { OfflineRack } from './offlineRack';
import { Striker, type ScanVoice } from './striker';

/** Brings the Rack's patches level with the oscillators' at the bus. */
const BUS_GAIN = 2.2;

export class Rack {
  /** Mutes the oscillators while the Rack plays: they connect here, not to the bus. */
  readonly oscillators: GainNode;
  /** Whether the Rack, not the oscillators, is the scanner's voice right now. */
  playing = false;
  private node: AudioWorkletNode | null = null;
  private offline: OfflineRack | null = null;
  private loading = false;
  private settings: RackSettings | null = null;
  private striker = new Striker();
  private batch: RackEvent[] = [];
  private level: GainNode;

  constructor(private ctx: BaseAudioContext, bus: AudioNode) {
    this.oscillators = ctx.createGain();
    this.level = ctx.createGain();
    this.level.gain.value = 0;
    this.oscillators.connect(bus);
    this.level.connect(bus);
  }

  /** null gives the scanner its oscillators back. */
  set(settings: RackSettings | null) {
    this.settings = settings;
    if (settings && isBouncing()) this.offline ??= new OfflineRack(this.ctx, this.level);
    else if (settings && !this.node && !this.loading) { void this.load(); return; }
    this.update();
  }

  private async load() {
    this.loading = true;
    try {
      await this.ctx.audioWorklet.addModule(workletUrl);
      this.node = new AudioWorkletNode(this.ctx, 'rack', { numberOfInputs: 0, outputChannelCount: [2] });
      this.node.connect(this.level);
    } catch (e) {
      console.error('The Rack could not load; the oscillators play instead.', e);
    }
    this.loading = false;
    this.update();
  }

  private update() {
    const on = this.settings !== null && (this.node !== null || this.offline !== null);
    if (on) this.send({ set: this.settings! });
    if (on === this.playing) return;
    this.playing = on;
    this.release();
    const now = this.ctx.currentTime;
    this.oscillators.gain.setTargetAtTime(on ? 0 : 1, now, 0.03);
    this.level.gain.setTargetAtTime(on ? BUS_GAIN : 0, now, 0.03);
  }

  private send(m: RackMessage) {
    if (this.offline) this.offline.send(m);
    else this.node?.port.postMessage(m);
  }

  /** One scan point at time `at`; `flush` sends the whole scan. Returns what it plays, for MIDI. */
  voice(i: number, at: number, v: ScanVoice): RackEvent | null {
    const e = this.settings && this.striker.read(i, at, v, this.settings.strum);
    if (e) this.batch.push(e);
    return e;
  }
  /** A point switched off. */
  off(i: number, at: number) { this.voice(i, at, { hz: 0, level: 0, bright: 0, pan: 0, open: false }); }
  flush() {
    if (this.batch.length) this.send({ play: this.batch });
    this.batch = [];
  }
  /** The scanner stopped: let the notes go. */
  release() { this.batch = []; this.striker.reset(); this.send({ release: true }); }
  /** Takes its nodes apart, for what is left of a cancelled export. */
  disconnect() { for (const node of [this.oscillators, this.node, this.level]) node?.disconnect(); }
}
