// Check for the mapping presets (PLAN 14d, research S3, roadmap 1.30).
//   height - a picture's rows from bottom to top, rendered through an OfflineAudioContext and
//            read back by FFT: the pitch rises all the way under Natural and Score, at every
//            voice. The old default (Classic) is measured beside them.
//   level  - sixteen points level with each other play one note: its loudness over 40 sets of
//            starting phases, with and without the few cents between them
//   wheels - paints with a colour name play the note their wheel's author gave it, in both
//            colour readings, and the legend shows the note each hue plays
//   undo   - presets one after another, then Undo: every control is the patch's own again,
//            but for one moved by hand
//   app    - in a built dist/, on a 1440 px desktop and a 390 px phone: tap each preset; the
//            notes sent to the oscillators and the legend's words are that preset's; Undo,
//            a reload and Reset; the picker fits and its targets are 44 px for a finger
//   node scripts/mapping-check.mjs [distDir] [--shots dir]        (about 40 s)
import { createRequire } from 'node:module';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright'), esbuild = require('esbuild');

const args = process.argv.slice(2), si = args.indexOf('--shots'), shots = si >= 0 ? args[si + 1] : null;
const dir = path.resolve(args.find((a, i) => !a.startsWith('--') && (si < 0 || i !== si + 1)) || 'dist');
const fails = [], out = {};
const js = esbuild.buildSync({
  stdin: { contents: ['lib/perceptual', 'mapping/presets', 'mapping/wheels', 'legend/noteLegend'].map(f => `export * from './src/${f}';`).join('\n'), resolveDir: path.resolve(import.meta.dirname, '..'), loader: 'ts' },
  bundle: true, write: false, format: 'esm', platform: 'neutral',
}).outputFiles[0].text;
const P = await import('data:text/javascript;base64,' + Buffer.from(js).toString('base64'));
const preset = (id) => P.MAPPING_PRESETS.find(p => p.id === id);
const PENTA = [0, 2, 4, 7, 9], N = 16;
const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });

// ---- height: 24 rows of a grey picture, dark at the bottom
const ROWS = 24, wanted = {};
for (const id of ['classic', 'natural', 'score']) {
  const p = preset(id), c = { baseFreq: 110, freqRange: 880, ...p.also };
  wanted[id] = [0, 7, 15].map(i => Array.from({ length: ROWS }, (_, k) => {
    const height = (k + 0.5) / ROWS, v = Math.round(255 * height), t = { ...P.readColour(v, v, v, 'oklab', null), height };
    const { freq } = P.voiceFrequency({ mode: p.pitchMode, i, n: N, baseFreq: c.baseFreq, freqRange: c.freqRange, freqMod: 200, pitchModSemis: 12, trait: t[p.mapping.frequency], traitIsHue: p.mapping.frequency === 'hue', hasHue: t.hasHue, rootPc: 0, prevOffset: null });
    return c.isScaleLocked ? P.quantizeFrequency(freq, PENTA) : freq;
  }));
}
const pg0 = await b.newPage();
const heard = await pg0.evaluate(async ({ wanted, cents }) => {
  const SR = 48000, LEN = 1 << 14;
  // The strongest frequency of a tone rendered by Web Audio: a scan of its spectrum near the
  // note asked for would hide a wrong one, so the whole range from 60 Hz up is searched.
  const peak = async (f) => {
    const ctx = new OfflineAudioContext(1, LEN, SR), o = ctx.createOscillator(), a = ctx.createAnalyser();
    a.fftSize = LEN; a.smoothingTimeConstant = 0; o.frequency.value = f; o.connect(a).connect(ctx.destination); o.start();
    await ctx.startRendering();
    const m = new Float32Array(LEN / 2); a.getFloatFrequencyData(m);
    let k = 20; for (let i = 21; i < m.length - 1; i++) if (m[i] > m[k]) k = i;
    return (k + 0.5 * (m[k - 1] - m[k + 1]) / (m[k - 1] - 2 * m[k] + m[k + 1])) * SR / LEN;
  };
  const height = {};
  for (const [id, voices] of Object.entries(wanted)) height[id] = await Promise.all(voices.map(v => Promise.all(v.map(peak))));
  const level = async (spread) => {
    let seed = 5; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, db = [];
    for (let run = 0; run < 40; run++) {
      const ctx = new OfflineAudioContext(1, SR * 2, SR);
      for (const c of cents) {
        const o = ctx.createOscillator(), g = ctx.createGain(), a = rnd() * 2 * Math.PI;
        o.setPeriodicWave(ctx.createPeriodicWave([0, Math.sin(a)], [0, Math.cos(a)], { disableNormalization: true }));
        o.frequency.value = 330; o.detune.value = spread ? c : 0; g.gain.value = 1 / 16; o.connect(g).connect(ctx.destination); o.start();
      }
      const x = (await ctx.startRendering()).getChannelData(0);
      db.push(10 * Math.log10(x.reduce((s, v) => s + v * v, 0) / x.length));
    }
    return { lowest: Math.min(...db), highest: Math.max(...db) };
  };
  return { height, level: { together: await level(false), apart: await level(true) } };
}, { wanted, cents: Array.from({ length: N }, (_, i) => P.unisonCents(i, N)) });
await pg0.close();
out.height = Object.fromEntries(Object.entries(heard.height).map(([id, voices]) => {
  const steps = voices.flatMap(v => v.slice(1).map((f, k) => 12 * Math.log2(f / v[k])));
  return [id, { rises: steps.filter(s => s > 0.5).length, falls: steps.filter(s => s < -0.05).length, semitonesBottomToTop: Math.min(...voices.map(v => 12 * Math.log2(v.at(-1) / v[0]))) }];
}));
for (const id of ['natural', 'score']) {
  const h = out.height[id];
  if (h.falls || h.semitonesBottomToTop < 30) fails.push(`${id}: a taller row is not higher: ${JSON.stringify(h)}`);
}
out.level = heard.level;
if (out.level.apart.highest - out.level.apart.lowest > 6) fails.push(`level points: loudness still by luck, ${JSON.stringify(out.level.apart)}`);

// ---- wheels
const PAINTS = { red: '#e53935', orange: '#fb8c00', yellow: '#fdd835', green: '#43a047', skyBlue: '#4fc3f7', blue: '#1e88e5', indigo: '#3a30c8', brightBlue: '#2040ff', violet: '#7b2fd0', lilac: '#c060d8', deepRed: '#a0104a' };
const GIVEN = {
  newton: { red: 'D', orange: 'E', yellow: 'F', green: 'G', blue: 'A', indigo: 'B', violet: 'C' },
  scriabin: { red: 'C', orange: 'G', yellow: 'D', green: 'A', skyBlue: 'E', blue: 'B', brightBlue: 'F#', violet: 'C#', lilac: 'G#', deepRed: 'F' },
  harbisson: { red: 'F', orange: 'F#', yellow: 'G', green: 'A' },
};
const rgb = (hex) => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
const noteOf = (pc) => P.noteName(440 * 2 ** ((pc - 9) / 12)).replace(/-?\d+$/, '');
out.wheels = { paints: 0, wrong: [], hues: 0, legendWrong: 0 };
for (const [wheel, notes] of Object.entries(GIVEN)) for (const mode of ['oklab', 'hsl']) {
  for (const [paint, note] of Object.entries(notes)) {
    const got = noteOf(P.wheelPitchClass(wheel, P.namedHue(P.readColour(...rgb(PAINTS[paint]), mode, null).hue, mode)));
    out.wheels.paints++;
    if (got !== note) out.wheels.wrong.push(`${wheel} ${mode} ${paint}: ${got}, not ${note}`);
  }
  for (const scale of [null, PENTA]) {
    const arcs = P.wheelArcs(wheel, scale);
    for (let k = 0; k < 720; k++) {
      const hue = (k + 0.5) / 720, named = P.namedHue(hue, mode);
      // Half a degree at a border may be drawn on either side of it.
      if (arcs.some(a => [a.from, a.to].some(e => Math.abs(P.circDiff(e, named)) < 1 / 720))) continue;
      let { freq } = P.voiceFrequency({ mode: 'octaves', i: k % N, n: N, baseFreq: 110, freqRange: 880, freqMod: 200, pitchModSemis: 12, trait: hue, traitIsHue: true, hasHue: true, rootPc: 0, huePc: P.wheelPitchClass(wheel, named), prevOffset: null });
      if (scale) freq = P.quantizeFrequency(freq, scale);
      out.wheels.hues++;
      if (P.arcAt(arcs, named)?.note !== P.noteName(freq).replace(/-?\d+$/, '')) out.wheels.legendWrong++;
    }
  }
}
if (out.wheels.wrong.length) fails.push(...out.wheels.wrong);
if (out.wheels.legendWrong) fails.push(`the legend shows another note than ${out.wheels.legendWrong} hues play`);

// ---- undo
const own = { voiceMappings: Array.from({ length: N }, () => ({ ...P.CLASSIC_MAPPING, frequency: 'lightness' })), pitchMode: 'octaves', hueWheel: 'even', baseFreq: 146.83, freqRange: 700, isScaleLocked: true, formulaX: 'w/2', formulaY: 'h/2', scanSpeed: 0.4, isScanSpeedSynced: true, scanCenterX: 0.3, scanCenterY: 0.6, scanScale: 0.7 };
let state = { controls: own, borrowed: null };
for (const id of ['natural', 'scriabin', 'score', 'classic', 'score']) {
  state = P.applyMapping(state.controls, state.borrowed, preset(id));
  if (P.activeMapping(state.controls)?.id !== id) fails.push(`${id} is not shown as chosen after a tap`);
  if (id === 'classic' && state.controls.formulaX !== own.formulaX) fails.push('Classic keeps Score’s path');
}
const back = P.ownControls({ ...state.controls, freqRange: 500 }, state.borrowed);
out.undoChanged = Object.keys(own).filter(k => back[k] !== own[k]);
if (out.undoChanged.join() !== 'freqRange') fails.push(`after Undo these differ: ${out.undoChanged} (only freqRange was moved by hand)`);

// ---- app
const types = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.svg': 'image/svg+xml', '.png': 'image/png' };
const srv = http.createServer((q, s) => {
  let p = path.join(dir, decodeURIComponent(q.url.split('?')[0]));
  if (!fs.existsSync(p) || fs.statSync(p).isDirectory()) { if (path.extname(p)) { s.writeHead(404); return s.end(); } p = path.join(dir, 'index.html'); }
  s.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' });
  fs.createReadStream(p).pipe(s);
}).listen(0);
const url = `http://localhost:${srv.address().port}/`;
const hook = () => {
  window.__sent = [];
  const make = AudioContext.prototype.createOscillator;
  AudioContext.prototype.createOscillator = function () {
    const o = make.call(this), log = []; window.__sent.push(log);
    const set = o.frequency.setTargetAtTime.bind(o.frequency);
    o.frequency.setTargetAtTime = (v, t, c) => { log.push(v); return set(v, t, c); };
    return o;
  };
};
const LEGEND = {
  natural: 'Higher up is higher', score: 'Higher up is higher', classic: 'Colour picks the note',
  newton: 'Newton’s colours pick the note', scriabin: 'Scriabin’s colours pick the note', harbisson: 'Harbisson’s colours pick the note',
};
const RED = { newton: 'D', scriabin: 'C', harbisson: 'F' };
async function visit(name, o) {
  const target = o.hasTouch ? 43.9 : 23.9; // a finger's, a mouse's
  const fail = (s) => fails.push(`${name}: ${s}`), r = out[name] = {};
  const ctx = await b.newContext({ ...o, deviceScaleFactor: shots ? 2 : 1 }); await ctx.addInitScript(hook);
  const pg = await ctx.newPage(); pg.on('pageerror', e => fail(`page error: ${e.message}`));
  const shot = async (n) => { if (shots) await pg.screenshot({ path: path.join(shots, `${name}-${n}.png`) }); };
  const click = (sel, text) => pg.evaluate(([sel, text]) => { const e = [...document.querySelectorAll(sel)].find(e => !text || e.textContent.trim().toLowerCase() === text); e?.click(); return !!e; }, [sel, text]);
  const optical = async () => { await click('header button', 'optical'); await pg.waitForTimeout(700); };
  // What the sixteen voices are sent once a change has settled.
  const notes = async () => {
    await pg.evaluate(() => window.__sent.forEach(l => { l.length = 0; }));
    await pg.waitForFunction(() => window.__sent.filter(l => l.length > 1).length >= 16, null, { timeout: 20000 });
    return pg.evaluate(() => window.__sent.filter(l => l.length > 1).slice(0, 16).map(l => l.at(-1)));
  };
  await pg.goto(url); await pg.waitForTimeout(1200);
  await click('[data-testid="tap-to-play"]'); await pg.waitForTimeout(1000);
  await pg.setInputFiles('[data-testid="first-hints"] input[type=file]', { name: 'red.svg', mimeType: 'image/svg+xml', buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360"><rect width="640" height="360" fill="#ff3020"/></svg>') });
  await optical();
  const first = await notes();
  for (const p of P.MAPPING_PRESETS) {
    if (!await click('[data-testid="mapping-presets"] [role=radio]', p.name.toLowerCase())) { fail('no presets in the Optical panel'); break; }
    await pg.waitForTimeout(400);
    const freqs = await notes(), pcs = [...new Set(freqs.map(f => P.noteName(f).replace(/-?\d+$/, '')))];
    const s = r[p.id] = await pg.evaluate((target) => {
      const box = document.querySelector('[data-testid="mapping-presets"]'), b = box.getBoundingClientRect();
      return {
        chosen: box.querySelector('[aria-checked=true]')?.textContent, legend: document.querySelector('[data-testid="sound-legend"] p')?.textContent,
        source: box.querySelector('a')?.textContent ?? null, small: [...box.querySelectorAll('button, a')].filter(e => e.getBoundingClientRect().height < target).length,
        off: b.left < 0 || b.right > innerWidth || [...box.querySelectorAll('*')].some(e => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline'),
      };
    }, target);
    s.notes = pcs.join(' ');
    if (s.chosen !== p.name) fail(`${p.name} tapped, ${s.chosen} shown as chosen`);
    if (s.legend !== LEGEND[p.id]) fail(`${p.name}: the legend says "${s.legend}"`);
    if (s.source !== (p.source?.name ?? null)) fail(`${p.name}: source shown is ${s.source}`);
    if (s.small || s.off) fail(`${p.name}: ${s.small} targets too small, ${s.off ? 'cut off' : 'fits'}`);
    if (RED[p.id] && s.notes !== RED[p.id]) fail(`${p.name}: red plays ${s.notes}, not ${RED[p.id]}`);
    if (p.id === 'score') {
      // The points stand in a column, the first at the top.
      const steps = freqs.slice(1).map((f, i) => 1200 * Math.log2(f / freqs[i]));
      s.octaves = Math.log2(freqs[0] / freqs.at(-1));
      if (steps.some(c => c > 20) || s.octaves < 3) fail(`Score: a lower point plays higher, or the column covers only ${s.octaves.toFixed(1)} octaves`);
    }
    if (shots) { await pg.evaluate(() => document.querySelector('[data-testid="mapping-presets"]').scrollIntoView({ block: 'center' })); await shot(p.id); }
  }
  await click('[data-testid="mapping-presets"] button', 'undo'); await pg.waitForTimeout(400);
  const undone = await notes();
  r.undoCents = Math.max(...undone.map((f, i) => Math.abs(1200 * Math.log2(f / first[i])) % 1200));
  if (r.undoCents > 1 && r.undoCents < 1199) fail(`after Undo the notes are up to ${r.undoCents.toFixed(0)} cents from the patch's own`);
  await click('[data-testid="mapping-presets"] [role=radio]', 'scriabin'); await pg.waitForTimeout(800);
  await pg.reload(); await pg.waitForTimeout(1800); await optical();
  r.afterReload = await pg.evaluate(() => document.querySelector('[data-testid="mapping-presets"] [aria-checked=true]')?.textContent);
  if (r.afterReload !== 'Scriabin') fail(`Scriabin chosen, ${r.afterReload} after a reload`);
  await click('button[title="Reset Optical Synth"]'); await pg.waitForTimeout(500); 
  if (!await pg.$('[data-testid="mapping-presets"]')) await optical();
  r.afterReset = await pg.evaluate(() => document.querySelector('[data-testid="mapping-presets"] [aria-checked=true]')?.textContent);
  if (r.afterReset !== 'Natural') fail(`Reset leaves ${r.afterReset}`);
  await ctx.close();
}
await Promise.all([
  visit('desktop', { viewport: { width: 1440, height: 900 } }),
  visit('phone', { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }),
].map(v => v.catch(e => fails.push(e.message.split('\n')[0]))));
await b.close(); srv.close();
console.log(JSON.stringify(out, (k, v) => typeof v === 'number' ? Math.round(v * 100) / 100 : v, 1));
if (fails.length) { console.error('FAIL\n' + fails.join('\n')); process.exit(1); }
console.log('PASS');
