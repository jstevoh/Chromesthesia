// Sound check for the drone sequencer's step envelopes (PLAN item 3).
// Bundles src/lib/stepEnvelope.ts (the code the sequencer runs) and renders every
// sequencer preset in headless Chromium through an OfflineAudioContext, from
// currentTime = 0, once with the old envelope (copied below as it was) and once with
// the new one. The sequencer's tick is played by suspending the render at each step,
// so the envelopes are scheduled against a running clock, as in the app.
// Each voice is a constant 1 through its step gain, so the output is the envelope.
// It measures, per preset:
//   - exceptions while scheduling (the old tick stops for good on the first one);
//   - notes not back under -60 dB (re the note's peak) by the end of their release;
//   - the largest jump between two samples, playing or stopping (a click);
//   - after Stop at 2 s, the loudest sample from 60 ms later on.
//   node scripts/seq-envelope-check.mjs
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const esbuild = require('esbuild');

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const bundle = esbuild.buildSync({
  entryPoints: [path.join(root, 'src/lib/stepEnvelope.ts')], bundle: true, write: false,
  format: 'iife', globalName: 'E', target: 'es2020',
}).outputFiles[0].text;

// The sequencer presets, read from App.tsx as they ship.
const app = fs.readFileSync(path.join(root, 'src/App.tsx'), 'utf8');
const start = app.indexOf('const SEQUENCER_PRESETS = [');
const end = app.indexOf('\n];', start);
const presetSrc = app.slice(start + 'const SEQUENCER_PRESETS = '.length, end + 2);

const b = await chromium.launch();
const pg = await b.newPage();
await pg.setContent('<!doctype html><title>check</title>');
await pg.addScriptTag({ content: bundle });
await pg.addScriptTag({ content: `window.PRESETS = ${presetSrc};` });
// Plus one made to retrigger every voice in the middle of its attack, decay and release.
await pg.evaluate(() => {
  const on = new Array(16).fill(true), f = (x) => new Array(16).fill(x);
  const v = (adsr, duration) => ({ name: 'x', type: 'sine', steps: on, pitch: f(60), volume: f(0.8), probability: f(1), duration: f(duration), adsr });
  window.PRESETS.push({ name: 'Retrigger stress', bpm: 150, voices: [
    v({ attack: 0.3, decay: 0.3, sustain: 0.4, release: 0.5 }, 1),
    v({ attack: 0.02, decay: 0.3, sustain: 0.5, release: 0.6 }, 0.5),
    v({ attack: 0.001, decay: 0.01, sustain: 0, release: 0.001 }, 0.05),
    v({ attack: 0, decay: 0, sustain: 1, release: 0 }, 0.3),
  ] });
});

const res = await pg.evaluate(async () => {
  const SR = 48000, LEN_S = 4, STOP_AT = 2.0;

  // The envelope and the stop as they were in App.tsx before this fix.
  function oldStep(param, audioNow, stepVol, noteDuration, adsr) {
    param.cancelScheduledValues(audioNow);
    param.setValueAtTime(0, audioNow);
    param.linearRampToValueAtTime(stepVol, audioNow + adsr.attack);
    param.linearRampToValueAtTime(stepVol * adsr.sustain, audioNow + adsr.attack + adsr.decay);
    param.setValueAtTime(stepVol * adsr.sustain, audioNow + noteDuration - adsr.release);
    param.linearRampToValueAtTime(0, audioNow + noteDuration);
  }
  function oldStop(param, now) { param.setTargetAtTime(0, now, 0.3); }
  const newStep = (param, now, vol, gate, adsr) => window.E.scheduleStepEnvelope(param, now, vol, gate, adsr);
  const newStop = (param, now) => window.E.fadeOutStep(param, now);

  // Deterministic "Math.random" for the probability checks.
  function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

  async function render(preset, mode, stop) {
    const ctx = new OfflineAudioContext(preset.voices.length, SR * LEN_S, SR);
    const merger = ctx.createChannelMerger(preset.voices.length);
    merger.connect(ctx.destination);
    const gains = preset.voices.map((_, i) => {
      const src = ctx.createConstantSource(); const g = ctx.createGain(); g.gain.value = 0;
      src.connect(g); g.connect(merger, 0, i); src.start(); return g;
    });
    const step = 60 / (preset.bpm * 4);
    const random = rng(7);
    const notes = []; // { voice, t, peak, end } with end = when it should be silent
    let exceptions = 0, dead = false, firstError = '';
    const doStep = (s) => {
      if (dead) return;
      const now = ctx.currentTime;
      for (let i = 0; i < preset.voices.length; i++) {
        const v = preset.voices[i];
        const trig = v.steps[s] && random() < (v.probability[s] ?? 1);
        if (!trig) continue;
        const vol = v.volume[s];
        const dur = step * (v.duration[s] ?? 0.5);
        try {
          if (mode === 'old') oldStep(gains[i].gain, now, vol, dur, v.adsr);
          else newStep(gains[i].gain, now, vol, dur, v.adsr);
          const e = mode === 'old' ? now + dur : now + Math.max(0.005, dur) + Math.max(0.005, v.adsr.release);
          notes.push({ voice: i, t: now, peak: vol, end: e });
        } catch (err) {
          exceptions++; firstError = firstError || String(err.message || err);
          // The old tick threw before requestAnimationFrame(tick): the loop stopped.
          if (mode === 'old') { dead = true; return; }
        }
      }
    };
    // The app's tick fires the first step one step after Play.
    let s = 0;
    for (let t = step; t < (stop ? STOP_AT - 0.01 : LEN_S - 0.01); t += step) {
      const at = t, idx = s++ % 16;
      ctx.suspend(at).then(() => { doStep(idx); ctx.resume(); });
    }
    if (stop) ctx.suspend(STOP_AT).then(() => {
      gains.forEach(g => (mode === 'old' ? oldStop : newStop)(g.gain, ctx.currentTime)); ctx.resume();
    });
    const buf = await ctx.startRendering();
    const ch = preset.voices.map((_, i) => buf.getChannelData(i));

    // Notes not released: level at the note's end (+5 ms), if the voice wasn't retriggered by then.
    let stuck = 0, worstDb = -Infinity, judged = 0;
    for (const n of notes) {
      const next = notes.find(m => m.voice === n.voice && m.t > n.t);
      const check = n.end + 0.005;
      if ((next && next.t <= check) || check >= LEN_S || n.peak <= 0) continue;
      judged++;
      const lvl = Math.abs(ch[n.voice][Math.floor(check * SR)]);
      const db = lvl > 0 ? 20 * Math.log10(lvl / n.peak) : -Infinity;
      if (db > worstDb) worstDb = db;
      if (db > -60) stuck++;
    }
    let jump = 0;
    for (const c of ch) for (let k = 1; k < c.length; k++) jump = Math.max(jump, Math.abs(c[k] - c[k - 1]));
    let afterStop = 0;
    if (stop) for (const c of ch) for (let k = Math.floor((STOP_AT + 0.06) * SR); k < c.length; k++) afterStop = Math.max(afterStop, Math.abs(c[k]));
    return { exceptions, firstError, notes: notes.length, judged, stuck, worstDb, jump, afterStop };
  }

  const out = [];
  for (const p of window.PRESETS) {
    const row = { name: p.name };
    for (const mode of ['old', 'new']) {
      const play = await render(p, mode, false);
      const st = await render(p, mode, true);
      row[mode] = { ...play, jump: Math.max(play.jump, st.jump), afterStop: st.afterStop };
    }
    out.push(row);
  }
  return out;
});
await b.close();

const f = (x, d = 3) => (Number.isFinite(x) ? x.toFixed(d) : String(x));
let fail = 0;
const T = { old: { exc: 0, stuck: 0, judged: 0, jump: 0, stop: 0, notes: 0 }, new: { exc: 0, stuck: 0, judged: 0, jump: 0, stop: 0, notes: 0 } };
for (const r of res) {
  for (const m of ['old', 'new']) {
    const x = r[m];
    T[m].exc += x.exceptions; T[m].stuck += x.stuck; T[m].judged += x.judged; T[m].notes += x.notes;
    T[m].jump = Math.max(T[m].jump, x.jump); T[m].stop = Math.max(T[m].stop, x.afterStop);
    console.log(`${r.name.padEnd(16)} ${m}: exceptions ${x.exceptions}, notes played ${x.notes}, unreleased ${x.stuck}/${x.judged} (worst ${f(x.worstDb, 1)} dB), largest sample jump ${f(x.jump)}, level 60 ms after Stop ${f(x.afterStop)}${x.firstError ? `  [${x.firstError}]` : ''}`);
  }
  const n = r.new, why = [];
  if (n.exceptions) why.push('exception');
  if (n.stuck) why.push('note not released to -60 dB');
  if (n.jump > 0.05) why.push(`click (jump ${f(n.jump)} > 0.05)`);
  if (n.afterStop > 0.001) why.push(`still sounding after Stop (${f(n.afterStop)})`);
  if (why.length) { fail++; console.log(`  FAIL ${r.name}: ${why.join(', ')}`); }
}
for (const m of ['old', 'new']) {
  const t = T[m];
  console.log(`TOTAL ${m}: exceptions ${t.exc}, notes played ${t.notes}, unreleased ${t.stuck}/${t.judged}, largest jump ${f(t.jump)}, max level 60 ms after Stop ${f(t.stop)}`);
}
if (fail) { console.log(`${fail} preset(s) failed`); process.exit(1); }
console.log('seq-envelope-check: all presets pass');
