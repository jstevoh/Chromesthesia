// The native engine's sound against the web's (roadmap 2.41). The app's own modules
// (scanFormula, scanner, effectChain, masterBus) play each patch in headless Chromium through
// OfflineAudioContext; native/core plays the same patch over the same picture, each
// through its effects and at its trim. Measured:
//   apart    how far their spectra are from each other every 21 ms, in dB under the sound. The
//            waves themselves drift apart by a hundredth of a turn in 3 s, unheard: a browser
//            rounds a gliding pitch to a float, and the engine doesn't
//   level    the difference in loudness
//   midi     the messages of its notes against the web's (src/midi/noteOut.ts), one for one: every
//            other case on one channel, the rest on a channel for each point
//   buffers  the engine asked for 64, 471 or 4096 samples at a time: the same samples
//   memory   none taken or given back on the audio thread, nor when a reverb is changed
//   load     the share of the time there is that the engine takes
//   more     17 to 32 points, which the web doesn't have, against the web's sixteen: as loud,
//            and gone without a trace when the count falls
//   notices  a level 0.5 dB out, a detune of 2 cents, an attack a third longer
//   node scripts/native-sound-check.mjs [part of a name]
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { chromium, esbuild, root } from './patch-app.mjs';
import { PATCHES, buildEngine, savedPatch, scoreOf, trimOf, work } from './native/engine.mjs';
import { apart, db, rms, withoutOffset } from './native/compare.mjs';

const SECONDS = 3, SR = 48000, W = 160, H = 90, only = process.argv[2];
const LIMIT = -40; // dB: how far apart they may be
// On steps a voice's own wave (sine or triangle, by hue) changes up to 2.7 ms late on the web,
// which can only swap it between blocks. With one wave for all, these too are under -47 dB.
const STEPPED_LIMIT = -35;
const each = (x) => Array.from({ length: 16 }, () => x);

// Every hue across, bright to black down it, with grey and black patches.
const picture = new Uint8Array(W * H * 4);
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
  const patch = (Math.floor(x / 9) * 7 + Math.floor(y / 9) * 5) % 11, light = patch === 0 ? 0 : 1 - 0.8 * y / H;
  const c = (n) => { const k = (n + 12 * x / W) % 12; return patch === 3 ? 0.5 : 0.5 - 0.5 * Math.max(-1, Math.min(k - 3, 9 - k, 1)); };
  picture.set([c(0), c(8), c(4)].map(v => Math.round(255 * v * light)).concat(255), (y * W + x) * 4);
}

// Chance falls differently in each, so a patch that throws dice gets numbers that only look it.
for (const p of PATCHES) for (const f of ['formulaX', 'formulaY']) p.settings[f] = p.settings[f].replaceAll('Math.random()', '(Math.abs(Math.sin(t * 977 + i * 13.7) * 4375.85) % 1)');
// The settings below are heard without effects, which would cover what they do.
const NO_EFFECTS = Object.fromEntries(['character', 'movement', 'diffusion', 'texture'].flatMap(s => [[`${s}Effect`, 'none'], [`${s}Params`, {}]]));
const first = { ...savedPatch(PATCHES.find(p => p.name === 'First Light')), ...NO_EFFECTS }, with_ = (more, then) => ({ patch: { ...first, ...more }, ...then });
const slow = each({ attack: 0.4, decay: 0.3, sustain: 0.7, release: 0.5 });
const mapped = (more) => first.voiceMappings.map(m => ({ ...m, ...more }));
const rackOf = (name) => PATCHES.find(p => p.name === name).settings.rack;
const moving = { formulaX: 'w * (0.5 + 0.48 * Math.sin(t * 1.5 + i * 0.7))', formulaY: 'h * (0.5 + 0.45 * Math.sin(t * 2.7 + i * 1.3))' };
const cases = {
  ...Object.fromEntries(PATCHES.map(p => [p.name, { patch: savedPatch(p), trim: trimOf(p.name) }])),
  '4 voices': with_({ ...moving, voiceCount: 4 }), '8 voices, fixed level': with_({ ...moving, voiceCount: 8, autoLevel: false }),
  ...Object.fromEntries([1, 2, 3, 7, 11, 15].map(n => [`${n} voice${n > 1 ? 's' : ''}`, with_({ ...moving, voiceCount: n })])), '14 voices on one note': with_({ ...moving, voiceCount: 14, pitchMode: 'picture' }),
  ...Object.fromEntries([1, 5, 14].map(n => [`the Rack, ${n} voice${n > 1 ? 's' : ''}`, with_({ ...moving, voiceCount: n, rack: rackOf('Bowed Horizon') })])), '1 voice, fixed level': with_({ ...moving, voiceCount: 1, autoLevel: false }),
  'linear pitch': with_({ ...moving, pitchMode: 'linear' }), 'picture pitch, long glide': with_({ ...moving, pitchMode: 'picture', glide: 0.4 }),
  'pitch from height': with_({ ...moving, pitchMode: 'picture', voiceMappings: mapped({ frequency: 'height', pan: 'x', cutoff: 'saturation' }) }),
  'HSL, Scriabin': with_({ ...moving, colourMode: 'hsl', hueWheel: 'scriabin', isScaleLocked: false }), 'OKLab, Newton': with_({ ...moving, hueWheel: 'newton' }), 'Harbisson': with_({ ...moving, hueWheel: 'harbisson', isScaleLocked: false }),
  'half quantized': with_({ ...moving, quantizeAmount: 0.5 }), 'Play on change': with_({ ...moving, playOnChange: true }), 'slow envelopes': with_({ ...moving, adsr: slow }),
  'steps': with_({ ...moving, isSequencerEnabled: true, bpm: 132 }), 'wide points': with_({ ...moving, scanPointSize: 9 }), 'evolving': with_({ ...moving, isEvolving: true, mutationAmount: 0.3 }),
  'saws': with_({ ...moving, voiceWaveShapes: each('sawtooth') }), 'squares': with_({ ...moving, voiceWaveShapes: each('square') }),
  'tables': with_({ ...moving, voiceWaveShapes: ['Organ', 'Brass', 'Strings', 'Electric Piano'].flatMap(w => [w, w, w, w]) }),
  'deep and dark': with_({ ...moving, baseFreq: 30, freqRange: 60, isScaleLocked: false }), 'loud, into the limiter': with_({ ...moving, ampMod: 5, voiceWaveShapes: each('square') }, { volume: 1 }),
  'every master slider': with_({ ...moving, masterReverbSend: 0.5, masterCompression: 0.6, masterSaturation: 0.4, masterFilterCutoff: 0.7 }),
  'the Rack, 4 voices': with_({ ...moving, voiceCount: 4, rack: rackOf('Glass Strings') }), 'the Rack, Play on change': with_({ ...moving, playOnChange: true, rack: rackOf('Krell Garden') }),
  'the Rack in, then out': { patch: with_({ ...moving, rack: rackOf('Slow Voltage') }).patch, then: [1.5, with_(moving).patch] }, 'the Rack, then Stop': { patch: savedPatch(PATCHES[0]), trim: trimOf(PATCHES[0].name), then: [1, with_({ ...moving, rack: rackOf('Bowed Horizon') }).patch], stop: 2.5 },
  'Swell on slow envelopes': with_({ ...moving, adsr: slow, triggerThreshold: 0.55, characterEffect: 'swell', characterParams: { attack: 0.9, sustain: 0.8 } }),
  'a new patch, then Stop': { patch: savedPatch(PATCHES[0]), trim: trimOf(PATCHES[0].name), then: [1, savedPatch(PATCHES.find(p => p.name === 'Solar Flare') ?? PATCHES[3]), trimOf('Solar Flare')], stop: 2.2 },
};
for (const name of Object.keys(cases)) if (only && !name.toLowerCase().includes(only.toLowerCase())) delete cases[name];

// ---------- The web's ----------
const worklet = { name: 'worklet', setup(b) {
  b.onResolve({ filter: /\?worker&url$/ }, () => ({ path: 'rack', namespace: 'worklet' }));
  b.onLoad({ filter: /.*/, namespace: 'worklet' }, () => ({ contents: 'export default "";' }));
  // The Rack's bounce plays a frame ahead of its notes. Here it is played twice: once to
  // hear the notes, and once with the engine's own sound of them, exact to the block.
  b.onResolve({ filter: /\/offlineRack$/ }, () => ({ path: 'offline', namespace: 'offline' }));
  b.onLoad({ filter: /.*/, namespace: 'offline' }, () => ({ contents: `export class OfflineRack {
    constructor(ctx, out) { this.ctx = ctx; if (window.rackSound) { const s = ctx.createBufferSource(); s.buffer = window.rackSound; s.connect(out); s.start(ctx.currentTime, ctx.currentTime); } }
    send(m) { window.rackNotes.push({ at: this.ctx.currentTime, m: structuredClone(m) }); }
  }` }));
} };
const code = (await esbuild.build({
  stdin: { contents: `export * from './audio/scanner'; export * from './audio/masterBus'; export * from './audio/effectChain'; export { Noise } from './rack/voices'; export * from './voices/voices'; export * from './lib/perceptual'; export * from './lib/scanFormula'; export * from './rack/engine'; export * from './midi/noteOut'; export * from './bounce/offlineClock';`, resolveDir: path.join(root, 'src'), loader: 'ts' },
  plugins: [worklet], bundle: true, write: false, format: 'iife', globalName: 'M', target: 'es2022',
})).outputFiles[0].text;
const errs = [], webMidi = {}, midiMode = (name) => (Object.keys(cases).indexOf(name) % 2 ? 'one' : 'each');
async function web(names) {
  const b = await chromium.launch(), pg = await b.newPage();
  pg.on('console', m => { if (m.type() !== 'log') errs.push(m.text()); });
  pg.on('pageerror', e => errs.push(e.message));
  await pg.setContent('<!doctype html><title>check</title>');
  await pg.addScriptTag({ content: code });
  const out = {};
  for (const name of names) {
    const { sound, midi } = await pg.evaluate(async ({ c: given, picture, W, H, SR, SECONDS }) => {
      const M = window.M;
      const render = async (c) => {
      window.rackNotes = [];
      const midi = window.midi = [], notes = new M.NoteOut((bytes, ms) => midi.push([ms, ...bytes]));
      notes.mode = c.midi;
      const clock = new M.OfflineClock(); // for the Rack's bounce, and Swell's timer
      M.setOfflineClock(clock);
      const ctx = new OfflineAudioContext(2, SR * SECONDS, SR);
      // The room's noise is random on the web: here it gets the engine's own numbers.
      const roll = (make) => {
        const noise = new M.Noise(1), random = Math.random;
        Math.random = () => (noise.next() + 1) / 2;
        try { return make(); } finally { Math.random = random; }
      };
      const bus = roll(() => M.buildMasterBus(ctx, { volume: 0.5, playing: false, ceilingDb: -1, reverb: !!c.patch.masterReverbSend }));
      bus.output.connect(ctx.destination);
      const gain = (db = 0) => 10 ** (db / 20);
      const { scanner: effects } = roll(() => M.buildEffects(ctx, { scannerTrim: gain(c.trim), sounding: () => scanner.sounding() > 0 }));
      effects.output.connect(bus.input);
      const scanner = M.buildScanner(ctx, { rack: c.patch.rack, to: effects.input, onNote: (at, i, ...how) => notes.voice(i, 1000 * at, ...how) });
      const putEffects = (p) => {
        roll(() => effects.set(Object.fromEntries(['character', 'movement', 'diffusion', 'texture'].map(s => [s, { effect: p[`${s}Effect`], params: p[`${s}Params`] }])), true));
      };
      putEffects(c.patch);
      bus.setLevel(c.volume ?? 0.5, true, 0);
      bus.setEffects({ reverbSend: c.patch.masterReverbSend ?? 0, compression: c.patch.masterCompression ?? 0, saturation: c.patch.masterSaturation ?? 0, filterCutoff: c.patch.masterFilterCutoff ?? 1 }, 0);
      let s, paths;
      const take = (p) => {
        s = { ...p, isMuted: false, adjustedScale: M.SCALES[p.scaleName].map(pc => (pc + p.rootNoteIndex) % 12).sort((a, b) => a - b), voicesOn: p.voiceCount === 16 ? p.enabledVoices : M.fewOn(p.fewVoicesOn, p.voiceCount) };
        paths = [p.formulaX, p.formulaY].map((text, k) => { const f = new M.ScanFormula(() => 0), why = f.set(text); if (why) throw new Error(why); if (paths) f.out = paths[k].out; return f; });
      };
      take(c.patch);
      // A voice's first note on a step is there from when the step is worked out, up to 100 ms
      // early and unheard; here from the step itself, so that the two are in phase.
      let time = 0, now;
      const { set, ...rest } = Object.getOwnPropertyDescriptor(AudioParam.prototype, 'value');
      Object.defineProperty(AudioParam.prototype, 'value', { ...rest, set(v) { if (now) this.setValueAtTime(v, now); else set.call(this, v); } });
      // Runs `run` with the render paused at a time; two may share a block, which can pause only once.
      const blocks = new Map(), onBlock = (time, run) => {
        const block = Math.ceil(time * SR / 128 - 1e-6), held = blocks.get(block);
        if (held) held.push(run);
        else if (block * 128 < SR * SECONDS) { blocks.set(block, [run]); ctx.suspend(block * 128 / SR).then(() => { for (const r of blocks.get(block)) r(); ctx.resume(); }); }
      };
      const drift = Array.from({ length: 16 }, () => ({ x: 0, y: 0 }));
      // App.tsx's scan loop, without the mouse.
      const scan = (seconds, at) => {
        time += seconds * (s.isScanSpeedSynced ? s.bpm / 60 * 0.25 * s.scanSpeed : s.scanSpeed * 0.6);
        const [X, Y] = paths.map(p => p.positions(time, 16, W, H, () => {})), readings = new Array(16).fill(null);
        for (let i = 0; i < s.voiceCount; i++) {
          const place = M.pathPlace(i, s.voiceCount);
          let x = X[place], y = Y[place];
          if (s.isEvolving) { x += drift[i].x * W * s.mutationAmount; y += drift[i].y * H * s.mutationAmount; }
          x = Math.max(0, Math.min(W - 1, (x - W / 2) * s.scanScale + W * s.scanCenterX)); y = Math.max(0, Math.min(H - 1, (y - H / 2) * s.scanScale + H * s.scanCenterY));
          if (!s.voicesOn[i]) continue;
          const px = Math.floor(x), py = Math.floor(y), radius = s.scanPointSize <= 1 ? 0 : Math.floor(s.scanPointSize / 2), sum = [0, 0, 0];
          const x0 = Math.max(0, px - radius), x1 = Math.min(W - 1, px + radius), y0 = Math.max(0, py - radius), y1 = Math.min(H - 1, py + radius);
          const span = Math.max(x1 - x0, y1 - y0, 1), stride = span > 5 ? Math.ceil(span / 5) : 1;
          let n = 0;
          for (let cy = y0; cy <= y1; cy += stride) for (let cx = x0; cx <= x1; cx += stride) { for (const k of [0, 1, 2]) sum[k] += picture[(cy * W + cx) * 4 + k]; n++; }
          readings[i] = { r: sum[0] / n, g: sum[1] / n, b: sum[2] / n, x: x / W, y: y / H };
        }
        const keep = Math.pow(0.95, seconds * 60);
        now = at;
        scanner.scan(readings, s, { at, whenHeard: run => (at ? onBlock(at, run) : run()), every: 1 }).forEach((note, i) => {
          if (note && s.isEvolving) drift[i] = { x: drift[i].x * keep + (note.hue - 0.5) * 2 * (1 - keep), y: drift[i].y * keep + (note.brightness - 0.5) * 2 * (1 - keep) };
        });
      };
      let step = 0.05, stopped = false;
      const frame = (t) => {
        if (c.then && t >= c.then[0] - 1e-6) { take(c.then[1]); scanner.setRack(s.rack); scanner.renew(); effects.renew(); putEffects(c.then[1]); effects.setTrim(gain(c.then[2]), ctx.currentTime); c.then = null; step = ctx.currentTime + 0.05; }
        // The app takes the effects out at Stop, and the fading sound is heard without them, trim
        // and all; the engine lets them fade with it.
        if (c.stop && t >= c.stop - 1e-6 && !stopped) { stopped = true; scanner.releaseRack(); scanner.stop(ctx.currentTime); scanner.setVolume(0, false, ctx.currentTime); bus.setLevel(0, false, ctx.currentTime); notes.allOff(1000 * ctx.currentTime); }
        if (stopped) return;
        if (!s.isSequencerEnabled) scan(1 / 60);
        else for (const length = 60 / (s.bpm * 4); step < t + 0.05; step += length) scan(length, step);
      };
      for (let k = 1; k / 60 < SECONDS; k++) onBlock(k / 60, () => frame(k / 60));
      for (let k = 1; k / 10 < SECONDS; k++) onBlock(k / 10, () => clock.advance(k / 10));
      frame(0);
      return ctx.startRendering().finally(() => Object.defineProperty(AudioParam.prototype, 'value', { ...rest, set }));
      };
      window.rackSound = null;
      let buffer = await render({ ...given });
      if (window.rackNotes.length) {
        const rack = new M.RackEngine(SR), sound = window.rackSound = new AudioBuffer({ length: SR * SECONDS, numberOfChannels: 2, sampleRate: SR }), notes = window.rackNotes;
        const [l, r] = [0, 1].map(side => sound.getChannelData(side));
        for (let i = 0; i < l.length; i += 128) {
          while (notes.length && notes[0].at * SR <= i + 0.5) { const { m } = notes.shift(); if ('set' in m) rack.set(m.set); else if ('play' in m) m.play.forEach(e => rack.push(e)); else rack.release(); }
          rack.process(l.subarray(i, i + 128), r.subarray(i, i + 128), 128, i / SR);
        }
        buffer = await render({ ...given });
      }
      const both = new Float32Array(buffer.length * 2);
      for (const side of [0, 1]) buffer.getChannelData(side).forEach((x, i) => { both[2 * i + side] = x; });
      const bytes = new Uint8Array(both.buffer); let s64 = '';
      for (let i = 0; i < bytes.length; i += 32768) s64 += String.fromCharCode(...bytes.subarray(i, i + 32768));
      return { sound: btoa(s64), midi: window.midi };
    }, { c: { ...cases[name], midi: midiMode(name) }, picture: [...picture], W, H, SR, SECONDS });
    out[name] = new Float32Array(new Uint8Array(Buffer.from(sound, 'base64')).buffer);
    webMidi[name] = midi;
  }
  await b.close();
  return out;
}

// ---------- The native engine's ----------
const tool = buildEngine(), rgba = path.join(work, 'picture.rgba');
fs.writeFileSync(rgba, picture);
let files = 0;
/** `more` are score lines after the patch's. */
function native(c, { block = 512, more = [], seconds = SECONDS } = {}) {
  const lines = [`block ${block}`, 'begin', ...scoreOf(c.patch), `set scannerTrim 0 ${c.trim ?? 0}`, `set volume 0 ${c.volume ?? 0.5}`, ...more, 'fresh', `midi ${c.midi === 'one' ? 1 : 2} 0`, 'play'];
  const at = (s) => Math.ceil(s * SR / 128 - 1e-6) * 128; // 2.2 s is a hair over a block in floats
  let from = 0;
  const until = (s) => { lines.push(`run ${at(s) - from}`); from = at(s); };
  if (c.then) { until(c.then[0]); lines.push('begin', ...scoreOf(c.then[1]), `set scannerTrim 0 ${c.then[2] ?? 0}`, 'fresh'); }
  if (c.stop) { until(c.stop); lines.push('stop'); }
  until(seconds);
  const n = ++files, score = path.join(work, `${n}.txt`), out = path.join(work, `${n}.f32`);
  fs.writeFileSync(score, lines.join('\n'));
  const told = JSON.parse(execFileSync(tool, ['sound', score, rgba, `${W}`, `${H}`, out]));
  const data = fs.readFileSync(out);
  return { x: new Float32Array(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength)), ...told };
}

const names = Object.keys(cases), lanes = 4;
const refs = Object.assign({}, ...await Promise.all(Array.from({ length: lanes }, (_, k) => web(names.filter((_, i) => i % lanes === k)))));
const fails = [], need = (ok, what) => { if (!ok) fails.push(what); };
let load = 0, messages = 0, latest = 0;
// Up to where the web may work a step out ahead of its time. Those of one moment may be in another order: a Stop lets go of all of them at once.
const inOrder = (midi) => midi.filter(m => m[0] < 1000 * SECONDS - 60).map(m => [Math.round(m[0] * 100) / 100, ...m.slice(1)]).sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2] || a[3] - b[3]);
console.log('                                  apart    level   web level');
for (const name of names) {
  const ref = refs[name], own = native({ ...cases[name], midi: midiMode(name) }), gap = apart(withoutOffset(own.x), withoutOffset(ref)), level = db(rms(own.x)) - db(rms(ref));
  if (process.env.KEEP) { fs.writeFileSync(`${process.env.KEEP}/${name.replace(/\W/g, '_')}.web.f32`, Buffer.from(ref.buffer)); fs.writeFileSync(`${process.env.KEEP}/${name.replace(/\W/g, '_')}.own.f32`, Buffer.from(own.x.buffer)); }
  load = Math.max(load, own.load);
  console.log(`  ${name.padEnd(28)} ${gap.toFixed(1).padStart(7)}  ${level.toFixed(3).padStart(7)}  ${db(rms(ref)).toFixed(1).padStart(6)}`);
  need(db(rms(ref)) > -70, `${name}: the web is silent, so nothing is compared`);
  const { patch, then } = cases[name], limit = [patch, then?.[1]].some(p => p?.isSequencerEnabled) ? STEPPED_LIMIT : LIMIT;
  need(gap < limit, `${name}: ${gap.toFixed(1)} dB apart, over ${limit}`);
  need(own.x.every(Number.isFinite), `${name}: not a number`);
  const [ours, theirs] = [own.midi, webMidi[name]].map(inOrder), odd = ours.length !== theirs.length ? Math.min(ours.length, theirs.length) : ours.findIndex((m, k) => Math.abs(m[0] - theirs[k][0]) > 0.02 || m[1] !== theirs[k][1] || m[2] !== theirs[k][2] || Math.abs(m[3] - theirs[k][3]) > 1);
  messages += theirs.length;
  for (const [k, m] of theirs.entries()) if (ours[k]) latest = Math.max(latest, Math.abs(m[0] - ours[k][0]));
  need(odd < 0, `${name}: MIDI message ${odd} of ${theirs.length} (${ours.length} here) is ${ours[odd]}, on the web ${theirs[odd]}`);
  need(theirs.length > 0, `${name}: the web sends no notes, so none are compared`);
  need(own.memory === 0, `${name}: took or gave back memory ${own.memory} times while playing`);
}
console.log(`MIDI: ${messages} messages, each at most ${latest.toFixed(3)} ms from the web's`);
if (!only) {
  need(names.length > PATCHES.length + 15, 'cases are missing');
  const c = cases.evolving, plain = native(c).x;
  for (const block of [64, 471, 4096]) { const d = Math.max(...native(c, { block }).x.reduce((m, v, i) => { m[0] = Math.max(m[0], Math.abs(v - plain[i])); return m; }, [0])); console.log(`Buffers of ${block}: differ by ${d}`); need(d === 0, `buffers of ${block} change the sound by ${d}`); }
  const notices = { '0.5 dB': [`set volume 0 ${0.5 * 10 ** (0.5 / 20)}`], '2 cents': [`set baseFreq 0 ${c.patch.baseFreq * 2 ** (2 / 1200)}`, `set freqRange 0 ${c.patch.freqRange * 2 ** (2 / 1200)}`, 'set isScaleLocked 0 0'], 'a longer attack': each(0).map((_, i) => `set adsr.attack ${i} ${c.patch.adsr[i].attack * 1.33}`) };
    for (const [what, more] of Object.entries(notices)) { const gap = apart(native(c, { more }).x, plain); console.log(`Notices ${what}: ${gap.toFixed(1)} dB`); need(gap > LIMIT + 5, `would miss ${what}`); }
}
if (!only || 'more'.includes(only.toLowerCase())) {
  const loud = (x) => db(rms(x.subarray(SR)));
  for (const [name, patch, more = []] of [['oscillators', { ...first, ...moving }], ['fixed level', { ...first, ...moving, autoLevel: false }], ...['Slow Voltage', 'Glass Strings', 'Bowed Horizon', 'Krell Garden'].map(n => [n, { ...first, ...moving, rack: rackOf(n) }]), ...['Neon Pulse', 'Golden Hour', 'Celestial Helix'].map(n => [n, savedPatch(PATCHES.find(p => p.name === n))]), ...['landscape', 'colour'].map(n => [n, { ...first, ...moving }, [`set soundMode 0 ${n}`]])]) {
    const at = {}, loads = {};
    for (const n of [16, 17, 24, 32]) { const own = native({ patch: { ...patch, voiceCount: n } }, { more }); at[n] = loud(own.x); loads[n] = own.load; need(own.memory === 0 && own.x.every(Number.isFinite), `${name}, ${n} points: memory or numbers`); }
    console.log(`  ${name.padEnd(16)} 16 points ${at[16].toFixed(1)} dB; ${[17, 24, 32].map(n => `${n}: ${(at[n] - at[16]).toFixed(1)}`).join(', ')} dB on that; load ${(100 * loads[16]).toFixed(1)} and ${(100 * loads[32]).toFixed(1)} %`);
    for (const n of [17, 24, 32]) need(Math.abs(at[n] - at[16]) < 4, `${name}: ${n} points are ${(at[n] - at[16]).toFixed(1)} dB from 16`);
    need(loads[32] < 0.4, `${name}: 32 points are too slow for a phone`); // half as much again as 16, whose limit is 25 %
    // From 32 to 1, which plays nothing: 7 s later, when strings have rung out, no more is left of them than of 16.
    const dark = { ...patch, voiceCount: 1, triggerThreshold: 1, characterEffect: 'none', movementEffect: 'none', diffusionEffect: 'none', textureEffect: 'none', ...(patch.rack && { rack: { ...patch.rack, space: 0, echo: 0, hold: 0, decay: 0 } }) };
    const [of16, of32] = [16, 32].map(n => Math.max(-100, db(rms(native({ patch: { ...patch, voiceCount: n }, then: [1, dark] }, { seconds: 9, more }).x.subarray(2 * 8 * SR)))));
    console.log(`    then nothing to play: ${of32.toFixed(0)} dB, ${of16.toFixed(0)} after 16`); need(of32 < -60, `${name}: something of the 32 goes on at ${of32.toFixed(0)} dB`);
  }
  const c = { patch: { ...first, ...moving, voiceCount: 32 } }, plain = native(c).x;
  need([64, 471, 4096].every(block => native(c, { block }).x.every((v, i) => v === plain[i])), '32 points: the size of the buffers changes the sound');
}
if (!only || 'reverb'.includes(only.toLowerCase())) {
  // Space's size is moved while it plays: the new reverb comes from the engine's own thread.
  // Once the old one has rung out (8 s) it has to sound as if it had been there all along.
  const start = ['block 512', 'begin', ...scoreOf({ ...first, diffusionEffect: 'space', diffusionParams: { size: 1, decay: 0.5, brightness: 0.5, mix: 1, predelay: 0.3 } })], move = ['begin', 'set diffusionParams 0 0', 'set diffusionParams 2 1', 'end'];
  const play = (name, lines) => { const score = path.join(work, `${name}.txt`), out = path.join(work, `${name}.f32`); fs.writeFileSync(score, lines.join('\n')); const told = JSON.parse(execFileSync(tool, ['sound', score, rgba, `${W}`, `${H}`, out])), d = fs.readFileSync(out); return { x: new Float32Array(d.buffer.slice(d.byteOffset, d.byteOffset + d.byteLength)).subarray(2 * 11 * SR), ...told }; };
  const moved = play('moved', [...start, 'fresh', 'play', `run ${SR}`, ...move, 'run 512', 'wait 1000', `run ${13 * SR - 512}`]);
  const from = play('from', [...start, ...move.slice(1, -1), 'fresh', 'play', `run ${14 * SR}`]), never = play('never', [...start, 'fresh', 'play', `run ${14 * SR}`]);
  const same = apart(moved.x, from.x), other = apart(moved.x, never.x);
  console.log(`A reverb moved while it plays: ${same.toFixed(1)} dB from one that was there from the start, ${other.toFixed(1)} from the old one`);
  need(same < LIMIT && other > LIMIT + 20, 'moving Space does not change its reverb');
  need(moved.memory === 0, `moving Space took memory on the audio thread ${moved.memory} times`);
}
console.log(`The engine takes at most ${(100 * load).toFixed(1)} % of the time there is, on this machine`);
need(load < 0.25, 'the engine is too slow for a phone');
need(!errs.length, `the page complained: ${errs.slice(0, 3).join(' | ')}`);
if (fails.length) { console.error(`\nFAIL\n- ${fails.join('\n- ')}`); process.exit(1); }
console.log('\nOK: the native engine sounds as the web does');
