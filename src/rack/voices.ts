// The Rack's voices (PLAN 27): four instruments built the way modular ones are, in plain
// TypeScript with no Web Audio in it, so the audio worklet and the Node check run the same
// code. All state is made up front; nothing is allocated while audio runs.
//
//   fold    a sine bent by a second sine (FM), folded over on itself, then closed by a
//           low pass gate, whose level and tone fall together and slow down as they fall
//   ladder  two detuned saws and a sub through a four-pole ladder that saturates inside
//   string  a plucked or bowed string: a tuned delay that loses its top as it rings
//   bell    twelve tuned modes, from harmonic bars to clangorous metal
import type { RackSettings } from './settings';

const TAU = Math.PI * 2;
const MODES = 12;

/** Cheap tanh, exact enough here and never past ±1. */
export function soft(x: number): number {
  if (x > 3) return 1;
  if (x < -3) return -1;
  const s = x * x;
  return (x * (27 + s)) / (27 + 9 * s);
}

/** Small fast noise, seeded, so a render is the same every time. */
export class Noise {
  private s: number;
  constructor(seed: number) { this.s = (seed * 2654435761) >>> 0 || 1; }
  next(): number {
    let s = this.s;
    s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0;
    this.s = s;
    return s / 2147483648 - 1;
  }
}

/** Smooth random voltage, -1 to 1: glides to a new random value, never stepping. */
export class Wander {
  private from = 0; private to = 0; private at = 1; private rate = 0;
  constructor(private noise: Noise, private hz: number) {}
  /** Moves on by `dt` seconds. */
  step(dt: number): number {
    this.at += dt * this.rate;
    if (this.at >= 1 || this.rate === 0) {
      this.from = this.to; this.to = this.noise.next(); this.at = 0;
      this.rate = this.hz * (0.6 + 0.8 * Math.abs(this.noise.next()));
    }
    const u = this.at;
    return this.from + (this.to - this.from) * u * u * (3 - 2 * u);
  }
}

/** The step a saw or square would alias on, rounded off over a sample each side. */
function blep(t: number, dt: number): number {
  if (t < dt) { const u = t / dt; return u + u - u * u - 1; }
  if (t > 1 - dt) { const u = (t - 1) / dt; return u * u + u + u + 1; }
  return 0;
}

/** Samples between updates of the slow things: drift, filter coefficients, mode tuning. */
export const CONTROL = 16;

export class RackVoice {
  hz = 220; level = 0; bright = 0.5; pan = 0; open = false;
  /** Rough output level, for skipping silent voices. */
  energy = 0;
  /** Cents added to the pitch from outside: the drone's LFO. */
  bend = 0;
  /** Bells follow a moving pitch as they ring, not only when struck. */
  follow = false;
  private freq = 220;
  private noise: Noise;
  private wanderPitch: Wander; private wanderTone: Wander; private wanderPhase: Wander;
  private driftTone = 0; private driftFold = 0;
  // What moves in steps is glided every sample, or a pure low note would crackle.
  private vel = 0; private velNow = 0; private foldTo = 0; private foldNow = 0; private foldDrift = 0;
  private timbreNow = 0; private bodyNow = 0;
  private gate = 0; private env = 0; private pulse = 0;
  // Oscillators
  private p1 = 0; private p2 = 0; private p3 = 0; private inc = 0;
  // Filters
  private s1 = 0; private s2 = 0; private s3 = 0; private s4 = 0; private g = 0.1;
  private dcX = 0; private dcY = 0;
  // Strings: two delays, tuned a hair apart
  private lineA: Float32Array; private lineB: Float32Array; private mask: number; private w = 0;
  private lenA = 100; private lenB = 100; private lpA = 0; private lpB = 0; private loopLp = 0.5; private loopGain = 0.99;
  private burst = 0; private burstLen = 1; private exLp = 0; private exHard = 0.5; private pick = 0.2; private bow = 0; private bowLp = 0; private bowLp2 = 0;
  // Modes: rotating phasors, so each rings at exactly its own pitch and decay
  private re = new Float64Array(MODES); private im = new Float64Array(MODES);
  private cr = new Float64Array(MODES); private ci = new Float64Array(MODES);
  private kick = new Float64Array(MODES); private kickLeft = 0; private kickLen = 1;
  private count = 0; private tuned = 220;

  constructor(private sr: number, index: number) {
    this.noise = new Noise(index + 11);
    this.wanderPitch = new Wander(this.noise, 0.23);
    this.wanderTone = new Wander(this.noise, 0.13);
    this.wanderPhase = new Wander(this.noise, 0.31);
    let n = 1; while (n < sr / 24) n *= 2;
    this.lineA = new Float32Array(n); this.lineB = new Float32Array(n); this.mask = n - 1;
    this.p1 = this.noise.next() * 0.5 + 0.5; this.p3 = this.noise.next() * 0.5 + 0.5;
  }

  silence() {
    this.lineA.fill(0); this.lineB.fill(0); this.re.fill(0); this.im.fill(0);
    this.s1 = this.s2 = this.s3 = this.s4 = this.env = this.gate = this.pulse = this.burst = this.kickLeft = 0;
    this.dcX = this.dcY = this.lpA = this.lpB = this.bow = this.energy = 0; this.open = false;
  }

  strike(s: RackSettings) {
    if (this.energy < 1e-5) { this.timbreNow = s.timbre; this.bodyNow = s.body; }
    this.vel = this.level;
    this.energy = 1;
    const hard = Math.min(1, 0.25 + 0.5 * s.timbre + 0.4 * this.level * this.bright);
    if (s.model === 'string') {
      this.freq = this.hz;
      this.exHard = hard;
      this.pick = 0.08 + 0.34 * (1 - s.timbre);
      this.burstLen = this.burst = Math.max(16, Math.round(this.sr / Math.max(60, this.hz)));
    } else if (s.model === 'bell') {
      this.freq = this.hz;
      this.tuneModes(s, this.freq);
      // The mallet: a harder one touches for less time and wakes more of the high modes. It
      // never rests longer than half a cycle, or a high bell would be damped as it is hit.
      this.kickLen = this.kickLeft = Math.max(8, Math.round(this.sr * Math.min(0.5 / this.hz, 0.0035 - 0.003 * hard)));
      const roll = 0.5 + 0.42 * s.tone * (0.5 + 0.5 * this.bright) + 0.12 * hard;
      let sum = 0;
      for (let k = 0; k < MODES; k++) {
        const place = Math.abs(Math.sin((k + 1) * Math.PI * 0.23)) + 0.15;
        sum += this.kick[k] = this.cr[k] === 0 ? 0 : place * Math.pow(roll, k * 0.8);
      }
      for (let k = 0; k < MODES; k++) this.kick[k] *= this.vel / (sum * this.kickLen);
    } else {
      if (this.env < 0.02) this.freq = this.hz;
      this.pulse = Math.round(this.sr * (0.012 + 1.5 * s.attack * s.attack));
    }
  }

  private tuneModes(s: RackSettings, hz: number) {
    this.tuned = hz;
    // 0: a string's whole-number partials. 1: a struck plate's, spread and off the harmonics.
    const skew = Math.max(0, s.timbre) ** 1.5;
    const t60 = 0.5 + 9 * s.decay * s.decay;
    for (let k = 0; k < MODES; k++) {
      const n = k + 1;
      const plate = PLATE[k];
      const ratio = n * Math.sqrt(1 + 0.0006 * n * n) * (1 - skew) + plate * skew;
      const pair = 1 + (k & 1 ? 1 : -1) * 0.0008 * s.body;
      const f = hz * ratio * pair;
      if (f > this.sr * 0.42) { this.cr[k] = this.ci[k] = 0; continue; }
      // High modes die first, faster on a dark setting.
      const t = t60 / (1 + (0.08 + 0.55 * (1 - s.tone)) * k * (0.4 + f / 4000));
      const r = Math.exp(-6.91 / (Math.max(0.03, t) * this.sr));
      const w = (TAU * f) / this.sr;
      this.cr[k] = r * Math.cos(w); this.ci[k] = r * Math.sin(w);
    }
  }

  private control(s: RackSettings) {
    const dt = CONTROL / this.sr;
    const cents = this.wanderPitch.step(dt) * 10 * s.drift + this.bend;
    this.driftTone = this.wanderTone.step(dt) * s.drift;
    this.driftFold = this.wanderPhase.step(dt) * s.drift;
    // Pitch slides over about 12 ms; strings and bells are retuned only when struck.
    this.freq += (this.hz - this.freq) * (s.model === 'bell' && !this.follow ? 0 : 1 - Math.exp(-dt / 0.012));
    const f = this.freq * Math.pow(2, cents / 1200);
    this.inc = f / this.sr;
    if (s.model === 'bell' && this.follow && Math.abs(f / this.tuned - 1) > 0.0001) this.tuneModes(s, f);
    if (s.hold > 0 && this.open) this.vel += (this.level - this.vel) * 0.004;
    this.foldTo = 8 * s.timbre * (0.45 + 0.55 * this.bright);
    const lift = 0.35 + 0.65 * this.bright;

    if (s.model === 'ladder') {
      const top = 200 + 11000 * Math.pow(s.tone, 1.4) * lift * Math.pow(2, 0.9 * this.driftTone) + this.freq * 0.8;
      const cut = 50 + top * Math.pow(this.env, 1.5);
      this.g = Math.tan(Math.PI * Math.min(0.3, cut / (2 * this.sr)));
    } else if (s.model === 'fold') {
      const top = 500 + 15000 * Math.pow(s.tone, 1.3) * lift * Math.pow(2, 0.7 * this.driftTone) + this.freq;
      const cut = 25 + top * Math.pow(this.env, 1.25);
      this.g = Math.tan(Math.PI * Math.min(0.4, cut / this.sr));
    } else if (s.model === 'string') {
      const cut = 500 + 9000 * s.tone * lift + 2 * this.freq;
      const a = 1 - Math.exp((-TAU * Math.min(cut, this.sr * 0.4)) / this.sr);
      this.loopLp = a;
      // The loop filter delays the string too; taking that off the line keeps it in tune.
      const w = TAU * this.inc, b = 1 - a;
      const lag = Math.atan2(b * Math.sin(w), 1 - b * Math.cos(w)) / w;
      const loss = a / Math.sqrt(1 - 2 * b * Math.cos(w) + b * b);
      const t60 = (0.35 + 9 * s.decay * s.decay) * Math.min(1.6, Math.pow(220 / this.freq, 0.35));
      this.loopGain = Math.min(0.9999, Math.pow(10, -3 / (t60 * this.freq)) / loss);
      const spread = 1 + 0.0011 * s.body;
      this.lenA = Math.min(this.mask - 4, 1 / this.inc * spread - lag);
      this.lenB = Math.min(this.mask - 4, 1 / this.inc / spread - lag);
    }
  }

  /** Adds this voice's next `n` samples to `out`. */
  render(out: Float32Array, n: number, s: RackSettings) {
    if (this.energy < 1e-5 && !(s.hold > 0 && this.open)) { this.velNow = 0; return; }
    let peak = 0;
    for (let i = 0; i < n; i++) {
      if (this.count-- <= 0) { this.control(s); this.count = CONTROL - 1; }
      let y: number;
      switch (s.model) {
        case 'fold': y = this.fold(s); break;
        case 'ladder': y = this.ladder(s); break;
        case 'string': y = this.string(s); break;
        default: y = this.bell(s);
      }
      out[i] += y;
      const a = y < 0 ? -y : y; if (a > peak) peak = a;
    }
    this.energy = Math.max(peak, this.energy * 0.9);
  }

  private envelope(s: RackSettings) {
    let target = this.open ? s.hold : 0;
    if (this.pulse > 0) { this.pulse--; target = 1; }
    if (target > this.env) this.env += (target - this.env) / (this.sr * (0.0022 + 0.5 * s.attack * s.attack));
    else {
      // A vactrol: quick at first, slower and slower as it closes.
      const t = (0.03 + 1.1 * s.decay * s.decay) * (0.35 + 1.9 * (1 - this.env) * (1 - this.env));
      this.env += (target - this.env) / (this.sr * t);
    }
  }

  private fold(s: RackSettings): number {
    this.envelope(s);
    const e = this.env;
    this.velNow += (this.vel - this.velNow) * 0.004;
    this.foldNow += (this.foldTo - this.foldNow) * 0.001;
    const timbre = this.timbreNow += (s.timbre - this.timbreNow) * 0.001, body = this.bodyNow += (s.body - this.bodyNow) * 0.001;
    this.foldDrift += (this.driftFold - this.foldDrift) * 0.001;
    this.p1 += this.inc; if (this.p1 >= 1) this.p1 -= 1;
    this.p2 += this.inc * 1.5; if (this.p2 >= 1) this.p2 -= 1;
    this.p3 += this.inc * 0.5; if (this.p3 >= 1) this.p3 -= 1;
    const fm = Math.sin(TAU * this.p2) * (0.05 + 0.55 * timbre * timbre) * e;
    const carrier = Math.sin(TAU * this.p1 + fm);
    // Folding sin through sin: every fold adds odd harmonics, the bias even ones, and none
    // reach far enough up to alias.
    const high = Math.min(1, 900 / (this.freq + 300) + 0.25);
    const amount = 0.9 + (this.foldNow * (0.35 + 0.65 * e) + 0.7 * this.foldDrift * timbre) * high;
    const x = Math.sin(amount * carrier + 0.45 * timbre + 0.25 * this.foldDrift) * 0.8 + Math.sin(TAU * this.p3) * 0.55 * body;
    // The gate's filter: two poles with no resonance.
    const k = this.g / (1 + this.g);
    let v = (x - this.s1) * k; const a = v + this.s1; this.s1 = a + v;
    v = (a - this.s2) * k; const b = v + this.s2; this.s2 = b + v;
    const y = b - this.dcX + 0.9985 * this.dcY; this.dcX = b; this.dcY = y;
    return y * e * this.velNow * 0.75;
  }

  private ladder(s: RackSettings): number {
    this.envelope(s);
    this.velNow += (this.vel - this.velNow) * 0.004;
    const det = 1.0032 + 0.002 * this.driftFold, dt = this.inc * 0.5 / Math.sqrt(det);
    const res = 0.25 + 3.4 * s.timbre * s.timbre, drive = 0.8 + 1.4 * s.timbre;
    let y = 0;
    for (let k = 0; k < 2; k++) { // twice the sample rate, for the saws and the saturation
      this.p1 += dt; if (this.p1 >= 1) this.p1 -= 1;
      this.p2 += dt * det; if (this.p2 >= 1) this.p2 -= 1;
      this.p3 += dt * 0.5; if (this.p3 >= 1) this.p3 -= 1;
      const saws = 2 * this.p1 - 1 - blep(this.p1, dt) + 2 * this.p2 - 1 - blep(this.p2, dt * det);
      const sub = (this.p3 < 0.5 ? 1 : -1) + blep(this.p3, dt / 2) - blep((this.p3 + 0.5) % 1, dt / 2);
      const x = (saws * 0.42 + sub * 0.4 * s.body) * drive;
      // Four one-pole stages in a zero-delay loop, the feedback solved first and saturated.
      const g = this.g, h = g / (1 + g), G = h * h * h * h, d = 1 / (1 + g);
      const S = d * (this.s4 + h * (this.s3 + h * (this.s2 + h * this.s1)));
      const u = soft((x * (1 + 0.45 * res) - res * S) / (1 + res * G));
      let v = (u - this.s1) * h; const a = v + this.s1; this.s1 = a + v;
      v = (a - this.s2) * h; const b = v + this.s2; this.s2 = b + v;
      v = (b - this.s3) * h; const c = v + this.s3; this.s3 = c + v;
      v = (c - this.s4) * h; const e = v + this.s4; this.s4 = e + v;
      y += e * 0.5;
    }
    return y * Math.sqrt(this.env) * this.velNow * 0.8;
  }

  private read(line: Float32Array, len: number): number {
    // Four-point interpolation: a straight line between samples would dull the string.
    const at = this.w - len, i = Math.floor(at), f = at - i, m = this.mask;
    const a = line[(i - 1) & m], b = line[i & m], c = line[(i + 1) & m], d = line[(i + 2) & m];
    const c1 = c - a / 3 - b / 2 - d / 6, c2 = (a + c) / 2 - b, c3 = (d - a) / 6 + (b - c) / 2;
    return ((c3 * f + c2) * f + c1) * f + b;
  }

  private string(s: RackSettings): number {
    let ex = 0;
    if (this.burst > 0) {
      const u = 1 - this.burst-- / this.burstLen;
      this.exLp += (this.noise.next() - this.exLp) * (0.08 + 0.85 * this.exHard * this.exHard);
      ex = this.exLp * (0.7 + 0.3 * Math.cos(TAU * u)) * this.vel * (1.5 - 0.7 * this.exHard) * Math.max(0, 1 - 2 * s.attack);
    }
    const bow = this.open ? s.hold : 0;
    this.bow += (bow - this.bow) / (this.sr * (0.08 + 0.8 * s.attack));
    this.velNow += (this.vel - this.velNow) * 0.001;
    if (this.bow > 1e-4) {
      this.bowLp += (this.noise.next() - this.bowLp) * 0.05;
      this.bowLp2 += (this.bowLp - this.bowLp2) * 0.12;
      ex += this.bowLp2 * this.bow * this.velNow * 0.3;
    }
    const a = this.read(this.lineA, this.lenA), b = this.read(this.lineB, this.lenB);
    this.lpA += (a - this.lpA) * this.loopLp;
    this.lpB += (b - this.lpB) * this.loopLp;
    const i = this.w & this.mask;
    this.lineA[i] = ex + this.lpA * this.loopGain;
    this.lineB[i] = ex + this.lpB * this.loopGain;
    // Where the string is picked: the partials with a node there go missing.
    const p = Math.floor(this.lenA * this.pick) + 1;
    const x = (a + b) * 0.5 - 0.7 * this.lineA[(i - p) & this.mask];
    this.w = (this.w + 1) & this.mask;
    const y = x - this.dcX + 0.997 * this.dcY; this.dcX = x; this.dcY = y;
    return y * 0.9;
  }

  private bell(s: RackSettings): number {
    let hit = 0;
    if (this.kickLeft > 0) { hit = 1 - Math.cos((TAU * this.kickLeft) / this.kickLen); this.kickLeft--; }
    let breath = 0;
    if (s.hold > 0) {
      this.bow += ((this.open ? s.hold : 0) - this.bow) / (this.sr * (0.1 + 0.9 * s.attack));
      this.velNow += (this.vel - this.velNow) * 0.001;
      breath = this.noise.next() * this.bow * this.velNow * 0.004;
    }
    let y = 0;
    for (let k = 0; k < MODES; k++) {
      const r = this.re[k], m = this.im[k], c = this.cr[k], d = this.ci[k];
      y += this.im[k] = r * d + m * c;
      this.re[k] = r * c - m * d + hit * this.kick[k] + breath;
    }
    return y * 1.5;
  }
}

/** Partials of a struck free plate, as ratios of the lowest: no two in a simple proportion. */
const PLATE = [1, 1.58, 2.24, 2.92, 3.46, 4.12, 5.08, 5.93, 6.71, 7.9, 9.07, 10.4];
