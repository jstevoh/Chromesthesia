// Check for the number of voices (PLAN 14m, research S10, roadmap 1.32, 1.70).
//   same    - with 16 voices every pitch is what it was before the choice was there, and 4 and
//             8 play what they did when they were the only other choices (a fixture)
//   any     - every count from 1 to 16: its voices follow different places of the path, are in
//             order from high to low, stay in earshot, detune apart, and share out the Rack's
//             voices with the bass on the lowest; one point is never at the picture's edge;
//             a patch with more than 16, from the app, opens with 16, and older switches fit
//   apart   - the notes each number of voices plays on a busy picture, each rendered in an
//             OfflineAudioContext with its own tone: how many have a spectral peak to
//             themselves, with nothing within 3 semitones (about the ear's critical band).
//             With 4, one colour under every point is still four notes an octave apart.
//   gate    - Play on change over stripes and over even colour: notes against changes
//   level   - the built app's Export WAV of Classic and Rack patches, on a busy picture: the
//             loudness with 8, 4, 2 and 1 voices against the patch's own 16
//   app     - in a built dist/, on a 1440 px desktop and a 390 px phone: 8, 4, 11, 1; as many
//             oscillators move, live and in an export, and MIDI plays four channels; the
//             switches, the legend, a reload and the way back to 16; Play on change is
//             silent on one colour; the panel fits and its targets are 44 px for a finger
//   node scripts/voices-check.mjs [distDir] [--app] [--shots dir]        (about 100 s, 180 beside other checks)
import { createRequire } from 'node:module';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright'), esbuild = require('esbuild');

const args = process.argv.slice(2), si = args.indexOf('--shots'), shots = si >= 0 ? args[si + 1] : null;
if (shots) fs.mkdirSync(shots, { recursive: true });
const dir = path.resolve(args.find((a, i) => !a.startsWith('--') && (si < 0 || i !== si + 1)) || 'dist');
const fails = [], out = {};
const bundle = (format, globalName) => esbuild.buildSync({
  stdin: { contents: ['lib/perceptual', 'lib/formula', 'voices/voices', 'voices/onChange', 'legend/noteLegend', 'patch/patchFormat', 'presets/scanPatterns'].map(f => `export * from './src/${f}';`).join('\n'), resolveDir: path.resolve(import.meta.dirname, '..'), loader: 'ts' },
  bundle: true, write: false, format, globalName, platform: 'neutral',
}).outputFiles[0].text;
const V = await import('data:text/javascript;base64,' + Buffer.from(bundle('esm')).toString('base64'));
let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const semis = (a, b) => 12 * Math.log2(a / b), PENTA = [0, 2, 4, 7, 9];

// ---- same
let differ = 0, tried = 0;
for (const mode of ['octaves', 'linear', 'picture']) for (const traitIsHue of [true, false]) for (let i = 0; i < 16; i++) for (let k = 0; k < 40; k++) {
  const p = { mode, i, baseFreq: 30 + rnd() * 800, freqRange: rnd() * 2000, freqMod: rnd() * 600, pitchModSemis: 24 * rnd(), trait: rnd(), traitIsHue, hasHue: k % 7 > 0, rootPc: k % 12, prevOffset: k % 3 ? 24 * rnd() - 12 : null };
  tried++;
  if (JSON.stringify(V.pitchOf(16, p)) !== JSON.stringify(V.voiceFrequency({ ...p, n: 16 })) || V.pathPlace(i, 16) !== i || V.rackVoiceOf(i, 16) !== i || V.filterOctaves(i, 16) !== 0) differ++;
}
out.same = { tried, differ };
if (differ) fails.push(`16 voices: ${differ} of ${tried} pitches are not what they were`);

/** What 4 and 8 voices play, as text: written by `--write-few` from the code of roadmap 1.32. */
const FEW = path.join(import.meta.dirname, 'fixtures/few-voices-1.json');
const fewNow = () => {
  const said = {}; seed = 1234;
  for (const count of [4, 8]) for (let i = 0; i < count; i++) {
    said[`${count}/${i}`] = [V.pathPlace(i, count), V.rackVoiceOf(i, count), V.filterOctaves(i, count), V.toneName(i), V.unisonCents(i, count), V.fixedLevelLift(count),
      ...['octaves', 'linear', 'picture'].flatMap(mode => [true, false].flatMap(traitIsHue => Array.from({ length: 12 }, (_, k) =>
        V.pitchOf(count, { mode, i, baseFreq: 30 + rnd() * 800, freqRange: rnd() * 2000, freqMod: rnd() * 600, pitchModSemis: 24 * rnd(), trait: rnd(), traitIsHue, hasHue: k % 7 > 0, rootPc: k, prevOffset: k % 3 ? 24 * rnd() - 12 : null }).freq)))];
  }
  return said;
};
if (args.includes('--write-few')) { fs.writeFileSync(FEW, JSON.stringify(fewNow()).replaceAll('],"', '],\n"') + '\n'); process.exit(); }
const was = JSON.parse(fs.readFileSync(FEW, 'utf8')), is = fewNow();
out.same.few = Object.keys(was).filter(k => JSON.stringify(was[k]) !== JSON.stringify(is[k]));
if (out.same.few.length) fails.push(`4 and 8 voices: ${out.same.few} don't play what they did`);

// ---- any
{
  const bad = [], say = (n, s) => bad.push(`${n}: ${s}`), ALL = Array.from({ length: 16 }, (_, k) => k + 1);
  for (const n of ALL) {
    const each = (f) => Array.from({ length: n }, (_, i) => f(i)), places = each(i => V.pathPlace(i, n)), rack = each(i => V.rackVoiceOf(i, n));
    if (new Set(places).size !== n || places.some(p => !Number.isInteger(p) || p < 0 || p > 15)) say(n, `places ${places}`);
    const whole = Array.from({ length: 16 }, (_, i) => V.rackVoiceOf(i, n)); // the unused too: each is told to be quiet
    if (new Set(whole).size !== 16 || whole.some(p => !(p >= 0 && p < 16))) say(n, `Rack voices ${whole}`);
    const bass = rack.filter(k => k >= 12).length;
    if (bass !== V.bassVoices(n) || (n > 1) !== (rack[n - 1] === 15) || bass > 4) say(n, `${bass} voices on the bass`);
    const cents = each(i => V.unisonCents(i, n));
    if (cents.some(c => !(Math.abs(c) <= 8.001)) || new Set(cents.map(c => c.toFixed(6))).size !== n) say(n, `detuned by ${cents}`);
    if (n < 16) for (const [baseFreq, freqRange] of [[220, 440], [110, 880], [65, 300], [440, 1200], [55, 110], [20, 0], [2000, 2000]]) {
      const f = each(i => V.bandCentre(i, n, baseFreq, freqRange));
      if (f.some((x, i) => !(x > 64 && x < 2101) || (i && !(x < f[i - 1])))) say(n, `resting pitches ${f}`);
      for (const mode of ['octaves', 'linear', 'picture']) for (const traitIsHue of [true, false]) for (const trait of [0, 0.5, 1]) {
        const { freq } = V.pitchOf(n, { mode, i: n - 1, baseFreq, freqRange, freqMod: 200, pitchModSemis: 12, trait, traitIsHue, hasHue: true, rootPc: 0, prevOffset: null });
        if (!(freq >= 20 && freq < 8000)) say(n, `${mode} plays ${freq} Hz`);
      }
    }
  }
  // One point: how much of the time it is held at the picture's edge, over the shipped paths,
  // against the path's middle point of sixteen (one path is bigger than this small picture).
  const onEdge = V.SCAN_PRESETS.filter(({ formulaX, formulaY }) => {
    const fx = V.parseFormula(formulaX), fy = V.parseFormula(formulaY);
    const share = Array.from({ length: 16 }, (_, i) => { let edge = 0; for (let t = 0; t < 60; t += 0.25) { const x = fx(t, i, 16, 320, 180), y = fy(t, i, 16, 320, 180); if (!(x > 1 && x < 319 && y > 1 && y < 179)) edge++; } return edge / 240; });
    return share[V.pathPlace(0, 1)] > [...share].sort((a, b) => a - b)[8] + 0.05;
  }).map(p => p.name);
  if (onEdge.length) say(1, `held at the edge on ${onEdge}`);
  const read = (data) => V.readFields(V.PATCH, data), eight = [true, false, true, true, true, true, true, false];
  const opened = { more: read({ voiceCount: 24 }).voiceCount, old: read({ voiceCount: 8, fewVoicesOn: eight }).fewVoicesOn, odd: read({ voiceCount: '8' }).voiceCount };
  if (opened.more !== 16 || opened.odd !== undefined || String(opened.old) !== String(eight)) say('patches', JSON.stringify(opened));
  if (String(V.fewOn(eight, 10)) !== String([...eight, true, true]) || String(V.fewOn(V.switchFew(eight, [false, true]), 8)) !== String([false, true, ...eight.slice(2)])) say('switches', 'not kept');
  out.any = { paths: V.SCAN_PRESETS.length, bad };
  fails.push(...bad);
}

// ---- apart. The pictures' colours are what sixteen points far apart would find on a busy one.
const PATCHES = [[220, 440], [110, 880], [65, 300], [440, 1200], [55, 110]];
const chords = {}; let sameColour = Infinity, offWheel = 0;
for (const count of [1, 2, 3, 4, 5, 6, 7, 8, 10, 12, 15, 16]) {
  chords[count] = []; seed = 77;
  for (let moment = 0; moment < 30; moment++) {
    const [baseFreq, freqRange] = PATCHES[moment % PATCHES.length], hues = Array.from({ length: 16 }, rnd);
    chords[count].push(Array.from({ length: count }, (_, i) => {
      const { freq } = V.pitchOf(count, { mode: 'octaves', i, baseFreq, freqRange, freqMod: 200, pitchModSemis: 12, trait: hues[V.pathPlace(i, count)], traitIsHue: true, hasHue: true, rootPc: 0, prevOffset: null });
      return V.quantizeFrequency(freq, PENTA);
    }));
  }
}
const arcs = V.hueArcs(0, PENTA);
for (const [baseFreq, freqRange] of PATCHES) for (let h = 0; h < 360; h++) for (const count of [4, 8]) {
  const hue = (h + 0.5) / 360, notes = Array.from({ length: count }, (_, i) => V.quantizeFrequency(V.pitchOf(count, { mode: 'octaves', i, baseFreq, freqRange, freqMod: 200, pitchModSemis: 12, trait: hue, traitIsHue: true, hasHue: true, rootPc: 0, prevOffset: null }).freq, PENTA));
  if (count === 4) sameColour = Math.min(sameColour, ...notes.slice(1).map((f, i) => semis(notes[i], f)));
  const says = V.arcAt(arcs, hue)?.note;
  if (!arcs.some(a => Math.abs(V.circDiff(a.to, hue)) < 0.003)) offWheel += notes.filter(f => V.noteName(f).replace(/-?\d+$/, '') !== says).length;
}
out.oneColour = { semitonesApartWith4: sameColour, notesNotOnTheLegend: offWheel };
if (sameColour < 11.9) fails.push(`4 voices on one colour are only ${sameColour.toFixed(1)} semitones apart`);
if (offWheel) fails.push(`${offWheel} notes are not the ones the legend's wheel shows`);

const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
{
  const pg = await b.newPage(); await pg.addScriptTag({ content: bundle('iife', 'V') });
  out.apart = await pg.evaluate(async (chords) => {
    const SR = 48000, LEN = 1 << 16, res = {};
    for (const [count, all] of Object.entries(chords)) {
      let clear = 0, notes = 0, power = 0;
      for (const chord of all) {
        const ctx = new OfflineAudioContext(1, LEN, SR), a = ctx.createAnalyser(), tones = V.toneWaves(ctx);
        a.fftSize = 32768; a.smoothingTimeConstant = 0; a.connect(ctx.destination);
        chord.forEach((f, i) => {
          const o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.value = f; g.gain.value = 0.6 / Math.sqrt(chord.length);
          if (count !== '16') o.setPeriodicWave(tones[V.toneName(i)]); // 16 play sines and triangles
          o.connect(g).connect(a); o.start(i * 0.001);
        });
        const x = (await ctx.startRendering()).getChannelData(0); power += x.reduce((s, v) => s + v * v, 0) / LEN;
        const m = new Float32Array(16384); a.getFloatFrequencyData(m);
        const top = (lo, hi) => { let v = -200; for (let k = Math.max(1, Math.ceil(lo * 32768 / SR)); k <= hi * 32768 / SR; k++) v = Math.max(v, m[k]); return v; };
        const st = (n) => 2 ** (n / 12);
        for (const f of new Set(chord)) {
          // A peak on the note that stands 6 dB over all from half a semitone out to three.
          const own = top(f / st(0.3), f * st(0.3)), w = Math.max(st(0.7), 1 + 8 / f);
          if (own > Math.max(top(f / st(3), f / w), top(f * w, f * st(3))) + 6) clear++;
        }
        notes += chord.length;
      }
      res[count] = { voices: notes / all.length, clear: clear / all.length, share: clear / notes, db: 10 * Math.log10(power / all.length) };
    }
    return res;
  }, chords);
  await pg.close();
}
for (const [n, least] of [[8, 0.6], [7, 0.6], [6, 0.6], [5, 0.6], [4, 0.95], [3, 0.95], [2, 0.95], [1, 0.95]]) if (out.apart[n].share < least) fails.push(`${n} voices: only ${(100 * out.apart[n].share).toFixed(0)} % have a peak to themselves`);
if (Object.values(out.apart).some(a => Math.abs(a.db - out.apart[16].db) > 2)) fails.push('the tones of fewer voices are not as loud as sixteen');

// ---- gate: 60 scans a second for 8 s
const listen = (colourAt, amount = 0.12) => {
  const g = new V.ChangeGate(), notes = [];
  for (let k = 0; k < 480; k++) { const t = k / 60, c = colourAt(t); if (g.strikes(0, t, ...c, amount)) { g.strike(0, t, ...c, 440, 0.2); notes.push(t); } }
  return { notes: notes.length, gap: Math.min(...notes.slice(1).map((t, i) => t - notes[i])), heldAtEnd: g.holds(0, 8) };
};
out.gate = {
  even: listen(() => [90, 120, 60]), noise: listen(() => [90, 120, 60].map(v => v + 12 * rnd())),
  stripes: listen(t => (Math.floor(t * 2) % 2 ? [20, 20, 20] : [220, 200, 60])), flicker: listen(() => [255 * rnd(), 255 * rnd(), 255 * rnd()]),
};
if (out.gate.even.notes !== 1 || out.gate.noise.notes !== 1) fails.push(`even colour plays ${out.gate.even.notes} and ${out.gate.noise.notes} notes, not 1`);
if (out.gate.stripes.notes !== 16) fails.push(`16 stripes play ${out.gate.stripes.notes} notes`);
if (out.gate.flicker.gap < 0.119) fails.push(`notes ${out.gate.flicker.gap} s apart`);
if (out.gate.even.heldAtEnd) fails.push('a note over even colour never ends');

// ---- the app
const types = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.svg': 'image/svg+xml', '.png': 'image/png' };
const srv = http.createServer((q, s) => {
  let p = path.join(dir, decodeURIComponent(q.url.split('?')[0]));
  if (!fs.existsSync(p) || fs.statSync(p).isDirectory()) { if (path.extname(p)) { s.writeHead(404); return s.end(); } p = path.join(dir, 'index.html'); }
  s.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' });
  fs.createReadStream(p).pipe(s);
}).listen(0);
const url = `http://localhost:${srv.address().port}/`;
seed = 5;
const svg = (inside) => ({ name: 'p.svg', mimeType: 'image/svg+xml', buffer: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360">${inside}</svg>`) });
const BUSY = svg('<rect width="640" height="360" fill="#805030"/>' + Array.from({ length: 700 }, () => `<circle cx="${640 * rnd()}" cy="${360 * rnd()}" r="${6 + 22 * rnd()}" fill="hsl(${Math.round(360 * rnd())},${40 + Math.round(50 * rnd())}%,${35 + Math.round(40 * rnd())}%)"/>`).join(''));
const EVEN = svg('<rect width="640" height="360" fill="#d0a040"/>');

// Page hook: the pitches each oscillator is sent, live and in an export, and a MIDI synth.
const hook = () => {
  const H = window.__h = { live: [], export: [], midi: [] };
  const make = BaseAudioContext.prototype.createOscillator;
  BaseAudioContext.prototype.createOscillator = function () {
    const o = make.call(this), log = []; (this instanceof OfflineAudioContext ? H.export : H.live).push(log);
    const set = o.frequency.setTargetAtTime; o.frequency.setTargetAtTime = (v, t, c) => { log.push(v); return set.call(o.frequency, v, t, c); };
    return o;
  };
  const query = navigator.permissions.query.bind(navigator.permissions);
  navigator.permissions.query = (d) => d.name === 'midi' ? Promise.resolve({ state: 'granted' }) : query(d);
  const synth = { type: 'output', name: 'Test Synth', id: 's', state: 'connected', connection: 'open', send: (m) => { if ((m[0] & 0xf0) === 0x90) H.midi.push(m[0] & 15); } };
  navigator.requestMIDIAccess = async () => ({ inputs: new Map(), outputs: new Map([['s', synth]]), onstatechange: null });
};
/** Gated loudness (BS.1770) of a 24-bit 48 kHz stereo WAV from second `from`. */
function loudness(buf, from = 3) {
  const K = [[1.53512485958697, -2.69169618940638, 1.19839281085285, -1.69065929318241, 0.73248077421585], [1, -2, 1, -1.99004745483398, 0.99007225036621]];
  const n = Math.floor((buf.length - 44) / 6), HOP = 4800, hops = new Float64Array(Math.ceil(n / HOP));
  for (let c = 0; c < 2; c++) {
    const st = K.map(() => [0, 0, 0, 0]);
    for (let i = 0; i < n; i++) {
      let v = buf.readIntLE(44 + i * 6 + c * 3, 3) / 0x800000;
      K.forEach(([b0, b1, b2, a1, a2], k) => { const s = st[k], y = b0 * v + b1 * s[0] + b2 * s[1] - a1 * s[2] - a2 * s[3]; s[1] = s[0]; s[0] = v; s[3] = s[2]; s[2] = y; v = y; });
      hops[Math.floor(i / HOP)] += v * v;
    }
  }
  const lufs = (x) => -0.691 + 10 * Math.log10(x + 1e-20), mean = (a) => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length), blocks = [];
  for (let j = from * 10; j + 4 <= n / HOP; j++) blocks.push((hops[j] + hops[j + 1] + hops[j + 2] + hops[j + 3]) / (4 * HOP));
  const heard = blocks.filter(x => lufs(x) > -70), gate = lufs(mean(heard)) - 10;
  return lufs(mean(heard.filter(x => lufs(x) > gate)));
}
async function open(o) {
  const ctx = await b.newContext({ ...o, acceptDownloads: true, deviceScaleFactor: shots ? 2 : 1 }); await ctx.addInitScript(hook);
  const pg = await ctx.newPage(); pg.on('pageerror', e => fails.push(`page error: ${e.message}`));
  await pg.goto(url); await pg.waitForTimeout(1500);
  const click = (sel, text) => pg.evaluate(([sel, text]) => { const e = [...document.querySelectorAll(sel)].find(e => !text || e.textContent.trim().toLowerCase() === text); e?.click(); return !!e; }, [sel, text]);
  const panel = async (title) => { await click(`button[title="${title}"]`); await pg.waitForTimeout(700); };
  const optical = async () => { if (!await pg.$('[data-testid="voices"]')) await panel('Optical Settings'); };
  const picture = async (p) => { await optical(); await pg.setInputFiles('#image-input-settings', p); await pg.waitForTimeout(900); };
  const patch = async (label) => { await optical(); await pg.locator('select:has(option:text("Select a Patch Preset..."))').selectOption({ label }); await pg.waitForTimeout(300); };
  const count = async (n) => { await optical(); const slider = pg.locator('[data-testid="voices"] [aria-label="Number of points"]'); if (!await slider.count()) throw new Error('no choice of points in the Optical panel'); await slider.fill(String(n)); await pg.waitForTimeout(400); };
  const save = async () => {
    await pg.evaluate(() => { window.__h.export = []; });
    await panel('Recording Settings');
    const file = pg.waitForEvent('download', { timeout: 90000 });
    await pg.getByRole('group', { name: 'Length' }).getByRole('button', { name: '10 s', exact: true }).evaluate(e => e.click());
    await pg.getByRole('button', { name: 'Export 10 s', exact: true }).evaluate(e => e.click());
    const wav = fs.readFileSync(await (await file).path());
    await pg.locator('dialog[open]').waitFor({ state: 'detached' }); await panel('Recording Settings');
    return wav;
  };
  /** How many oscillators are sent a pitch over the next few scans. */
  const moving = async (atLeast) => {
    await pg.evaluate(() => window.__h.live.forEach(l => { l.length = 0; }));
    await pg.waitForFunction(n => window.__h.live.filter(l => l.length > 3).length >= n, atLeast, { timeout: 20000 });
    return pg.evaluate(() => window.__h.live.filter(l => l.length > 1).length);
  };
  const switches = () => pg.evaluate(() => [...document.querySelectorAll('[data-testid="voices"] [role=group] button')].map(e => e.getAttribute('aria-pressed') === 'true'));
  return { ctx, pg, click, panel, optical, picture, patch, count, save, moving, switches };
}
const exported = (pg) => pg.evaluate(() => window.__h.export.filter(l => l.length > 60).length);

async function level(names) {
  const a = await open({ viewport: { width: 1024, height: 700 } });
  await a.picture(BUSY);
  for (const name of names) {
    await a.patch(name); const r = (out.level ??= {})[name] = {};
    for (const n of [16, 8, 4, 2, 1]) { await a.count(n); r[n] = loudness(await a.save()); }
    // One voice is as loud as its one point is bright, and a lone pluck has rests: 6 LU for it, 4 for the others.
    for (const n of [8, 4, 2, 1]) if (Math.abs(r[n] - r[16]) > (n === 1 ? 6 : 4)) fails.push(`${name}: ${n} voices play at ${r[n].toFixed(1)} LUFS, 16 at ${r[16].toFixed(1)}`);
  }
  await a.ctx.close();
}

async function visit(name, o) {
  const target = o.hasTouch ? 43.9 : 23.9, r = out[name] = {}, fail = (s) => fails.push(`${name}: ${s}`);
  const a = await open(o), { pg, click } = a;
  const shot = async (n) => { if (shots) { await pg.evaluate(() => document.querySelector('[data-testid="voices"]').scrollIntoView({ block: 'center' })); await pg.waitForTimeout(400); await pg.screenshot({ path: path.join(shots, `${name}-${n}.png`) }); } };
  await click('[data-testid="tap-to-play"]'); await pg.waitForTimeout(800);
  await pg.evaluate(() => [...document.querySelectorAll('header button')].find(e => e.textContent.trim().toLowerCase() === 'mixer' || e.title.toLowerCase() === 'mixer')?.click()); await pg.waitForTimeout(900);
  const midi = pg.getByTestId('midi');
  await midi.getByRole('button', { name: 'Connect MIDI' }).evaluate(e => e.click());
  await midi.getByLabel('Send notes to', { exact: true }).selectOption('Test Synth'); await midi.getByLabel('Channels').selectOption('each');
  await a.picture(BUSY);
  // Its own switches: every other voice, sixteen of them.
  await a.patch('Neon Pulse'); await click('button[title="Play"]'); const own = await a.switches(), playing = own.filter(Boolean).length;
  if (own.length !== 16 || playing === 16) fail(`the patch opens with ${playing} of ${own.length} voices on (the check is broken)`);
  r.before = await a.moving(playing); await shot('16');
  for (const n of [11, 1, 8, 4]) {
    await a.count(n); await pg.evaluate(() => { window.__h.midi = []; });
    const s = r[n] = { moving: await a.moving(n), switches: (await a.switches()).length };
    await pg.waitForTimeout(1500);
    s.channels = await pg.evaluate(() => [...new Set(window.__h.midi)].sort((x, y) => x - y)); await shot(String(n));
    if (s.moving !== n || s.switches !== n) fail(`${n} tapped: ${s.moving} oscillators move, ${s.switches} switches`);
    if (!s.channels.length || s.channels.some(c => c >= n)) fail(`${n} voices play MIDI channels ${s.channels}`);
  }
  // The buttons beside the slider, there and back.
  for (const [label, want] of [['One point more', 5], ['One point fewer', 4]]) { await click(`[data-testid="voices"] [aria-label="${label}"]`); await pg.waitForTimeout(300); const n = (await a.switches()).length; if (n !== want) fail(`${label}: ${n} points, not ${want}`); }
  await a.save(); r.exported = await exported(pg); if (r.exported !== 4) fail(`an export has ${r.exported} voices, not 4`);
  await a.optical(); await click('[data-testid="voices"] [aria-label="Voice 2"]'); await pg.waitForTimeout(400);
  r.oneOff = await a.moving(3); if (r.oneOff !== 3) fail(`voice 2 off: ${r.oneOff} oscillators move`);
  r.fits = await pg.evaluate((target) => {
    const box = document.querySelector('[data-testid="voices"]'), c = box.getBoundingClientRect();
    return { small: [...box.querySelectorAll('button')].filter(e => e.getBoundingClientRect().height < target).length, off: c.left < 0 || c.right > innerWidth || [...box.querySelectorAll('button, p')].some(e => e.scrollWidth > e.clientWidth + 1) };
  }, target);
  if (r.fits.small || r.fits.off) fail(`the panel: ${JSON.stringify(r.fits)}`);
  await pg.waitForTimeout(1200); await pg.reload(); await pg.waitForTimeout(1800); await a.optical();
  r.reloaded = await a.switches(); if (r.reloaded.join() !== 'true,false,true,true') fail(`after a reload the switches are ${r.reloaded}`);
  await a.count(16); if ((await a.switches()).join() !== own.join()) fail('back at 16, the patch’s own voices are not as they were');
  // Play on change: a picture of one colour plays once and rests; a busy one goes on.
  await a.picture(BUSY); await a.patch('Skipping Stones'); await shot('change'); // a reload opens on another picture
  r.busyLufs = loudness(await a.save(), 6);
  // By the eighth second the first note's reverb is gone; under -70 LUFS nothing counts as heard.
  await a.picture(EVEN); r.evenLufs = loudness(await a.save(), 8);
  if (r.busyLufs < -35) fail(`Play on change over a busy picture: ${r.busyLufs.toFixed(1)} LUFS`);
  if (r.evenLufs > -60) fail(`Play on change over one colour goes on at ${r.evenLufs.toFixed(1)} LUFS`);
  await a.ctx.close();
}
const only = args.includes('--app') ? 'app' : 'all'; // --app leaves out the levels, for a quick look
const run = (p) => p.catch(e => fails.push(e.message.split('\n')[0]));
await Promise.all([run(visit('desktop', { viewport: { width: 1440, height: 900 } })), run(visit('phone', { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }))]);
if (only === 'all') await Promise.all([run(level(['First Light', 'Neon Pulse', 'Highlights'])), run(level(['Golden Hour', 'Glass Strings', 'Folded Drone']))]);
await b.close(); srv.close();
console.log(JSON.stringify(out, (k, v) => typeof v === 'number' ? Math.round(v * 100) / 100 : v, 1));
if (fails.length) { console.error('FAIL\n' + fails.join('\n')); process.exit(1); }
console.log('PASS');
