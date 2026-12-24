// Sound check for the drone (roadmap 1.20), which moved out of App.tsx. Bundles
// src/audio/drone.ts (the code the app and Export WAV run) and renders it in headless
// Chromium through OfflineAudioContext, next to the drone as App.tsx had it (copied below):
//   same     each voice with its sub, at every setting, with settings moved while it sounds,
//            and a Rack voice: the largest difference between any two samples, which has to
//            be none
//   chords   all four voices at once. Chromium adds more than two sounds up in no fixed
//            order, so the last bits differ: under -110 dB
//   works    what each setting does to the sound, so that two silent drones can't pass
//   notices  values put a little out: the comparison has to see each
//   cut off  after disconnect(), which a cancelled export calls: silence
//   node scripts/drone-module-check.mjs
import { createRequire } from 'node:module';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const esbuild = require('esbuild');

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// Vite's `?worker&url`: the worklet built by itself, served beside the page.
const worklet = esbuild.buildSync({ entryPoints: [path.join(root, 'src/rack/rack.worklet.ts')], bundle: true, write: false, format: 'iife', target: 'es2022' }).outputFiles[0].text;
const workletUrl = { name: 'worklet-url', setup(b) {
  b.onResolve({ filter: /\?worker&url$/ }, () => ({ path: 'worklet', namespace: 'url' }));
  b.onLoad({ filter: /.*/, namespace: 'url' }, () => ({ contents: 'export default "/rack.worklet.js"' }));
} };
const bundle = (await esbuild.build({
  stdin: { contents: `export * from './drone'; export * from './droneSaturation'; export * from './droneEnvelope'; export * from './reverbIR'; export * from './headroom'; export * from './droneDefaults';
    export * from '../rack/section'; export { DRONE_DIALS } from '../rack/bank'; export { OfflineClock, setOfflineClock } from '../bounce/offlineClock'; export { renderOffline } from '../bounce/renderOffline';`, resolveDir: path.join(root, 'src/audio'), loader: 'ts' },
  bundle: true, write: false, format: 'iife', globalName: 'M', target: 'es2022', plugins: [workletUrl],
})).outputFiles[0].text;

const b = await chromium.launch();
const pg = await b.newPage();
const errors = [];
pg.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
// Served for real: a worklet needs a secure context, and its request passes Playwright's routes by.
const srv = http.createServer((q, r) => {
  const js = q.url.endsWith('.js');
  r.writeHead(200, { 'content-type': js ? 'text/javascript' : 'text/html' }).end(js ? worklet : '<!doctype html><title>check</title>');
}).listen(0);
await pg.goto(`http://localhost:${srv.address().port}/`);
await pg.addScriptTag({ content: bundle });
const res = await pg.evaluate(async () => {
  const SR = 48000, SECONDS = 2, M = window.M;
  const db = (x) => 20 * Math.log10(Math.max(x, 1e-10));

  // The drone as App.tsx built it and its effect set it, before the move.
  function oldDrone(ctx, { settings: s, effects, to }) {
    const droneUnitGain = ctx.createGain(); droneUnitGain.gain.value = M.DRONE_DRIVE;
    const droneOutput = M.buildDroneOutput(ctx, s.saturation, s.level);
    droneUnitGain.connect(effects.input); effects.output.connect(droneOutput.input);
    const droneRack = new M.RackSection(ctx); droneRack.output(droneOutput.output, to);
    const droneReverb = M.buildDroneReverb(ctx, droneOutput.output, () => M.generateReverbIR(ctx, 4, 1.2, 0.4));
    droneReverb.output.connect(to); droneReverb.setSend(s.reverbSend, ctx.currentTime);
    const oscillators = [], subEnvGains = [], subs = [];
    for (let i = 0; i < 4; i++) {
      const osc = ctx.createOscillator(), gain = ctx.createGain(), filter = ctx.createBiquadFilter(), panner = ctx.createStereoPanner();
      const envGain = ctx.createGain(), subEnvGain = ctx.createGain();
      const envelope = new M.DroneEnvelope([envGain.gain, subEnvGain.gain]);
      osc.type = M.oscillatorWave(s.voices[i].type); osc.frequency.value = s.voices[i].freq; osc.detune.value = s.voices[i].detune;
      gain.gain.value = 0; filter.type = 'lowpass'; filter.frequency.value = s.cutoff; filter.Q.value = s.resonance; panner.pan.value = s.voices[i].pan;
      droneRack.voice(i, osc, filter);
      filter.connect(gain); gain.connect(envGain); envGain.connect(panner); panner.connect(droneUnitGain);
      osc.start(); oscillators.push({ osc, gain, envelope, filter, panner }); subEnvGains.push(subEnvGain);
    }
    for (let i = 0; i < 4; i++) {
      const osc = ctx.createOscillator(), gain = ctx.createGain();
      osc.type = 'square'; osc.frequency.value = s.voices[i].freq / 2; gain.gain.value = 0;
      osc.connect(gain); gain.connect(subEnvGains[i]); subEnvGains[i].connect(droneUnitGain);
      osc.start(); subs.push({ osc, gain });
    }
    // Not as App.tsx had it (roadmap 1.68): a depth of its own for each target, and a floor of
    // 60 Hz under the filter.
    const droneLfo = ctx.createOscillator(), depths = {}, listening = {}, goneAt = {};
    droneLfo.type = 'sine'; droneLfo.frequency.value = s.lfoFreq; droneLfo.start();
    for (const t of Object.keys(M.LFO_RANGES)) { depths[t] = ctx.createGain(); depths[t].gain.value = 0; droneLfo.connect(depths[t]); }
    const room = ctx.createConstantSource(), scaled = ctx.createGain(), hold = ctx.createWaveShaper(), floor = ctx.createGain(), back = ctx.createGain();
    room.offset.value = Math.max(0, s.cutoff - 60); room.start(); scaled.gain.value = 1 / 48000; floor.gain.value = 48000; back.gain.value = -1 / 48000;
    hold.curve = new Float32Array([0, 0, 1]);
    depths.cutoff.connect(scaled); room.connect(scaled); scaled.connect(hold); hold.connect(floor); room.connect(back); back.connect(floor);
    const listeners = (t) => t === 'volume' ? [droneUnitGain.gain] : oscillators.map(v => ({ cutoff: v.filter.frequency, pan: v.panner.pan, spread: v.osc.detune, resonance: v.filter.Q })[t]);
    return { set({ enabled, playing, voices, level, cutoff, resonance, spread, lfoFreq, lfoAmount, lfoTarget, saturation, reverbSend, subAmount, rack }, now) {
      const lfoD = M.lfoDepth(lfoTarget, lfoAmount), trem = M.tremolo(M.DRONE_DRIVE, lfoTarget === 'volume' ? lfoD : 0);
      droneLfo.frequency.setTargetAtTime(lfoFreq, now, 0.1);
      const fresh = oscillators.map((voice, i) => voice.envelope.gate(now, enabled, playing, voices[i].adsr)), silent = fresh.every(Boolean);
      const reach = (param, value, atOnce) => { if (atOnce) param.setValueAtTime(value, now); else param.setTargetAtTime(value, now, 0.1); };
      for (const [t, { gain }] of Object.entries(depths)) {
        const to = t !== lfoTarget ? 0 : t === 'volume' ? trem.swing : lfoD, out = t === 'cutoff' ? floor : depths[t];
        if (!silent && !listening[t]) gain.setValueAtTime(0, now);
        reach(gain, to, silent);
        if (to > 0) { if (!listening[t]) for (const p of listeners(t)) out.connect(p); listening[t] = true; goneAt[t] = null; }
        else if (listening[t]) { goneAt[t] ??= now + 2; if (now > goneAt[t]) { out.disconnect(); listening[t] = false; } }
      }
      reach(room.offset, Math.max(0, cutoff - 60), silent);
      droneOutput.setSaturation(saturation); droneOutput.setVolume(level, now); droneReverb.setSend(reverbSend, now);
      droneRack.set(voices.map(v => v.type), rack); droneRack.bend(lfoFreq, lfoTarget === 'spread' ? lfoD : 0);
      oscillators.forEach((voice, i) => {
        const settings = voices[i], subVoice = subs[i];
        const glide = (param, value) => reach(param, value, fresh[i]);
        if (fresh[i] || !M.isRackModel(settings.type)) voice.osc.type = M.oscillatorWave(settings.type);
        glide(voice.osc.frequency, settings.freq);
        const cents = settings.detune + (i - 1.5) * spread * 100;
        glide(voice.osc.detune, cents);
        droneRack.hold(i, enabled && playing, settings.freq * 2 ** (cents / 1200), playing ? settings.adsr.release : 3);
        glide(voice.gain.gain, settings.volume); glide(voice.panner.pan, settings.pan);
        glide(voice.filter.frequency, cutoff); glide(voice.filter.Q, resonance);
        glide(subVoice.osc.frequency, settings.freq / 2);
        glide(subVoice.gain.gain, settings.volume * M.DRONE_DRIVE * subAmount);
      });
      reach(droneUnitGain.gain, trem.base, silent);
    } };
  }

  // The drone the app starts with, on saws so that the filter has something to do.
  const D = M.DRONE_DEFAULTS;
  const REST = {
    enabled: true, playing: true, level: D.volume, cutoff: D.cutoff, resonance: D.resonance, spread: D.spread, lfoFreq: 5, lfoAmount: 0,
    lfoTarget: D.lfoTarget, saturation: 0, reverbSend: 0, subAmount: 0, rack: M.DRONE_DIALS,
    voices: M.defaultDroneVoices().map(v => ({ ...v, type: 'sawtooth', freq: 2 * v.freq })),
  };
  /** Settings with only voice `i` heard, and the voice changed by `voice`. */
  const solo = (i, more = {}, voice = {}) => ({ ...REST, ...more, voices: REST.voices.map((v, k) => k === i ? { ...v, ...voice } : { ...v, volume: 0 }) });

  /** The same dice for both, whenever they are thrown: the reverb's impulse is noise. */
  const seeded = (f) => {
    let seed = 7; const random = Math.random;
    Math.random = () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296;
    try { return f(); } finally { Math.random = random; }
  };
  // `steps` are [second, settings, or what to do to the drone]. The effects are a soft clip:
  // it shows the level the voices reach them at.
  async function render(make, steps, offline = false) {
    const ctx = new OfflineAudioContext(2, SR * SECONDS, SR);
    if (offline) await M.prepareRack(ctx, ['ladder']);
    const clock = offline ? new M.OfflineClock() : null;
    const act = (drone, what, now) => seeded(() => typeof what === 'function' ? what(drone) : drone.set(what, now));
    const build = () => {
      const input = ctx.createGain(), output = ctx.createGain(), clip = ctx.createWaveShaper();
      clip.curve = Float32Array.from({ length: 4097 }, (_, i) => Math.tanh(2 * (i / 2048 - 1)));
      input.connect(clip).connect(output);
      const drone = seeded(() => make(ctx, { settings: { ...steps[0][1], playing: false }, effects: { input, output }, to: ctx.destination }));
      act(drone, steps[0][1], 0);
      return drone;
    };
    let buffer;
    if (offline) {
      // As an export does it: the Rack's voices are played between the render's frames.
      M.setOfflineClock(clock);
      try {
        const drone = build(), left = steps.slice(1);
        buffer = await M.renderOffline({ ctx, signal: new AbortController().signal, onFrame: (time) => {
          while (left.length && left[0][0] <= time) act(drone, left.shift()[1], ctx.currentTime);
          clock.endFrame();
        } });
      } finally { M.setOfflineClock(null); }
    } else {
      const drone = build();
      for (const [at, what] of steps.slice(1)) ctx.suspend(at).then(() => { act(drone, what, ctx.currentTime); ctx.resume(); });
      buffer = await ctx.startRendering();
    }
    return { l: buffer.getChannelData(0), r: buffer.getChannelData(1) };
  }
  const difference = (a, b) => { let m = 0; for (const c of ['l', 'r']) for (let i = 0; i < a[c].length; i++) { const d = Math.abs(a[c][i] - b[c][i]); if (!(d <= m)) m = d; } return m; };
  const power = (x, from, to) => { let s = 0; for (let i = Math.round(from * SR); i < Math.round(to * SR); i++) s += x[i] ** 2; return s / ((to - from) * SR); };
  const rms = ({ l, r }, from = 0, to = SECONDS) => db(Math.sqrt((power(l, from, to) + power(r, from, to)) / 2));

  const everything = { level: 0.8, cutoff: 900, resonance: 6, spread: 0.4, lfoFreq: 3, lfoAmount: 300, lfoTarget: 'cutoff', saturation: 0.6, reverbSend: 0.4, subAmount: 0.7 };
  const slow = { adsr: { attack: 0.6, decay: 0.4, sustain: 0.3, release: 0.8 } };
  const one = {
    'voice 1': [[0, solo(0)]], 'voice 2': [[0, solo(1)]], 'voice 3': [[0, solo(2)]], 'voice 4': [[0, solo(3)]],
    'its volume, pan and detune': [[0, solo(1, {}, { volume: 0.9, pan: 0.8, detune: 30 })]],
    'its ADSR': [[0, solo(1, {}, slow)], [1.2, solo(1, { enabled: false }, slow)]],
    'Sub 100 %': [[0, solo(1, { subAmount: 1 })]],
    'Drone Gain 100 %': [[0, solo(1, { level: 1 })]],
    'Cutoff 300 Hz': [[0, solo(1, { cutoff: 300 })]],
    'Resonance 12': [[0, solo(1, { resonance: 12 })]],
    'Spread 100 %': [[0, solo(1, { spread: 1 })]],
    'Saturation 100 %': [[0, solo(1, { saturation: 1 })]],
    'Reverb 100 %': [[0, solo(1, { reverbSend: 1 })]],
    ...Object.fromEntries(Object.entries(M.LFO_RANGES).map(([lfoTarget, r]) => [`LFO on ${lfoTarget}`, [[0, solo(1, { lfoTarget, lfoAmount: r.max })]]])),
    'moved while it sounds': [[0, solo(2)], [0.5, solo(2, { ...everything, reverbSend: 0 }, { type: 'square', freq: 300 })], [1, solo(2, { lfoTarget: 'volume', lfoAmount: 0.5 })], [1.5, solo(2)]],
    'on, off, on again': [[0, solo(1, { enabled: false })], [0.2, solo(1)], [0.8, solo(1, { enabled: false })], [1.1, solo(1)]],
    'Play, then Stop': [[0, solo(1, { playing: false })], [0.25, solo(1)], [1, solo(1, { playing: false })]],
  };
  const four = {
    'four voices': [[0, REST]],
    'everything on': [[0, { ...REST, ...everything }]],
    'all moved while playing': [[0, REST], [0.5, { ...REST, ...everything }], [1, { ...REST, spread: 1, lfoTarget: 'spread', lfoAmount: 50 }], [1.5, REST]],
  };
  const ladder = { type: 'ladder' };
  const racked = {
    'a Rack voice': [[0, solo(1, {}, ladder)], [1.2, solo(1, { cutoff: 700, level: 0.8 }, ladder)]],
    'a Rack voice under the LFO': [[0, solo(1, { lfoTarget: 'spread', lfoAmount: M.LFO_RANGES.spread.max }, ladder)]],
    'saw to Rack and back': [[0, solo(1)], [0.6, solo(1, {}, ladder)], [1.3, solo(1)]],
  };
  const same = [], sound = {};
  const compare = async (group, cases, offline) => {
    for (const [name, steps] of Object.entries(cases)) {
      const now = await render(M.buildDrone, steps, offline), before = await render(oldDrone, steps, offline);
      sound[name] = now;
      same.push({ group, name, diff: difference(now, before), level: rms(now), before: rms(before) });
    }
  };
  // The Rack's cases share one clock, so they come after the others.
  await Promise.all([compare('one', one), compare('four', four)]);
  await compare('rack', racked, true);

  // What the settings do, measured on the new drone alone, from a second in.
  const at = (name, from = 1, to = 2) => rms(sound[name], from, to);
  const tone = ({ l }, hz) => { let re = 0, im = 0; for (let i = 0; i < SR; i++) { const w = 2 * Math.PI * hz * i / SR; re += l[i + SR] * Math.cos(w); im += l[i + SR] * Math.sin(w); } return db(2 * Math.hypot(re, im) / SR); };
  /** How far the level goes up and down, in windows of 25 ms. */
  const swing = (name) => { const w = Array.from({ length: 40 }, (_, i) => rms(sound[name], 1 + i / 40, 1 + (i + 1) / 40)); return Math.max(...w) - Math.min(...w); };
  const side = (name) => db(Math.sqrt(power(sound[name].r, 1, 2))) - db(Math.sqrt(power(sound[name].l, 1, 2)));
  const works = {
    gain: [at('voice 2'), at('Drone Gain 100 %')],
    sub: [tone(sound['voice 2'], 110), tone(sound['Sub 100 %'], 110)],
    cutoff: [tone(sound['voice 2'], 1320), tone(sound['Cutoff 300 Hz'], 1320)],
    resonance: [difference(sound['voice 2'], sound['Resonance 12'])],
    spread: [difference(sound['voice 2'], sound['Spread 100 %'])],
    pan: [side('voice 2'), side('its volume, pan and detune')],
    tremolo: [swing('voice 2'), swing('LFO on volume')],
    lfo: Object.keys(M.LFO_RANGES).map(t => [t, difference(sound['voice 2'], sound[`LFO on ${t}`])]),
    saturation: [difference(sound['voice 2'], sound['Saturation 100 %'])],
    reverb: [difference(sound['voice 2'], sound['Reverb 100 %'])],
    attack: [at('its ADSR', 0.05, 0.15), at('its ADSR', 0.5, 0.65)],
    stopped: [at('Play, then Stop', 0.7, 1), at('Play, then Stop', 1.8, 2)],
    off: [at('on, off, on again', 0.6, 0.8), at('on, off, on again', 0, 0.2)],
    rack: [difference(sound['voice 2'], sound['a Rack voice'])],
  };

  // Each a little out, on its own. The settings are put out on their way into the new drone.
  const out = 10 ** (0.1 / 20);
  const off = (change) => (ctx, start) => { const d = M.buildDrone(ctx, start); return { set: (s, now) => d.set(change(s), now) }; };
  const notices = {};
  for (const [name, change] of Object.entries({
    'level 0.1 dB up': s => ({ ...s, level: s.level * out }),
    'cutoff 1 % up': s => ({ ...s, cutoff: s.cutoff * 1.01 }),
    'spread 1 cent more': s => ({ ...s, spread: s.spread + 0.01 }),
    'reverb send 1 % more': s => ({ ...s, reverbSend: s.reverbSend + 0.01 }),
    'voice 2 0.1 dB up': s => ({ ...s, voices: s.voices.map((v, i) => i === 1 ? { ...v, volume: v.volume * out } : v) }),
  })) notices[name] = difference(sound['voice 2'], await render(off(change), one['voice 2']));

  const cut = {}, noise = ({ l, r }) => db(Math.max(...[l, r].map(c => c.subarray(1.05 * SR).reduce((m, v) => Math.max(m, Math.abs(v)), 0))));
  for (const [name, voice, offline] of [['oscillators', {}, false], ['the Rack', ladder, true]]) {
    const x = await render(M.buildDrone, [[0, solo(1, { reverbSend: 1, subAmount: 1 }, voice)], [1, (d) => d.disconnect()]], offline);
    cut[name] = [rms(x, 0.5, 1), noise(x)];
  }
  return { same, works, notices, cut };
}).finally(() => { srv.close(); return b.close(); });

const fails = [], need = (ok, what) => { if (!ok) fails.push(what); };
const f = (x) => x.toFixed(1).padStart(7);
console.log('Largest difference from the drone as it was, and the level (dB):');
for (const { group, name, diff, level, before } of res.same) {
  console.log(`  ${name.padEnd(28)} ${(diff ? diff.toExponential(1) : '0').padEnd(8)} before ${f(before)}  now ${f(level)}`);
  need(group === 'four' ? diff < 10 ** (-110 / 20) : diff === 0, `${name}: samples differ by up to ${diff}`);
  need(level > -60, `${name}: silent (${f(level)} dB)`);
}
const { works: w } = res;
const show = (what, [a, c], ok, wrong) => { console.log(`  ${what.padEnd(44)} ${f(a)} → ${f(c)}`); need(ok, wrong); };
const changes = (what, x) => { console.log(`  ${what.padEnd(44)} changes samples by up to ${x.toFixed(3)}`); need(x > 0.005, `${what} does nothing`); };
console.log('What the settings do (dB):');
show('Drone Gain 50 → 100 %, level', w.gain, Math.abs(w.gain[1] - w.gain[0] - 6.02) < 0.2, 'Drone Gain is not its level');
show('Sub 0 → 100 %, an octave down', w.sub, w.sub[1] > w.sub[0] + 20, 'Sub adds nothing an octave down');
show('Cutoff 2000 → 300 Hz, at 1.3 kHz', w.cutoff, w.cutoff[1] < w.cutoff[0] - 12, 'Cutoff does not darken');
show('Pan 0.5 → 0.8, right over left', w.pan, w.pan[1] > w.pan[0] + 3, 'Pan does not move the voice');
show('Volume LFO, swing', w.tremolo, w.tremolo[1] > w.tremolo[0] + 6, 'the volume LFO does not swing');
show('Attack 0.6 s, at 0.1 then 0.6 s', w.attack, w.attack[1] > w.attack[0] + 6, 'the attack does not rise');
show('Play → Stop, level', w.stopped, w.stopped[1] < w.stopped[0] - 15, 'Stop does not fade it');
show('On → off, level', w.off, w.off[1] < -100, 'it sounds when off');
changes('Resonance', w.resonance[0]); changes('Spread', w.spread[0]); changes('Saturation', w.saturation[0]); changes('Reverb', w.reverb[0]);
for (const [target, x] of w.lfo) changes(`LFO on ${target}`, x);
changes('A Rack voice for a saw', w.rack[0]);
for (const [name, c] of Object.entries(res.cut)) show(`disconnect(), ${name}, level then peak`, c, c[0] > -60 && c[1] < -100, `disconnect() leaves sound from ${name}`);
console.log('The comparison notices:');
for (const [name, x] of Object.entries(res.notices)) { console.log(`  ${name.padEnd(28)} ${x.toFixed(4)}`); need(x > 1e-4, `the comparison misses ${name}`); }
for (const e of errors) need(false, `console: ${e}`);
if (fails.length) { console.error(`\nFAIL\n- ${fails.join('\n- ')}`); process.exit(1); }
console.log('\nOK: the drone sounds the same as it did inside App.tsx');
