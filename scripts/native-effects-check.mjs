// The native engine's effects against the web's (roadmap 2.45). The app's own chain
// (src/audio/effectChain.ts) runs in headless Chromium through OfflineAudioContext, and
// native/core's EffectChain runs on the same sound with the same noise. Measured:
//   apart    how far their spectra are from each other every 21 ms, in dB under the sound: every
//            effect with its sliders at 0, 50 and 100 %, moved while it sounds, taken off and put
//            back; four at once, changed for four others; a patch with the same effects; the trim
//   works    what each effect does to the sound, so that a chain that does nothing can't pass
//   buffers  asked for 64, 471 or 4096 samples at a time: the same samples
//   sliders  the engine's names and usual values are the app's
//   memory   none taken or given back while they play
//   load     the share of the time there is that the heaviest four take
//   notices  mistakes planted in the settings, each about as small as can be heard
//   node scripts/native-effects-check.mjs [part of a name]
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { chromium, esbuild, load, root } from './patch-app.mjs';
import { SLIDERS, buildEngine, work } from './native/engine.mjs';
import { apart, db, rms, withoutOffset } from './native/compare.mjs';

const SR = 48000, BLOCK = 128, SECONDS = 2, only = process.argv[2]?.toLowerCase();
const LIMIT = -40; // dB: how far apart they may be
// A delay that glides inside a feedback loop bends the echo again each time round, and Chromium
// works the glide out in floats, a hundredth of a sample out.
const LIMITS = { 'reels, sliders 0 to 100 %': -35 };
const at = (s) => Math.round(s * SR / BLOCK) * BLOCK; // samples: Chromium can change things only between blocks
const fails = [], need = (ok, what) => { if (!ok) fails.push(what); };

// ---------- The effects and their sliders, from the lists the app's menus show ----------
const choices = load('lib/choices.ts'), SLOTS = ['character', 'movement', 'diffusion', 'texture'];
const slots = Object.fromEntries(SLOTS.map(slot => [slot, choices[`${slot.toUpperCase()}_EFFECTS`].map(e => e.id).filter(id => id !== 'none')]));
const ids = (effect) => SLIDERS[effect].map(s => s.id);

// ---------- What is played ----------
// Saws across the stereo field, and hits, with a gap that lets tails be heard.
const tune = new Float32Array(2 * SR * SECONDS);
for (let i = 0; i < SR * SECONDS; i++) for (const c of [0, 1]) {
  const t = i / SR, since = (t + 0.2) % 0.4;
  let v = 0.5 * Math.sin(2 * Math.PI * 90 * t) * Math.exp(-since / 0.05);
  [110, 164.8, 220, 277.2, 1760].forEach((hz, k) => { v += 0.05 * (c ? k + 1 : 5 - k) / 3 * (2 * ((hz * t) % 1) - 1); });
  tune[2 * i + c] = t > 1.6 ? 0 : v;
}

// ---------- Cases: steps of [second, what changes] ----------
const NONE = { effect: 'none', params: {} };
const all = (effect, v) => Object.fromEntries(ids(effect).map((id, i) => [id, typeof v === 'number' ? v : v[i % v.length]]));
const put = (s, settings) => ({ at: at(s), set: { ...Object.fromEntries(SLOTS.map(k => [k, NONE])), ...settings } });
const cases = {};
for (const slot of SLOTS) for (const effect of slots[slot]) {
  const as = (s, params) => put(s, { [slot]: { effect, params } });
  cases[`${effect}, sliders at 50 %`] = [as(0, all(effect, 0.5))];
  // A reverb moves once: the web never fades the one it was built with, which counts as
  // a slip there. Its stereo impulse can't be played a side at a time, so Pre-Delay stays (Doubler moves one).
  cases[`${effect}, sliders 0 to 100 %`] = [as(0, all(effect, 0)), as(0.47, all(effect, 0.5)), as(0.97, { ...all(effect, 1), ...(effect === 'space' && { predelay: 0 }) })].filter((_, i) => i !== 1 || !['space', 'reverse'].includes(effect));
  cases[`${effect}, on, off, on`] = [as(0, all(effect, [0.7, 0.35, 0.8, 0.25])), put(0.5, {}), as(0.7, { [ids(effect)[0]]: 0.4 })];
}
const pick = (n, v) => Object.fromEntries(SLOTS.map(slot => { const effect = slots[slot][n % 6]; return [slot, { effect, params: all(effect, v) }]; }));
const one = pick(1, [0.6, 0.4]), two = pick(4, [0.3, 0.7]), three = pick(0, [0.5, 0.3]);
cases['four at once, then four others'] = [put(0, one), put(0.6, three), put(1.3, one)];
cases['four more, one slot changed'] = [put(0, two), put(0.8, { ...two, movement: { effect: 'vibrato', params: { rate: 0.9, depth: 0.3 } } })];
cases['a patch with the same effects'] = [put(0, three), { ...put(0.8, three), renew: true }];
cases['trim moved'] = [{ ...put(0, one), trim: -6 }, { at: at(0.8), trim: 4 }];
cases.empty = [put(0, {})];
for (const name of Object.keys(cases)) if (only && !name.toLowerCase().includes(only)) delete cases[name];

// ---------- The web's ----------
const code = esbuild.buildSync({ stdin: { contents: "export * from './audio/effectChain'; export * from './bounce/offlineClock'; export { Noise } from './rack/voices';", resolveDir: path.join(root, 'src'), loader: 'ts' }, bundle: true, write: false, format: 'iife', globalName: 'M', target: 'es2022' }).outputFiles[0].text;
const errs = [], names = Object.keys(cases), lanes = 4;
// Swell listens to the scanner's voices: some sound for the first second and from 1.5 s.
const QUIET = [at(1), at(1.5)];
// Chromium glides a stereo DelayNode's time twice as fast as it was told to: it moves the time on
// once for each channel. A mono one is right, so the cases that move a delay play the left and
// the right by themselves. (An effect that hears both sides as one can't: a compressor.)
const MOVES_A_DELAY = /^(doubler|cascade|reels|collage|echo), sliders 0 to/;
async function web(names) {
  const b = await chromium.launch(), pg = await b.newPage(), out = {};
  pg.on('console', m => { if (m.type() !== 'log') errs.push(m.text()); });
  pg.on('pageerror', e => errs.push(e.message));
  await pg.setContent('<!doctype html><title>check</title>');
  await pg.addScriptTag({ content: code });
  await pg.evaluate(t => { window.tune = new Float32Array(Uint8Array.from(atob(t), c => c.charCodeAt(0)).buffer); }, Buffer.from(tune.buffer).toString('base64'));
  for (const name of names) {
    const text = await pg.evaluate(async ({ apart, steps, SR, SECONDS, BLOCK, QUIET }) => {
      const M = window.M, n = SR * SECONDS, both = new Float32Array(2 * n);
      for (const sides of apart ? [[0], [1]] : [[0, 1]]) {
      const clock = new M.OfflineClock(), ctx = new OfflineAudioContext(sides.length, n, SR);
      let timers = [], now = 0, last = 0;
      window.setTimeout = (run, ms) => { timers.push({ id: ++last, due: now + ms * SR / 1000, run }); return last; };
      window.clearTimeout = (id) => { timers = timers.filter(t => t.id !== id); };
      M.setOfflineClock(clock);
      const gain = (db) => 10 ** (db / 20), roll = (f) => {
        // The numbers the engine draws, from the start for each noise and each impulse.
        const noise = new M.Noise(1), real = Math.random;
        Math.random = () => (noise.next() + 1) / 2;
        try { return f(); } finally { Math.random = real; }
      };
      const { scanner: chain } = roll(() => M.buildEffects(ctx, { scannerTrim: gain(steps[0].trim ?? 0), sounding: () => now < QUIET[0] || now >= QUIET[1] }));
      chain.output.connect(ctx.destination);
      const buffer = ctx.createBuffer(sides.length, n, SR), source = ctx.createBufferSource();
      sides.forEach((c, k) => { const d = buffer.getChannelData(k); for (let i = 0; i < n; i++) d[i] = window.tune[2 * i + c]; });
      source.buffer = buffer; source.connect(chain.input); source.start();
      const todo = [...steps], act = () => {
        while (todo.length && todo[0].at <= now) {
          const s = todo.shift();
          if (s.renew) chain.renew();
          if (s.set) roll(() => chain.set(s.set, true));
          if (s.trim !== undefined && now) chain.setTrim(gain(s.trim), ctx.currentTime);
        }
      };
      act();
      for (let k = BLOCK; k < n; k += BLOCK) ctx.suspend(k / SR).then(() => {
        now = k; clock.advance(k / SR);
        const due = timers.filter(t => t.due <= now); timers = timers.filter(t => t.due > now);
        for (const t of due) roll(t.run);
        act(); ctx.resume();
      });
      const heard = await ctx.startRendering();
      sides.forEach((c, k) => heard.getChannelData(k).forEach((x, i) => { both[2 * i + c] = x; }));
      }
      const bytes = new Uint8Array(both.buffer); let s = '';
      for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode(...bytes.subarray(i, i + 32768));
      return btoa(s);
    }, { apart: MOVES_A_DELAY.test(name), steps: cases[name], SR, SECONDS, BLOCK, QUIET });
    out[name] = new Float32Array(new Uint8Array(Buffer.from(text, 'base64')).buffer);
  }
  await b.close();
  return out;
}

// ---------- The native engine's ----------
const tool = buildEngine(), input = path.join(work, 'tune.f32');
fs.writeFileSync(input, Buffer.from(tune.buffer));
let files = 0;
function native(steps, { block = 512 } = {}) {
  const lines = [`block ${block}`], n = SR * SECONDS, edges = [...new Set([...steps.map(s => s.at), ...QUIET, n])].sort((a, b) => a - b);
  let now = 0;
  // A reverb whose sliders move comes 150 ms later, from a thread; here the score says when.
  const reverbs = steps.filter((s, i) => i && s.set && !s.renew && ['space', 'reverse'].includes(s.set.diffusion.effect) && s.set.diffusion.effect === steps[i - 1].set?.diffusion.effect).map(s => Math.ceil((s.at + 0.15 * SR) / BLOCK) * BLOCK);
  for (const edge of [...edges, ...reverbs].sort((a, b) => a - b)) {
    if (edge > now) { lines.push(`run ${edge - now}`); now = edge; }
    if (reverbs.includes(now)) lines.push('prepare');
    lines.push(`sounding ${+(now < QUIET[0] || now >= QUIET[1])}`);
    for (const s of steps.filter(s => s.at === now)) {
      if (s.renew) lines.push('renew');
      if (s.set) for (const [slot, { effect, params }] of Object.entries(s.set)) lines.push(`effect ${slot} ${effect} ${Object.entries(params).map(p => p.join('=')).join(' ')}`);
      if (s.set && !reverbs.some(at => at > now && at < now + SR / 5)) lines.push('prepare');
      if (s.trim !== undefined) lines.push(`trim ${s.trim}`);
    }
  }
  const id = ++files, score = path.join(work, `${id}.txt`), out = path.join(work, `${id}.f32`);
  fs.writeFileSync(score, lines.join('\n'));
  const told = JSON.parse(execFileSync(tool, ['effects', score, input, out], { stdio: ['ignore', 'pipe', 'inherit'] })), data = fs.readFileSync(out);
  fs.rmSync(out);
  return { x: new Float32Array(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength)), ...told };
}
const biggest = (a, b) => a.reduce((m, v, i) => Math.max(m, Math.abs(v - b[i])), 0);

const own = JSON.parse(execFileSync(tool, ['sliders'])), asked = Object.fromEntries(SLOTS.map(slot => [slot, { none: [], ...Object.fromEntries(slots[slot].map(e => [e, SLIDERS[e].map(s => [s.id, s.default])])) }]));
need(JSON.stringify(own) === JSON.stringify(asked), `the sliders are not the app's:\n${JSON.stringify(own)}\n${JSON.stringify(asked)}`);

const refs = Object.assign({}, ...await Promise.all(Array.from({ length: lanes }, (_, k) => web(names.filter((_, i) => i % lanes === k)))));
let worst = 0;
console.log('                                      apart    level   changes');
for (const name of names) {
  const ref = refs[name], { x, load, memory } = native(cases[name]), gap = apart(withoutOffset(x), withoutOffset(ref)), level = db(rms(x)) - db(rms(ref)), does = apart(ref, tune);
  if (process.env.KEEP) { const f = path.join(process.env.KEEP, name.replace(/\W+/g, '_')); fs.writeFileSync(`${f}.web.f32`, Buffer.from(ref.buffer)); fs.writeFileSync(`${f}.own.f32`, Buffer.from(x.buffer)); }
  worst = Math.max(worst, load);
  console.log(`  ${name.padEnd(32)} ${gap.toFixed(1).padStart(7)}  ${level.toFixed(3).padStart(7)}  ${does.toFixed(0).padStart(6)}`);
  const limit = LIMITS[name] ?? LIMIT;
  need(gap < limit, `${name}: ${gap.toFixed(1)} dB apart, over ${limit}`);
  need(x.every(Number.isFinite), `${name}: not a number`);
  need(memory === 0, `${name}: took or gave back memory ${memory} times while playing`);
  need(db(rms(ref)) > -60, `${name}: the web is silent, so nothing is compared`);
  if (name.endsWith('100 %')) need(does > LIMIT + 5, `${name}: does too little to be compared`);
}
if (!only) {
  need(names.length === 24 * 3 + 5, `${names.length} cases, some are missing`);
  for (const [what, steps] of Object.entries({ one: cases['four at once, then four others'], two: cases['four more, one slot changed'] })) {
    const plain = native(steps).x;
    for (const block of [64, 471, 4096]) { const d = biggest(native(steps, { block }).x, plain); console.log(`Buffers of ${block}, ${what}: differ by ${d}`); need(d === 0, `buffers of ${block} change the sound by ${d}`); }
  }
  // Each is one setting a little out: how far that moves the sound has to be over the limit.
  const planted = {
    'a trim 0.25 dB out': [[{ ...put(0, {}), trim: 0 }], [{ ...put(0, {}), trim: 0.25 }]],
    'a tenth more Drive': [[put(0, { character: { effect: 'drive', params: all('drive', 0.5) } })], [put(0, { character: { effect: 'drive', params: { ...all('drive', 0.5), drive: 0.55 } } })]],
    'an echo 3 ms late': [[put(0, { diffusion: { effect: 'cascade', params: all('cascade', 0.5) } })], [put(0, { diffusion: { effect: 'cascade', params: { ...all('cascade', 0.5), time: 0.505 } } })]],
    'a cutoff 3 % out': [[put(0, { texture: { effect: 'filter', params: { ...all('filter', 0.2), mode: 0.5 } } })], [put(0, { texture: { effect: 'filter', params: { ...all('filter', 0.2), mode: 0.5, cutoff: 0.2075 } } })]],
    'a tenth more vibrato': [[put(0, { movement: { effect: 'vibrato', params: all('vibrato', 0.5) } })], [put(0, { movement: { effect: 'vibrato', params: { rate: 0.5, depth: 0.55 } } })]],
  };
  for (const [what, [a, b]] of Object.entries(planted)) { const gap = apart(native(b).x, native(a).x); console.log(`Notices ${what}: ${gap.toFixed(1)} dB`); need(gap > LIMIT + 5, `would miss ${what}`); }
}
console.log(`The effects take at most ${(100 * worst).toFixed(1)} % of the time there is, on this machine`);
need(worst < 0.15, 'the effects are too slow for a phone');
need(!errs.length, `the page complained: ${errs.slice(0, 3).join(' | ')}`);
if (fails.length) { console.error(`\nFAIL\n- ${fails.join('\n- ')}`); process.exit(1); }
console.log('\nOK: the native effects sound as the web\'s do');
