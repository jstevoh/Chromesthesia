// The native Rack (native/core/src/rack*) against the web's (src/rack), roadmap 2.44, no
// browser: both take the same notes and settings and their samples are set side by side.
//   engine    each instrument, the eleven patches, cables, bed, a change of patch, release
//   bank      the four voices the drone and the sequencer use, under an LFO, and changed as they sound
//   section   a voice changing between its oscillator and the Rack: no click, and it ends silent;
//             and from one instrument to another: no click
//   again     Stop and Play: nothing of the last notes comes back
//   buffers   the parts asked for 64, 471 or 4096 samples at a time: the same samples
//   notices   a wander seeded differently, a dial 2 % out, a note 5 ms late, a cable left out
//   load      the share of the time there is that sixteen held voices take
// The scanner playing the Rack, through the whole engine, is in native-sound-check.mjs.
//   node scripts/native-rack-check.mjs
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { load } from './patch-app.mjs';
import { PATCHES, buildEngine, savedPatch, scoreOf, work } from './native/engine.mjs';
import { apart, db, rms } from './native/compare.mjs';

const { RackEngine } = load('rack/engine.ts'), { VoiceBank, DRONE_DIALS, SEQ_DIALS } = load('rack/bank.ts');
const { RACK_DEFAULT, RACK_MODELS: MODELS } = load('rack/settings.ts'), { CABLE_FROM, CABLE_TO } = load('rack/cables.ts');
const SR = 48000, BLOCK = 128, SECONDS = 4, N = SR * SECONDS;
// The web shares the room among its voices once it has played a block, and the engine as it
// starts one, so that no sound is held back. One voice on its own differs only by where a note
// that falls inside a block starts to move across the room; a bank does neither.
const LIMIT = -40, ALONE = -55, SAME = -110;
const fails = [], need = (ok, what) => { if (!ok) fails.push(what); };
const tool = buildEngine();

const DIALS = ['timbre', 'tone', 'attack', 'decay', 'hold', 'body', 'drift', 'level', 'strum', 'space', 'size', 'shimmer', 'echo', 'echoTime', 'echoFeedback'];
const nth = (m) => (MODELS.includes(m) ? MODELS.indexOf(m) : MODELS.length); // the last is none
const dialsLine = (s) => `dials ${nth(s.model)} ${nth(s.bed)} ${DIALS.map(k => s[k]).join(' ')} ${s.rate ?? 0.45} ${(s.cables ?? []).map(c => `${CABLE_FROM.indexOf(c.from)} ${CABLE_TO.indexOf(c.to)} ${c.amount}`).join(' ')}`;
const line = (what) => what.set ? dialsLine(what.set) : what.models ? [dialsLine({ ...RACK_DEFAULT, ...what.dials }), `models ${what.models.map(nth).join(' ')}`].join('\n')
  : what.play ? `play ${['at', 'voice', 'hz', 'level', 'bright', 'pan', 'open', 'strike'].map(k => +what.play[k]).join(' ')}` : what.bend ? `bend ${what.bend.hz} ${what.bend.cents}` : what.release ? 'release' : what;

let files = 0;
/** `story` is [seconds, what] in time order, each on a block. */
function native(part, story, { block = 512 } = {}) {
  const lines = [part, `block ${block}`];
  let from = 0;
  for (const [at, what] of [...story, [SECONDS, '']]) { const to = Math.round(at * SR / BLOCK) * BLOCK; if (to > from) lines.push(`run ${to - from}`); from = to; lines.push(line(what)); }
  const n = ++files, score = path.join(work, `r${n}.txt`), out = path.join(work, `r${n}.f32`);
  fs.writeFileSync(score, lines.join('\n'));
  const { load } = JSON.parse(execFileSync(tool, ['rack', score, out])), data = fs.readFileSync(out);
  fs.rmSync(out);
  return { x: new Float32Array(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength)), load };
}
function web(part, story) {
  const engine = part === 'engine', it = engine ? new RackEngine(SR) : new VoiceBank(SR), channels = engine ? 2 : 4;
  const out = Array.from({ length: channels }, () => new Float32Array(BLOCK)), x = new Float32Array(N * channels), left = [...story];
  for (let i = 0; i < N; i += BLOCK) {
    while (left.length && Math.round(left[0][0] * SR / BLOCK) * BLOCK <= i) {
      const [, what] = left.shift();
      if (!engine) it.take(what); else if (what.set) it.set(what.set); else if (what.play) it.push(what.play); else it.release();
    }
    if (engine) it.process(out[0], out[1], BLOCK, i / SR); else it.process(out, BLOCK, i / SR);
    for (let k = 0; k < BLOCK; k++) for (let c = 0; c < channels; c++) x[(i + k) * channels + c] = out[c][k];
  }
  return x;
}
/** Two of a bank's four channels, as left and right. */
const pair = (x, from) => { const out = new Float32Array(x.length / 2); for (let i = 0; i < out.length / 2; i++) { out[2 * i] = x[4 * i + from]; out[2 * i + 1] = x[4 * i + from + 1]; } return out; };
/** How far under `b` the samples of a - b are, in dB. */
const gap = (a, b) => { let d = 0, s = 0; for (let i = 0; i < b.length; i++) { d += (a[i] - b[i]) ** 2; s += b[i] ** 2; } return 10 * Math.log10(d / s + 1e-20); };

const note = (o) => ({ play: { at: 0, voice: 0, hz: 220, level: 0.6, bright: 0.6, pan: 0, open: true, strike: true, ...o } });
/** Many voices, struck between blocks and let go, each at a pace of its own. */
const busy = (count = 16) => {
  const out = [];
  for (let voice = 0; voice < count; voice += count > 8 ? 3 : 1) for (let k = 0, at = 0.011 + voice * 0.0137; at < SECONDS - 1; k++, at += 0.45 + voice / 37) {
    const same = { voice, hz: 900 * 0.86 ** (voice * 16 / count) * (k % 3 ? 1 : 1.122), bright: (voice * 5 + k * 3) % 11 / 10, pan: voice / 8 - 1 };
    out.push([0, note({ ...same, at })], [0, note({ ...same, at: at + 0.3, open: false, strike: false })]);
  }
  return out;
};
const rackOf = (name) => PATCHES.find(p => p.name === name).settings.rack, racks = PATCHES.filter(p => p.settings.rack);
need(racks.length >= 11, 'the Rack patches are missing');

console.log('engine                        apart   alone');
const engines = {
  ...Object.fromEntries(racks.map(p => [p.name, [[0, { set: p.settings.rack }], ...busy()]])),
  ...Object.fromEntries(MODELS.map(model => [`${model}, held and dry`, [[0, { set: { ...RACK_DEFAULT, model, hold: 0.8, space: 0, echo: 0 } }], ...busy()]])),
  'every dial patched': [[0, { set: { ...RACK_DEFAULT, model: 'ladder', bed: 'string', hold: 0.5, shimmer: 0.3, rate: 0.8, cables: [['steps', 'hold'], ['note', 'body'], ['light', 'shimmer'], ['slow', 'space']].map(([from, to]) => ({ from, to, amount: 0.6 })) } }], ...busy()],
  'a new patch': [[0, { set: rackOf('Krell Garden') }], ...busy(), [1.6, { set: rackOf('Bowed Horizon') }], [2.4, { set: rackOf('Low Gate Garden') }]],
  'let go': [[0, { set: rackOf('Slow Voltage') }], ...busy(), [1.5, { release: true }]],
};
for (const [name, story] of Object.entries(engines)) {
  const ref = web('engine', story), own = native('engine', story).x, all = apart(own, ref);
  // One voice on its own: nothing shares its room, so the samples themselves must match.
  const one = story.filter(([, w]) => !w.play || w.play.voice === (name.includes('bed') ? 15 : 3)), alone = gap(native('engine', one).x, web('engine', one));
  console.log(`  ${name.padEnd(26)} ${all.toFixed(1).padStart(6)}  ${alone.toFixed(0).padStart(6)}`);
  need(db(rms(ref)) > -60, `${name}: the web is silent, so nothing is compared`);
  need(own.every(Number.isFinite), `${name}: not a number`);
  need(all < LIMIT, `${name}: ${all.toFixed(1)} dB apart, over ${LIMIT}`);
  need(alone < ALONE, `${name}: one voice alone is ${alone.toFixed(1)} dB apart, over ${ALONE}`);
}

console.log('bank                          apart');
const four = (model) => [model, model, model, model], struck = [[0, { play: { ...note({ voice: 0, at: 0.2 }).play } }]];
const banks = {
  ...Object.fromEntries(MODELS.map(model => [`${model}, held, bent`, [[0, { models: four(model), dials: DRONE_DIALS }], [0, { bend: { hz: 0.7, cents: 40 } }], ...[0, 1, 2, 3].map(voice => [0, note({ voice, hz: 82.41 * 1.5 ** voice, bright: 0.7 })]), [1.5, note({ voice: 1, at: 1.5, hz: 98, strike: false })]]])),
  ...Object.fromEntries(MODELS.map(model => [`${model}, struck`, [[0, { models: four(model), dials: SEQ_DIALS }], ...busy(4)]])),
  'mixed, one silent': [[0, { models: ['bell', null, 'string', 'fold'], dials: { ...SEQ_DIALS, cables: [{ from: 'steps', to: 'timbre', amount: 0.5 }] } }], ...struck, ...busy(4), [2, { models: ['ladder', 'fold', null, 'fold'], dials: DRONE_DIALS }]],
  // What sounds fades out first, and notes meanwhile wait.
  'changed as they sound': [[0, { models: MODELS, dials: DRONE_DIALS }], ...busy(4), [1, { models: [...MODELS].reverse(), dials: SEQ_DIALS }], [1.005, note({ voice: 1, at: 1.01, hz: 330 })], [1.5, { models: [null, 'fold', 'bell', 'bell'], dials: DRONE_DIALS }],
    [2, { models: MODELS, dials: DRONE_DIALS }], [2.01, { models: [null, 'fold', 'bell', 'bell'], dials: SEQ_DIALS }], [2.5, { models: MODELS, dials: SEQ_DIALS }], [2.51, { release: true }]],
};
for (const [name, story] of Object.entries(banks)) {
  const ref = web('bank', story), own = native('bank', story).x, d = gap(own, ref);
  console.log(`  ${name.padEnd(26)} ${d.toFixed(1).padStart(6)}`);
  need(db(rms(pair(ref, 0))) > -60 && db(rms(pair(ref, 2))) > -60, `bank, ${name}: the web is silent`);
  need(d < SAME, `bank, ${name}: ${d.toFixed(1)} dB apart, over ${SAME}`);
}

// A section, over a sine for each voice: held, then the Rack, a step, and the oscillators again.
{
  const quiet = { ...RACK_DEFAULT, ...DRONE_DIALS, space: 0.3 }, hold = (open) => [0, 1, 2, 3].map(i => `hold ${i} ${open} ${110 * (i + 1)} 0.2`).join('\n');
  const story = [[0, dialsLine(quiet)], [0, hold(1)], [1, 'models 0 0 0 0'], [2, 'step 3 2.0101 440 0.8 0.2'], [2.5, 'models 4 4 4 4']];
  const { x } = native('section', story), part = (a, b) => x.slice(a * SR * 2, b * SR * 2), level = (a, b) => db(rms(part(a, b)));
  const jump = (y) => { let most = 0; for (let i = 6; i < y.length; i++) most = Math.max(most, Math.abs(y[i] - 3 * y[i - 2] + 3 * y[i - 4] - y[i - 6])); return most; };
  const before = level(0.5, 1), rack = level(1.4, 2), after = level(3.5, 4), steady = jump(part(1.4, 1.9)), at = [1, 2.5].map(t => jump(part(t - 0.02, t + 0.15)));
  console.log(`section  oscillators ${before.toFixed(1)} dB, the Rack in their place ${rack.toFixed(1)}, oscillators again ${after.toFixed(1)}; sharpest jump ${at.map(v => v.toExponential(1)).join(' and ')} at the changes, ${steady.toExponential(1)} in the Rack held`);
  need(Math.abs(before - after) < 0.1, 'section: the oscillators come back at another level');
  need(rack > -30 && rack < 0, `section: the Rack plays at ${rack.toFixed(1)} dB`);
  need(Math.max(...at) < steady * 2, 'section: a click where the voices change');
  // From one instrument to the next: each fades for 20 ms, and the held note starts afresh.
  const dry = [[0, dialsLine({ ...RACK_DEFAULT, ...DRONE_DIALS, space: 0 })], [0, `models ${nth('ladder')} ${nth('ladder')} ${nth('ladder')} ${nth('ladder')}`], [0, hold(1)]], swap = native('section', [...dry, [2, `models ${nth('bell')} ${nth('bell')} ${nth('bell')} ${nth('bell')}`]]).x;
  const held = jump(swap.slice(1.5 * SR * 2, 1.95 * SR * 2)), swapped = jump(swap.slice(1.98 * SR * 2, 2.019 * SR * 2));
  console.log(`section  from one instrument to another: sharpest jump ${swapped.toExponential(1)}, ${held.toExponential(1)} in the first held`);
  need(held > 1e-5 && swapped < held * 2, 'section: a click from one instrument to another');
  const step = native('section', [[0, dialsLine({ ...RACK_DEFAULT, ...SEQ_DIALS, space: 0, echo: 0 })], [0, 'models 0 0 0 0'], [0, 'step 2 0.5 440 1 0.1']]).x.filter((_, i) => i % 2 === 0), first = 0.4 + step.slice(0.4 * SR).findIndex(v => Math.abs(v) > 1e-4) / SR; // the oscillators have faded by 0.4 s
  need(Math.abs(first - 0.5) < 0.001, `section: a step asked for at 0.5 s starts at ${first}`);
  need(db(rms(step.slice(-SR))) < -80, 'section: a step goes on for ever');
}

// Stop, a second's wait and Play: what still rang in the space is not heard again.
{
  const rgba = path.join(work, 'white.rgba'), score = path.join(work, 'again.txt'), out = path.join(work, 'again.f32');
  fs.writeFileSync(rgba, Buffer.alloc(16 * 16 * 4, 255));
  fs.writeFileSync(score, ['begin', ...scoreOf(savedPatch(PATCHES.find(p => p.name === 'Temple Metal'))), 'fresh', 'play', `run ${2 * SR}`, 'stop', `run ${SR}`, 'set triggerThreshold 0 1', 'play', `run ${SR}`].join('\n'));
  execFileSync(tool, ['sound', score, rgba, '16', '16', out]);
  const data = fs.readFileSync(out), x = new Float32Array(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength)), played = db(rms(x.slice(SR, 4 * SR))), again = db(rms(x.slice(6 * SR)));
  console.log(`Stop and Play  ${played.toFixed(1)} dB, then ${again.toFixed(1)} with no new note`);
  need(played > -60 && again < -120, `after Stop and Play the last notes are heard again, at ${again.toFixed(1)} dB`);
}

const krell = engines['Krell Garden'], held = engines['every dial patched'], mixed = banks['mixed, one silent'];
for (const [part, story] of [['engine', krell], ['engine', held], ['bank', mixed], ['bank', banks['changed as they sound']], ['section', [[0, dialsLine({ ...RACK_DEFAULT, ...DRONE_DIALS })], [0, 'models 0 4 2 3'], [0, 'hold 0 1 110 0.1'], [0, 'step 2 0.301 330 0.6 0.2']]]]) {
  const plain = native(part, story).x;
  for (const block of [64, 471, 4096]) { const y = native(part, story, { block }).x; let d = 0; for (let i = 0; i < y.length; i++) d = Math.max(d, Math.abs(y[i] - plain[i])); need(d === 0, `${part}: buffers of ${block} change the sound by ${d}`); }
}
console.log('buffers  of 64, 471 and 4096 samples: no sample differs');

{
  const one = krell.filter(([, w]) => !w.play || w.play.voice === 3), ref = web('engine', one), s = krell[0][1].set, change = (f) => one.map(([t, w]) => [t, f(w)]);
  const planted = {
    'a dial 2 % out': change(w => w.set ? { set: { ...s, tone: s.tone * 1.02 } } : w), 'a cable left out': change(w => w.set ? { set: { ...s, cables: s.cables.slice(1) } } : w),
    'notes 5 ms late': change(w => w.play ? { play: { ...w.play, at: w.play.at + 0.005 } } : w), 'another voice\'s wander': change(w => w.play ? { play: { ...w.play, voice: 4 } } : w),
  };
  for (const [what, story] of Object.entries(planted)) { const d = gap(native('engine', story).x, ref); console.log(`Notices ${what}: ${d.toFixed(1)} dB`); need(d > ALONE + 10, `would miss ${what}`); }
}

let most = 0;
for (const model of MODELS) most = Math.max(most, native('engine', [[0, { set: { ...RACK_DEFAULT, model, hold: 1, shimmer: 0.5 } }], ...Array.from({ length: 16 }, (_, voice) => [0, note({ voice, hz: 82 * 1.19 ** voice })])]).load);
console.log(`Sixteen held voices take ${(100 * most).toFixed(1)} % of the time there is, on this machine`);
need(most < 0.2, 'the Rack is too slow for a phone');
if (fails.length) { console.error(`\nFAIL\n- ${fails.join('\n- ')}`); process.exit(1); }
console.log('\nOK: the native Rack plays as the web\'s does');
