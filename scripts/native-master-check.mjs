// The native engine's master bus against the web's (roadmap 2.48). First its reverb, both given
// the same impulses:
//   impulse     native/core's room against generateReverbIR, whose Math.random is given the
//               core's own seeded numbers: no sample may differ
//   convolver   the same sound through ConvolverNode and through the core's, sample by sample,
//               so a late sample shows too: how far the difference is under the sound
//   buffers     asked for 1 to 4096 samples at a time: the same samples
//   memory      none taken or given back while it plays
//   load        the share of the time there is that a 4 s reverb takes, and the worst buffer
//   notices     an impulse one sample late, 0.1 dB louder, or without its last eighth
// Then the whole bus, core/src/master.hpp against masterBus.ts, with a chord and hits: every
// slider at rest and moved, volume, play, stop and the ceiling.
//   apart       how far their spectra are from each other, and the samples themselves
//   level       the difference in loudness
//   buffers, memory, load, as above
//   notices     each slider 10 % out, the volume 0.5 dB out
//   node scripts/native-master-check.mjs
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { chromium, esbuild, root } from './patch-app.mjs';
import { buildEngine, work } from './native/engine.mjs';
import { apart, db, rms } from './native/compare.mjs';

const SR = 48000, SECONDS = 5, LIMIT = -100; // dB: how far apart the two convolvers may be
const fails = [], need = (ok, what) => { if (!ok) fails.push(what); };
const code = (await esbuild.build({
  stdin: { contents: "export * from './audio/reverbIR'; export * from './audio/masterBus'; export { Noise } from './rack/voices';", resolveDir: path.join(root, 'src'), loader: 'ts' },
  bundle: true, write: false, format: 'iife', globalName: 'M', target: 'es2022',
})).outputFiles[0].text;

const tool = buildEngine();
let files = 0;
const file = (x) => { const to = path.join(work, `${++files}.f32`); if (x) fs.writeFileSync(to, Buffer.from(x.buffer, x.byteOffset, x.byteLength)); return to; };
const floats = (from) => { const d = fs.readFileSync(from); return new Float32Array(d.buffer.slice(d.byteOffset, d.byteOffset + d.byteLength)); };
/** Sounds are left and right in turn, here and in the tool. */
const room = (seconds, decay, brightness, seed) => { const to = file(); execFileSync(tool, ['room', seconds, decay, brightness, seed, to].map(String)); return floats(to); };
const convolve = (x, impulse, block = 512) => { const to = file(), told = JSON.parse(execFileSync(tool, ['convolve', file(x), file(impulse), `${block}`, to])); return { y: floats(to), ...told }; };

const b = await chromium.launch(), pg = await b.newPage(), errs = [];
pg.on('pageerror', e => errs.push(e.message));
await pg.setContent('<!doctype html><title>check</title>');
await pg.addScriptTag({ content: code });
await pg.evaluate(() => {
  window.pack = (x) => { const b = new Uint8Array(x.buffer); let s = ''; for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode(...b.subarray(i, i + 32768)); return btoa(s); };
  window.unpack = (s) => new Float32Array(Uint8Array.from(atob(s), c => c.charCodeAt(0)).buffer);
  window.toBuffer = (ctx, x) => { const b = ctx.createBuffer(2, x.length / 2, ctx.sampleRate); for (const side of [0, 1]) b.getChannelData(side).forEach((_, i, d) => { d[i] = x[2 * i + side]; }); return b; };
  window.toTurns = (b) => { const x = new Float32Array(b.length * 2); for (const side of [0, 1]) b.getChannelData(side).forEach((v, i) => { x[2 * i + side] = v; }); return x; };
});
const pack = (x) => Buffer.from(x.buffer, x.byteOffset, x.byteLength).toString('base64'), unpack = (s) => new Float32Array(new Uint8Array(Buffer.from(s, 'base64')).buffer);

// ---------- The impulse ----------
const rooms = [[4, 1.2, 0.4, 1], [2.5, 3, 0.9, 77], [0.3, 0.5, 0, 4000000000]];
for (const [seconds, decay, brightness, seed] of rooms) {
  const web = unpack(await pg.evaluate(([seconds, decay, brightness, seed, SR]) => {
    const noise = new window.M.Noise(seed), real = Math.random;
    Math.random = () => (noise.next() + 1) / 2;
    try { return window.pack(window.toTurns(window.M.generateReverbIR(new OfflineAudioContext(2, 1, SR), seconds, decay, brightness))); } finally { Math.random = real; }
  }, [seconds, decay, brightness, seed, SR])), own = room(seconds, decay, brightness, seed);
  const most = web.length === own.length ? web.reduce((m, v, i) => Math.max(m, Math.abs(v - own[i])), 0) : Infinity;
  console.log(`A room of ${seconds} s: ${own.length / 2} samples, differ by ${most}, level ${db(rms(own)).toFixed(1)} dB`);
  need(most === 0 && rms(web) > 0.01, `the room of ${seconds} s is another`);
}

// ---------- The convolver ----------
// Bursts with silence between, another on each side, and a loud end.
const sound = new Float32Array(SR * SECONDS * 2);
for (let i = 0, a = 1; i < sound.length; i++) { a = a * 48271 % 2147483647; const t = Math.floor(i / 2) / SR, side = i % 2; if ((t * (side ? 1.7 : 2.3)) % 1 < 0.2 || t > 4.5) sound[i] = (a / 2147483647 - 0.5) * (side ? 0.6 : 0.9); }
const full = room(4, 1.2, 0.4, 1), cut = (n) => full.slice(0, 2 * n);
const impulses = { '1 sample': cut(1), '100 samples': cut(100), '128 samples': cut(128), '129 samples': cut(129), '4096 samples': cut(4096), '4097 samples': cut(4097), '9000 samples': cut(9000), 'the 4 s room': full };
const web = async (impulse) => unpack(await pg.evaluate(async ([x, ir, SR]) => {
  const input = window.unpack(x), ctx = new OfflineAudioContext(2, input.length / 2, SR), source = ctx.createBufferSource(), reverb = ctx.createConvolver();
  source.buffer = window.toBuffer(ctx, input);
  reverb.buffer = window.toBuffer(ctx, window.unpack(ir));
  source.connect(reverb).connect(ctx.destination);
  source.start();
  return window.pack(window.toTurns(await ctx.startRendering()));
}, [pack(sound), pack(impulse), SR]));
const under = (a, ref) => { let d = 0, s = 0; for (let i = 0; i < ref.length; i++) { d += (a[i] - ref[i]) ** 2; s += ref[i] ** 2; } return 10 * Math.log10(d / s + 1e-20); };
let reference, own;
for (const [name, impulse] of Object.entries(impulses)) {
  reference = await web(impulse); own = convolve(sound, impulse);
  const gap = under(own.y, reference);
  console.log(`  ${name.padEnd(14)} ${gap.toFixed(1).padStart(7)} dB apart, level ${db(rms(reference)).toFixed(1)}`);
  need(gap < LIMIT && rms(reference) > 1e-4, `${name}: ${gap.toFixed(1)} dB apart, over ${LIMIT}`);
  need(own.memory === 0, `${name}: took or gave back memory ${own.memory} times while playing`);
}
console.log(`The 4 s reverb takes ${(100 * own.load).toFixed(2)} % of the time there is, its worst buffer of 512 ${(100 * own.worst).toFixed(1)} %`);
need(own.load < 0.08, 'the reverb is too slow for a phone');
for (const block of [1, 64, 471, 4096]) { const y = convolve(sound, full, block).y, d = y.reduce((m, v, i) => Math.max(m, Math.abs(v - own.y[i])), 0); console.log(`Buffers of ${block}: differ by ${d}`); need(d === 0, `buffers of ${block} change the reverb by ${d}`); }
const late = new Float32Array(full.length); late.set(full.subarray(0, -2), 2);
const planted = { 'a sample late': late, 'its last eighth gone': full.map((v, i) => (i < full.length * 7 / 8 ? v : 0)) };
for (const [what, impulse] of Object.entries(planted)) { const gap = under(convolve(sound, impulse).y, reference); console.log(`Notices ${what}: ${gap.toFixed(1)} dB`); need(gap > LIMIT + 20, `would miss ${what}`); }
{ const gap = under(own.y.map(v => v * 10 ** (0.1 / 20)), reference); console.log(`Notices 0.1 dB: ${gap.toFixed(1)} dB`); need(gap > LIMIT + 20, 'would miss 0.1 dB'); }

// ---------- The bus ----------
const BUS_SECONDS = 3, SEED = 1, BUS_LIMIT = -40;
const tune = new Float32Array(SR * BUS_SECONDS * 2);
for (let i = 0; i < tune.length / 2; i++) for (const side of [0, 1]) {
  const t = i / SR, since = (t + 0.2) % 0.4;
  tune[2 * i + side] = t > 2.4 ? 0 : Math.sin(2 * Math.PI * 90 * t) * Math.exp(-since / 0.05)
    + [110, 164.8, 220, 277.2, 1760].reduce((v, hz, k) => v + 0.04 * (side ? k + 1 : 5 - k) * (2 * ((hz * t) % 1) - 1), 0);
}
// Steps are [block of 128 samples, what is done]; the first come before any sound.
const at = (seconds) => Math.round(seconds * SR / 128), OPEN = [0, 0, 0, 1], ALL = [0.6, 0.7, 0.5, 0.6];
const effects = (values, seconds = 0) => [at(seconds), 'effects', ...values], level = (volume, audible, seconds = 0) => [at(seconds), 'level', volume, +audible];
const on = level(0.5, true);
const buses = {
  'at rest': [on, effects(OPEN)],
  'reverb 50 %': [on, effects([0.5, 0, 0, 1])], 'reverb 100 %': [on, effects([1, 0, 0, 1])],
  'compression 1 %': [on, effects([0, 0.01, 0, 1])], 'compression 50 %': [on, effects([0, 0.5, 0, 1])], 'compression 100 %': [on, effects([0, 1, 0, 1])],
  'saturation 50 %': [on, effects([0, 0, 0.5, 1])], 'saturation 100 %': [on, effects([0, 0, 1, 1])],
  'filter 50 %': [on, effects([0, 0, 0, 0.5])], 'filter 0 %': [on, effects([0, 0, 0, 0])],
  'all of them': [on, effects(ALL)],
  'moved while playing': [on, effects(OPEN), effects(ALL, 0.5), effects([0, 1, 0, 0.3], 1), effects(OPEN, 1.5)],
  'full volume, saturated': [level(1, true), effects([0, 0, 0.3, 1])],
  'ceiling to -6 dB': [level(1, true), effects([0, 1, 1, 1]), [at(1), 'ceiling', -6]],
  'play, then stop': [effects(ALL), level(0.5, true, 0.25), level(0.5, false, 1.5)],
  'volume moved': [on, effects(OPEN), level(0.9, true, 0.5), level(0.1, true, 1.25)],
};
const webBus = async (steps) => unpack(await pg.evaluate(async ([x, steps, SR, SEED]) => {
  const input = window.unpack(x), ctx = new OfflineAudioContext(2, input.length / 2, SR), noise = new window.M.Noise(SEED), real = Math.random;
  Math.random = () => (noise.next() + 1) / 2;
  const bus = window.M.buildMasterBus(ctx, { volume: 0.5, playing: false, ceilingDb: -1, reverb: true });
  Math.random = real;
  const source = ctx.createBufferSource();
  source.buffer = window.toBuffer(ctx, input);
  source.connect(bus.input); bus.output.connect(ctx.destination);
  const act = ([, what, ...v]) => {
    if (what === 'effects') bus.setEffects({ reverbSend: v[0], compression: v[1], saturation: v[2], filterCutoff: v[3] }, ctx.currentTime);
    else if (what === 'level') bus.setLevel(v[0], !!v[1], ctx.currentTime);
    else bus.setCeiling(v[0]);
  };
  for (const step of steps) if (step[0]) ctx.suspend(step[0] * 128 / SR).then(() => { act(step); ctx.resume(); }); else act(step);
  source.start();
  return window.pack(window.toTurns(await ctx.startRendering()));
}, [pack(tune), steps, SR, SEED]));
const tuneFile = file(tune);
const nativeBus = (steps, block = 512) => {
  const to = file(), score = path.join(work, 'bus.txt'), total = tune.length / 2, lines = [`block ${block}`];
  let from = 0;
  for (const [when, ...what] of steps) { if (when * 128 > from) lines.push(`run ${when * 128 - from}`); from = when * 128; lines.push(what.join(' ')); }
  fs.writeFileSync(score, [...lines, `run ${total - from}`].join('\n'));
  const told = JSON.parse(execFileSync(tool, ['master', score, tuneFile, `${SEED}`, to]));
  return { y: floats(to), ...told };
};
console.log('\nThe bus                    spectra  samples    level  web level');
for (const [name, steps] of Object.entries(buses)) {
  const ref = await webBus(steps), { y, memory } = nativeBus(steps), gap = apart(y, ref), off = db(rms(y)) - db(rms(ref));
  console.log(`  ${name.padEnd(24)} ${gap.toFixed(1).padStart(7)}  ${under(y, ref).toFixed(1).padStart(7)}  ${off.toFixed(3).padStart(7)}  ${db(rms(ref)).toFixed(1).padStart(6)}`);
  need(gap < BUS_LIMIT, `${name}: ${gap.toFixed(1)} dB apart, over ${BUS_LIMIT}`);
  need(db(rms(ref)) > -60 && y.length === ref.length, `${name}: nothing is compared`);
  need(memory === 0, `${name}: took or gave back memory ${memory} times while playing`);
}
const moving = buses['moved while playing'], plain = nativeBus(moving), busy = nativeBus(buses['all of them']);
for (const block of [1, 64, 471, 4096]) { const d = nativeBus(moving, block).y.reduce((m, v, i) => Math.max(m, Math.abs(v - plain.y[i])), 0); console.log(`Buffers of ${block}: differ by ${d}`); need(d === 0, `buffers of ${block} change the bus by ${d}`); }
console.log(`The bus takes ${(100 * busy.load).toFixed(2)} % of the time there is`);
need(busy.load < 0.15, 'the bus is too slow for a phone');
for (const [k, slider] of ['reverb', 'compression', 'saturation', 'filter'].entries()) {
  const gap = apart(nativeBus([on, effects(ALL.map((v, i) => (i === k ? v + 0.1 : v)))]).y, busy.y);
  console.log(`Notices ${slider} 10 % out: ${gap.toFixed(1)} dB`); need(gap > BUS_LIMIT + 5, `would miss ${slider} 10 % out`);
}
{ const gap = apart(nativeBus([level(0.5 * 10 ** (0.5 / 20), true), effects(OPEN)]).y, nativeBus(buses['at rest']).y); console.log(`Notices a volume 0.5 dB out: ${gap.toFixed(1)} dB`); need(gap > BUS_LIMIT + 5, 'would miss a volume 0.5 dB out'); }

await b.close();
need(!errs.length, `the page complained: ${errs.slice(0, 3).join(' | ')}`);
if (fails.length) { console.error(`\nFAIL\n- ${fails.join('\n- ')}`); process.exit(1); }
console.log('\nOK: the native master bus sounds as the web does');
