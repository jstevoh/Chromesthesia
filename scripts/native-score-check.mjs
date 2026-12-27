// Score mode in the native engine (PLAN.md 14j, roadmap 2.09). The web has no such mode, so it is
// measured against what the method promises, through the whole engine:
//   pitch     one white row plays one sine, at that row's pitch within a cent; how far under it all else is
//   start     the first notes are at their pitch at once: in a new engine, as an export and the first Play
//             have it, and when the pitches were changed while it was stopped
//   scale     kept to a scale, every row plays a note of it and no two sines share one
//   dark      a black picture is under -90 dBFS
//   light     a brighter row is louder, and an even grey all but goes away with Detail
//   time      dots at known places across are heard when the playhead is there: right, left,
//             there and back, and on the beat
//   sides     the sound goes from the left speaker to the right with the playhead
//   screen    the playhead and the notes shown are where the sound is
//   level     the demo pictures as a score, against the shipped patches over the same pictures; the app's score patches
//   clicks    nothing jumps as the mode, the rows, the scale and the pitches change
//   buffers   asked for 1 to 4096 samples at a time: the same samples
//   memory    none taken or given back while it plays; load: the share of the time it takes
//   points    a patch without a sound mode, and one after a visit to Score, plays its points as before
//   notices   a pitch 2 cents out, a sweep 2 % slow
//   node scripts/native-score-check.mjs
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import { chromium, root } from './patch-app.mjs';
import { PATCHES, buildEngine, savedPatch, scoreOf, trimOf, work } from './native/engine.mjs';
import { apart, db, rms } from './native/compare.mjs';

const SR = 48000, run = promisify(execFile), fails = [], need = (ok, what) => { if (!ok) fails.push(what); };
const tool = buildEngine();
let files = 0;
const file = (data) => { const to = path.join(work, `${++files}`); if (data) fs.writeFileSync(to, data); return to; };

/** A picture from a brightness, 0 to 1, for each place in it. */
const draw = (w, h, at) => {
  const rgba = Buffer.alloc(w * h * 4, 255);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) rgba.fill(Math.round(255 * at(x, y)), (y * w + x) * 4, (y * w + x) * 4 + 3);
  return { w, h, rgba };
};
const black = draw(320, 180, () => 0), white = draw(320, 180, () => 1);
const BARE = { soundMode: 'score', autoLevel: true, loudnessContour: 0, isScaleLocked: false, triggerThreshold: 0.1, volume: 0.25, scoreRows: 128, scoreLow: 110, scoreOctaves: 5,
  scoreTime: 4, scoreSynced: false, scoreDirection: 'right', scoreDetail: 0, scoreFade: 0.02, scoreWidth: 0 };
const set = (more) => Object.entries(more).map(([k, v]) => `set ${k} 0 ${typeof v === 'boolean' ? +v : v}`);
/** The engine's sound of a score's lines over a picture: { left, right, load, worst, memory, told }. */
async function play({ w, h, rgba }, lines, block = 512) {
  const to = file(), { stdout } = await run(tool, ['sound', file([`block ${block}`, ...lines].join('\n')), file(rgba), `${w}`, `${h}`, to], { maxBuffer: 1e8 });
  const d = fs.readFileSync(to), both = new Float32Array(d.buffer.slice(d.byteOffset, d.byteOffset + d.byteLength)), n = both.length / 2;
  fs.rmSync(to);
  const told = stdout.trim().split('\n').map(l => JSON.parse(l));
  return { both, left: Float32Array.from({ length: n }, (_, i) => both[2 * i]), right: Float32Array.from({ length: n }, (_, i) => both[2 * i + 1]), ...told.pop(), told };
}
const bare = (picture, more = {}, seconds = 2, block) => play(picture, [...set({ ...BARE, ...more }), 'play', `run ${seconds * SR}`], block);

/** The spectrum of N samples from `at`, Hann: re and im of each bin. */
function spectrum(x, at, N = 32768) {
  const re = new Float64Array(N), im = new Float64Array(N);
  for (let i = 0; i < N; i++) { let j = 0; for (let b = 1, r = N >> 1; b < N; b <<= 1, r >>= 1) if (i & b) j |= r; re[j] = (x[at + i] ?? 0) * (0.5 - 0.5 * Math.cos(2 * Math.PI * i / N)); }
  for (let len = 2; len <= N; len <<= 1) for (let k = 0; k < len / 2; k++) {
    const c = Math.cos(2 * Math.PI * k / len), s = -Math.sin(2 * Math.PI * k / len);
    for (let i = k; i < N; i += len) { const j = i + len / 2, r = re[j] * c - im[j] * s, m = re[j] * s + im[j] * c; re[j] = re[i] - r; im[j] = im[i] - m; re[i] += r; im[i] += m; }
  }
  return { re, im, size: (k) => Math.hypot(re[k], im[k]) };
}
/** The strongest sines in a steady sound: their pitches, by how far each one's phase moves in 1024 samples. */
function sines(x, at, under = 40, N = 32768) {
  const HOP = 1024, a = spectrum(x, at, N), b = spectrum(x, at + HOP, N), found = [];
  let most = 0;
  for (let k = 3; k < N / 2 - 3; k++) most = Math.max(most, a.size(k));
  for (let k = 3; k < N / 2 - 3; k++) {
    const s = a.size(k);
    if (s < most * 10 ** (-under / 20) || s < a.size(k - 1) || s <= a.size(k + 1)) continue;
    const turned = (Math.atan2(b.im[k], b.re[k]) - Math.atan2(a.im[k], a.re[k])) / (2 * Math.PI), due = k * HOP / N;
    found.push({ hz: (due + (turned - due) - Math.round(turned - due)) * SR / HOP, level: s / most, k });
  }
  return { found, rest: (k0, wide = 40) => { let s = 0; for (let k = 3; k < N / 2 - 3; k++) if (Math.abs(k - k0) > wide) s = Math.max(s, a.size(k)); return db(s / most); } };
}
const cents = (a, b) => 1200 * Math.log2(a / b);
const level = (x, from = 0, to = x.length / SR) => db(rms(x.subarray(Math.round(from * SR), Math.round(to * SR))));

// ---------- Pitch ----------
const rowHz = (row, rows, low = BARE.scoreLow, octaves = BARE.scoreOctaves) => low * 2 ** (octaves * (rows - 1 - row) / (rows - 1));
let worst = 0, dirt = -Infinity, heardRow;
await Promise.all([64, 128, 256].flatMap(rows => [0, 1, Math.round(rows * 0.37), rows - 2, rows - 1].map(async (row) => {
  const { left } = await bare(draw(64, rows, (_, y) => +(y === row)), { scoreRows: rows }), { found, rest } = sines(left, 24000, 50);
  const off = cents(found[0].hz, rowHz(row, rows));
  need(found.length === 1, `row ${row} of ${rows} plays ${found.length} sines`);
  worst = Math.max(worst, Math.abs(off)); dirt = Math.max(dirt, rest(found[0].k));
  if (rows === 128 && row === 47) heardRow = found[0].hz;
})));
console.log(`pitch       15 rows of 64, 128 and 256: at most ${worst.toFixed(4)} cents out; all else ${dirt.toFixed(1)} dB under`);
need(worst < 1, `a row is ${worst.toFixed(2)} cents out`);
need(dirt < -70, `a single row brings ${dirt.toFixed(1)} dB of something else`);
need(Math.abs(cents(heardRow, rowHz(47, 128) * 2 ** (2 / 1200))) > 1, 'a pitch 2 cents out is not noticed');

// ---------- Start ----------
/** The pitch from one moment to another, by the times the sound comes up through zero: 0 if it does so less than twice. */
const pitch = (x, from, to) => {
  const ups = [];
  for (let i = Math.round(from * SR) + 1; i < to * SR; i++) if (x[i - 1] < 0 && x[i] >= 0) ups.push(i - x[i] / (x[i] - x[i - 1]));
  return ups.length < 2 ? 0 : (ups.length - 1) * SR / (ups.at(-1) - ups[0]);
};
{
  const row = 87, line = draw(64, 128, (_, y) => +(y === row)), length = 0.4, spans = [[0.01, 0.04], [0.08, 0.11], [0.27, 0.3]];
  const low = rowHz(row, 128), high = rowHz(row, 128, 220), end = `run ${length * SR}`;
  const [first, again] = await Promise.all([
    play(line, [...set(BARE), 'play', end]), // its first samples of all
    play(line, [...set(BARE), 'play', `run ${SR}`, 'stop', `run ${2 * SR}`, ...set({ scoreLow: 220 }), 'play', end]), // the app rests its speakers after 2 s
  ]);
  const heard = [[first.left, low], [again.left.subarray(-length * SR), high]].map(([x, due]) => ({ due, got: spans.map(([a, b]) => pitch(x, a, b)) }));
  console.log(`start       ${heard.map(({ due, got }, i) => `${i ? 'an octave up while stopped' : 'a new engine'}, a row of ${due.toFixed(1)} Hz: ${got.map(v => v.toFixed(1)).join(', ')} Hz`).join('; ')}, after 10, 80 and 270 ms`);
  for (const { due, got } of heard) need(got.every(v => Math.abs(cents(v, due)) < 5), `the first note of ${due.toFixed(1)} Hz starts at ${got[0].toFixed(1)} Hz`);
}

// ---------- Scale ----------
const SCALE = [0, 3, 5, 7, 10], ROOT = 2; // D minor pentatonic
{
  const name = 'Pentatonic Minor', { left } = await bare(white, { isScaleLocked: true, scaleName: name, rootNoteIndex: ROOT, scoreLow: 220, scoreOctaves: 3 }), { found } = sines(left, 24000, 30);
  const midi = found.map(f => 69 + 12 * Math.log2(f.hz / 440)), off = Math.max(...midi.map(m => Math.abs(m - Math.round(m)) * 100));
  const right = midi.every(m => SCALE.includes((Math.round(m) - ROOT + 120) % 12)), due = Array.from({ length: 37 }, (_, i) => 57 + i).filter(m => SCALE.includes((m - ROOT + 120) % 12)).length;
  console.log(`scale       a white picture over 3 octaves of D minor pentatonic: ${found.length} of ${due} notes, at most ${off.toFixed(3)} cents out`);
  need(right && off < 1, 'a row plays a note that is not in the scale');
  need(found.length === due, `${found.length} notes of ${due} are heard`);
  const one = await bare(draw(64, 128, (_, y) => +(y === 40)), { isScaleLocked: true, scaleName: name, rootNoteIndex: ROOT });
  need(sines(one.left, 24000, 50).found.length === 1, 'one row plays more than one note of a scale');
}

// ---------- Dark and light ----------
const dark = await bare(black), silence = level(dark.left);
console.log(`dark        a black picture: ${silence.toFixed(0)} dBFS`);
need(silence < -90, `a black picture is heard at ${silence.toFixed(1)} dBFS`);
{
  const greys = await Promise.all([0.05, 0.25, 0.5, 0.75, 1].map(v => bare(draw(64, 128, (_, y) => (y === 40) * v)).then(r => level(r.left, 0.5))));
  const flat = draw(320, 180, () => 0.6), [wall, thinned, line] = await Promise.all([[flat, 0], [flat, 1], [draw(320, 180, (_, y) => (y === 90 ? 1 : 0.4)), 1]].map(([p, d]) => bare(p, { scoreDetail: d }).then(r => level(r.left, 0.5))));
  console.log(`light       a row of 5, 25, 50, 75, 100 %: ${greys.map(v => v.toFixed(1)).join(', ')} dBFS. Even grey ${wall.toFixed(1)}, with Detail ${thinned.toFixed(1)}, a line on it ${line.toFixed(1)}`);
  need(greys[0] < -90 && greys.slice(1).every((v, i) => v > greys[i] + 2), 'a brighter row is not louder');
  need(thinned < -90 && line > wall - 20, 'Detail does not leave the lines and take the even parts');
}

// ---------- Time, sides and the screen ----------
/** When the sound comes, in seconds: where a 5 ms level first passes half its most, after having been under it. */
const onsets = (x) => {
  const n = SR / 200, env = Array.from({ length: Math.floor(x.length / n) }, (_, i) => rms(x.subarray(i * n, (i + 1) * n))), half = Math.max(...env) / 2;
  return env.flatMap((v, i) => (v >= half && (env[i - 1] ?? 0) < half ? [i / 200] : []));
};
const dots = draw(400, 128, (x, y) => +(y === 64 && ((x >= 100 && x < 108) || (x >= 300 && x < 308)))); // at 0.25 and 0.75
const times = async (more, seconds = 8.4) => onsets((await bare(dots, { scoreFade: 0.005, ...more }, seconds)).left);
const late = (got, due) => (got.length === due.length ? Math.max(...got.map((t, i) => Math.abs(t - due[i]))) : Infinity);
{
  const EDGE = 0.03, runs = { // the right edge of a dot comes first on the way back
    right: [{}, [1, 3, 5, 7]], left: [{ scoreDirection: 'left' }, [0.92, 2.92, 4.92, 6.92]], both: [{ scoreDirection: 'both' }, [1, 3, 4.92, 6.92]],
    beat: [{ scoreSynced: true, bpm: 90, scoreTime: 5 }, [0, 1].flatMap(n => [0.25, 0.75].map(at => (n + at) * 8 * 60 / 90))], // 7.5 beats asked for, 8 taken
  };
  const out = await Promise.all(Object.entries(runs).map(async ([name, [more, due]]) => [name, late(await times(more, name === 'beat' ? 10.6 : 8.4), due), due]));
  console.log(`time        ${out.map(([name, by]) => `${name} within ${(by * 1000).toFixed(0)} ms`).join(', ')}`);
  for (const [name, by] of out) need(by < EDGE, `${name}: a dot is heard ${(by * 1000).toFixed(0)} ms off`);
  need(late(await times({ scoreTime: 4.08 }), runs.right[1]) > EDGE, 'a sweep 2 % slow is not noticed');
}
{
  const r = await bare(white, { scoreWidth: 1 }, 4), lean = [0.4, 2, 3.6].map(t => level(r.right, t - 0.1, t + 0.1) - level(r.left, t - 0.1, t + 0.1));
  console.log(`sides       right over left at a tenth, half and nine tenths of the way: ${lean.map(v => v.toFixed(1)).join(', ')} dB`);
  need(lean[0] < -6 && Math.abs(lean[1]) < 0.7 && lean[2] > 6, 'the sound does not go across with the playhead');
}
{
  const { told } = await play(draw(64, 128, (_, y) => +(y === 30 || y === 90)), [...set(BARE), 'play', `run ${SR}`, 'points', 'stop', `run ${SR}`, 'points']);
  const [now, after] = told, ys = now.points.filter(p => p.hz > 0).sort((a, b) => a.y - b.y);
  console.log(`screen      the playhead at ${now.playhead.toFixed(3)} after a quarter of a sweep, notes at ${ys.map(p => `${p.y.toFixed(3)} (${p.hz.toFixed(1)} Hz)`).join(' and ')}`);
  need(Math.abs(now.playhead - 0.25) < 0.005, 'the playhead shown is not where it plays');
  need(ys.length === 2 && [30, 90].every((row, i) => Math.abs(ys[i].y - (row + 0.5) / 128) < 1e-4 && Math.abs(cents(ys[i].hz, rowHz(row, 128))) < 0.1), 'the notes shown are not the ones that sound');
  need(after.playhead < 0 && !after.points.some(p => p.hz > 0), 'after Stop the screen still shows the score');
}

// ---------- Level ----------
const b = await chromium.launch(), pg = await b.newPage(), folder = path.join(root, 'native/apple/App/Pictures');
const demos = await Promise.all(fs.readdirSync(folder).filter(f => f.endsWith('-wide.jpg')).map(async f => ({ name: f, w: 320, h: 180, rgba: Buffer.from(await pg.evaluate(async (src) => {
  const image = new Image(); image.src = src; await image.decode();
  const c = new OffscreenCanvas(320, 180).getContext('2d'); c.drawImage(image, 0, 0, 320, 180);
  return btoa(Array.from(c.getImageData(0, 0, 320, 180).data, v => String.fromCharCode(v)).join(''));
}, `data:image/jpeg;base64,${fs.readFileSync(path.join(folder, f)).toString('base64')}`), 'base64') })));
await b.close();
/** Loudness as K-weighting has it (ITU-R BS.1770), with its gates left out: LUFS of a sound that goes on. */
const loudness = ({ left, right }) => {
  const stage = (x, [b0, b1, b2, a1, a2]) => { let x1 = 0, x2 = 0, y1 = 0, y2 = 0; return x.map(v => { const y = b0 * v + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2; x2 = x1; x1 = v; y2 = y1; y1 = y; return y; }); };
  const power = (x) => rms(stage(stage(x, [1.53512485958697, -2.69169618940638, 1.19839281085285, -1.69065929318241, 0.73248077421585]), [1, -2, 1, -1.99004745483398, 0.99007225036621])) ** 2;
  return -0.691 + 10 * Math.log10(power(left) + power(right) + 1e-12);
};
const usual = { volume: 0.5, soundMode: 'score' }, mean = (all) => all.reduce((s, v) => s + v, 0) / all.length;
{
  const some = PATCHES.filter((_, i) => i % 5 === 0);
  const [scores, patches] = await Promise.all([
    Promise.all(demos.map(p => play(p, [...set(usual), 'play', `run ${8 * SR}`]).then(loudness))),
    Promise.all(demos.map(p => Promise.all(some.map(o => play(p, ['begin', ...scoreOf(savedPatch(o)), `set scannerTrim 0 ${trimOf(o.name)}`, 'set volume 0 0.5', 'fresh', 'play', `run ${4 * SR}`]).then(loudness))).then(mean))),
  ]);
  console.log(`level       ${demos.map((p, i) => `${p.name.replace('-wide.jpg', '')} ${scores[i].toFixed(1)}`).join(', ')} LUFS; ${some.length} patches over them ${mean(patches).toFixed(1)}`);
  const own = JSON.parse(fs.readFileSync(path.join(root, 'native/apple/ChromaKit/Sources/ChromaKit/Resources/app-patches.json'))).filter(p => p.data.soundMode === 'score' && !p.showpiece);
  const loud = await Promise.all(own.map(o => Promise.all(demos.map(p => play(p, ['begin', ...scoreOf(o.data), `set scannerTrim 0 ${o.trim}`, 'set volume 0 0.5', 'fresh', 'play', `run ${8 * SR}`]).then(loudness))).then(mean)));
  console.log(`            ${own.map((o, i) => `${o.name} ${loud[i].toFixed(1)}`).join(', ')} LUFS`);
  need(own.length >= 4 && loud.every(v => Math.abs(v + 22) < 2), 'a score patch is not at the level of the others, -22 LUFS');
  need(Math.abs(mean(scores) - mean(patches)) < 2, `score mode is ${(mean(scores) - mean(patches)).toFixed(1)} LU from the patches`);
  need(Math.max(...scores) - Math.min(...scores) < 9, 'one demo picture is far louder than another');
}

// ---------- Changes while it plays ----------
/** The most that is heard of the highest pitches in any 5 ms, where a score of up to 3.5 kHz has nothing: a click has all pitches. */
const click = (x) => {
  let y = x, most = 0;
  for (let k = 0; k < 4; k++) { let was = 0; y = y.map(v => { const out = (v - was) / 2; was = v; return out; }); }
  for (let i = 0; i + 240 <= y.length; i += 240) most = Math.max(most, rms(y.subarray(i, i + 240)));
  return db(most);
};
{
  const part = `run ${SR / 2}`, change = (more) => [...set(more), part], score = { ...BARE, volume: 0.5 };
  const lines = [...set(score), 'play', part, part], steady = (await play(demos[0], lines)).left, quiet = click(steady), cut = click(steady.map((v, i) => (i < SR / 2 ? v : v * 0.7)));
  const changes = { rows: { scoreRows: 256 }, scale: { isScaleLocked: true }, low: { scoreLow: 180 }, octaves: { scoreOctaves: 4 }, detail: { scoreDetail: 1 }, time: { scoreTime: 1 }, direction: { scoreDirection: 'left' }, 'points and back': null };
  const out = await Promise.all(Object.entries(changes).map(async ([name, more]) => [name, click((await play(demos[0], [...set(score), 'play', part, ...(more ? change(more) : [...set({ soundMode: 'points' }), part, ...change({ soundMode: 'score' })])])).left)]));
  console.log(`clicks      steady ${quiet.toFixed(0)} dB, a level that jumps by 3 dB ${cut.toFixed(0)}; ${out.map(([n, v]) => `${n} ${v.toFixed(0)}`).join(', ')}`);
  for (const [name, v] of out) need(v < -90, `${name}: a click of ${v.toFixed(0)} dB`);
  need(cut > -80, `a jump in the level is hard to notice: ${cut.toFixed(0)} dB`);
}

// ---------- Buffers, memory, load ----------
{
  const all = [...set({ ...usual, scoreRows: 256, scoreTime: 1, scoreWidth: 1 }), 'play', `run ${SR}`, ...set({ scoreLow: 200, isScaleLocked: true }), `run ${SR / 2}`, 'stop', `run ${SR / 2}`];
  const [base, ...others] = await Promise.all([512, 1, 64, 471, 4096].map(n => play(demos[0], all, n)));
  // A setting is heard from the next 128 samples on, so changes fall together only at whole buffers.
  const same = others.map(o => { const n = SR; return base.both.subarray(0, 2 * n).every((v, i) => v === o.both[i]); });
  // One after the other, so that they do not take each other's time.
  const long = ['play', `run ${10 * SR}`], heavy = await play(white, [...set({ ...usual, scoreRows: 256, scoreDetail: 0 }), ...long], 128), points = await play(white, long, 128);
  console.log(`buffers     ${same.every(Boolean) ? 'the same samples' : 'differ'}; memory ${base.memory + heavy.memory}; with 256 sines the engine takes ${(heavy.load * 100).toFixed(2)} % of the time, with 16 points ${(points.load * 100).toFixed(2)} %`);
  need(same.every(Boolean), 'the size of the buffers changes the sound');
  need(base.memory + heavy.memory === 0, 'memory is taken or given back while it plays');
  need(heavy.load < 0.2 && heavy.load < 2 * points.load, `256 sines take ${(heavy.load * 100).toFixed(1)} % of the time`);
}

// ---------- The points ----------
{
  // Without its effects: a reverb still holds the score a while after.
  const plain = Object.fromEntries(['character', 'movement', 'diffusion', 'texture'].map(k => [`${k}Effect`, 'none']));
  const patch = ['begin', ...scoreOf({ ...savedPatch(PATCHES[0]), ...plain }), 'fresh'], sound = (lines) => play(demos[0], lines);
  const visit = (there, back) => sound([...patch, there, 'play', `run ${SR}`, back, `run ${3 * SR}`]);
  const [without, points, visited, quiet] = await Promise.all([
    sound([...patch, 'play', `run ${3 * SR}`]), sound([...patch, 'set soundMode 0 points', ...set({ scoreLow: 300, scoreRows: 64 }), 'play', `run ${3 * SR}`]),
    visit('set soundMode 0 score', 'set soundMode 0 points'), visit('set isSynthMatrixEnabled 0 0', 'set isSynthMatrixEnabled 0 1'),
  ]);
  const later = (r) => r.both.subarray(2 * 2 * SR), off = apart(later(visited), later(quiet));
  console.log(`points      ${points.both.every((v, i) => v === without.both[i]) ? 'a patch with no mode and one that says points: the same samples' : 'a patch with no mode sounds different'}; after a visit to Score ${off.toFixed(0)} dB from points that were off as long`);
  need(points.both.every((v, i) => v === without.both[i]), 'Score mode\'s numbers change the sound of the points');
  need(off < -40, 'the points do not come back after Score mode');
}

if (fails.length) { console.error(`\nFAIL\n- ${fails.join('\n- ')}`); process.exit(1); }
console.log('\nOK: the rows play as the method says');
