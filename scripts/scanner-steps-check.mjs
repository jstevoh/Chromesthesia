// Sound check for the scanner's step clock (PLAN 7, roadmap 1.07).
// Bundles src/audio/scannerClock.ts and scannerEnvelope.ts with the drone sequencer's
// scheduler (the code the app runs) and renders in headless Chromium through an
// OfflineAudioContext, once with the scan loop's old step rounding (copied below as it
// was, on a steady 60 frames a second) and once with the clock on its 25 ms timer (late
// by up to 15 ms at random). One scanner voice opens its gate on every second step, on
// the left channel; the drone sequencer clicks on every step, on the right.
// It measures, from the output:
//   1. Alone: the voice's onsets against the 16th-note grid, at 120 bpm and at scan
//      speeds 1 and 0.4. Pass: within 1 ms.
//   2. Synced to global: each scanner onset against the nearest drone sequencer onset,
//      with the drone sequencer starting first, starting 1.03 s after the scanner, with
//      swing, and through a change of tempo. Pass: within 1 ms.
//   3. The drone sequencer stopping: the scanner carries on on the same grid.
//   4. The timers held up from 2 s to 6 s: no burst after, and still on the grid.
//   5. Stop pressed while a step is already scheduled, at 40 moments across a step: the
//      largest step between two samples (a click), and silence after.
//   node scripts/scanner-steps-check.mjs
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const esbuild = require('esbuild');

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const bundle = esbuild.buildSync({
  stdin: { contents: "export * from './audio/scannerClock'; export * from './audio/scannerEnvelope'; export * from './lib/stepScheduler';", resolveDir: path.join(root, 'src'), loader: 'ts' },
  bundle: true, write: false, format: 'iife', globalName: 'S', target: 'es2020',
}).outputFiles[0].text;

const b = await chromium.launch();
const pg = await b.newPage();
await pg.setContent('<!doctype html><title>check</title>');
await pg.addScriptTag({ content: bundle });

const res = await pg.evaluate(async () => {
  const S = window.S, SR = 48000;
  const TIMES = { attack: 0.03, decay: 0.02, sustain: 0.5, release: 0.05 };
  const rng = (seed) => () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296;

  // bpm: a number or a function of time. drone: [from, to] seconds it runs, or null.
  async function run({ mode, len, bpm = 120, speed = 1, swing = 0, drone = null, held = null, stopAt = null }) {
    const tempo = typeof bpm === 'function' ? bpm : () => bpm;
    const ctx = new OfflineAudioContext(2, Math.round(SR * len), SR), merge = ctx.createChannelMerger(2);
    merge.connect(ctx.destination);
    const one = ctx.createConstantSource(); one.start();
    const g = ctx.createGain(), click = ctx.createGain(); click.gain.value = 0;
    one.connect(g); g.connect(merge, 0, 0); one.connect(click); click.connect(merge, 0, 1);
    const env = new S.GateEnvelope(g.gain);
    const steps = [];
    let on = false, stopped = false;
    const gate = (t) => { steps.push(t); on = !on; if (on) env.open(t, TIMES); else env.close(t, TIMES.release); };

    let now = 0;
    const seq = new S.StepScheduler({ stepDuration: (s) => S.swungStepDuration(tempo(now), swing, s), onStep: (_, t) => {
      click.gain.setValueAtTime(1, t); click.gain.setValueAtTime(0, t + 0.01);
    } });
    const clock = new S.ScannerClock();
    const pollDrone = () => {
      const runs = drone && now >= drone[0] && now < drone[1];
      if (!runs) { if (seq.running) { seq.stop(); click.gain.cancelScheduledValues(now); click.gain.setValueAtTime(0, now); } return; }
      if (!seq.running) {
        seq.clock = ctx;
        const join = mode === 'new' ? clock.nextOn(ctx) : null;
        seq.start(now, 0, join === null ? undefined : Math.max(0, join - now));
      }
      seq.poll(now);
    };
    const pollScanner = () => { if (!stopped) clock.poll(now, ctx, tempo(now), drone ? seq : null, (s) => gate(Math.max(s.time, now + S.ENVELOPE_LEAD))); };

    // Everything that runs on the main thread, by time.
    const events = new Map(), add = (t, f) => { const q = Math.round(t * SR / 128) * 128 / SR; if (q > 0 && q < len - 0.01) events.set(q, [...(events.get(q) ?? []), f]); };
    const isHeld = (t) => held && t > held[0] && t < held[1];
    const r = rng(3), r2 = rng(5);
    for (let t = 0.025; t < len; t += 0.025) {
      const a = t + r() * 0.015, c = t + r2() * 0.015;
      if (!isHeld(a)) add(a, pollDrone);
      if (mode === 'new' && !isHeld(c)) add(c, pollScanner);
    }
    if (mode === 'old') {
      // As in App.tsx before this fix: the scan phase, rounded down to a 16th, by frame.
      let phase = 0, last = 0, was = 0;
      for (let t = 1 / 60; t < len; t += 1 / 60) if (!isHeld(t)) add(t, () => {
        phase += (now - last) * speed * 0.6; last = now;
        const step = Math.floor(phase / (60 / (tempo(now) * 4)));
        if (step !== was) { was = step; gate(now + S.ENVELOPE_LEAD); }
      });
    }
    if (stopAt !== null) add(stopAt, () => { stopped = true; clock.stop(); env.fade(now + S.ENVELOPE_LEAD, 0.1); });
    for (const [t, fs] of events) ctx.suspend(t).then(() => { now = ctx.currentTime; fs.forEach(f => f()); ctx.resume(); });
    const buf = await ctx.startRendering();
    return { scan: buf.getChannelData(0), seq: buf.getChannelData(1), steps };
  }

  // Onsets: where the level starts to rise. The voice rises in a straight line from 0.
  const onsets = (x) => {
    const out = []; for (let i = 1; i < x.length; i++) if (x[i] > x[i - 1] + 1e-5 && !(x[i - 1] > x[Math.max(0, i - 2)] + 1e-5)) out.push(i / SR);
    return out;
  };
  const grid = (ons, step) => Math.max(...ons.map(t => { const k = (t - ons[0]) / step; return Math.abs(k - Math.round(k)) * step; })) * 1000;
  const apart = (a, b2) => Math.max(...a.map(t => Math.min(...b2.map(u => Math.abs(u - t))))) * 1000;
  const out = { alone: [], synced: [], stop: { worst: 0, left: 0, pending: 0 } };

  for (const speed of [1, 0.4]) for (const mode of ['old', 'new']) {
    const r = await run({ mode, len: 8.5, speed }), ons = onsets(r.scan);
    out.alone.push({ speed, mode, n: ons.length, ms: grid(ons, 0.125), step: (r.steps.at(-1) - r.steps[0]) / (r.steps.length - 1) });
  }
  const until = (n, d) => d.filter(t => t < n);
  for (const [name, o] of [
    ['drone first', { drone: [0, 99] }],
    ['drone 1.03 s later', { drone: [1.03, 99], from: 1.2 }],
    ['swing 0.3', { drone: [0, 99], swing: 0.3 }],
    ['120 to 97 bpm at 3 s', { drone: [0, 99], bpm: (t) => (t < 3 ? 120 : 97) }],
  ]) for (const mode of ['old', 'new']) {
    const r = await run({ mode, len: 8.5, ...o });
    const a = until(8.3, onsets(r.scan)).filter(t => t > (o.from ?? 0));
    out.synced.push({ name, mode, n: a.length, ms: apart(a, onsets(r.seq)) });
  }
  { const r = await run({ mode: 'new', len: 8.5, drone: [0, 4] }), a = onsets(r.scan); out.after = { n: a.length, ms: grid(a, 0.125) }; }
  { const r = await run({ mode: 'new', len: 8.5, held: [2, 6] }), a = onsets(r.scan), s = r.steps.filter(t => t > 5.9);
    out.held = { n: a.length, ms: grid(a, 0.125), burst: Math.max(...s.map(t => s.filter(u => u >= t && u < t + 0.499).length)) }; }
  await Promise.all(Array.from({ length: 40 }, async (_, k) => {
    const stopAt = 1 + k * 0.25 / 40, r = await run({ mode: 'new', len: 2.6, stopAt });
    if (r.steps.at(-1) > stopAt + 0.011) out.stop.pending++;
    for (let i = 1; i < r.scan.length; i++) out.stop.worst = Math.max(out.stop.worst, Math.abs(r.scan[i] - r.scan[i - 1]));
    out.stop.left = Math.max(out.stop.left, r.scan[r.scan.length - 1]);
  }));
  return out;
});
await b.close();

const fails = [];
const judge = (label, r, min) => { if (!(r.ms <= 1) || r.n < min) fails.push(`${label}: ${r.n} onsets, ${r.ms.toFixed(2)} ms`); };
for (const r of res.alone) {
  console.log(`alone, scan speed ${r.speed}, ${r.mode}: ${r.n} onsets, worst ${r.ms.toFixed(2)} ms off the grid, a step every ${(r.step * 1000).toFixed(1)} ms (a 16th is 125.0)`);
  if (r.mode === 'new') judge(`alone, speed ${r.speed}`, r, 32);
}
for (const r of res.synced) {
  console.log(`synced, ${r.name}, ${r.mode}: ${r.n} onsets, worst ${r.ms.toFixed(2)} ms from the drone sequencer's step`);
  if (r.mode === 'new') judge(`synced, ${r.name}`, r, 24);
}
console.log(`drone sequencer stops at 4 s: ${res.after.n} onsets, worst ${res.after.ms.toFixed(2)} ms off the grid`);
judge('drone sequencer stops', res.after, 32);
console.log(`timers held 2 to 6 s: worst ${res.held.ms.toFixed(2)} ms off the grid, most steps in half a second after ${res.held.burst} (tempo 4)`);
judge('timers held', res.held, 14);
if (res.held.burst > 4) fails.push(`timers held: ${res.held.burst} steps in half a second`);
console.log(`Stop at 40 moments, ${res.stop.pending} with a step still to play: largest step between samples ${res.stop.worst.toFixed(5)}, level left ${res.stop.left.toExponential(1)}`);
if (res.stop.pending < 5) fails.push('Stop: no step was pending, so nothing was tested');
if (res.stop.worst > 0.003) fails.push(`Stop: a step of ${res.stop.worst.toFixed(4)} between two samples`);
if (res.stop.left > 1e-3) fails.push(`Stop: ${res.stop.left} left`);
if (fails.length) { console.error('FAIL\n' + fails.join('\n')); process.exit(1); }
console.log('PASS');
