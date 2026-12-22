// Headroom and loudness (PLAN 6, research S4).
//
// - Each scanner voice is weighted by the inverse of the ISO 226:2003 equal-loudness
//   contour at 60 phon, so a low voice is not quieter to the ear than a mid one.
// - The scanner bus is divided by the square root of the voices sounding instead of a
//   fixed 2.5/16, so one voice and sixteen are about as loud as each other.
// - Every bus has a budget, the drone's LFO depth is in its target's units, and the
//   output goes through a real limiter (ratio 20, no knee, 1 ms attack) and a soft clip
//   whose curve can never pass the ceiling.
//
// Pure functions plus one graph builder, so scripts/headroom-check.mjs can run the same
// code in an OfflineAudioContext.

// ISO 226:2003, table 1: frequencies, exponent of loudness perception, magnitude of the
// linear transfer function normalised at 1 kHz, and threshold of hearing.
const ISO_F = [20, 25, 31.5, 40, 50, 63, 80, 100, 125, 160, 200, 250, 315, 400, 500, 630, 800, 1000, 1250, 1600, 2000, 2500, 3150, 4000, 5000, 6300, 8000, 10000, 12500];
const ISO_AF = [0.532, 0.506, 0.480, 0.455, 0.432, 0.409, 0.387, 0.367, 0.349, 0.330, 0.315, 0.301, 0.288, 0.276, 0.267, 0.259, 0.253, 0.250, 0.246, 0.244, 0.243, 0.243, 0.243, 0.242, 0.242, 0.245, 0.254, 0.271, 0.301];
const ISO_LU = [-31.6, -27.2, -23.0, -19.1, -15.9, -13.0, -10.3, -8.1, -6.2, -4.5, -3.1, -2.0, -1.1, -0.4, 0.0, 0.3, 0.5, 0.0, -2.7, -4.1, -1.0, 1.7, 2.5, 1.2, -2.1, -7.1, -11.2, -10.7, -3.1];
const ISO_TF = [78.5, 68.7, 59.5, 51.1, 44.0, 37.5, 31.5, 26.5, 22.1, 17.9, 14.4, 11.4, 8.6, 6.2, 4.4, 3.0, 2.2, 2.4, 3.5, 1.7, -1.3, -4.2, -6.0, -5.4, -1.5, 6.0, 12.6, 13.9, 12.3];

/** Sound pressure level (dB) of a tone at table row k that sounds as loud as `phon`. */
function isoSpl(k: number, phon: number): number {
  const af = ISO_AF[k], lu = ISO_LU[k], tf = ISO_TF[k];
  const a = 4.47e-3 * (Math.pow(10, 0.025 * phon) - 1.15) + Math.pow(0.4 * Math.pow(10, (tf + lu) / 10 - 9), af);
  return (10 / af) * Math.log10(a) - lu + 94;
}

/** Loudness level (phon) of a tone of `spl` dB at table row k: the inverse of isoSpl. */
function isoPhon(k: number, spl: number): number {
  let lo = 0, hi = 120;
  for (let n = 0; n < 40; n++) { const m = (lo + hi) / 2; if (isoSpl(k, m) < spl) lo = m; else hi = m; }
  return (lo + hi) / 2;
}

const CONTOUR_60 = ISO_F.map((_, k) => isoSpl(k, 60) - 60);

/** Interpolate a per-row table at `freq` in log frequency, held flat past the ends. */
function interp(table: number[], freq: number): number {
  if (!(freq > ISO_F[0])) return table[0];
  if (freq >= ISO_F[ISO_F.length - 1]) return table[table.length - 1];
  let k = 0; while (ISO_F[k + 1] < freq) k++;
  const u = Math.log(freq / ISO_F[k]) / Math.log(ISO_F[k + 1] / ISO_F[k]);
  return table[k] + (table[k + 1] - table[k]) * u;
}

/** How many dB more a tone at `freq` needs than 1 kHz to sound as loud, at 60 phon. */
export function contourDb(freq: number): number { return interp(CONTOUR_60, freq); }

/** Loudness level in phon of a tone of `spl` dB SPL at `freq` (for the checks). */
export function phonAt(freq: number, spl: number): number {
  return interp(ISO_F.map((_, k) => isoPhon(k, spl)), freq);
}

export const MAX_BOOST_DB = 12;
/** The contour's depth unless a patch says otherwise: 110 Hz is lifted the full 12 dB. */
export const LOUDNESS_CONTOUR_DEFAULT = 0.7;
export const MAX_CUT_DB = 6;

/**
 * Gain for a voice at `freq`: `amount` of the inverse contour (0 = flat, 1 = all of it),
 * held to +12 dB (phone speakers play little under 100 Hz) and -6 dB.
 */
export function loudnessWeight(freq: number, amount: number): number {
  const db = Math.max(-MAX_CUT_DB, Math.min(MAX_BOOST_DB, contourDb(freq) * amount));
  return Math.pow(10, db / 20);
}

/**
 * The power mean of the weights over every voice's pitch. Each voice is divided by it, so
 * the contour shifts the balance from high to low without making a full picture louder;
 * a lone low voice is still lifted against a lone high one.
 */
export function contourNorm(freqs: number[], amount: number): number {
  if (!freqs.length) return 1;
  let s = 0; for (const f of freqs) { const w = loudnessWeight(f, amount); s += w * w; }
  return Math.sqrt(s / freqs.length);
}

/** The level the old scan loop gave each voice whatever else was sounding. */
export const OLD_VOICE_LEVEL = 2.5 / 16;
/**
 * The scanner's level for one voice sounding alone. With 1/sqrt(n) for n voices, a full
 * image of 16 voices sits where the old law put it (0.6 / 4 = 0.15 against 0.156) and a
 * lone voice 12 dB over it. The old law never clipped in the app (its compressor held
 * it), so the full picture keeps its level and the limiter takes the rare peaks.
 */
export const SCANNER_LEVEL = 0.6;

/** The scanner bus gain for `sounding` voices: SCANNER_LEVEL / sqrt(n). */
export function voiceCountGain(sounding: number, autoLevel: boolean, voices = 16): number {
  if (!autoLevel) return OLD_VOICE_LEVEL * (voices / 16);
  return SCANNER_LEVEL / Math.sqrt(Math.max(1, sounding));
}

/**
 * Fixed trims per bus, before the master volume. At the default master volume (50 %) the
 * drone and the sequencer at their own sliders' maximum stay under full scale together;
 * past that the limiter takes the peaks. The scanner's level is held by SCANNER_LEVEL and
 * voiceCountGain.
 */
export const BUS_BUDGET = {
  // After the drone's saturation (PLAN 5): at their own settings the drone presets and
  // patches average the loudness of the scanner patches, and none peaks over 0.71 with
  // Drone Gain at 100 %. It was 0.35 when the shaper put out a full-scale square.
  drone: 0.65,
  // Four sequencer voices of up to 0.8 each, one of them square: 0.35 keeps all four
  // at full step volume under full scale (they peaked at 3.06 through the old 1.2).
  sequencer: 0.35,
};

export type LfoTarget = 'cutoff' | 'pan' | 'volume' | 'spread' | 'resonance';

/** The LFO depth's range and units for each target. */
export const LFO_RANGES: Record<LfoTarget, { max: number; step: number; format: (v: number) => string }> = {
  cutoff: { max: 2000, step: 10, format: v => `±${Math.round(v)} Hz` },
  pan: { max: 1, step: 0.01, format: v => `±${Math.round(v * 100)}%` },
  volume: { max: 1, step: 0.01, format: v => `${Math.round(v * 100)}%` },
  spread: { max: 100, step: 1, format: v => `±${Math.round(v)} ct` },
  resonance: { max: 10, step: 0.1, format: v => `±${v.toFixed(1)} Q` },
};

/** The LFO depth to apply: the slider's value held to its target's range. */
export function lfoDepth(target: LfoTarget, amount: number): number {
  const r = LFO_RANGES[target] ?? LFO_RANGES.cutoff;
  return Math.max(0, Math.min(r.max, amount || 0));
}

/**
 * A volume LFO as tremolo on a bus gain: the gain's own value and the LFO's depth, so the
 * gain swings between level × (1 − depth) and level and never above it or below zero.
 */
export function tremolo(level: number, depth: number): { base: number; swing: number } {
  const d = Math.max(0, Math.min(1, depth));
  return { base: level * (1 - d / 2), swing: level * d / 2 };
}

export const CEILING_DB_DEFAULT = -1;
export const CEILING_RANGE = { min: -6, max: -0.3 };
const LIMIT_HEADROOM_DB = 2; // the compressor's threshold under the ceiling
const CLIP_INPUT_RANGE = 4;  // the soft clip curve covers ±4 × full scale

/** A soft clip: straight to `knee`, then tanh up to `ceiling`, which it never passes. */
export function softClipCurve(ceiling: number, n = 4096): Float32Array<ArrayBuffer> {
  const knee = ceiling * 0.8, room = ceiling - knee;
  const curve = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1) * 2 - 1) * CLIP_INPUT_RANGE;
    const a = Math.abs(x);
    const y = a <= knee ? a : knee + room * Math.tanh((a - knee) / room);
    curve[i] = Math.sign(x) * Math.min(y, ceiling);
  }
  return curve;
}

/**
 * The Web Audio compressor adds makeup gain of (1 / its gain at full scale) ^ 0.6. This is
 * that gain in dB for a threshold and ratio with no knee, so the stage can take it back.
 */
export function compressorMakeupDb(thresholdDb: number, ratio: number): number {
  const fullRangeDb = thresholdDb + (0 - thresholdDb) / ratio; // output for 0 dBFS in
  return -0.6 * fullRangeDb;
}

export type OutputStage = {
  input: GainNode; output: AudioNode; limiter: DynamicsCompressorNode;
  setCeiling: (db: number) => void;
  /** dB of gain the limiter is taking away right now (≥ 0). */
  reduction: () => number;
};

/**
 * input → compressor as a limiter (threshold 2 dB under the ceiling, ratio 20, knee 0,
 * attack 1 ms) → its makeup gain taken back → soft clip to the ceiling → output.
 */
export function buildOutputStage(ctx: BaseAudioContext, ceilingDb = CEILING_DB_DEFAULT): OutputStage {
  const input = ctx.createGain();
  const limiter = ctx.createDynamicsCompressor();
  limiter.knee.value = 0;
  limiter.ratio.value = 20;
  limiter.attack.value = 0.001;
  limiter.release.value = 0.12;
  const unMakeup = ctx.createGain();
  const toCurve = ctx.createGain();
  toCurve.gain.value = 1 / CLIP_INPUT_RANGE;
  const clip = ctx.createWaveShaper();
  clip.oversample = 'none'; // oversampling's filters could ring past the ceiling
  input.connect(limiter); limiter.connect(unMakeup); unMakeup.connect(toCurve); toCurve.connect(clip);
  const setCeiling = (db: number) => {
    const c = Math.max(CEILING_RANGE.min, Math.min(CEILING_RANGE.max, db));
    const th = c - LIMIT_HEADROOM_DB;
    limiter.threshold.value = th;
    unMakeup.gain.value = Math.pow(10, -compressorMakeupDb(th, 20) / 20);
    clip.curve = softClipCurve(Math.pow(10, c / 20));
  };
  setCeiling(ceilingDb);
  return { input, output: clip, limiter, setCeiling, reduction: () => Math.max(0, -limiter.reduction) };
}
