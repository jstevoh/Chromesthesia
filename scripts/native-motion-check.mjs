// Motion plays notes, in the native engine (PLAN 14k), which the website doesn't have: so against
// films drawn here, where what moves is known. No browser, seconds:
//   square    one square crosses sixteen points: each plays as it comes by, within a frame, and the points beside its path never
//   more points 32 in a row: each as the square comes by
//   nothing   a still film, a camera's grain, a light that goes on, a cut to another scene and a photo play what they should: no
//             notes, and for the photo the notes it has without the switch
//   way       up bends a note up and down bends it down, by what the speed asks for; left and right lean that way
//   more      stronger motion plays more notes a second
//   steps     with the step sequencer on, notes start on its steps
//   stops     a video that stops on the beat is heard once more at most, and then is still
//   colours   with the picture's colours as instruments the same points play, and a colour that is switched off doesn't
//   midi      as many notes are sent as are played
//   thread    no memory on the audio thread; what a frame takes on the video's thread
//   node scripts/native-motion-check.mjs
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import { PATCHES, buildEngine, savedPatch, scoreOf, work } from './native/engine.mjs';
import { db, rms } from './native/compare.mjs';

const tool = buildEngine(), fails = [], need = (ok, what) => { if (!ok) fails.push(what); }, run = promisify(execFile);
const W = 320, H = 180, SR = 48000, each = (x) => new Array(16).fill(x), f = (x, n = 2) => x.toFixed(n);
let files = 0, seed = 7;
const chance = () => (seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31;

/** A film of `seconds`; `at(x, y, t)` is red, green and blue. */
const film = (seconds, fps, at) => {
  const n = Math.round(seconds * fps), px = Buffer.alloc(n * W * H * 4, 255), file = path.join(work, `film-${files++}.rgba`);
  for (let k = 0, o = 0; k < n; k++) for (let y = 0; y < H; y++) for (let x = 0; x < W; x++, o += 4) { const c = at(x, y, k / fps); px[o] = c[0]; px[o + 1] = c[1]; px[o + 2] = c[2]; }
  fs.writeFileSync(file, px);
  return { file, fps, seconds: n / fps };
};
const DARK = [30, 30, 60], first = path.join(work, 'first.rgba');
{ const px = Buffer.alloc(W * H * 4, 255); for (let i = 0; i < px.length; i += 4) { px[i] = 200; px[i + 1] = 90; px[i + 2] = 40; } fs.writeFileSync(first, px); }
const patch = { ...savedPatch(PATCHES.find(p => p.name === 'First Light')), characterEffect: 'none', movementEffect: 'none', diffusionEffect: 'none', textureEffect: 'none', scanScale: 1, scanCenterX: 0.5, scanCenterY: 0.5, isScaleLocked: false, isEvolving: false, glide: 0.005, adsr: each({ attack: 0.02, decay: 0.05, sustain: 0.5, release: 0.05 }) };
const BLOCK = 128, SLOTS = 32; // points the engine tells of, whether they are shown or not
/** Plays a film, and tells each point's pitch and place every 2.7 ms, or every `block`. */
const play = async (picture, { block = BLOCK, extra = [], ...more } = {}, motion = 1) => {
  const score = path.join(work, `score-${files++}`), out = `${score}.f32`, points = `${score}.points`;
  fs.writeFileSync(score, ['begin', ...scoreOf({ ...patch, ...more }), `set playOnMotion 0 ${motion}`, ...extra, 'fresh', `block ${block}`, `follow ${points}`, ...(picture ? [`film ${picture.file} ${picture.fps}`] : []), 'play', `run ${SR * (picture?.seconds ?? 2)}`, 'run 48000'].join('\n'));
  const { stdout, stderr } = await run(tool, ['sound', score, first, W, H, out]), read = (p) => { const b = fs.readFileSync(p); return new Float32Array(b.buffer, b.byteOffset, b.length / 4); };
  const all = read(points), hz = Array.from({ length: SLOTS }, (_, i) => Float32Array.from({ length: all.length / SLOTS / 3 }, (_, k) => all[(k * SLOTS + i) * 3]));
  // When each point starts, in seconds.
  const starts = hz.map(h => Array.from(h.keys()).filter(k => h[k] > 0 && !(h[k - 1] > 0)).map(k => k * block / SR));
  return { x: read(out), hz, starts, notes: starts.flat().length, cost: JSON.parse(stdout), film: stderr ? JSON.parse(stderr) : null };
};
const print = (what, words) => console.log(`${what.padEnd(12)}${words}`);

// ---------- One square ----------
const SPEED = 120, SIDE = 40; // pixels
const inRow = { formulaX: 'w * (i + 0.5) / 16', formulaY: 'h * (i % 2 ? 0.5 : 0.9)' }; // every other point is beside its path
for (const [fps, block] of [[24, BLOCK], [60, BLOCK], [30, 4096]]) {
  const square = film(3.2, fps, (x, y, t) => { const left = SPEED * t - SIDE; return x >= left && x < left + SIDE && Math.abs(y - H / 2) < SIDE / 2 ? [250, 200, 40] : DARK; });
  const played = await play(square, { ...inRow, block }), late = [], beside = [], extra = [];
  played.starts.slice(0, 16).forEach((starts, i) => {
    if (i % 2 === 0) { beside.push(...starts); return; }
    const comes = W * (i + 0.5) / 16 / SPEED, goes = comes + SIDE / SPEED;
    late.push(starts.length ? starts[0] - comes : Infinity);
    extra.push(...starts.slice(1).filter(s => Math.min(Math.abs(s - comes), Math.abs(s - goes)) > 1 / fps + block / SR + 0.02));
  });
  print('square', `${fps} frames a second, ${block} samples at a time: ${late.filter(isFinite).length} of 8 points play, ${f(1000 * Math.min(...late), 0)} to ${f(1000 * Math.max(...late), 0)} ms after it reaches them; ${beside.length} notes beside its path, ${extra.length} at another time`);
  need(late.every(l => Math.abs(l) <= 1 / fps + 1 / 60 + block / SR), `a point doesn't play within a frame of the square (${late.map(l => f(1000 * l, 0))} ms)`);
  need(!beside.length && !extra.length, 'a point plays where nothing moved');
  if (block === BLOCK) { need(played.cost.memory === 0, 'the audio thread takes memory'); print('thread', `${played.cost.memory} memory calls on the audio thread; a frame takes ${f(played.film.ms)} ms, at most ${f(played.film.slowest)}`); }
}

// ---------- More points than sixteen ----------
{
  const square = film(3.2, 30, (x, y, t) => { const left = SPEED * t - SIDE; return x >= left && x < left + SIDE && Math.abs(y - H / 2) < SIDE / 2 ? [250, 200, 40] : DARK; });
  const { starts, cost } = await play(square, { formulaX: 'w * (i + 0.5) / 16', formulaY: 'h / 2', voiceCount: 32 });
  const late = starts.map((s, i) => (s[0] ?? Infinity) - Math.min(W - 1, W * (i / 2 + 0.5) / 16) / SPEED);
  print('more points', `${late.filter(isFinite).length} of 32 play, ${f(1000 * Math.min(...late), 0)} to ${f(1000 * Math.max(...late), 0)} ms after the square reaches them`);
  need(late.every(l => Math.abs(l) <= 1 / 30 + 1 / 60 + BLOCK / SR), `one of 32 points doesn't play within a frame of the square (${late.map(l => f(1000 * l, 0))} ms)`);
  need(cost.memory === 0, '32 points: the audio thread takes memory');
}

// ---------- Nothing moves ----------
const wall = (x, y) => [60 + 8 * (Math.floor(x / 20) % 12), 90 + 9 * (Math.floor(y / 20) % 9), 120];
const still = {
  'a still film': film(1.5, 30, wall), 'grain': film(1.5, 30, (x, y) => wall(x, y).map(v => v + 24 * (chance() + chance() - 1))),
  'a light going on': film(1.5, 30, (x, y, t) => wall(x, y).map(v => v * (0.6 + 0.4 * Math.min(1, Math.max(0, t - 0.5) * 2)))),
  'a cut': film(1.5, 30, (x, y, t) => (t < 0.7 ? wall(x, y).map(v => v / 4) : wall(H - y, x).map(v => 255 - v / 4))),
};
for (const [what, picture] of Object.entries(still)) {
  const { notes, x } = await play(picture, {}), without = await play(picture, {}, 0);
  print('nothing', `${what}: ${notes} notes, ${db(rms(x)).toFixed(0)} dB; ${without.notes} notes with the switch off`);
  need(notes === 0 && rms(x) === 0, `${what} plays`);
}
{
  const [on, off] = [await play(null, {}), await play(null, {}, 0)];
  print('nothing', `a photo: ${on.notes} notes, the same samples as with the switch off: ${on.x.every((v, k) => v === off.x[k])}`);
  need(on.notes > 0 && on.x.every((v, k) => v === off.x[k]), 'a photo doesn\'t play as it does with the switch off');
}

// ---------- Which way, and how much ----------
const cloth = (x, y) => { const v = 128 + 60 * Math.sin(x / 9) * Math.cos(y / 11) + 50 * Math.sin(x / 23 + y / 17); return [v, v, v]; };
const BEND = 5, spread = { formulaX: 'w * (0.2 + 0.6 * (i % 4) / 3)', formulaY: 'h * (0.2 + 0.6 * Math.floor(i / 4) / 3)' };
const oneNote = { ...spread, voiceMappings: patch.voiceMappings.map(m => ({ ...m, frequency: 'x', pan: 'height' })), pitchModSemis: 0 };
const moved = (vx, vy) => film(1.2, 30, (x, y, t) => cloth(x - vx * W * t, y - vy * H * t));
const ways = {};
for (const [way, vx, vy] of [['up', 0, -0.4], ['down', 0, 0.4], ['left', -0.3, 0], ['right', 0.3, 0]]) {
  const p = await play(moved(vx, vy), { ...oneNote, formulaY: 'h / 2', extra: [`set motionBend 0 ${BEND}`, 'set motionPan 0 1', 'set motionAmount 0 0.02'] }), flat = await play(moved(vx, vy), { ...oneNote, formulaY: 'h / 2', extra: ['set motionBend 0 0', 'set motionPan 0 1', 'set motionAmount 0 0.02'] });
  const bends = [];
  p.hz.forEach((h, i) => h.forEach((v, k) => { if (v > 0 && flat.hz[i][k] > 0 && k * BLOCK / SR > 0.4 && k * BLOCK / SR < 1.15) bends.push(12 * Math.log2(v / flat.hz[i][k])); }));
  bends.sort((a, b) => a - b);
  const side = (s) => rms(p.x.filter((_, k) => k % 2 === s)), bend = bends[bends.length >> 1], asked = BEND * Math.tanh(-2 * vy) || 0, lean = db(side(1)) - db(side(0));
  ways[way] = lean;
  print('way', `${way.padEnd(5)} bends ${f(bend)} semitones, ${f(asked)} asked for; the right is ${f(lean, 1)} dB louder`);
  need(Math.abs(bend - asked) < 0.4, `${way} bends ${bend} semitones`);
}
need(ways.right > 3 && ways.left < -3 && Math.abs(ways.up) < 1.5 && Math.abs(ways.down) < 1.5, 'the notes don\'t lean the way it goes');

/** Notes a second, by how often the loudness of 10 ms jumps. */
const strikes = (x) => { const n = 960, e = []; for (let k = 0; k + n <= x.length; k += n) e.push(rms(x.subarray(k, k + n))); const top = Math.max(...e); let c = 0; for (let k = 2; k < e.length; k++) if (e[k] - Math.min(e[k - 1], e[k - 2]) > 0.25 * top && !(e[k - 1] - Math.min(e[k - 2], e[k - 3] ?? 0) > 0.25 * top)) c++; return c; };
const alone = { formulaX: 'w / 2', formulaY: 'h / 2', enabledVoices: each(false).with(4, true), adsr: each({ attack: 0.01, decay: 0.03, sustain: 0.1, release: 0.05 }), extra: ['set motionBend 0 0'] };
const flicker = (depth) => film(3, 30, (x, y, t) => { const v = 128 + (Math.hypot(x - W / 2, y - H / 2) < 40 && Math.round(t * 30) % 2 ? depth : 0); return [v, v, v]; });
const rates = []; for (const depth of [30, 60, 120]) rates.push(strikes((await play(flicker(depth), alone)).x) / 3);
print('more', `the same thing moving by 12, 24 and 47 % of the range: ${rates.map(r => f(r, 1)).join(', ')} notes a second`);
need(rates[0] >= 1 && rates[1] > rates[0] && rates[2] > rates[1] && rates[2] <= 6, 'stronger motion doesn\'t play more notes');

// ---------- On the beat ----------
{
  const square = film(3.2, 24, (x, y, t) => { const left = SPEED * t - SIDE; return x >= left && x < left + SIDE && Math.abs(y - H / 2) < SIDE / 2 ? [250, 200, 40] : DARK; });
  const { starts } = await play(square, { ...inRow, isSequencerEnabled: true, bpm: 100 }), step = 60 / 100 / 4;
  const off = starts.flat().map(s => { const k = (s - 0.05) / step; return Math.abs(k - Math.round(k)) * step; });
  const reached = starts.filter((s, i) => i % 2 && s.length && s[0] - W * (i + 0.5) / 16 / SPEED < step + 0.06).length;
  print('steps', `${reached} of 8 points play on the next step, at most ${f(1000 * Math.max(...off), 1)} ms off it; ${starts.filter((s, i) => i % 2 === 0).flat().length} notes beside its path`);
  need(reached === 8 && Math.max(...off) < 0.006 && !starts.some((s, i) => i % 2 === 0 && s.length), 'on the beat, notes are missing or off');
  // What moved in the last frame is heard once: a video that stops is still from then on.
  const stops = await play(moved(0.3, 0), { ...spread, isSequencerEnabled: true, bpm: 100 }), end = 1.2 + step + 0.06;
  const during = stops.starts.flat().filter(s => s < end).length, sounding = Math.max(...stops.hz.map(h => h.findLastIndex(v => v > 0))) * BLOCK / SR;
  print('stops', `a video that stops after 1.2 s: ${during} notes till then, ${stops.notes - during} later, the last one ends at ${f(sounding)} s`);
  need(during > 8 && stops.notes === during && sounding < end + 0.6, 'a video that has stopped plays on');
}

// ---------- With the picture's colours, and as MIDI ----------
{
  const square = film(3.2, 30, (x, y, t) => { const left = SPEED * t - SIDE; return x >= left && x < left + SIDE && Math.abs(y - H / 2) < SIDE / 2 ? [250, 200, 40] : DARK; });
  const on = 'midi 1 0', all = (v) => each(v).slice(0, 6).map((_, k) => `set colourOn ${k} ${v}`);
  const [plain, colours, off] = await Promise.all([play(square, { ...inRow, extra: [on] }), play(square, { ...inRow, extra: [on, 'set soundMode 0 colour', ...all(1)] }), play(square, { ...inRow, extra: [on, 'set soundMode 0 colour', ...all(0)] })]);
  const told = (p) => p.cost.midi.filter(([, status, , level]) => (status & 0xf0) === 0x90 && level).length, points = (p) => p.starts.filter(s => s.length).length;
  print('colours', `the square plays ${points(colours)} points with Color on, ${points(off)} with every color switched off`);
  print('midi', `${told(plain)} notes sent for ${plain.notes} times a point starts, ${told(colours)} for ${colours.notes} with Color on, ${told(off)} with every color off`);
  need(points(colours) === 8 && off.notes === 0, 'motion and the picture\'s colours don\'t go together');
  need(told(plain) >= plain.notes && told(colours) >= colours.notes && told(off) === 0, 'the notes sent are not the notes played');
}
if (fails.length) { console.error(`\nFAIL\n- ${fails.join('\n- ')}`); process.exit(1); }
console.log('\nOK: what moves plays, and nothing else does');
