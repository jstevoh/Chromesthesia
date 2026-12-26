// The native engine playing another program's frames, as it will ChromaGlass's plate (roadmap 2.77, plan/2.77.md):
// native/core/src/shrink.cpp. The rest of that work, ChromaInside, has tests of its own (swift test).
//   reads     a 3840 x 2160 frame made small is nearer to the mean of all its pixels than the small picture the web scans,
//             Chromium's: as 8 bits and as half floats, with room after each row, and at a size that divides by nothing
//   colours   Display P3's become the sRGB ones that Chromium makes of them; more than white is white, no number is black
//   refuses   a row shorter than its pixels, and writes nothing
//   exposes   a dark plate comes up and keeps its hues, a bright one stays as it is, black stays black, a flash is
//             followed quickly and the dark after it slowly
//   sound     First Light on a dark plate is as loud as on the same one lit, and next to nothing without the exposure
//   costs     milliseconds for one frame. ChromaGlass gives 30 a second, on a thread that nothing waits for
//   files     only Resources.swift says Bundle.module, which stops an app packed by hand, as ChromaGlass is
//   notices   mistakes made on purpose
//   node scripts/native-plate-check.mjs
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { chromium, root } from './patch-app.mjs';
import { PATCHES, buildEngine, savedPatch, scoreOf, trimOf, work } from './native/engine.mjs';
import { db, rms } from './native/compare.mjs';

const W = 320, H = 180, BGRA8 = 0, HALF = 1;
const fails = [], need = (ok, what) => { if (!ok) fails.push(what); };
const tool = buildEngine(), file = (name) => path.join(work, name);
const tell = (...args) => JSON.parse(execFileSync(tool, args.map(String), { encoding: 'utf8', maxBuffer: 1 << 26 }));

/** A number, 0 or more, as a half float. */
function half(v) {
  if (Number.isNaN(v)) return 0x7e00;
  if (v < 2 ** -14) return Math.round(v * 2 ** 24);
  const e = Math.min(15, Math.floor(Math.log2(v)));
  return Math.min(0x7bff, ((e + 15) << 10) + Math.round((v / 2 ** e - 1) * 1024));
}
/** RGBA of 8 bits as another program keeps it: its own order and depth, and rows with `room` bytes after them, all of them 0xff. */
function frame(rgba, w, h, kind, room = 0) {
  const each = kind === HALF ? 8 : 4, row = w * each + room, out = Buffer.alloc(row * h, 0xff), codes = Uint16Array.from({ length: 256 }, (_, v) => half(v / 255));
  for (let y = 0; y < h; y++) {
    if (kind === HALF) for (let x = 0, to = y * row, from = y * w * 4; x < w * 4; x++, to += 2) out.writeUInt16LE(codes[rgba[from + x]], to);
    else for (let x = 0, to = y * row, from = y * w * 4; x < w; x++, to += 4, from += 4) { out[to] = rgba[from + 2]; out[to + 1] = rgba[from + 1]; out[to + 2] = rgba[from]; }
  }
  return { bytes: out, w, h, row, kind };
}
let nth = 0;
function shrink({ bytes, w, h, row, kind }, { p3 = 0, times = 1 } = {}) {
  const from = file(`frame-${nth++}`), to = `${from}.rgba`;
  fs.writeFileSync(from, bytes);
  const said = tell('shrink', from, w, h, row, kind, p3, times, to), out = fs.existsSync(to) ? fs.readFileSync(to) : null;
  fs.rmSync(from); fs.rmSync(to, { force: true });
  return { ...said, out };
}
/** The mean and the largest difference of two pictures' colours, in 255ths. */
function off(a, b) {
  let sum = 0, most = 0;
  for (let i = 0; i < a.length; i++) if (i % 4 < 3) { const d = Math.abs(a[i] - b[i]); sum += d; most = Math.max(most, d); }
  return { mean: sum / (a.length * 0.75), most };
}

// ---------- What Chromium makes of them ----------
const P3 = Array.from({ length: 125 }, (_, k) => [k % 5, Math.floor(k / 5) % 5, Math.floor(k / 25)].map(v => v / 4));
const b = await chromium.launch(), page = await b.newPage();
/** Drops of colour with thin rims and glints on black, as liquid light is, drawn at w by h, and Chromium's own small one. */
async function liquid(w, h) {
  const [large, small] = await page.evaluate(([w, h, W, H]) => {
    const draw = (w, h) => { const c = new OffscreenCanvas(w, h); return [c, c.getContext('2d', { willReadFrequently: true })]; };
    const [c, g] = draw(w, h), u = w / 100;
    let seed = 7;
    const any = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    g.fillRect(0, 0, w, h);
    for (let k = 0; k < 90; k++) {
      const x = any() * w, y = any() * h, r = (2 + any() * 9) * u, hue = any() * 360, light = g.createRadialGradient(x, y, 0, x, y, r);
      light.addColorStop(0, `hsl(${hue} 90% 62%)`); light.addColorStop(1, `hsl(${hue + 40} 95% 30%)`);
      g.fillStyle = light; g.strokeStyle = '#fff'; g.lineWidth = u * 0.25;
      g.beginPath(); g.ellipse(x, y, r, r * (0.4 + any() * 0.6), any() * 3, 0, 7); g.fill();
      if (k % 3 === 0) g.stroke();
    }
    const [, s] = draw(W, H);
    s.imageSmoothingQuality = 'medium';
    s.drawImage(c, 0, 0, W, H);
    const text = (data) => { let out = ''; for (let i = 0; i < data.length; i += 8192) out += String.fromCharCode(...data.subarray(i, i + 8192)); return btoa(out); };
    return [text(g.getImageData(0, 0, w, h).data), text(s.getImageData(0, 0, W, H).data)];
  }, [w, h, W, H]);
  return { w, h, large: Buffer.from(large, 'base64'), small: Buffer.from(small, 'base64') };
}
const wall = await liquid(3840, 2160), odd = await liquid(1326, 684);
const asSRGB = await page.evaluate((all) => {
  const g = new OffscreenCanvas(all.length, 1).getContext('2d', { willReadFrequently: true });
  all.forEach((c, i) => { g.fillStyle = `color(display-p3 ${c.join(' ')})`; g.fillRect(i, 0, 1, 1); });
  return [...g.getImageData(0, 0, all.length, 1).data];
}, P3);
await b.close();

// ---------- reads ----------
/** Every pixel of each cell counted, which is too slow for each frame: what the small picture should be. */
function whole({ w, h, large }) {
  const sum = new Float64Array(W * H * 4), n = new Float64Array(W * H);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const to = Math.floor(y * H / h) * W + Math.floor(x * W / w), from = (y * w + x) * 4;
    n[to]++;
    for (let c = 0; c < 4; c++) sum[to * 4 + c] += large[from + c];
  }
  return sum.map((v, i) => v / n[i >> 2]);
}
for (const [name, of, kinds] of [['3840 x 2160', wall, [[BGRA8, 0], [HALF, 0]]], ['1326 x 684, room after rows', odd, [[BGRA8, 8], [HALF, 48]]]]) {
  const all = whole(of), web = off(of.small, all).mean, ours = kinds.map(([kind, room]) => {
    const { out } = shrink(frame(of.large, of.w, of.h, kind, room));
    need(out.every((v, i) => i % 4 < 3 || v === 255), `${name}: a small picture that can be seen through`);
    return off(out, all).mean;
  });
  need(web < 4 && Math.max(...ours) < web, `${name}: ${ours.map(v => v.toFixed(2))} of 255 from every pixel's mean, and Chromium's only ${web.toFixed(2)}`);
  console.log(`reads     ${name.padEnd(28)} ${ours[0].toFixed(2)} of 255 from every pixel counted, ${ours[1].toFixed(2)} in halves; Chromium's ${web.toFixed(2)}`);
}

// ---------- colours ----------
/** One colour a cell, in halves. */
function cells(colours, kind = HALF) {
  const w = W * 2, h = H * 2, bytes = Buffer.alloc(w * h * 8);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const c = colours[(x >> 1) % colours.length]; for (let k = 0; k < 3; k++) bytes.writeUInt16LE(half(c[k]), (y * w + x) * 8 + k * 2); }
  return { bytes, w, h, row: w * 8, kind };
}
const colourOff = (out) => Math.max(...P3.flatMap((_, i) => [0, 1, 2].map(k => Math.abs(out[i * 4 + k] - asSRGB[i * 4 + k]))));
{
  const { out } = shrink(cells(P3), { p3: 1 }), most = colourOff(out);
  need(most <= 2, `a Display P3 colour is ${most} of 255 from Chromium's`);
  const [lamp, none, minus] = [0, 1, 2].map(i => [...shrink(cells([[4, 1.5, 0.5], [NaN, NaN, NaN], [1e-9, 0, 0]])).out.subarray(i * 4, i * 4 + 3)]);
  need(`${lamp}` === '255,255,128' && `${none}` === '0,0,0' && `${minus}` === '0,0,0', `a lamp is ${lamp}, no number ${none}, next to nothing ${minus}`);
  console.log(`colours   ${P3.length} of Display P3's at most ${most} of 255 from Chromium's; 4 times white is white`);
}

// ---------- refuses ----------
{
  const f = frame(odd.large, odd.w, odd.h, BGRA8), short = shrink({ ...f, row: odd.w * 4 - 4 }), unknown = shrink({ ...f, kind: 7 });
  need(short.refused && !short.out && unknown.refused, 'a row shorter than its pixels, or a kind of pixel that is not known, is read all the same');
  console.log('refuses   a short row, and pixels of a kind it does not know');
}

// ---------- exposes ----------
const times = (rgba, by) => Buffer.from(rgba.map((v, i) => (i % 4 < 3 ? Math.round(v * by) : v)));
function expose(pictures, seconds) {
  const from = file('dark.rgba'), to = file('light.rgba');
  fs.writeFileSync(from, Buffer.concat(pictures));
  const exposures = tell('expose', from, seconds, to), all = fs.readFileSync(to);
  return { exposures, out: pictures.map((_, k) => all.subarray(k * W * H * 4, (k + 1) * W * H * 4)) };
}
const hue = (r, g, b) => { const M = Math.max(r, g, b), d = M - Math.min(r, g, b); return M < 60 || d < 0.3 * M ? null : 60 * (M === r ? ((g - b) / d + 6) % 6 : M === g ? (b - r) / d + 2 : (r - g) / d + 4); };
const lit = wall.small, dark = times(lit, 0.3), black = Buffer.from(lit.map((_, i) => (i % 4 < 3 ? 0 : 255)));
{
  const same = expose([lit], 1 / 30), up = expose([dark], 1 / 30), none = expose([black], 1 / 30), faint = expose([times(lit, 0.02)], 1 / 30);
  need(same.exposures[0] < 1.1 && off(same.out[0], lit).mean < 5, `a bright plate is changed, by ${same.exposures[0]}`);
  need(up.exposures[0] > 2.5 && off(up.out[0], lit).mean < 8, `a dark plate comes up ${up.exposures[0]} times, ${off(up.out[0], lit).mean.toFixed(1)} of 255 from the lit one`);
  let turn = 0;
  for (let i = 0; i < dark.length; i += 4) { const a = hue(...dark.subarray(i, i + 3)), z = hue(...up.out[0].subarray(i, i + 3)); if (a !== null && z !== null) turn = Math.max(turn, Math.min(Math.abs(a - z), 360 - Math.abs(a - z))); }
  need(turn < 2, `a hue turns by ${turn.toFixed(1)} degrees`);
  need(none.out[0].equals(black) && faint.out[0].every((v, i) => i % 4 === 3 || v <= 24), 'black, or next to it, is lit up');
  // Two seconds dark, half a second of flash, then dark again: 30 pictures a second.
  const { exposures } = expose([...Array(60).fill(dark), ...Array(15).fill(lit), ...Array(120).fill(dark)], 1 / 30), [before, flash, after, last] = [59, 74, 90, 194].map(k => exposures[k]);
  need(flash < 1 + (before - 1) * 0.45 && after < before - 0.3 && last > before - 0.1, `exposures ${before} in the dark, ${flash} after a flash, ${after} half a second later, ${last} in the end`);
  console.log(`exposes   dark ${up.exposures[0].toFixed(2)} times, lit ${same.exposures[0].toFixed(2)}, hues within ${turn.toFixed(1)} degrees; a flash ${before.toFixed(2)} to ${flash.toFixed(2)}, back to ${last.toFixed(2)} in 4 s`);
}

// ---------- sound ----------
{
  const first = PATCHES.find(p => p.name === 'First Light'), score = [...['begin', ...scoreOf(savedPatch(first)), `set scannerTrim 0 ${trimOf(first.name)}`, 'fresh'], 'FILM', 'play', 'run 288000'];
  const level = (picture, exposed) => {
    const film = file('film.rgba'), lines = file('score.txt'), out = file('out.f32');
    fs.writeFileSync(film, picture); fs.writeFileSync(lines, score.join('\n').replace('FILM', `film 30 ${exposed} ${film}`));
    tell('sound', lines, film, W, H, out);
    const bytes = fs.readFileSync(out);
    return db(rms(new Float32Array(bytes.buffer, bytes.byteOffset, bytes.length / 4)));
  };
  const [bright, brought, left, none] = [level(lit, 1), level(dark, 1), level(dark, 0), level(black, 1)];
  need(Math.abs(brought - bright) < 3, `on a dark plate First Light plays ${(brought - bright).toFixed(1)} dB from a lit one`);
  need(bright - left > 6, `without the exposure a dark plate is only ${(bright - left).toFixed(1)} dB quieter, so this check shows nothing`);
  need(none < -100, `a black plate sounds, at ${none.toFixed(1)} dB`);
  console.log(`sound     First Light ${bright.toFixed(1)} dB on a lit plate, ${brought.toFixed(1)} on a dark one, ${left.toFixed(1)} without the exposure, ${none.toFixed(0)} on black`);
}

// ---------- costs ----------
{
  const eight = shrink(frame(wall.large, wall.w, wall.h, BGRA8), { times: 41 }).ms, halves = frame(wall.large, wall.w, wall.h, HALF), plain = shrink(halves, { times: 41 }).ms, p3 = shrink(halves, { times: 41, p3: 1 }).ms;
  need(Math.max(eight, plain, p3) < 20, `a 3840 x 2160 frame takes ${Math.max(eight, plain, p3)} ms to read`); // takes 1 to 5
  console.log(`costs     ${eight.toFixed(1)} ms for 3840 x 2160 in 8 bits, ${plain.toFixed(1)} in halves, ${p3.toFixed(1)} in Display P3`);
}

// ---------- files ----------
{
  const kit = path.join(root, 'native/apple/ChromaKit/Sources'), sources = fs.readdirSync(kit, { recursive: true }).filter(f => f.endsWith('.swift'));
  const wrong = sources.filter(f => path.basename(f) !== 'Resources.swift' && /\bBundle\.module\b/.test(fs.readFileSync(path.join(kit, f), 'utf8')));
  need(sources.length > 10, 'no Swift files were found to look at');
  need(!wrong.length, `${wrong.join(', ')}: kitFiles in place of Bundle.module, or ChromaGlass stops there`);
  console.log(`files     ${sources.length} Swift files, all by way of kitFiles`);
}

// ---------- notices ----------
{
  const swapped = Buffer.from(odd.large);
  for (let i = 0; i < swapped.length; i += 4) [swapped[i], swapped[i + 2]] = [swapped[i + 2], swapped[i]];
  need(off(shrink(frame(swapped, odd.w, odd.h, BGRA8)).out, odd.small).mean > 4, 'red and blue swapped go unnoticed');
  const f = frame(odd.large, odd.w, odd.h, BGRA8, 8);
  need(off(shrink({ ...f, row: odd.w * 4 }).out, odd.small).mean > 4, 'the room after the rows read as pixels goes unnoticed');
  need(colourOff(shrink(cells(P3)).out) > 20, "Display P3's colours taken for sRGB's go unnoticed");
  console.log("notices   red and blue swapped, a wrong row, Display P3 taken for sRGB");
}

if (fails.length) { console.error(`\n${fails.map(f => `FAIL  ${f}`).join('\n')}`); process.exit(1); }
console.log('\nA plate is read as it is seen, and a dark one is heard.');
