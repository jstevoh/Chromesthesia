// Sound check for the effects (roadmap 1.19), which moved out of App.tsx. Bundles
// src/audio/effectChain.ts (the code the app and Export WAV run) and renders its chains in
// headless Chromium through OfflineAudioContext, next to the effects as App.tsx had them
// (scripts/fixtures/effects-before.mjs):
//   same     every effect, with its sliders at both ends, moved while it sounds, taken off, put
//            back on its fallbacks, and through a Stop: the largest difference between any two
//            samples, which has to be none but for a float's last bits
//   chains   the same for four effects in a row, on each of the three chains, changing patch
//   works    what each effect does to the sound, so that two chains that do nothing can't pass
//   notices  a trim 0.1 dB out: the comparison has to see it
//   cut off  after disconnect(), which a cancelled export calls: silence
// Chromium adds up what meets at a node in no fixed order, and the order rounds the last bit: two
// waves on one delay's time (Reels, Cassette) then differ by up to 0.005 between two renders of
// the same code. So a case that differs is rendered again, both ways, until a pair agrees.
//   node scripts/effects-check.mjs
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const esbuild = require('esbuild');
const ts = require('typescript');

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const bundle = (contents, dir, globalName) => esbuild.buildSync({
  stdin: { contents, resolveDir: path.join(root, dir), loader: 'ts' }, bundle: true, write: false, format: 'iife', globalName, target: 'es2022',
}).outputFiles[0].text;

// Every effect and its sliders, from the lists the app's selectors show.
const app = fs.readFileSync(path.join(root, 'src/App.tsx'), 'utf8');
const at = app.search(/^const EFFECT_PARAMS\b/m), end = app.indexOf('\n};', at);
if (at < 0 || end < 0) throw new Error('EFFECT_PARAMS not found in src/App.tsx');
const sliders = new Function(ts.transpile(`${app.slice(at, end + 3)}\nreturn EFFECT_PARAMS;`))();
const choices = {};
new Function('exports', ts.transpileModule(fs.readFileSync(path.join(root, 'src/lib/choices.ts'), 'utf8'), { compilerOptions: { module: 'commonjs' } }).outputText)(choices);
const slots = Object.fromEntries(['character', 'movement', 'diffusion', 'texture'].map(slot => [slot,
  choices[`${slot.toUpperCase()}_EFFECTS`].map(e => e.id ?? e).filter(id => id !== 'none').map(id => ({ id, params: sliders[id].map(p => p.id) }))]));

const ROUNDING = 2 ** -22; // of full scale: -132 dB
const b = await chromium.launch();
const pg = await b.newPage();
const errs = [];
pg.on('console', m => { if (m.type() !== 'log') errs.push(m.text()); });
pg.on('pageerror', e => errs.push(e.message));
await pg.setContent('<!doctype html><title>check</title>');
await pg.addScriptTag({ content: bundle("export * from './audio/effectChain'; export * from './bounce/offlineClock';", 'src', 'M') });
await pg.addScriptTag({ content: bundle("export * from './effects-before.mjs';", 'scripts/fixtures', 'OLD') });
const res = await pg.evaluate(async ({ slots, ROUNDING }) => {
  const SR = 48000, SECONDS = 2, TICK = 0.05, M = window.M, NONE = { effect: 'none', params: {} };
  const db = (x) => 20 * Math.log10(Math.max(x, 1e-10));

  // The effects' timers run on the render's clock: a swapped reverb waits 150 ms, and rings out.
  let timers = [], time = 0, lastId = 0;
  window.setTimeout = (run, ms) => { timers.push({ id: ++lastId, due: time + ms / 1000, run }); return lastId; };
  window.clearTimeout = (id) => { timers = timers.filter(t => t.id !== id); };

  // A chain as App.tsx built it, and what its effect did with it.
  function oldEffects(ctx, { scannerTrim, sounding }) {
    const noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate), data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const make = (trim) => {
      const names = ['character', 'movement', 'diffusion', 'texture'];
      const refs = names.map(() => ({ current: { input: ctx.createGain(), output: ctx.createGain(), effectNodes: [], currentEffect: 'none' } }));
      refs.forEach(({ current: { input, output } }, i) => { input.connect(output); if (i) refs[i - 1].current.output.connect(input); });
      const output = refs[3].current.output; output.gain.value = trim;
      return {
        input: refs[0].current.input, output,
        set: (settings, playing) => {
          const update = window.OLD.oldUpdate(ctx, playing, { current: noise }, { current: { some: sounding } }, M.every);
          names.forEach((name, i) => update(refs[i], settings[name].effect, settings[name].params, name));
        },
        renew: () => refs.forEach(r => { r.current.currentEffect = ''; }),
        setTrim: (gain, now) => output.gain.setTargetAtTime(gain, now, 0.05),
      };
    };
    return { scanner: make(scannerTrim), drone: make(1), sequencer: make(1) };
  }

  // A chord of saws across the stereo field, and hits. One buffer, because Chromium adds
  // several sources up in no fixed order.
  const tune = new AudioBuffer({ length: SECONDS * SR, sampleRate: SR, numberOfChannels: 2 });
  for (const c of [0, 1]) tune.getChannelData(c).forEach((_, i, d) => {
    const t = i / SR, since = (t + 0.2) % 0.4;
    let v = 0.5 * Math.sin(2 * Math.PI * 90 * t) * Math.exp(-since / 0.05);
    [110, 164.8, 220, 277.2, 1760].forEach((hz, k) => { v += 0.05 * (c ? k + 1 : 5 - k) / 3 * (2 * ((hz * t) % 1) - 1); });
    d[i] = v;
  });
  // `steps` are [second, what to do to the chain]; the first come before any sound.
  async function render(make, { which = 'scanner', steps = [], trim = 1 }) {
    // Impulses and noise are random: the same numbers for both.
    let seed = 7;
    Math.random = () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296;
    const clock = new M.OfflineClock();
    timers = []; time = 0;
    M.setOfflineClock(clock);
    const ctx = new OfflineAudioContext(2, SR * SECONDS, SR);
    // A voice sounds for the first second and the last half, for Swell.
    const effects = make(ctx, { scannerTrim: trim, sounding: () => time < 1 || time > 1.5 }), chain = effects[which];
    chain.output.connect(ctx.destination);
    const source = new AudioBufferSourceNode(ctx, { buffer: tune });
    source.connect(chain.input); source.start();
    const todo = [...steps], act = () => { while (todo.length && todo[0][0] <= time + 1e-6) todo.shift()[1](chain, ctx.currentTime, effects); };
    act();
    for (let k = 1; k * TICK < SECONDS; k++) ctx.suspend(k * TICK).then(() => {
      time = k * TICK;
      clock.advance(time);
      const due = timers.filter(t => t.due <= time); timers = timers.filter(t => t.due > time);
      for (const t of due) t.run();
      act();
      ctx.resume();
    });
    const buffer = await ctx.startRendering();
    return [buffer.getChannelData(0), buffer.getChannelData(1)];
  }
  const difference = (a, b) => { let m = 0; for (const c of [0, 1]) for (let i = 0; i < a[c].length; i++) { const d = Math.abs(a[c][i] - b[c][i]); if (!(d <= m)) m = d; } return m; };
  const rms = (x, from = 0, to = SECONDS) => { let s = 0; for (const c of [0, 1]) for (let i = Math.round(from * SR); i < Math.round(to * SR); i++) s += x[c][i] ** 2; return db(Math.sqrt(s / (2 * (to - from) * SR))); };
  const set = (at, settings, playing = true) => [at, (chain) => chain.set({ character: NONE, movement: NONE, diffusion: NONE, texture: NONE, ...settings }, playing)];

  const all = (ids, v) => Object.fromEntries(ids.map((id, i) => [id, typeof v === 'number' ? v : v[i % v.length]]));
  const cases = [];
  for (const [slot, effects] of Object.entries(slots)) for (const { id, params } of effects) {
    const put = (at, p, playing) => set(at, { [slot]: { effect: id, params: p } }, playing);
    cases.push({ id, name: `${id}, sliders 0 to 100 %`, steps: [put(0, all(params, 0)), put(0.4, all(params, 0.5)), put(0.7, all(params, 1))] });
    // Then taken off, put back with one slider given, stopped, and started again.
    cases.push({ id, name: `${id}, on, off, Stop`, steps: [put(0, all(params, [0.7, 0.35, 0.8, 0.25])), set(0.5, {}), put(0.7, { [params[0]]: 0.4 }), put(1.1, { [params[0]]: 0.4 }, false), put(1.4, {})] });
  }
  const pick = (n, v) => Object.fromEntries(Object.entries(slots).map(([slot, e]) => { const { id, params } = e[n % e.length]; return [slot, { effect: id, params: all(params, v) }]; }));
  const one = pick(1, [0.6, 0.4]), two = pick(4, [0.3, 0.7]);
  for (const which of ['scanner', 'drone', 'sequencer']) cases.push({ name: `${which}: four at once, then four others`, which, steps: [set(0, one), set(0.6, two), set(1.3, one)] });
  cases.push(
    { name: 'a patch with the same effects', steps: [set(0, one), [0.8, c => c.renew()], set(0.8, { ...one, texture: two.texture })] },
    { name: 'one slot changed, three left alone', steps: [set(0, one), set(0.8, { ...one, movement: { ...one.movement, params: { ...one.movement.params, rate: 0.9 } } })] },
    { name: 'trim moved', trim: 0.5, steps: [set(0, one), [0.8, (c, now) => c.setTrim(1.6, now)]] },
    { name: 'empty', steps: [] },
  );

  const same = [], works = [], dry = await render(M.buildEffects, { steps: [] });
  for (const c of cases) {
    const nows = [], befores = [];
    let diff = Infinity;
    while (diff > ROUNDING && nows.length < 24) {
      nows.push(await render(M.buildEffects, c)); befores.push(await render(oldEffects, c));
      const [now, before] = [nows.at(-1), befores.at(-1)];
      diff = Math.min(diff, ...befores.map(b => difference(now, b)), ...nows.map(n => difference(n, before)));
    }
    const [now] = nows;
    same.push({ name: c.name, diff, tries: nows.length, level: rms(now), before: rms(befores[0]) });
    if (c.id && c.name.endsWith('%')) works.push({ id: c.id, off: db(difference(now, dry)) });
  }
  const loud = { trim: 1, steps: [set(0, one)] }, cut = await render(M.buildEffects, { steps: [set(0, one), [1, (_, __, effects) => effects.disconnect()]] });
  return {
    same, works,
    notices: difference(await render(M.buildEffects, loud), await render(M.buildEffects, { ...loud, trim: 10 ** (0.1 / 20) })),
    cutOff: [rms(cut, 0, 1), rms(cut, 1.01)],
  };
}, { slots, ROUNDING });
await b.close();

const fails = [], need = (ok, what) => { if (!ok) fails.push(what); };
const f = (x) => x.toFixed(1).padStart(7);
console.log('Largest difference from the effects as they were, and the level (dB):');
for (const { name, diff, tries, level, before } of res.same) {
  console.log(`  ${name.padEnd(40)} ${(diff ? diff.toExponential(1) : '0').padEnd(8)} before ${f(before)}  now ${f(level)}${tries > 1 ? `  (pair ${tries})` : ''}`);
  need(diff <= ROUNDING, `${name}: samples differ by up to ${diff}`);
  need(level > -60, `${name}: silent (${f(level)} dB)`);
}
console.log(`What each effect changes, at most (dB): ${res.works.map(w => `${w.id} ${w.off.toFixed(0)}`).join(', ')}`);
for (const w of res.works) need(w.off > -40, `${w.id} does nothing`);
need(res.works.length === 24, `${res.works.length} effects found, not 24 (the check is broken)`);
console.log(`A trim 0.1 dB out differs by ${res.notices.toFixed(4)}`);
need(res.notices > 0.001, 'the comparison misses a 0.1 dB change');
console.log(`disconnect(): ${f(res.cutOff[0])} → ${f(res.cutOff[1])} dB`);
need(res.cutOff[0] > -60 && res.cutOff[1] < -100, 'disconnect() leaves sound');
need(!errs.length, `the page complained: ${errs.slice(0, 3).join(' | ')}`);
if (fails.length) { console.error(`\nFAIL\n- ${fails.join('\n- ')}`); process.exit(1); }
console.log('\nOK: the effects sound the same as they did inside App.tsx');
