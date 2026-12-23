// Check for PLAN 14a (roadmap 1.27): the app opens as it was left on this device.
//   format - every shipped scanner patch, drone and sequencer preset goes through the saved
//            format (src/patch/patchFormat.ts) and comes back the same
//   visits - in a built dist/, on a 1440 px desktop and a 390 px phone: play the first visit,
//            pick a patch, move every slider and menu in every panel, switch on the drone and
//            the sequencer, reload at once, and count the controls that read as they were
//            left. Then play: there must be sound, from what was saved.
//   first  - a first visit that never played leaves nothing behind and is still a first visit
//   bad    - junk, another version, nonsense in some fields, and storage that is refused: the
//            app opens and plays, and keeps the fields that make sense
// The same script runs on a build of main for the "before" numbers.
//   node scripts/remember-check.mjs [distDir] [--json out.json] [--shots dir]
import { createRequire } from 'node:module';
import assert from 'node:assert';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright'), ts = require('typescript'), esbuild = require('esbuild');

const args = process.argv.slice(2);
const opt = (k) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : null; };
const jsonOut = opt('--json'), shots = opt('--shots');
const dir = path.resolve(args.find((a, i) => !a.startsWith('--') && !['--json', '--shots'].includes(args[i - 1])) || 'dist');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = {}, fails = [];

// ---- format
const code = esbuild.buildSync({ entryPoints: [path.join(root, 'src/patch/patchFormat.ts')], bundle: true, write: false, format: 'iife', globalName: 'F', target: 'es2022' }).outputFiles[0].text;
const F = new Function(`${code}; return F;`)();
const app = fs.readFileSync(path.join(root, 'src/App.tsx'), 'utf8');
const literal = (name) => {
  const at = app.search(new RegExp(`^const ${name}\\b`, 'm')), end = app.slice(at).search(/^\](?: as const)?;/m);
  if (at < 0 || end < 0) throw new Error(`${name} not found in src/App.tsx`);
  return `${app.slice(at, at + end + 1)};`;
};
const source = (file) => fs.readFileSync(path.join(root, 'src', file), 'utf8').replace(/^import .*$/gm, '').replace(/^export /gm, '');
const modules = `${source('firstRun/firstLight.ts')}\n${source('rack/patches.ts')}\n${source('rack/sections.ts')}`;
const names = ['PATCHES', 'DRONE_PATCHES', 'DRONE_PRESETS', 'SEQUENCER_PRESETS'], body = names.map(literal).join('\n');
const rackLists = ['RACK_DRONES', 'RACK_SEQUENCES']; // the menus' lists are the plain ones and these
const icons = [...new Set([...(body + modules).matchAll(/icon: ([A-Z]\w+)/g), ...modules.matchAll(/^  patch\(.*, (\w+),$/gm)].map(m => m[1]))];
const shipped = new Function(ts.transpile(`const SAMPLE_POINTS = 16; ${icons.map(i => `const ${i} = 0;`).join(' ')}\n${modules}\n${body}\nreturn { ${[...names, ...rackLists].join(', ')} };`))();
const steps = (voices) => voices.map(v => ({ ...v, probability: v.probability ?? new Array(16).fill(1), duration: v.duration ?? new Array(16).fill(0.5) }));
const sounds = [
  ...shipped.PATCHES.map(({ name, settings: { scaleLock, activePreset, adsr, ...s } }) => ({ ...Object.fromEntries(Object.entries(s).filter(([k]) => k in F.PATCH)), patchName: name, ...(adsr && { adsr: new Array(16).fill(adsr) }), ...(scaleLock !== undefined && { isScaleLocked: scaleLock }) })),
  ...shipped.DRONE_PATCHES.map(({ name, settings: s }) => ({ ...s, dronePatch: name, droneSequencerVoices: steps(s.droneSequencerVoices) })),
  ...[...shipped.DRONE_PRESETS, ...shipped.RACK_DRONES].map(p => ({ ...(p.rack && { droneRack: p.rack }), dronePreset: p.name, droneFilterCutoff: p.cutoff, droneFilterResonance: p.resonance, droneSpread: p.spread, droneVoices: p.voices, ...(p.lfo && { droneLfoFreq: p.lfo.freq, droneLfoAmount: p.lfo.amount, droneLfoTarget: p.lfo.target }) })),
  ...[...shipped.SEQUENCER_PRESETS, ...shipped.RACK_SEQUENCES].map(p => ({ ...(p.rack && { seqRack: p.rack }), sequencerPreset: p.name, droneSequencerBpm: p.bpm, droneSequencerVoices: steps(p.voices) })),
];
const RACK_PATCH = shipped.PATCHES.find(p => p.settings.rack)?.name;
let same = 0;
for (const s of sounds) {
  try { assert.deepStrictEqual(F.readSaved(F.PATCH, F.toSaved(s)), JSON.parse(JSON.stringify(s))); same++; }
  catch (e) { fails.push(`format: ${s.patchName ?? s.dronePatch ?? s.dronePreset ?? s.sequencerPreset} comes back changed: ${e.message.split('\n').filter(l => /^[+-] /.test(l)).slice(0, 4).join(' ')}`); }
}
out.format = { sounds: sounds.length, same };
if (!sounds.some(s => s.rack) || !sounds.some(s => s.droneRack) || !sounds.some(s => s.seqRack)) fails.push('format: no Rack patch, drone or sequence read');
if (sounds.length < 60) fails.push(`format: only ${sounds.length} shipped sounds read`);

// ---- the app
const types = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.svg': 'image/svg+xml', '.png': 'image/png' };
const srv = http.createServer((q, s) => {
  let p = path.join(dir, decodeURIComponent(q.url.split('?')[0]));
  if (!fs.existsSync(p) || fs.statSync(p).isDirectory()) { if (path.extname(p)) { s.writeHead(404); return s.end(); } p = path.join(dir, 'index.html'); }
  s.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' });
  fs.createReadStream(p).pipe(s);
}).listen(0);
const url = `http://localhost:${srv.address().port}/`;

// Page hook: meters whatever reaches the speakers.
const hook = () => {
  const m = window.__meter = { ss: 0, n: 0 }, taps = new WeakMap(), conn = AudioNode.prototype.connect;
  const tapFor = (ctx) => {
    let t = taps.get(ctx); if (t) return t;
    t = ctx.createScriptProcessor(4096, 2, 2);
    t.onaudioprocess = (e) => { for (let c = 0; c < 2; c++) { const x = e.inputBuffer.getChannelData(c); for (let i = 0; i < x.length; i++) m.ss += x[i] * x[i]; m.n += x.length; } };
    const mute = ctx.createGain(); mute.gain.value = 0; conn.call(t, mute); conn.call(mute, ctx.destination);
    taps.set(ctx, t); return t;
  };
  AudioNode.prototype.connect = function (dst, ...rest) { const r = conn.call(this, dst, ...rest); if (dst instanceof AudioDestinationNode && !(this instanceof GainNode && this.gain.value === 0)) conn.call(this, tapFor(dst.context)); return r; };
};
const listen = async (pg, ms = 2500) => {
  await pg.evaluate(() => { window.__meter.ss = window.__meter.n = 0; }); await pg.waitForTimeout(ms);
  return pg.evaluate(() => { const m = window.__meter; return m.n ? 10 * Math.log10(m.ss / m.n + 1e-20) : -200; });
};
const click = (pg, title) => pg.evaluate((t) => { const all = [...document.querySelectorAll('button')]; (all.find(b => b.title === t) ?? all.find(b => b.textContent.trim() === t))?.click(); }, title);
// "Perf" opens every panel side by side, so all their controls are in the page at once.
const openAll = async (pg) => { await click(pg, 'Perf'); await pg.waitForTimeout(1200); };
const SOUND_MENU = 'select, input[type=range], textarea';
/** What every control shows: sliders, menus and formulas by value, buttons by whether they are lit. */
const controls = (pg) => pg.evaluate((sel) => [
  ...[...document.querySelectorAll(sel)].map(e => `${e.tagName} ${e.value}`),
  ...[...document.querySelectorAll('.menu-panel button')].map(e => `${(e.textContent.trim() || e.title || e.getAttribute('aria-label') || e.className).slice(0, 90)} ${/(^| )bg-emerald-500( |$)/.test(e.className) ? 'on' : 'off'}`),
], SOUND_MENU);
const moveAll = (pg, patch) => pg.evaluate(async ([sel, patch]) => {
  const wait = () => new Promise(r => setTimeout(r, 25));
  const put = (e, v) => {
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(e), 'value').set.call(e, v);
    e.dispatchEvent(new Event(e.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }));
  };
  let moved = 0;
  const patches = [...document.querySelectorAll('select')].find(s => [...s.options].some(o => o.text.includes('First Light')));
  put(patches, [...patches.options].find(o => o.text.includes(patch)).value);
  await wait();
  for (let i = 0; i < document.querySelectorAll(sel).length; i++) {
    const e = document.querySelectorAll(sel)[i];
    if (e.tagName === 'TEXTAREA' || [...(e.options ?? [])].some(o => o.text.includes('First Light'))) continue;
    if (e.tagName === 'SELECT') put(e, e.options[(e.selectedIndex + 1) % e.options.length].value);
    else { const lo = +e.min, hi = +e.max; put(e, String(lo + (hi - lo) * (0.3 + 0.4 * ((i * 7) % 10) / 10))); }
    moved++; await wait();
  }
  return moved;
}, [SOUND_MENU, patch]);

const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
const screens = { desktop: { viewport: { width: 1440, height: 900 } }, phone: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } };
// The phone's is a Rack patch, so the Rack's panel is there to be moved too.
const PATCH_FOR = { desktop: 'Bioluminescence', phone: RACK_PATCH };
const errs = [];
const open = async (o, init) => {
  const ctx = await b.newContext(o); await ctx.addInitScript(hook); if (init) await ctx.addInitScript(init.fn, init.arg);
  const pg = await ctx.newPage(); pg.on('pageerror', e => errs.push(e.message));
  await pg.goto(url); await pg.waitForTimeout(2000); return pg;
};
const stored = (pg) => pg.evaluate(() => Object.fromEntries(['patch', 'settings'].map(k => [k, localStorage.getItem(`chromesthesia.${k}`)])));

// Side by side: nothing here is timed, only whether there is sound.
await Promise.all(Object.entries(screens).map(async ([name, o]) => {
  const pg = await open(o), r = out[name] = {};
  const shot = async (n) => { if (shots) await pg.screenshot({ path: path.join(shots, `${name}-${n}.png`) }); };
  await pg.waitForTimeout(1200);
  const early = await stored(pg);
  if (early.patch || early.settings) fails.push(`${name}: something was saved before anything played`);
  await pg.reload(); await pg.waitForTimeout(1500);
  if (!await pg.evaluate(() => !!document.querySelector('[data-testid="tap-to-play"]'))) fails.push(`${name}: a first visit that never played is not a first visit any more`);

  await pg.evaluate(() => document.querySelector('[data-testid="tap-to-play"]')?.click()); await pg.waitForTimeout(800);
  await openAll(pg); r.moved = await moveAll(pg, PATCH_FOR[name]);
  await click(pg, 'Toggle Drone'); await click(pg, 'Toggle Sequencer');
  // Stopped, because a page may not start sound by itself: playing is not remembered.
  await click(pg, 'Stop'); await pg.waitForTimeout(400);
  await shot('left');
  // Straight away: a phone gets no second to save in.
  await pg.evaluate(() => { const e = document.querySelector('input[type=range]'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(e, '0.42'); e.dispatchEvent(new Event('input', { bubbles: true })); });
  const left = await controls(pg);
  await pg.reload(); await pg.waitForTimeout(2000);
  await openAll(pg);
  const back = await controls(pg); await shot('back');
  r.controls = left.length; r.asLeft = left.filter((c, i) => c === back[i]).length;
  const kept = (await stored(pg)).patch; r.bytes = kept?.length ?? 0;
  if (name === 'phone' && kept && !JSON.parse(kept).data.rack) fails.push('phone: the Rack was not remembered');
  if (r.moved < 60) fails.push(`${name}: only ${r.moved} controls moved (the check is broken)`);
  if (r.asLeft !== left.length || back.length !== left.length) fails.push(`${name}: ${r.asLeft} of ${left.length} controls as they were left; ${left.map((c, i) => [c, back[i]]).filter(([a, z]) => a !== z).slice(0, 6).map(p => p.join(' -> ')).join('; ')}`);
  await click(pg, 'Play'); await pg.waitForTimeout(1000); r.soundDb = await listen(pg);
  if (r.soundDb < -50) fails.push(`${name}: ${r.soundDb.toFixed(1)} dB when the remembered patch is played`);
  await pg.context().close();
}));

// ---- saves that make no sense
const good = JSON.parse(F.toSaved({ bpm: 91, formulaX: 'w/2', baseFreq: 'loud', adsr: [1, 2], scaleName: '__proto__', droneVoices: [{}], qMod: 1e9, volume: 3 }));
const cases = {
  junk: { patch: '{"app":', settings: 'null' },
  otherVersion: { patch: JSON.stringify({ ...good, version: 99 }), settings: '[]' },
  someFields: { patch: JSON.stringify(good), settings: F.toSaved({ volume: 0.33, recordingQuality: 'best' }) },
  refused: null,
};
// One at a time: the scanner starts the sound on an animation frame, and four pages painting at
// once without a GPU leave a page 3 to 5 s between frames, so a page that plays reads as silent.
for (const [name, saved] of Object.entries(cases)) {
  const pg = await open(screens.desktop, saved
    ? { fn: (s) => { localStorage.setItem('chromesthesia.firstRunDone', '1'); for (const k in s) localStorage.setItem(`chromesthesia.${k}`, s[k]); }, arg: saved }
    : { fn: () => Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('refused', 'SecurityError'); } }) });
  const r = out[name] = {};
  if (saved) await click(pg, 'Play'); else await pg.evaluate(() => document.querySelector('[data-testid="tap-to-play"]')?.click());
  await pg.waitForTimeout(2500);
  r.soundDb = await listen(pg);
  if (r.soundDb < -50 && name !== 'someFields') fails.push(`${name}: silent, ${r.soundDb.toFixed(1)} dB`);
  if (name === 'someFields') {
    const s = await stored(pg), p = JSON.parse(s.patch ?? '{}').data ?? {}, v = JSON.parse(s.settings ?? '{}').data ?? {};
    r.kept = { bpm: p.bpm, formulaX: p.formulaX, qMod: p.qMod, baseFreq: p.baseFreq, scaleName: p.scaleName, volume: v.volume, recordingQuality: v.recordingQuality };
    try { assert.deepStrictEqual(r.kept, { bpm: 91, formulaX: 'w/2', qMod: 50, baseFreq: 110, scaleName: 'Pentatonic Major', volume: 0.33, recordingQuality: 'high' }); }
    catch { fails.push(`${name}: opened with ${JSON.stringify(r.kept)}`); }
  }
  await pg.context().close();
}
await b.close(); srv.close();
if (errs.length) fails.push(`page errors: ${[...new Set(errs)].slice(0, 3).join(' | ')}`);
if (jsonOut) fs.writeFileSync(jsonOut, JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, (k, v) => typeof v === 'number' ? Math.round(v * 10) / 10 : v, 1));
if (fails.length) { console.error('FAIL\n' + fails.join('\n')); process.exit(1); }
console.log('PASS');
