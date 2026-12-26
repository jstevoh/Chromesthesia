// The app's showpieces (roadmap 2.87): the patches a new listener is given first, each with a drone, a beat or a way of
// playing of its own. Each one plays over all five of the app's pictures, through the app's own engine, 9 s of it:
//   level       as loud as the others whatever the picture, and never up against the limiter
//   phone       still there on a phone's speaker, which has next to nothing under 300 Hz: the first drums and basses
//               were 10 dB quieter there than on headphones, and one piece was all but gone
//   parts       its points, its drone and its beat each reach the ear: one that is 20 dB under the rest is work for nothing
//   picture     another picture is another sound, however loud the beat is
//   apart       no two of them, and none of them and a patch the website has, are alike in colour and in rhythm
//   end         Stop ends it, echoes and all
//   cost        what the slowest takes of the time it has, and no memory asked for while it plays
//   node scripts/native-showpieces-check.mjs            all of them, about 80 s
//   node scripts/native-showpieces-check.mjs Moonwalker  only these, while one is being written
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import { chromium, root } from './patch-app.mjs';
import { apart, db, rms, spectra } from './native/compare.mjs';
import { PATCHES, buildEngine, savedPatch, scoreOf, trimOf, work } from './native/engine.mjs';

const SR = 48000, SECONDS = 9, fails = [], need = (ok, what) => { if (!ok) fails.push(what); }, mean = (all) => all.reduce((s, v) => s + v, 0) / all.length;
const showpieces = JSON.parse(fs.readFileSync(path.join(root, 'native/apple/ChromaKit/Sources/ChromaKit/Resources/app-patches.json'))).filter(p => p.showpiece && (process.argv.length < 3 || process.argv.includes(p.name)));
need(showpieces.length >= (process.argv.length < 3 ? 10 : 1), `only ${showpieces.length} showpieces`);
const tool = buildEngine();

const b = await chromium.launch(), page = await b.newPage(), folder = path.join(root, 'native/apple/App/Pictures');
const pictures = await Promise.all(fs.readdirSync(folder).filter(f => f.endsWith('-wide.jpg')).map(async (f) => {
  const rgba = await page.evaluate(async (src) => {
    const image = new Image(); image.src = src; await image.decode();
    const c = new OffscreenCanvas(320, 180).getContext('2d'); c.drawImage(image, 0, 0, 320, 180);
    return btoa(Array.from(c.getImageData(0, 0, 320, 180).data, v => String.fromCharCode(v)).join(''));
  }, `data:image/jpeg;base64,${fs.readFileSync(path.join(folder, f)).toString('base64')}`);
  const file = path.join(work, `${f}.rgba`), film = path.join(work, `${f}.film`), at = Buffer.from(rgba, 'base64');
  fs.writeFileSync(file, at);
  // The picture sliding by, there and back: what plays on motion has nothing to play on a still one.
  const row = 320 * 4, frames = Array.from({ length: 15 * (SECONDS + 1) }, (_, n) => {
    const by = Math.round(60 * (1 + Math.sin(n / 9))) * 4, out = Buffer.alloc(at.length);
    for (let y = 0; y < 180; y++) { at.copy(out, y * row, y * row + by, (y + 1) * row); at.copy(out, (y + 1) * row - by, y * row, y * row + by); }
    return out;
  });
  fs.writeFileSync(film, Buffer.concat(frames));
  return { name: f.replace('-wide.jpg', ''), file, film };
}));
await b.close();

// Four at a time, as many as the machine has cores.
let runs = 0, going = 0; const waiting = [];
async function play(picture, data, trim, more = [`run ${SECONDS * SR}`]) {
  if (going >= 4) await new Promise(go => waiting.push(go)); else going++;
  const name = path.join(work, `run${runs++}`);
  try {
    fs.writeFileSync(`${name}.txt`, ['begin', ...scoreOf(data), `set scannerTrim 0 ${trim}`, 'set droneTrim 0 0', 'fresh', 'wait 300', ...(data.playOnMotion ? [`film ${picture.film} 15`] : []), 'play', ...more].join('\n'));
    const { stdout } = await promisify(execFile)(tool, ['sound', `${name}.txt`, picture.file, '320', '180', `${name}.f32`]), cost = Object.assign({}, ...stdout.trim().split('\n').map(JSON.parse));
    const file = fs.readFileSync(`${name}.f32`), sound = new Float32Array(file.buffer, file.byteOffset, file.length / 4);
    fs.rmSync(`${name}.f32`);
    return { sound: sound.slice(), cost };
  } finally { const next = waiting.shift(); if (next) next(); else going--; }
}

const filtered = (x, [b0, b1, b2, a1, a2]) => { let x1 = 0, x2 = 0, y1 = 0, y2 = 0; return x.map(v => { const y = b0 * v + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2; x2 = x1; x1 = v; y2 = y1; y1 = y; return y; }); };
const side = (x, k) => Float64Array.from({ length: x.length / 2 }, (_, i) => x[2 * i + k]);
/** Second order, all above `hz` left as it is. */
const highpass = (hz) => { const w = 2 * Math.PI * hz / SR, a = Math.sin(w) / Math.SQRT2, c = Math.cos(w), n = 1 + a; return [(1 + c) / 2 / n, -(1 + c) / n, (1 + c) / 2 / n, -2 * c / n, (1 - a) / n]; };
/** Loudness as K-weighting has it (ITU-R BS.1770), with its gates left out: LUFS of a sound that goes on. */
function loudness(x, phone = false) {
  const power = [0, 1].reduce((sum, k) => {
    const y = phone ? filtered(side(x, k), highpass(300)) : side(x, k);
    return sum + rms(filtered(filtered(y, [1.53512485958697, -2.69169618940638, 1.19839281085285, -1.69065929318241, 0.73248077421585]), [1, -2, 1, -1.99004745483398, 0.99007225036621])) ** 2;
  }, 0);
  return -0.691 + 10 * Math.log10(power + 1e-12);
}
/** What a sound is like: how much of it there is in each third of an octave from 60 Hz, in dB against its own level, and how
 *  strongly that comes and goes in the same places, which is its rhythm. */
function likeness(x) {
  const all = spectra(x), W = 1025, frames = all.length / W, BANDS = 24, colour = new Float64Array(BANDS), was = new Float64Array(BANDS), moves = new Float64Array(BANDS);
  for (let f = 0; f < frames; f++) {
    const now = new Float64Array(BANDS);
    for (let k = 3; k < W; k++) { const band = Math.floor(3 * Math.log2(k * SR / 2048 / 60)); if (band >= 0 && band < BANDS) now[band] += all[f * W + k] ** 2; }
    for (let n = 0; n < BANDS; n++) { colour[n] += now[n] / frames; const l = 10 * Math.log10(now[n] + 1e-3); if (f) moves[n] += Math.abs(l - was[n]) / frames; was[n] = l; }
  }
  const total = 10 * Math.log10(colour.reduce((s, v) => s + v, 0));
  return [...[...colour].map(v => Math.max(-50, 10 * Math.log10(v + 1e-9) - total)), ...[...moves].map(v => 4 * v)]; // a dB from one 21 ms to the next is much
}
const distance = (a, b) => Math.sqrt(mean(a.map((v, i) => (v - b[i]) ** 2)));

const whole = await Promise.all(showpieces.map(p => Promise.all(pictures.map(async (picture) => {
  const { sound, cost } = await play(picture, p.data, p.trim);
  let peak = 0; for (const v of sound) peak = Math.max(peak, Math.abs(v));
  return { sound: picture === pictures[0] || picture === pictures[1] ? sound : null, cost, peak, loud: loudness(sound), phone: loudness(sound, true), like: likeness(sound.subarray(4 * SR, 12 * SR)) };
}))));
const PARTS = { points: 'isSynthMatrixEnabled', drone: 'isDroneEnabled', beat: 'isDroneSequencerEnabled' };
const parts = await Promise.all(showpieces.map(async (p) => {
  const there = Object.entries(PARTS).filter(([name, key]) => (name === 'points' ? p.data[key] !== false : p.data[key]));
  if (there.length < 2) return [];
  return Promise.all(there.map(async ([name, key]) => {
    const off = Object.fromEntries(Object.values(PARTS).filter(k => k !== key).map(k => [k, false]));
    return [name, loudness((await play(pictures[0], { ...p.data, ...off }, p.trim)).sound)];
  }));
}));
const ends = await Promise.all(showpieces.map(async (p) => {
  const { sound } = await play(pictures[0], p.data, p.trim, [`run ${3 * SR}`, 'stop', `run ${3 * SR}`]);
  return db(rms(sound.subarray(2 * 5.5 * SR)));
}));

showpieces.forEach(({ name }, i) => {
  const all = whole[i], loud = all.map(o => o.loud), phone = all.map(o => o.phone), other = apart(all[0].sound, all[1].sound);
  const peak = Math.max(...all.map(o => o.peak)), load = Math.max(...all.map(o => o.cost.load));
  console.log(`${name.padEnd(24)} ${mean(loud).toFixed(1)} LUFS (${Math.min(...loud).toFixed(1)} to ${Math.max(...loud).toFixed(1)}), on a phone ${mean(phone).toFixed(1)}, peak ${peak.toFixed(2)}; ${parts[i].map(([part, l]) => `${part} ${l.toFixed(0)}`).join(', ') || 'points alone'}; another picture ${other.toFixed(0)} dB; ${(load * 100).toFixed(0)} % of the time`);
  need(Math.abs(mean(loud) + 20) < 2.5, `${name} plays at ${mean(loud).toFixed(1)} LUFS, the others around -20`);
  need(Math.min(...loud) > -25 && Math.max(...loud) < -14, `${name} is at ${loud.map(v => v.toFixed(1))} LUFS over the pictures`);
  need(Math.min(...phone) > -28, `${name}: a phone's speaker plays ${Math.min(...phone).toFixed(1)} LUFS of it`);
  need(peak < 0.9, `${name} peaks at ${peak.toFixed(2)}`);
  for (const [part, l] of parts[i]) need(l > mean(loud) - 14, `${name}: its ${part} alone plays at ${l.toFixed(1)} LUFS, all of it at ${mean(loud).toFixed(1)}`);
  need(other > -12, `${name}: another picture changes it by ${other.toFixed(1)} dB only`);
  need(ends[i] < -60, `${name} still plays at ${ends[i].toFixed(0)} dB, 2.5 s after Stop`);
  need(load < 0.7, `${name} takes ${(load * 100).toFixed(0)} % of the time it has`);
  need(all.every(o => o.cost.memory === 0), `${name} asks for memory on the audio thread`);
});

// Six seconds, as far as `likeness` looks.
const web = await Promise.all(PATCHES.map(async o => ({ name: o.name, like: likeness((await play(pictures[0], savedPatch(o), trimOf(o.name), [`run ${6 * SR}`])).sound.subarray(4 * SR, 12 * SR)) })));
const pairs = showpieces.flatMap((p, i) => [
  ...showpieces.slice(i + 1).map((q, k) => [mean(pictures.map((_, n) => distance(whole[i][n].like, whole[i + 1 + k][n].like))), p.name, q.name]),
  ...web.map(q => [distance(whole[i][0].like, q.like), p.name, `the website's ${q.name}`]),
]).sort((a, b) => a[0] - b[0]);
const self = Math.max(...whole.map(all => mean(all.slice(1).map(o => distance(all[0].like, o.like)))));
console.log(`apart                    the most alike: ${pairs.slice(0, 4).map(([d, p, q]) => `${p} and ${q} ${d.toFixed(1)} dB`).join(', ')}; the middle pair ${pairs[pairs.length >> 1][0].toFixed(1)}; one piece over two pictures at most ${self.toFixed(1)}`);
need(pairs[0][0] > 4, `${pairs[0][1]} and ${pairs[0][2]} are too much alike`);

if (fails.length) { console.error(`\nFAIL\n- ${fails.join('\n- ')}`); process.exit(1); }
console.log('\nOK: every showpiece is loud enough, whole, and like no other');
