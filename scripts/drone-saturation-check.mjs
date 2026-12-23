// Sound check for the drone's saturation and level (PLAN 5 and 6, roadmap 1.06).
// Bundles src/audio/droneSaturation.ts (the code the app runs), reads DRONE_PRESETS and
// DRONE_PATCHES from App.tsx, and renders them in headless Chromium through
// OfflineAudioContext, old chain (copied below as it was) against new:
//   1. every preset and patch at saturation 0: is there sound;
//   2. Drone Gain from 0.6 to 0.1 (-15.6 dB) at 0, 0.2 and 1: the change in RMS;
//   3. loudness (K-weighted) as Drone Saturation goes from 0 to 1;
//   4. the peak with Drone Gain at 1, over saturations;
//   5. distortion of a 220 Hz sine, which must rise with the slider, and aliasing of a
//      3989 Hz one at full saturation;
//   6. the slider moved off 0 and on while a sine plays: the largest jump between samples,
//      next to the largest in the steady tone.
// It leaves out the LFO and the effects.
//   node scripts/drone-saturation-check.mjs
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const esbuild = require('esbuild');

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const bundle = esbuild.buildSync({
  stdin: { contents: "export * from './droneSaturation'; export { BUS_BUDGET } from './headroom'; export { droneTrim } from './levels';", resolveDir: path.join(root, 'src/audio'), loader: 'ts' },
  bundle: true, write: false, format: 'iife', globalName: 'D', target: 'es2020',
}).outputFiles[0].text;
const app = fs.readFileSync(path.join(root, 'src/App.tsx'), 'utf8');
const list = (name) => {
  const at = app.search(new RegExp(`^const ${name}\\b`, 'm'));
  if (at < 0) throw new Error(`${name} not found in App.tsx`);
  return app.slice(app.indexOf('= [', at) + 2, app.indexOf('\n];', at) + 2);
};
const data = esbuild.transformSync(`window.PRESETS = ${list('DRONE_PRESETS')};\nwindow.PATCHES = ${list('DRONE_PATCHES')};`, { loader: 'ts' }).code;

const b = await chromium.launch();
const pg = await b.newPage();
await pg.setContent('<!doctype html><title>check</title>');
await pg.addScriptTag({ content: bundle });
await pg.addScriptTag({ content: data });

const res = await pg.evaluate(async () => {
  const D = window.D, SR = 48000, FROM = SR / 2, LEN = SR * 2.5;
  const db = (x) => 20 * Math.log10(Math.max(x, 1e-10));
  function lufs(chs) { // BS.1770 K-weighting at 48 kHz
    const st = [[[1.53512485958697, -2.69169618940638, 1.19839281085285], [-1.69065929318241, 0.73248077421585]],
      [[1, -2, 1], [-1.99004745483398, 0.99007225036621]]];
    let s = 0;
    for (let y of chs) {
      for (const [[b0, b1, b2], [a1, a2]] of st) {
        const o = new Float64Array(y.length); let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
        for (let i = 0; i < y.length; i++) { const v = b0 * y[i] + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2; x2 = x1; x1 = y[i]; y2 = y1; y1 = v; o[i] = v; }
        y = o;
      }
      for (let i = FROM; i < y.length; i++) s += y[i] * y[i];
    }
    return -0.691 + 10 * Math.log10(s / (LEN - FROM) + 1e-20);
  }
  const oldCurve = (sat) => { const c = new Float32Array(8192); for (let i = 0; i < 8192; i++) c[i] = Math.tanh(sat * 100 * (i * 2 / 8192 - 1)); return c; };

  // The end of the drone's chain: from the gain its voices share to the master gain.
  function output(ctx, law, vol, sat) {
    const unit = ctx.createGain();
    if (law === 'new') {
      unit.gain.value = D.DRONE_DRIVE;
      const o = D.buildDroneOutput(ctx, sat, vol);
      unit.connect(o.input); o.output.connect(ctx.destination);
      return { unit, drive: D.DRONE_DRIVE, o };
    }
    unit.gain.value = vol;
    const shaper = ctx.createWaveShaper(); shaper.curve = oldCurve(sat);
    const trim = ctx.createGain(); trim.gain.value = 0.35;
    unit.connect(shaper).connect(trim).connect(ctx.destination);
    return { unit, drive: vol };
  }
  async function render(d, law, vol, sat) {
    const ctx = new OfflineAudioContext(2, LEN, SR);
    const { unit, drive } = output(ctx, law, vol, sat);
    d.voices.forEach((v, i) => {
      const osc = ctx.createOscillator(); osc.type = v.type; osc.frequency.value = v.freq;
      osc.detune.value = v.detune + (i - 1.5) * d.spread * 100;
      const f = ctx.createBiquadFilter(); f.frequency.value = d.cutoff; f.Q.value = d.resonance;
      const g = ctx.createGain(); g.gain.value = v.volume;
      const p = ctx.createStereoPanner(); p.pan.value = v.pan;
      osc.connect(f).connect(g).connect(p).connect(unit); osc.start();
      if (d.sub) {
        const s = ctx.createOscillator(); s.type = 'square'; s.frequency.value = v.freq / 2;
        const sg = ctx.createGain(); sg.gain.value = v.volume * drive * d.sub;
        s.connect(sg).connect(unit); s.start();
      }
    });
    const r = await ctx.startRendering(), chs = [r.getChannelData(0), r.getChannelData(1)];
    let peak = 0, ss = 0;
    for (const x of chs) for (let i = FROM; i < x.length; i++) { peak = Math.max(peak, Math.abs(x[i])); ss += x[i] * x[i]; }
    return { peak, rms: db(Math.sqrt(ss / 2 / (LEN - FROM))), lufs: lufs(chs) };
  }

  const drones = [
    ...window.PRESETS.map(p => ({ ...p, sub: 0, own: { vol: 0.5, sat: p.saturation ?? 0 } })),
    ...window.PATCHES.map(({ name, settings: s }) => ({ name, voices: s.droneVoices, cutoff: s.droneFilterCutoff, resonance: s.droneFilterResonance,
      spread: s.droneSpread, sub: s.droneSubAmount, own: { vol: s.droneMasterVolume, sat: s.droneSaturation } })),
  ];
  async function measure(d, law) {
    const [q0, q2, q10, l0, l2, l10, half, top0, top5, top10, own] = await Promise.all([
      [0.1, 0], [0.1, 0.2], [0.1, 1], [0.6, 0], [0.6, 0.2], [0.6, 1], [0.6, 0.5], [1, 0], [1, 0.5], [1, 1], [d.own.vol, d.own.sat],
    ].map(([vol, sat]) => render(d, law, law === 'new' ? vol * D.droneTrim(d.name) : vol, sat))); // with the preset's level, as in the app
    return { at0: l0.rms, vol0: q0.rms - l0.rms, vol2: q2.rms - l2.rms, vol10: q10.rms - l10.rms,
      sat: [l0, l2, half, l10].map(r => r.lufs - l0.lufs), peakAt1: Math.max(top0.peak, top5.peak, top10.peak), ownLufs: own.lufs };
  }
  const out = { drones: {}, tone: { old: {}, new: {} } };
  for (const d of drones) { const [o, n] = await Promise.all([measure(d, 'old'), measure(d, 'new')]); out.drones[d.name] = { old: o, new: n }; }

  // A steady sine at the volume's default, one second of it against its own harmonics.
  async function sine(f, law, sat) {
    const ctx = new OfflineAudioContext(1, SR * 2, SR);
    const { unit } = output(ctx, law, 0.5, sat);
    const osc = ctx.createOscillator(); osc.frequency.value = f; const g = ctx.createGain(); g.gain.value = 0.8;
    osc.connect(g).connect(unit); osc.start();
    return (await ctx.startRendering()).getChannelData(0).subarray(SR);
  }
  const power = (x, f) => { let re = 0, im = 0; for (let i = 0; i < SR; i++) { re += x[i] * Math.cos(2 * Math.PI * f * i / SR); im += x[i] * Math.sin(2 * Math.PI * f * i / SR); } return 2 * (re * re + im * im) / SR; };
  const total = (x) => { let s = 0; for (const v of x) s += v * v; return s; };
  for (const law of ['old', 'new']) {
    out.tone[law].thd = {};
    for (const sat of [0, 0.05, 0.2, 0.5, 1]) {
      const x = await sine(220, law, sat), h1 = power(x, 220), t = total(x);
      out.tone[law].thd[sat] = t < 1e-9 ? null : 100 * Math.sqrt(Math.max(0, t - h1) / h1);
    }
    const x = await sine(3989, law, 1); let h = 0; for (let k = 1; k * 3989 < SR / 2; k++) h += power(x, k * 3989);
    out.tone[law].aliasDb = 10 * Math.log10(Math.max(1e-12, (total(x) - h) / total(x)));
  }

  // The saturation slider dragged from 0 to 0.3 and back in steps of 0.01, 60 a second.
  async function drag(move) {
    const ctx = new OfflineAudioContext(1, SR * 2, SR);
    const { unit, o } = output(ctx, 'new', 0.5, 0);
    const osc = ctx.createOscillator(); osc.frequency.value = 110; osc.connect(unit); osc.start();
    if (move) for (let k = 1; k <= 60; k++) ctx.suspend(0.5 + k / 60).then(() => { o.setSaturation((k <= 30 ? k : 60 - k) / 100); ctx.resume(); });
    const x = (await ctx.startRendering()).getChannelData(0); let m = 0;
    for (let i = 4800; i < x.length; i++) m = Math.max(m, Math.abs(x[i] - x[i - 1]));
    return m;
  }
  out.drag = { still: await drag(false), moving: await drag(true) };
  return out;
});
await b.close();

const f1 = (v) => v.toFixed(1), fails = [], want = 20 * Math.log10(0.1 / 0.6);
const all = Object.entries(res.drones);
console.log('drone'.padEnd(20), 'RMS at sat 0 | gain -15.6 dB gives, at sat 0 / 0.2 / 1 | LU at sat .2 / .5 / 1 | peak at gain 1 | LUFS as shipped');
for (const [name, r] of all) for (const law of ['old', 'new']) {
  const m = r[law];
  console.log(`${law} ${name}`.padEnd(24), f1(m.at0), '|', f1(m.vol0), f1(m.vol2), f1(m.vol10), '|', m.sat.slice(1).map(f1).join(' '), '|', m.peakAt1.toFixed(2), '|', f1(m.ownLufs));
}
const mean = (law) => all.reduce((a, [, r]) => a + r[law].ownLufs, 0) / all.length;
console.log(`mean as shipped: old ${f1(mean('old'))} LUFS (silent ones count as -200), new ${f1(mean('new'))}`);
console.log(JSON.stringify({ tone: res.tone, drag: res.drag }, (k, v) => typeof v === 'number' ? Math.round(v * 10000) / 10000 : v));

if (all.length < 20) fails.push(`only ${all.length} drones read from App.tsx`);
for (const [name, { new: m }] of all) {
  if (m.at0 < -45) fails.push(`${name}: ${f1(m.at0)} dB at saturation 0`);
  for (const [at, v] of [['0', m.vol0], ['0.2', m.vol2], ['1', m.vol10]]) if (Math.abs(v - want) > 0.5) fails.push(`${name}: gain ${f1(want)} dB gives ${f1(v)} at saturation ${at}`);
  if (Math.max(...m.sat.map(Math.abs)) > 4) fails.push(`${name}: saturation moves the loudness ${m.sat.map(f1).join(' ')} LU`);
  if (m.peakAt1 > 0.75) fails.push(`${name}: peaks at ${m.peakAt1.toFixed(2)} with Drone Gain at 1`);
}
const thd = Object.entries(res.tone.new.thd).sort((a, b) => a[0] - b[0]).map(e => e[1]);
if (thd[0] === null || thd[0] > 0.01) fails.push(`saturation 0 is not clean: ${thd[0]} % distortion`);
if (thd.some((v, i) => i && !(v > thd[i - 1]))) fails.push(`distortion does not rise with the slider: ${thd.join(' ')}`);
if (res.tone.new.aliasDb > -60) fails.push(`aliasing ${f1(res.tone.new.aliasDb)} dB`);
if (res.drag.moving > res.drag.still * 1.5) fails.push(`moving the slider clicks: a step of ${res.drag.moving.toFixed(4)} against ${res.drag.still.toFixed(4)} in the steady tone`);
if (fails.length) { console.error('FAIL\n' + fails.join('\n')); process.exit(1); }
console.log('PASS');
