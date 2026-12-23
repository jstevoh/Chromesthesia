// Sound check for the master bus (roadmap 1.18), which moved out of App.tsx. Bundles
// src/audio/masterBus.ts (the code the app and Export WAV run) and renders it in headless
// Chromium through OfflineAudioContext, next to the bus as App.tsx had it (copied below):
//   same     the same chord and hits through both, at every setting, with settings moved
//            while they sound, a stop, a mute and a new ceiling: the largest difference
//            between any two samples, which has to be none
//   works    what each setting does to the sound, so that two silent buses can't pass
//   notices  one value put 0.1 dB out: the comparison has to see it
//   cut off  after disconnect(), which a cancelled export calls: silence
//   node scripts/master-bus-check.mjs
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const esbuild = require('esbuild');

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const bundle = esbuild.buildSync({
  stdin: { contents: "export * from './masterBus'; export { buildOutputStage } from './headroom';", resolveDir: path.join(root, 'src/audio'), loader: 'ts' },
  bundle: true, write: false, format: 'iife', globalName: 'M', target: 'es2020',
}).outputFiles[0].text;

const b = await chromium.launch();
const pg = await b.newPage();
await pg.setContent('<!doctype html><title>check</title>');
await pg.addScriptTag({ content: bundle });
const res = await pg.evaluate(async () => {
  const SR = 48000, SECONDS = 2, M = window.M;
  const db = (x) => 20 * Math.log10(Math.max(x, 1e-10));

  // The bus as App.tsx built it and its effects set it, before the move.
  const curve = (amount) => new Float32Array(8192).map((_, i) => Math.tanh(Number(amount) * ((i * 2) / 8192 - 1)));
  function impulse(ctx, duration, decay, brightness) {
    const length = Math.floor(ctx.sampleRate * duration), buffer = ctx.createBuffer(2, length, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const data = buffer.getChannelData(ch);
      for (let i = 0; i < length; i++) {
        const t = i / length, noise = Math.random() * 2 - 1, damping = 0.3 + (1 - brightness) * 0.6;
        data[i] = (i > 0 ? noise * (1 - damping * t) + data[i - 1] * damping * t : noise) * Math.pow(1 - t, decay);
      }
    }
    return buffer;
  }
  function oldBus(ctx, { volume, playing, ceilingDb, reverb }) {
    const masterGain = ctx.createGain(), finalGain = ctx.createGain(), analyser = ctx.createAnalyser();
    const stage = M.buildOutputStage(ctx, ceilingDb);
    const filter = ctx.createBiquadFilter(); filter.type = 'lowpass'; filter.frequency.value = 20000; filter.Q.value = 0.7;
    const sat = ctx.createWaveShaper(); sat.curve = curve(1); sat.oversample = '4x';
    const satGain = ctx.createGain(); satGain.gain.value = 1;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = 0; comp.knee.value = 30; comp.ratio.value = 1; comp.attack.value = 0.003; comp.release.value = 0.25;
    const room = ctx.createConvolver(); room.buffer = impulse(ctx, 4, 1.2, 0.4);
    const wet = ctx.createGain(); wet.gain.value = 0;
    const dry = ctx.createGain(); dry.gain.value = 1;
    masterGain.connect(filter); filter.connect(sat); sat.connect(satGain); satGain.connect(comp);
    comp.connect(dry); dry.connect(finalGain);
    if (reverb) comp.connect(room);
    room.connect(wet); wet.connect(finalGain);
    finalGain.connect(analyser); analyser.connect(stage.input);
    analyser.fftSize = 256;
    masterGain.gain.value = volume; finalGain.gain.value = playing ? 1 : 0;
    return {
      input: masterGain, analyser, output: stage.output, setCeiling: stage.setCeiling,
      setLevel(level, audible, now) {
        masterGain.gain.setTargetAtTime(audible ? level : 0, now, 0.05);
        finalGain.gain.setTargetAtTime(audible ? 1 : 0, now, 0.05);
      },
      setEffects({ reverbSend, compression, saturation, filterCutoff }, now) {
        wet.gain.setTargetAtTime(reverbSend * 0.7, now, 0.05); dry.gain.setTargetAtTime(1 - reverbSend * 0.3, now, 0.05);
        comp.threshold.value = compression > 0 ? -6 - compression * 24 : 0;
        comp.ratio.value = 1 + compression * 5; comp.knee.value = 30 - compression * 20;
        sat.curve = curve((1 + saturation * 6).toFixed(2)); satGain.gain.setTargetAtTime(1 / (1 + saturation * 0.5), now, 0.05);
        filter.frequency.setTargetAtTime(Math.min(200 * Math.pow(100, filterCutoff), 20000), now, 0.05);
      },
    };
  }

  const OPEN = { reverbSend: 0, compression: 0, saturation: 0, filterCutoff: 1 };
  const START = { volume: 0.5, playing: true, ceilingDb: -1, reverb: true };
  // A chord of saws across the stereo field, and hits, so the compressor and the limiter have
  // something to do. One buffer, because Chromium adds several sources up in no fixed order.
  function tune(level, until) {
    const buffer = new AudioBuffer({ length: until * SR, sampleRate: SR, numberOfChannels: 2 });
    for (const c of [0, 1]) buffer.getChannelData(c).forEach((_, i, d) => {
      const t = i / SR, since = (t + 0.2) % 0.4;
      let v = Math.sin(2 * Math.PI * 90 * t) * Math.exp(-since / 0.05);
      [110, 164.8, 220, 277.2, 1760].forEach((hz, k) => { v += 0.12 * (c ? k + 1 : 5 - k) / 3 * (2 * ((hz * t) % 1) - 1); });
      d[i] = level * v;
    });
    return buffer;
  }
  // `steps` are [second, what to do to the bus]; the first come before any sound.
  async function render(make, { start = {}, steps = [], level = 1, tail = false } = {}) {
    // The room's impulse is random: the same numbers for both buses.
    let seed = 7; const random = Math.random;
    Math.random = () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296;
    const ctx = new OfflineAudioContext(2, SR * SECONDS, SR);
    const bus = make(ctx, { ...START, ...start });
    Math.random = random;
    bus.output.connect(ctx.destination);
    const source = new AudioBufferSourceNode(ctx, { buffer: tune(level, tail ? 1 : SECONDS) });
    source.connect(bus.input); source.start();
    for (const [at, act] of steps) {
      if (at === 0) act(bus, 0);
      else ctx.suspend(at).then(() => { act(bus, ctx.currentTime); ctx.resume(); });
    }
    const buffer = await ctx.startRendering();
    return { l: buffer.getChannelData(0), r: buffer.getChannelData(1), bus };
  }
  const difference = (a, b) => { let m = 0; for (const c of ['l', 'r']) for (let i = 0; i < a[c].length; i++) { const d = Math.abs(a[c][i] - b[c][i]); if (!(d <= m)) m = d; } return m; };
  const rms = ({ l, r }, from = 0, to = SECONDS) => { let s = 0; for (let i = Math.round(from * SR); i < Math.round(to * SR); i++) s += l[i] ** 2 + r[i] ** 2; return db(Math.sqrt(s / (2 * (to - from) * SR))); };
  const peak = ({ l, r }, from = 0) => { let m = 0; for (let i = Math.round(from * SR); i < l.length; i++) m = Math.max(m, Math.abs(l[i]), Math.abs(r[i])); return db(m); };
  const set = (more, at = 0) => [at, (bus, now) => bus.setEffects({ ...OPEN, ...more }, now)];

  const everything = { reverbSend: 0.6, compression: 0.7, saturation: 0.5, filterCutoff: 0.6 };
  const cases = {
    'as it starts': {},
    'settings at rest': { steps: [set({})] },
    'Reverb 50 %': { steps: [set({ reverbSend: 0.5 })] },
    'Reverb 100 %': { steps: [set({ reverbSend: 1 })] },
    'Compression 50 %': { steps: [set({ compression: 0.5 })] },
    'Compression 100 %': { steps: [set({ compression: 1 })] },
    'Saturation 50 %': { steps: [set({ saturation: 0.5 })] },
    'Saturation 100 %': { steps: [set({ saturation: 1 })] },
    'Filter 50 %': { steps: [set({ filterCutoff: 0.5 })] },
    'Filter 0 %': { steps: [set({ filterCutoff: 0 })] },
    'all of them': { steps: [set(everything)] },
    'moved while playing': { steps: [set({}), set(everything, 0.5), set({ compression: 1, filterCutoff: 0.3 }, 1), set({}, 1.5)] },
    'an export, reverb off': { start: { reverb: false }, steps: [set({})] },
    'full volume, loud': { start: { volume: 1 }, level: 4, steps: [set({ saturation: 0.3 })] },
    'ceiling to -6 dB': { start: { volume: 1 }, level: 4, steps: [[1, (bus) => bus.setCeiling(-6)]] },
    'Play, then Stop': { start: { playing: false }, steps: [[0.25, (bus, now) => bus.setLevel(0.5, true, now)], [1, (bus, now) => bus.setLevel(0.5, false, now)]] },
    'volume moved': { steps: [[0.5, (bus, now) => bus.setLevel(0.9, true, now)], [1.25, (bus, now) => bus.setLevel(0.1, true, now)]] },
  };
  const same = [], sound = {};
  for (const [name, c] of Object.entries(cases)) {
    const [now, before] = await Promise.all([render(M.buildMasterBus, c), render(oldBus, c)]);
    sound[name] = now;
    same.push({ name, diff: difference(now, before), level: rms(now), before: rms(before) });
  }

  // What the settings do, measured on the new bus alone.
  const at = (name, from, to) => rms(sound[name], from, to), rest = at('settings at rest', 0.5, 2);
  // Per band, from a plain DFT at the chord's top note's harmonics.
  const tone = ({ l }, hz) => { let re = 0, im = 0; const n = SR; for (let i = 0; i < n; i++) { const w = 2 * Math.PI * hz * i / SR; re += l[i + SR] * Math.cos(w); im += l[i + SR] * Math.sin(w); } return db(2 * Math.hypot(re, im) / n); };
  const tails = await Promise.all([0, 1].map(reverbSend => render(M.buildMasterBus, { tail: true, steps: [set({ reverbSend })] })));
  const crest = (name) => peak(sound[name], 1) - rms(sound[name], 1);
  const works = {
    ringsOn: [rms(tails[0], 1.5, 2), rms(tails[1], 1.5, 2)],
    top: [tone(sound['settings at rest'], 5280), tone(sound['Filter 50 %'], 5280)],
    crest: [crest('settings at rest'), crest('Compression 100 %')],
    saturated: [rest, at('Saturation 100 %', 0.5, 2)],
    ceiling: [peak(sound['full volume, loud'], 1), peak(sound['ceiling to -6 dB'], 1.1)],
    stopped: [at('Play, then Stop', 0.5, 1), at('Play, then Stop', 1.8, 2)],
  };

  const out = 10 ** (0.1 / 20);
  const wrong = (ctx, o) => M.buildMasterBus(ctx, { ...o, volume: o.volume * out });
  const notices = difference(sound['as it starts'], await render(wrong));

  const cut = await render(M.buildMasterBus, { steps: [set({ reverbSend: 1 }), [1, (bus) => bus.disconnect()]] });
  return { same, works, notices, cutOff: [rms(cut, 0.5, 1), peak(cut, 1.05)] };
}).finally(() => b.close());

const fails = [], need = (ok, what) => { if (!ok) fails.push(what); };
const f = (x) => x.toFixed(1).padStart(7);
console.log('Largest difference from the bus as it was, and the level (dB):');
for (const { name, diff, level, before } of res.same) {
  console.log(`  ${name.padEnd(24)} ${String(diff).padEnd(8)} before ${f(before)}  now ${f(level)}`);
  need(diff === 0, `${name}: samples differ by up to ${diff}`);
  need(level > -60, `${name}: silent (${f(level)} dB)`);
}
const { works: w } = res, show = (what, [a, c]) => console.log(`  ${what.padEnd(46)} ${f(a)} → ${f(c)}`);
console.log('What the settings do (dB):');
show('Reverb 0 → 100 %, half a second after the notes', w.ringsOn); need(w.ringsOn[1] > w.ringsOn[0] + 30, 'Reverb leaves no tail');
show('Filter 100 → 50 %, at 5.3 kHz', w.top); need(w.top[1] < w.top[0] - 12, 'Filter does not darken');
show('Compression 0 → 100 %, peaks over the average', w.crest); need(w.crest[1] < w.crest[0] - 1, 'Compression does not even out the hits');
show('Saturation 0 → 100 %, level', w.saturated); need(w.saturated[1] > w.saturated[0] + 3, 'Saturation adds nothing');
show('Ceiling -1 → -6 dB, peak', w.ceiling); need(w.ceiling[0] <= -0.99 && w.ceiling[1] <= -5.99, 'a peak passes the ceiling');
show('Play → Stop, level', w.stopped); need(w.stopped[1] < -100, 'Stop leaves sound');
show('disconnect(), level then peak', res.cutOff); need(res.cutOff[0] > -60 && res.cutOff[1] < -100, 'disconnect() leaves sound');
console.log(`A volume 0.1 dB out differs by ${res.notices.toFixed(4)}`);
need(res.notices > 0.001, 'the comparison misses a 0.1 dB change');
if (fails.length) { console.error(`\nFAIL\n- ${fails.join('\n- ')}`); process.exit(1); }
console.log('\nOK: the master bus sounds the same as it did inside App.tsx');
