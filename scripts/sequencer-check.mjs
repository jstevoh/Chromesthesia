// Sound check for the Poly Sequencer (roadmap 1.21), which moved out of App.tsx. Bundles
// src/audio/sequencer.ts (the code the app and Export WAV run) and renders it in headless
// Chromium through OfflineAudioContext, next to the sequencer as App.tsx had it
// (scripts/fixtures/sequencer-before.mjs), both stepped by src/lib/stepScheduler.ts:
//   same     every sequencer preset, the Rack's included, then each setting moved while it plays,
//            a Stop, a previewed step: the largest difference between any two samples, which has
//            to be none but for a float's last bits, and the steps Generative mode leaves
//   works    what each setting does to the sound, so that two that do nothing can't pass
//   notices  a level 0.1 dB out, and steps one sample late: the comparison has to see both
//   cut off  after disconnect(), which a cancelled export calls: silence
// Chromium adds up what meets at a node in no fixed order, and the order rounds the last bit. So
// a case that differs is rendered again, both ways, until a pair agrees.
//   node scripts/sequencer-check.mjs
import path from 'node:path';
import { chromium, esbuild, load, root } from './patch-app.mjs';

const build = (o) => esbuild.buildSync({ bundle: true, write: false, format: 'iife', target: 'es2022', ...o }).outputFiles[0].text;
// The Rack's worklet, which Vite turns into a file with an address.
const worklet = { name: 'worklet', setup(b) {
  b.onResolve({ filter: /\?worker&url$/ }, () => ({ path: 'rack', namespace: 'worklet' }));
  b.onLoad({ filter: /.*/, namespace: 'worklet' }, () => ({ contents: 'export default window.WORKLET;' }));
} };
const bundle = async (contents, dir, globalName) => (await esbuild.build({
  stdin: { contents, resolveDir: path.join(root, dir), loader: 'ts' }, plugins: [worklet], bundle: true, write: false, format: 'iife', globalName, target: 'es2022',
})).outputFiles[0].text;

const { SEQUENCES } = load('presets/index.ts');
const ROUNDING = 2 ** -22; // of full scale: -132 dB
const b = await chromium.launch();
const pg = await b.newPage();
const errs = [];
pg.on('console', m => { if (m.type() !== 'log') errs.push(m.text()); });
pg.on('pageerror', e => errs.push(e.message));
// A worklet needs a secure page, which localhost is.
await pg.route('http://localhost/', r => r.fulfill({ contentType: 'text/html', body: '<!doctype html><title>check</title>' }));
await pg.goto('http://localhost/');
await pg.evaluate(code => { window.WORKLET = URL.createObjectURL(new Blob([code], { type: 'text/javascript' })); }, build({ entryPoints: [path.join(root, 'src/rack/rack.worklet.ts')] }));
await pg.addScriptTag({ content: await bundle(`export * from './audio/sequencer'; export { BUS_BUDGET } from './audio/headroom'; export * from './rack/section'; export { SEQ_DIALS } from './rack/bank';
  export * from './lib/perceptual'; export * from './lib/stepEnvelope'; export * from './lib/stepScheduler'; export * from './bounce/offlineClock';`, 'src', 'M') });
await pg.addScriptTag({ content: await bundle("export * from './sequencer-before.mjs';", 'scripts/fixtures', 'OLD') });
const res = await pg.evaluate(async ({ SEQUENCES, ROUNDING }) => {
  const SR = 48000, SECONDS = 2, M = window.M;
  const db = (x) => 20 * Math.log10(Math.max(x, 1e-10));
  const PENTATONIC = [0, 2, 4, 7, 9], full = (x) => new Array(16).fill(x);
  /** A preset's voices as App.tsx puts them in its state. */
  const voicesOf = (preset) => preset.voices.map(v => ({ ...v, probability: v.probability ?? full(1), duration: v.duration ?? full(0.5) }));

  // What App.tsx does with each: the old code, and the new one behind the same handles.
  const before = (ctx, app, effects, to) => window.OLD.oldSequencer(ctx, M, app, effects, to);
  const now = (ctx, app, effects, to) => {
    const seq = M.buildSequencer(ctx, { level: app.level, waves: app.voices.map(v => v.type), effects, to });
    const settings = () => ({ volumes: app.volumes, bpm: app.bpm, scale: app.link ? app.scale : null });
    return {
      level: (at) => seq.setLevel(app.level, at),
      rack: () => seq.setRack(app.voices.map(v => v.type), app.dials),
      stop: (at) => seq.stop(at),
      step: (step, at) => {
        if (app.generative) app.setVoices(M.mutateStep(app.voices, step, app.rate));
        seq.playStep(app.voices, step, at, settings());
      },
      preview: (i, step) => seq.playVoice(i, app.voices[i], step, ctx.currentTime, settings()),
      disconnect: () => seq.disconnect(),
    };
  };

  // `steps` are [second, what to do]; the first come before any sound, as Play does.
  async function render(make, { preset = 'Cyber Jazz', start = {}, steps = [], silent = false, late = 0 } = {}) {
    let seed = 7; const random = Math.random;
    Math.random = () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296;
    const p = SEQUENCES.find(s => s.name === preset);
    if (!p) throw new Error(`no sequencer preset "${preset}"`);
    const clock = new M.OfflineClock();
    M.setOfflineClock(clock);
    const ctx = new OfflineAudioContext(2, SR * SECONDS, SR);
    let seq, stopTicker;
    const app = {
      level: 1, volumes: [0.8, 0.8, 0.8, 0.8], bpm: p.bpm, swing: 0, link: false, scale: PENTATONIC, generative: false, rate: 0.05,
      voices: voicesOf(p), dials: p.rack ?? M.SEQ_DIALS, setVoices: (v) => { if (v !== app.voices) { app.voices = v; seq.rack(); } }, ...start,
    };
    // Every instrument may be asked for while it plays.
    await M.prepareRack(ctx, ['fold']);
    // Stands for the sequencer's effects, so that going round them would show.
    const input = ctx.createGain(), output = ctx.createGain();
    input.gain.value = 0.7; input.connect(output);
    seq = make(ctx, app, { input, output }, ctx.destination);
    const sched = new M.StepScheduler({ stepDuration: (s) => M.swungStepDuration(app.bpm, app.swing, s), onStep: (s, at) => seq.step(s, at + late / SR) });
    const play = () => {
      const poll = () => { if (!sched.running) sched.start(ctx.currentTime); sched.poll(ctx.currentTime); };
      poll(); stopTicker = M.startTicker(poll);
    };
    const stop = () => { seq.stop(ctx.currentTime); sched.stop(); stopTicker?.(); };
    seq.rack();
    if (!silent) play();
    const todo = [...steps], act = (t) => { while (todo.length && todo[0][0] <= t + 1e-6) todo.shift()[1]({ seq, app, play, stop, at: ctx.currentTime }); };
    act(0); clock.endFrame();
    for (let k = 1; k * M.FRAME < SECONDS; k++) ctx.suspend(k * M.FRAME).then(() => {
      const t = k * M.FRAME;
      clock.advance(t); act(t); clock.endFrame();
      ctx.resume();
    });
    const buffer = await ctx.startRendering();
    M.setOfflineClock(null); Math.random = random;
    return { x: [buffer.getChannelData(0), buffer.getChannelData(1)], voices: app.voices };
  }
  const difference = ({ x: a }, { x: b }) => { let m = 0; for (const c of [0, 1]) for (let i = 0; i < a[c].length; i++) { const d = Math.abs(a[c][i] - b[c][i]); if (!(d <= m)) m = d; } return m; };
  const rms = ({ x }, from = 0, to = SECONDS) => { let s = 0; for (const c of [0, 1]) for (let i = Math.round(from * SR); i < Math.round(to * SR); i++) s += x[c][i] ** 2; return db(Math.sqrt(s / (2 * (to - from) * SR))); };
  /** Moves settings; the graph hears of a level or a wave the way App.tsx's effects tell it. */
  const move = (at, more) => [at, ({ seq, app, at: now }) => { Object.assign(app, more(app)); seq.level(now); seq.rack(); }];
  const wave = (type) => (app) => ({ voices: app.voices.map(v => ({ ...v, type })) });

  const cases = {
    ...Object.fromEntries(SEQUENCES.map(({ name }) => [name, { preset: name }])),
    'swing 40 %': { start: { swing: 0.4 } },
    'linked to the scale': { start: { link: true } },
    'level 100 to 30 %': { steps: [move(0.7, () => ({ level: 0.3 }))] },
    'level 30 % from the start': { start: { level: 0.3 } },
    'mixer moved': { steps: [move(0.7, () => ({ volumes: [0, 1, 0.2, 0.05] }))] },
    'tempo 105 to 160': { steps: [move(0.7, () => ({ bpm: 160 }))] },
    'half the steps by chance': { preset: 'Techno Pulse', start: { voices: voicesOf(SEQUENCES.find(s => s.name === 'Techno Pulse')).map(v => ({ ...v, probability: full(0.5) })) } },
    'Generative, 20 %': { start: { generative: true, rate: 0.2 } },
    'Generative, every step': { preset: 'Techno Pulse', start: { generative: true, rate: 1 } },
    'waves to saw, then auto': { steps: [move(0.6, wave('sawtooth')), move(1.2, wave('auto'))] },
    'waves to Bell and back': { steps: [move(0.6, wave('bell')), move(1.3, wave('sine'))] },
    'Stop, then Play': { steps: [[0.7, ({ stop }) => stop()], [1.3, ({ play }) => play()]] },
    'Stop, Rack': { preset: 'Night Drive', steps: [[0.7, ({ stop }) => stop()]] },
    'steps previewed': { silent: true, steps: [[0.1, ({ seq }) => seq.preview(3, 0)], [0.6, ({ seq }) => seq.preview(0, 5)], [0.65, ({ seq }) => seq.preview(0, 6)], move(1, () => ({ link: true })), [1.1, ({ seq }) => seq.preview(1, 3)]] },
    'steps previewed, Rack': { preset: 'Temple Clock', silent: true, steps: [[0.1, ({ seq }) => seq.preview(0, 0)], [0.8, ({ seq }) => seq.preview(3, 2)]] },
  };
  const same = [], sound = {};
  for (const [name, c] of Object.entries(cases)) {
    const nows = [], befores = [];
    let diff = Infinity;
    while (diff > ROUNDING && nows.length < 12) {
      nows.push(await render(now, c)); befores.push(await render(before, c));
      diff = Math.min(diff, ...befores.map(b => difference(nows.at(-1), b)), ...nows.map(n => difference(n, befores.at(-1))));
    }
    sound[name] = nows[0];
    same.push({ name, diff, tries: nows.length, level: rms(nows[0]), before: rms(befores[0]), steps: JSON.stringify(nows[0].voices) === JSON.stringify(befores[0].voices) });
  }

  const plain = sound['Cyber Jazz'], apart = (name, from = 'Cyber Jazz') => db(difference(sound[name], sound[from]));
  const late = (n) => render(now, { late: n });
  const cut = await render(now, { preset: 'Night Drive', steps: [[1, ({ seq }) => seq.disconnect()]] });
  const cutPlain = await render(now, { steps: [[1, ({ seq }) => seq.disconnect()]] });
  return {
    same,
    works: {
      level: [rms(plain, 1, 2), rms(sound['level 100 to 30 %'], 1, 2)],
      stopped: [rms(sound['Stop, then Play'], 0, 0.7), rms(sound['Stop, then Play'], 0.8, 1.3)],
      again: [rms(sound['Stop, then Play'], 0.8, 1.3), rms(sound['Stop, then Play'], 1.4, 2)],
    },
    changes: Object.fromEntries([['swing 40 %'], ['linked to the scale'], ['mixer moved'], ['tempo 105 to 160'], ['half the steps by chance', 'Techno Pulse'], ['Generative, 20 %'], ['Generative, every step', 'Techno Pulse'], ['waves to saw, then auto'], ['waves to Bell and back']].map(([n, from]) => [n, apart(n, from)])),
    notices: [difference(plain, await render(now, { start: { level: 10 ** (0.1 / 20) } })), difference(await late(0), await late(1))],
    cutOff: [rms(cutPlain, 0, 1), rms(cutPlain, 1.02)], cutRack: [rms(cut, 0, 1), rms(cut, 1.02)],
  };
}, { SEQUENCES, ROUNDING }).finally(() => b.close());

const fails = [], need = (ok, what) => { if (!ok) fails.push(what); };
const f = (x) => x.toFixed(1).padStart(7);
console.log('Largest difference from the sequencer as it was, and the level (dB):');
for (const { name, diff, tries, level, before, steps } of res.same) {
  console.log(`  ${name.padEnd(28)} ${(diff ? diff.toExponential(1) : '0').padEnd(8)} before ${f(before)}  now ${f(level)}${tries > 1 ? `  (pair ${tries})` : ''}`);
  need(diff <= ROUNDING, `${name}: samples differ by up to ${diff}`);
  need(level > -60, `${name}: silent (${f(level)} dB)`);
  need(steps, `${name}: the steps it leaves differ`);
}
const show = (what, [a, c]) => console.log(`  ${what.padEnd(46)} ${f(a)} → ${f(c)}`), { works: w } = res;
console.log('What the settings do (dB):');
show('Level 100 → 30 %', w.level); need(Math.abs(w.level[1] - w.level[0] - 20 * Math.log10(0.3)) < 0.5, 'the level is not the slider\'s');
show('Play → Stop', w.stopped); need(w.stopped[1] < -100, 'Stop leaves sound');
show('Stop → Play', w.again); need(w.again[1] > -60, 'Play after Stop is silent');
for (const [name, d] of Object.entries(res.changes)) { console.log(`  ${name.padEnd(28)} changes a sample by up to ${f(d)}`); need(d > -40, `${name} does nothing`); }
show('disconnect(), oscillators', res.cutOff); need(res.cutOff[0] > -60 && res.cutOff[1] < -100, 'disconnect() leaves sound');
show('disconnect(), Rack', res.cutRack); need(res.cutRack[0] > -60 && res.cutRack[1] < -100, 'disconnect() leaves the Rack sounding');
console.log(`A level 0.1 dB out differs by ${res.notices[0].toFixed(4)}, steps one sample late by ${res.notices[1].toFixed(4)}`);
need(res.notices.every(d => d > 0.0005), 'the comparison misses a 0.1 dB or a one-sample change');
need(!errs.length, `the page complained: ${errs.slice(0, 3).join(' | ')}`);
if (fails.length) { console.error(`\nFAIL\n- ${fails.join('\n- ')}`); process.exit(1); }
console.log('\nOK: the sequencer sounds the same as it did inside App.tsx');
