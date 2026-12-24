// The native drone against the web's (roadmap 2.46). The app's own src/audio/drone.ts plays
// each preset, scene and setting in headless Chromium through OfflineAudioContext, and
// native/core/src/drone.cpp plays the same. Both are given the same
// noise for their reverbs and effects. Measured, as in native-sound-check.mjs:
//   apart    how far their spectra are from each other every 21 ms, in dB under the sound
//   level    the difference in loudness
//   buffers  the engine asked for 64, 471 or 4096 samples at a time: the same samples
//   silent   a drone that is off, or whose release is over, is exactly nothing
//   load     the share of the time there is that the engine takes, for the heaviest four, each alone
//   notices  settings put a little out
//   node scripts/native-drone-check.mjs [part of a name]
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { promisify } from 'node:util';
import { chromium, esbuild, load, root } from './patch-app.mjs';
import { SLIDERS, buildEngine, scoreOf, work } from './native/engine.mjs';
import { apart, db, rms, withoutOffset } from './native/compare.mjs';
import { DRONE_FILE } from './native/resources.mjs';

const SECONDS = 4, SR = 48000, LIMIT = -40, only = process.argv[2];
const { DRONE_DEFAULTS: D, defaultDroneVoices } = load('audio/droneDefaults.ts'), { LFO_RANGES } = load('audio/headroom.ts'), { DRONE_DIALS } = load('rack/bank.ts');

// ---------- What is played ----------
/** The drone as Reset leaves it, in the saved format's fields, switched on. */
const REST = {
  isDroneEnabled: true, droneMasterVolume: D.volume, droneFilterCutoff: D.cutoff, droneFilterResonance: D.resonance, droneSpread: D.spread,
  droneLfoFreq: D.lfoFreq, droneLfoAmount: D.lfoAmount, droneLfoTarget: D.lfoTarget, droneSaturation: D.saturation, droneReverbSend: D.reverbSend,
  droneSubAmount: D.subAmount, droneVoices: defaultDroneVoices(), droneTrim: 0,
  ...Object.fromEntries(['Character', 'Movement', 'Diffusion', 'Texture'].flatMap(slot => [[`drone${slot}Effect`, 'none'], [`drone${slot}Params`, {}]])),
};
/** On saws, so that the filter has something to do, and with something in every setting. */
const SAWS = { ...REST, droneVoices: REST.droneVoices.map((v, i) => ({ ...v, type: 'sawtooth', freq: 2 * v.freq, detune: 3 * i })) };
const RICH = { ...SAWS, droneMasterVolume: 0.8, droneFilterCutoff: 900, droneFilterResonance: 6, droneSpread: 0.4, droneLfoFreq: 3, droneLfoAmount: 300, droneSaturation: 0.6, droneSubAmount: 0.7, droneReverbSend: 0.3 };
const voices = (s, more) => ({ ...s, droneVoices: s.droneVoices.map((v, i) => ({ ...v, ...(typeof more === 'function' ? more(v, i) : more) })) });
// Loud, and up where Radio's narrow band is: its steps are a seventh of full scale, and of a sound
// smaller than one, only the rounding at a step's edge would be heard and compared.
const LOUD = { ...voices(SAWS, (v, i) => ({ volume: 1, freq: 220 * (i + 4) })), droneFilterCutoff: 6000 };
const MOVED = voices(RICH, (v, i) => ({ type: i % 2 ? 'square' : 'triangle', volume: 0.7, pan: 0.8 - 0.5 * i })), EVEN = { ...RICH, droneSpread: 0 }, ALONE = voices(SAWS, (v, i) => ({ volume: i === 1 ? 0.8 : 0 }));
const quick = { attack: 0, decay: 0, sustain: 1, release: 0 }, slow = { attack: 0.6, decay: 0.8, sustain: 0.3, release: 1.2 };
const lfo = (droneLfoTarget, droneLfoAmount, droneLfoFreq = 5) => ({ ...SAWS, droneLfoTarget, droneLfoAmount, droneLfoFreq });
const choices = load('lib/choices.ts'), SLOTS = ['Character', 'Movement', 'Diffusion', 'Texture'];
/** An effect in each slot named, its sliders at these values in turn. native-effects-check.mjs tries every one; here it is their place in the drone. */
const effects = (chosen, values = [0.6, 0.4]) => Object.fromEntries(Object.entries(chosen).flatMap(([slot, effect]) => [[`drone${slot}Effect`, effect], [`drone${slot}Params`, Object.fromEntries(SLIDERS[effect].map((k, i) => [k.id, values[i % values.length]]))]]));
// The textures are three along, so that Radio's coarse steps come after Fuzz, which is loud: after
// Crush's steps or under Swell's slow rise a rounding becomes a whole step, 32 to 35 dB under.
const four = (n, values) => effects(Object.fromEntries(SLOTS.map(slot => [slot, choices[`${slot.toUpperCase()}_EFFECTS`].filter(e => e.id !== 'none')[(n + (slot === 'Texture' ? 3 : 0)) % 6].id])), values);
// Without a delay, whose time Chromium glides twice as fast as it is told to in stereo.
const STILL = (values) => effects({ Character: 'howl', Movement: 'phaser', Texture: 'squash' }, values);
const effected = (steps) => steps.some(([, s]) => SLOTS.some(slot => s[`drone${slot}Effect`] !== 'none'));
const shipped = JSON.parse(fs.readFileSync(DRONE_FILE)).filter(d => d.kind !== 'start');
const RACK = ['fold', 'ladder', 'string', 'bell'], racked = (steps) => steps.some(([, s]) => s.droneVoices.some(v => RACK.includes(v.type)));
const SWELL = effects({ Character: 'swell' }, [0.3, 0.8]);
// Each is [second, settings] in turn; `playing` false is Stop.
const cases = {
  // Without a scene's sequence, which is native-sequencer-check.mjs's.
  ...Object.fromEntries(shipped.map(d => [d.name, [[0, { ...REST, ...d.data, droneTrim: d.trim, isDroneEnabled: true, isDroneSequencerEnabled: false }]]])),
  'as Reset leaves it': [[0, REST]],
  ...Object.fromEntries(['sine', 'triangle', 'square', 'sawtooth'].map(type => [`all ${type}`, [[0, voices(SAWS, { type })]]])),
  ...Object.fromEntries(Object.entries(LFO_RANGES).map(([t, r]) => [`LFO on ${t}, all of it`, [[0, lfo(t, r.max)]]])),
  'LFO at 20 Hz on resonance': [[0, lfo('resonance', 8, 20)]], 'LFO past its range': [[0, lfo('pan', 2000)]],
  'LFO slowly down to its floor': [[0, lfo('cutoff', 2000, 0.7)]], 'LFO fast down to its floor': [[0, { ...lfo('cutoff', 2000, 20), droneFilterResonance: 6 }]], 'LFO on a cutoff under its floor': [[0, { ...lfo('cutoff', 400), droneFilterCutoff: 40 }]],
  'LFO from target to target': [[0, RICH], [1, { ...RICH, droneLfoTarget: 'volume', droneLfoAmount: 0.5 }], [2, { ...RICH, droneLfoTarget: 'pan', droneLfoAmount: 1 }], [2.2, { ...RICH, droneLfoTarget: 'resonance', droneLfoAmount: 5 }]],
  'LFO off for long, then on': [[0, RICH], [0.4, { ...RICH, droneLfoAmount: 0 }], [2.8, { ...RICH, droneLfoAmount: 0, droneSubAmount: 0.5 }], [3, RICH]],
  'cutoff moved under the LFO': [[0, lfo('cutoff', 1500)], [1, { ...lfo('cutoff', 1500), droneFilterCutoff: 300 }]],
  'LFO moved while the drone is off': [[0, { ...EVEN, isDroneEnabled: false }], [0.5, { ...EVEN, droneLfoAmount: 700 }]],
  // An export's Rack is a block or two ahead once it runs, so they go over together, at the first
  // Rack voice; without drift and space, which on the web begin with it and here with the engine.
  'oscillators over to the Rack': ['sawtooth', 'bell'].map((type, i) => [1.5 * i, { ...voices(SAWS, { type }), droneRack: { ...DRONE_DIALS, drift: 0, space: 0, shimmer: 0 } }]),
  'LFO deep in the cutoff': [[0, { ...lfo('cutoff', 1800), droneFilterCutoff: 2200 }]], 'LFO on a low cutoff': [[0, { ...lfo('cutoff', 240, 0.5), droneFilterCutoff: 300 }]],
  'reverb': [[0, { ...SAWS, droneReverbSend: 1 }]], 'reverb on, then off, and its tail': [[0, SAWS], [0.8, { ...SAWS, droneReverbSend: 0.6 }], [1.6, { ...SAWS, droneReverbSend: 0.6, isDroneEnabled: false }], [3.2, SAWS]],
  'subs': [[0, { ...REST, droneSubAmount: 1 }]], 'saturated': [[0, { ...SAWS, droneSaturation: 1 }]],
  'resonance 30, saturated': [[0, { ...SAWS, droneFilterResonance: 30, droneFilterCutoff: 440, droneSaturation: 0.8 }]],
  'spread 100 %': [[0, { ...SAWS, droneSpread: 1 }]], 'trimmed up': [[0, { ...REST, droneTrim: 9 }]],
  'ADSR at its ends': [[0, voices(SAWS, { adsr: quick })], [1, { ...voices(SAWS, { adsr: quick }), isDroneEnabled: false }]],
  'slow ADSR': [[0, voices(SAWS, { adsr: slow })], [2.4, { ...voices(SAWS, { adsr: slow }), isDroneEnabled: false }]],
  'sustain moved': [[0, SAWS], [0.05, voices(SAWS, { adsr: { ...quick, sustain: 0.4 } })], [1.5, voices(SAWS, { adsr: { ...quick, sustain: 1 } })]],
  'everything but pitch moved': [[0, { ...SAWS, droneSpread: 0.4 }], [0.6, MOVED], [1.6, { ...MOVED, droneLfoAmount: 100, droneLfoFreq: 6, droneTrim: -3 }], [2.6, { ...SAWS, droneSpread: 0.4 }]],
  // A browser rounds a gliding pitch and ends up to half a cent off, so that voices together
  // beat otherwise: one voice alone, whose spectrum shows its pitch.
  'pitch moved': [[0, ALONE], [0.6, { ...voices(ALONE, { freq: 330, detune: 20 }), droneSubAmount: 0 }], [2, { ...ALONE, droneSpread: 0.9 }]],
  // Without spread: the web's first glide to it, before the drone is on, shifts the waves a turn or two.
  'on, off, on again': [[0, { ...EVEN, isDroneEnabled: false }], [0.5, EVEN], [1.5, { ...EVEN, isDroneEnabled: false }], [1.8, EVEN], [2.4, { ...EVEN, isDroneEnabled: false }], [3.6, EVEN]],
  ...Object.fromEntries(RACK.map(type => [`all ${type}, under the LFO`, [[0, voices(lfo('spread', 40), { type })]]])),
  'Rack voices let go': [[0, voices(SAWS, { type: 'bell', adsr: slow })], [1.5, { ...voices(SAWS, { type: 'bell', adsr: slow }), isDroneEnabled: false }]],
  'Rack beside oscillators': [[0, voices(RICH, (v, i) => ({ type: i % 2 ? 'string' : 'square' }))], [1.5, { ...voices(RICH, (v, i) => ({ type: i % 2 ? 'string' : 'square' })), droneFilterCutoff: 1600, droneMasterVolume: 0.4 }]],
  ...Object.fromEntries([0, 1, 2, 3, 4, 5].map(n => [`four effects, set ${n + 1}`, [[0, { ...LOUD, ...four(n), isSynthMatrixEnabled: true }]]])),
  'effects moved, then taken off': [[0, { ...RICH, ...STILL([0.3, 0.5]) }], [1, { ...RICH, ...STILL([0.8, 0.4]) }], [2.5, RICH]],
  'effects go on as the drone stops': [[0, { ...voices(SAWS, { adsr: quick }), ...four(0) }], [1.5, { ...voices(SAWS, { adsr: quick }), ...four(0), isDroneEnabled: false }]],
  'effects over Play, Stop, Play': [0, 1.5, 2].map((t, i) => [t, { ...RICH, ...four(3), droneReverbSend: 0, playing: i !== 1 }]),
  // Swell rises with the scanner's voices, which are turned down to nothing here.
  'Swell under the scanner': [[0, { ...SAWS, ...SWELL, isSynthMatrixEnabled: true }]],
  'Play, Stop, Play': [[0, RICH], [1.5, { ...RICH, playing: false }], [1.7, RICH]],
};
// At Stop the web takes the effects away while the master fades, and the engine lets them ring:
// not compared, and without the drone's reverb, which would still hold it after the next Play.
// And a Rack that begins in the middle of an export, as only this check has it do, plays its first
// 21 ms as long again after that as it began late.
const apartFrom = { 'effects over Play, Stop, Play': [[1.5, 2]], 'oscillators over to the Rack': [[1.51, 1.55], [3.01, 3.05]] };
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
  stdin: { contents: `export * from './drone'; export * from './effectChain'; export * from './masterBus'; export { DRONE_DIALS } from '../rack/bank'; export { Noise } from '../rack/voices';
    export { prepareRack } from '../rack/section'; export { OfflineClock, setOfflineClock } from '../bounce/offlineClock'; export { renderOffline } from '../bounce/renderOffline';`, resolveDir: path.join(root, 'src/audio'), loader: 'ts' },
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
    const text = await pg.evaluate(async ({ steps, racked, timed, SR, SECONDS }) => {
      // The numbers the engine draws, from the start for each noise and each reverb.
      const M = window.M, roll = (seed, f) => { const noise = new M.Noise(seed); Math.random = () => (noise.next() + 1) / 2; return f(); };
      const ctx = new OfflineAudioContext(2, SR * SECONDS, SR);
      const clock = timed ? new M.OfflineClock() : null; // as Export WAV plays the Rack and Swell
      if (racked) await M.prepareRack(ctx, ['ladder']);
      if (timed) M.setOfflineClock(clock);
      const bus = M.buildMasterBus(ctx, { volume: 0.5, playing: false, ceilingDb: -1, reverb: false });
      bus.output.connect(ctx.destination);
      // As App.tsx makes them from the saved fields.
      const settings = (s) => ({
        enabled: s.isDroneEnabled, playing: s.playing ?? true, voices: s.droneVoices, level: s.droneMasterVolume * 10 ** (s.droneTrim / 20),
        cutoff: s.droneFilterCutoff, resonance: s.droneFilterResonance, spread: s.droneSpread, lfoFreq: s.droneLfoFreq, lfoAmount: s.droneLfoAmount,
        lfoTarget: s.droneLfoTarget, saturation: s.droneSaturation, reverbSend: s.droneReverbSend, subAmount: s.droneSubAmount, rack: s.droneRack ?? M.DRONE_DIALS,
      });
      const { drone: chain } = roll(1, () => M.buildEffects(ctx, { scannerTrim: 1, sounding: () => !!steps[0][1].isSynthMatrixEnabled }));
      let was = null;
      const fill = (s) => {
        // As in the app, sliders nobody moved are the same object.
        const now = Object.fromEntries(['Character', 'Movement', 'Diffusion', 'Texture'].map(slot => [slot.toLowerCase(), { effect: s[`drone${slot}Effect`], params: s[`drone${slot}Params`] }]));
        for (const slot in now) if (was && JSON.stringify(was[slot].params) === JSON.stringify(now[slot].params)) now[slot].params = was[slot].params;
        roll(1, () => chain.set(was = now, s.playing ?? true));
      };
      const drone = roll(2, () => M.buildDrone(ctx, { settings: { ...settings(steps[0][1]), playing: false }, effects: chain, to: bus.input })); // 2: drone.cpp's ROOM
      const act = (s) => {
        const now = ctx.currentTime, on = s.playing ?? true;
        roll(2, () => drone.set(settings(s), now));
        fill(s);
        bus.setLevel(0.5, on, now);
      };
      act(steps[0][1]);
      const left = steps.slice(1);
      let buffer;
      if (timed) {
        buffer = await M.renderOffline({ ctx, signal: new AbortController().signal, onFrame: (time) => { clock.advance(time); while (left.length && left[0][0] <= time) act(left.shift()[1]); clock.endFrame(); } }).finally(() => M.setOfflineClock(null));
      } else {
        for (const [at, s] of left) ctx.suspend(at).then(() => { act(s); ctx.resume(); });
        buffer = await ctx.startRendering();
      }
      const both = new Float32Array(buffer.length * 2);
      for (const side of [0, 1]) buffer.getChannelData(side).forEach((x, i) => { both[2 * i + side] = x; });
      const bytes = new Uint8Array(both.buffer); let s64 = '';
      for (let i = 0; i < bytes.length; i += 32768) s64 += String.fromCharCode(...bytes.subarray(i, i + 32768));
      return btoa(s64);
    }, { steps: cases[name], racked: racked(cases[name]), timed: racked(cases[name]) || effected(cases[name]), SR, SECONDS });
    out[name] = new Float32Array(new Uint8Array(Buffer.from(text, 'base64')).buffer);
  }
  await b.close();
  return out;
}

// ---------- The native engine's ----------
const tool = buildEngine(), dot = path.join(work, 'dot.rgba');
fs.writeFileSync(dot, new Uint8Array(4).fill(255)); // a white dot, for Swell; otherwise the scanner is off
let files = 0;
/** `more` are score lines after every step's settings. */
async function native(steps, { block = 512, more = [], seconds = SECONDS } = {}) {
  const lines = [`block ${block}`, 'set isSynthMatrixEnabled 0 0', 'set synthMatrixVolume 0 0', 'set scannerTrim 0 -60', 'set volume 0 0.5'];
  const at = (s) => Math.ceil(s * SR / 128 - 1e-6) * 128;
  let from = 0;
  const until = (s) => { if (at(s) > from) lines.push(`run ${at(s) - from}`); from = at(s); };
  for (const [when, { playing = true, ...s }] of steps) { until(when); lines.push('begin', ...scoreOf(s), ...more, 'end', playing ? 'play' : 'stop'); }
  until(seconds);
  const n = ++files, score = path.join(work, `${n}.txt`), out = path.join(work, `${n}.f32`);
  fs.writeFileSync(score, lines.join('\n'));
  const told = JSON.parse((await promisify(execFile)(tool, ['sound', score, dot, '1', '1', out])).stdout);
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
const names = Object.keys(cases), lanes = 4, fails = [], need = (ok, what) => { if (!ok) fails.push(what); };
const refs = Object.assign({}, ...await Promise.all(Array.from({ length: lanes }, (_, k) => web(names.filter((_, i) => i % lanes === k)))));
srv.close();
const owns = await each(names, name => native(cases[name]));
console.log('                                      apart    level   web level');
for (const [i, name] of names.entries()) {
  const ref = refs[name], own = owns[i], cut = (x) => (apartFrom[name] ?? []).reduce((y, [from, to]) => y.fill(0, 2 * SR * from, 2 * SR * to), withoutOffset(x)), gap = apart(cut(own.x), cut(ref)), level = db(rms(own.x)) - db(rms(ref));
  if (process.env.KEEP) for (const [who, x] of [['web', ref], ['own', own.x]]) fs.writeFileSync(`${process.env.KEEP}/${name.replace(/\W/g, '_')}.${who}.f32`, Buffer.from(x.buffer));
  console.log(`  ${name.padEnd(32)} ${gap.toFixed(1).padStart(7)}  ${level.toFixed(3).padStart(7)}  ${db(rms(ref)).toFixed(1).padStart(6)}`);
  need(db(rms(ref)) > -70, `${name}: the web is silent, so nothing is compared`);
  need(gap < LIMIT, `${name}: ${gap.toFixed(1)} dB apart, over ${LIMIT}`);
  need(own.memory === 0, `${name}: the audio thread asked for memory ${own.memory} times`);
  need(own.x.every(Number.isFinite), `${name}: not a number`);
}
if (!only) {
  need(shipped.length > 30, 'the shipped drones are missing');
  const moved = cases['everything but pitch moved'], plain = (await native(moved)).x;
  for (const block of [64, 471, 4096]) { const x = (await native(moved, { block })).x; let d = 0; for (let i = 0; i < x.length; i++) d = Math.max(d, Math.abs(x[i] - plain[i])); console.log(`Buffers of ${block}: differ by ${d}`); need(d === 0, `buffers of ${block} change the sound by ${d}`); }

  const loudest = (x, from, to) => { let m = 0; for (let i = from * SR * 2; i < to * SR * 2; i++) m = Math.max(m, Math.abs(x[i])); return m; };
  const off = loudest((await native([[0, { ...RICH, isDroneEnabled: false }]], { seconds: 1 })).x, 0, 1), ended = (await native([[0, voices(RICH, { adsr: quick })], [1, { ...voices(RICH, { adsr: quick }), isDroneEnabled: false }]], { seconds: 9 })).x;
  const swell = loudest((await native([[0, { ...SAWS, ...SWELL }]], { seconds: 2 })).x, 0, 2);
  need(swell === 0, 'Swell rises with no scanner');
  console.log(`Silent: off ${off}, Swell with no scanner ${swell}, 7 s after a quick release ${loudest(ended, 8, 9)} (it peaked at ${loudest(ended, 0, 1).toFixed(2)})`);
  need(off === 0, 'a drone that is off sounds'); need(loudest(ended, 8, 9) === 0 && loudest(ended, 0, 1) > 0.05, 'a drone whose release is over sounds, or never did');

  const steady = [[0, RICH]], base = (await native(steady)).x;
  const notices = {
    'level 0.5 dB up': [`set droneTrim 0 0.5`], 'voice 2 one dB up': [`set droneVoices.volume 1 ${0.5 * 10 ** (1 / 20)}`], 'voice 3 two cents sharp': ['set droneVoices.detune 2 8'],
    'cutoff 5 % up': ['set droneFilterCutoff 0 945'], 'resonance 1 dB up': ['set droneFilterResonance 0 7'], 'spread 3 cents more': ['set droneSpread 0 0.43'],
    'LFO 5 % faster': ['set droneLfoFreq 0 3.15'], 'LFO 10 % deeper': ['set droneLfoAmount 0 330'], 'saturation 60 → 70 %': ['set droneSaturation 0 0.7'], 'reverb 30 → 35 %': ['set droneReverbSend 0 0.35'], 'subs 70 → 77 %': ['set droneSubAmount 0 0.77'], 'an effect': ['set droneMovementEffect 0 tremolo'],
    'pan of voice 1': ['set droneVoices.pan 0 -0.4'], 'attack 0.1 → 0.2 s': [0, 1, 2, 3].map(i => `set droneVoices.adsr.attack ${i} 0.2`), 'sustain 70 → 72 %': [0, 1, 2, 3].map(i => `set droneVoices.adsr.sustain ${i} 0.72`),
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
console.log('\nOK: the native drone sounds as the web does');
