// Colour as an instrument (roadmap 2.11), in the apps' engine only: there is no web version to
// hold it against, so it plays pictures whose colours are known and measures what is heard.
//   found        the colours painted, in order from dark to light, each with an instrument of its own
//   apart        two colours, one after the other: their spectral centroids an octave or more apart
//   octaves      one picture of six colours: each one's note where the spread puts it, within a cent
//   height       up a picture of one colour: an octave, and never a step down
//   tone         each instrument's partials are its recipe's; a row of stripes gives its own partial
//   off          a colour switched off is silent, and the others play on
//   black        silent and none of the colours; every other colour about as loud as the next
//   loudness     the web's patches on the app's pictures, in Points and in Color: as loud, at the median
//   border       a point goes from one colour to the next: no click, against a cut without the fade
//   midi         a crossing is a new note there too, though its pitch is the same
//   video        noise and a slow drift change no colour's place; a cut is as if new
//   order        what was shown or played before makes no difference to a new picture
//   points       every colour dial moved, and in the mode that has none: sample for sample the same
//   patches      the app's own ones for this mode: as loud as they should be, with every colour heard
//   buffers, memory, load   as in check:native-sound
//   node scripts/native-colour-check.mjs [part of a name]
import { execFile, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import { chromium } from './patch-app.mjs';
import { PATCHES, buildEngine, savedPatch, scoreOf, trimOf, work } from './native/engine.mjs';
import { db, rms } from './native/compare.mjs';

const SR = 48000, W = 192, H = 144, only = process.argv[2], fails = [];
const need = (ok, what) => { if (!ok) fails.push(what); };
const tool = buildEngine(), at = (name) => path.join(work, name);

// ---------- Pictures ----------
const PAINTS = { grey: [60, 60, 64], navy: [16, 24, 96], red: [214, 32, 32], green: [30, 160, 50], black: [8, 8, 12], blue: [40, 90, 235], violet: [170, 60, 210], orange: [245, 150, 30], yellow: [250, 225, 40], cyan: [60, 215, 225], white: [245, 245, 245] };
const paint = (colour) => { const p = Buffer.alloc(W * H * 4, 255); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) p.set(colour(x, y), (y * W + x) * 4); return p; };
const bands = (names) => paint((x) => PAINTS[names[Math.floor(x * names.length / W)]]);
let files = 0;
const file = (p) => { const f = at(`${files++}.rgba`); fs.writeFileSync(f, p); return `${f} ${W} ${H}`; };

// ---------- The engine ----------
const each = (x, n = 16) => Array.from({ length: n }, () => x);
// Flat envelopes and an open filter, so that only the colour is heard.
const plain = {
  ...savedPatch(PATCHES.find(p => p.name === 'First Light')), rack: null, isScaleLocked: false, isSequencerEnabled: false, playOnChange: false, loudnessContour: 0, ampMod: 1, triggerThreshold: 0, glide: 0.001,
  baseFreq: 110, freqRange: 880, cutoffMod: 20000, qMod: 0, scanSpeed: 0, scanScale: 1, scanCenterX: 0.5, scanCenterY: 0.5, scanPointSize: 1, voiceCount: 16, enabledVoices: each(false).fill(true, 8, 9),
  adsr: each({ attack: 0, decay: 0, sustain: 1, release: 0 }), formulaX: 'w / 2', formulaY: 'h / 2', ...Object.fromEntries(['character', 'movement', 'diffusion', 'texture'].flatMap(s => [[`${s}Effect`, 'none'], [`${s}Params`, {}]])),
};
plain.voiceMappings = each({ ...plain.voiceMappings[0], frequency: 'height', cutoff: 'height', amplitude: 'lightness', pan: 'x' });
const COLOUR = ['set soundMode 0 colour'];
/** Plays `lines` over a picture. Gives the sound, left and right in turn, and what was printed. */
function play(picture, patch, lines) {
  const p = at('p.rgba'), s = at('s.txt'), out = at('o.f32');
  fs.writeFileSync(p, picture);
  fs.writeFileSync(s, ['begin', ...scoreOf({ ...plain, ...patch }), 'fresh', ...lines].join('\n'));
  const said = execFileSync(tool, ['sound', s, p, W, H, out], { encoding: 'utf8' }).trim().split('\n').map(l => JSON.parse(l)), bytes = fs.readFileSync(out);
  return { sound: new Float32Array(bytes.buffer, bytes.byteOffset, bytes.length / 4), colours: said.filter(l => l.colours).map(l => l.colours), cost: said.at(-1), pictureMs: said.filter(l => l.pictureMs).map(l => l.pictureMs) };
}
const mono = (x, from = 0, to = x.length / 2 / SR) => Float64Array.from({ length: Math.round((to - from) * SR) }, (_, k) => x[2 * (Math.round(from * SR) + k)] + x[2 * (Math.round(from * SR) + k) + 1]);

// ---------- Measuring ----------
/** How strong one pitch is, under a window. */
function strength(x, hz) {
  let c = 0, s = 0;
  for (let k = 0; k < x.length; k++) { const w = 0.5 - 0.5 * Math.cos(2 * Math.PI * k / x.length), a = 2 * Math.PI * hz * k / SR; c += w * x[k] * Math.cos(a); s += w * x[k] * Math.sin(a); }
  return Math.hypot(c, s) * 4 / x.length;
}
/** K-weighted loudness (BS.1770, without its gate) of a stereo sound at 48 kHz. */
function loudness(x) {
  let sum = 0;
  for (const side of [0, 1]) {
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0, z1 = 0, z2 = 0;
    for (let k = side; k < x.length; k += 2) {
      const y = 1.53512485958697 * x[k] - 2.69169618940638 * x1 + 1.19839281085285 * x2 + 1.69065929318241 * y1 - 0.73248077421585 * y2;
      const z = y - 2 * y1 + y2 + 1.99004745483398 * z1 - 0.99007225036621 * z2;
      x2 = x1; x1 = x[k]; y2 = y1; y1 = y; z2 = z1; z1 = z; sum += z * z;
    }
  }
  return -0.691 + 10 * Math.log10(sum / (x.length / 2) + 1e-12);
}
const cents = (a, b) => 1200 * Math.log2(a / b);
/** The pitch near `hz` that is strongest, to a tenth of a cent. */
function tune(x, hz) {
  let best = hz;
  for (const step of [8, 2, 0.5, 0.1]) { const from = best; let most = 0; for (let k = -6; k <= 6; k++) { const f = from * 2 ** (k * step / 1200), v = strength(x, f); if (v > most) { most = v; best = f; } } }
  return best;
}
const PARTIALS = Array.from({ length: 16 }, (_, k) => k + 1);
/** Of a tone at `hz`: the middle of its spectrum, by strength. */
const centroid = (x, hz) => { const p = PARTIALS.map(k => strength(x, k * hz)); return hz * p.reduce((a, v, k) => a + v * (k + 1), 0) / p.reduce((a, v) => a + v); };
/** The note the engine should give: its place among the colours, and the trait. Written out again here, on purpose. */
function noteOf(place, count, spread, trait) {
  const step = count > 1 ? Math.min(12 * spread, 60 / (count - 1)) : 0, reach = 2 ** ((step * (count - 1) + 12) / 24);
  return Math.max(55 * reach, Math.min(3520 / reach, Math.sqrt(110 * 990))) * 2 ** (((place - (count - 1) / 2) * step + (trait - 0.5) * 12) / 12);
}
const unison = 2 ** ((8 * 7 % 16 - 7.5) * 16 / 15 / 1200); // voice 8's few cents, as in Picture spacing
const lineAt = (x, y) => [`formula 0 w * ${x}`, `formula 1 h * ${y}`];

const cases = {
  found() {
    const want = { grey: 'Clarinet', red: 'Reed', green: 'Organ', blue: 'Flute', violet: 'Glass', yellow: 'Strings' };
    const { colours: [all] } = play(bands(['yellow', 'red', 'grey', 'violet', 'green', 'blue']), {}, ['set colourCount 0 6', 'colours']);
    need(all.length === 6 && new Set(all.map(c => c.instrument)).size === 6, `six paints gave ${JSON.stringify(all)}`);
    for (const [name, rgb] of Object.entries(PAINTS)) if (want[name]) {
      const c = all.find(c => c.rgb.every((v, k) => Math.abs(v - rgb[k]) <= 1));
      need(c?.instrument === want[name] && Math.abs(c.share - 1 / 6) <= 1 / 64, `${name} came out as ${JSON.stringify(c)}, not ${want[name]}`);
    }
    need(all[0].instrument === 'Clarinet' && all.at(-1).instrument === 'Strings', 'grey is not the lowest, or yellow not the highest');
    const { colours: [one, two] } = play(bands(['red']), {}, ['colours', `picture ${file(bands(['navy', 'orange']))}`, 'colours']);
    need(one.length === 1 && two.length === 2, `one paint gave ${one.length} colours, and two gave ${two.length}`);
    return `6 of 6 paints, each its instrument: ${all.map(c => c.instrument).join(', ')}`;
  },
  apart() {
    const names = Object.keys(PAINTS).filter(n => n !== 'black');
    let least = Infinity, which = '', old = Infinity;
    for (let a = 0; a < names.length; a++) for (let b = a + 1; b < names.length; b++) {
      const { sound, colours: [c] } = play(bands([names[a], names[b]]), {}, [...COLOUR, 'set colourCount 0 2', 'colours', 'set ampMod 0 5', ...lineAt(0.25, 0.5), 'play', 'run 19200', ...lineAt(0.75, 0.5), 'run 19200']);
      const first = PAINTS[names[a]].every((v, k) => Math.abs(v - c[0].rgb[k]) <= 1) ? 0 : 1;
      const [x, y] = [[0.15, first], [0.55, 1 - first]].map(([from, place]) => centroid(mono(sound, from, from + 0.25), noteOf(place, 2, 2, 0.5) * unison));
      const gap = Math.abs(Math.log2(x / y));
      if (gap < least) { least = gap; which = `${names[a]} and ${names[b]}`; }
    }
    // The same card in the mode there was before.
    const { sound } = play(bands(['navy', 'orange']), {}, [...lineAt(0.25, 0.5), 'play', 'run 19200', ...lineAt(0.75, 0.5), 'run 19200']);
    const f = noteOf(0, 1, 0, 0); // its height alone: the same note for both
    const pitch = [0.15, 0.55].map(from => { const x = mono(sound, from, from + 0.25); let best = 0, most = 0; for (let hz = 60; hz < 3000; hz *= 2 ** (1 / 48)) { const v = strength(x, hz); if (v > most) { most = v; best = hz; } } return best; });
    old = Math.abs(Math.log2(pitch[0] / pitch[1]));
    need(least >= 1, `${which} are only ${least.toFixed(2)} octaves apart`);
    need(f > 0 && old < 0.1, `Points told the two colours apart by ${old.toFixed(2)} octaves already`);
    return `36 pairs of paints, the least ${least.toFixed(2)} octaves (${which}); in Points ${old.toFixed(2)}`;
  },
  octaves() {
    const names = ['grey', 'navy', 'red', 'violet', 'green', 'yellow'];
    let most = 0, n = 0;
    for (const spread of [0, 1, 2]) for (const count of [6, 3]) {
      const row = names.slice(0, count);
      const { sound, colours: [c] } = play(bands(row), {}, [...COLOUR, `set colourCount 0 ${count}`, `set colourSpread 0 ${spread}`, 'set ampMod 0 5', 'colours', 'play', ...row.flatMap((_, k) => [...lineAt((k + 0.5) / count, 0.5), 'run 19200'])]);
      for (let k = 0; k < count; k++) {
        const place = c.findIndex(c => c.rgb.every((v, j) => Math.abs(v - PAINTS[row[k]][j]) <= 1)), hz = noteOf(place, count, spread, 0.5) * unison;
        const off = Math.abs(cents(tune(mono(sound, 0.4 * k + 0.12, 0.4 * k + 0.39), hz), hz));
        most = Math.max(most, off); n++;
      }
    }
    need(most < 1, `a colour's note is ${most.toFixed(2)} cents off`);
    return `${n} notes, the furthest ${most.toFixed(2)} cents off`;
  },
  height() {
    const steps = 9, { sound } = play(bands(['blue']), {}, [...COLOUR, 'play', ...Array.from({ length: steps }, (_, k) => [...lineAt(0.5, 1 - (k + 0.5) / steps), 'run 14400']).flat()]);
    const notes = Array.from({ length: steps }, (_, k) => { const y = Math.floor(H * (1 - (k + 0.5) / steps) * 1e6) / 1e6 / H, hz = noteOf(0, 1, 2, 1 - y) * unison; return tune(mono(sound, 0.3 * k + 0.05, 0.3 * k + 0.29), hz); });
    const rise = cents(notes.at(-1), notes[0]) / 100;
    need(notes.every((n, k) => !k || n > notes[k - 1]) && Math.abs(rise - 12 * (steps - 1) / steps) < 0.05, `from the bottom up it rose ${rise.toFixed(2)} semitones: ${notes.map(n => n.toFixed(1))}`);
    // With the hue as the note, as most patches have it, the height takes over; another trait is kept.
    const by = (frequency, y) => mono(play(bands(['blue']), { voiceMappings: each({ ...plain.voiceMappings[0], frequency }) }, [...COLOUR, ...lineAt(0.5, y), 'play', 'run 24000']).sound, 0.1, 0.5);
    const low = noteOf(0, 1, 2, 0.1) * unison, high = noteOf(0, 1, 2, 0.9) * unison;
    for (const [y, hz] of [[0.9, low], [0.1, high]]) need(Math.abs(cents(tune(by('hue', y), hz), hz)) < 1, 'the height does not take over from the hue');
    const x = noteOf(0, 1, 2, 0.5) * unison;
    for (const y of [0.9, 0.1]) need(Math.abs(cents(tune(by('x', y), x), x)) < 1, 'a note by x follows the height');
    return `${rise.toFixed(2)} semitones up ${steps} steps of a picture, none down`;
  },
  tone() {
    const src = fs.readFileSync(new URL('../native/core/src/colours.cpp', import.meta.url), 'utf8'), recipes = [...src.matchAll(/^ {2}\{"(\w+)", -?\d+, \{([^}]+)\}\}/gm)].map(m => [m[1], m[2].split(',').map(Number)]);
    need(recipes.length === 6, 'the recipes were not read');
    const names = ['grey', 'blue', 'red', 'violet', 'green', 'yellow'];
    const listen = (picture, x, hz, more = []) => { const s = play(picture, {}, [...COLOUR, 'set colourCount 0 6', ...more, ...lineAt(x, 0.02), 'play', 'run 48000']).sound; return PARTIALS.map(k => strength(mono(s, 0.2, 0.9), k * hz)); };
    const picture = bands(names), { colours: [c] } = play(picture, {}, ['set colourCount 0 6', 'colours']);
    let worst = 0;
    names.forEach((name, k) => {
      const place = c.findIndex(c => c.rgb.every((v, j) => Math.abs(v - PAINTS[name][j]) <= 1)), [, want] = recipes.find(r => r[0] === c[place].instrument), y = Math.floor(0.02 * H * 1e6) / 1e6 / H, hz = noteOf(place, 6, 0, 1 - y) * unison;
      const heard = listen(picture, (k + 0.5) / 6, hz, ['set colourSpread 0 0']);
      want.forEach((p, n) => { if (p >= 0.05 && (n + 1) * hz < 8000) worst = Math.max(worst, Math.abs(db(heard[n] / heard[0]) - db(p))); });
    });
    need(worst < 1, `a partial is ${worst.toFixed(2)} dB from its recipe`);
    const kept = [];
    for (const n of [3, 5, 8]) { // so many stripes along every row, both shades one colour to the ear
      const stripes = paint((x) => { const v = 128 + 9 * Math.cos(2 * Math.PI * n * (x + 0.5) / W); return [v, v, v]; }), y = Math.floor(0.02 * H * 1e6) / 1e6 / H, hz = noteOf(0, 1, 2, 1 - y) * unison;
      const heard = listen(stripes, 0.5, hz, ['set colourTone 0 1']), rest = heard.filter((_, k) => k && k !== n - 1);
      kept.push(db(heard[n - 1] / Math.max(...rest)));
      need(Math.abs(db(heard[n - 1] / heard[0])) < 1.5 && kept.at(-1) > 15, `${n} stripes: partial ${n} is ${db(heard[n - 1] / heard[0]).toFixed(1)} dB from the first, ${kept.at(-1).toFixed(1)} over the others`);
    }
    return `${names.length} instruments within ${worst.toFixed(2)} dB; 3, 5 and 8 stripes play that partial, ${Math.min(...kept).toFixed(0)} dB over the rest`;
  },
  off() {
    const card = bands(['navy', 'orange']), run = (x, more) => rms(mono(play(card, {}, [...COLOUR, 'set colourCount 0 2', ...more, ...lineAt(x, 0.5), 'play', 'run 48000']).sound, 0.3, 1));
    const out = [run(0.25, []), run(0.25, ['set colourOn 0 0']), run(0.75, []), run(0.75, ['set colourOn 0 0'])].map(db);
    need(out[0] > -60 && out[1] < -90 && out[2] > -60 && out[3] === out[2], `on, off, the other, the other: ${out.map(v => v.toFixed(1))} dB`);
    return `on ${out[0].toFixed(0)} dB, off ${out[1].toFixed(0)}; the other colour the same`;
  },
  black() {
    const run = (names, x) => play(bands(names), {}, [...COLOUR, 'set colourCount 0 2', ...lineAt(x, 0.5), 'colours', 'play', 'run 48000']);
    const over = run(['black', 'orange'], 0.25), beside = run(['black', 'orange'], 0.75), all = run(['black'], 0.5), [a, b, c] = [over, beside, all].map(r => db(rms(mono(r.sound, 0.3, 1))));
    need(a < -90 && c < -90 && b > -60 && beside.colours[0].length === 1 && all.colours[0].length === 0, `black, orange, all black: ${[a, b, c].map(v => v.toFixed(1))} dB`);
    // Every other colour is heard about as well as the next, a deep navy as a yellow.
    const loud = ['navy', 'red', 'green', 'yellow'].map(n => db(rms(mono(run([n], 0.5).sound, 0.3, 1)))), apart = Math.max(...loud) - Math.min(...loud);
    need(apart < 3, `the colours alone are ${loud.map(v => v.toFixed(1))} dB`);
    return `silent (${a.toFixed(0)} dB), and no colour of its own; navy to yellow within ${apart.toFixed(1)} dB`;
  },
  border() {
    // The steepest bend in the sound, which is what a click is, as the point crosses over and at rest.
    const bend = (x) => { let most = 0; for (let k = 2; k < x.length; k++) most = Math.max(most, Math.abs(x[k] - 2 * x[k - 1] + x[k - 2])); return most; };
    let worst = 0, cut = 0;
    for (const [a, b] of [['navy', 'orange'], ['red', 'cyan'], ['grey', 'white'], ['green', 'violet']]) for (const run of [19200, 19301, 19444]) {
      const { sound } = play(bands([a, b]), {}, [...COLOUR, 'set colourCount 0 2', ...lineAt(0.25, 0.5), 'play', `run ${run}`, ...lineAt(0.75, 0.5), 'run 19200']);
      const x = mono(sound), rest = Math.max(bend(x.subarray(12000, run - 200)), bend(x.subarray(run + 9000))), over = bend(x.subarray(run - 200, run + 9000));
      worst = Math.max(worst, over / rest);
      const sharp = Float64Array.from([...x.subarray(12000, run - 200), ...x.subarray(run + 9000)]);
      cut = Math.max(cut, bend(sharp) / rest);
    }
    need(worst < 2 && cut > 3 * worst, `the crossing bends ${worst.toFixed(2)} times as much as the notes, a plain cut ${cut.toFixed(2)}`);
    return `the crossing bends ${worst.toFixed(2)} times as much as the notes beside it; a cut ${cut.toFixed(1)}`;
  },
  midi() {
    // Both colours in one octave, and two crossings: three notes, one after the other.
    const { cost } = play(bands(['navy', 'orange']), {}, [...COLOUR, 'midi 1 0', 'set colourCount 0 2', 'set colourSpread 0 0', ...lineAt(0.25, 0.5), 'play', 'run 19200', ...lineAt(0.75, 0.5), 'run 19200', ...lineAt(0.25, 0.5), 'run 19200', 'stop', 'run 9600']);
    const told = cost.midi.map(([, status, note, level]) => ((status & 0xf0) === 0x90 && level ? 'on ' : 'off ') + note), note = told[0]?.slice(3);
    need(told.join() === [1, 2, 3].map(() => `on ${note},off ${note}`).join(), `two crossings told as ${told.join(', ') || 'nothing'}`);
    return `two crossings: ${told.join(', ')}`;
  },
  video() {
    let seed = 1;
    const noise = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 - 0.5; };
    const names = ['navy', 'red', 'green', 'orange'], frames = 60, lines = ['set colourCount 0 4', 'colours'];
    for (let n = 0; n < frames; n++) { // the borders wander, the light sways by 8 %, and there is grain
      const light = 1 + 0.08 * Math.sin(n / 6), way = 12 * Math.sin(n / 9);
      lines.push(`picture ${file(paint((x, y) => PAINTS[names[Math.max(0, Math.min(3, Math.floor((x + way * Math.sin(y / 20)) * 4 / W)))]].map(v => Math.max(0, Math.min(255, v * light + 16 * noise())))))}`, 'colours');
    }
    const { colours, pictureMs } = play(bands(names), {}, lines), said = (c) => c.map(c => c.instrument).join();
    const changed = colours.filter(c => said(c) !== said(colours[0])).length;
    need(changed === 0, `${changed} of ${frames} frames had other instruments or places`);
    const next = bands(['white', 'violet', 'cyan', 'black']), after = play(bands(names), {}, [...lines, `picture ${file(next)}`, 'colours']).colours.at(-1), fresh = play(next, {}, ['set colourCount 0 4', 'colours']).colours[0];
    need(JSON.stringify(after) === JSON.stringify(fresh), 'after a cut the old colours are still there');
    const ms = pictureMs.sort((a, b) => a - b)[frames >> 1];
    need(ms < 4, `a frame's colours take ${ms.toFixed(2)} ms`);
    return `${frames} frames, none with other places; ${ms.toFixed(2)} ms a frame`;
  },
  order() {
    const next = bands(['red', 'yellow', 'blue']), end = [`picture ${file(next)}`, 'colours', 'play', 'run 24000'], a = play(next, {}, [...COLOUR, ...end]);
    for (const other of [bands(['green']), bands(Object.keys(PAINTS)), bands(['blue', 'red', 'yellow'])]) {
      const b = play(other, {}, [...COLOUR, ...end]);
      need(JSON.stringify(a.colours) === JSON.stringify(b.colours) && a.sound.every((v, k) => v === b.sound[k]), 'the picture before is still heard in this one');
    }
    return 'the same sound after three other pictures';
  },
  points() {
    const moving = { formulaX: 'w * (0.5 + 0.48 * Math.sin(t * 1.5 + i * 0.7))', formulaY: 'h * (0.5 + 0.45 * Math.sin(t * 2.7 + i * 1.3))', scanSpeed: 1, enabledVoices: each(true) }, card = bands(Object.keys(PAINTS));
    const dials = ['set colourCount 0 6', 'set colourSpread 0 0.5', 'set colourTone 0 1', ...each(0, 6).map((_, k) => `set colourOn ${k} 0`)];
    for (const name of ['Classic', 'the Rack']) {
      const patch = { ...moving, rack: name === 'Classic' ? null : PATCHES.find(p => p.settings.rack).settings.rack }, a = play(card, patch, ['play', 'run 72000']).sound, b = play(card, patch, [...dials, 'play', 'run 72000']).sound;
      need(rms(a) > 1e-3 && a.every((v, k) => v === b[k]), `the colour dials are heard in Points (${name})`);
    }
    // In, and out again: once the last notes have faded nothing is left of it.
    const run = play(card, moving, ['play', 'run 24000', ...COLOUR, 'run 24000', 'set soundMode 0 points', 'run 48000']).sound;
    need(run.every(Number.isFinite) && rms(mono(run, 1.5, 2)) > 1e-3, 'Points is silent after Color');
    return 'not one sample moved';
  },
  async loudness() {
    // The app's own pictures, since how light a picture is decides how loud Points plays it.
    const folder = new URL('../native/apple/App/Pictures/', import.meta.url), browser = await chromium.launch(), page = await browser.newPage(), views = [], w = 640, h = 360;
    for (const name of fs.readdirSync(folder).filter(f => f.endsWith('-wide.jpg'))) {
      const pixels = await page.evaluate(async ([src, w, h]) => {
        const picture = new Image(); picture.src = src; await picture.decode();
        const c = new OffscreenCanvas(w, h).getContext('2d'); c.drawImage(picture, 0, 0, w, h);
        let s = ''; for (const v of c.getImageData(0, 0, w, h).data) s += String.fromCharCode(v);
        return btoa(s);
      }, [`data:image/jpeg;base64,${fs.readFileSync(new URL(name, folder), 'base64')}`, w, h]);
      fs.writeFileSync(at(`${name}.rgba`), Buffer.from(pixels, 'base64')); views.push(at(`${name}.rgba`));
    }
    await browser.close();
    need(views.length === 5, `${views.length} pictures`);
    // Every patch made for Points, each on the next picture, both ways.
    const ones = PATCHES.filter(p => !p.settings.rack), jobs = ones.map((p, k) => [p, k]), more = [];
    await Promise.all([0, 1, 2, 3].map(async () => {
      for (let job; (job = jobs.pop());) {
        const [p, k] = job, heard = [];
        for (const mode of [[], COLOUR]) {
          const score = at(`l${k}.txt`), out = at(`l${k}.f32`);
          fs.writeFileSync(score, ['begin', ...scoreOf(savedPatch(p)), `set scannerTrim 0 ${trimOf(p.name)}`, ...mode, 'fresh', 'play', 'run 288000'].join('\n'));
          await promisify(execFile)(tool, ['sound', score, views[k % views.length], w, h, out]);
          const bytes = fs.readFileSync(out);
          heard.push(loudness(new Float32Array(bytes.buffer, bytes.byteOffset, bytes.length / 4)));
        }
        more.push(heard[1] - heard[0]);
      }
    }));
    more.sort((a, b) => a - b);
    const middle = more[more.length >> 1];
    need(Math.abs(middle) < 1.5, `Color plays the patches ${middle.toFixed(1)} dB louder than Points`);
    return `${ones.length} patches: ${middle.toFixed(1)} dB louder at the median, half of them from ${more[more.length >> 2].toFixed(1)} to ${more[(3 * more.length) >> 2].toFixed(1)}`;
  },
  patches() {
    const own = JSON.parse(fs.readFileSync(new URL('../native/apple/ChromaKit/Sources/ChromaKit/Resources/app-patches.json', import.meta.url))).filter(p => p.data.soundMode === 'colour' && !p.showpiece), out = [];
    need(own.length === 3, `${own.length} patches play colours`);
    // A checked card, so that every point meets every colour.
    const names = ['navy', 'red', 'green', 'blue', 'violet', 'yellow'], card = paint((x, y) => PAINTS[names[(Math.floor(x / 24) + 2 * Math.floor(y / 24)) % 6]]);
    for (const { name, trim, data } of own) {
      const run = (more) => play(card, { enabledVoices: each(true) }, [`set scannerTrim 0 ${trim}`, 'begin', ...scoreOf(data), ...more, 'fresh', 'play', 'run 288000']).sound, whole = run([]), level = db(rms(whole)), alone = [];
      for (let k = 0; k < data.colourCount; k++) alone.push(db(rms(run(each(0, 6).map((_, n) => `set colourOn ${n} ${+(n === k)}`)))));
      need(level > -32 && level < -14, `${name} plays at ${level.toFixed(1)} dB`);
      need(Math.min(...alone) > level - 22, `${name}: its colours alone are ${alone.map(v => v.toFixed(1))} dB, all of them ${level.toFixed(1)}`);
      out.push(`${name} ${level.toFixed(0)} dB, its colours alone ${alone.map(v => v.toFixed(0)).join(' ')}`);
    }
    return out.join('; ');
  },
  buffers() {
    const moving = { formulaX: 'w * (0.5 + 0.48 * Math.sin(t * 1.5 + i * 0.7))', formulaY: 'h * (0.5 + 0.45 * Math.sin(t * 2.7 + i * 1.3))', scanSpeed: 1, enabledVoices: each(true) }, card = bands(Object.keys(PAINTS)), next = file(bands(['red', 'blue', 'green']));
    const run = (more, block) => play(card, { ...moving, ...more }, [`block ${block}`, ...COLOUR, 'set colourTone 0 0.4', 'play', 'run 48256', 'set colourSpread 0 1', `picture ${next}`, 'run 48000', 'stop', 'run 24000']);
    let load = 0;
    for (const [name, more] of Object.entries({ free: {}, steps: { isSequencerEnabled: true, bpm: 140 }, change: { playOnChange: true }, four: { voiceCount: 4 } })) {
      const a = run(more, 64);
      need(a.sound.every(v => Math.abs(v) <= 1) && rms(mono(a.sound, 0.3, 2)) > 1e-3, `${name}: silent, or too loud`);
      need(rms(mono(a.sound, 2.4, 2.5)) < 1e-3, `${name}: plays on after Stop`);
      for (const block of [471, 4096]) { const b = run(more, block).sound; let d = 0; b.forEach((v, k) => { d = Math.max(d, Math.abs(v - a.sound[k])); }); need(d === 0, `${name}: buffers of ${block} sound different`); }
      need(a.cost.memory === 0, `${name}: ${a.cost.memory} memory calls on the audio thread`);
      load = Math.max(load, a.cost.load);
    }
    need(load < 0.25, `it takes ${(100 * load).toFixed(1)} % of a core`);
    return `64, 471 and 4096 the same, no memory taken, ${(100 * load).toFixed(1)} % of a core at most`;
  },
};
for (const [name, run] of Object.entries(cases)) if (!only || name.includes(only)) console.log(`${name.padEnd(9)} ${await run()}`);
if (fails.length) { console.error(`\nFAIL\n- ${fails.join('\n- ')}`); process.exit(1); }
console.log('\nOK: each colour is an instrument of its own');
