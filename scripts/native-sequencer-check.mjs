// The native drone sequencer against the web's (roadmap 2.47). The app's own
// src/audio/sequencer.ts, stepped by src/lib/stepScheduler.ts, plays each preset, scene and
// setting in headless Chromium through OfflineAudioContext, and native/core/src/sequencer.cpp
// plays the same. Both throw the same dice, for the steps left to chance and for Generative.
//   apart    how far their spectra are from each other every 21 ms, in dB under the sound
//   level    the difference in loudness
//   grid     the steps Generative leaves, which the engine writes into its own settings
//   steps    when each step falls and which it is, and the scanner's steps when the two are synced,
//            against stepScheduler.ts and scannerClock.ts, to a buffer of 64 samples (1.3 ms)
//   buffers  the engine asked for 64, 471 or 4096 samples at a time: the same samples
//   silent   a sequencer that is off, or whose last note is over, is exactly nothing
//   load     the share of the time there is that the engine takes, for the heaviest four, each alone
//   notices  settings put a little out
//   node scripts/native-sequencer-check.mjs [part of a name]
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { promisify } from 'node:util';
import { chromium, esbuild, load, root } from './patch-app.mjs';
import { SLIDERS, buildEngine, scoreOf, work } from './native/engine.mjs';
import { apart, db, rms, withoutOffset } from './native/compare.mjs';
import { DRONE_FILE, SEQUENCE_FILE } from './native/resources.mjs';

const SECONDS = 4, SR = 48000, LIMIT = -40, DICE = 3, only = process.argv[2]; // DICE: the engine's seed
const { SEQ_DIALS } = load('rack/bank.ts'), { SCALES } = load('lib/perceptual.ts'), choices = load('lib/choices.ts');
const fails = [], need = (ok, what) => { if (!ok) fails.push(what); };

// ---------- What is played ----------
const shipped = JSON.parse(fs.readFileSync(SEQUENCE_FILE)), scenes = JSON.parse(fs.readFileSync(DRONE_FILE)).filter(d => d.kind === 'scene');
const full = (x) => new Array(16).fill(x), SLOTS = ['Character', 'Movement', 'Diffusion', 'Texture'];
/** The sequencer as Reset leaves it, in the saved format's fields, switched on. */
const REST = {
  isDroneSequencerEnabled: true, droneSequencerBpm: 120, droneSequencerSwing: 0, droneSequencerLinkToMatrix: false, droneSequencerSyncToGlobal: false,
  droneSequencerMasterVolumes: [0.8, 0.8, 0.8, 0.8], droneSequencerOverallVolume: 1, isSequencerGenerative: false, sequencerMutationRate: 0.05, seqRack: SEQ_DIALS,
  bpm: 120, scaleName: 'Pentatonic Major', rootNoteIndex: 0,
  ...Object.fromEntries(SLOTS.flatMap(slot => [[`seq${slot}Effect`, 'none'], [`seq${slot}Params`, {}]])),
};
const preset = (name) => ({ ...REST, ...(shipped.find(s => s.name === name) ?? (() => { throw new Error(`no sequence "${name}"`); })()).data });
const voices = (s, more) => ({ ...s, droneSequencerVoices: s.droneSequencerVoices.map((v, i) => ({ ...v, ...(typeof more === 'function' ? more(v, i) : more) })) });
const JAZZ = preset('Cyber Jazz'), sure = (s) => voices(s, { probability: full(1) });
// Busy, on every wave, with something in every setting.
const RICH = { ...voices(sure(preset('Glitch Hop')), (v, i) => ({ type: ['triangle', 'auto', 'square', 'auto'][i], steps: full(0).map((_, k) => (k + i) % (i + 2) === 0), duration: full(0.7) })), droneSequencerSwing: 0.2, droneSequencerLinkToMatrix: true, rootNoteIndex: 1 };
const envelope = (attack, decay, sustain, release, length) => voices(sure(JAZZ), { adsr: { attack, decay, sustain, release }, duration: full(length) });
/** Effects in the slots named, their sliders at these values in turn. native-effects-check.mjs tries every one; here it is their place. */
const effects = (chosen, values = [0.6, 0.4]) => Object.fromEntries(Object.entries(chosen).flatMap(([slot, effect]) => [[`seq${slot}Effect`, effect], [`seq${slot}Params`, Object.fromEntries(SLIDERS[effect].map((k, i) => [k.id, values[i % values.length]]))]]));
// The textures are two along, so that Radio's coarse steps come after Howl, which is loud: on a quieter
// sound a rounding becomes a whole step, 32 to 39 dB under.
const four = (n) => effects(Object.fromEntries(SLOTS.map(slot => [slot, choices[`${slot.toUpperCase()}_EFFECTS`].filter(e => e.id !== 'none')[(n + (slot === 'Texture' ? 2 : 0)) % 6].id])));
// Loud, and up where Radio's narrow band is.
const LOUD = voices(RICH, (v, i) => ({ pitch: full(81 + 3 * i), volume: full(1), duration: full(4), adsr: { attack: 0.01, decay: 0.1, sustain: 1, release: 0.2 } }));
const RACK = ['fold', 'ladder', 'string', 'bell'], racked = (steps) => steps.some(([, s]) => s.droneSequencerVoices.some(v => RACK.includes(v.type)));
const effected = (steps) => steps.some(([, s]) => SLOTS.some(slot => s[`seq${slot}Effect`] !== 'none'));
// Each is [second, settings] in turn; `playing` false is Stop, `taps` are steps played by hand.
const cases = {
  ...Object.fromEntries(shipped.map(s => [s.name, [[0, { ...REST, ...s.data }]]])),
  ...Object.fromEntries(scenes.map(d => [`scene ${d.name}`, [[0, { ...REST, ...d.data, isDroneEnabled: false, isDroneSequencerEnabled: true }]]])),
  'swing 40 %': [[0, { ...JAZZ, droneSequencerSwing: 0.4 }]], 'swing 100 %': [[0, { ...JAZZ, droneSequencerSwing: 1 }]],
  ...Object.fromEntries([['Dorian', 2], ['Minor', 7], ['Pentatonic Major', 11]].filter(([scale]) => scale in SCALES).map(([scaleName, rootNoteIndex]) => [`linked to ${scaleName} on ${rootNoteIndex}`, [[0, { ...preset('Dreamy Arp'), droneSequencerLinkToMatrix: true, scaleName, rootNoteIndex }]]])),
  'the scanner\'s tempo': [[0, { ...JAZZ, droneSequencerSyncToGlobal: true, bpm: 171 }]],
  'level 30 %, moved to 100': [[0, { ...JAZZ, droneSequencerOverallVolume: 0.3 }], [1.5, JAZZ], [2.8, { ...JAZZ, droneSequencerOverallVolume: 0 }]],
  'mixer moved': [[0, JAZZ], [1.2, { ...JAZZ, droneSequencerMasterVolumes: [0, 1, 0.2, 0.05] }]],
  'tempo and swing moved': [[0, JAZZ], [1, { ...JAZZ, droneSequencerBpm: 170 }], [2, { ...JAZZ, droneSequencerBpm: 60, droneSequencerSwing: 0.5 }], [3, { ...JAZZ, droneSequencerBpm: 300 }]],
  'half the steps by chance': [[0, voices(preset('Techno Pulse'), { probability: full(0.5) })]],
  'Generative, 20 %': [[0, { ...JAZZ, isSequencerGenerative: true, sequencerMutationRate: 0.2 }]],
  'Generative, every step': [[0, { ...preset('Techno Pulse'), droneSequencerBpm: 290, isSequencerGenerative: true, sequencerMutationRate: 1 }]],
  'Generative at the ends of the keyboard': [[0, { ...voices(sure(JAZZ), (v, i) => ({ pitch: full(i % 2 ? 107 : 25), steps: full(true) })), droneSequencerBpm: 290, isSequencerGenerative: true, sequencerMutationRate: 1 }]],
  'ADSR at its shortest': [[0, envelope(0, 0, 1, 0, 0.5)]], 'cut in its attack': [[0, envelope(0.5, 0.1, 0.5, 0.3, 0.6)]], 'cut in its decay': [[0, envelope(0.02, 0.6, 0.1, 0.3, 0.8)]],
  'notes over each other': [[0, envelope(0.05, 0.3, 0.6, 1.5, 6)]], 'no length at all': [[0, envelope(0, 0.1, 0.5, 0.1, 0)]],
  // A browser changes the wave where its block starts, so the notes before are over by then.
  'waves changed': [[0, voices(envelope(0.01, 0.05, 0.5, 0.02, 0.4), { type: 'sawtooth' })], [1.5, voices(envelope(0.01, 0.05, 0.5, 0.02, 0.4), { type: 'auto' })]],
  'Rack beside oscillators': [[0, voices(preset('Night Drive'), (v, i) => (i % 2 ? { type: 'square' } : {}))]],
  ...Object.fromEntries([0, 1, 2, 3, 4, 5].map(n => [`four effects, set ${n + 1}`, [[0, { ...LOUD, ...four(n), isSynthMatrixEnabled: true }]]])),
  // None that bends the sound: the web's curves add a trace of a constant, which sets its Rack's room
  // moving before the first note, and the room then sways out of step with the engine's.
  'effects under the Rack': [[0, { ...preset('West Coast'), ...effects({ Movement: 'phaser' }) }]],
  'effects go on as it is turned off': [[0, { ...LOUD, ...four(2) }], [1.5, { ...LOUD, ...four(2), isDroneSequencerEnabled: false }]],
  'Stop, Play': [[0, RICH], [1.03, { ...RICH, playing: false }], [1.5, RICH]], 'off and on': [[0, RICH], [1.03, { ...RICH, isDroneSequencerEnabled: false }], [1.5, RICH]],
  'steps by hand': [[0, { ...RICH, isDroneSequencerEnabled: false, taps: [[3, 0]] }], [0.6, { ...RICH, isDroneSequencerEnabled: false, taps: [[0, 5]] }], [0.65, { ...RICH, isDroneSequencerEnabled: false, taps: [[0, 6], [1, 3]] }], [2, { ...RICH, taps: [[2, 15]] }]],
};
// Both fade the oscillator out as a Rack instrument takes its place: that is over before the first step.
for (const steps of Object.values(cases)) if (racked(steps)) steps.splice(0, 1, [0, { ...steps[0][1], isDroneSequencerEnabled: false }], [0.5, steps[0][1]]);
for (const name of Object.keys(cases)) if (only && !name.toLowerCase().includes(only.toLowerCase())) delete cases[name];

// ---------- The web's ----------
// The Rack's room is a worklet, which needs an address of its own (as in drone-module-check.mjs).
const worklet = { name: 'worklet', setup(b) {
  b.onResolve({ filter: /\?worker&url$/ }, () => ({ path: 'rack', namespace: 'worklet' }));
  b.onLoad({ filter: /.*/, namespace: 'worklet' }, () => ({ contents: 'export default "/rack.worklet.js";' }));
} };
const rackCode = esbuild.buildSync({ entryPoints: [path.join(root, 'src/rack/rack.worklet.ts')], bundle: true, write: false, format: 'iife', target: 'es2022' }).outputFiles[0].text;
const srv = http.createServer((q, r) => { const js = q.url.endsWith('.js'); r.writeHead(200, { 'content-type': js ? 'text/javascript' : 'text/html' }).end(js ? rackCode : '<!doctype html><title>check</title>'); });
await new Promise(done => srv.listen(0, done));
const code = (await esbuild.build({
  stdin: { contents: `export * from './sequencer'; export * from './effectChain'; export * from './masterBus'; export { Noise } from '../rack/voices'; export { SCALES } from '../lib/perceptual';
    export { StepScheduler, swungStepDuration } from '../lib/stepScheduler'; export { prepareRack } from '../rack/section';
    export { OfflineClock, setOfflineClock } from '../bounce/offlineClock'; export { renderOffline } from '../bounce/renderOffline';`, resolveDir: path.join(root, 'src/audio'), loader: 'ts' },
  plugins: [worklet], bundle: true, write: false, format: 'iife', globalName: 'M', target: 'es2022',
})).outputFiles[0].text;
const errs = [];
async function web(names) {
  const b = await chromium.launch(), pg = await b.newPage();
  pg.on('console', m => { if (m.type() !== 'log') errs.push(m.text()); });
  pg.on('pageerror', e => errs.push(e.message));
  await pg.goto(`http://localhost:${srv.address().port}/`);
  await pg.addScriptTag({ content: code });
  const out = {};
  for (const name of names) {
    const { sound, grid } = await pg.evaluate(async ({ steps, racked, timed, SR, SECONDS, DICE }) => {
      const M = window.M, stream = (seed) => { const noise = new M.Noise(seed); return () => (noise.next() + 1) / 2; };
      const roll = (random, f) => { Math.random = random; return f(); }, dice = stream(DICE);
      const ctx = new OfflineAudioContext(2, SR * SECONDS, SR), clock = timed ? new M.OfflineClock() : null; // as Export WAV plays the Rack and Swell
      if (racked) await M.prepareRack(ctx, ['ladder']);
      if (timed) M.setOfflineClock(clock);
      const bus = M.buildMasterBus(ctx, { volume: 0.5, playing: false, ceilingDb: -1, reverb: false });
      bus.output.connect(ctx.destination);
      const { sequencer: chain } = roll(stream(1), () => M.buildEffects(ctx, { scannerTrim: 1, sounding: () => !!steps[0][1].isSynthMatrixEnabled }));
      let s = steps[0][1], grid = s.droneSequencerVoices, was = null, last = -1;
      const seq = M.buildSequencer(ctx, { level: s.droneSequencerOverallVolume, waves: grid.map(v => v.type), effects: chain, to: bus.input });
      // As App.tsx makes them from the saved fields.
      const bpm = () => s.droneSequencerSyncToGlobal ? s.bpm : s.droneSequencerBpm;
      const playing = () => ({ volumes: s.droneSequencerMasterVolumes, bpm: bpm(), scale: s.droneSequencerLinkToMatrix ? M.SCALES[s.scaleName].map(n => (n + s.rootNoteIndex) % 12).sort((a, b) => a - b) : null });
      const sched = new M.StepScheduler({
        // Told what is coming only a block ahead, a setting is heard when the engine hears it. The
        // Rack plays to the next frame in one go, and has to know its notes before.
        lookahead: timed ? 0.1 : 128 / SR, stepDuration: (k) => M.swungStepDuration(bpm(), s.droneSequencerSwing, k),
        onStep: (k, at) => { last = k; roll(dice, () => { seq.playStep(grid, k, at, playing()); if (s.isSequencerGenerative) grid = M.mutateStep(grid, k, s.sequencerMutationRate); }); },
      });
      const act = (next) => {
        const now = ctx.currentTime, on = next.playing ?? true;
        if (next.droneSequencerVoices !== s.droneSequencerVoices) grid = next.droneSequencerVoices;
        s = next;
        seq.setLevel(s.droneSequencerOverallVolume, now);
        seq.setRack(grid.map(v => v.type), s.seqRack);
        const slots = Object.fromEntries(['Character', 'Movement', 'Diffusion', 'Texture'].map(slot => [slot.toLowerCase(), { effect: s[`seq${slot}Effect`], params: s[`seq${slot}Params`] }]));
        for (const slot in slots) if (was && JSON.stringify(was[slot].params) === JSON.stringify(slots[slot].params)) slots[slot].params = was[slot].params;
        roll(stream(1), () => chain.set(was = slots, on));
        bus.setLevel(0.5, on, now);
        if (!on || !s.isDroneSequencerEnabled) { seq.stop(now); sched.stop(); } else if (!sched.running) sched.start(now, (last + 1) % 16);
        for (const [voice, step] of s.taps ?? []) seq.playVoice(voice, grid[voice], step, now, playing());
      };
      act(s);
      sched.poll(0);
      const left = steps.slice(1);
      let buffer;
      if (timed) {
        buffer = await M.renderOffline({ ctx, signal: new AbortController().signal, onFrame: (time) => { clock.advance(time); while (left.length && left[0][0] <= time) act(left.shift()[1]); sched.poll(time); clock.endFrame(); } }).finally(() => M.setOfflineClock(null));
      } else {
        // The render pauses at each block with a step or a change in it.
        const blockOf = (time) => Math.ceil(time * SR / 128 - 1e-6), pause = (after) => {
          const next = Math.max(after + 1, Math.min(left.length ? blockOf(left[0][0]) : Infinity, sched.running ? Math.floor(sched.nextTime * SR / 128) : Infinity));
          if (next * 128 >= SR * SECONDS) return;
          ctx.suspend((next * 128 - 64) / SR).then(() => { while (left.length && blockOf(left[0][0]) <= next) act(left.shift()[1]); sched.poll(ctx.currentTime); pause(next); ctx.resume(); });
        };
        pause(0);
        buffer = await ctx.startRendering();
      }
      const both = new Float32Array(buffer.length * 2);
      for (const side of [0, 1]) buffer.getChannelData(side).forEach((x, i) => { both[2 * i + side] = x; });
      const bytes = new Uint8Array(both.buffer); let sound = '';
      for (let i = 0; i < bytes.length; i += 32768) sound += String.fromCharCode(...bytes.subarray(i, i + 32768));
      return { sound: btoa(sound), grid };
    }, { steps: cases[name], racked: racked(cases[name]), timed: racked(cases[name]) || effected(cases[name]), SR, SECONDS, DICE });
    out[name] = { x: new Float32Array(new Uint8Array(Buffer.from(sound, 'base64')).buffer), grid };
  }
  await b.close();
  return out;
}

// ---------- The native engine's ----------
const tool = buildEngine(), strip = path.join(work, 'strip.rgba');
fs.writeFileSync(strip, new Uint8Array(4000).fill(255)); // a white line, for Swell and to move along; otherwise the scanner is off
const GRID = ['steps', 'pitch', 'duration'];
let files = 0;
/** `more` are score lines after every step's settings. */
async function native(steps, { block = 512, more = [], seconds = SECONDS, watch = false } = {}) {
  const lines = [`block ${block}`, 'set isSynthMatrixEnabled 0 0', 'set synthMatrixVolume 0 0', 'set scannerTrim 0 -60', 'set volume 0 0.5', ...(watch ? ['watch'] : [])];
  const at = (s) => Math.ceil(s * SR / 128 - 1e-6) * 128;
  let from = 0;
  const until = (s) => { if (at(s) > from) lines.push(`run ${at(s) - from}`); from = at(s); };
  for (const [when, { playing = true, taps = [], ...s }] of steps) { until(when); lines.push('begin', ...scoreOf(s), ...more, 'end', playing ? 'play' : 'stop', ...taps.map(([voice, step]) => `tap ${voice} ${step}`)); }
  until(seconds);
  lines.push(...GRID.map(part => `tell droneSequencerVoices.${part}`));
  const n = ++files, score = path.join(work, `${n}.txt`), out = path.join(work, `${n}.f32`);
  fs.writeFileSync(score, lines.join('\n'));
  const told = JSON.parse((await promisify(execFile)(tool, ['sound', score, strip, '1000', '1', out])).stdout);
  const data = fs.readFileSync(out);
  fs.rmSync(out);
  return { x: new Float32Array(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength)), ...told };
}

/** What `f` gives for each, some at a time, in order. */
async function each(all, f, lanes = 4) {
  const out = [], left = [...all.entries()];
  await Promise.all(Array.from({ length: lanes }, async () => { for (let next; (next = left.shift());) out[next[0]] = await f(next[1]); }));
  return out;
}
const names = Object.keys(cases), lanes = 4;
const refs = Object.assign({}, ...await Promise.all(Array.from({ length: lanes }, (_, k) => web(names.filter((_, i) => i % lanes === k)))));
srv.close();
const owns = await each(names, name => native(cases[name]));
console.log('                                             apart    level   web level');
for (const [i, name] of names.entries()) {
  const { x: ref, grid } = refs[name], own = owns[i], gap = apart(withoutOffset(own.x), withoutOffset(ref)), level = db(rms(own.x)) - db(rms(ref));
  if (process.env.KEEP) for (const [who, x] of [['web', ref], ['own', own.x]]) fs.writeFileSync(`${process.env.KEEP}/${name.replace(/\W/g, '_')}.${who}.f32`, Buffer.from(x.buffer));
  console.log(`  ${name.padEnd(39)} ${gap.toFixed(1).padStart(7)}  ${level.toFixed(3).padStart(7)}  ${db(rms(ref)).toFixed(1).padStart(6)}`);
  if (!cases[name].some(([, s]) => s.taps || s.isSequencerGenerative || s.droneSequencerVoices.some(v => v.steps.some(Boolean)))) { need(own.x.every(x => x === 0), `${name}: has no steps, and sounds`); continue; }
  need(db(rms(ref)) > -70, `${name}: the web is silent, so nothing is compared`);
  need(gap < LIMIT, `${name}: ${gap.toFixed(1)} dB apart, over ${LIMIT}`);
  need(own.memory === 0, `${name}: the audio thread asked for memory ${own.memory} times`);
  need(own.x.every(Number.isFinite), `${name}: not a number`);
  for (const [k, part] of GRID.entries()) { const theirs = grid.flatMap(v => v[part].map(Number)); need(own.told?.[k].length === theirs.length && theirs.every((x, n) => Math.abs(x - own.told[k][n]) < 1e-9), `${name}: the ${part} left are not the web's`); }
  if (name.startsWith('Generative')) { const first = cases[name][0][1].droneSequencerVoices, moved = grid.reduce((n, v, i) => n + v.steps.filter((_, k) => GRID.some(part => v[part][k] !== first[i][part][k])).length, 0); console.log(`    grid: ${moved} of 64 steps changed, the same ones`); need(moved > 5, `${name}: changed only ${moved} steps`); }
}
if (!only) {
  need(shipped.length >= 20 && scenes.length >= 14, 'shipped sequences are missing');
  // The dice, which both sides share, are fair.
  const noise = new (load('rack/voices.ts').Noise)(DICE), throws = Array.from({ length: 4000 }, () => (noise.next() + 1) / 2);
  for (const p of [0.1, 0.5, 0.9]) { const share = throws.filter(x => x < p).length / 4000; need(Math.abs(share - p) < 0.03, `a chance of ${p} comes up ${share}`); }

  // ---------- When the steps fall ----------
  const { StepScheduler, swungStepDuration } = load('lib/stepScheduler.ts'), { ScannerClock } = load('audio/scannerClock.ts');
  /** The web's two clocks together, polled more often than the app does. */
  const clocks = (s, seqFrom) => {
    const steps = [], scans = [], scanner = new ScannerClock(), bpm = s.droneSequencerSyncToGlobal ? s.bpm : s.droneSequencerBpm;
    const seq = new StepScheduler({ lookahead: 0.002, stepDuration: (k) => swungStepDuration(bpm, s.droneSequencerSwing, k), onStep: (k, at) => steps.push([at, k]) });
    for (let now = 0; now < SECONDS; now += 0.001) {
      if (now >= seqFrom) { if (!seq.running) { const join = s.droneSequencerSyncToGlobal ? scanner.nextOn(1) : null; seq.start(now, 0, join === null ? undefined : Math.max(0, join - now)); seq.clock = 1; } seq.poll(now); }
      scanner.poll(now, 1, s.bpm, s.droneSequencerSyncToGlobal ? seq : null, ({ time, seconds }) => scans.push([time, seconds]));
    }
    // It schedules its own steps 100 ms ahead: some of the last are past the end.
    return { steps: steps.filter(([t]) => t < SECONDS - 0.01), scans: scans.filter(([t]) => t < SECONDS - 0.01) };
  };
  const both = { ...sure(JAZZ), isSynthMatrixEnabled: true, isSequencerEnabled: true, scanSpeed: 0.2, scanCenterX: 0.5, formulaX: 't * w * 0.05', formulaY: 'h / 2', bpm: 96, droneSequencerBpm: 133, droneSequencerSwing: 0.4 };
  for (const [what, s, from] of [['each its own tempo', both, 0], ['synced, with swing', { ...both, droneSequencerSyncToGlobal: true }, 0], ['synced, joining the scanner', { ...both, droneSequencerSyncToGlobal: true }, 1.03]]) {
    const own = await native(from ? [[0, { ...s, isDroneSequencerEnabled: false }], [from, s]] : [[0, s]], { block: 64, watch: true }), theirs = clocks(s, from);
    const late = (a, b) => Math.max(...a.map(([t], k) => Math.abs(t / SR - (b[k]?.[0] ?? Infinity)))) * 1000;
    const steps = own.steps.filter(([t]) => t < (SECONDS - 0.01) * SR), scans = own.scans.filter(([t]) => t < (SECONDS - 0.01) * SR);
    const [a, b] = [late(steps, theirs.steps), late(scans, theirs.scans)];
    console.log(`Steps, ${what}: ${steps.length} within ${a.toFixed(2)} ms, the scanner's ${scans.length} within ${b.toFixed(2)} ms`);
    need(steps.length === theirs.steps.length && a < 1.4 && steps.every(([, k], n) => k === theirs.steps[n][1]), `${what}: the sequencer's steps are not the web's`);
    // Each time is the end of the buffer the scan was in.
    need(scans.length === theirs.scans.length && b < 1.4, `${what}: the scanner's steps are not the web's`);
    if (scans.length !== theirs.scans.length) continue;
    // How far it moves on each step is the time since the one before.
    const moved = scans.map(([, x], k) => (k ? x - scans[k - 1][1] : 0)), ratio = moved.slice(2).map((d, k) => d / theirs.scans[k + 2][1]);
    need(Math.max(...ratio) / Math.min(...ratio) < 1.01, `${what}: the scan moves unevenly, ${Math.min(...ratio)} to ${Math.max(...ratio)}`);
  }

  const mixed = [[0, { ...RICH, ...four(1), isSequencerGenerative: true, sequencerMutationRate: 0.3, isSynthMatrixEnabled: true }], [1.3, voices(RICH, (v, i) => (i === 1 ? { type: 'bell' } : {}))], [2.2, { ...RICH, droneSequencerBpm: 93.7 }]], plain = (await native(mixed)).x;
  for (const block of [64, 471, 4096]) { const x = (await native(mixed, { block })).x; let d = 0; for (let i = 0; i < x.length; i++) d = Math.max(d, Math.abs(x[i] - plain[i])); console.log(`Buffers of ${block}: differ by ${d}`); need(d === 0, `buffers of ${block} change the sound by ${d}`); }

  const loudest = (x, from, to) => { let m = 0; for (let i = from * SR * 2; i < to * SR * 2; i++) m = Math.max(m, Math.abs(x[i])); return m; };
  const off = { ...RICH, isDroneSequencerEnabled: false }, never = loudest((await native([[0, off]], { seconds: 1 })).x, 0, 1), ended = (await native([[0, RICH], [1, off]], { seconds: 3 })).x;
  const stopped = loudest((await native([[0, { ...RICH, playing: false, taps: [[0, 0]] }]], { seconds: 1 })).x, 0, 1);
  console.log(`Silent: off ${never}, tapped while stopped ${stopped}, a second after it is turned off ${loudest(ended, 2, 3)} (it peaked at ${loudest(ended, 0, 1).toFixed(2)})`);
  need(never === 0 && stopped === 0, 'a sequencer that is off sounds'); need(loudest(ended, 2, 3) === 0 && loudest(ended, 0, 1) > 0.05, 'a sequencer turned off sounds, or never did');

  const steady = [[0, RICH]], base = (await native(steady)).x, all = (part, v) => Array.from({ length: 64 }, (_, i) => `set droneSequencerVoices.${part} ${i} ${v}`), four4 = (key, v) => [0, 1, 2, 3].map(i => `set ${key} ${i} ${v}`);
  const notices = {
    'level 100 → 94 %': ['set droneSequencerOverallVolume 0 0.94'], 'voice 2 one dB up': [`set droneSequencerMasterVolumes 1 ${0.8 * 10 ** (1 / 20)}`], 'one step louder': ['set droneSequencerVoices.volume 0 1'],
    'one step off': ['set droneSequencerVoices.steps 0 0'], 'one note a step up': ['set droneSequencerVoices.pitch 0 39'], 'tempo 1 % up': [`set droneSequencerBpm 0 ${RICH.droneSequencerBpm * 1.01}`], 'swing 20 → 22 %': ['set droneSequencerSwing 0 0.22'],
    'lengths 70 → 77 %': all('duration', 0.77), 'chance 100 → 95 %': all('probability', 0.95), 'the scale let go': ['set droneSequencerLinkToMatrix 0 0'], 'attack 10 ms longer': four4('droneSequencerVoices.adsr.attack', 0.06),
    'release 10 % longer': four4('droneSequencerVoices.adsr.release', 0.22), 'sustain 5 % up': four4('droneSequencerVoices.adsr.sustain', 0.45), 'an effect': ['set seqMovementEffect 0 tremolo'], 'a wave': ['set droneSequencerVoices.type 0 sine'], 'Generative': ['set isSequencerGenerative 0 1'],
  };
  const planted = await each(Object.values(notices), more => native(steady, { more }));
  for (const [i, what] of Object.keys(notices).entries()) { const gap = apart(planted[i].x, base); console.log(`Notices ${what}: ${gap.toFixed(1)} dB`); need(gap > LIMIT + 2, `would miss ${what}`); }
}
let most = 0;
for (const name of [...names].sort((a, b) => owns[names.indexOf(b)].load - owns[names.indexOf(a)].load).slice(0, 4)) most = Math.max(most, (await native(cases[name])).load);
console.log(`The engine takes at most ${(100 * most).toFixed(1)} % of the time there is, on this machine`);
need(most < 0.25, 'the engine is too slow for a phone');
need(!errs.length, `the page complained: ${errs.slice(0, 3).join(' | ')}`);
if (fails.length) { console.error(`\nFAIL\n- ${fails.join('\n- ')}`); process.exit(1); }
console.log('\nOK: the native drone sequencer sounds as the web does');
