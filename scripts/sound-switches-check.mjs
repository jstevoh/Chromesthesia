// Sound check for what is changed while the drone or the sequencer plays (roadmap 1.68, 1.69).
// Bundles src/audio/drone.ts and sequencer.ts with the Rack's real worklet, renders them in
// headless Chromium through OfflineAudioContext, and measures:
//   LFO target   the drone's LFO moved from one target to another: the loudest peak in the
//                second after, over the louder of before and long after, and the sharpest bend
//                in the wave against theirs. A gain that jumps bends it, and is heard as a click
//   LFO start    the first second with the LFO on Volume, over the rest
//   LFO sweep    the LFO shutting the filter: the loudest peak over the drone without an LFO
//   instrument   a held voice changed between a wave and the Rack's instruments, at three
//                moments: the sharpest bend, over the sharpest there may be. That is the held
//                sounds', the new note's own strike, or a 30 ms fade's first sample
//   node scripts/sound-switches-check.mjs [src]     (another src: the numbers of another version)
import http from 'node:http';
import path from 'node:path';
import { chromium, esbuild, root } from './patch-app.mjs';

const src = path.resolve(process.argv[2] ?? path.join(root, 'src'));
const worklet = esbuild.buildSync({ entryPoints: [path.join(src, 'rack/rack.worklet.ts')], bundle: true, write: false, format: 'iife', target: 'es2022' }).outputFiles[0].text;
const workletUrl = { name: 'worklet-url', setup(b) {
  b.onResolve({ filter: /\?worker&url$/ }, () => ({ path: 'worklet', namespace: 'url' }));
  b.onLoad({ filter: /.*/, namespace: 'url' }, () => ({ contents: 'export default "/rack.worklet.js"' }));
} };
const bundle = (await esbuild.build({
  stdin: { contents: `export * from './audio/drone'; export * from './audio/sequencer'; export * from './audio/droneDefaults'; export { DRONE_DIALS, SEQ_DIALS } from './rack/bank';`, resolveDir: src, loader: 'ts' },
  bundle: true, write: false, format: 'iife', globalName: 'M', target: 'es2022', plugins: [workletUrl],
})).outputFiles[0].text;

// Served for real: a worklet needs a secure page, and its request passes Playwright's routes by.
const srv = http.createServer((q, r) => {
  const js = q.url.endsWith('.js');
  r.writeHead(200, { 'content-type': js ? 'text/javascript' : 'text/html' }).end(js ? worklet : '<!doctype html><title>check</title>');
}).listen(0);
const b = await chromium.launch();
const pg = await b.newPage();
const errors = [];
pg.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
pg.on('pageerror', e => errors.push(e.message));
await pg.goto(`http://localhost:${srv.address().port}/`);
await pg.addScriptTag({ content: bundle });
const res = await pg.evaluate(async () => {
  const SR = 48000, M = window.M, D = M.DRONE_DEFAULTS;
  const db = (x) => 20 * Math.log10(Math.max(x, 1e-10));
  const wait = (ms) => new Promise(r => setTimeout(r, ms));
  const most = (x, from, to, of) => { let m = 0; for (let i = Math.max(1, Math.round(from * SR)); i < Math.min(x.length - 1, Math.round(to * SR)); i++) m = Math.max(m, of(x, i)); return m; };
  const peak = (x, from, to) => most(x, from, to, (x, i) => Math.abs(x[i]));
  const bend = (x, from, to) => most(x, from, to, (x, i) => Math.abs(x[i - 1] - 2 * x[i] + x[i + 1]));

  // The live path: the worklet has loaded, and its messages have been given time to arrive.
  // 80 ms was too short beside other work: `struck` lost its strike, and the real one then counted as a click, 16.6 ×.
  const ARRIVED = 300, loads = new WeakMap(), load = AudioWorklet.prototype.addModule;
  AudioWorklet.prototype.addModule = function (url) { const done = load.call(this, url); loads.set(this, done); return done; };
  const settled = async (ctx) => { await loads.get(ctx.audioWorklet); await wait(ARRIVED); };
  const change = (ctx, at, what) => { ctx.suspend(at).then(async () => { what(ctx.currentTime); await settled(ctx); ctx.resume(); }); };
  /** The drone's left side: `steps` are [second, settings]. */
  async function drone(steps, seconds) {
    const ctx = new OfflineAudioContext(2, SR * seconds, SR), effects = ctx.createGain();
    const d = M.buildDrone(ctx, { settings: { ...steps[0][1], playing: false }, effects: { input: effects, output: effects }, to: ctx.destination });
    d.set(steps[0][1], 0);
    await settled(ctx);
    for (const [at, s] of steps.slice(1)) change(ctx, at, now => d.set(s, now));
    return (await ctx.startRendering()).getChannelData(0);
  }
  // Dark, dry and still, so that nothing hides a click.
  const plain = { space: 0, echo: 0, shimmer: 0, drift: 0, timbre: 0.1, tone: 0.3, body: 0, hold: 1 };
  const REST = {
    enabled: true, playing: true, level: D.volume, cutoff: D.cutoff, resonance: D.resonance, spread: D.spread, lfoFreq: 5, lfoAmount: 0,
    lfoTarget: 'cutoff', saturation: 0, reverbSend: 0, subAmount: 0, rack: { ...M.DRONE_DIALS, ...plain }, voices: M.defaultDroneVoices(),
  };
  const onSaws = { voices: REST.voices.map(v => ({ ...v, type: 'sawtooth' })) };
  const all = (list, f) => Promise.all(list.map(f));

  const targets = await all([['cutoff', 300, 'volume', 0.5], ['cutoff', 2000, 'volume', 1], ['spread', 50, 'volume', 0.5], ['cutoff', 2000, 'pan', 1],
    ['cutoff', 2000, 'resonance', 10], ['volume', 1, 'cutoff', 300], ['volume', 1, 'pan', 0.5], ['pan', 1, 'cutoff', 300], ['volume', 1, 'volume', 0]], async ([from, a, to, z]) => {
    const at = 2.03, x = await drone([[0, { ...REST, lfoTarget: from, lfoAmount: a }], [at, { ...REST, lfoTarget: to, lfoAmount: z }]], 5);
    return { name: `${from} ${a} → ${to} ${z}`, over: db(peak(x, at, at + 1)) - db(Math.max(peak(x, 1, at), peak(x, 4, 5))), bends: bend(x, at - 0.01, at + 1) / Math.max(bend(x, 1, at - 0.01), bend(x, 4, 5)) };
  });
  const starts = await all([1, 0.5, 300], async (lfoAmount) => {
    const x = await drone([[0, { ...REST, lfoTarget: 'volume', lfoAmount }]], 3);
    return { name: `amount ${lfoAmount}`, over: db(peak(x, 0, 1)) - db(peak(x, 1, 3)) };
  });
  const sweeps = await all([[2000, 2000, 5, 1], [2000, 2000, 5, 1, onSaws], [2000, 2000, 0.5, 1], [2000, 2000, 20, 1], [2000, 2000, 5, 10], [2000, 1900, 5, 10], [400, 2000, 1, 1]], async ([cutoff, lfoAmount, lfoFreq, resonance, more = {}]) => {
    const s = { ...REST, cutoff, resonance, ...more }, still = await drone([[0, s]], 3), x = await drone([[0, { ...s, lfoAmount, lfoFreq }]], 4.5);
    return { name: `${cutoff} ± ${lfoAmount} Hz, ${lfoFreq} a second, Q ${resonance}${more.voices ? ', saws' : ''}`, over: db(peak(x, 0.5, 4.5)) - db(peak(still, 0.5, 3)), quiet: db(peak(x, 0.5, 4.5)) };
  });

  // One voice of each, held at 110 Hz.
  const held = (type) => ({ ...REST, cutoff: 8000, voices: REST.voices.map((v, i) => ({ ...v, type: i ? 'sine' : type, volume: i ? 0 : 0.8, freq: 110, detune: 0, pan: 0 })) });
  const droneSwitch = (steps) => drone(steps.map(([at, type]) => [at, held(type)]), 3);
  /** The bend of an instrument's own strike: the drone off and on again, its envelope still open. */
  const struck = async (type) => {
    const on = held(type), slow = { ...on, voices: on.voices.map(v => ({ ...v, adsr: { ...v.adsr, release: 10 } })) };
    return bend(await drone([[0, slow], [1.5, { ...slow, enabled: false }], [1.55, slow]], 3), 1.54, 1.8);
  };
  const note = (type) => { const full = (x) => new Array(16).fill(x); return { type, steps: full(true), pitch: full(45), volume: full(0.8), duration: full(1), probability: full(1), adsr: { attack: 0.02, decay: 0.1, sustain: 0.9, release: 0.1 } }; };
  async function sequencerSwitch(steps) {
    const ctx = new OfflineAudioContext(2, SR * 3, SR), effects = ctx.createGain(), dials = { ...M.SEQ_DIALS, ...plain };
    const waves = (type) => [type, 'sine', 'sine', 'sine'];
    const s = M.buildSequencer(ctx, { level: 1, waves: waves(steps[0][1]), effects: { input: effects, output: effects }, to: ctx.destination });
    s.setRack(waves(steps[0][1]), dials);
    await settled(ctx);
    // One step, long enough to be held right through. After a Rack note the wave is still the
    // Rack's stand-in, a triangle or a saw: a voice takes its own up with its next step.
    s.playVoice(0, note(steps[0][1]), 0, 0.02, { volumes: [0.8, 0, 0, 0], bpm: 5, scale: null });
    await settled(ctx); // The note is a message too: on a busy machine it came after the render had gone past it.
    for (const [at, type] of steps.slice(1)) change(ctx, at, () => s.setRack(waves(type), dials));
    return (await ctx.startRendering()).getChannelData(0);
  }
  const RACK = ['fold', 'ladder', 'string', 'bell'], switches = [];
  const judge = async (section, render, ways) => {
    for (const types of ways) {
      let worst = 0;
      const last = types.at(-1), strike = section === 'drone' && RACK.includes(last) ? await struck(last) : 0;
      const sounds = await all([1.5, 1.503, 1.507], async (at) => [at, await render(types.map((type, i) => [i ? at + (i - 1) * 0.01 : 0, type]))]);
      for (const [at, x] of sounds) {
        const fade = 2 * peak(x, 1, at) / (0.03 * SR);
        worst = Math.max(worst, bend(x, at - 0.01, at + 0.25) / Math.max(bend(x, 1, at - 0.01), bend(x, 2, 2.9), strike, fade));
      }
      switches.push({ name: `${section}: ${types.join(' → ')}`, bends: worst, level: Math.min(...sounds.map(([at, x]) => db(peak(x, 1, at)))) });
    }
  };
  const other = (m) => m === 'bell' ? 'fold' : 'bell';
  const ways = RACK.flatMap(m => [[m, 'sine'], ['sine', m], [m, other(m)]]);
  await all([['drone', droneSwitch, [...ways, ['fold', 'sine', 'fold']]], ['sequencer', sequencerSwitch, ways]], (a) => judge(...a));
  return { targets, starts, sweeps, switches };
}).finally(() => { srv.close(); return b.close(); });

const fails = [], need = (ok, what) => { if (!ok) fails.push(what); };
const say = (name, words) => console.log(`  ${name.padEnd(44)} ${words}`);
const dB = (x) => `${x.toFixed(1).padStart(6)} dB`, times = (x) => `${x.toFixed(2).padStart(9)} ×`;
console.log('The LFO moved to another target: loudest after, over the drone; sharpest bend, over its own');
for (const { name, over, bends } of res.targets) { say(name, `${dB(over)} ${times(bends)}`); need(over < 1, `${name}: a burst ${over.toFixed(1)} dB over the drone`); need(bends < 1.5, `${name}: a click, ${bends.toFixed(1)} × the drone's sharpest bend`); }
console.log('The LFO on Volume from the start: first second, over the rest');
for (const { name, over } of res.starts) { say(name, dB(over)); need(over < 1.5, `Volume LFO, ${name}: starts ${over.toFixed(1)} dB over the rest`); }
console.log('The LFO on Cutoff: loudest, over the drone without it');
for (const { name, over, quiet } of res.sweeps) { say(name, dB(over)); need(over < 7, `Cutoff LFO at ${name}: thumps ${over.toFixed(1)} dB over the drone`); need(quiet > -40, `Cutoff LFO at ${name}: silent`); }
// Shut all the way, it may be no louder than when it stops 100 Hz short.
const [shut, short] = [res.sweeps[4], res.sweeps[5]];
need(shut.over - short.over < 1.5, `Cutoff LFO: shutting the filter adds ${(shut.over - short.over).toFixed(1)} dB`);
need(res.sweeps[0].over < 2 && res.sweeps[1].over < 2 && res.sweeps[3].over < 3, 'Cutoff LFO: thumps without resonance');
console.log('A held voice changed: sharpest bend, over the sharpest there may be');
for (const { name, bends, level } of res.switches) { say(name, times(bends)); need(bends < 1.5, `${name}: a click, ${bends.toFixed(1)} × what there may be`); need(level > -60, `${name}: silent`); }
for (const e of errors) need(false, `console: ${e}`);
if (fails.length) { console.error(`\nFAIL\n- ${fails.join('\n- ')}`); process.exit(1); }
console.log('\nOK: no bursts, thumps or clicks');
