// Sound check for the drone sequencer's timing (PLAN item 7).
// Bundles src/lib/stepScheduler.ts and src/lib/stepEnvelope.ts (the code the sequencer
// runs) and renders in headless Chromium through an OfflineAudioContext, once with the
// old loop (step on animation frames, copied below as it was) and once with the
// lookahead scheduler. Frames (60 a second, exactly: the old loop's best case) and the
// scheduler's 25 ms timer (late by up to 15 ms at random) are played by suspending
// the render, so both run against the audio clock as in the app.
// It measures:
//   1. Grid: 64 steps at 120 bpm, swing 0 and 0.3, one voice of short notes. Each
//      onset found in the output, against the grid from the first onset. Pass: every
//      onset within 1 ms.
//   2. Hidden tab: frames and timer stop from 2 s to 12 s, as in a background tab.
//      The most steps played in any 0.5 s after it comes back (the tempo is 4), and the
//      onsets after it against the grid. Pass: no more than 4, and within 1 ms.
//   3. Every sequencer preset (read from App.tsx) under the lookahead, so each note is
//      scheduled up to 100 ms before it plays while the one before is still sounding:
//      largest one-sample jump (a click) and notes not back under -60 dB.
//      Pass: jump <= 0.05 and none unreleased, as check:seq requires without lookahead.
//   node scripts/seq-timing-check.mjs
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const esbuild = require('esbuild');

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const bundle = esbuild.buildSync({
  stdin: { contents: "export * from './stepEnvelope'; export * from './stepScheduler';", resolveDir: path.join(root, 'src/lib'), loader: 'ts' },
  bundle: true, write: false, format: 'iife', globalName: 'E', target: 'es2020',
}).outputFiles[0].text;

const app = fs.readFileSync(path.join(root, 'src/App.tsx'), 'utf8');
const pStart = app.indexOf('const SEQUENCER_PRESETS = [');
const pEnd = app.indexOf('\n];', pStart);
const presetSrc = app.slice(pStart + 'const SEQUENCER_PRESETS = '.length, pEnd + 2);

const b = await chromium.launch();
const pg = await b.newPage();
await pg.setContent('<!doctype html><title>check</title>');
await pg.addScriptTag({ content: bundle });
await pg.addScriptTag({ content: `window.PRESETS = ${presetSrc};` });

const res = await pg.evaluate(async () => {
  const SR = 48000;
  const { StepScheduler, swungStepDuration, scheduleStepEnvelope } = window.E;
  function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

  // Drives a render: `voices` gains, `play(step, time)` schedules a step's notes.
  // mode 'old': the old tick on 60 fps frames; 'new': the lookahead scheduler.
  // hidden: [from, to] seconds with no frames and no timer.
  async function run({ mode, len, bpm, swing, nVoices, play, hidden }) {
    const ctx = new OfflineAudioContext(nVoices, Math.round(SR * len), SR);
    const merger = ctx.createChannelMerger(nVoices);
    merger.connect(ctx.destination);
    const gains = [];
    for (let i = 0; i < nVoices; i++) {
      const src = ctx.createConstantSource(); const g = ctx.createGain(); g.gain.value = 0;
      src.connect(g); g.connect(merger, 0, i); src.start(); gains.push(g.gain);
    }
    const isHidden = (t) => hidden && t > hidden[0] && t < hidden[1];
    const fired = [];
    const doStep = (step, time) => { fired.push({ step, time }); play(gains, step, time, ctx); };
    if (mode === 'old') {
      // As in App.tsx before this fix: performance.now() deltas, one step a frame at most.
      let lastTime = 0, acc = 0, last = -1;
      const frames = [];
      for (let t = 1 / 60; t < len - 0.02; t += 1 / 60) if (!isHidden(t)) frames.push(t);
      for (const ft of frames) ctx.suspend(ft).then(() => {
        acc += ft - lastTime; lastTime = ft;
        const base = 60 / (bpm * 4);
        const dur = last % 2 === 0 ? base * (1 + swing) : base * (1 - swing);
        if (acc >= dur) { acc -= dur; last = (last + 1) % 16; doStep(last, ctx.currentTime); }
        ctx.resume();
      });
    } else {
      const sched = new StepScheduler({ stepDuration: (s) => swungStepDuration(bpm, swing, s), onStep: doStep });
      sched.start(0, 0);
      const r = rng(3);
      for (let t = 0.025; t < len - 0.02; t += 0.025) {
        const at = t + r() * 0.015;
        if (isHidden(at)) continue;
        ctx.suspend(at).then(() => { sched.poll(ctx.currentTime); ctx.resume(); });
      }
    }
    const buf = await ctx.startRendering();
    return { ch: Array.from({ length: nVoices }, (_, i) => buf.getChannelData(i)), fired };
  }

  const onsetsOf = (c) => {
    const out = []; let quiet = true;
    for (let k = 0; k < c.length; k++) {
      if (quiet && c[k] > 0.001) { out.push(k / SR); quiet = false; }
      else if (!quiet && c[k] < 1e-5) quiet = true;
    }
    return out;
  };
  // Grid from the first onset, with swing; each onset against its nearest grid line.
  const gridError = (ons, bpm, swing, firstStep = 0, from = 0) => {
    if (!ons.length) return { max: Infinity, n: 0 };
    const grid = []; let t = ons[0], s = firstStep;
    while (t < ons[ons.length - 1] + 1) { grid.push(t); t += swungStepDuration(bpm, swing, s); s = (s + 1) % 16; }
    let max = 0, n = 0;
    for (const o of ons) {
      if (o < from) continue;
      let best = Infinity; for (const g of grid) best = Math.min(best, Math.abs(o - g));
      max = Math.max(max, best); n++;
    }
    return { max, n };
  };
  const shortNote = (gains, step, time) => {
    scheduleStepEnvelope(gains[0], time, 0.8, 0.03, { attack: 0, decay: 0, sustain: 1, release: 0.01 });
  };

  const out = { grid: [], hidden: [], presets: [] };
  for (const swing of [0, 0.3]) {
    for (const mode of ['old', 'new']) {
      const r = await run({ mode, len: 9, bpm: 120, swing, nVoices: 1, play: shortNote });
      const ons = onsetsOf(r.ch[0]).slice(0, 64);
      const e = gridError(ons, 120, swing);
      out.grid.push({ swing, mode, onsets: ons.length, maxErrMs: e.max * 1000 });
    }
  }
  for (const mode of ['old', 'new']) {
    const hidden = [2, 12];
    const r = await run({ mode, len: 16, bpm: 120, swing: 0, nVoices: 1, play: shortNote, hidden });
    const ons = onsetsOf(r.ch[0]);
    // Count the steps played, not onsets: in a burst the notes overlap and run together.
    const steps = r.fired.map(x => x.time);
    let burst = 0;
    for (const o of steps) if (o >= hidden[1] - 0.1) burst = Math.max(burst, steps.filter(x => x >= o && x < o + 0.5).length);
    const e = gridError(ons, 120, 0, 0, hidden[1]);
    out.hidden.push({ mode, onsets: ons.length, after: steps.filter(o => o >= hidden[1]).length, maxPerHalfSecond: burst, maxErrMs: e.max * 1000 });
  }
  for (const p of window.PRESETS) {
    const random = rng(7), notes = [];
    const bpm = p.bpm;
    const play = (gains, step, time) => {
      p.voices.forEach((v, i) => {
        if (!(v.steps[step] && random() < (v.probability[step] ?? 1))) return;
        const gate = (60 / (bpm * 4)) * (v.duration[step] ?? 0.5);
        const end = scheduleStepEnvelope(gains[i], time, v.volume[step], gate, v.adsr);
        notes.push({ voice: i, t: time, peak: v.volume[step], end });
      });
    };
    const len = 4;
    const r = await run({ mode: 'new', len, bpm, swing: 0, nVoices: p.voices.length, play });
    let jump = 0;
    for (const c of r.ch) for (let k = 1; k < c.length; k++) jump = Math.max(jump, Math.abs(c[k] - c[k - 1]));
    let stuck = 0, judged = 0;
    for (const n of notes) {
      const next = notes.find(m => m.voice === n.voice && m.t > n.t);
      const check = n.end + 0.005;
      if ((next && next.t <= check) || check >= len || n.peak <= 0) continue;
      judged++;
      const lvl = Math.abs(r.ch[n.voice][Math.floor(check * SR)]);
      if (lvl > 0 && 20 * Math.log10(lvl / n.peak) > -60) stuck++;
    }
    out.presets.push({ name: p.name, notes: notes.length, judged, stuck, jump });
  }
  return out;
});
await b.close();

const f = (x, d = 2) => (Number.isFinite(x) ? x.toFixed(d) : String(x));
const fails = [];
for (const g of res.grid) {
  console.log(`grid swing ${g.swing} ${g.mode}: ${g.onsets} onsets, worst ${f(g.maxErrMs)} ms off the grid`);
  if (g.mode === 'new' && (g.onsets < 64 || g.maxErrMs > 1)) fails.push(`grid swing ${g.swing}: ${g.onsets} onsets, ${f(g.maxErrMs)} ms`);
}
for (const h of res.hidden) {
  console.log(`hidden 2-12 s ${h.mode}: ${h.after} steps after, most steps in 0.5 s ${h.maxPerHalfSecond} (tempo 4), worst ${f(h.maxErrMs)} ms off the grid after`);
  if (h.mode === 'new' && (h.maxPerHalfSecond > 4 || h.maxErrMs > 1 || h.after < 28)) fails.push(`hidden tab: ${h.maxPerHalfSecond} in 0.5 s, ${f(h.maxErrMs)} ms, ${h.after} onsets after`);
}
let worstJump = 0, stuck = 0, judged = 0;
for (const p of res.presets) {
  worstJump = Math.max(worstJump, p.jump); stuck += p.stuck; judged += p.judged;
  if (p.jump > 0.05 || p.stuck) fails.push(`${p.name}: jump ${f(p.jump, 3)}, ${p.stuck} unreleased`);
}
console.log(`presets with lookahead: ${res.presets.length}, largest jump ${f(worstJump, 3)}, unreleased ${stuck}/${judged}`);
if (fails.length) { console.log('FAIL\n' + fails.join('\n')); process.exit(1); }
console.log('seq-timing-check: pass');
