// MIDI in the native apps against the web's src/midi (roadmap 2.55), no browser, seconds.
//   notes    native/core/src/note_out.hpp and the web's noteOut.ts are given the same sixteen voices,
//            wandering, switching, struck and stopped: the same messages, one for one. (What the
//            scanner itself plays is compared in native-sound-check.mjs.)
//   more     32 points: all on one channel, or the first 16 on one each, and nothing left on
//   untaken  nobody takes the messages for a while: no note is left on when somebody does again
//   table    the app's list of what a knob can move, and its scales, are today's web's
//   cases    scripts/fixtures/native-midi.json holds what this web makes of knobs turned, learned and
//            freed while the controls move by themselves, and of keys and chords. ChromaKit's tests
//            (MIDITests.swift, on a Mac) must come to the same. Here: the fixture is what today's web says.
//   node scripts/native-midi-check.mjs           compare
//   node scripts/native-midi-check.mjs --write   write the fixture again, after a change to src/midi
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { load, root } from './patch-app.mjs';
import { ENGINE_KEYS, buildEngine } from './native/engine.mjs';
import { MIDI_FILE, midiFile } from './native/resources.mjs';

const FIXTURE = path.join(root, 'scripts/fixtures/native-midi.json');
const { NoteOut } = load('midi/noteOut.ts'), { ControlIn } = load('midi/controlIn.ts'), { TARGET_IDS, TARGETS } = load('midi/targets.ts'), { keyFromNotes } = load('midi/keys.ts');
const fails = [], need = (ok, what) => { if (!ok) fails.push(what); };
let seed = 7;
const rnd = () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296, below = (n) => Math.floor(rnd() * n);

// ---- notes
const tool = buildEngine(), MODES = ['off', 'one', 'each'];
const native = (lines) => JSON.parse(execFileSync(tool, ['notes'], { input: lines.join('\n'), maxBuffer: 1e9 }));
/** Notes still on after all of it, on again while on, and let go of while off. */
const astray = (midi) => {
  const on = new Set(), bad = { hanging: 0, doubled: 0, stray: 0 };
  // As a synth hears them: by date, and in the order sent where the dates are equal.
  for (const [, s, a] of midi.map((m, k) => [...m, k]).sort((a, b) => a[0] - b[0] || a[4] - b[4])) {
    const key = (s & 15) * 128 + a;
    if ((s & 0xf0) === 0x90) { if (on.has(key)) bad.doubled++; on.add(key); } else if ((s & 0xf0) === 0x80 && !on.delete(key)) bad.stray++;
  }
  return { ...bad, hanging: on.size };
};
for (const struck of [false, true]) for (const mode of ['one', 'each']) {
  const theirs = [], out = new NoteOut((bytes, ms) => theirs.push([ms, ...bytes])), lines = [`mode ${MODES.indexOf(mode)} 5`];
  out.mode = mode; out.channel = 5;
  const v = Array.from({ length: 16 }, (_, i) => ({ midi: 40 + i * 3, on: false }));
  let ms = 0;
  for (let f = 0; f < 3600; f++) {
    ms = f * 1000 / 60;
    for (let i = 0; i < 16; i++) {
      const x = v[i];
      x.midi = Math.max(-3, Math.min(130, x.midi + (rnd() - 0.5) * (rnd() < 0.02 ? 40 : 0.4)));
      if (rnd() < 0.02) x.on = !x.on;
      const strike = struck ? x.on && rnd() < 0.05 : undefined, at = ms + (strike ? below(700) : 0), hz = 440 * 2 ** ((x.midi - 69) / 12), level = rnd() * 1.1;
      out.voice(i, at, x.on, hz, level, strike);
      lines.push(`voice ${i} ${at} ${+x.on} ${hz} ${level} ${strike === undefined ? '-' : +strike}`);
    }
    if (f % 900 === 899) { out.allOff(ms); lines.push(`off ${ms}`); }
  }
  out.allOff(ms); lines.push(`off ${ms}`);
  const ours = native(lines), late = (a) => a.map(m => [Math.round(m[0] * 1000) / 1000, ...m.slice(1)]).sort((x, y) => x[0] - y[0] || x[1] - y[1] || x[2] - y[2] || x[3] - y[3]);
  const [a, b] = [ours, theirs].map(late), odd = b.findIndex((m, k) => !a[k] || Math.abs(a[k][0] - m[0]) > 0.002 || `${a[k].slice(1)}` !== `${m.slice(1)}`), bad = astray(ours);
  console.log(`notes       ${struck ? 'struck, ' : ''}${mode}: ${ours.length} messages, the web's ${theirs.length}, ${odd < 0 ? 'the same' : `message ${odd} is another`}; ${bad.hanging} hanging, ${bad.doubled} doubled, ${bad.stray} stray`);
  need(odd < 0 && a.length === b.length, `${mode}${struck ? ', struck' : ''}: message ${odd} is ${a[odd]}, on the web ${b[odd]}`);
  need(theirs.length > 1000, 'too few notes to compare');
  need(!bad.hanging && !bad.doubled && !bad.stray, `${mode}${struck ? ', struck' : ''}: ${JSON.stringify(bad)}`);
}
for (const mode of [1, 2]) { // more points than MIDI has channels
  const lines = [`mode ${mode} 5`];
  for (let f = 0; f < 200; f++) for (let i = 0; i < 32; i++) lines.push(`voice ${i} ${f * 60} ${+(f % 5 < 4)} ${220 * 2 ** ((f % 12 + i) / 12)} 0.5 -`);
  const got = native([...lines, 'off 12000']), bad = astray(got), channels = new Set(got.map(m => m[1] & 15)), first = native([...lines.filter(l => !(l.startsWith('voice') && +l.split(' ')[1] >= 16)), 'off 12000']);
  console.log(`more        ${mode === 1 ? '32 points on one channel' : '32 points, one channel each'}: ${got.length} messages on ${channels.size}, ${first.length} with 16 points; ${JSON.stringify(bad)}`);
  need(got.every(m => m[1] >= 0x80 && m[1] < 0xf0) && channels.size === (mode === 1 ? 1 : 16) && (mode === 1 ? got.length > first.length : got.length === first.length), `32 points, mode ${mode}: ${got.length} messages on ${channels.size} channels, ${first.length} with 16 points`);
  need(!bad.hanging && !bad.doubled && !bad.stray, `32 points, mode ${mode}: ${JSON.stringify(bad)}`);
}
{ // 16 voices that change note every 60 ms for 20 s: 10,000 messages, five times what is kept.
  const busy = ['mode 2 0', 'taken 0'];
  for (let f = 0; f < 333; f++) for (let i = 0; i < 16; i++) busy.push(`voice ${i} ${f * 60} 1 ${220 * 2 ** ((f % 12 + i) / 12)} 0.5 -`);
  const got = native([...busy, 'taken 1', 'off 20000']), bad = astray(got), after = native([...busy, 'taken 1', 'off 20000', 'voice 3 20100 1 440 0.5 -', 'off 20200']);
  console.log(`untaken     ${got.length} messages kept, ${bad.hanging} hanging; then ${after.length - got.length} for the next note`);
  need(got.length > 500 && !bad.hanging && !bad.stray, `messages nobody took: ${got.length}, ${JSON.stringify(bad)}`);
  need(after.length - got.length === 3, 'no notes after the messages were not taken for a while'); // bend, on, off
}

// ---- the table
need(fs.existsSync(MIDI_FILE) && fs.readFileSync(MIDI_FILE, 'utf8') === midiFile(), 'the app\'s list of what MIDI moves is not today\'s: run node scripts/native/resources.mjs patches');
const without = JSON.parse(midiFile()).targets.filter(t => !ENGINE_KEYS.has(t.key)).map(t => t.id);
need(!without.length, `the engine has no number for ${without}`);
console.log(`table       ${TARGET_IDS.length} controls${without.length ? `; the engine does not have ${without} yet` : ''}`);

// ---- knobs and keys
/** Each line is something that happened and what the knobs then say: the control and value that were set, or null, and which controls wait for their knob. */
const turns = [0, 1, 2, 3].map((n) => {
  const c = new ControlIn(n ? undefined : {}), values = Object.fromEntries(TARGET_IDS.map(id => [id, TARGETS[id].min + (TARGETS[id].max - TARGETS[id].min) * Math.round(rnd() * 1000) / 1000])), lines = [];
  for (const id of ['texture1', 'texture2']) delete values[id]; // no effect there
  const start = { ...values }, bound = !!n;
  if (n === 3) c.steps = { scanSpeed: 0.25 };
  c.shown(values);
  // A few numbers, so that knobs are met again and learned over each other.
  const ccs = [1, 7, 16, 17, 18, 74, 91, 20, 119, 120], at = new Map();
  for (let k = 0; k < 400; k++) {
    const id = TARGET_IDS[below(TARGET_IDS.length)], roll = rnd();
    let what, set = {};
    if (roll < (n ? 0.04 : 0.1)) { c.learning = id; what = { learn: id }; }
    else if (roll < 0.05) { c.bind(id, null); what = { free: id }; }
    else if (roll < 0.12) { if (!(id in values)) continue; what = { move: id, to: values[id] = Math.round((TARGETS[id].min + rnd() * (TARGETS[id].max - TARGETS[id].min)) * 1e4) / 1e4 }; }
    else {
      const cc = ccs[below(ccs.length)], ch = rnd() < 0.9 ? 0 : below(3), key = `${cc} ${ch}`;
      const data = Math.max(0, Math.min(127, (at.get(key) ?? below(128)) + below(31) - 15));
      at.set(key, data);
      what = { cc, ch, data };
      set = c.message(ch, cc, data).set;
      Object.assign(values, set);
    }
    c.shown(values);
    lines.push({ ...what, set, waiting: TARGET_IDS.filter(t => c.waiting(t)) });
  }
  return { bound, synced: n === 3, start, lines, bindings: c.bindings };
});
const took = turns.reduce((n, t) => n + t.lines.filter(l => Object.keys(l.set).length).length, 0);
need(took > 120, `only ${took} turns of a knob moved something: too few to compare`);
const chords = Array.from({ length: 300 }, () => { const held = Array.from({ length: 1 + below(5) }, () => 12 + below(100)); return { held, pressed: held.at(-1) }; });
const keys = [...chords, ...[[60, 64, 67], [60, 64, 67, 71], [57, 60, 64], [72, 76, 79], [0, 4, 7], [127, 124, 120]].map(held => ({ held, pressed: held.at(-1) }))].map(k => ({ ...k, key: keyFromNotes(k.held, k.pressed) }));
const text = `${JSON.stringify({ turns, keys })}\n`;
if (process.argv.includes('--write')) fs.writeFileSync(FIXTURE, text);
need(fs.existsSync(FIXTURE) && fs.readFileSync(FIXTURE, 'utf8') === text, 'the fixture is not what today\'s web says: run node scripts/native-midi-check.mjs --write, and ChromaKit\'s tests on a Mac');
console.log(`cases       ${turns.reduce((n, t) => n + t.lines.length, 0)} turns of knobs, of which ${took} moved something, ${keys.length} keys and chords, ${(text.length / 1024).toFixed(0)} KB`);

if (fails.length) { console.error(`\nFAIL\n- ${fails.join('\n- ')}`); process.exit(1); }
console.log('\nOK: MIDI is the same in both');
