// Sound check for the Rack (PLAN 27). Runs src/rack (the code the audio worklet runs) in
// Node and measures:
//   1. tuning: each instrument's fundamental at 55 to 880 Hz, in cents off the note
//   2. drift: at full Drift a voice wanders, but stays under 12 cents
//   3. timing: a note asked for in the middle of a block starts on that sample
//   4. the showcase patches over the same made-up picture: loudness (BS.1770, ungated),
//      peak, and crackle, the energy over 12 kHz in the held patches, where there should be none
//   5. silence: after the notes are let go the whole Rack decays, and never blows up
//   6. processor load with all sixteen voices held and every effect on
//   7. the drone's and the sequencer's four voices (bank.ts): pitch under an LFO, level of
//      each instrument, a new note against what the last one left waiting, load, and that
//      the space costs nothing once it is silent
//   8. the cables (cables.ts): every voltage reaches the dials, each voice has its own, one
//      patched hard to any dial doesn't click, and they go with the patch that had them
//   node scripts/rack-check.mjs [--wav dir]
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const bundle = require('esbuild').buildSync({
  stdin: { contents: `export * from './engine'; export * from './bank'; export * from './cables'; export { Space } from './space'; export * from './striker'; export * from './settings'; export * from './patches'; export { SCALES, quantizeFrequency } from '../lib/perceptual'; export { loudnessWeight } from '../audio/headroom';`, resolveDir: path.join(root, 'src/rack'), loader: 'ts' },
  bundle: true, write: false, format: 'cjs', platform: 'node', target: 'es2022', external: ['lucide-react'],
}).outputFiles[0].text;
const m = { exports: {} };
new Function('module', 'exports', 'require', bundle)(m, m.exports, n => n === 'lucide-react' ? new Proxy({}, { get: () => null }) : require(n));
const { Patchbay, patchbay, CABLE_TO, CABLE_FROM, RackEngine, VoiceBank, Space, DRONE_DIALS, SEQ_DIALS, Striker, RACK_DEFAULT, RACK_MODELS, RACK_PATCHES, RACK_VOICE_LEVEL, SCALES, quantizeFrequency, loudnessWeight } = m.exports;
const wavAt = process.argv.indexOf('--wav'), wavDir = wavAt > 0 ? process.argv[wavAt + 1] : null;

const SR = 48000, fails = [];
const expect = (ok, what) => { if (!ok) fails.push(what); return ok ? 'ok  ' : 'FAIL'; };
const db = x => 10 * Math.log10(x + 1e-20);

function render(settings, events, seconds) {
  const e = new RackEngine(SR); e.set({ ...RACK_DEFAULT, ...settings }); events.forEach(v => e.push(v));
  const n = Math.floor(seconds * SR / 128) * 128, out = [new Float32Array(n), new Float32Array(n)], L = new Float32Array(128), R = new Float32Array(128);
  for (let i = 0; i < n; i += 128) { e.process(L, R, 128, i / SR); out[0].set(L, i); out[1].set(R, i); }
  return out;
}
const note = (hz, o = {}) => ({ at: 0, voice: 0, hz, level: 0.7, bright: 0.6, pan: 0, open: true, strike: true, ...o });
const DRY = { space: 0, echo: 0, echoFeedback: 0, shimmer: 0, drift: 0, strum: 0 };

/** Cents between `hz` and the strongest partial within a semitone of it. */
function centsOff(x, hz, from, span) {
  const a = Math.round(from * SR), n = Math.round(span * SR); let best = 0, at = 0;
  const power = c => { const w = 2 * Math.PI * hz * 2 ** (c / 1200) / SR; let re = 0, im = 0; for (let i = 0; i < n; i++) { const v = x[a + i] * (0.5 - 0.5 * Math.cos(2 * Math.PI * i / n)); re += v * Math.cos(w * i); im += v * Math.sin(w * i); } return re * re + im * im; };
  for (let c = -96; c <= 96; c += 8) { const p = power(c); if (p > best) { best = p; at = c; } }
  for (let c = at - 7, mid = at; c <= mid + 7; c++) { const p = power(c); if (p > best) { best = p; at = c; } }
  return at;
}

console.log('tuning, cents off the note');
for (const model of RACK_MODELS) {
  const row = [55, 110, 220, 440, 880].map(hz => centsOff(render({ ...DRY, model, body: 0, timbre: 0.3, decay: 0.8, hold: model === 'fold' || model === 'ladder' ? 1 : 0 }, [note(hz)], 1.3)[0], hz, 0.25, 1));
  console.log(` ${expect(row.every(c => Math.abs(c) <= 6), `${model} is out of tune: ${row}`)} ${model.padEnd(7)} ${row.map(c => String(c).padStart(4)).join('')}`);
}

{
  const x = render({ ...DRY, model: 'fold', timbre: 0.1, hold: 1, drift: 1 }, [note(440)], 14)[0];
  const row = Array.from({ length: 12 }, (_, k) => centsOff(x, 440, 1 + k, 1)), range = Math.max(...row) - Math.min(...row);
  console.log(`drift at full\n ${expect(range >= 2 && Math.max(...row.map(Math.abs)) <= 12, `drift ${row}`)} ${row.join(' ')} cents, second by second`);
}

{
  const start = at => render({ ...DRY, model: 'bell' }, [note(220, { at })], 0.2)[0].findIndex(v => Math.abs(v) > 1e-7);
  const early = start(0.1), row = [1, 37, 64, 200].map(k => start(0.1 + k / SR) - early - k);
  console.log(`timing\n ${expect(row.every(d => Math.abs(d) <= 1), `notes asked for 1, 37, 64 and 200 samples later came ${row} samples off`)} notes asked for 1, 37, 64 and 200 samples later are ${row.join(', ')} samples off`);
}

console.log('notes let go before their rolled strike plays');
for (const model of RACK_MODELS) {
  // All sixteen gates open together at full Strum, so the last strike is 0.68 s late, and close
  // after 50 ms. Then one that closes and opens again while its strike waits must still sound.
  const play = (gates) => {
    const st = new Striker(), events = [];
    for (let t = 0.1; t < 2; t += 1 / 60) for (let i = 0; i < 16; i++) { const e = st.read(i, t, { hz: 110 * 1.15 ** i, level: 0.6, bright: 0.6, pan: 0, open: gates(t, i) }, 1); if (e) events.push(e); }
    const x = render({ ...DRY, model, hold: 0.85, strum: 1, decay: 0.3 }, events, 8)[0];
    return db(x.slice(7 * SR, 8 * SR - 128).reduce((a, v) => a + v * v, 0) / (SR - 128));
  };
  const after = play(t => t < 0.15), again = play((t, i) => i === 15 && (t < 0.15 || t > 0.25));
  console.log(` ${expect(after < -80, `${model} still sounds 6 s after every gate closed: ${after.toFixed(0)} dB`)} ${model.padEnd(7)} ${after.toFixed(0)} dB 6 s after the gates closed`);
  expect(again > -60, `${model}: a gate opened again is silent: ${again.toFixed(0)} dB`);
}

// K-weighting at 48 kHz (BS.1770).
function kPower(ch, from, to) {
  let s = 0;
  for (const x of ch) {
    let a1 = 0, a2 = 0, b1 = 0, b2 = 0, c1 = 0, c2 = 0;
    for (let i = from; i < to; i++) {
      const y = 1.53512485958697 * x[i] - 2.69169618940638 * a1 + 1.19839281085285 * a2 + 1.69065929318241 * b1 - 0.73248077421585 * b2; a2 = a1; a1 = x[i];
      const z = y - 2 * b1 + b2 + 1.99004745483398 * c1 - 0.99007225036621 * c2; b2 = b1; b1 = y; c2 = c1; c1 = z; s += z * z;
    }
  }
  return s / (to - from);
}
/** Power above 12 kHz: a fourth-order high-pass. */
function top(x, from, to) {
  const w = 2 * Math.PI * 12000 / SR, al = Math.sin(w) / 1.414, c = Math.cos(w), a0 = 1 + al, B = (1 + c) / 2 / a0;
  let y = x.slice(from, to);
  for (let p = 0; p < 2; p++) { let x1 = 0, x2 = 0, y1 = 0, y2 = 0; y = y.map(v => { const o = B * v - 2 * B * x1 + B * x2 + 2 * c / a0 * y1 - (1 - al) / a0 * y2; x2 = x1; x1 = v; y2 = y1; y1 = o; return o; }); }
  let s = 0; for (const v of y) s += v * v; return s / y.length;
}

console.log('patches                loudness   peak   over 12 kHz   strikes/s   tail');
const PLAY = 20, REST = 22, loud = [];
for (const p of RACK_PATCHES) {
  const s = p.settings, scale = SCALES[s.scaleName].map(d => (d + s.rootNoteIndex) % 12).sort((a, b) => a - b);
  const striker = new Striker(), events = [], dt = s.isSequencerEnabled ? 60 / s.bpm / 4 : 1 / 60, open = Array(16).fill(false); let strikes = 0;
  for (let t = 0.05; t < PLAY; t += dt) for (let i = 0; i < 16; i++) {
    if (!s.enabledVoices[i]) continue;
    // A picture of slow bands: each point crosses light and dark, warm and cold, at its own pace.
    const u = t * s.scanSpeed, lit = 0.5 + 0.45 * Math.sin(u * 1.3 + i * 2.1), hue = Math.sin(u * 0.7 + i * 1.3);
    const f = quantizeFrequency((s.baseFreq + s.freqRange / 16) * ((s.baseFreq + s.freqRange) / (s.baseFreq + s.freqRange / 16)) ** ((15 - i) / 15) * 2 ** (hue * 0.5), scale);
    open[i] = lit > s.triggerThreshold * (open[i] ? 0.6 : 1);
    const e = striker.read(i, t, { hz: f, level: Math.min(1, lit * loudnessWeight(f, s.loudnessContour) * RACK_VOICE_LEVEL), bright: lit, pan: i / 7.5 - 1, open: open[i] }, s.rack.strum);
    if (e) { events.push(e); strikes += e.strike; }
  }
  for (let voice = 0; voice < 16; voice++) events.push(note(220, { at: PLAY, voice, open: false, strike: false, level: 0 }));
  const out = render(s.rack, events, PLAY + REST), n = PLAY * SR;
  let peak = 0, bad = 0; for (const c of out) for (const v of c) { if (!Number.isFinite(v)) bad++; peak = Math.max(peak, Math.abs(v)); }
  const lufs = -0.691 + db(kPower(out, SR, n)), high = db(top(out[0], SR, n)) - db(out[0].slice(SR, n).reduce((a, v) => a + v * v, 0) / (n - SR));
  const tail = -0.691 + db(kPower(out, n + (REST - 1) * SR, n + REST * SR - 128)); loud.push(lufs);
  const held = s.rack.hold > 0.5 && s.rack.model !== 'string';
  const ok = !bad && peak < 0.67 && lufs > -27 && lufs < -16 && tail < -65 && (!held || high < -60);
  console.log(` ${expect(ok, `${p.name}: bad ${bad}, peak ${peak.toFixed(2)}, ${lufs.toFixed(1)} LUFS, over 12 kHz ${high.toFixed(0)}, tail ${tail.toFixed(0)}`)} ${p.name.padEnd(18)} ${lufs.toFixed(1).padStart(6)}   ${peak.toFixed(2)}   ${high.toFixed(0).padStart(6)} dB     ${(strikes / PLAY).toFixed(1).padStart(5)}     ${tail.toFixed(0)}`);
  if (wavDir) { fs.mkdirSync(wavDir, { recursive: true }); const b = Buffer.alloc(out[0].length * 8); out[0].forEach((v, i) => { b.writeFloatLE(v, i * 8); b.writeFloatLE(out[1][i], i * 8 + 4); }); fs.writeFileSync(path.join(wavDir, `${p.name.replace(/ /g, '-')}.f32`), b); }
}
console.log(` ${expect(Math.max(...loud) - Math.min(...loud) < 7, `patches are ${(Math.max(...loud) - Math.min(...loud)).toFixed(1)} LU apart`)} ${(Math.max(...loud) - Math.min(...loud)).toFixed(1)} LU between the loudest and the quietest`);

console.log('load with 16 voices held, part of one core');
for (const model of RACK_MODELS) {
  const all = Array.from({ length: 16 }, (_, voice) => note(82 * 1.19 ** voice, { voice }));
  render({ model, hold: 1, shimmer: 0.5 }, all, 0.5); // warm
  const t = performance.now(); render({ model, hold: 1, shimmer: 0.5 }, all, 3); const part = (performance.now() - t) / 3000;
  console.log(` ${expect(part < 0.5, `${model} takes ${(part * 100).toFixed(0)} % of a core`)} ${model.padEnd(7)} ${(part * 100).toFixed(1)} %`);
}

console.log('the drone and the sequencer: four voices, one output each');
/** Voice `k` of a bank told `messages`, for `seconds`. */
function bank(messages, seconds, k = 0) {
  const b = new VoiceBank(SR), n = Math.floor(seconds * SR / 128) * 128, x = new Float32Array(n), out = [0, 1, 2, 3].map(() => new Float32Array(128));
  messages.forEach(m => b.take(m));
  for (let i = 0; i < n; i += 128) { b.process(out, 128, i / SR); x.set(out[k], i); }
  return x;
}
const rms = (x, from, to) => db(x.slice(from * SR, to * SR).reduce((a, v) => a + v * v, 0) / ((to - from) * SR));
for (const model of RACK_MODELS) {
  const models = Array(4).fill(model), still = { ...DRONE_DIALS, drift: 0, body: 0, timbre: 0.3 }, held = { models, dials: DRONE_DIALS };
  // A held note swung 50 cents each way by the LFO, measured at the top of a slow swing, then
  // one moved to another note: it follows both.
  const bent = centsOff(bank([{ models, dials: still }, { bend: { hz: 0.01, cents: 50 } }, { play: note(220) }], 28), 220, 23.5, 3) - 50;
  const moved = centsOff(bank([{ models, dials: still }, { play: note(220) }, { play: note(330, { at: 1, strike: false }) }], 7), 330, 3.5, 3);
  const levels = [55, 110, 220, 440].map(hz => rms(bank([held, { play: note(hz) }], 8), 4, 8));
  const spread = Math.max(...levels) - Math.min(...levels), mean = levels.reduce((a, v) => a + v, 0) / 4;
  // The first note's end falls inside the second: it must not cut it.
  const seq = { models, dials: { ...SEQ_DIALS, hold: 0.8 } }, second = note(220, { at: 0.5 });
  const cut = rms(bank([seq, { play: note(220) }, { play: note(220, { at: 0.8, open: false, strike: false }) }, { play: second }], 2), 1.2, 1.9) - rms(bank([seq, { play: note(220) }, { play: second }], 2), 1.2, 1.9);
  const t = performance.now(); bank([held, ...[0, 1, 2, 3].map(voice => ({ play: note(110 * (voice + 1), { voice }) }))], 4); const part = (performance.now() - t) / 4000;
  console.log(` ${expect(Math.abs(bent) <= 6 && Math.abs(moved) <= 6 && mean > -13 && mean < -7 && spread < 6 && Math.abs(cut) < 1 && part < 0.25, `bank, ${model}: ${bent} and ${moved} cents off, held at ${levels.map(v => v.toFixed(1))} dB, next note ${cut.toFixed(1)} dB, load ${(part * 100).toFixed(1)} %`)} ${model.padEnd(7)} bent ${bent} and moved ${moved} cents off; held at ${mean.toFixed(1)} dB, ${spread.toFixed(1)} dB apart over three octaves; ${(part * 100).toFixed(1)} % of a core`);
}
{
  const s = new Space(SR), L = new Float32Array(128), R = new Float32Array(128), dials = { ...RACK_DEFAULT, ...DRONE_DIALS, echo: 0.4, echoTime: 1.5, echoFeedback: 0.5 };
  const run = (seconds, x) => { let last = 0; const t = performance.now(); for (let i = 0; i < seconds * SR; i += 128) { L.fill(0); R.fill(0); if (x) L[0] = R[0] = x; s.process(L, R, 128, dials); last = Math.max(Math.abs(L[64]), Math.abs(R[64])); } return { load: (performance.now() - t) / seconds / 10, last }; };
  const busy = run(3, 0.5), early = run(4), tail = run(56), idle = run(20), again = run(2, 0.5);
  console.log(` ${expect(early.last > 1e-4 && idle.load < busy.load / 20 && again.last > 0.001, `space: ${JSON.stringify({ busy, early, tail, idle, again })}`)} the space: ${busy.load.toFixed(1)} % of a core sounding, ${idle.load.toFixed(2)} % once silent, and back when a note comes`);
}

console.log('cables');
{
  const s = { ...RACK_DEFAULT, timbre: 0.5, tone: 0.5, space: 0.5, rate: 0.7, cables: CABLE_FROM.map((from, i) => ({ from, to: ['timbre', 'tone', 'decay', 'body'][i], amount: 0.5 })) };
  const bay = patchbay(SR, 16, 101), rows = [], alike = [];
  for (let v = 0; v < 16; v++) bay.hear(v, v / 15, 55 * 2 ** (v / 3));
  for (let i = 0; i < 30 * SR; i += 128) { bay.step(128, s); if (i % 4096 === 0) rows.push(Array.from({ length: 16 }, (_, v) => { const { timbre, tone, decay, body } = bay.read(s, v); return [timbre, tone, decay, body]; })); }
  // light -> timbre and note -> body differ from voice to voice; slow -> tone and steps -> decay also in time.
  const span = a => Math.max(...a) - Math.min(...a), reach = [span(rows[0].map(r => r[0])), Math.min(...rows[0].map((_, v) => span(rows.map(r => r[v][1])))), Math.min(...rows[0].map((_, v) => span(rows.map(r => r[v][2])))), span(rows[0].map(r => r[3]))];
  for (const d of [1, 2]) { const a = rows.map(r => r[0][d] - 0.5), c = rows.map(r => r[1][d] - 0.5), dot = (x, y) => x.reduce((k, v, i) => k + v * y[i], 0); alike.push(Math.abs(dot(a, c) / Math.sqrt(dot(a, a) * dot(c, c)))); }
  const plain = { ...RACK_DEFAULT };
  console.log(` ${expect(reach.every(r => r > 0.6) && alike.every(r => r < 0.6) && bay.read(plain, 3) === plain, `cables: reach ${reach}, two voices alike by ${alike}`)} each voltage at half swings its dial by ${reach.map(r => r.toFixed(2)).join(', ')} of its length; two voices alike by ${alike.map(r => r.toFixed(2)).join(' and ')} of 1`);
}
{
  // The loudest moment over 12 kHz of a held low note, with a stepped voltage patched to each
  // dial, against the same note with that dial still, wherever it stands.
  const click = set => { const x = render({ ...DRY, hold: 1, decay: 0.5, timbre: 0.3, tone: 0.8, body: 0.5, size: 0.5, echoTime: 0.3, ...set }, [note(110, { bright: 0.5 })], 4)[0]; const w = 2 * Math.PI * 12000 / SR, al = Math.sin(w) / 1.414, c = Math.cos(w), a0 = 1 + al, B = (1 + c) / 2 / a0; let y = x; for (let p = 0; p < 2; p++) { let x1 = 0, x2 = 0, y1 = 0, y2 = 0; y = y.map(v => { const o = B * v - 2 * B * x1 + B * x2 + 2 * c / a0 * y1 - (1 - al) / a0 * y2; x2 = x1; x1 = v; y2 = y1; y1 = o; return o; }); } let top = 0; for (let i = SR; i < y.length; i++) top = Math.max(top, Math.abs(y[i])); return 20 * Math.log10(top + 1e-10); };
  for (const model of RACK_MODELS) {
    const row = CABLE_TO.map(to => { const base = { model, space: 0.5, echo: 0.5, shimmer: 0.5 }; return [to, Math.max(-70, ...[0, 0.5, 1].map(v => click({ ...base, [to]: v }))), click({ ...base, rate: 1, cables: [{ from: 'steps', to, amount: 0.5 }] })]; });
    const worst = row.reduce((a, r) => r[2] - r[1] > a[2] - a[1] ? r : a);
    console.log(` ${expect(worst[2] - worst[1] < 3, `${model}: a cable to ${worst[0]} clicks, ${worst[2].toFixed(0)} dB over 12 kHz against ${worst[1].toFixed(0)}`)} ${model.padEnd(7)} no dial clicks: at worst (${worst[0]}) ${worst[2].toFixed(0)} dB over 12 kHz, ${worst[1].toFixed(0)} allowed for the dial held still`);
  }
}
{
  const e = new RackEngine(SR), cables = [{ from: 'steps', to: 'timbre', amount: 1 }];
  e.set({ ...RACK_DEFAULT, cables, rate: 1 }); e.set({ ...RACK_DEFAULT });
  const four = [...CABLE_FROM].map((from, i) => ({ from, to: CABLE_TO[i], amount: 0.3 })), all = Array.from({ length: 16 }, (_, voice) => note(82 * 1.19 ** voice, { voice }));
  const load = set => { render({ hold: 1, ...set }, all, 0.5); const t = performance.now(); render({ hold: 1, ...set }, all, 3); return (performance.now() - t) / 30; };
  const without = load({}), with4 = load({ cables: four });
  console.log(` ${expect(!e.settings.cables?.length && with4 < 50, `cables left after another patch: ${JSON.stringify(e.settings.cables)}; load ${with4}`)} they leave with their patch; sixteen voices with four cables take ${with4.toFixed(1)} % of a core, ${without.toFixed(1)} without`);
}

if (fails.length) { console.error('\nFAILED\n' + fails.map(f => ' - ' + f).join('\n')); process.exit(1); }
console.log('\nall ok');
