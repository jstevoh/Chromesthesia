// Sound check for the scanner's voices (roadmap 1.22), which moved out of App.tsx. Bundles
// src/audio/scanner.ts (the code the app and Export WAV run) and renders it in headless
// Chromium through OfflineAudioContext, next to the scanner as App.tsx had it
// (scripts/fixtures/scanner-before.mjs). Both read one drawn picture, 60 times a second:
//   same     every patch, the Rack's included, then each setting moved while it plays, steps,
//            Performance mode, a Stop: the largest difference between any two samples, which has
//            to be none but for a float's last bits; and the notes sent to MIDI and named on the
//            picture, which have to be the same to the last digit
//   works    what the settings do to the sound, so that two that do nothing can't pass
//   notices  a level 0.1 dB out, and a scan one sample late: the comparison has to see both
//   cut off  after disconnect(), which a cancelled export calls: silence
// Chromium adds up what meets at a node in no fixed order, and the order rounds the last bit. So
// a case that differs is rendered again, both ways, until a pair agrees.
//   node scripts/scanner-voices-check.mjs
import path from 'node:path';
import { chromium, esbuild, load, root } from './patch-app.mjs';

// The Rack's worklet, which Vite turns into a file with an address. Offline the Rack plays without it.
const worklet = { name: 'worklet', setup(b) {
  b.onResolve({ filter: /\?worker&url$/ }, () => ({ path: 'rack', namespace: 'worklet' }));
  b.onLoad({ filter: /.*/, namespace: 'worklet' }, () => ({ contents: 'export default "";' }));
} };
const bundle = async (contents, dir, globalName) => (await esbuild.build({
  stdin: { contents, resolveDir: path.join(root, dir), loader: 'ts' }, plugins: [worklet], bundle: true, write: false, format: 'iife', globalName, target: 'es2022',
})).outputFiles[0].text;

const { PATCHES } = load('presets/index.ts'), { CLASSIC_MAPPING } = load('mapping/presets.ts'), { SCALES } = load('lib/perceptual.ts');
const ROUNDING = 2 ** -22; // of full scale: -132 dB
const b = await chromium.launch();
const pg = await b.newPage();
const errs = [];
pg.on('console', m => { if (m.type() !== 'log') errs.push(m.text()); });
pg.on('pageerror', e => errs.push(e.message));
await pg.setContent('<!doctype html><title>check</title>');
await pg.addScriptTag({ content: await bundle(`export * from './audio/scanner'; export * from './audio/headroom'; export * from './audio/scannerEnvelope';
  export * from './rack/rack'; export * from './rack/settings'; export * from './voices/voices'; export * from './voices/onChange'; export * from './mapping/wheels';
  export * from './lib/perceptual'; export * from './lib/choices'; export * from './lib/errorOnce'; export * from './bounce/offlineClock';`, 'src', 'M') });
await pg.addScriptTag({ content: await bundle("export * from './scanner-before.mjs';", 'scripts/fixtures', 'OLD') });
const res = await pg.evaluate(async ({ PATCHES, CLASSIC_MAPPING, SCALES, ROUNDING }) => {
  const SR = 48000, SECONDS = 1.5, M = window.M, N = 16, W = 160, H = 90;
  const db = (x) => 20 * Math.log10(Math.max(x, 1e-10));
  const each = (x) => Array.from({ length: N }, () => (typeof x === 'object' ? { ...x } : x));

  // The picture: every hue across, bright to black down it, with grey and black patches.
  const pixels = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const patch = (Math.floor(x / 9) * 7 + Math.floor(y / 9) * 5) % 11, light = patch === 0 ? 0 : 1 - 0.8 * y / H;
    const c = (n) => { const k = (n + 12 * x / W) % 12; return patch === 3 ? 0.5 : 0.5 - 0.5 * Math.max(-1, Math.min(k - 3, 9 - k, 1)); };
    pixels.set([c(0), c(8), c(4)].map(v => 255 * v * light).concat(255), (y * W + x) * 4);
  }
  const path = (t) => [
    Float64Array.from({ length: N }, (_, i) => W * (0.5 + 0.48 * Math.sin(t * 0.9 + i * 0.7))),
    Float64Array.from({ length: N }, (_, i) => H * (0.5 + 0.55 * Math.sin(t * 1.7 + i * 1.3))),
  ];

  /** A patch's settings as App.tsx has them. */
  const settingsOf = (name) => {
    const p = PATCHES.find(p => p.name === name);
    if (!p) throw new Error(`no patch "${name}"`);
    const s = p.settings ?? p, scale = SCALES[s.scaleName] ?? Object.values(SCALES)[0];
    return {
      isMuted: false, isPerformanceMode: false, hueWheel: 'even', baseFreq: s.baseFreq, freqRange: s.freqRange,
      freqMod: s.freqMod ?? 200, ampMod: s.ampMod ?? 0.5, cutoffMod: s.cutoffMod ?? 2000, qMod: s.qMod ?? 5,
      voiceMappings: each({ ...CLASSIC_MAPPING, ...p.mapping }), voiceWaveShapes: Array.isArray(s.voiceWaveShapes) ? s.voiceWaveShapes : each('auto'),
      adsr: each(s.adsr ?? { attack: 0.1, decay: 0.2, sustain: 0.5, release: 0.1 }), triggerThreshold: s.triggerThreshold ?? 0.1,
      isScaleLocked: s.scaleLock ?? false, isSequencerEnabled: s.isSequencerEnabled, quantizeAmount: s.quantizeAmount || 1,
      adjustedScale: scale.map(pc => (pc + s.rootNoteIndex) % 12).sort((a, b) => a - b), rootNoteIndex: s.rootNoteIndex,
      pitchMode: s.pitchMode ?? 'octaves', colourMode: s.colourMode ?? 'oklab', pitchModSemis: s.pitchModSemis ?? 12, glide: s.glide ?? 0.05,
      voiceCount: s.voiceCount ?? 16, voicesOn: (s.voiceCount ?? 16) === 16 ? s.enabledVoices : new Array(s.voiceCount).fill(true), playOnChange: s.playOnChange ?? false, changeAmount: s.changeAmount ?? 0.12,
      loudnessContour: s.loudnessContour ?? M.LOUDNESS_CONTOUR_DEFAULT, autoLevel: s.autoLevel ?? true, rack: s.rack ?? null,
    };
  };

  // What App.tsx does with each: the old code, and the new one behind the same handles.
  const before = (ctx, app, to, onNote) => {
    const old = window.OLD.oldScanner(ctx, M, app, to, onNote);
    return { ...old, scan: (step, whenHeard, x, y) => { old.scan(step, whenHeard, pixels, W, H, x, y); } };
  };
  const now = (ctx, app, to, onNote) => {
    const scanner = M.buildScanner(ctx, { rack: app.rack, to, onNote });
    let points = [];
    return {
      scan: (step, whenHeard, rawX, rawY) => {
        const { voiceCount } = app, every = app.isPerformanceMode && !scanner.rackPlaying() && voiceCount === 16 ? 2 : 1;
        const readings = new Array(N).fill(null), drawn = [], at = [];
        for (let i = 0; i < N; i += every) {
          const place = M.pathPlace(Math.min(i, voiceCount - 1), voiceCount);
          const x = Math.max(0, Math.min(W - 1, (rawX[place] - W / 2) * 1 + W * 0.5)), y = Math.max(0, Math.min(H - 1, (rawY[place] - H / 2) * 1 + H * 0.5));
          if (i < voiceCount) drawn.push(at[i] = { x, y });
          const k = (Math.floor(y) * W + Math.floor(x)) * 4;
          if (app.voicesOn[i]) readings[i] = { r: pixels[k], g: pixels[k + 1], b: pixels[k + 2], x: x / W, y: y / H };
        }
        scanner.scan(readings, app, { at: step?.time, whenHeard, every }).forEach((note, i) => { if (note) at[i].freq = note.hz; });
        whenHeard(() => { points = drawn; });
      },
      points: () => points,
      rack: () => scanner.setRack(app.rack), renew: scanner.renew, releaseRack: scanner.releaseRack, stop: scanner.stop, volume: scanner.setVolume,
      disconnect: scanner.disconnect, sounding: scanner.sounding, isOn: scanner.isOn,
    };
  };

  // `steps` are [second, what to do]. `stepped` plays 16ths, 60 to 100 ms ahead, as the Step Sequencer does.
  async function render(make, { patch, start = {}, steps = [], stepped = false, volume = 1, late = 0, seconds = SECONDS } = {}) {
    let seed = 7; const random = Math.random;
    Math.random = () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296;
    const clock = new M.OfflineClock();
    M.setOfflineClock(clock);
    const ctx = new OfflineAudioContext(2, SR * seconds, SR), out = ctx.createGain();
    out.connect(ctx.destination);
    const app = { ...settingsOf(patch), ...start }, notes = [], heard = [];
    const scanner = make(ctx, app, out, (...note) => notes.push(note));
    scanner.volume(volume, true, 0);
    let playing = true, nextStep = 0.05, waiting = [];
    const frame = (t) => {
      while (waiting.length && waiting[0].time <= t + 0.0125) waiting.shift().run();
      for (const [at, act] of steps) if (at > t - M.FRAME + 1e-6 && at <= t + 1e-6) act({ scanner, app, at: ctx.currentTime, play: (on) => {
        playing = on;
        if (!on) { scanner.releaseRack(); waiting = []; scanner.stop(ctx.currentTime); }
      } });
      if (!playing) return;
      if (!stepped) scanner.scan(late ? { time: ctx.currentTime + 0.01 + late / SR, seconds: M.FRAME } : undefined, run => run(), ...path(t));
      else while (nextStep < t + 0.1) {
        const time = nextStep; nextStep += 0.125;
        scanner.scan({ time, seconds: 0.125 }, run => waiting.push({ time, run }), ...path(time));
      }
      heard.push(scanner.points().map(p => p.freq ?? null));
    };
    frame(0); clock.endFrame();
    for (let k = 1; k * M.FRAME < seconds; k++) ctx.suspend(k * M.FRAME).then(() => {
      clock.advance(k * M.FRAME); frame(k * M.FRAME); clock.endFrame();
      ctx.resume();
    });
    const buffer = await ctx.startRendering();
    M.setOfflineClock(null); Math.random = random;
    return { x: [buffer.getChannelData(0), buffer.getChannelData(1)], said: JSON.stringify([notes, heard]), notes: notes.length, on: notes.filter(n => n[2]).length };
  }
  const difference = ({ x: a }, { x: b }) => { let m = 0; for (const c of [0, 1]) for (let i = 0; i < a[c].length; i++) { const d = Math.abs(a[c][i] - b[c][i]); if (!(d <= m)) m = d; } return m; };
  const rms = ({ x }, from = 0, to = SECONDS) => { let s = 0; for (const c of [0, 1]) for (let i = Math.round(from * SR); i < Math.round(to * SR); i++) s += x[c][i] ** 2; return db(Math.sqrt(s / (2 * (to - from) * SR))); };
  const move = (at, more, then) => [at, ({ scanner, app, at: t }) => { Object.assign(app, more); then?.(scanner, t); }];
  const rackPatch = PATCHES.find(p => (p.settings ?? p).rack).name, rackOf = (name) => settingsOf(name).rack;
  const plainPatch = PATCHES.find(p => { const s = settingsOf(p.name); return !s.rack && !s.isSequencerEnabled && s.voiceCount === 16 && s.voicesOn.every(Boolean) && !s.playOnChange; }).name;
  const plain = (more) => ({ patch: plainPatch, ...more });
  const slow = each({ attack: 0.4, decay: 0.3, sustain: 0.7, release: 0.5 });

  const cases = {
    ...Object.fromEntries(PATCHES.map(({ name }) => [name, { patch: name, stepped: settingsOf(name).isSequencerEnabled }])),
    'plain': plain(),
    '8 voices, then 4, then 16': plain({ steps: [move(0.3, { voiceCount: 8, voicesOn: new Array(8).fill(true) }), move(0.7, { voiceCount: 4, voicesOn: new Array(4).fill(true) }), move(1.1, { voiceCount: 16, voicesOn: each(true) })] }),
    '4 voices, fixed level': plain({ start: { voiceCount: 4, voicesOn: new Array(4).fill(true), autoLevel: false } }),
    'Play on change': plain({ start: { playOnChange: true, changeAmount: 0.12 } }),
    'Play on change, off and on': plain({ start: { playOnChange: true }, steps: [move(0.5, { playOnChange: false }), move(0.9, { playOnChange: true, changeAmount: 0.03 })] }),
    'Play on change, Rack': { patch: rackPatch, start: { playOnChange: true } },
    'Performance mode, on and off': plain({ steps: [move(0.4, { isPerformanceMode: true }), move(1, { isPerformanceMode: false })] }),
    'voices switched off and on': plain({ steps: [move(0.4, { voicesOn: each(true).map((_, i) => i % 3 === 0) }), move(1, { voicesOn: each(true) })] }),
    'voices switched off, Rack': { patch: rackPatch, steps: [move(0.4, { voicesOn: each(true).map((_, i) => i % 3 === 0) }), move(1, { voicesOn: each(true) })] },
    'steps': plain({ stepped: true, start: { isSequencerEnabled: true } }),
    'steps, Rack': { patch: rackPatch, stepped: true, start: { isSequencerEnabled: true } },
    'linear pitch': plain({ start: { pitchMode: 'linear' } }),
    'picture pitch, long glide': plain({ start: { pitchMode: 'picture', glide: 0.4 } }),
    'HSL, Scriabin': plain({ start: { colourMode: 'hsl', hueWheel: 'scriabin' } }),
    'pitch from height, scale locked': plain({ start: { isScaleLocked: true, voiceMappings: each({ ...CLASSIC_MAPPING, frequency: 'height', pan: 'x', cutoff: 'saturation' }) } }),
    'half quantized': plain({ start: { isScaleLocked: true, quantizeAmount: 0.5 } }),
    'waves moved': plain({ steps: [move(0.4, { voiceWaveShapes: each('Organ') }), move(0.8, { voiceWaveShapes: each('sawtooth') }), move(1.2, { voiceWaveShapes: each('auto') })] }),
    'slow envelopes, high threshold': plain({ start: { adsr: slow, triggerThreshold: 0.5 } }),
    'no loudness weight, fixed level': plain({ start: { loudnessContour: 0, autoLevel: false } }),
    'muted and back': plain({ steps: [move(0.5, { isMuted: true }, (s, t) => s.volume(1, false, t)), move(1, { isMuted: false }, (s, t) => s.volume(1, true, t))] }),
    'volume 100 to 30 %': plain({ steps: [[0.6, ({ scanner, at }) => scanner.volume(0.3, true, at)]] }),
    'a new patch': plain({ steps: [[0.7, ({ scanner, app }) => { Object.assign(app, settingsOf(PATCHES.at(-1).name)); scanner.renew(); scanner.rack(); }]] }),
    'the Rack on and off': plain({ steps: [move(0.4, { rack: rackOf(rackPatch) }, s => s.rack()), move(1, { rack: null }, s => s.rack())] }),
    'Stop, then Play': plain({ steps: [[0.5, ({ play }) => play(false)], [1, ({ play }) => play(true)]] }),
    'Stop, then Play, Rack': { patch: rackPatch, steps: [[0.5, ({ play }) => play(false)], [1, ({ play }) => play(true)]] },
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
    same.push({ name, diff, tries: nows.length, level: rms(nows[0]), before: rms(befores[0]), said: nows[0].said === befores[0].said, notes: nows[0].notes, on: nows[0].on });
  }

  const changes = Object.fromEntries(['8 voices, then 4, then 16', 'Play on change', 'Performance mode, on and off', 'voices switched off and on', 'steps', 'linear pitch', 'picture pitch, long glide',
    'HSL, Scriabin', 'pitch from height, scale locked', 'half quantized', 'waves moved', 'slow envelopes, high threshold', 'no loudness weight, fixed level', 'a new patch', 'the Rack on and off']
    .map(n => [n, db(difference(sound[n], sound.plain))]));
  const cut = async (patch) => { const x = await render(now, { patch, steps: [[0.8, ({ scanner }) => scanner.disconnect()]] }); return [rms(x, 0, 0.8), rms(x, 0.82)]; };
  let open = 0, agree = true;
  await render(now, plain({ seconds: 0.5, steps: [[0.4, ({ scanner }) => { open = scanner.sounding(); agree = open === each(0).filter((_, i) => scanner.isOn(i)).length; }]] }));
  return {
    same, changes, open, agree, patches: PATCHES.length,
    works: {
      volume: [rms(sound.plain, 1), rms(sound['volume 100 to 30 %'], 1)],
      muted: [rms(sound['muted and back'], 0, 0.5), rms(sound['muted and back'], 0.95, 1)],
      stopped: [rms(sound['Stop, then Play'], 0, 0.5), rms(sound['Stop, then Play'], 0.98, 1)],
      again: [rms(sound['Stop, then Play'], 0.98, 1), rms(sound['Stop, then Play'], 1.1)],
    },
    notices: [difference(await render(now, plain({ volume: 10 ** (0.1 / 20) })), sound.plain), difference(await render(now, plain({ late: 1 })), await render(now, plain({ late: 2 })))],
    cutOff: await cut(plainPatch), cutRack: await cut(rackPatch),
  };
}, { PATCHES: PATCHES.map(({ name, settings, mapping }) => ({ name, settings, mapping })), CLASSIC_MAPPING, SCALES, ROUNDING }).finally(() => b.close());

const fails = [], need = (ok, what) => { if (!ok) fails.push(what); };
const f = (x) => x.toFixed(1).padStart(7);
console.log('Largest difference from the scanner as it was, and the level (dB):');
for (const { name, diff, tries, level, before, said, notes, on } of res.same) {
  console.log(`  ${name.padEnd(34)} ${(diff ? diff.toExponential(1) : '0').padEnd(8)} before ${f(before)}  now ${f(level)}  ${on} of ${notes} notes on${tries > 1 ? `  (pair ${tries})` : ''}`);
  need(diff <= ROUNDING, `${name}: samples differ by up to ${diff}`);
  need(level > -60, `${name}: silent (${f(level)} dB)`);
  need(said && on, `${name}: the notes for MIDI and the picture differ, or there are none`);
}
need(res.same.length > res.patches + 20, 'patches are missing');
const show = (what, [a, c]) => console.log(`  ${what.padEnd(46)} ${f(a)} → ${f(c)}`), { works: w } = res;
console.log('What the settings do (dB):');
show('Volume 100 → 30 %', w.volume); need(Math.abs(w.volume[1] - w.volume[0] - 20 * Math.log10(0.3)) < 0.5, 'the volume is not the slider\'s');
show('Mute', w.muted); need(w.muted[1] < w.muted[0] - 30, 'Mute leaves sound');
show('Play → Stop', w.stopped); need(w.stopped[1] < w.stopped[0] - 30, 'Stop leaves sound');
show('Stop → Play', w.again); need(w.again[1] > -60, 'Play after Stop is silent');
for (const [name, d] of Object.entries(res.changes)) { console.log(`  ${name.padEnd(34)} changes a sample by up to ${f(d)}`); need(d > -40, `${name} does nothing`); }
console.log(`  ${res.open} gates open`); need(res.open > 0 && res.agree, 'sounding() and isOn() disagree, or no gate is open');
show('disconnect(), oscillators', res.cutOff); need(res.cutOff[0] > -60 && res.cutOff[1] < -100, 'disconnect() leaves sound');
show('disconnect(), Rack', res.cutRack); need(res.cutRack[0] > -60 && res.cutRack[1] < -100, 'disconnect() leaves the Rack sounding');
console.log(`A level 0.1 dB out differs by ${res.notices[0].toFixed(4)}, scans one sample late by ${res.notices[1].toFixed(4)}`);
need(res.notices.every(d => d > 1000 * ROUNDING), 'the comparison misses a 0.1 dB or a one-sample change');
need(!errs.length, `the page complained: ${errs.slice(0, 3).join(' | ')}`);
if (fails.length) { console.error(`\nFAIL\n- ${fails.join('\n- ')}`); process.exit(1); }
console.log('\nOK: the scanner sounds the same as it did inside App.tsx');
