// One tempo with others in the native apps (roadmap 2.60): native/core/src/clock_in.hpp follows
// another's MIDI clock, clock_out.hpp gives the engine's own. No browser, seconds. The web has no clock, so it is held to the made-up master's own song.
//   steady    20 to 300 beats a minute, each pulse up to so many ms early or late: how far off the beat and the tempo are
//   moves     a tempo that climbs, and one that changes at once: how far off, and how soon it is right again
//   start     from the first beat, at once, though the clock is heard after the sound for it was asked for
//   goes on   Stop, Song Position and Continue
//   silence   a pulled cable: the song goes on as it was going
//   no start  a clock that was running before: its tempo, and no place
//   sent      the engine's own clock: Start, a pulse 24 times a beat with every step on a sixth one, also when the
//             tempo is moved or the sequencer swings, Stop, and the same whatever the host's buffers
//   passed    a second engine that hears the first one's clock plays the same steps at the same moments
//   switched  the sequencer's Sync goes on while another's clock, or its own, leads: its steps are the song's from there on
//   off       with nobody's clock to follow, and with the clock turned off again, the sound is the app's own
//   score     score mode reads the picture where the song is, another's or its own
//   heard     the first beat's pulse is dated for the moment its sound comes out, the limiter's look-ahead included
//   notices   mistakes made on purpose
//   node scripts/native-clock-check.mjs
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { buildEngine, work } from './native/engine.mjs';

const tool = buildEngine({ asserts: true }), fails = [], need = (ok, what) => { if (!ok) fails.push(what); };
let seed = 7;
const rnd = () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296;
const START = 250, GOES_ON = 251, STOP = 252, POSITION = 242, PULSE = 248;
const AHEAD = 0.03, BUFFER = 0.01; // s: the sound asked for now is heard this much later, and for this long

/** When beat `b` is, for a tempo that changes: [from second, tempo, tempo per second]... worked out in small steps. */
function master(seconds, tempoAt, wobble, { from = 0, first = 0 } = {}) {
  const pulses = [], beats = [];
  let beat = first, n = first * 24;
  for (let k = 0; k * 1e-4 < seconds; k++) {
    const t = from + k * 1e-4;
    if (beat * 24 >= n - 1e-9) { pulses.push([t + (rnd() * 2 - 1) * wobble, PULSE, 0, 0]); n++; }
    if (k % 100 === 0) beats.push([t, beat]);
    beat += tempoAt(t) / 60 * 1e-4;
  }
  return { pulses, beatAt: (t) => { const k = Math.min(beats.length - 2, Math.max(0, Math.floor((t - from) / 0.01))), [t0, b0] = beats[k], [t1, b1] = beats[k + 1]; return b0 + (t - t0) / (t1 - t0) * (b1 - b0); } };
}
/** What the engine makes of it, a buffer at a time: [second heard, tempo now, beat]. */
function follow(messages, seconds, from = 0) {
  const all = [...messages.map(([t, ...m], k) => [t, k, `hear ${t} ${m.join(' ')}`]), ...Array.from({ length: Math.round(seconds / BUFFER) }, (_, k) => [k * BUFFER, 1e9, `at ${k * BUFFER + AHEAD}`]).filter(l => l[0] >= from)];
  const said = JSON.parse(execFileSync(tool, ['clock'], { input: all.sort((a, b) => a[0] - b[0] || a[1] - b[1]).map(l => l[2]).join('\n'), encoding: 'utf8', maxBuffer: 1 << 26 }));
  return said.map(([, beat, tempo], k) => ({ t: from + k * BUFFER + AHEAD, beat, tempo }));
}
/** How far off the beat is, in ms, from second `from` to `to`. */
const off = (heard, m, tempoAt, from, to) => heard.filter(h => h.t >= from && h.t < to).map(h => h.beat === null ? Infinity : Math.abs(h.beat - m.beatAt(h.t)) * 60000 / tempoAt(h.t));
const most = (x) => x.reduce((a, b) => Math.max(a, b), 0), ms = (x) => x.toFixed(2);

let seen;
for (const [wobble, limit] of [[0, 0.1], [1, 1.5], [3, 4]]) {
  const worst = [0, 0];
  for (const bpm of [20, 60, 119.7, 174, 300]) {
    const m = master(20, () => bpm, wobble / 1000), h = follow([[-0.001, START, 0, 0], ...m.pulses], 20);
    if (wobble === 1 && bpm === 119.7) seen = { m, h };
    worst[0] = Math.max(worst[0], most(off(h, m, () => bpm, 5, 19.9)));
    worst[1] = Math.max(worst[1], most(h.filter(x => x.t > 3).map(x => Math.abs(x.tempo / bpm - 1) * 100)));
  }
  console.log(`steady      pulses up to ${wobble} ms off: the beat at most ${ms(worst[0])} ms off, the tempo ${worst[1].toFixed(2)} %`);
  need(worst[0] < limit, `pulses ${wobble} ms off put the beat ${ms(worst[0])} ms off`);
  need(worst[1] < (wobble ? wobble * 0.8 : 0.05), `the tempo is ${worst[1]} % off`);
}
{
  const climb = (t) => 90 + Math.max(0, Math.min(60, (t - 4) * 10)), m = master(14, climb, 0.001), h = follow([[-0.001, START, 0, 0], ...m.pulses], 14), far = most(off(h, m, climb, 3, 13.9));
  console.log(`moves       from 90 to 150 in 6 s: at most ${ms(far)} ms off`);
  need(far < 8, `a climbing tempo is ${ms(far)} ms off`);
  for (const [a, b] of [[120, 90], [90, 140], [120, 121]]) {
    const jump = (t) => t < 5 ? a : b, k = master(12, jump, 0.001), j = follow([[-0.001, START, 0, 0], ...k.pulses], 12), far = most(off(j, k, jump, 3, 11.9));
    const o = off(j, k, jump, 5, 11.9), right = 0.01 * (o.findLastIndex(x => x > 3) + 1), back = j.filter((x, n) => n && x.beat < j[n - 1].beat).length;
    console.log(`moves       ${a} to ${b} at once: at most ${ms(far)} ms off, under 3 ms again after ${right.toFixed(2)} s, ${back} steps back`);
    need(far < 60 && right < 1.5 && !back, `${a} to ${b}: ${ms(far)} ms, ${right} s, ${back} steps back`);
  }
}
{
  // The clock ran before Start, which comes a pulse before the first beat.
  const m = master(8, () => 120, 0.001, { from: 2 }), before = master(1.99, () => 120, 0.001), h = follow([...before.pulses, [1.99, START, 0, 0], ...m.pulses], 9);
  const first = h.find(x => x.beat !== null), o = off(h, m, () => 120, 2.6, 9);
  console.log(`start       beat ${first.beat.toFixed(3)} heard ${ms((first.t - 2) * 1000)} ms after it, ${ms(most(o))} ms off from 0.6 s on`);
  need(Math.abs(first.beat) < 1e-9 && first.t - 2 < AHEAD + BUFFER + 0.002 && most(o) < 3, `a start begins at beat ${first.beat}, ${first.t - 2} s late; then ${ms(most(o))} ms off`);
  // Play is pressed 2 s into the song: the first question comes then.
  const joined = follow([...before.pulses, [1.99, START, 0, 0], ...m.pulses], 9, 4), there = most(off(joined, m, () => 120, 4, 9));
  console.log(`start       joined 2 s after it: ${ms(there)} ms off from the first moment on`);
  need(there < 3, `a song joined late is ${ms(there)} ms off`);
  need(h.filter(x => x.t > 1 && x.t < 1.9).every(x => x.beat === null && Math.abs(x.tempo - 120) < 1.5), 'a clock without a start has a place, or no tempo');
  console.log(`no start    ${h.find(x => x.t > 1).tempo.toFixed(1)} beats a minute, no place`);
}
{
  const a = master(4, () => 120, 0.001), b = master(4, () => 120, 0.001, { from: 5, first: a.pulses.length / 24 }), c = master(4, () => 120, 0.001, { from: 10, first: 16 });
  const h = follow([[-0.001, START, 0, 0], ...a.pulses, [4, STOP, 0, 0], [4.99, GOES_ON, 0, 0], ...b.pulses, [9, STOP, 0, 0], [9.5, POSITION, 64, 0], [9.99, GOES_ON, 0, 0], ...c.pulses], 13.9);
  const paused = h.filter(x => x.t > 4.05 && x.t < 4.98).every(x => x.beat === null), on = most(off(h, b, () => 120, 6, 8.9)), at16 = most(off(h, c, () => 120, 11, 13.9));
  console.log(`goes on     after Stop ${paused ? 'no place' : 'STILL MOVING'}; Continue ${ms(on)} ms off; from bar 5 ${ms(at16)} ms off`);
  need(paused && on < 2 && at16 < 2, `Stop and Continue: ${paused}, ${on}, ${at16}`);
}
{
  const m = master(12, () => 120, 0.001), h = follow([[-0.001, START, 0, 0], ...m.pulses.filter(p => p[0] < 4)], 12), o = most(off(h, m, () => 120, 5, 11.9));
  console.log(`silence     8 s after the last pulse ${ms(o)} ms off`);
  need(o < 30, `without pulses it is ${ms(o)} ms off`);
}
// ---- the engine
const SR = 48000, W = 320, H = 180, picture = path.join(work, 'clock.rgba');
fs.writeFileSync(picture, Buffer.from(Array.from({ length: W * H }, (_, i) => { const x = i % W / W, y = Math.floor(i / W) / H; return [130 + 120 * Math.sin(9 * x + 4 * y), 130 + 120 * Math.sin(5 * y - 7 * x + 1), 130 + 120 * Math.cos(11 * x * y + 2), 255]; }).flat()));
let nth = 0;
function play(lines, block) {
  const score = path.join(work, `clock-${nth++}.txt`), out = `${score}.f32`;
  fs.writeFileSync(score, [`block ${block}`, ...lines].join('\n'));
  const said = JSON.parse(execFileSync(tool, ['sound', score, picture, W, H, out], { encoding: 'utf8', maxBuffer: 1 << 26 })), bytes = fs.readFileSync(out);
  fs.rmSync(score); fs.rmSync(out);
  return { ...said, x: new Float32Array(bytes.buffer, bytes.byteOffset, bytes.length / 4) };
}
const set = (all) => Object.entries(all).map(([k, v]) => `set ${k} 0 ${v}`), run = (seconds) => `run ${Math.round(seconds * SR)}`;
const PLAIN = ['begin', ...set({ baseFreq: 110, freqRange: 880, triggerThreshold: 0, glide: 0.001 }), 'fresh'];
const STEPS = [...PLAIN, ...set({ isSequencerEnabled: 1 })], SEQ = [...PLAIN, ...set({ isSynthMatrixEnabled: 0, isDroneSequencerEnabled: 1, droneSequencerSyncToGlobal: 1 })];
const said = (midi) => midi.filter(m => m[1] >= 240).map(([t, ...m]) => [t / 1000, ...m]);
/** The largest distance in ms between two lists of seconds, Infinity when one is longer. */
const apart = (a, b) => a.length === b.length && a.length ? Math.max(...a.map((t, k) => Math.abs(t - b[k]))) * 1000 : Infinity;
const seconds = (list) => list.map(([at]) => at / SR);

const TEMPI = ['play', ...set({ bpm: 120 }), run(4), ...set({ bpm: 87 }), run(4), ...set({ bpm: 150 }), run(3), 'stop', run(0.1)];
for (const [name, patch, swing] of [['scanner', STEPS, 0], ['sequencer', SEQ, 0], ['sequencer, swinging', SEQ, 0.4]]) {
  const h = play(['clock 0 1', ...patch, ...set({ droneSequencerSwing: swing }), 'watch', ...TEMPI], 16), clock = said(h.midi), pulses = clock.filter(m => m[1] === PULSE).map(m => m[0]);
  const all = seconds(name === 'scanner' ? h.scans : h.steps), steps = swing ? all.filter((_, k) => k % 2 === 0) : all, every = swing ? 12 : 6;
  const o = apart(steps, pulses.filter((_, k) => k % every === 0)), order = clock[0][1] === START && clock.at(-1)[1] === STOP && clock.filter(m => m[1] !== PULSE).length === 2;
  const beats = pulses.length / 24, due = (120 * 3.95 + 87 * 4 + 150 * 3) / 60;
  console.log(`sent        ${name}: ${pulses.length} pulses, ${beats.toFixed(2)} beats where ${due.toFixed(2)} are due, ${steps.length} steps at most ${ms(o)} ms from theirs`);
  need(o < 0.4 && order && Math.abs(beats - due) < 0.05, `${name}: steps ${ms(o)} ms from their pulses, ${beats} beats for ${due}, ${order ? '' : 'NOT '}one Start and one Stop`);
}
{
  const at = [64, 471, 4096].map(block => said(play(['clock 0 1', ...STEPS, ...set({ bpm: 133 }), 'play', run(6)], block).midi).filter(m => m[0] < 5.9)), o = [1, 2].map(k => apart(at[0].map(m => m[0]), at[k].map(m => m[0])));
  console.log(`sent        buffers of 64, 471 and 4096: at most ${Math.max(...o).toFixed(4)} ms apart`);
  need(Math.max(...o) < 0.01, `other buffers send another clock: ${o}`);
}
{
  const clock = said(play(['clock 0 1', ...STEPS, ...set({ bpm: 120 }), 'play', run(3.1), 'clock 0 1', run(1)], 128).midi), [stop, position, on, pulse] = clock.slice(clock.findIndex(m => m[1] === STOP)), place = (position[2] | position[3] << 7) / 4;
  console.log(`sent        again at 3.1 s: Continue from beat ${place}, whose pulse comes at ${pulse[0].toFixed(3)} s`);
  need(stop[1] === STOP && position[1] === POSITION && on[1] === GOES_ON && pulse[1] === PULSE && Math.abs(pulse[0] - 0.05 - place / 2) < 1e-4, `told again: ${JSON.stringify([stop, position, on, pulse])}`);
}
{
  // The first engine's clock down a cable, each message up to 1 ms late, to one that makes its sound 30 ms ahead.
  const master = play(['clock 0 1', ...SEQ, 'watch', ...TEMPI], 16), cable = said(master.midi).map(([t, ...m]) => [t + rnd() * 0.001, ...m]);
  const lines = ['clock 1 0', ...SEQ, ...set({ bpm: 200 }), 'watch', 'play'];
  let at = 0;
  for (const [t, ...m] of cable) { const n = Math.max(0, Math.round((t + AHEAD) * SR / 16) * 16 - at); if (n) lines.push(`run ${n}`); at += n; lines.push(`hear ${t} ${m.join(' ')}`); }
  const other = play([...lines, run(0.2)], 16);
  const theirs = master.steps.map(([t, step]) => [t / SR, step]).filter(([t]) => t > 1), ours = other.steps.map(([t, step]) => [t / SR, step]);
  const pairs = theirs.map(([t, step]) => { const near = ours.reduce((a, b) => Math.abs(b[0] - t) < Math.abs(a[0] - t) ? b : a); return [Math.abs(near[0] - t) * 1000, near[1] === step, t]; });
  const calm = pairs.filter(([, , t]) => ![4, 8].some(c => t >= c && t < c + 1)), o = most(calm.map(p => p[0]));
  console.log(`passed      ${pairs.length} steps, ${pairs.filter(p => p[1]).length} the same; at most ${ms(o)} ms apart, and ${ms(most(pairs.map(p => p[0])))} in the second after the tempo leaps`);
  need(pairs.every(p => p[1]) && o < 3 && most(pairs.map(p => p[0])) < 60, `another engine on this one's clock: ${pairs.filter(p => !p[1]).length} other steps, ${ms(o)} ms apart`);
  need(cable.length > 300, 'too short a clock to follow');
}
for (const swing of [0, 0.4]) {
  const FREE = [...SEQ, ...set({ droneSequencerSyncToGlobal: 0, droneSequencerSwing: swing })];
  let h = null;
  try { h = play(['clock 0 1', ...FREE, ...set({ bpm: 133 }), 'watch', 'play', run(3.03), ...set({ droneSequencerSyncToGlobal: 1 }), run(3)], 16); } catch { /* it fell over */ }
  const every = swing ? 12 : 6, beats = h ? said(h.midi).filter(m => m[1] === PULSE).map(m => m[0]).filter((_, k) => k % every === 0).filter(t => t > 3.031) : [];
  const steps = h ? h.steps.filter(([at, step]) => at / SR > 3.031 && !(swing && step & 1)).map(([at]) => at / SR) : [], o = apart(steps, beats);
  console.log(`switched    Sync on at 3.03 s${swing ? ', swinging' : ''}: ${h ? `${steps.length} steps at most ${ms(o)} ms from their pulses` : 'THE ENGINE FALLS OVER'}`);
  need(h && o < 0.4, `Sync switched on while it plays: ${h ? `${steps.length} steps for ${beats.length}, ${ms(o)} ms off` : 'the engine falls over'}`);
}
{
  const free = play([...PLAIN, 'play', run(3)], 512), follows = play(['clock 1 0', ...PLAIN, 'play', run(3)], 512), again = play(['clock 1 1', 'clock 0 0', ...STEPS, 'play', run(3)], 512), own = play([...STEPS, 'play', run(3)], 512);
  const same = (a, b) => a.x.length === b.x.length && a.x.every((v, k) => v === b.x[k]);
  console.log(`off         ${same(free, follows) && same(again, own) ? 'the same samples' : 'ANOTHER SOUND'}, ${said(again.midi).length} messages`);
  need(same(free, follows), 'nobody\'s clock to follow, and another sound'); need(same(again, own) && !said(again.midi).length, 'the clock turned off, and another sound');
  need(!same(free, own), 'two sounds that differ are not told apart');
}

{
  const h = play(['heard 100', 'clock 0 1', ...SEQ, ...Array.from({ length: 64 }, (_, k) => `set droneSequencerVoices.steps ${k} 1`), 'play', run(0.5)], 128), beat = said(h.midi).find(m => m[1] === PULSE)[0], sound = 100 + Math.floor(h.x.findIndex(v => Math.abs(v) > 1e-5) / 2) / SR;
  console.log(`heard       the first sound ${ms((sound - beat) * 1000)} ms after its pulse's date`);
  need(sound - beat > -0.0005 && sound - beat < 0.003, `the first sound comes ${ms((sound - beat) * 1000)} ms after its pulse`);
}

{
  // Score mode, whose playhead crosses the picture in 8 beats, against the song that leads: another's, then the engine's own.
  const SCORE = [...PLAIN, ...set({ soundMode: 'score', scoreSynced: 1, scoreTime: 4, isScaleLocked: 0 })], CROSS = 8;
  // The engine tells its playhead every SHOW samples, so it is held to the song at the last of those.
  const SHOW = 512, shown = (t) => Math.floor((Math.round(t * SR / 16) * 16 - 1) / SHOW) * SHOW / SR;
  const jump = (t) => t < 5 ? 120 : 100, m = master(12, jump, 0.001), at = Array.from({ length: 44 }, (_, k) => 1 + k * 0.25);
  const lines = ['clock 1 0', ...SCORE, 'play'], marks = [[-0.001, START, 0, 0], ...m.pulses].map(([t, ...b]) => [t + AHEAD, `hear ${t} ${b.join(' ')}`]);
  let now = 0;
  for (const [t, line] of [...marks, ...at.map(t => [t, 'playhead'])].sort((a, b) => a[0] - b[0])) { const n = Math.max(0, Math.round(t * SR / 16) * 16 - now); if (n) lines.push(`run ${n}`); now += n; lines.push(line); }
  const away = (told, beat, bpm) => { const d = Math.abs(told - beat / CROSS % 1); return told < 0 ? Infinity : Math.min(d, 1 - d) * CROSS * 60000 / bpm; };
  const told = play([...lines, run(0.1)], 16).told, o = at.map((t, k) => away(told[k], m.beatAt(shown(t)), jump(t))), late = most(o.filter((_, k) => at[k] < 5 || at[k] >= 6));
  const h = play(['clock 0 1', ...SCORE, ...set({ bpm: 120 }), 'play', ...at.flatMap(() => [run(0.25), 'playhead'])], 16), first = said(h.midi).find(x => x[1] === PULSE)[0];
  const own = most(at.map((_, k) => away(h.told[k], (shown((k + 1) * 0.25) - first) * 2, 120)));
  console.log(`score       read at most ${ms(late)} ms from another's song, ${ms(own)} ms from its own pulses`);
  need(late < 6 && own < 4, `score mode is read ${ms(late)} ms from another's song, ${ms(own)} ms from its own pulses`);
}

// ---- notices
need(most(off(seen.h, { beatAt: (t) => seen.m.beatAt(t - 0.005) }, () => 119.7, 3, 19.9)) > 4, 'a beat 5 ms late is not noticed');
need(most(off(follow([[-0.001, START, 0, 0], ...seen.m.pulses.filter((_, k) => k !== 200)], 20), seen.m, () => 119.7, 3, 19.9)) > 15, 'a lost pulse is not noticed');
console.log(fails.length ? `\n${fails.length} failed:\n${fails.join('\n')}` : '\nOK: it keeps another\'s time');
process.exit(fails.length ? 1 : 0);
