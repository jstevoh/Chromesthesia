// Sound check for the scanner's attack and decay (PLAN 10, roadmap 1.09).
// Bundles src/audio/scannerEnvelope.ts (the code the scanner runs) and plays one voice's
// gate in headless Chromium through an OfflineAudioContext, with the scan loop emulated
// by suspending the render at each frame, at 60 and at 15 frames a second. Each case runs
// with the scan loop's old envelope (copied below as it was) and with the new one. The
// voice is a constant 1 through its gains, so the output is the note's envelope.
// It measures, per case:
//   - the attack: seconds from the gate opening to 90 % of the peak, against 90 % of what
//     the slider asks for (the attack is a straight line);
//   - the peak, against the picture's level;
//   - the decay: seconds from the end of the attack until 90 % of the way down to sustain;
//   - the sustain level, and the level 50 ms after the release ends;
// and, over gates that open and close in the middle of every stage while the picture's
// level and sustain move, the largest step between two samples (a click).
//   node scripts/scanner-envelope-check.mjs
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const esbuild = require('esbuild');

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const bundle = esbuild.buildSync({
  entryPoints: [path.join(root, 'src/audio/scannerEnvelope.ts')], bundle: true, write: false,
  format: 'iife', globalName: 'S', target: 'es2020',
}).outputFiles[0].text;

const b = await chromium.launch();
const pg = await b.newPage();
await pg.setContent('<!doctype html><title>check</title>');
await pg.addScriptTag({ content: bundle });

const res = await pg.evaluate(async () => {
  const S = window.S, SR = 48000;

  // The scan loop's envelope as it was in App.tsx before this fix, on one gain.
  const oldVoice = (ctx, input) => {
    const g = ctx.createGain(); g.gain.value = 0; input.connect(g);
    let on = false;
    return { out: g, frame(now, gate, level, a, tr) {
      const p = g.gain;
      if (gate && !on) {
        on = true;
        const at = Math.max(0.03, a.attack * tr.attack * 2), de = Math.max(0.02, a.decay * tr.decay * 2);
        const su = Math.max(0.1, a.sustain * tr.sustain);
        p.cancelScheduledValues(now); p.setValueAtTime(p.value, now);
        p.linearRampToValueAtTime(level, now + at); p.linearRampToValueAtTime(level * su, now + at + de);
      } else if (!gate && on) {
        on = false;
        p.cancelScheduledValues(now); p.setValueAtTime(p.value, now);
        p.linearRampToValueAtTime(0, now + Math.max(0.05, a.release * tr.release * 3));
      } else if (gate) p.setTargetAtTime(level * Math.max(0.1, a.sustain * tr.sustain), now, 0.08);
    } };
  };
  // As the scan loop does it now.
  const newVoice = (ctx, input) => {
    const g = ctx.createGain(), e = ctx.createGain(); g.gain.value = 0;
    const env = new S.GateEnvelope(e.gain); input.connect(g); g.connect(e);
    let on = false;
    return { out: e, frame(now, gate, level, a, tr) {
      const t = now + S.ENVELOPE_LEAD, times = S.envelopeTimes(a, tr);
      if (gate) {
        S.setVoiceLevel(g.gain, t, level, !on, env.levelAt(t));
        if (!on) env.open(t, times); else env.track(t, times.sustain);
      } else if (on) env.close(t, times.release);
      on = gate;
    } };
  };

  async function render(make, seconds, fps, at) {
    const ctx = new OfflineAudioContext(1, Math.ceil(SR * seconds), SR);
    const src = ctx.createConstantSource(); src.start();
    const v = make(ctx, src); v.out.connect(ctx.destination);
    for (let k = 1; k / fps < seconds - 0.01; k++) ctx.suspend(k / fps).then(() => {
      const t = ctx.currentTime, f = at(t);
      v.frame(t, f.gate, f.level, f.adsr, f.trait); ctx.resume();
    });
    return (await ctx.startRendering()).getChannelData(0);
  }
  const first = (x, from, ok) => { for (let i = Math.max(0, Math.floor(from * SR)); i < x.length; i++) if (ok(x[i])) return i / SR; return NaN; };

  const LEVEL = 0.8, T1 = { attack: 1, decay: 1, sustain: 1, release: 1 };
  const cases = [
    ['Default sliders', { attack: 0.1, decay: 0.2, sustain: 0.5, release: 0.1 }],
    ['Attack 0.5', { attack: 0.5, decay: 0.2, sustain: 0.5, release: 0.1 }],
    ['Attack 1', { attack: 1, decay: 0.2, sustain: 0.5, release: 0.1 }],
    ['Decay 0.5', { attack: 0, decay: 0.5, sustain: 0.3, release: 0.1 }],
    ['Decay 1', { attack: 0, decay: 1, sustain: 0.3, release: 0.1 }],
    ['Pluck', { attack: 0, decay: 0.1, sustain: 0, release: 0.1 }],
    ['Patch at attack 10', { attack: 10, decay: 5, sustain: 0.8, release: 0.1 }],
  ];
  const out = { cases: [], jumps: {} };
  await Promise.all(cases.flatMap(([name, adsr], n) => [60, 15].map(async (fps, m) => {
    const w = S.envelopeTimes(adsr, T1);
    const open = Math.ceil(0.1 * fps) / fps, hold = w.attack + w.decay + 0.8;
    const close = Math.ceil((open + hold) * fps) / fps;
    const row = { name, fps, want: { attack90: 0.9 * w.attack, decay90: w.decay * Math.log(10) / 4, sustain: w.sustain } };
    for (const [k, make] of [['old', oldVoice], ['new', newVoice]]) {
      const x = await render(make, close + w.release + 0.25, fps, t => ({ gate: t > open - 1e-6 && t < close - 1e-6, level: LEVEL, adsr, trait: T1 }));
      let peak = 0; for (const s of x) peak = Math.max(peak, s);
      const sus = x[Math.floor((close - 0.01) * SR)], top = open + w.attack;
      row[k] = {
        attack90: first(x, open, s => s >= 0.9 * peak) - open, peak: peak / LEVEL,
        decay90: first(x, top, s => s <= sus + 0.1 * (LEVEL - sus)) - top,
        sustain: sus / LEVEL, after: x[Math.floor((close + w.release + 0.05 + 0.01) * SR)] / LEVEL,
      };
    }
    out.cases[n * 2 + m] = row;
  })));

  // Gates cut short in the attack, the decay, the sustain and the release, over a moving
  // picture. The fastest a voice may move by design is the 30 ms attack.
  const adsr = { attack: 0.15, decay: 0.2, sustain: 0.6, release: 0.12 };
  const edges = [0.1, 0.2, 0.3, 0.75, 0.9, 1.0, 1.05, 2.0, 2.1, 2.13, 2.6, 3.4];
  for (const fps of [60, 15]) for (const [k, make] of [['old', oldVoice], ['new', newVoice]]) {
    const x = await render(make, 4, fps, t => ({
      gate: edges.filter(e => e <= t).length % 2 === 1, level: 0.6 + 0.3 * Math.sin(t * 9), adsr,
      trait: { attack: 1, decay: 1, sustain: 0.6 + 0.4 * Math.sin(t * 13), release: 1 },
    }));
    let j = 0; for (let i = 1; i < x.length; i++) j = Math.max(j, Math.abs(x[i] - x[i - 1]));
    out.jumps[`${k}@${fps}`] = j;
  }
  return out;
});
await b.close();

const f = (x) => (Number.isFinite(x) ? x.toFixed(3) : '-');
const fails = [];
for (const r of res.cases) {
  console.log(`${r.name} @ ${r.fps} fps`.padEnd(28), ['attack90', 'peak', 'decay90', 'sustain', 'after'].map(k =>
    `${k} ${f(r.old[k])} -> ${f(r.new[k])}${r.want[k] !== undefined ? ` (want ${f(r.want[k])})` : ''}`).join('  '));
  const n = r.new, tag = `${r.name} @ ${r.fps} fps`;
  // 20 ms: the 10 ms the envelope is scheduled ahead, and a margin.
  if (!(Math.abs(n.attack90 - r.want.attack90) <= 0.02)) fails.push(`${tag}: attack ${f(n.attack90)} s, want ${f(r.want.attack90)}`);
  if (!(Math.abs(n.decay90 - r.want.decay90) <= 0.02)) fails.push(`${tag}: decay ${f(n.decay90)} s, want ${f(r.want.decay90)}`);
  if (!(n.peak > 0.98 && n.peak < 1.001)) fails.push(`${tag}: peak ${f(n.peak)} of the picture's level`);
  if (!(Math.abs(n.sustain - r.want.sustain) < 0.02)) fails.push(`${tag}: sustain ${f(n.sustain)}, want ${f(r.want.sustain)}`);
  if (!(Math.abs(n.after) < 0.001)) fails.push(`${tag}: ${f(n.after)} left after the release`);
}
console.log('largest step between samples', Object.entries(res.jumps).map(([k, v]) => `${k} ${v.toFixed(5)}`).join('  '));
for (const [k, v] of Object.entries(res.jumps)) if (k.startsWith('new') && v > 0.003) fails.push(`${k}: a step of ${v.toFixed(4)} between two samples`);
if (fails.length) { console.error('FAIL\n' + fails.join('\n')); process.exit(1); }
console.log('PASS');
