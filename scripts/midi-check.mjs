// Logic check for MIDI (PLAN 14b, roadmap 1.43): bundles src/midi and runs it in Node, with
// no browser and no device. It measures:
//   - notes: 60 s of sixteen voices wandering in pitch, level and gate, in both channel
//     modes: every note-on has its note-off, none doubled, pitch error in cents against the
//     voice's frequency, and bytes a second against what a 5-pin MIDI cable carries (3125);
//   - knobs: a control moved elsewhere never jumps when its knob is touched, and follows it
//     exactly once reached, while the app draws a few frames late;
//   - keys: chords against the root and scale they should pick.
//   node scripts/midi-check.mjs
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const esbuild = createRequire(import.meta.url)('esbuild');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const load = f => {
  const mod = { exports: {} };
  new Function('module', 'exports', esbuild.buildSync({ entryPoints: [path.join(root, f)], bundle: true, write: false, format: 'cjs' }).outputFiles[0].text)(mod, mod.exports);
  return mod.exports;
};
const { NoteOut } = load('src/midi/noteOut.ts');
const { Striker } = load('src/rack/striker.ts');
const { ControlIn } = load('src/midi/controlIn.ts');
const { TARGET_IDS, toKnob, fromKnob } = load('src/midi/targets.ts');
const { keyFromNotes } = load('src/midi/keys.ts');

const fails = [];
const want = (ok, text) => { if (!ok) fails.push(text); };
let seed = 7;
const rnd = () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296;

// ---- Notes ----
for (const mode of ['one', 'each']) {
  const sent = [];
  const out = new NoteOut((bytes, ms) => sent.push({ bytes, ms }));
  out.mode = mode;
  const v = Array.from({ length: 16 }, (_, i) => ({ midi: 40 + i * 3, on: false, level: 0.5 }));
  const on = new Map(), bend = new Array(16).fill(0);
  let seen = 0, doubled = 0, stray = 0, ons = 0, worst = 0, late = 0, lastMs = 0;
  const read = () => {
    for (; seen < sent.length; seen++) {
      const { bytes: [s, a, b], ms } = sent[seen], ch = s & 15, k = `${ch}|${a}`;
      if (ms < lastMs) late++;
      lastMs = Math.max(lastMs, ms);
      if ((s & 0xf0) === 0x90) { ons++; if (on.has(k)) doubled++; on.set(k, ms); want(b >= 1 && b <= 127, `${mode}: velocity ${b}`); }
      if ((s & 0xf0) === 0x80) { if (!on.delete(k)) stray++; }
      if ((s & 0xf0) === 0xe0) bend[ch] = ((b * 128 + a) - 8192) / 8192 * 2;
    }
  };
  for (let f = 0; f < 3600; f++) {
    const ms = f * 1000 / 60;
    for (let i = 0; i < 16; i++) {
      const x = v[i];
      x.midi = Math.max(30, Math.min(100, x.midi + (rnd() - 0.5) * 0.3)); x.level = rnd();
      if (rnd() < 0.02) x.on = !x.on;
      out.voice(i, ms, x.on, 440 * 2 ** ((x.midi - 69) / 12), x.level);
    }
    read();
    // What each point's channel is playing now, against its voice.
    if (mode === 'each') for (const k of on.keys()) { const [ch, note] = k.split('|').map(Number); worst = Math.max(worst, Math.abs(note + bend[ch] - v[ch].midi) * 100); }
    else for (const k of on.keys()) { const note = Number(k.split('|')[1]); worst = Math.max(worst, 100 * Math.min(...v.filter(x => x.on).map(x => Math.abs(x.midi - note)))); }
  }
  out.allOff(60000); read();
  const rate = sent.reduce((a, m) => a + m.bytes.length, 0) / 60;
  console.log(`notes, ${mode}: ${ons} notes, ${on.size} left hanging, ${doubled} doubled, ${stray} stray offs, ${late} out of order, off by at most ${worst.toFixed(0)} cents, ${rate.toFixed(0)} bytes/s`);
  want(ons > 200, `${mode}: only ${ons} notes`);
  want(on.size === 0 && doubled === 0 && stray === 0 && late === 0, `${mode}: hanging ${on.size}, doubled ${doubled}, stray ${stray}, out of order ${late}`);
  // 'each' trails a moving pitch by a frame or two of bend; 'one' rounds to a semitone, and waits 50 ms.
  want(worst <= (mode === 'each' ? 45 : 110), `${mode}: off by ${worst.toFixed(0)} cents`);
  want(rate < 3125, `${mode}: ${rate.toFixed(0)} bytes/s is more than a MIDI cable carries`);
}
{ // An off is never dated before an on already on its way (steps are sent up to 100 ms ahead).
  const sent = []; const out = new NoteOut((b, ms) => sent.push([b[0] & 0xf0, ms]));
  out.voice(0, 1100, true, 440, 1); out.allOff(1010);
  want(sent.length === 2 && sent[1][0] === 0x80 && sent[1][1] >= 1100, `Stop during the lookahead: ${JSON.stringify(sent)}`);
}

// ---- The Rack's strikes, strummed up to 0.7 s ahead ----
for (const mode of ['one', 'each']) {
  const sent = [], out = new NoteOut((bytes, ms) => sent.push({ bytes, ms })), striker = new Striker();
  out.mode = mode;
  const v = Array.from({ length: 16 }, (_, i) => ({ midi: 48 + i * 2, on: false }));
  let strikes = 0;
  for (let f = 0; f < 3600; f++) for (let i = 0; i < 16; i++) {
    const at = f / 60, x = v[i];
    if (rnd() < 0.05) x.midi = 40 + Math.floor(rnd() * 40);
    if (rnd() < 0.03) x.on = !x.on;
    const hz = 440 * 2 ** ((x.midi - 69) / 12), e = striker.read(i, at, { hz, level: 0.5, bright: 0.5, pan: 0, open: x.on }, 1);
    if (e?.strike) strikes++;
    out.voice(i, 1000 * (e?.at ?? at), x.on, e?.hz ?? hz, 0.5, !!e?.strike);
  }
  out.allOff(60000);
  // As the synth hears them: by date, and by order sent where the dates are equal.
  const heard = sent.map((m, k) => ({ ...m, k })).sort((a, b) => a.ms - b.ms || a.k - b.k), on = new Set();
  let doubled = 0, stray = 0, ons = 0;
  for (const { bytes: [s, a] } of heard) { const k = `${s & 15}|${a}`; if ((s & 0xf0) === 0x90) { ons++; if (on.has(k)) doubled++; on.add(k); } else if ((s & 0xf0) === 0x80 && !on.delete(k)) stray++; }
  console.log(`rack, ${mode}: ${strikes} strikes, ${ons} notes, ${on.size} left hanging, ${doubled} doubled, ${stray} stray offs`);
  want(on.size === 0 && doubled === 0 && stray === 0, `rack, ${mode}: hanging ${on.size}, doubled ${doubled}, stray ${stray}`);
  if (mode === 'each') want(ons === strikes, `rack: ${ons} notes for ${strikes} strikes`);
}

// ---- Knobs ----
let jumps = 0, wrong = 0, moves = 0;
for (const id of TARGET_IDS) {
  const c = new ControlIn({}); c.bind(id, { cc: 20, ch: 3 });
  let value = fromKnob(id, 0.7); const drawn = [];
  c.shown({ [id]: value });
  const turn = (data) => { const { set } = c.message(3, 20, data); if (set[id] !== undefined) { if (Math.abs(toKnob(id, set[id]) - toKnob(id, value)) > 6 / 127) jumps++; value = set[id]; moves++; drawn.push(value); } if (drawn.length > 3) c.shown({ [id]: drawn.shift() }); };
  for (let d = 0; d <= 127; d += 2) turn(d);
  while (drawn.length) c.shown({ [id]: drawn.shift() });
  if (Math.abs(toKnob(id, value) - 126 / 127) > 0.02) wrong++;
  value = fromKnob(id, 0.2); c.shown({ [id]: value }); // a patch moves it: the knob is at the top
  for (let d = 126; d >= 60; d -= 2) turn(d);
  if (value !== fromKnob(id, 0.2)) jumps++;
  for (let d = 58; d >= 0; d -= 2) turn(d);
  while (drawn.length) c.shown({ [id]: drawn.shift() });
  if (toKnob(id, value) > 0.02) wrong++;
  want(Object.keys(c.message(4, 20, 64).set).length === 0, `${id}: answers another channel`);
}
console.log(`knobs: ${TARGET_IDS.length} controls, ${moves} moves, ${jumps} jumps, ${wrong} ends missed`);
want(jumps === 0 && wrong === 0, `knobs: ${jumps} jumps, ${wrong} ends missed`);
{
  const c = new ControlIn(); c.learning = 'bpm'; c.shown({ bpm: 120, volume: 0.5 });
  c.message(0, 7, 64);
  want(c.bindings.bpm?.cc === 7 && !c.bindings.volume, 'learning CC 7 did not take it from the volume');
}

// ---- Keys ----
const CHORDS = [
  [[60, 64, 67], 0, 'Pentatonic Major'], [[60, 63, 67], 0, 'Pentatonic Minor'], [[60, 64, 67, 71], 0, 'Major'],
  [[62, 65, 69, 71], 2, 'Dorian'], [[67, 71, 74, 77], 7, 'Mixolydian'], [[61], 1, null], [[60, 72, 79, 76], 0, 'Pentatonic Major'],
];
for (const [held, pc, scale] of CHORDS) {
  const k = keyFromNotes(held, held[held.length - 1]);
  want(k.root === pc && k.scale === scale, `keys ${held}: ${k.root} ${k.scale}, want ${pc} ${scale}`);
}
console.log(`keys: ${CHORDS.length} chords`);

if (fails.length) { console.error('FAIL\n' + [...new Set(fails)].join('\n')); process.exit(1); }
console.log('PASS');
