// A video's own sound in the native engine (native/core/src/input.hpp) against the web's way of
// playing it, src/audio/videoSound.ts (roadmap 2.62). The sound comes in pieces, a little ahead of
// time, as the system hands over a video's. Measured:
//   apart     how far the spectra are from the web's, in dB under the sound: straight to the master
//             bus, and through the scanner's effects at a patch's trim
//   level     the difference in loudness
//   ceiling   a loud video with a loud patch never passes the limiter's
//   place     how late it is heard: in pieces of any size, after the speakers or the video stood
//             still, and as a video goes round
//   rates     44.1 and 96 kHz against the same sound made at 48
//   clicks    Stop, Play, mute, effects on and off, going round, pieces that fail to come: the
//             sharpest bend in a held tone, beside the tone's own
//   buffers, memory, load, notices   as in native-sound-check.mjs
//   node scripts/native-video-check.mjs
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { chromium, esbuild, root } from './patch-app.mjs';
import { PATCHES, buildEngine, savedPatch, scoreOf, trimOf, work } from './native/engine.mjs';
import { apart, db, rms, withoutOffset } from './native/compare.mjs';

const SR = 48000, LIMIT = -40; // dB
const fails = [], need = (ok, what) => { if (!ok) fails.push(what); };
const patchOf = (name) => savedPatch(PATCHES.find(p => p.name === name));

// ---------- The native engine ----------
const tool = buildEngine(), rgba = path.join(work, 'picture.rgba');
fs.writeFileSync(rgba, new Uint8Array(4 * 4 * 4).fill(255));
let files = 0;
/** Left and right in turn, from a function of the time and the side. */
const make = (seconds, f, rate = SR) => { const x = new Float32Array(2 * Math.round(seconds * rate)); for (let i = 0; i < x.length; i++) x[i] = f(Math.floor(i / 2) / rate, i % 2); return x; };
const save = (x) => { const to = path.join(work, `${++files}.f32`); fs.writeFileSync(to, Buffer.from(x.buffer, x.byteOffset, x.byteLength)); return to; };
function play(lines) {
  const n = ++files, score = path.join(work, `${n}.txt`), out = path.join(work, `${n}.out`);
  fs.writeFileSync(score, lines.join('\n'));
  const told = JSON.parse(execFileSync(tool, ['sound', score, rgba, '4', '4', out])), d = fs.readFileSync(out);
  const x = new Float32Array(d.buffer.slice(d.byteOffset, d.byteOffset + d.byteLength));
  need(told.memory === 0, `took or gave back memory ${told.memory} times while playing`);
  need(x.every(Number.isFinite), 'not a number');
  return { x, ...told };
}
/** The engine with nothing of its own to play, unless the patch says so. */
const start = ({ patch = patchOf('First Light'), scanner = false, trim = 0, volume = 1, level = 1, through = false, more = [], block = 512 } = {}) =>
  [`block ${block}`, 'begin', ...scoreOf(patch), `set isSynthMatrixEnabled 0 ${+scanner}`, `set scannerTrim 0 ${trim}`, `set volume 0 ${volume}`, ...more, `input level ${level} ${+through}`, 'fresh'];
/**
 * A player's pieces: `piece` samples each, handed over so that the last of each is due `ahead` seconds later, as a
 * device asks for them. Between two the engine runs for as long as a piece lasts.
 */
const pieces = (seconds, { rate = SR, piece = 1024, ahead = 0.1 } = {}) => {
  const lines = [], first = Math.max(1, Math.ceil(ahead * rate / piece));
  let ran = 0;
  for (let k = 0; ran < Math.round(seconds * SR); k++) {
    lines.push(`input write ${piece} ${(k + 1) * piece / rate - ran / SR}`);
    if (k + 1 < first) continue;
    const to = Math.min(Math.round((k + 2 - first) * piece / rate * SR), Math.round(seconds * SR));
    lines.push(`run ${to - ran}`);
    ran = to;
  }
  return lines;
};

// ---------- The web ----------
const code = (await esbuild.build({
  stdin: { contents: "export * from './audio/masterBus'; export * from './audio/effectChain'; export * from './audio/videoSound'; export { Noise } from './rack/voices'; export * from './bounce/offlineClock';", resolveDir: path.join(root, 'src'), loader: 'ts' },
  bundle: true, write: false, format: 'iife', globalName: 'M', target: 'es2022',
})).outputFiles[0].text;
const b = await chromium.launch(), pg = await b.newPage(), errs = [];
pg.on('pageerror', e => errs.push(e.message));
await pg.setContent('<!doctype html><title>check</title>');
await pg.addScriptTag({ content: code });
/** The app's own routing. An offline context can't have a <video>, so its source node plays the same samples. */
const web = async (x, { patch, trim = 0, through = false, volume = 1 }) => {
  const text = await pg.evaluate(async ({ x64, patch, trim, through, volume, SR }) => {
    const M = window.M, x = new Float32Array(Uint8Array.from(atob(x64), c => c.charCodeAt(0)).buffer);
    const ctx = new OfflineAudioContext(2, x.length / 2, SR), gain = 10 ** (trim / 20);
    const roll = (make) => { const noise = new M.Noise(1), random = Math.random; Math.random = () => (noise.next() + 1) / 2; try { return make(); } finally { Math.random = random; } };
    M.setOfflineClock(new M.OfflineClock());
    const bus = roll(() => M.buildMasterBus(ctx, { volume, playing: false, ceilingDb: -1, reverb: true }));
    bus.output.connect(ctx.destination);
    const { scanner: effects } = roll(() => M.buildEffects(ctx, { scannerTrim: gain, sounding: () => false }));
    effects.output.connect(bus.input);
    roll(() => effects.set(Object.fromEntries(['character', 'movement', 'diffusion', 'texture'].map(s => [s, { effect: patch[`${s}Effect`], params: patch[`${s}Params`] }])), true));
    bus.setLevel(volume, true, 0);
    bus.setEffects({ reverbSend: patch.masterReverbSend ?? 0, compression: patch.masterCompression ?? 0, saturation: patch.masterSaturation ?? 0, filterCutoff: patch.masterFilterCutoff ?? 1 }, 0);
    const source = ctx.createBufferSource(), buffer = ctx.createBuffer(2, x.length / 2, SR);
    for (const side of [0, 1]) buffer.getChannelData(side).forEach((_, i, d) => { d[i] = x[2 * i + side]; });
    source.buffer = buffer;
    ctx.createMediaElementSource = () => source;
    M.routeVideoSound(ctx, {}, through ? effects.input : bus.input, through ? 1 / gain : 1);
    source.start();
    const made = await ctx.startRendering(), both = new Float32Array(made.length * 2);
    for (const side of [0, 1]) made.getChannelData(side).forEach((v, i) => { both[2 * i + side] = v; });
    const bytes = new Uint8Array(both.buffer); let s = '';
    for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode(...bytes.subarray(i, i + 32768));
    return btoa(s);
  }, { x64: Buffer.from(x.buffer).toString('base64'), patch, trim, through, volume, SR });
  return new Float32Array(new Uint8Array(Buffer.from(text, 'base64')).buffer);
};

// Something like music: a chord that is struck twice a second, another on each side, and hits.
const music = (t, side) => { const since = (t + 0.4) % 0.5; return t < 0.1 ? 0 : 0.25 * Math.exp(-since / 0.15) * Math.min(1, since / 0.004) * [196, 246.9, 293.7, 1174.7, 3520].reduce((v, hz, k) => v + Math.sin(2 * Math.PI * hz * t * (side ? 1.002 : 1)) / (1 + k * 0.5), 0); };
const SECONDS = 3, song = make(SECONDS, music), songFile = save(song);
const withEffects = (name) => ({ patch: patchOf(name), trim: trimOf(name), through: true });
const plain = patchOf('First Light');
const cases = {
  'straight to the bus': { patch: plain, trim: trimOf('First Light') },
  'every master slider': { patch: { ...plain, masterReverbSend: 0.5, masterCompression: 0.6, masterSaturation: 0.4, masterFilterCutoff: 0.7 } },
  ...Object.fromEntries(['First Light', 'Deep Sea Echo', 'Glass Cathedral', 'Golden Hour'].map(name => [`through ${name}`, withEffects(name)])),
  'loud, into the limiter': { patch: plain, gain: 3 },
};
let load = 0;
console.log('                              apart    level   web level');
for (const [name, c] of Object.entries(cases)) {
  const x = c.gain ? song.map(v => v * c.gain) : song, ref = await web(x, c);
  const own = play([...start(c), `input open ${SR} ${c.gain ? save(x) : songFile}`, 'play', ...pieces(SECONDS)]);
  const gap = apart(withoutOffset(own.x), withoutOffset(ref)), level = db(rms(own.x)) - db(rms(ref));
  load = Math.max(load, own.load);
  console.log(`  ${name.padEnd(25)} ${gap.toFixed(1).padStart(7)}  ${level.toFixed(3).padStart(7)}  ${db(rms(ref)).toFixed(1).padStart(6)}`);
  need(db(rms(ref)) > -50, `${name}: the web is silent, so nothing is compared`);
  need(gap < LIMIT, `${name}: ${gap.toFixed(1)} dB apart, over ${LIMIT}`);
}
await b.close();
need(!errs.length, `the page complained: ${errs.slice(0, 3).join(' | ')}`);

const usual = [...start(), `input open ${SR} ${songFile}`, 'play', ...pieces(SECONDS)], ref = play(usual).x;
for (const block of [64, 471, 4096]) {
  const y = play([...start({ block }), ...usual.slice(start().length)]).x, d = y.reduce((m, v, i) => Math.max(m, Math.abs(v - ref[i])), 0);
  console.log(`Buffers of ${block}: differ by ${d}`);
  need(d === 0, `buffers of ${block} change the sound by ${d}`);
}
for (const [what, c] of Object.entries({ '0.5 dB': { level: 10 ** (0.5 / 20) }, 'effects that should be off': { through: true } })) {
  const gap = apart(play([...start(c), ...usual.slice(start().length)]).x, ref);
  console.log(`Notices ${what}: ${gap.toFixed(1)} dB`);
  need(gap > LIMIT + 10, `would miss ${what}`);
}

// ---------- The ceiling ----------
{
  const loud = save(make(2, (t, side) => Math.sign(Math.sin(2 * Math.PI * (side ? 110 : 82) * t)))), c = { scanner: true, more: ['set ampMod 0 5'] };
  const both = play([...start(c), `input open ${SR} ${loud}`, 'play', ...pieces(2)]).x, most = both.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
  console.log(`Loudest sample of a full-scale video over a loud patch: ${db(most).toFixed(2)} dB, the ceiling -1`);
  need(most <= 10 ** (-1 / 20) + 1e-4 && most > 0.5, `a loud video reaches ${db(most).toFixed(2)} dB`);
}

// ---------- Its place ----------
// One sharp hit every 0.25 s, each of another height, so that each says which it is.
const hits = (rate) => make(12, (t) => { const k = Math.round(t / 0.25), since = t - k * 0.25; return k > 0 && Math.abs(since) < 0.001 ? (0.1 + 0.05 * (k % 8)) * Math.cos(Math.PI / 2 * since / 0.001) : 0; }, rate);
const BUS = (() => { const x = play([...start(), `input open ${SR} ${save(make(1, t => (t === 0.5 ? 0.5 : 0)))}`, 'play', ...pieces(1)]).x; let at = 0; for (let i = 0; i < x.length / 2; i++) if (Math.abs(x[2 * i]) > Math.abs(x[2 * at])) at = i; return at / SR - 0.5; })();
console.log(`\nThe bus itself holds sound back by ${(1000 * BUS).toFixed(2)} ms`);
need(BUS >= 0 && BUS < 0.02, 'the bus holds sound back');
const told = play([...start(), 'play', 'run 512']).delay;
console.log(`The engine says ${(1000 * told).toFixed(2)} ms`);
need(Math.abs(told - BUS) < 1.5 / SR, `the engine says that the bus takes ${1000 * told} ms, and it takes ${1000 * BUS}`);
/** The hits in a sound: when each is, less what the bus takes, and which of the eight heights it has. */
const hitsIn = (x, scale) => {
  const found = [];
  for (let i = 0; i < x.length / 2; i++) if (x[2 * i] > 0.02) { let top = i; for (; i < x.length / 2 && i < top + 240; i++) if (x[2 * i] > x[2 * top]) top = i; found.push({ at: top / SR - BUS, kind: Math.round((x[2 * top] / scale - 0.1) / 0.05) }); }
  return found;
};
const hitFile = Object.fromEntries([44100, 48000, 96000].map(rate => [rate, save(hits(rate))]));
const scale = (() => { const x = play([...start(), `input open ${SR} ${hitFile[48000]}`, 'play', ...pieces(0.4)]).x; return x.reduce((m, v) => Math.max(m, v), 0) / 0.15; })();
/** The most a hit is off its place, in ms, and how many there are. `due` gives a hit's place in the output from its place in the video. */
const off = (lines, seconds, from = 0, sooner = 0) => {
  const all = hitsIn(play(lines).x, scale).map(h => ({ ...h, at: h.at + sooner })).filter(h => h.at > from);
  // The place in the video is the output's, less a whole number of rounds: near it, the height says which hit it is.
  const late = all.map(h => { let best = 9; for (let k = 1; k < 48; k++) if (k % 8 === h.kind && Math.abs(h.at - k * 0.25) < Math.abs(best)) best = h.at - k * 0.25; return best; });
  return { most: 1000 * late.reduce((m, v) => (Math.abs(v) > Math.abs(m) ? v : m), 0), count: all.length, wanted: Math.floor((seconds - from) / 0.25 - 0.1) };
};
const place = (name, { most, count, wanted }, allowed) => {
  console.log(`  ${name.padEnd(44)} ${most.toFixed(2).padStart(7)} ms off, ${count} of ${wanted} hits`);
  need(Math.abs(most) <= allowed && count >= wanted, `${name}: ${most.toFixed(2)} ms off (${allowed} allowed), ${count} of ${wanted} hits`);
};
for (const [rate, piece, ahead] of [[48000, 1024, 0.1], [48000, 4096, 0.3], [48000, 256, 0.05], [44100, 1024, 0.1], [44100, 4096, 0.2], [96000, 4096, 0.1]])
  place(`${rate} Hz, ${piece} at once, ${ahead} s ahead`, off([...start(), `input open ${rate} ${hitFile[rate]}`, 'play', ...pieces(3, { rate, piece, ahead })], 3), 0.5);
{
  // A film made without playing the video (MovieScene.swift): at each picture what is due until a quarter of a second after it.
  // Nobody waits for it, so its sound is handed over sooner by what the bus takes, and comes with its picture.
  const lines = [], n = SR / 30;
  for (let k = 0, written = 0; k < 90; k++) {
    for (const to = (k + 1) * n + SR / 4; written < to;) { const next = Math.min(to, written + 1024); lines.push(`input write ${next - written} ${(next - k * n) / SR - told}`); written = next; }
    lines.push(`run ${n}`);
  }
  place('a film\'s export, from its first sample', off([...start(), `input open ${SR} ${hitFile[SR]}`, 'play', ...lines], 3, 0, told), 0.05);
}
// Handed over only as it is due: it can't be on time, but it must be whole and no later than it has to.
place('1024 at once, not ahead at all', off([...start(), `input open ${SR} ${hitFile[SR]}`, 'play', ...pieces(3, { ahead: 0 })], 3), 50);
{
  // The speakers take 0.7 s to start, while the video plays on: that much of it is never heard.
  const late = [];
  let ran = 0, lost = 0;
  for (const line of pieces(3)) { if (line.startsWith('run')) { ran += +line.split(' ')[1]; if (ran <= 0.7 * SR) { lost = ran / SR; continue; } } late.push(line); }
  const all = hitsIn(play([...start(), `input open ${SR} ${hitFile[SR]}`, 'play', ...late]).x, scale).map(h => ({ ...h, at: h.at + lost })).filter(h => h.at > lost + 0.3); // Play itself rises for that long
  const most = 1000 * Math.max(...all.map(h => Math.abs(h.at - Math.round(h.at / 0.25) * 0.25))), right = all.every(h => h.kind === Math.round(h.at / 0.25) % 8);
  console.log(`  ${`the speakers start ${lost.toFixed(2)} s late`.padEnd(44)} ${most.toFixed(2).padStart(7)} ms off, ${all.length} hits, ${right ? 'the right ones' : 'others'}`);
  need(right && all.length >= 7 && most < 25, `after the speakers start late it is ${most.toFixed(1)} ms off`);
}
{
  // For 0.5 s no piece comes, though the video goes on; then they come as before.
  const lines = pieces(4).map((l, i, all) => { const at = all.slice(0, i).reduce((s, x) => s + (x.startsWith('run') ? +x.split(' ')[1] : 0), 0) / SR; return l.startsWith('input write') && at > 1 && at < 1.5 ? l.replace('write', 'skip') : l; });
  place('no pieces for 0.5 s, afterwards', off([...start(), `input open ${SR} ${hitFile[SR]}`, 'play', ...lines], 4, 1.8), 25);
}
{
  // It goes round: at 2 s it is back at 0, and the pieces of the new round are handed over 0.1 s before.
  const piece = 960, lines = [];
  for (let k = 0; k < 200; k++) { const end = (k + 1) * piece, fresh = end - piece === 2 * SR || end - piece === 4 * SR; if (fresh) lines.push('input go 0'); lines.push(`input write ${piece} ${(end - Math.max(0, k - 4) * piece) / SR}`); if (k >= 4) lines.push(`run ${piece}`); }
  const all = hitsIn(play([...start(), `input open ${SR} ${hitFile[SR]}`, 'play', ...lines]).x, scale);
  const wrong = all.filter(h => { const t = h.at % 2, k = Math.round(t / 0.25); return Math.abs(t - k * 0.25) > 0.0005 || h.kind !== k % 8; });
  console.log(`  going round every 2 s                        ${wrong.length} of ${all.length} hits off their place`);
  need(all.length >= 13 && !wrong.length, `going round, ${wrong.length} of ${all.length} hits are off their place`);
}

// ---------- Other rates ----------
for (const rate of [44100, 96000]) {
  const tones = (t, side) => 0.1 * [220, 1000, 5000, 12000, 16000].reduce((v, hz) => v + Math.sin(2 * Math.PI * hz * t + side), 0);
  const gap = apart(play([...start(), `input open ${rate} ${save(make(2, tones, rate))}`, 'play', ...pieces(1.5, { rate })]).x, play([...start(), `input open ${SR} ${save(make(2, tones))}`, 'play', ...pieces(1.5)]).x);
  console.log(`${rate} Hz against 48000: ${gap.toFixed(1)} dB`);
  need(gap < -50, `${rate} Hz is ${gap.toFixed(1)} dB from the same sound at 48000`);
}
{
  const x = play([...start(), `input open 96000 ${save(make(2, t => 0.5 * Math.sin(2 * Math.PI * 30000 * t), 96000))}`, 'play', ...pieces(1.5, { rate: 96000 })]).x, left = db(rms(x.subarray(SR)));
  console.log(`A tone of 30 kHz leaves ${left.toFixed(1)} dB`);
  need(left < -80, `what is too high to hear folds back at ${left.toFixed(1)} dB`);
}

// ---------- Clicks ----------
{
  const tone = save(make(6, t => 0.4 * Math.sin(2 * Math.PI * 220 * t))), open = `input open ${SR} ${tone}`;
  /** The sharpest bend from sample to sample, over the tone's own. */
  const bend = (lines, from = 0.2) => { const x = play([...start(), open, 'play', ...lines]).x; let most = 0; for (let i = Math.round(from * SR); i < x.length / 2 - 1; i++) most = Math.max(most, Math.abs(x[2 * i - 2] - 2 * x[2 * i] + x[2 * i + 2])); return most; };
  const lines = pieces(2), at = (n, ...what) => [...lines.slice(0, 2 * n), ...what, ...lines.slice(2 * n)], held = bend(lines);
  const jump = (n) => at(n, 'input go 100013');
  const through = [...start({ through: true }), open, 'play', ...lines], x = play(through).x; let own = 0; for (let i = SR / 5; i < x.length / 2 - 1; i++) own = Math.max(own, Math.abs(x[2 * i - 2] - 2 * x[2 * i] + x[2 * i + 2]));
  console.log(`  Through First Light's effects the tone's own is ${(own / held).toFixed(1)} times that`);
  const tries = { Stop: at(40, 'stop'), 'Stop and Play': at(40, 'stop', `run ${SR}`, 'play'), mute: at(40, 'input level 0 0'), 'effects on': at(40, 'input level 1 1'), 'going round': jump(40), 'no more pieces': [...lines.slice(0, 80), `run ${SR}`], 'taken out': at(40, 'input close') };
  for (const [what, more] of Object.entries(tries)) { const most = bend(more) / held; console.log(`  ${what.padEnd(16)} ${most.toFixed(1)} times the tone's own bend`); need(most < 12, `${what} clicks: ${most.toFixed(1)} times the tone's own bend`); }
  // What a cut would be, so that the limit means something.
  const cut = make(2, t => (t < 1.0007 ? 0.4 * Math.sin(2 * Math.PI * 220 * t) : 0)), planted = play([...start(), `input open ${SR} ${save(cut)}`, 'play', ...pieces(2)]).x;
  let most = 0; for (let i = SR / 5; i < planted.length / 2 - 1; i++) most = Math.max(most, Math.abs(planted[2 * i - 2] - 2 * planted[2 * i] + planted[2 * i + 2]));
  console.log(`  Notices a cut: ${(most / held).toFixed(0)} times`);
  need(most / held > 60, 'would miss a cut');
}
console.log(`\nThe engine takes at most ${(100 * load).toFixed(1)} % of the time there is, on this machine`);
need(load < 0.25, 'the engine is too slow for a phone');
if (fails.length) { console.error(`\nFAIL\n- ${[...new Set(fails)].join('\n- ')}`); process.exit(1); }
console.log('\nOK: a video\'s own sound plays as the web\'s does');
