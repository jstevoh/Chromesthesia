// Sound check for headroom and loudness (PLAN 6, research S4).
// Bundles src/audio/headroom.ts (the code the app runs), loads it in headless Chromium and
// renders through OfflineAudioContext, old law and limiter against new:
//   1. K-weighted loudness (BS.1770) of one scanner voice against sixteen;
//   2. how loud, in phon (ISO 226), a lone 55 Hz and 110 Hz voice are next to 1 kHz;
//   3. the limiter: peaks and samples over full scale for a sine at 2x and 3x full scale
//      and a hard-edged burst, and the gain it gives a quiet -12 dBFS sine;
//   4. the drone LFO on Volume at the slider's maximum: the gain's range;
//   5. the sequencer bus with all four voices at full step volume: peak.
//   node scripts/headroom-check.mjs
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const esbuild = require('esbuild');

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const bundle = esbuild.buildSync({
  entryPoints: [path.join(root, 'src/audio/headroom.ts')], bundle: true, write: false,
  format: 'iife', globalName: 'H', target: 'es2020',
}).outputFiles[0].text;

const b = await chromium.launch();
const pg = await b.newPage();
await pg.setContent('<!doctype html><title>check</title>');
await pg.addScriptTag({ content: bundle });

const res = await pg.evaluate(async () => {
  const H = window.H;
  const SR = 48000;
  const db = (x) => 20 * Math.log10(x);
  // BS.1770 K-weighting at 48 kHz, then mean square, as LUFS (mono).
  function lufs(x) {
    const st = [[[1.53512485958697, -2.69169618940638, 1.19839281085285], [-1.69065929318241, 0.73248077421585]],
      [[1, -2, 1], [-1.99004745483398, 0.99007225036621]]];
    let y = Float64Array.from(x);
    for (const [[b0, b1, b2], [a1, a2]] of st) {
      const o = new Float64Array(y.length); let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
      for (let i = 0; i < y.length; i++) { const v = b0 * y[i] + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2; x2 = x1; x1 = y[i]; y2 = y1; y1 = v; o[i] = v; }
      y = o;
    }
    let s = 0; const skip = SR / 2; for (let i = skip; i < y.length; i++) s += y[i] * y[i];
    return -0.691 + 10 * Math.log10(s / (y.length - skip));
  }
  const rms = (x) => { let s = 0; for (const v of x) s += v * v; return Math.sqrt(s / x.length); };
  const peak = (x) => { let m = 0; for (const v of x) m = Math.max(m, Math.abs(v)); return m; };
  const overs = (x, lim = 1) => { let n = 0; for (const v of x) if (Math.abs(v) > lim) n++; return n; };

  // Scanner voices: sines of amplitude trait 0.7 x ampMod 0.8 x weight x bus level.
  const sixteen = Array.from({ length: 16 }, (_, i) => 110 * Math.pow(990 / 110, i / 15));
  // Every voice's weight is divided by the power mean over all sixteen voices' pitches.
  async function scanner(freqs, law, contour = H.LOUDNESS_CONTOUR_DEFAULT) {
    const norm = H.contourNorm(sixteen, contour);
    const ctx = new OfflineAudioContext(1, SR * 3, SR);
    const bus = ctx.createGain();
    bus.gain.value = law === 'old' ? H.OLD_VOICE_LEVEL : H.voiceCountGain(freqs.length, true);
    bus.connect(ctx.destination);
    freqs.forEach((f, i) => {
      const o = ctx.createOscillator(); o.frequency.value = f;
      const g = ctx.createGain(); g.gain.value = 0.7 * 0.8 * (law === 'old' ? 1 : H.loudnessWeight(f, contour) / norm);
      o.connect(g); g.connect(bus); o.start(i * 0.0137); // staggered, so phases differ
    });
    return (await ctx.startRendering()).getChannelData(0);
  }
  const out = {};
  // Auto Level on its own (contour flat), and with the default contour, which lifts the
  // chord's low voices and so reads louder on K-weighting (which barely cuts the bass).
  for (const [law, contour] of [['old', 0], ['new', 0], ['newContour', H.LOUDNESS_CONTOUR_DEFAULT]]) {
    const one = await scanner([330], law === 'old' ? 'old' : 'new', contour), all = await scanner(sixteen, law === 'old' ? 'old' : 'new', contour);
    out[`voices_${law}`] = { oneLUFS: lufs(one), sixteenLUFS: lufs(all), diffLU: lufs(all) - lufs(one), sixteenPeak: peak(all) };
  }

  // 2. Loudness level of a lone voice: the 1 kHz voice on the old law is put at 60 dB SPL.
  const ref1k = rms(await scanner([1000], 'old'));
  for (const law of ['old', 'new']) {
    const r = {};
    for (const f of [55, 110, 1000]) r[f] = H.phonAt(f, 60 + db(rms(await scanner([f], law)) / ref1k));
    out[`phon_${law}`] = { ...r, gap55: r[1000] - r[55], gap110: r[1000] - r[110] };
  }

  // 3. The limiter. Old: the app's compressor (-6 dB, knee 6, ratio 8, attack 10 ms).
  async function limit(kind, make) {
    const ctx = new OfflineAudioContext(1, SR * 2, SR);
    let input, output;
    if (kind === 'old') {
      const c = ctx.createDynamicsCompressor();
      c.threshold.value = -6; c.knee.value = 6; c.ratio.value = 8; c.attack.value = 0.01; c.release.value = 0.15;
      input = output = c;
    } else { const st = H.buildOutputStage(ctx); input = st.input; output = st.output; }
    output.connect(ctx.destination);
    make(ctx, input);
    const x = (await ctx.startRendering()).getChannelData(0);
    return { peak: peak(x), oversPerSecond: overs(x) / 2, peakDb: db(peak(x)) };
  }
  const sine = (amp, f = 220) => (ctx, dst) => { const o = ctx.createOscillator(); o.frequency.value = f; const g = ctx.createGain(); g.gain.value = amp; o.connect(g); g.connect(dst); o.start(); };
  const burst = (ctx, dst) => { // silence, then a square-edged 2x full scale noise burst every 250 ms
    const buf = ctx.createBuffer(1, SR * 2, SR), d = buf.getChannelData(0); let s = 7;
    for (let i = 0; i < d.length; i++) { s = (s * 16807) % 2147483647; d[i] = (i % (SR / 4)) < SR / 20 ? 2 * (s / 2147483647 * 2 - 1) : 0; }
    const src = ctx.createBufferSource(); src.buffer = buf; src.connect(dst); src.start();
  };
  for (const kind of ['old', 'new']) {
    out[`limiter_${kind}`] = { x2: await limit(kind, sine(2)), x3: await limit(kind, sine(3)), burst: await limit(kind, burst) };
    const q = await limit(kind, sine(Math.pow(10, -12 / 20), 1000));
    out[`limiter_${kind}`].quietGainDb = q.peakDb + 12;
  }

  // 4. Drone LFO on Volume at the slider's maximum, on a voice of volume 0.4.
  async function lfoRange(kind) {
    const ctx = new OfflineAudioContext(1, SR * 2, SR);
    const dc = ctx.createConstantSource(); const g = ctx.createGain();
    const lfo = ctx.createOscillator(); lfo.frequency.value = 2; const lg = ctx.createGain();
    if (kind === 'old') { g.gain.value = 0.4; lg.gain.value = 1000; }
    else { const t = H.tremolo(0.4, H.lfoDepth('volume', 1000)); g.gain.value = t.base; lg.gain.value = t.swing; }
    lfo.connect(lg); lg.connect(g.gain); dc.connect(g); g.connect(ctx.destination); dc.start(); lfo.start();
    const x = (await ctx.startRendering()).getChannelData(0);
    let lo = Infinity, hi = -Infinity; for (const v of x) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
    return { min: lo, max: hi };
  }
  out.lfo_old = await lfoRange('old'); out.lfo_new = await lfoRange('new');

  // 5. Sequencer bus: four voices at step volume 1 x voice volume 0.8, square/sine mix.
  async function seq(kind) {
    const ctx = new OfflineAudioContext(1, SR, SR);
    const bus = ctx.createGain(); bus.gain.value = kind === 'old' ? 1.2 : 1.0 * H.BUS_BUDGET.sequencer;
    bus.connect(ctx.destination);
    [65.4, 130.8, 261.6, 523.3].forEach((f, i) => { const o = ctx.createOscillator(); o.type = i === 3 ? 'square' : 'sine'; o.frequency.value = f; const g = ctx.createGain(); g.gain.value = 0.8; o.connect(g); g.connect(bus); o.start(); });
    const x = (await ctx.startRendering()).getChannelData(0);
    return { peak: peak(x), rmsDb: db(rms(x)) };
  }
  out.seq_old = await seq('old'); out.seq_new = await seq('new');
  return out;
});
await b.close();
console.log(JSON.stringify(res, (k, v) => typeof v === 'number' ? Math.round(v * 1000) / 1000 : v, 2));

const fails = [];
const v = res.voices_new;
if (Math.abs(v.diffLU) > 3) fails.push(`one voice and sixteen ${v.diffLU.toFixed(2)} LU apart (want within 3)`);
if (res.phon_new.gap110 > res.phon_old.gap110 / 3) fails.push(`110 Hz voice ${res.phon_new.gap110.toFixed(1)} phon under 1 kHz (want at most a third of ${res.phon_old.gap110.toFixed(1)})`);
const L = res.limiter_new;
for (const k of ['x2', 'x3', 'burst']) if (L[k].peak > 1 || L[k].oversPerSecond) fails.push(`limiter ${k}: peak ${L[k].peak.toFixed(3)}, ${L[k].oversPerSecond} overs a second`);
if (Math.abs(L.quietGainDb) > 0.5) fails.push(`limiter changes a quiet sine by ${L.quietGainDb.toFixed(2)} dB`);
if (res.lfo_new.min < -1e-6 || res.lfo_new.max > 0.4 + 1e-6) fails.push(`volume LFO swings ${res.lfo_new.min.toFixed(3)}..${res.lfo_new.max.toFixed(3)} on a voice of 0.4`);
if (res.seq_new.peak > 1) fails.push(`sequencer bus peaks at ${res.seq_new.peak.toFixed(2)}`);
if (fails.length) { console.error('FAIL\n' + fails.join('\n')); process.exit(1); }
console.log('PASS');
