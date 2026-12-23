// Sound check for the four effect sliders that did nothing (roadmap 1.49): Doubler's Detune,
// Cassette's Wow, Broken's Mix and Collage's Density. Bundles src/audio/effectNodes.ts (the
// code the app runs), reads the patches from App.tsx, and renders in headless Chromium
// through OfflineAudioContext, next to the effects as they were (copied below):
//   sliders  each slider at 0, its default, and 1: the pitch bend of a 440 Hz sine in cents,
//            the distortion of a 220 Hz one, the echoes of a click; and the level
//   neutral  the setting that should leave the old sound alone, against the old effect
//   patches  every patch that uses one of the effects, a chord through them, old and new:
//            how far the level moved and how far the pitch bends
//   moves    a slider dragged from 0 to 1 while a sine plays: the largest jump between
//            samples, next to the largest with it standing still
//   mix      Drive, Fuzz and Crush (roadmap 1.61) at an even mix, sines from 110 to 3520 Hz:
//            how much of each the clean and the distorted sound cancel between them. At 100 %
//            they must be the old effects still. Then every patch with one, old and new
//   node scripts/dead-sliders-check.mjs
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const esbuild = require('esbuild');

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const bundle = esbuild.buildSync({
  stdin: { contents: "export * from './effectNodes'; export * from './effectSettings';", resolveDir: path.join(root, 'src/audio'), loader: 'ts' },
  bundle: true, write: false, format: 'iife', globalName: 'E', target: 'es2020',
}).outputFiles[0].text;

// Every patch's effects, as text: "xEffect: 'name' as const" and its "xParams: { ... }".
const app = fs.readFileSync(path.join(root, 'src/App.tsx'), 'utf8');
const MINE = ['doubler', 'collage', 'cassette', 'broken'];
const MIXED = ['drive', 'fuzz', 'crush'];
const patches = [], mixed = [];
let patch = null;
for (const line of app.split('\n')) {
  const name = line.match(/^\s+name: ['"](.+?)['"],/);
  if (name) patch = { name: name[1], effects: {} };
  if (!patch) continue;
  for (const [, slot, effect] of line.matchAll(/(movement|diffusion|texture)Effect: '(\w+)' as const/g)) if (MINE.includes(effect)) patch.effects[slot] = { effect };
  const character = line.match(/characterEffect: '(\w+)' as const/)?.[1];
  if (character) patch.character = character;
  const own = line.match(/^\s+characterParams: (\{.*?\}),/);
  if (own && MIXED.includes(patch.character)) mixed.push({ name: patch.name, effect: patch.character, params: new Function(`return ${own[1]}`)() });
  const params = line.match(/^\s+(movement|diffusion|texture)Params: (\{.*?\}),/);
  const at = params && patch.effects[params[1]];
  if (at) { at.params = new Function(`return ${params[2]}`)(); if (!patches.includes(patch)) patches.push(patch); }
}

const b = await chromium.launch();
const pg = await b.newPage();
await pg.setContent('<!doctype html><title>check</title>');
await pg.addScriptTag({ content: bundle });
const res = await pg.evaluate(async ({ patches, mixed }) => {
  const SR = 48000, E = window.E;
  const db = (x) => 20 * Math.log10(Math.max(x, 1e-10));
  const rms = (d, from = SR / 2) => { let s = 0; for (let i = from; i < d.length; i++) s += d[i] ** 2; return Math.sqrt(s / (d.length - from)); };
  // The same hiss for both, so only the sliders differ.
  let seed = 1;
  const noise = new AudioBuffer({ length: SR, sampleRate: SR, numberOfChannels: 1 });
  noise.getChannelData(0).forEach((_, i, d) => { d[i] = ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 2147483648) - 1; });

  // The effects as they were on main before this fix.
  const OLD = {
    doubler: (ctx, p, input, output) => {
      const delay = new DelayNode(ctx, { delayTime: 0.01 + p.delay * 0.04 }), dry = new GainNode(ctx, { gain: 1 - p.mix }), wet = new GainNode(ctx, { gain: p.mix });
      input.connect(dry).connect(output); input.connect(delay).connect(wet).connect(output);
    },
    collage: (ctx, p, input, output) => {
      [0.089, 0.144, 0.233, 0.377, 0.610].forEach((t, i) => input.connect(new DelayNode(ctx, { maxDelayTime: 5, delayTime: t * (0.5 + p.spread * 1.5) })).connect(new GainNode(ctx, { gain: (0.25 * p.mix) / (i + 1) })).connect(output));
      input.connect(new GainNode(ctx, { gain: 0.6 })).connect(output);
    },
    cassette: (ctx, p, input, output) => {
      const hiss = new AudioBufferSourceNode(ctx, { buffer: noise, loop: true });
      hiss.connect(new BiquadFilterNode(ctx, { type: 'highpass', frequency: 4000 })).connect(new GainNode(ctx, { gain: 0.008 * p.noise })).connect(output); hiss.start();
      input.connect(new BiquadFilterNode(ctx, { type: 'highpass', frequency: 60 + p.bandwidth * 100 })).connect(new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 6000 - p.bandwidth * 3000 })).connect(output);
    },
    broken: (ctx, p, input, output) => {
      const n = Math.floor(3 + (1 - p.bitDepth) * 12), curve = new Float32Array(8192).map((_, i) => Math.round(((i * 2) / 8192 - 1) * n) / n);
      input.connect(new WaveShaperNode(ctx, { curve, oversample: '2x' })).connect(new GainNode(ctx, { gain: 0.8 })).connect(output);
    },
  };
  const tanh = (k) => new Float32Array(8192).map((_, i) => Math.tanh(k * ((i * 2) / 8192 - 1)));
  const oldMix = (ctx, input, output, mix, ...way) => {
    input.connect(new GainNode(ctx, { gain: 1 - mix })).connect(output);
    [input, ...way, new GainNode(ctx, { gain: mix }), output].reduce((a, n) => a.connect(n));
  };
  Object.assign(OLD, {
    drive: (ctx, p, input, output) => oldMix(ctx, input, output, p.mix, new GainNode(ctx, { gain: 1 + p.drive * 5 }), new WaveShaperNode(ctx, { curve: tanh(2 + p.drive * 8), oversample: '4x' }),
      new BiquadFilterNode(ctx, { frequency: 1000 + p.tone * 10000, Q: 0.7 }), new GainNode(ctx, { gain: 0.7 / (1 + p.drive * 2) })),
    fuzz: (ctx, p, input, output) => oldMix(ctx, input, output, p.mix, new GainNode(ctx, { gain: 1 + p.fuzz * 3 }), new WaveShaperNode(ctx, { curve: tanh(5 + p.fuzz * 25), oversample: '4x' }),
      new BiquadFilterNode(ctx, { frequency: 1000 + p.tone * 9000 }), new GainNode(ctx, { gain: 0.5 / (1 + p.fuzz) })),
    crush: (ctx, p, input, output) => {
      const n = Math.floor(3 + (1 - p.bitDepth) * 8), curve = new Float32Array(8192).map((_, i) => Math.round(((i * 2) / 8192 - 1) * n) / n);
      oldMix(ctx, input, output, p.mix, new WaveShaperNode(ctx, { curve: tanh(1 + p.saturation * 5), oversample: '2x' }), new WaveShaperNode(ctx, { curve, oversample: '2x' }), new GainNode(ctx, { gain: 0.7 }));
    },
  });
  const make = { new: (ctx, effect, p, i, o) => E.buildEffect(ctx, effect, p, i, o, noise), old: (ctx, effect, p, i, o) => OLD[effect](ctx, p, i, o) };
  const tone = (hz, level) => (ctx, to) => { const o = new OscillatorNode(ctx, { frequency: hz }); o.connect(new GainNode(ctx, { gain: level })).connect(to); o.start(); };
  const chord = (ctx, to) => [110, 164.8, 220, 277.2, 329.6].forEach(hz => { const o = new OscillatorNode(ctx, { type: 'triangle', frequency: hz }); o.connect(new GainNode(ctx, { gain: 0.12 })).connect(to); o.start(); });
  const hiss = (ctx, to) => { const s = new AudioBufferSourceNode(ctx, { buffer: noise, loop: true }); s.connect(new GainNode(ctx, { gain: 0.2 })).connect(to); s.start(); };
  const click = (ctx, to) => { const x = new AudioBuffer({ length: 1, sampleRate: SR }); x.getChannelData(0)[0] = 1; const s = new AudioBufferSourceNode(ctx, { buffer: x }); s.connect(to); s.start(); };
  const render = async (how, effects, source, seconds = 6, during) => {
    const ctx = new OfflineAudioContext(1, SR * seconds, SR);
    let at = ctx.createGain(); source(ctx, at);
    let nodes, input;
    for (const { effect, params } of effects) { const out = ctx.createGain(); input = at; nodes = make[how](ctx, effect, params, at, out); at = out; }
    at.connect(ctx.destination);
    during?.(ctx, nodes, input);
    return (await ctx.startRendering()).getChannelData(0);
  };
  // The furthest a sine's pitch gets from `hz`, in cents, over 20 ms windows of its phase.
  const bend = (d, hz) => {
    const phase = [], N = SR / 50;
    for (let a = SR / 2; a + N <= d.length; a += N) {
      let re = 0, im = 0;
      for (let i = a; i < a + N; i++) { const w = 0.5 - 0.5 * Math.cos(2 * Math.PI * (i - a) / N); re += w * d[i] * Math.cos(2 * Math.PI * hz * i / SR); im -= w * d[i] * Math.sin(2 * Math.PI * hz * i / SR); }
      phase.push(Math.atan2(im, re));
    }
    let most = 0;
    for (let i = 1; i < phase.length; i++) {
      let step = phase[i] - phase[i - 1]; step -= 2 * Math.PI * Math.round(step / (2 * Math.PI));
      most = Math.max(most, Math.abs(1200 * Math.log2(1 + step / (2 * Math.PI * N / SR) / hz)));
    }
    return most;
  };
  // What is left of a sine once its own frequency is taken out, against it, in dB.
  const distortion = (d, hz) => {
    let re = 0, im = 0; const n = SR * 5, o = SR / 2;
    for (let i = 0; i < n; i++) { re += d[o + i] * Math.cos(2 * Math.PI * hz * i / SR); im += d[o + i] * Math.sin(2 * Math.PI * hz * i / SR); }
    re *= 2 / n; im *= 2 / n; let left = 0;
    for (let i = 0; i < n; i++) left += (d[o + i] - re * Math.cos(2 * Math.PI * hz * i / SR) - im * Math.sin(2 * Math.PI * hz * i / SR)) ** 2;
    return 10 * Math.log10(left / n / ((re * re + im * im) / 2));
  };
  const jump = (d, from, to) => { let m = 0; for (let i = from; i < to; i++) m = Math.max(m, Math.abs(d[i] - 2 * d[i - 1] + d[i - 2])); return m; };

  const SLIDERS = [
    { effect: 'doubler', id: 'detune', usual: 0.3, neutral: 0, params: { delay: 0.5, mix: 1 }, source: tone(440, 0.3), unit: 'cents', read: d => bend(d, 440) },
    { effect: 'cassette', id: 'wow', usual: 0.3, neutral: 0, params: { bandwidth: 0.5, noise: 0 }, source: tone(440, 0.3), unit: 'cents', read: d => bend(d, 440) },
    { effect: 'broken', id: 'mix', usual: 0.8, neutral: 1, params: { bitDepth: 0.5 }, source: tone(220, 0.3), unit: 'dB distortion', read: d => distortion(d, 220) },
    { effect: 'collage', id: 'density', usual: 0.5, neutral: 0.5, params: { spread: 0.5, mix: 0.5 }, source: click, unit: 'echoes', read: d => d.reduce((n, x, i) => n + (Math.abs(x) > 1e-3 && !(Math.abs(d[i - 1]) > 1e-3) ? 1 : 0), 0) - 1 },
  ];
  const sliders = [];
  for (const s of SLIDERS) {
    const r = { effect: s.effect, id: s.id, unit: s.unit, usual: s.usual, before: [], after: [], level: [] };
    for (const v of [0, s.usual, 1]) {
      const effects = [{ effect: s.effect, params: { ...s.params, [s.id]: v } }];
      r.before.push(s.read(await render('old', effects, s.source)));
      r.after.push(s.read(await render('new', effects, s.source)));
      const steady = s.effect === 'collage' ? hiss : s.source;
      r.level.push(db(rms(await render('new', effects, steady))) - db(rms(await render('old', effects, steady))));
    }
    // Cassette's tape is 5 ms long, so the old sound is that much later.
    const effects = [{ effect: s.effect, params: { ...s.params, noise: 0.3, [s.id]: s.neutral } }], late = s.effect === 'cassette' ? SR * 0.005 : 0;
    if (late) effects[0].params.noise = 0;
    const was = await render('old', effects, chord), now = await render('new', effects, chord);
    r.neutral = s.neutral; r.off = db(rms(now.slice(late).map((x, i) => x - was[i])) / rms(was));

    // Dragged from 0 to 1 in 1 % steps over a second, as the app moves it, on a 220 Hz sine.
    const at = (v) => ({ ...s.params, noise: 0, [s.id]: v });
    const drag = await render('new', [{ effect: s.effect, params: at(0) }], tone(220, 0.3), 4, (ctx, nodes, input) => {
      for (let k = 1; k <= 100; k++) ctx.suspend(1 + k / 100).then(() => { E.moveEffect(ctx, s.effect, nodes, input, at((k - 1) / 100), at(k / 100), {}); ctx.resume(); });
    });
    const still = await render('new', [{ effect: s.effect, params: at(1) }], tone(220, 0.3), 4);
    r.drag = jump(drag, SR, SR * 3); r.still = jump(still, SR, SR * 3);
    sliders.push(r);
  }

  const rows = [];
  for (const p of patches) {
    const effects = Object.values(p.effects), quiet = effects.map(e => ({ ...e, params: { ...e.params, noise: 0 } }));
    const was = db(rms(await render('old', effects, chord))), now = db(rms(await render('new', effects, chord)));
    const wet = quiet.map(e => e.effect === 'doubler' ? { ...e, params: { ...e.params, mix: 1 } } : e).filter(e => e.effect !== 'collage');
    rows.push({ name: p.name, effects: effects.map(e => `${e.effect} ${e.params.detune ?? e.params.wow ?? e.params.density ?? e.params.mix}`).join(', '), was, now, cents: wet.length ? bend(await render('new', wet, tone(440, 0.3)), 440) : 0 });
  }
  // The level of a sine at its own frequency.
  const at = (d, hz) => {
    let re = 0, im = 0; const n = SR / 2;
    for (let i = 0; i < n; i++) { re += d[n + i] * Math.cos(2 * Math.PI * hz * i / SR); im += d[n + i] * Math.sin(2 * Math.PI * hz * i / SR); }
    return 2 * Math.hypot(re, im) / n;
  };
  const mixes = [];
  for (const [effect, params] of Object.entries({ drive: { drive: 0.5, tone: 0.7 }, fuzz: { fuzz: 0.5, tone: 0.6 }, crush: { bitDepth: 0.5, saturation: 0.3 } })) {
    const r = { effect, old: { db: 0 }, new: { db: 0 } };
    // Drive and Fuzz are far louder than the clean sound; the even mix is the one where the
    // two are as loud as each other, which is where they can cancel.
    for (let hz = 110; hz < 3600; hz *= 2 ** (1 / 3)) {
      const wave = Math.round(hz / 2) * 2, sine = tone(wave, 0.4), sound = (how, mix) => render(how, [{ effect, params: { ...params, mix } }], sine, 1);
      const [clean, wet] = [at(await sound('old', 0), wave), at(await sound('old', 1), wave)], even = clean / (clean + wet);
      for (const how of ['old', 'new']) {
        const lost = db(at(await sound(how, even), wave)) - db(clean * (1 - even) + wet * even);
        if (lost < r[how].db) r[how] = { db: lost, hz: wave };
      }
    }
    const [was, now] = [await render('old', [{ effect, params: { ...params, mix: 1 } }], chord, 2), await render('new', [{ effect, params: { ...params, mix: 1 } }], chord, 2)];
    r.off = db(rms(now.map((x, i) => x - was[i])) / rms(was));
    mixes.push(r);
  }
  const mixRows = [];
  for (const { name, effect, params } of mixed) {
    const p = { mix: effect === 'drive' ? 1 : 0.8, tone: effect === 'drive' ? 0.7 : 0.6, saturation: 0.3, bitDepth: 0.5, ...params };
    mixRows.push({ name, effect, mix: p.mix, was: db(rms(await render('old', [{ effect, params: p }], chord, 2))), now: db(rms(await render('new', [{ effect, params: p }], chord, 2))) });
  }
  return { sliders, rows, mixes, mixRows };
}, { patches, mixed });
await b.close();

const fails = [], f = (x) => x.toFixed(1);
console.log('slider               at 0 / default / 1: before -> after');
for (const s of res.sliders) {
  const name = `${s.effect} / ${s.id}`;
  console.log(`${name.padEnd(20)} ${s.before.map(f).join(' / ')} -> ${s.after.map(f).join(' / ')} ${s.unit}; level against before ${s.level.map(f).join(' / ')} dB`);
  console.log(`${''.padEnd(20)} at ${s.neutral} it differs from the old effect by ${f(s.off)} dB; dragged, largest jump ${s.drag.toFixed(4)} (still ${s.still.toFixed(4)})`);
  if (!(s.after[1] > s.after[0] + 0.5 && s.after[2] > s.after[1] + 0.5)) fails.push(`${name} does not rise with its slider`);
  if (s.level.some(x => Math.abs(x) > 2.5)) fails.push(`${name} changes the level`);
  if (s.off > -60) fails.push(`${name} at ${s.neutral} is not the old sound`);
  if (s.drag > Math.max(s.still * 1.5, 0.002)) fails.push(`${name} clicks when dragged`);
}
const want = { 'doubler/detune': [0, 7.5, 25], 'cassette/wow': [0, 10.5, 35], 'collage/density': [1, 5, 10] };
for (const s of res.sliders) for (const [i, w] of (want[`${s.effect}/${s.id}`] ?? []).entries())
  if (Math.abs(s.after[i] - w) > (s.unit === 'echoes' ? 0 : 0.5 + w * 0.12)) fails.push(`${s.effect} / ${s.id}: ${f(s.after[i])} ${s.unit}, wanted ${w}`);
console.log(`\n${'patch'.padEnd(24)} level dB: before  after  change   bend`);
for (const r of res.rows) {
  console.log(`${r.name.padEnd(24)} ${f(r.was).padStart(16)} ${f(r.now).padStart(6)} ${f(r.now - r.was).padStart(7)}  ${f(r.cents).padStart(4)} cents  (${r.effects})`);
  if (Math.abs(r.now - r.was) > 2) fails.push(`${r.name} is ${f(r.now - r.was)} dB from where it was`);
  if (r.cents > 20) fails.push(`${r.name} bends by ${f(r.cents)} cents`);
}
console.log('\nan even mix cancels at most, 110 to 3520 Hz: before -> after');
for (const m of res.mixes) {
  console.log(`${m.effect.padEnd(8)} ${f(m.old.db)} dB (${m.old.hz} Hz) -> ${f(m.new.db)} dB${m.new.hz ? ` (${m.new.hz} Hz)` : ''}; at 100 % it differs from the old effect by ${f(m.off)} dB`);
  if (m.new.db < -2) fails.push(`${m.effect}: the clean and the distorted sound cancel by ${f(m.new.db)} dB at ${m.new.hz} Hz`);
  if (m.off > -60) fails.push(`${m.effect} at 100 % is not the old sound`);
}
for (const r of res.mixRows) {
  console.log(`${r.name.padEnd(24)} ${f(r.was).padStart(16)} ${f(r.now).padStart(6)} ${f(r.now - r.was).padStart(7)}  (${r.effect}, mix ${r.mix})`);
  if (Math.abs(r.now - r.was) > 3) fails.push(`${r.name} is ${f(r.now - r.was)} dB from where it was`);
}
if (res.mixRows.length < 5) fails.push(`only ${res.mixRows.length} patches with Drive, Fuzz or Crush found`);
if (res.rows.length < 10) fails.push(`only ${res.rows.length} patches found`);
if (fails.length) { console.error(`FAIL (${fails.length})\n${fails.join('\n')}`); process.exit(1); }
console.log('PASS');
