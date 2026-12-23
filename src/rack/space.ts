// The Rack's echo and reverb (PLAN 27), shared by all its voices.
//
// The echo is a tape-like ping-pong: each repeat is a little darker, a little saturated and
// a little out of tune. The reverb is eight delays feeding each other (a feedback delay
// network), four of them slowly moving so no note leaves a metallic ring, with an optional
// octave-up shimmer fed back into it.
import type { RackSettings } from './settings';
import { soft } from './voices';

const TAU = Math.PI * 2;
const LINES = [1433, 1601, 1867, 2053, 2251, 2399, 2617, 2797]; // samples at 48 kHz, at half size
const DIFFUSE = [142, 107, 379, 277];

class Diffuser {
  private buf: Float32Array; private i = 0;
  constructor(len: number, private g: number) { this.buf = new Float32Array(Math.max(1, Math.round(len))); }
  tick(x: number): number {
    const d = this.buf[this.i], v = x - this.g * d;
    this.buf[this.i] = v;
    if (++this.i >= this.buf.length) this.i = 0;
    return d + this.g * v;
  }
}

export class Space {
  private lines: Float32Array[]; private mask: number; private w = 0;
  private lp = new Float64Array(8); private hp = new Float64Array(8); private v = new Float64Array(8); private len = new Float64Array(8);
  private diffL: Diffuser[]; private diffR: Diffuser[];
  private phase = 0;
  private echoL: Float32Array; private echoR: Float32Array; private echoMask: number; private ew = 0;
  private elpL = 0; private elpR = 0; private ehpL = 0; private ehpR = 0; private echoLen: number; private wow = 0;
  private shim: Float32Array; private sw = 0; private sp = 0; private shimLp = 0; private shimHp = 0;
  private size = 0.6;
  // Glided every sample: a cable or a dragged dial would click otherwise.
  private wet = 0; private send = 0; private shimmer = 0;
  /** Seconds since anything was last heard going in or coming out. */
  private quiet = Infinity;

  constructor(private sr: number) {
    const k = sr / 48000;
    let n = 1; while (n < 2797 * 2.6 * k + 64) n *= 2;
    this.lines = LINES.map(() => new Float32Array(n)); this.mask = n - 1;
    this.diffL = DIFFUSE.map((d, i) => new Diffuser(d * k, i < 2 ? 0.72 : 0.6));
    this.diffR = DIFFUSE.map((d, i) => new Diffuser((d + 17) * k, i < 2 ? 0.72 : 0.6));
    let m = 1; while (m < sr * 2) m *= 2;
    this.echoL = new Float32Array(m); this.echoR = new Float32Array(m); this.echoMask = m - 1;
    this.echoLen = sr * 0.38;
    this.shim = new Float32Array(8192);
  }

  clear() {
    this.lines.forEach(l => l.fill(0)); this.lp.fill(0); this.hp.fill(0);
    this.echoL.fill(0); this.echoR.fill(0); this.shim.fill(0);
  }

  /** Adds the echo and the reverb to a block, in place. */
  process(L: Float32Array, R: Float32Array, n: number, s: RackSettings) {
    const { lines, mask, lp, hp, v, len, sr } = this;
    // Silent, and past the longest echo: nothing is left to ring, so it costs nothing.
    let heard = false;
    for (let i = 0; i < n && !heard; i++) heard = Math.abs(L[i]) + Math.abs(R[i]) > 1e-6;
    const woke = this.quiet > 2.5;
    if (heard) this.quiet = 0;
    else if (this.quiet > 2.5) return;
    const k = sr / 48000;
    this.size += (s.size - this.size) * Math.min(1, n / (sr * 0.4));
    const scale = (0.7 + 1.8 * this.size) * k;
    const t60 = 0.8 + 9 * this.size * this.size;
    const mean = 2127 * scale;
    const fb = Math.pow(10, (-3 * mean) / (t60 * sr));
    const damp = 1 - Math.exp((-TAU * (2600 + 5200 * s.tone)) / sr);
    const low = 1 - Math.exp((-TAU * 90) / sr);
    const echoTarget = Math.min(1.9, Math.max(0.03, s.echoTime)) * sr;
    const echoFb = Math.min(0.92, s.echoFeedback);
    const echoDamp = 1 - Math.exp((-TAU * 3200) / sr), echoLow = 1 - Math.exp((-TAU * 160) / sr);
    if (woke) { this.wet = s.space; this.send = s.echo; this.shimmer = s.shimmer; }
    const glide = 1 - Math.exp(-1 / (0.02 * sr));

    for (let i = 0; i < n; i++) {
      let l = L[i], r = R[i];
      const space = this.wet += (s.space - this.wet) * glide;
      const send = this.send += (s.echo - this.send) * glide;
      const shimmer = this.shimmer += (s.shimmer - this.shimmer) * glide;
      const wet = space * 0.9, dry = 1 - 0.35 * space;

      // Echo
      this.echoLen += (echoTarget - this.echoLen) * 0.00006;
      this.wow += TAU * 0.37 / sr; if (this.wow > TAU) this.wow -= TAU;
      const read = this.echoLen + Math.sin(this.wow) * 9 * k + Math.sin(this.wow * 5) * 1.3 * k;
      const at = this.ew - read, j = Math.floor(at), f = at - j, em = this.echoMask;
      const el = this.echoL[j & em] * (1 - f) + this.echoL[(j + 1) & em] * f;
      const er = this.echoR[j & em] * (1 - f) + this.echoR[(j + 1) & em] * f;
      this.elpL += (el - this.elpL) * echoDamp; this.ehpL += (this.elpL - this.ehpL) * echoLow;
      this.elpR += (er - this.elpR) * echoDamp; this.ehpR += (this.elpR - this.ehpR) * echoLow;
      const tl = this.elpL - this.ehpL, tr = this.elpR - this.ehpR;
      this.echoL[this.ew & em] = soft((0.7 * l + 0.3 * r) * send + tr * echoFb);
      this.echoR[this.ew & em] = soft(tl * echoFb);
      this.ew = (this.ew + 1) & em;
      l += tl; r += tr;

      // Reverb
      let a = l, b = r;
      for (let d = 0; d < 4; d++) { a = this.diffL[d].tick(a); b = this.diffR[d].tick(b); }
      this.phase += TAU * 0.11 / sr; if (this.phase > TAU * 100) this.phase -= TAU * 100;
      let sum = 0;
      for (let q = 0; q < 8; q++) {
        let y: number;
        if ((i & 7) === 0 || len[q] === 0) len[q] = LINES[q] * scale + (q & 1 ? 11 * k * Math.sin(this.phase * (1 + q * 0.13) + q * 1.7) : 0);
        const p = this.w - len[q], c = Math.floor(p), u = p - c, line = lines[q];
        y = line[c & mask] * (1 - u) + line[(c + 1) & mask] * u;
        lp[q] += (y - lp[q]) * damp; hp[q] += (lp[q] - hp[q]) * low;
        v[q] = lp[q] - hp[q] * 0.6;
        sum += v[q];
      }
      const outL = v[0] - v[2] + v[4] - v[6] + 0.6 * (v[1] - v[5]);
      const outR = v[1] - v[3] + v[5] - v[7] + 0.6 * (v[4] - v[0]);

      let up = 0;
      if (shimmer > 1e-5) {
        // Two read heads crossfading at twice the speed: an octave up.
        const m = 8191, W = 4096;
        this.shimHp += (this.shimLp - this.shimHp) * low * 3;
        this.shimLp += ((outL + outR) * 0.35 - this.shimLp) * 0.35;
        this.shim[this.sw] = this.shimLp - this.shimHp;
        this.sp += 1; if (this.sp >= W) this.sp -= W;
        const o1 = W - this.sp, o2 = W - ((this.sp + W / 2) % W);
        const w1 = Math.sin((Math.PI * this.sp) / W) ** 2;
        up = this.shim[(this.sw - o1) & m] * w1 + this.shim[(this.sw - o2) & m] * (1 - w1);
        this.sw = (this.sw + 1) & m;
        up *= shimmer * 0.55;
      }
      const spread = sum * 0.25; // Householder: every line feeds every other, losing nothing
      for (let q = 0; q < 8; q++) lines[q][this.w & mask] = ((q & 1 ? b : a) * 0.35 + up * (q < 4 ? 1 : -1)) + (v[q] - spread) * fb;
      this.w = (this.w + 1) & mask;

      L[i] = l * dry + outL * wet;
      R[i] = r * dry + outR * wet;
      if (Math.abs(l) + Math.abs(r) + Math.abs(outL) + Math.abs(outR) > 1e-5) heard = true;
    }
    this.quiet = heard ? 0 : this.quiet + n / sr;
  }
}
