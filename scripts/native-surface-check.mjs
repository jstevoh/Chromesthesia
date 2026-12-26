// Edges, texture and the size of areas in the native engine (PLAN 14l), which the website doesn't
// have: so against pictures whose edges and texture are known, no browser, seconds:
//   traits    flat grey, checkerboards, stripes, one edge, noise and discs, in a wide and a tall picture
//   follows   the filter, resonance and decay that follow a trait sound the same, sample by sample,
//             as when they follow the point's place, turned up by as much
//   before    without the new traits two pictures of one grey, flat and striped, are the same sound
//   thread    no memory taken on the audio thread, any size of buffers, and what it costs
//   web       the website opens a patch saved with one, and leaves out the mapping alone
//   node scripts/native-surface-check.mjs
import { execFile, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import { load } from './patch-app.mjs';
import { PATCHES, buildEngine, savedPatch, scoreOf, work } from './native/engine.mjs';
import { db, rms, spectra } from './native/compare.mjs';

const tool = buildEngine(), fails = [], need = (ok, what) => { if (!ok) fails.push(what); }, run = promisify(execFile);
const f = (x) => x.toFixed(2);

// ---------- The traits ----------
let files = 0;
const paint = (W, H, at) => {
  const px = new Uint8Array(W * H * 4), file = path.join(work, `picture-${files++}.rgba`);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const v = at(x, y); px.set([v, v, v, 255], (y * W + x) * 4); }
  fs.writeFileSync(file, px);
  return { file, W, H };
};
const surface = ({ file, W, H }, places) => execFileSync(tool, ['surface', file, W, H], { input: places.map(p => p.join(' ')).join('\n') })
  .toString().trim().split('\n').map(l => { const [edges, texture, size] = l.split(' ').map(Number); return { edges, texture, size }; });
let seed = 7;
const chance = () => (seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31;
for (const [W, H] of [[320, 180], [180, 320]]) {
  const places = Array.from({ length: 60 }, (_, k) => [20 + (k * 37) % (W - 40), 20 + (k * 53) % (H - 40)]);
  const all = (at) => surface(paint(W, H, at), places), least = (l, k) => Math.min(...l.map(s => s[k])), most = (l, k) => Math.max(...l.map(s => s[k]));
  const flat = all(() => 128), board = (n) => all((x, y) => 255 * ((Math.floor(x / n) + Math.floor(y / n)) % 2)), four = board(4), one = board(1), noise = all(() => 255 * chance());
  const edge = surface(paint(W, H, (x) => (x < W / 2 ? 0 : 255)), [0, 2, 4, 6].map(d => [W / 2 + d, H / 2]));
  const sizes = [6, 12, 24, 48, 80].map(r => surface(paint(W, H, (x, y) => (Math.hypot(x - W / 2, y - H / 2) < r ? 230 : 30)), [[W / 2, H / 2]])[0].size);
  console.log(`traits      ${W} × ${H}   edges: flat ${f(most(flat, 'edges'))}, checkerboard ${f(least(four, 'edges'))} to ${f(most(four, 'edges'))}, 0 2 4 6 pixels from an edge ${edge.map(s => f(s.edges)).join(' ')}`);
  console.log(`                        texture: flat ${f(most(flat, 'texture'))}, one edge ${f(edge[0].texture)}, noise ${f(least(noise, 'texture'))} or more, finest checkerboard ${f(least(one, 'texture'))}`);
  console.log(`                        size: flat ${f(least(flat, 'size'))}, discs growing ${sizes.map(f).join(' ')}, noise ${f(most(noise, 'size'))} or less`);
  need(most(flat, 'edges') === 0 && most(flat, 'texture') === 0 && least(flat, 'size') === 1, 'flat grey has edges, texture or an end');
  need(least(four, 'edges') > 0.95, 'a checkerboard has no edges');
  need(edge.every((s, k) => !k || s.edges < edge[k - 1].edges) && edge[0].edges > 0.95 && edge[3].edges < 1e-6, 'edges don\'t fade with the way to the edge');
  need(edge[0].texture < 0.5 && least(noise, 'texture') > edge[0].texture + 0.2 && least(one, 'texture') > 0.95, 'one edge and a rough place have the same texture');
  need(sizes.every((s, k) => !k || s > sizes[k - 1]) && sizes[0] < 0.3 && most(noise, 'size') < 0.3, 'size doesn\'t grow with the area');
}

// ---------- The sound ----------
// Stripes of white and black with grey between: every point is on the same grey as in the flat picture.
const W = 320, H = 180, AT = [160, 88], GREY = 128, SR = 48000;
const flat = paint(W, H, () => GREY), striped = paint(W, H, (x) => [GREY, 255, GREY, 0][x % 4]), PLACE = AT[0] / W;
const patch = { ...savedPatch(PATCHES.find(p => p.name === 'First Light')), characterEffect: 'none', movementEffect: 'none', diffusionEffect: 'none', textureEffect: 'none', voiceWaveShapes: new Array(16).fill('sawtooth'), formulaX: `${AT[0]}`, formulaY: `${AT[1]}`, scanScale: 1, scanCenterX: 0.5, scanCenterY: 0.5, cutoffMod: 4000, qMod: 6, triggerThreshold: 0.05, adsr: new Array(16).fill({ attack: 0.1, decay: 0.4, sustain: 0.3, release: 0.5 }), isEvolving: false, isScaleLocked: false };
const base = { ...patch.voiceMappings[0], frequency: 'x', amplitude: 'brightness', cutoff: 'x', q: 'x', attack: 'x', decay: 'x', sustain: 'x', release: 'x' };
const play = async (picture, more, traits, block = 512) => {
  const score = path.join(work, `score-${files++}`), out = `${score}.f32`;
  fs.writeFileSync(score, ['begin', ...scoreOf({ ...patch, ...more, voiceMappings: new Array(16).fill({ ...base, ...traits }) }), 'fresh', `block ${block}`, 'play', `run ${2 * SR}`].join('\n'));
  const { stdout } = await run(tool, ['sound', score, picture.file, picture.W, picture.H, out]), bytes = fs.readFileSync(out);
  return { x: new Float32Array(bytes.buffer, bytes.byteOffset, bytes.length / 4), cost: JSON.parse(stdout) };
};
const under = (a, b) => db(rms(a.x.map((v, k) => v - b.x[k]))) - db(rms(b.x));
const centre = ({ x }) => { const s = spectra(x), bins = 1025; let sum = 0, all = 0; s.forEach((v, k) => { sum += v * v * (k % bins); all += v * v; }); return sum / all * SR / 2048; };
const slow = { attack: 0.1, decay: 0.4, sustain: 0.3, release: 0.5 };
const has = { flat: surface(flat, [AT])[0], striped: surface(striped, [AT])[0] };
const CASES = [
  ['filter', { cutoff: 'edges' }, 'edges', (by) => ({ cutoffMod: patch.cutoffMod * by })],
  ['resonance', { q: 'texture' }, 'texture', (by) => ({ qMod: patch.qMod * by })],
  ['decay', { decay: 'size' }, 'size', (by) => ({ adsr: new Array(16).fill({ ...slow, decay: slow.decay * by }) })],
];
const before = await Promise.all([play(flat, {}, {}), play(striped, {}, {})]);
need(under(before[0], before[1]) < -150, 'the two pictures differ in more than their edges');
console.log(`before      flat and striped are ${under(before[1], before[0]).toFixed(0)} dB apart when nothing follows the edges`);
for (const [what, traits, trait, turned] of CASES) {
  const [onFlat, onStriped, ...asked] = await Promise.all([play(flat, {}, traits), play(striped, {}, traits), ...['flat', 'striped'].map(p => play(flat, turned(has[p][trait] / PLACE), {}))]);
  const off = Math.max(under(onFlat, asked[0]), under(onStriped, asked[1])), moves = under(onStriped, onFlat);
  console.log(`follows     ${what} by ${trait}: ${f(has.flat[trait])} on flat, ${f(has.striped[trait])} on stripes; ${off.toFixed(0)} dB from what that should sound like; the two pictures ${moves.toFixed(0)} dB apart${what === 'filter' ? `, the middle of the spectrum ${centre(onFlat).toFixed(0)} and ${centre(onStriped).toFixed(0)} Hz` : ''}`);
  need(off < -90, `the ${what} doesn't follow ${trait}`);
  need(moves > -20, `the ${what} hardly moves with ${trait}`);
  if (what === 'filter') need(centre(onStriped) > 1.5 * centre(onFlat), 'the filter doesn\'t open at an edge');
}
{
  const traits = { cutoff: 'edges', q: 'texture', decay: 'size', release: 'size' }, moving = { formulaX: 'w * (0.5 + 0.48 * Math.sin(t * 1.5 + i * 0.7))', formulaY: 'h * (0.5 + 0.45 * Math.sin(t * 2.7 + i * 1.3))' };
  const plain = await play(striped, moving, {}), whole = await play(striped, moving, traits), cut = await Promise.all([64, 471, 4096].map(b => play(striped, moving, traits, b)));
  console.log(`thread      ${whole.cost.memory} memory calls; ${(100 * whole.cost.load).toFixed(1)} % of a core, ${(100 * plain.cost.load).toFixed(1)} without`);
  need(whole.cost.memory === 0, 'the audio thread takes memory');
  need(cut.every(c => c.x.every((v, k) => v === whole.x[k])), 'the size of the buffers changes the sound');
  need(whole.cost.load - plain.cost.load < 0.03, 'it costs too much');
}

// ---------- The website ----------
const { PATCH, readFields } = load('patch/patchFormat.ts'), saved = { ...patch, voiceMappings: new Array(16).fill({ ...base, cutoff: 'edges' }) }, read = readFields(PATCH, saved);
const lost = Object.keys(readFields(PATCH, patch)).filter(k => !(k in read));
console.log(`web         leaves out ${lost.join(' ')} of a patch with the app's traits`);
need(lost.join() === 'voiceMappings', 'the website loses more than the mapping');
if (fails.length) { console.error(`\nFAIL\n- ${fails.join('\n- ')}`); process.exit(1); }
console.log('\nOK: the sound follows edges, texture and size, and nothing else has changed');
