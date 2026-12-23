// The native engine's reverb against the web's (roadmap 2.48), both given the same impulses:
//   impulse     native/core's room against generateReverbIR, whose Math.random is given the
//               core's own seeded numbers: no sample may differ
//   convolver   the same sound through ConvolverNode and through the core's, sample by sample,
//               so a late sample shows too: how far the difference is under the sound
//   buffers     asked for 1 to 4096 samples at a time: the same samples
//   memory      none taken or given back while it plays
//   load        the share of the time there is that a 4 s reverb takes, and the worst buffer
//   notices     an impulse one sample late, 0.1 dB louder, or without its last eighth
//   node scripts/native-master-check.mjs
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { chromium, esbuild, root } from './patch-app.mjs';
import { buildEngine, work } from './native/engine.mjs';
import { db, rms } from './native/compare.mjs';

const SR = 48000, SECONDS = 5, LIMIT = -100; // dB: how far apart the two convolvers may be
const fails = [], need = (ok, what) => { if (!ok) fails.push(what); };
const code = (await esbuild.build({
  stdin: { contents: "export * from './audio/reverbIR'; export { Noise } from './rack/voices';", resolveDir: path.join(root, 'src'), loader: 'ts' },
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

await b.close();
need(!errs.length, `the page complained: ${errs.slice(0, 3).join(' | ')}`);
if (fails.length) { console.error(`\nFAIL\n- ${fails.join('\n- ')}`); process.exit(1); }
console.log('\nOK: the native reverb sounds as the web does');
