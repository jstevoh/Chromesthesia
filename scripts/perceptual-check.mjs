// Sound check for perceptual pitch and colour (PLAN 16 and 17, research S1 and S2).
// Bundles src/lib/perceptual.ts (the code the scan loop runs), loads it in headless
// Chromium and measures, for the old mapping ('linear' + 'hsl') and the new one
// ('octaves' + 'oklab'):
//   1. the gaps between the sixteen voices' resting pitches, rendered through an
//      OfflineAudioContext and read back by FFT;
//   2. pitch jitter on a noisy grey webcam frame (128 +/- 2 per channel);
//   3. the largest pitch step on a saturated hue sweep through red;
//   4. how bright pure blue and pure green read;
//   5. that every patch's scale exists, and that evolution keeps a patch's spread.
//   node scripts/perceptual-check.mjs
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const esbuild = require('esbuild');

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const bundle = esbuild.buildSync({
  entryPoints: [path.join(root, 'src/lib/perceptual.ts')], bundle: true, write: false,
  format: 'iife', globalName: 'P', target: 'es2020',
}).outputFiles[0].text;

const b = await chromium.launch();
const pg = await b.newPage();
await pg.setContent('<!doctype html><title>check</title>');
await pg.addScriptTag({ content: bundle });

const res = await pg.evaluate(async () => {
  const P = window.P;
  const N = 16, BASE = 110, RANGE = 880; // the app's defaults
  const SR = 48000, LEN = 1 << 16;

  function fftMag(x) {
    const n = x.length, re = Float64Array.from(x), im = new Float64Array(n);
    for (let i = 1, j = 0; i < n; i++) {
      let bit = n >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit;
      if (i < j) { [re[i], re[j]] = [re[j], re[i]]; }
    }
    for (let len = 2; len <= n; len <<= 1) {
      const a = -2 * Math.PI / len;
      for (let i = 0; i < n; i += len) for (let k = 0; k < len / 2; k++) {
        const c = Math.cos(a * k), s = Math.sin(a * k);
        const ur = re[i + k], ui = im[i + k];
        const vr = re[i + k + len / 2] * c - im[i + k + len / 2] * s;
        const vi = re[i + k + len / 2] * s + im[i + k + len / 2] * c;
        re[i + k] = ur + vr; im[i + k] = ui + vi; re[i + k + len / 2] = ur - vr; im[i + k + len / 2] = ui - vi;
      }
    }
    const m = new Float64Array(n / 2); for (let i = 0; i < n / 2; i++) m[i] = Math.hypot(re[i], im[i]); return m;
  }
  // Render one sine through Web Audio and find its frequency (Hann window, parabolic peak).
  async function renderedFreq(f) {
    const ctx = new OfflineAudioContext(1, LEN, SR);
    const o = ctx.createOscillator(); o.frequency.value = f; o.connect(ctx.destination); o.start();
    const buf = await ctx.startRendering();
    const x = buf.getChannelData(0).map((v, i) => v * (0.5 - 0.5 * Math.cos(2 * Math.PI * i / (LEN - 1))));
    const m = fftMag(x); let k = 1; for (let i = 2; i < m.length - 1; i++) if (m[i] > m[k]) k = i;
    const [a, bb, c] = [Math.log(m[k - 1]), Math.log(m[k]), Math.log(m[k + 1])];
    return (k + 0.5 * (a - c) / (a - 2 * bb + c)) * SR / LEN;
  }
  const cents = (f1, f2) => 1200 * Math.log2(f1 / f2);
  const out = {};

  // 1. A left-to-right grey ramp: greys have no hue, so each voice rests at its own pitch.
  for (const [label, mode] of [['before', 'linear'], ['after', 'octaves']]) {
    const freqs = [];
    for (let i = 0; i < N; i++) {
      const v = Math.round(255 * i / (N - 1));
      const t = P.readColour(v, v, v, mode === 'linear' ? 'hsl' : 'oklab', null);
      const { freq } = P.voiceFrequency({ mode, i, n: N, baseFreq: BASE, freqRange: RANGE, freqMod: 200, pitchModSemis: 12,
        trait: t.hue, traitIsHue: true, hasHue: t.hasHue, rootPc: 0, prevOffset: null });
      freqs.push(await renderedFreq(freq));
    }
    const gaps = []; for (let i = 0; i < N - 1; i++) gaps.push(cents(freqs[i], freqs[i + 1]));
    out[`gaps_${label}`] = { min: Math.min(...gaps), max: Math.max(...gaps), lowest: gaps[N - 2], highest: gaps[0] };
  }
  out.setSpacingCents = 100 * P.voiceSpacingSemis(N, BASE, RANGE);

  // 2. Noisy grey frame: 120 frames of 128 +/- 2 per channel, voice 8.
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (const [label, mode, colour] of [['before', 'linear', 'hsl'], ['after', 'octaves', 'oklab']]) {
    let hue = null, off = null; const fs_ = [];
    for (let f = 0; f < 120; f++) {
      const px = [0, 1, 2].map(() => 128 + Math.round((rnd() * 2 - 1) * 2));
      const t = P.readColour(px[0], px[1], px[2], colour, hue); hue = t.hasHue ? t.hue : null;
      const r = P.voiceFrequency({ mode, i: 8, n: N, baseFreq: BASE, freqRange: RANGE, freqMod: 200, pitchModSemis: 12,
        trait: t.hue, traitIsHue: true, hasHue: t.hasHue, rootPc: 0, prevOffset: off });
      off = r.offset; fs_.push(r.freq);
    }
    const c = fs_.map(f => cents(f, fs_[0])); const mean = c.reduce((a, v) => a + v, 0) / c.length;
    out[`greyJitterCents_${label}`] = Math.sqrt(c.reduce((a, v) => a + (v - mean) ** 2, 0) / c.length);
  }

  // 3. A saturated hue sweep through red (hue 0.8 -> 1.0 = 0.0 -> 0.2), 200 frames.
  const hsv = (h) => { const k = n => (n + h * 6) % 6; const f = n => 255 * (1 - Math.max(0, Math.min(k(n), 4 - k(n), 1))); return [f(5), f(3), f(1)]; };
  for (const [label, mode, colour] of [['before', 'linear', 'hsl'], ['after', 'octaves', 'oklab']]) {
    let hue = null, off = null, prev = null, maxStep = 0;
    for (let s = 0; s <= 200; s++) {
      const [r, g, bl] = hsv((0.8 + 0.4 * s / 200) % 1).map(Math.round);
      const t = P.readColour(r, g, bl, colour, hue); hue = t.hasHue ? t.hue : null;
      const v = P.voiceFrequency({ mode, i: 8, n: N, baseFreq: BASE, freqRange: RANGE, freqMod: 200, pitchModSemis: 12,
        trait: t.hue, traitIsHue: true, hasHue: t.hasHue, rootPc: 0, prevOffset: off });
      off = v.offset; if (prev) maxStep = Math.max(maxStep, Math.abs(cents(v.freq, prev)) / 100); prev = v.freq;
    }
    out[`redSweepMaxStepSemis_${label}`] = maxStep;
  }

  // 4. Pure blue and pure green.
  for (const [label, colour] of [['before', 'hsl'], ['after', 'oklab']]) {
    out[`blueBrightness_${label}`] = P.readColour(0, 0, 255, colour, null).brightness;
    out[`greenBrightness_${label}`] = P.readColour(0, 255, 0, colour, null).brightness;
  }

  // 5. Evolution on the default spread, 20 ticks at full mutation.
  let base = BASE, range = RANGE;
  for (let k = 0; k < 20; k++) { base = P.evolveBaseFreq(base, rnd(), 1); range = P.evolveFreqRange(range, rnd(), 1); }
  out.evolvedBase = base; out.evolvedRange = range;
  out.scales = Object.keys(P.SCALES);
  return out;
});
await b.close();

const app = fs.readFileSync(path.join(root, 'src/App.tsx'), 'utf8');
const asked = [...new Set([...app.matchAll(/scaleName: '([^']+)'/g)].map(m => m[1]))];
res.missingScales = asked.filter(s => !res.scales.includes(s));
delete res.scales;
console.log(JSON.stringify(res, (k, v) => typeof v === 'number' ? Math.round(v * 1000) / 1000 : v, 2));

const fails = [];
const spacing = res.setSpacingCents;
if (Math.abs(res.gaps_after.min - spacing) > 5 || Math.abs(res.gaps_after.max - spacing) > 5)
  fails.push(`voice gaps ${res.gaps_after.min.toFixed(1)}..${res.gaps_after.max.toFixed(1)} cents, set spacing ${spacing.toFixed(1)} (+/-5)`);
if (res.greyJitterCents_after > 1) fails.push(`grey jitter ${res.greyJitterCents_after.toFixed(2)} cents (want under 1)`);
if (res.redSweepMaxStepSemis_after > 1) fails.push(`hue sweep through red steps ${res.redSweepMaxStepSemis_after.toFixed(2)} semitones (want at most 1)`);
if (!(res.greenBrightness_after > 5 * res.blueBrightness_after)) fails.push('green does not read brighter than blue');
if (res.missingScales.length) fails.push(`patches ask for missing scales: ${res.missingScales.join(', ')}`);
if (Math.abs(Math.log2(res.evolvedRange / 880)) > 0.5 || res.evolvedBase < 55) fails.push(`evolution moved the spread to ${res.evolvedBase} + ${res.evolvedRange} Hz`);
if (fails.length) { console.error('FAIL\n' + fails.join('\n')); process.exit(1); }
console.log('PASS');
