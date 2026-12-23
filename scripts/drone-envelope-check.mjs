// Sound check for the drone's ADSR and reverb (PLAN 10, roadmap 1.08).
// Bundles src/audio/droneEnvelope.ts and reverbIR.ts (the code the app runs) and renders
// them in headless Chromium through OfflineAudioContext. A constant 1 goes through a
// voice's envelope, so the output is the envelope. Per case, with the old fixed fades
// (copied below as they were) and the new code:
//   - seconds from the start to 90 % of the peak, the level held, seconds from the stop
//     until 90 % of it is gone, and what is left after the release;
//   - that the sub-oscillator's envelope is the same as its voice's;
// then Sustain moved while the note holds, Stop during a long release, and the largest
// step between samples when the drone is switched in the middle of every stage (a click).
// For the reverb: the level a tone leaves behind it after it ends, and the lift while it
// sounds, at sends of 0, 0.5 and 1.
//   node scripts/drone-envelope-check.mjs
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const esbuild = require('esbuild');

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const bundle = esbuild.buildSync({
  stdin: { contents: "export * from './droneEnvelope'; export * from './reverbIR';", resolveDir: path.join(root, 'src/audio'), loader: 'ts' },
  bundle: true, write: false, format: 'iife', globalName: 'D', target: 'es2020',
}).outputFiles[0].text;

const b = await chromium.launch();
const pg = await b.newPage();
await pg.setContent('<!doctype html><title>check</title>');
await pg.addScriptTag({ content: bundle });

const res = await pg.evaluate(async () => {
  const D = window.D, SR = 48000;
  // `events` are [time, enabled, playing, adsr]: the drone's effect runs at each.
  async function render(law, seconds, events) {
    const ctx = new OfflineAudioContext(2, Math.ceil(SR * seconds), SR);
    const src = ctx.createConstantSource(), voice = ctx.createGain(), sub = ctx.createGain(), out = ctx.createChannelMerger(2);
    voice.gain.value = sub.gain.value = 0; src.start();
    src.connect(voice).connect(out, 0, 0); src.connect(sub).connect(out, 0, 1); out.connect(ctx.destination);
    const env = law === 'new' ? new D.DroneEnvelope([voice.gain, sub.gain]) : null;
    for (const [at, on, playing, adsr] of events) ctx.suspend(at).then(() => {
      const now = ctx.currentTime;
      if (env) env.gate(now, on, playing, adsr);
      else for (const g of [voice, sub]) g.gain.setTargetAtTime(on && playing ? 1 : 0, now, on && playing ? 0.8 : 0.3);
      ctx.resume();
    });
    const r = await ctx.startRendering(); return [r.getChannelData(0), r.getChannelData(1)];
  }
  const first = (x, from, ok) => { for (let i = Math.floor(from * SR); i < x.length; i++) if (ok(x[i])) return i / SR - from; return NaN; };
  const cases = [
    ['Default', { attack: 0.1, decay: 0.2, sustain: 0.7, release: 1 }],
    ['Attack 0.01', { attack: 0.01, decay: 0.2, sustain: 1, release: 0.05 }],
    ['Attack 3', { attack: 3, decay: 0.2, sustain: 1, release: 0.05 }],
    ['Attack 8 (a patch)', { attack: 8, decay: 1, sustain: 0.55, release: 0.5 }],
    ['Decay 2', { attack: 0.01, decay: 2, sustain: 0.2, release: 0.1 }],
    ['Sustain 0', { attack: 0.01, decay: 0.3, sustain: 0, release: 0.1 }],
    ['Release 5', { attack: 0.01, decay: 0.1, sustain: 1, release: 5 }],
  ];
  const out = { cases: [], jumps: {} };
  out.cases = await Promise.all(cases.map(async ([name, adsr]) => {
    const on = 0.125, w = D.droneTimes(adsr), off = on + Math.ceil((w.attack + w.decay * 1.5 + 0.5) * 4) / 4;
    const row = { name, want: { rise: 0.9 * w.attack, decay: w.decay * Math.log(10) / 4, sustain: w.sustain, fall: 0.9 * w.release } };
    for (const law of ['old', 'new']) {
      const [x, y] = await render(law, off + w.release + 0.25, [[on, true, true, adsr], [off, false, true, adsr]]);
      let peak = 0, twin = 0; for (let i = 0; i < x.length; i++) { peak = Math.max(peak, x[i]); twin = Math.max(twin, Math.abs(x[i] - y[i])); }
      const held = x[Math.floor((off - 0.005) * SR)], top = on + w.attack;
      row[law] = {
        rise: first(x, on, s => s >= 0.9 * peak), peak, sustain: held, twin,
        decay: first(x, top, s => s <= held + 0.1 * (peak - held)),
        fall: held > 0.01 ? first(x, off, s => s <= 0.1 * held) : NaN,
        after: x[Math.floor((off + w.release + 0.05) * SR)],
      };
    }
    return row;
  }));

  const hold = { attack: 0.01, decay: 0.1, sustain: 1, release: 5 };
  const at = (x, t) => x[Math.floor(t * SR)];
  const [moved] = await render('new', 2, [[0.125, true, true, hold], [1, true, true, { ...hold, sustain: 0.3 }]]);
  out.sustainMoved = { before: at(moved, 0.99), after: at(moved, 1.6) };
  // The drone off, then Stop half a second into its 5 s release.
  const [stopped] = await render('new', 4, [[0.125, true, true, hold], [1, false, true, hold], [1.5, false, false, hold]]);
  out.stopped = { before: at(stopped, 1.49), after: at(stopped, 3.9) };

  const quick = { attack: 0.15, decay: 0.2, sustain: 0.6, release: 0.12 };
  const edges = [0.125, 0.1875, 0.25, 0.75, 0.875, 1, 1.0625, 2, 2.125, 2.1875, 2.625, 3.375];
  for (const law of ['old', 'new']) {
    const [x] = await render(law, 4, edges.map((t, i) => [t, i % 2 === 0, i !== 5, quick]));
    let j = 0; for (let i = 1; i < x.length; i++) j = Math.max(j, Math.abs(x[i] - x[i - 1]));
    out.jumps[law] = j;
  }

  // A second and a half of a triad, then nothing: what the reverb leaves behind.
  const db = (x, a, z) => { let s = 0, n = 0; for (const c of x) for (let i = Math.floor(a * SR); i < z * SR; i++, n++) s += c[i] * c[i]; return 10 * Math.log10(s / n + 1e-20); };
  out.reverb = {};
  for (const send of [0, 0.5, 1]) {
    // The same noise in each impulse: a few tones through different noise differ by several dB.
    let seed = 7919;
    Math.random = () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296;
    const ctx = new OfflineAudioContext(2, SR * 6, SR), src = ctx.createGain();
    for (const f of [110, 165, 220]) { const o = ctx.createOscillator(); o.frequency.value = f; o.connect(src); o.start(); }
    src.gain.setValueAtTime(0.1, 0); src.gain.setTargetAtTime(0, 1.5, 0.01);
    const rev = D.buildDroneReverb(ctx, src, () => D.generateReverbIR(ctx, 4, 1.2, 0.4));
    src.connect(ctx.destination); rev.output.connect(ctx.destination); rev.setSend(send, 0);
    const r = await ctx.startRendering(), x = [r.getChannelData(0), r.getChannelData(1)];
    out.reverb[send] = { during: db(x, 1, 1.5), tail: db(x, 1.75, 2.25), late: db(x, 3.5, 4), end: db(x, 5.7, 6) };
  }
  return out;
});
await b.close();

const f = (x) => (Number.isFinite(x) ? x.toFixed(3) : '-'), fails = [];
for (const r of res.cases) {
  console.log(r.name.padEnd(20), ['rise', 'peak', 'decay', 'sustain', 'fall', 'after'].map(k =>
    `${k} ${f(r.old[k])} -> ${f(r.new[k])}${r.want[k] !== undefined ? ` (want ${f(r.want[k])})` : ''}`).join('  '));
  const n = r.new, near = (k, tol) => { if (!(Math.abs(n[k] - r.want[k]) <= tol)) fails.push(`${r.name}: ${k} ${f(n[k])}, want ${f(r.want[k])}`); };
  near('rise', 0.02); near('sustain', 0.02);
  if (r.want.sustain < 0.95) near('decay', 0.02 + 0.05 * r.want.decay);
  if (r.want.sustain > 0) near('fall', 0.02);
  if (!(n.peak > 0.98 && n.peak < 1.001)) fails.push(`${r.name}: peak ${f(n.peak)}`);
  if (!(Math.abs(n.after) < 0.001)) fails.push(`${r.name}: ${f(n.after)} left after the release`);
  if (n.twin > 1e-6) fails.push(`${r.name}: the sub is ${n.twin} off its voice`);
}
console.log(`Sustain 1 to 0.3 while held: ${f(res.sustainMoved.before)} -> ${f(res.sustainMoved.after)}`);
if (Math.abs(res.sustainMoved.after - 0.3) > 0.02) fails.push('Sustain does not move a held note');
console.log(`Stop in a 5 s release: ${f(res.stopped.before)} -> ${f(res.stopped.after)} after 2.4 s`);
if (res.stopped.after > 0.001) fails.push('Stop waits for the release');
console.log(`largest step between samples: old ${res.jumps.old.toFixed(5)}, new ${res.jumps.new.toFixed(5)}`);
if (res.jumps.new > 0.003) fails.push(`a click: a step of ${res.jumps.new.toFixed(4)}`);
for (const [s, r] of Object.entries(res.reverb).sort((a, b) => a[0] - b[0])) console.log(`reverb ${s}: while sounding ${r.during.toFixed(1)} dB, 0.25 s after ${r.tail.toFixed(1)}, 2 s after ${r.late.toFixed(1)}, 4.2 s after ${r.end.toFixed(1)}`);
const [r0, r5, r1] = [0, 0.5, 1].map(s => res.reverb[s]);
if (r0.tail > -120) fails.push('reverb at 0 leaves a tail');
if (!(r1.tail > r1.during - 20)) fails.push('reverb at 1 is barely there');
if (Math.abs(r1.tail - r5.tail - 6) > 1) fails.push('reverb does not follow its slider');
if (r1.during - r0.during > 4) fails.push('reverb at 1 makes the drone much louder');
if (r1.end > -100) fails.push('the reverb does not end');
if (fails.length) { console.error('FAIL\n' + fails.join('\n')); process.exit(1); }
console.log('PASS');
