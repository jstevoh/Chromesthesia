// Landscape mode of the native engine (PLAN 14i, roadmap 2.08). The web has none, so it is
// measured against the method itself, worked out here a second time and in another way: the
// loop a formula draws, the brightness under it, and that wave's partials by plain sums.
//   stripes   a circle at 220 Hz over a wheel of N stripes: a wave of N turns, so its strongest
//             partial is N × 220 Hz, within 1 cent
//   slope     a circle over an even slope is a sine: how far under it all else is
//   photo     a figure of eight over soft hills, at three sizes of Reach and with Smooth: each
//             partial's level against the sums
//   points    5 to 32 points: one of them alone, against the sums over the loop of its own place on the path
//   level     flat ground, white or black, is silent
//   high      a high note over sharp stripes: what sounds between its partials, in dB under it;
//             also 25 ms after a jump up of five octaves
//   patches   all shipped ones: as loud as with their own waves, or nearly, and what they take
//   switch    changing the mode while it plays makes no click
//   buffers, memory, load, as in native-sound-check.mjs
//   notices   Reach or the pitch a little out
//   node scripts/native-landscape-check.mjs
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { PATCHES, buildEngine, savedPatch, scoreOf, trimOf, work } from './native/engine.mjs';
import { db, rms } from './native/compare.mjs';

const SR = 48000, run = promisify(execFile), tool = buildEngine();
const fails = [], need = (ok, what) => { if (!ok) fails.push(what); };
const each = (x, n = 16) => Array.from({ length: n }, () => x);

// ---------- Pictures ----------
const paint = (name, w, h, light) => {
  const data = new Uint8Array(w * h * 4).fill(255);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) data.fill(Math.round(255 * Math.min(1, Math.max(0, light(x, y)))), (y * w + x) * 4, (y * w + x) * 4 + 3);
  const file = path.join(work, `${name}.rgba`);
  fs.writeFileSync(file, data);
  return { file, w, h, data };
};
const S = 480, middle = S / 2;
const wheel = (n) => paint(`wheel${n}`, S, S, (x, y) => +(Math.cos(n * Math.atan2(y - middle, x - middle)) > 0));
// Under a point's middle it is half light, so that every gate opens.
const slope = paint('slope', S, S, (x) => 0.1 + 0.8 * x / S);
const hills = paint('hills', 320, 180, (x, y) => 0.5 + 0.17 * Math.sin(x / 11 + y / 23) + 0.16 * Math.cos(y / 9 - x / 31) + 0.12 * Math.sin((x + 2 * y) / 17));
const white = paint('white', 320, 180, () => 1), black = paint('black', 320, 180, () => 0);

// ---------- The engine ----------
let files = 0;
/** One side of the engine's sound: the score's lines, over a picture. */
async function play(picture, lines) {
  const n = ++files, score = path.join(work, `${n}.txt`), out = path.join(work, `${n}.f32`);
  fs.writeFileSync(score, lines.join('\n'));
  const told = Object.assign({}, ...(await run(tool, ['sound', score, picture.file, `${picture.w}`, `${picture.h}`, out])).stdout.trim().split('\n').map(JSON.parse));
  const d = fs.readFileSync(out), both = new Float32Array(d.buffer.slice(d.byteOffset, d.byteOffset + d.byteLength));
  fs.rmSync(out);
  return { both, x: both.filter((_, i) => i % 2 === 0), ...told };
}
const first = savedPatch(PATCHES.find(p => p.name === 'First Light'));
const NONE = Object.fromEntries(['character', 'movement', 'diffusion', 'texture'].flatMap(s => [[`${s}Effect`, 'none'], [`${s}Params`, {}]]));
/** One voice at a fixed pitch and place, its filter as open as it goes, nothing after it. */
const plain = (hz) => ({
  ...first, ...NONE, baseFreq: hz, freqRange: 0, pitchMode: 'linear', freqMod: 0, pitchModSemis: 0, isScaleLocked: false, scanSpeed: 0, qMod: 0, cutoffMod: 20000, glide: 0.005,
  loudnessContour: 0, enabledVoices: [true, ...each(false, 15)], voiceMappings: first.voiceMappings.map(m => ({ ...m, pan: 'x', cutoff: 'brightness', amplitude: 'brightness', sustain: 'brightness' })),
  adsr: each({ attack: 0.05, decay: 0.05, sustain: 1, release: 0.1 }), isEvolving: false, triggerThreshold: 0.05, scanCenterX: 0.5, scanCenterY: 0.5, scanScale: 1, scanPointSize: 1,
});
const landscape = (reach, smooth = 0) => ['set soundMode 0 landscape', `set landscapeReach 0 ${reach}`, `set landscapeSmooth 0 ${smooth}`];
const score = (patch, more, seconds = 2) => ['begin', ...scoreOf(patch), 'set volume 0 0.2', ...more, 'fresh', 'play', `run ${SR * seconds}`];

// ---------- What is heard ----------
const SECOND = SR; // the last second of two is looked at: all has settled by then
/** How strong `hz` is in the last second, by a sum under a window that leaves its neighbours out. */
function strength(x, hz, from = x.length - SECOND, length = SECOND) {
  let re = 0, im = 0, sum = 0;
  for (let k = 0; k < length; k++) { const a = 2 * Math.PI * k / length, w = 0.35875 - 0.48829 * Math.cos(a) + 0.14128 * Math.cos(2 * a) - 0.01168 * Math.cos(3 * a), p = 2 * Math.PI * hz * k / SR, v = x[from + k] * w; re += v * Math.cos(p); im += v * Math.sin(p); sum += w; }
  return 2 * Math.hypot(re, im) / sum;
}
/** The exact pitch near `hz`: where it is strongest. */
function pitchNear(x, hz) {
  let low = hz * 2 ** (-10 / 1200), high = hz * 2 ** (10 / 1200);
  for (let k = 0; k < 18; k++) { const a = low + (high - low) / 3, b = high - (high - low) / 3; if (strength(x, a) < strength(x, b)) low = a; else high = b; }
  return (low + high) / 2;
}
const cents = (a, b) => 1200 * Math.log2(a / b);

// ---------- The method, a second time ----------
/** The partials of the wave a closed path makes: `path` is one round of it from 0 to 1, in pixels. */
function partials(picture, path, at, reach, smooth, count) {
  const { w, h, data } = picture, N = 4096, light = (x, y) => data[(Math.min(h - 1, Math.max(0, y)) * w + Math.min(w - 1, Math.max(0, x))) * 4] / 255;
  const soft = (x, y) => { let s = 0; for (const [dy, b] of [[-1, 1], [0, 2], [1, 1]]) for (const [dx, a] of [[-1, 1], [0, 2], [1, 1]]) s += a * b * light(x + dx, y + dy); return s / 16; };
  const wave = Array.from({ length: N }, (_, k) => {
    const [px, py] = path(k / N), x = Math.min(w - 1, Math.max(0, at[0] + reach * (px - at[0]))), y = Math.min(h - 1, Math.max(0, at[1] + reach * (py - at[1])));
    const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0;
    return (1 - fy) * ((1 - fx) * soft(x0, y0) + fx * soft(x0 + 1, y0)) + fy * ((1 - fx) * soft(x0, y0 + 1) + fx * soft(x0 + 1, y0 + 1));
  });
  return Array.from({ length: count }, (_, k) => {
    let re = 0, im = 0;
    wave.forEach((v, j) => { re += v * Math.cos(2 * Math.PI * (k + 1) * j / N); im += v * Math.sin(2 * Math.PI * (k + 1) * j / N); });
    return Math.hypot(re, im) * (smooth ? Math.exp(-(((k + 1) / (256 * 2 ** (-8 * smooth))) ** 2)) : 1);
  });
}
/** What the voice's filter leaves of a pitch: a lowpass with a Q of 0 dB. */
function filtered(hz, cutoff) {
  const w = 2 * Math.PI * cutoff / SR, c = Math.cos(w), alpha = Math.sin(w) / 2, z = 2 * Math.PI * hz / SR;
  const size = (b0, b1, b2) => Math.hypot(b0 + b1 * Math.cos(z) + b2 * Math.cos(2 * z), b1 * Math.sin(z) + b2 * Math.sin(2 * z));
  return size((1 - c) / 2, 1 - c, (1 - c) / 2) / size(1 + alpha, -2 * c, 1 - alpha);
}
/** How far the levels heard are from the ones worked out, in dB under the sound. */
function offBy(x, hz, wanted, cutoff) {
  const heard = wanted.map((_, k) => strength(x, hz * (k + 1))), ideal = wanted.map((v, k) => v * filtered(hz * (k + 1), cutoff));
  const gain = heard.reduce((s, v, k) => s + v * ideal[k], 0) / ideal.reduce((s, v) => s + v * v, 0);
  return 10 * Math.log10(heard.reduce((s, v, k) => s + (v - gain * ideal[k]) ** 2, 0) / heard.reduce((s, v) => s + v * v, 0));
}

const circle = { formulaX: 'w/2 + Math.cos(t) * w * 0.4', formulaY: 'h/2 + Math.sin(t) * h * 0.4' };
const eight = { formulaX: 'w/2 + Math.sin(t) * w * 0.4', formulaY: 'h/2 + Math.sin(t * 2 + 0.6) * h * 0.35' };
const alongEight = (u) => [160 + Math.sin(2 * Math.PI * u) * 128, 90 + Math.sin(4 * Math.PI * u + 0.6) * 63];

// ---------- Stripes ----------
const jobs = [];
for (const n of [3, 5, 8, 16]) jobs.push(async () => {
  const { x } = await play(wheel(n), score({ ...plain(220), ...circle }, landscape(1)));
  const all = Array.from({ length: 60 }, (_, k) => strength(x, 220 * (k + 1))), most = all.indexOf(Math.max(...all)) + 1, heard = pitchNear(x, 220 * n), off = cents(heard, 220 * n);
  // Whatever falls between the wheel's own turns would be another pitch.
  const other = db(Math.max(...all.filter((_, k) => (k + 1) % n))) - db(all[most - 1]);
  console.log(`stripes   ${`${n}`.padStart(2)}: strongest at ${heard.toFixed(2)} Hz, partial ${most}, ${off.toFixed(3)} cents off; the rest of the 220 Hz row ${other.toFixed(0)} dB under it`);
  need(most === n && Math.abs(off) < 1, `${n} stripes: the strongest partial is ${most}, ${off} cents off`);
  need(other < -30, `${n} stripes: something else sounds ${other} dB under them`);
});

// ---------- A slope is a sine ----------
jobs.push(async () => {
  const { x } = await play(slope, score({ ...plain(220), ...circle }, landscape(1))), one = strength(x, 220), rest = Math.hypot(...Array.from({ length: 40 }, (_, k) => strength(x, 220 * (k + 2)))), off = cents(pitchNear(x, 220), 220);
  console.log(`slope     a sine at 220 Hz, ${off.toFixed(3)} cents off, all else ${(db(rest) - db(one)).toFixed(1)} dB under it`);
  need(Math.abs(off) < 1 && db(rest) - db(one) < -50, 'a circle over a slope is no sine');
});

// ---------- Hills ----------
const start = alongEight(0), under = hills.data[(Math.floor(start[1]) * 320 + Math.floor(start[0])) * 4] / 255;
for (const [reach, smooth] of [[1, 0], [0.5, 0], [0.15, 0], [1, 0.6]]) jobs.push(async () => {
  const { x } = await play(hills, score({ ...plain(110), ...eight }, landscape(reach, smooth))), wanted = partials(hills, alongEight, start, reach, smooth, 60), off = offBy(x, 110, wanted, 800 + 20000 * under);
  console.log(`hills     Reach ${reach}, Smooth ${smooth}: sixty partials ${off.toFixed(1)} dB from the sums`);
  need(off < -40, `hills at Reach ${reach}, Smooth ${smooth}: ${off.toFixed(1)} dB from the sums`);
  if (reach !== 0.5) return;
  const other = await play(hills, score({ ...plain(110), ...eight }, landscape(0.52))), high = await play(hills, score({ ...plain(110 * 2 ** (2 / 1200)), ...eight }, landscape(0.5)));
  const wide = offBy(other.x, 110, wanted, 800 + 20000 * under), sharp = cents(pitchNear(high.x, 110), 110);
  console.log(`notices   Reach 0.52 for 0.5: ${wide.toFixed(1)} dB; 2 cents: ${sharp.toFixed(2)}`);
  need(wide > -36, 'would miss another Reach');
  need(Math.abs(sharp - 2) < 0.2, 'would miss 2 cents');
});

// ---------- Any number of points ----------
// Each point's loop is another, by `i`. One point plays; the rest stand in a black corner.
const corner = paint('corner', 320, 180, (x, y) => x < 6 && y < 6 ? 0 : 0.5 + 0.17 * Math.sin(x / 11 + y / 23) + 0.16 * Math.cos(y / 9 - x / 31) + 0.12 * Math.sin((x + 2 * y) / 17));
// `place` as voices.ts has it, of sixteen; over 16 points it is between two of them.
for (const [count, voice, place] of [[4, 2, 8], [5, 3, 11], [11, 6, 9], [16, 9, 9], [24, 9, 6], [32, 9, 4.5], [32, 18, 9], [32, 31, 15.5]]) jobs.push(async () => {
  const path = (u) => [160 + Math.sin(2 * Math.PI * u) * 110, 90 + Math.sin(4 * Math.PI * u + place * 0.35) * 55], own = `Math.abs(i - ${place}) < 0.01`;
  const moving = { formulaX: `${own} ? w/2 + Math.sin(t) * 110 : 0`, formulaY: `${own} ? h/2 + Math.sin(t * 2 + i * 0.35) * 55 : 0` };
  const { x, points } = await play(corner, [...score({ ...plain(110), enabledVoices: each(true), fewVoicesOn: each(true, 15), voiceCount: count, ...moving }, landscape(0.5)), 'points']);
  const on = points.map((p, k) => p.hz > 0 ? k : -1).filter(k => k >= 0), hz = points[voice]?.hz ?? 0, at = path(0), light = corner.data[(Math.floor(at[1]) * 320 + Math.floor(at[0])) * 4] / 255;
  const wanted = partials(corner, path, at, 0.5, 0, Math.min(60, Math.floor(9000 / Math.max(hz, 1))));
  const octaves = count < 16 ? [0.2, -0.35, 0.4, -0.15][voice % 4] : 0; // fewer than 16 have a tone each, on the filter (voices.ts)
  const off = offBy(x, hz, wanted, (800 + 20000 * light) * 2 ** octaves);
  console.log(`points    ${`${voice + 1}`.padStart(2)} of ${`${count}`.padEnd(2)}, at ${hz.toFixed(1)} Hz: ${off.toFixed(1)} dB from the sums`);
  need(points.length === count && `${on}` === `${voice}`, `${count} points: ${points.length} are shown and ${on} sound, not ${voice}`);
  need(off < -30, `point ${voice + 1} of ${count}: ${off.toFixed(1)} dB from the sums`);
});

// ---------- Level ground ----------
jobs.push(async () => {
  const [w, b] = await Promise.all([white, black].map(p => play(p, score({ ...first, ...NONE, masterReverbSend: 0 }, landscape(0.5)))));
  console.log(`level     white ${db(rms(w.x)).toFixed(0)} dB, black ${db(rms(b.x)).toFixed(0)} dB`);
  need(db(rms(w.x)) < -90 && db(rms(b.x)) < -90, 'level ground sounds');
});

// ---------- High notes ----------
/** What isn't one of the note's partials, over 60 Hz apart from them, in dB under the note. */
function between(x, hz, from, length) {
  let own = 0, other = 0;
  for (let k = 1; k * hz < SR / 2; k++) own += strength(x, k * hz, from, length) ** 2;
  // A step over the width of the window: nothing can hide between two looks.
  for (let f = 100; f < SR / 2; f += SR / length * 2) if (Math.abs(f / hz - Math.round(f / hz)) * hz > SR / length * 5 || f < hz / 2) other = Math.max(other, strength(x, f, from, length));
  return db(other) - db(Math.sqrt(own));
}
jobs.push(async () => {
  const picture = wheel(8), high = await play(picture, score({ ...plain(3511), ...circle }, landscape(1), 1)), clean = between(high.x, 3511, SR / 2, 4096);
  const low = scoreOf(plain(110)), jump = await play(picture, ['begin', ...low, ...scoreOf(circle), 'set volume 0 0.2', ...landscape(1), 'fresh', 'play', `run ${SR}`, 'begin', 'set baseFreq 0 3511', 'end', `run ${SR / 2}`]);
  // The pitch glides for 25 ms (five times its 5 ms), and then the window begins.
  const after = between(jump.x, 3511, SR + 0.035 * SR, 4096);
  console.log(`high      at 3511 Hz the loudest that is none of its partials is ${clean.toFixed(0)} dB under it, ${after.toFixed(0)} just after a jump from 110`);
  need(clean < -60 && after < -50, 'a high note has tones that are none of its own');
});

// ---------- A change of mode ----------
jobs.push(async () => {
  const patch = { ...first, ...NONE }, to = async (lines) => (await play(hills, ['begin', ...scoreOf(patch), 'set volume 0 0.3', 'fresh', 'play', `run ${SR}`, ...lines, `run ${SR}`])).x;
  const steep = (x, from, n) => { let m = 0; for (let k = from + 2; k < from + n; k++) m = Math.max(m, Math.abs(x[k] - 2 * x[k - 1] + x[k - 2])); return m; };
  const x = await to(landscape(0.35)), back = (await play(hills, ['begin', ...scoreOf(patch), 'set volume 0 0.3', ...landscape(0.35), 'fresh', 'play', `run ${SR}`, 'set soundMode 0 points', `run ${SR}`])).x;
  // A click bends the wave more sharply than either sound does.
  const jump = Math.max(...[x, back].map(s => db(steep(s, SR - 64, 2400)) - db(Math.max(steep(s, SR / 2, SR / 2 - 100), steep(s, SR + SR / 2, SR / 2)))));
  console.log(`switch    the sharpest bend while the mode changes is ${jump.toFixed(1)} dB over the sharpest before or after`);
  need(jump < 3, 'changing the mode clicks');
});

// ---------- Every patch ----------
const quiet = [], apartBy = [];
for (const p of PATCHES) jobs.push(async () => {
  const lines = (more) => score(savedPatch(p), [`set scannerTrim 0 ${trimOf(p.name)}`, ...more], 3);
  const own = await play(hills, lines([])), land = await play(hills, lines(landscape(0.35, 0.25))), level = db(rms(land.both)) - db(rms(own.both));
  apartBy.push(level);
  if (level < -15) quiet.push(`${p.name} ${level.toFixed(0)}`);
  need(land.both.every(Number.isFinite), `${p.name}: not a number`);
  need(land.memory === 0, `${p.name}: took or gave back memory ${land.memory} times while playing`);
  need(db(rms(land.both)) > -60, `${p.name} is silent in landscape mode`);
});
// Without effects, which are native-effects-check's: some of theirs differ by -90 dB at 471.
jobs.push(async () => {
  const lines = score({ ...savedPatch(PATCHES.find(p => p.name === 'Emerald Forest')), ...NONE }, landscape(0.35, 0.25), 3), whole = await play(hills, lines);
  for (const block of [64, 471, 4096]) {
    const other = await play(hills, [`block ${block}`, ...lines]), d = other.both.reduce((m, v, i) => Math.max(m, Math.abs(v - whole.both[i])), 0);
    console.log(`buffers   of ${block}: differ by ${d}`);
    need(d === 0, `buffers of ${block} change the sound by ${d}`);
  }
});

const lanes = Math.min(4, os.availableParallelism());
await Promise.all(Array.from({ length: lanes }, async () => { while (jobs.length) await jobs.shift()(); }));
apartBy.sort((a, b) => a - b);
console.log(`patches   ${apartBy.length} in landscape mode: ${apartBy[0].toFixed(1)} to ${apartBy.at(-1).toFixed(1)} dB from their own level, ${apartBy[apartBy.length >> 1].toFixed(1)} in the middle${quiet.length ? `; quiet: ${quiet.join(', ')}` : ''}`);
// Alone, or the other lanes are measured too; the best of three.
let load = 0;
for (const name of ['Deep to Bright', 'Cloud Nine', 'Deep Sea Echo']) {
  const lines = score(savedPatch(PATCHES.find(p => p.name === name)), landscape(0.35, 0.25), 3), took = [];
  for (let k = 0; k < 3; k++) took.push((await play(hills, lines)).load);
  load = Math.max(load, Math.min(...took));
}
need(load < 0.25, 'landscape mode is too slow for a phone');
console.log(`The engine takes at most ${(100 * load).toFixed(1)} % of the time there is, on this machine`);
need(apartBy.length === PATCHES.length, 'a patch was left out');
if (fails.length) { console.error(`\nFAIL\n- ${fails.join('\n- ')}`); process.exit(1); }
console.log('\nOK: the picture is the wave');
