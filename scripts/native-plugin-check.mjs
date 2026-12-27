// The native engine as a plug-in in a host (roadmap 2.50): the keys, the pedal and the song's
// tempo and place, native/core/src/host.hpp. No browser, half a minute. What Logic and GarageBand
// themselves see of the plug-in is tried on a Mac: PlugInTests and Apple's auval, in the Apple workflow.
//   app       told of no host, or of one that asks for nothing, it sounds as in the app
//   waits     with the keys, or with the song: exactly nothing before, and nothing left over after
//   prompt    how long after a key its sound begins, beside the delay the host is told of
//   keys      a key or a chord plays what the web's rule (src/midi/keys.ts) set by hand plays: the same
//             pitches for 300 of them, and the same samples for some
//   lies over keys change no setting; a control that is moved after them wins
//   drone     its first voice goes to the key, by the nearest way
//   rings     a key let go of has its own release, one held by the pedal stays, one struck again starts again
//   steps     the scanner's and the drone sequencer's steps against the song's sixteenths, with a changing
//             tempo, a start between two of them, a cycle, and swing
//   switched  a sequencer switched on, or put in time, while the song goes on without it, and a song that jumps
//             again and again: it plays on, on the song's sixteenths where the song leads
//   place     bar 3 of a song is the same whether it was played from bar 1 or from bar 3
//   score     score mode sounds only with a key, which its lowest note goes to, and reads where the song is
//   buffers   asked for 64, 471 or 4096 samples at a time: the same samples, keys and song included
//   notices   mistakes made on purpose
//   node scripts/native-plugin-check.mjs
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { load } from './patch-app.mjs';
import { PATCHES, buildEngine, savedPatch, scoreOf, work } from './native/engine.mjs';
import { apart, db, rms, spectra } from './native/compare.mjs';

const SR = 48000, { keyFromNotes } = load('midi/keys.ts'), { SCALES } = load('lib/perceptual.ts');
const fails = [], need = (ok, what) => { if (!ok) fails.push(what); };
const tool = buildEngine({ asserts: true });

// Something at every place, bright enough for every gate, that is different all over.
const W = 320, H = 180, picture = path.join(work, 'picture.rgba');
fs.writeFileSync(picture, Buffer.from(Array.from({ length: W * H }, (_, i) => { const x = i % W / W, y = Math.floor(i / W) / H; return [130 + 120 * Math.sin(9 * x + 4 * y), 130 + 120 * Math.sin(5 * y - 7 * x + 1), 130 + 120 * Math.cos(11 * x * y + 2), 255]; }).flat()));
let nth = 0;
function play(lines, block = 512) {
  const score = path.join(work, `plugin-${nth++}.txt`), out = `${score}.f32`;
  fs.writeFileSync(score, [`block ${block}`, ...lines].join('\n'));
  const said = JSON.parse(execFileSync(tool, ['sound', score, picture, W, H, out], { encoding: 'utf8', maxBuffer: 1 << 26 }));
  const bytes = fs.readFileSync(out);
  fs.rmSync(score); fs.rmSync(out);
  return { x: new Float32Array(bytes.buffer, bytes.byteOffset, bytes.length / 4), ...said };
}
const ALWAYS = 0, KEYS = 1, SONG = 2;
const patch = (name) => { const p = PATCHES.find(one => one.name === name) ?? PATCHES[0]; return scoreOf(savedPatch(p)); };
const set = (all) => Object.entries(all).map(([k, v]) => `set ${k} 0 ${v}`);
const on = (...notes) => notes.map(n => `key 144 ${n} 100`), off = (...notes) => notes.map(n => `key 128 ${n} 0`);
const run = (seconds) => `run ${Math.round(seconds * SR)}`;
// Plain: every point its own free voice, no effects, short envelopes.
const PLAIN = ['begin', ...set({ baseFreq: 110, freqRange: 880, triggerThreshold: 0, glide: 0.001 }), ...Array.from({ length: 16 }, (_, i) => [`set adsr.attack ${i} 0.03`, `set adsr.release ${i} 0.2`]).flat(), 'fresh', 'play'];
const STEPPED = [...PLAIN, ...set({ isSequencerEnabled: 1 })];
const same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
const cut = ({ x }, from, to) => x.subarray(Math.round(from * SR) * 2, Math.round(to * SR) * 2);
const most = (x) => x.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
/** The notes that pitches are nearest to, 0 to 11. */
const notesIn = (told) => told.filter(hz => hz > 0).map(hz => (Math.round(69 + 12 * Math.log2(hz / 440)) + 120) % 12);
const near = (a, b, by) => Math.abs(a - b) <= by;

// ---------- app ----------
{
  const a = play([...PLAIN, run(1)]), b = play([`host ${ALWAYS} 0 0`, ...PLAIN, run(1)]);
  need(most(a.x) > 0.01 && same(a.x, b.x), 'a host that asks for nothing changes the sound');
  console.log('app       the same samples with a host that asks for nothing');
}

// ---------- waits, prompt ----------
{
  const a = play([`host ${KEYS} 1 1`, ...PLAIN, run(0.5), ...on(57), run(1), ...off(57), run(6)]);
  const before = most(cut(a, 0, 0.5)), during = db(rms(cut(a, 0.8, 1.5))), after = most(cut(a, 7, 7.5));
  need(before === 0, `it sounds before a key: ${before}`);
  need(during > -40, `a key is not heard: ${during.toFixed(1)} dB`);
  need(after === 0 || db(after) < -100, `something is left after the key: ${db(after).toFixed(1)} dB`);
  const first = a.x.findIndex(v => Math.abs(v) > 1e-7) / 2 - 0.5 * SR, delay = a.delay * SR;
  need(first <= delay + 0.02 * SR && first > delay - 256, `the sound begins ${first} samples after its key, with a delay of ${delay}`);
  const s = play([`host ${SONG} 1 1`, ...PLAIN, ...on(57), 'song 120 0 0', run(0.5), 'song 120 0 1', run(1), 'song 120 2 0', run(6)]);
  need(most(cut(s, 0, 0.5)) === 0, 'it sounds before the song moves');
  need(db(rms(cut(s, 0.8, 1.5))) > -40, 'the song is not heard');
  need(db(most(cut(s, 7, 7.5))) < -100, 'something is left after the song');
  console.log(`waits     nothing before a key or the song, ${during.toFixed(1)} dB during, nothing after`);
  console.log(`prompt    the sound begins ${(first / SR * 1000).toFixed(1)} ms after its key, of which the host is told ${(delay / SR * 1000).toFixed(1)}`);
}

// ---------- keys ----------
{
  let seed = 7;
  const dice = (n) => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return Math.floor(seed / 65536) % n; };
  const asked = Array.from({ length: 300 }, (_, i) => { const low = 21 + dice(80), notes = [low]; for (let k = 0; k < (i % 3 ? 2 + dice(3) : 0); k++) notes.push(low + 1 + dice(20)); return [...new Set(notes)].filter(n => n < 128); });
  const names = Object.keys(SCALES);
  const byHand = (notes) => { const key = keyFromNotes(notes, notes.at(-1)); return set({ baseFreq: key.freq, rootNoteIndex: key.root, isScaleLocked: 1, scaleName: key.scale ?? 'Blues' }); };
  // Each from a fresh start, because a pitch leans on the one before it.
  const START = ['begin', 'fresh', 'stop', run(0.05), 'play'];
  const host = play([`host ${ALWAYS} 1 0`, ...PLAIN, 'set scaleName 0 Blues', ...asked.flatMap(notes => [...on(...notes), ...START, run(0.1), 'pitches', ...off(...notes)])]);
  const hand = play([...PLAIN, ...asked.flatMap(notes => ['begin', ...byHand(notes), 'end', ...START, run(0.1), 'pitches'])]);
  const alike = asked.filter((_, i) => host.told[i].every((hz, k) => near(hz, hand.told[i][k], 1e-3 * hz)));
  need(alike.length === asked.length, `${asked.length - alike.length} of ${asked.length} keys and chords play other pitches than the web's rule`);
  need(hand.told.every(t => t.some(hz => hz > 0)) && new Set(hand.told.map(String)).size > 60, 'the keys measure nothing');
  for (const notes of [[48], [60, 64, 67], [62, 65, 69, 72]]) {
    const a = play([`host ${ALWAYS} 1 0`, ...PLAIN, 'set scaleName 0 Blues', ...on(...notes), run(1)]), b = play([...PLAIN, ...byHand(notes), run(1)]);
    need(same(a.x, b.x), `the keys ${notes} sound otherwise than the same set by hand: ${apart(a.x, b.x).toFixed(1)} dB`);
  }
  console.log(`keys      ${alike.length} of ${asked.length} keys and chords as the web's rule has them, in ${names.length} scales`);
  // A finger back from D to the C under it; a chord let go of finger by finger stays what it was.
  const legato = play([`host ${KEYS} 1 0`, ...PLAIN, 'set scaleName 0 Blues', ...on(60), run(0.3), 'pitches', ...on(62), run(0.3), 'pitches', ...off(62), run(0.3), 'pitches']);
  // C, then D, then C again, in the scale of each.
  const [c, d, back] = legato.told.map(notesIn), fits = (notes, root) => notes.length > 4 && notes.every(n => SCALES.Blues.includes((n - root + 12) % 12));
  need(fits(c, 0) && fits(d, 2) && !fits(d, 0) && fits(back, 0) && !fits(back, 2), 'a finger that goes back to the key under it does not play that key');
  const chord = play([`host ${KEYS} 1 0`, ...PLAIN, ...on(62, 65, 69), run(0.3), ...off(62), run(0.02), ...off(69), run(0.02), 'pitches']);
  const minor = SCALES[keyFromNotes([62, 65, 69], 62).scale].map(n => (n + 2) % 12);
  need(notesIn(chord.told[0]).length > 4 && notesIn(chord.told[0]).every(n => minor.includes(n)), 'a chord let go of finger by finger turns into another');
}

// ---------- lies over ----------
{
  const KEPT = ['baseFreq', 'rootNoteIndex', 'scaleName', 'isScaleLocked', 'bpm', 'droneVoices.freq', 'isDroneEnabled'].map(k => `tell ${k}`);
  const a = play([`host ${KEYS} 1 1`, ...PLAIN, 'set isDroneEnabled 0 1', 'song 93 0 1', ...KEPT, run(0.1), ...on(61, 65, 68), run(0.3), ...KEPT, ...off(61, 65, 68), run(0.3), ...KEPT]);
  const n = KEPT.length;
  need([1, 2].every(k => String(a.told.slice(k * n, (k + 1) * n)) === String(a.told.slice(0, n))), 'keys or a tempo change the settings that a song saves');
  const moved = ['set baseFreq 0 200', 'set rootNoteIndex 0 3', 'set isScaleLocked 0 1', 'set scaleName 0 Major'];
  const b = play([`host ${ALWAYS} 1 0`, ...PLAIN, ...on(60), run(0.3), ...off(60), ...moved, run(0.5), 'pitches']);
  need(notesIn(b.told[0]).every(n => [3, 5, 7, 8, 10, 0, 2].includes(n)) && notesIn(b.told[0]).some(n => n === 3 || n === 8 || n === 10), 'a control moved after the keys does nothing');
  console.log(`lies over ${n} settings as they were after keys and a tempo; a control moved later wins`);
}

// ---------- drone ----------
{
  const loudest = (x) => { const s = spectra(x), size = 1025, sum = new Float64Array(size); s.forEach((v, i) => { sum[i % size] += v; }); return sum; };
  // One sine, up where 23 Hz to a bin tells the notes apart.
  const DRONE = ['begin', ...set({ isSynthMatrixEnabled: 0, isDroneEnabled: 1, droneFilterCutoff: 20000, droneSpread: 0 }), ...[0, 1, 2, 3].flatMap(i => [`set droneVoices.freq ${i} ${880 * (i ? 1.5 : 1)}`, `set droneVoices.volume ${i} ${i ? 0 : 1}`, `set droneVoices.type ${i} sine`, `set droneVoices.adsr.attack ${i} 0.02`]), 'fresh', 'play'];
  const told = [];
  for (const [note, hz] of [[57, 880], [60, 1046.5], [64, 659.26], [43, 783.99], [50, 1174.66], [51, 622.25]]) {
    const a = play([`host ${KEYS} 1 0`, ...DRONE, ...on(note), run(2)]), s = loudest(cut(a, 0.5, 2)), at = s.indexOf(Math.max(...s)) * SR / 2048;
    need(near(at, hz, 13), `the drone is at ${at.toFixed(0)} Hz for the key ${note}, not at ${hz}`);
    told.push(`${note}: ${at.toFixed(0)}`);
  }
  console.log(`drone     loudest at (Hz) ${told.join(', ')}`);
}

// ---------- rings ----------
{
  const long = Array.from({ length: 16 }, (_, i) => `set adsr.release ${i} 4`), level = (a, at) => db(rms(cut(a, at, at + 0.1)));
  const short = play([`host ${KEYS} 1 0`, ...PLAIN, ...on(60), run(0.5), ...off(60), run(2)]), rung = play([`host ${KEYS} 1 0`, ...PLAIN, ...long, ...on(60), run(0.5), ...off(60), run(2)]);
  need(level(rung, 1.2) - level(short, 1.2) > 20, `a long release is no longer than a short one: ${level(rung, 1.2).toFixed(1)} and ${level(short, 1.2).toFixed(1)} dB`);
  const held = play([`host ${KEYS} 1 0`, ...PLAIN, 'key 176 64 127', ...on(60), run(0.5), ...off(60), run(1), 'key 176 64 0', run(2)]);
  need(level(held, 1.2) - level(held, 0.4) > -6 && level(held, 3) < -100, 'the pedal does not hold a note, or never lets go');
  console.log(`rings     0.7 s after the key ${level(rung, 1.2).toFixed(1)} dB with a long release, ${level(short, 1.2).toFixed(1)} with a short one`);
  const steps = play([`host ${KEYS} 1 0`, ...STEPPED, 'watch', ...on(60), run(1.03), ...off(60), ...on(60), run(0.02)], 16);
  need(steps.scans.filter(([at]) => at > 1.03 * SR).length === 1, 'a key struck again does not start a step');
}

// ---------- steps ----------
/** A song in pieces: [tempo, beat it begins at, seconds]; and when each of its sixteenths falls, in samples. */
function song(pieces, swing = 0) {
  const lines = [], due = [];
  let clock = 0;
  for (const [tempo, from, seconds] of pieces) {
    const n = Math.round(seconds * SR), to = from + n / SR * tempo / 60;
    lines.push(`song ${tempo} ${from} 1`, `run ${n}`);
    for (let k = Math.ceil(from * 4 - 1 - 1e-3); k / 4 < to; k++) { const at = clock + ((k + (k & 1 ? swing : 0)) / 4 - from) * 60 / tempo * SR; if (at > clock - 0.5 && at < clock + n - 0.5) due.push([at, ((k % 16) + 16) % 16]); }
    clock += n;
  }
  return { lines, due };
}
const ramp = Array.from({ length: 40 }, (_, k) => 90 + 2 * k).reduce((all, tempo) => { const [t, b, s] = all.at(-1) ?? [0, 0, 0]; return [...all, [tempo, b + s * t / 60, 0.1]]; }, []);
const songs = {
  'on the beat': [[120, 0, 4]], 'from between two steps': [[137.3, 3.1, 4]], 'a tempo that climbs': ramp,
  'a cycle of one bar': [[126, 8, 60 / 126 * 4], [126, 8, 60 / 126 * 4], [126, 8, 60 / 126 * 4]], 'before the first bar': [[100, -2, 4]],
};
const SEQ = [...PLAIN, ...set({ isSynthMatrixEnabled: 0, isDroneSequencerEnabled: 1, droneSequencerSyncToGlobal: 1, bpm: 77 })];
/** The largest distance in ms between what was heard and what was due, or null when there are others. */
function late(found, due) { return found.length === due.length ? Math.max(...found.map(([at], i) => Math.abs(at - due[i][0]))) / SR * 1000 : null; }
for (const [name, pieces] of Object.entries(songs)) {
  const BLOCK = 16, { lines, due } = song(pieces);
  const a = play([`host ${SONG} 1 1`, ...STEPPED, 'watch', ...lines], BLOCK), s = play([`host ${SONG} 1 1`, ...SEQ, 'watch', ...lines], BLOCK);
  const scanner = late(a.scans, due), sequencer = late(s.steps, due);
  need(scanner !== null && scanner < 0.4, `${name}: the scanner's steps are ${scanner === null ? `${a.scans.length}, not ${due.length}` : `${scanner.toFixed(2)} ms off`}`);
  need(sequencer !== null && sequencer < 0.4, `${name}: the sequencer's steps are ${sequencer === null ? `${s.steps.length}, not ${due.length}` : `${sequencer.toFixed(2)} ms off`}`);
  need(s.steps.every(([, step], i) => step === due[i]?.[1]), `${name}: the sequencer plays other steps than the song's`);
  console.log(`steps     ${name.padEnd(24)} ${due.length} steps, at most ${scanner?.toFixed(2)} ms off, the sequencer's ${sequencer?.toFixed(2)}`);
}
{
  const { lines, due } = song([[120, 0.5, 4]], 0.4), s = play([`host ${SONG} 1 1`, ...SEQ, ...set({ droneSequencerSwing: 0.4 }), 'watch', ...lines], 16), off = late(s.steps, due);
  need(off !== null && off < 0.4, `with swing the sequencer's steps are ${off?.toFixed(2)} ms off`);
  // The scanner's follow the sequencer's when both step.
  const both = play([`host ${SONG} 1 1`, ...STEPPED, ...set({ isDroneSequencerEnabled: 1, droneSequencerSyncToGlobal: 1, droneSequencerSwing: 0.4 }), 'watch', ...lines], 16), along = late(both.scans, due);
  need(along !== null && along < 0.4, `beside a swinging sequencer the scanner's steps are ${along === null ? `${both.scans.length}, not ${due.length}` : `${along.toFixed(2)} ms off`}`);
  console.log(`steps     ${'with swing'.padEnd(24)} ${due.length} steps, at most ${off?.toFixed(2)} ms off, the scanner's beside them ${along?.toFixed(2)}`);
  // A key between two steps: at once, then with the song.
  const live = play([`host ${KEYS} 1 1`, ...STEPPED, 'watch', 'song 120 0 1', run(0.07), ...on(60), run(1)], 16), at = live.scans.map(([t]) => t / SR);
  need(near(at[0], 0.07, 0.001) && at.slice(1).every((t, i) => near(t, 0.25 + 0.125 * i, 0.001)), `a key between two steps plays at ${at.slice(0, 3).map(t => t.toFixed(3))}`);
  const free = play([`host ${KEYS} 1 1`, ...STEPPED, 'watch', 'song 150 0 0', run(0.07), ...on(60), run(1)], 16).scans.map(([t]) => t / SR);
  need(free.every((t, i) => near(t, 0.07 + 0.1 * i, 0.001)) && free.length === 10, `with the song standing, a key's steps are at ${free.slice(0, 3).map(t => t.toFixed(3))}`);
}

// ---------- switched ----------
{
  /** What a score plays, or null when the engine falls over. */
  const lives = (lines, block) => { try { return play(lines, block); } catch { return null; } };
  // Sync goes on 1.9 s into a song that is at beat 3 or at bar 200.
  const FREE = [...SEQ, ...set({ droneSequencerSyncToGlobal: 0 })], ON = Math.round(1.9 * SR), worst = [];
  const joins = (from, block) => { const pieces = [[137.3, from, 1.9], [137.3, from + 1.9 * 137.3 / 60, 2]], [before, after] = pieces.map(p => song([p]).lines); return [lives([`host ${SONG} 1 1`, ...FREE, 'watch', ...before, ...set({ droneSequencerSyncToGlobal: 1 }), ...after], block), song(pieces).due.filter(([at]) => at > ON)]; };
  for (const from of [3.1, 800]) {
    const [s, due] = joins(from, 16), found = s?.steps.filter(([at]) => at > ON + 16) ?? [], off = late(found, due);
    worst.push(off ?? Infinity);
    need(off !== null && off < 0.4 && found.every(([, step], i) => step === due[i][1]), `Sync switched on at beat ${from}: ${s ? `${found.length} steps for ${due.length}, ${off?.toFixed(2)} ms off` : 'the engine falls over'}`);
  }
  const large = [471, 4096].filter(block => !joins(800, block)[0]);
  need(!large.length, `Sync switched on in buffers of ${large}: the engine falls over`);
  console.log(`switched  Sync on while it plays: at most ${Math.max(...worst).toFixed(2)} ms off the song from there on`);
  // The steps go on beside a song that does not lead, at every moment between two scans.
  const moments = Array.from({ length: 16 }, (_, k) => 48000 + 50 * k), fell = moments.filter(at => !lives([`host ${ALWAYS} 0 0`, ...PLAIN, `run ${at}`, ...set({ isSequencerEnabled: 1 }), 'run 24000']));
  need(!fell.length, `the scanner's steps switched on beside a song: the engine falls over at ${fell.length} of ${moments.length} moments`);
  // A song that is moved again and again within the 10 ms that a scan looks ahead.
  const jumps = [2, 3, 4, 6].map(times => lives([`host ${ALWAYS} 0 1`, ...PLAIN, 'song 120 0 1', 'run 20000', ...Array.from({ length: times }, (_, k) => [`song 120 ${100 * (k + 1)} 1`, 'run 17']).flat(), 'run 5000'], 512));
  need(jumps.every(j => j && most(j.x) > 0.01 && j.x.every(Number.isFinite)), `a song that jumps again and again: ${jumps.map(j => (j ? most(j.x).toFixed(3) : 'falls over'))}`);
  console.log(`switched  the scanner's steps on at ${moments.length - fell.length} of ${moments.length} moments, a song that jumps ${jumps.filter(Boolean).length} of ${jumps.length} times: it plays on`);
}

// ---------- place ----------
for (const [name, more] of [['in steps', { isSequencerEnabled: 1 }], ['in steps, speed with the tempo', { isSequencerEnabled: 1, isScanSpeedSynced: 1 }], ['free', {}]]) {
  const bars = (from, n) => song([[120, from, n * 2]]).lines;
  const all = play([`host ${SONG} 1 1`, ...PLAIN, ...set({ scanSpeed: 0.37, ...more }), 'watch', ...bars(0, 4)], 16), part = play([`host ${SONG} 1 1`, ...PLAIN, ...set({ scanSpeed: 0.37, ...more }), 'watch', ...bars(8, 2)], 16);
  const later = all.scans.filter(([at]) => at > 4 * SR - 8), there = part.scans;
  const least = Math.min(later.length, there.length), most = Math.max(...Array.from({ length: least }, (_, i) => { const d = Math.abs(later[i][1] - there[i][1]); return Math.min(d, 1 - d); }));
  need(least > 20 && Math.abs(later.length - there.length) <= 1 && most < 0.012, `${name}: bar 3 played from there is ${most.toFixed(3)} of the picture away, ${later.length} and ${there.length} scans`);
  console.log(`place     ${name.padEnd(30)} bar 3 is at most ${most.toFixed(4)} of the picture from where it is played from bar 1`);
}

// ---------- score ----------
{
  const SCORE = [...PLAIN, ...set({ soundMode: 'score', scoreSynced: 1, scoreTime: 4, scoreLow: 880, scoreOctaves: 1, isScaleLocked: 0, triggerThreshold: 0 })];
  const a = play([`host ${KEYS} 1 1`, ...SCORE, 'playhead', run(0.5), 'playhead', ...on(60), run(0.5), 'playhead', ...off(60), 'song 120 0 0', run(0.3), 'playhead', ...on(60), run(0.02), 'playhead', ...off(60), run(3)]);
  need(most(cut(a, 0, 0.5)) === 0 && a.told[1] === -1, 'score mode sounds before a key');
  need(db(rms(cut(a, 0.6, 1))) > -40 && a.told[2] > 0.05, 'a key is not heard in score mode');
  need(a.told[3] === -1 && a.told[4] >= 0 && a.told[4] < 0.02, `a new key does not begin the score again: ${a.told.slice(3)}`);
  need(db(most(cut(a, 4, 4.3))) < -100, 'something is left of the score after its key');
  // The key nearest to the lowest note, A5: C6 over it, G5 under it. 23 Hz to a bin, so well up.
  const lowest = [];
  for (const [note, hz] of [[60, 1046.5], [55, 783.99], [46, 932.33]]) {
    const s = play([`host ${KEYS} 1 0`, ...SCORE, 'set scaleName 0 Major', ...on(note), run(3)]), sum = new Float64Array(1025);
    spectra(cut(s, 0.5, 3)).forEach((v, i) => { sum[i % 1025] += v; });
    const first = sum.findIndex((v, i) => i > 2 && v > Math.max(...sum) / 3) * SR / 2048;
    need(near(first, hz, 26), `with the key ${note} the score begins at ${first.toFixed(0)} Hz, not at ${hz}`);
    lowest.push(`${note}: ${first.toFixed(0)}`);
  }
  const from = (beat, seconds) => play([`host ${SONG} 1 1`, ...SCORE, ...song([[120, beat, seconds]]).lines, 'playhead'], 16).told.at(-1);
  const whole = from(0, 5.3), later = from(8, 1.3);
  need(whole > 0.3 && near(whole, later, 0.002), `bar 3's score is read at ${later} from there, at ${whole} from bar 1`);
  console.log(`score     begins at (Hz) ${lowest.join(', ')}; bar 3 read at ${later.toFixed(4)} from there, ${whole.toFixed(4)} from bar 1`);
}

// ---------- buffers ----------
{
  const rack = PATCHES.find(p => p.settings.rack)?.name, step = PATCHES.find(p => p.settings.isSequencerEnabled)?.name;
  for (const name of [PATCHES[0].name, rack, step]) {
    const score = [`host ${KEYS} 1 1`, 'begin', ...patch(name), 'fresh', ...set({ isDroneEnabled: 1, isDroneSequencerEnabled: 1, droneSequencerSyncToGlobal: 1 }), 'play',
      'song 121 0.3 1', 'run 7001', ...on(60, 63, 67), 'run 40003', ...off(60), 'run 1111', ...off(63, 67), 'run 9000', ...on(50), 'song 97 4 1', 'run 50021', ...off(50), 'song 97 4 0', 'run 30000'];
    const [a, b, c] = [64, 471, 4096].map(block => play(score, block));
    // The song's beat is told once a buffer, so a sum of small steps differs by a rounding: that must stay far under hearing.
    const worst = Math.max(apart(b.x, a.x), apart(c.x, a.x));
    need(most(a.x) > 0.01 && worst < -100, `${name}: other buffers give another sound, ${worst.toFixed(1)} dB`);
    console.log(`buffers   ${name.padEnd(20)} 64, 471 and 4096: ${same(a.x, b.x) && same(a.x, c.x) ? 'the same samples' : `${worst.toFixed(0)} dB apart`}`);
  }
}

// ---------- notices ----------
{
  const { lines } = song([[120, 0, 2]]), wrong = song([[121, 0, 2]]).due;
  const a = play([`host ${SONG} 1 1`, ...STEPPED, 'watch', ...lines], 16), off = late(a.scans, wrong);
  need(off === null || off > 5, 'a tempo that is 1 BPM out goes unnoticed');
  const deaf = play([`host ${SONG} 1 0`, ...STEPPED, ...set({ bpm: 90 }), 'watch', ...lines], 16);
  need(late(deaf.scans, song([[120, 0, 2]]).due) === null, 'an engine that does not follow the tempo goes unnoticed');
  const b = play([`host ${ALWAYS} 0 0`, ...PLAIN, ...on(60, 64, 67), run(1)]), c = play([`host ${ALWAYS} 1 0`, ...PLAIN, ...on(60, 64, 67), run(1)]);
  need(!same(b.x, c.x), 'keys that pick nothing go unnoticed');
  console.log(`notices   a tempo 1 BPM out, a tempo not followed, keys that pick nothing`);
}

if (fails.length) { console.error(`\n${fails.map(f => `FAIL  ${f}`).join('\n')}`); process.exit(1); }
console.log('\nThe engine follows a host\'s keys and song.');
