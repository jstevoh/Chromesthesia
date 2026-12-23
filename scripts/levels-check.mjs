// Check for roadmap 1.55: the presets play at one level, and the drones sit near the scanner.
//   drones    every drone preset and patch at its own settings, rendered from the app's
//             modules in an OfflineAudioContext, with its sustain, saturation, tremolo and reverb
//   listed    every scanner patch and drone in App.tsx has a trim in src/audio/levels.ts
//   scanner   the built app's own Export WAV, 10 s of a patch over a picture, K-weighted and
//             gated (BS.1770) from the third second. An export runs the scan loop 60 times a
//             second and always the same way; live, a headless browser gives it about 4.
// By default it plays the patches with the largest trims and one of the Rack's over the demo
// picture (about a minute). With --all it plays every patch over three pictures (about 6 min)
// and prints the trim each one needs: that is how levels.ts was made.
//   node scripts/levels-check.mjs [distDir] [--all] [--json out.json]
import { createRequire } from 'node:module';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const esbuild = require('esbuild');

const args = process.argv.slice(2), all = args.includes('--all');
const jsonAt = args.indexOf('--json'), jsonOut = jsonAt >= 0 ? args[jsonAt + 1] : null;
const dir = path.resolve(args.find((a, i) => !a.startsWith('--') && args[i - 1] !== '--json') || 'dist');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const fails = [], f1 = (v) => v.toFixed(1), db = (x) => 20 * Math.log10(x);
const median = (a) => [...a].sort((x, y) => x - y)[a.length >> 1];

// The lists, from the source.
const app = fs.readFileSync(path.join(root, 'src/App.tsx'), 'utf8');
const list = (name) => {
  const at = app.search(new RegExp(`^const ${name}\\b`, 'm'));
  if (at < 0) throw new Error(`${name} not found in App.tsx`);
  return app.slice(app.indexOf('= [', at) + 2, app.indexOf('\n];', at) + 2);
};
const rack = [...fs.readFileSync(path.join(root, 'src/rack/patches.ts'), 'utf8').matchAll(/^  patch\('([^']+)'/gm)].map(m => m[1]);
const classic = [...[...list('PATCHES').matchAll(/^    name: "([^"]+)"/gm)].map(m => m[1]), 'First Light'];
if (classic.length < 30 || rack.length < 8) throw new Error(`only ${classic.length} patches and ${rack.length} Rack patches found`);
const bundle = (contents, format, globalName) => esbuild.buildSync({
  stdin: { contents, resolveDir: path.join(root, 'src/audio'), loader: 'ts' }, bundle: true, write: false, format, globalName, target: 'es2022',
}).outputFiles[0].text;
const levels = await import('data:text/javascript,' + encodeURIComponent(bundle("export * from './levels';", 'esm')));
const { AFTER_RESET, SCANNER_TARGET, DRONE_TARGET, MAX_LIFT, scannerTrim, droneTrim, SCANNER_TRIM, DRONE_TRIM } = levels;
classic.push(AFTER_RESET); // the plain settings, which have a trim as the patches do (roadmap 1.56)
for (const n of classic) if (!(n in SCANNER_TRIM)) fails.push(`${n} has no trim in levels.ts: run this check with --all for the one it needs`);

const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });

// ---- The drones
let droneRows;
{
  const pg = await b.newPage();
  await pg.setContent('<!doctype html><title>check</title>');
  await pg.addScriptTag({ content: bundle("export * from './droneSaturation'; export * from './droneEnvelope'; export * from './reverbIR'; export * from './headroom'; export * from './levels'; export * from './droneDefaults';", 'iife', 'D') });
  await pg.addScriptTag({ content: esbuild.transformSync(`window.PRESETS = ${list('DRONE_PRESETS')};\nwindow.PATCHES = ${list('DRONE_PATCHES')};`, { loader: 'ts' }).code });
  const drones = await pg.evaluate(async () => {
    const D = window.D, SR = 48000, FROM = SR * 4, LEN = SR * 10, MASTER = 0.5;
    const K = [[[1.53512485958697, -2.69169618940638, 1.19839281085285], [-1.69065929318241, 0.73248077421585]], [[1, -2, 1], [-1.99004745483398, 0.99007225036621]]];
    const own = [
      { name: D.AFTER_RESET, voices: D.defaultDroneVoices(), cutoff: D.DRONE_DEFAULTS.cutoff, res: D.DRONE_DEFAULTS.resonance, spread: D.DRONE_DEFAULTS.spread, vol: D.DRONE_DEFAULTS.volume,
        sat: D.DRONE_DEFAULTS.saturation, sub: D.DRONE_DEFAULTS.subAmount, reverb: D.DRONE_DEFAULTS.reverbSend, lfo: { freq: D.DRONE_DEFAULTS.lfoFreq, amount: D.DRONE_DEFAULTS.lfoAmount, target: D.DRONE_DEFAULTS.lfoTarget } },
      ...window.PRESETS.map(p => ({ name: p.name, voices: p.voices, cutoff: p.cutoff, res: p.resonance, spread: p.spread, vol: 0.5, sat: p.saturation ?? 0, sub: 0, reverb: 0, lfo: p.lfo })),
      ...window.PATCHES.map(({ name, settings: s }) => ({ name, voices: s.droneVoices, cutoff: s.droneFilterCutoff, res: s.droneFilterResonance, spread: s.droneSpread ?? 0,
        vol: s.droneMasterVolume, sat: s.droneSaturation ?? 0, sub: s.droneSubAmount ?? 0, reverb: s.droneReverbSend ?? 0,
        lfo: { freq: s.droneLfoFreq ?? 0.5, amount: s.droneLfoAmount ?? 0, target: s.droneLfoTarget ?? 'cutoff' } })),
    ];
    const out = [];
    for (const d of own) {
      let seed = 5; Math.random = () => (seed = seed * 16807 % 2147483647) / 2147483647; // the same reverb each time
      const ctx = new OfflineAudioContext(2, LEN, SR), unit = ctx.createGain(), master = ctx.createGain();
      const o = D.buildDroneOutput(ctx, d.sat, d.vol * D.droneTrim(d.name));
      const trem = D.tremolo(D.DRONE_DRIVE, d.lfo?.target === 'volume' ? D.lfoDepth('volume', d.lfo.amount) : 0);
      unit.gain.value = trem.base; master.gain.value = MASTER;
      if (trem.swing) { const l = ctx.createOscillator(), g = ctx.createGain(); l.frequency.value = d.lfo.freq; g.gain.value = trem.swing; l.connect(g).connect(unit.gain); l.start(); }
      unit.connect(o.input); o.output.connect(master).connect(ctx.destination);
      if (d.reverb) { const r = D.buildDroneReverb(ctx, o.output, () => D.generateReverbIR(ctx, 4, 1.2, 0.4)); r.output.connect(master); r.setSend(d.reverb, 0); }
      d.voices.forEach((v, i) => {
        const osc = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain(), p = ctx.createStereoPanner();
        osc.type = v.type; osc.frequency.value = v.freq; osc.detune.value = v.detune + (i - 1.5) * d.spread * 100;
        f.frequency.value = d.cutoff; f.Q.value = d.res; g.gain.value = v.volume * v.adsr.sustain; p.pan.value = v.pan;
        osc.connect(f).connect(g).connect(p).connect(unit); osc.start();
        if (d.sub) { const s = ctx.createOscillator(), sg = ctx.createGain(); s.type = 'square'; s.frequency.value = v.freq / 2; sg.gain.value = v.volume * v.adsr.sustain * D.DRONE_DRIVE * d.sub; s.connect(sg).connect(unit); s.start(); }
      });
      const buf = await ctx.startRendering(); let sum = 0;
      for (const c of [0, 1]) {
        let y = buf.getChannelData(c);
        for (const [[b0, b1, b2], [a1, a2]] of K) { const z = new Float64Array(LEN); let x1 = 0, x2 = 0, y1 = 0, y2 = 0; for (let i = 0; i < LEN; i++) { const v = b0 * y[i] + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2; x2 = x1; x1 = y[i]; y2 = y1; y1 = v; z[i] = v; } y = z; }
        for (let i = FROM; i < LEN; i++) sum += y[i] * y[i];
      }
      out.push({ name: d.name, lufs: -0.691 + 10 * Math.log10(sum / (LEN - FROM) + 1e-20) });
    }
    return out;
  });
  await pg.close();
  if (drones.length < 20) fails.push(`only ${drones.length} drones read from App.tsx`);
  for (const d of drones) if (!(d.name in DRONE_TRIM)) fails.push(`the drone ${d.name} has no trim in levels.ts`);
  drones.sort((x, y) => x.lufs - y.lufs);
  if (all) for (const d of drones) console.log(`  ${d.name.padEnd(22)} ${f1(d.lufs)} LUFS with ${f1(db(droneTrim(d.name)))} dB; at the target with ${f1(DRONE_TARGET - d.lufs + db(droneTrim(d.name)))}`);
  const mid = median(drones.map(d => d.lufs)), lo = drones[0], hi = drones.at(-1);
  console.log(`drones: ${drones.length}, middle ${f1(mid)} LUFS, from ${f1(lo.lufs)} (${lo.name}) to ${f1(hi.lufs)} (${hi.name}); the scanner's level is ${SCANNER_TARGET}`);
  // Under the scanner, but not lost: the deep ones can't reach the target without peaking.
  if (Math.abs(mid - DRONE_TARGET) > 3) fails.push(`the middle drone is at ${f1(mid)} LUFS, not near ${DRONE_TARGET}`);
  if (lo.lufs < DRONE_TARGET - 7) fails.push(`${lo.name} is at ${f1(lo.lufs)} LUFS, far under the rest`);
  if (hi.lufs > DRONE_TARGET + 2) fails.push(`${hi.name} is at ${f1(hi.lufs)} LUFS, over the rest`);
  droneRows = drones;
}

// ---- The scanner, in the built app
const types = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.json': 'application/json' };
const srv = http.createServer((q, s) => {
  let p = path.join(dir, decodeURIComponent(q.url.split('?')[0]));
  if (!fs.existsSync(p) || fs.statSync(p).isDirectory()) { if (path.extname(p)) { s.writeHead(404); return s.end(); } p = path.join(dir, 'index.html'); }
  s.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' });
  fs.createReadStream(p).pipe(s);
}).listen(0);
const url = `http://localhost:${srv.address().port}/`;

/** Gated loudness and peak of a 24-bit 48 kHz stereo WAV, from its third second. */
function loudness(buf) {
  const K = [[1.53512485958697, -2.69169618940638, 1.19839281085285, -1.69065929318241, 0.73248077421585], [1, -2, 1, -1.99004745483398, 0.99007225036621]];
  const n = Math.floor((buf.length - 44) / 6), from = 3 * 48000, HOP = 4800, hops = new Float64Array(Math.ceil(n / HOP)); let peak = 0;
  for (let c = 0; c < 2; c++) {
    const st = K.map(() => [0, 0, 0, 0]);
    for (let i = 0; i < n; i++) {
      let v = buf.readIntLE(44 + i * 6 + c * 3, 3) / 0x800000;
      if (i >= from) peak = Math.max(peak, Math.abs(v));
      K.forEach(([b0, b1, b2, a1, a2], k) => { const s = st[k], y = b0 * v + b1 * s[0] + b2 * s[1] - a1 * s[2] - a2 * s[3]; s[1] = s[0]; s[0] = v; s[3] = s[2]; s[2] = y; v = y; });
      hops[Math.floor(i / HOP)] += v * v;
    }
  }
  const lufs = (x) => -0.691 + 10 * Math.log10(x + 1e-20), mean = (a) => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length);
  const blocks = []; for (let j = from / HOP; j + 4 <= n / HOP; j++) blocks.push((hops[j] + hops[j + 1] + hops[j + 2] + hops[j + 3]) / (4 * HOP));
  const heard = blocks.filter(x => lufs(x) > -70), gate = lufs(mean(heard)) - 10;
  return { lufs: lufs(mean(heard.filter(x => lufs(x) > gate))), peak };
}

// The demo picture the app opens on, a colour chart with highlights, and a sunset.
const PICTURES = [null, () => {
  const c = document.createElement('canvas'), x = c.getContext('2d'); c.width = 320; c.height = 180;
  for (let i = 0; i < 320; i++) { const g = 20 + 120 * i / 319; x.fillStyle = `hsl(${i * 360 / 320}, 80%, ${30 + 30 * Math.sin(i / 30) ** 2}%)`; x.fillRect(i, 0, 1, 90); x.fillStyle = `rgb(${g}, ${g}, ${g})`; x.fillRect(i, 90, 1, 90); }
  x.fillStyle = '#fff'; for (const [a, d] of [[40, 40], [250, 60], [160, 130], [80, 150], [290, 140]]) { x.beginPath(); x.arc(a, d, 9, 0, 7); x.fill(); }
  return c.toDataURL().split(',')[1];
}, () => {
  const c = document.createElement('canvas'), x = c.getContext('2d'); c.width = 320; c.height = 180;
  const g = x.createLinearGradient(0, 0, 0, 180); g.addColorStop(0, '#3b6ea5'); g.addColorStop(0.5, '#e8b08a'); g.addColorStop(0.55, '#4a5a3a'); g.addColorStop(1, '#1c2416');
  x.fillStyle = g; x.fillRect(0, 0, 320, 180); x.fillStyle = '#fff3c4'; x.beginPath(); x.arc(220, 70, 18, 0, 7); x.fill();
  return c.toDataURL().split(',')[1];
}];
const byTrim = [...classic].sort((x, y) => scannerTrim(x) - scannerTrim(y));
const played = all ? [...classic, ...rack] : [...byTrim.filter(n => n !== AFTER_RESET).slice(0, 4), 'First Light', AFTER_RESET, ...byTrim.filter(n => n !== AFTER_RESET).slice(-6), rack[0]];
const got = Object.fromEntries(played.map(n => [n, []]));

async function play(names, picture) {
  const ctx = await b.newContext({ viewport: { width: 1024, height: 700 }, acceptDownloads: true }), pg = await ctx.newPage();
  pg.on('pageerror', e => fails.push(`page error: ${e.message}`));
  await pg.goto(url, { waitUntil: 'load' }); await pg.waitForSelector('button[title="Optical Settings"]'); await pg.waitForTimeout(1200);
  const panel = async (title) => { await pg.evaluate(t => document.querySelector(`button[title="${t}"]`).click(), title); await pg.waitForTimeout(500); };
  await panel('Optical Settings');
  if (PICTURES[picture]) {
    await pg.setInputFiles('#image-input-settings', { name: 'picture.png', mimeType: 'image/png', buffer: Buffer.from(await pg.evaluate(PICTURES[picture]), 'base64') });
    await pg.waitForTimeout(800);
  }
  const menu = 'select:has(option:text("Select a Patch Preset..."))';
  for (const name of names) {
    if (!await pg.locator(menu).count()) await panel('Optical Settings');
    if (name === AFTER_RESET) await pg.getByRole('button', { name: 'Reset Optical Synth to Defaults' }).evaluate(e => e.click());
    else await pg.locator(menu).selectOption({ label: name });
    await pg.waitForTimeout(150);
    await panel('Recording Settings');
    const file = pg.waitForEvent('download', { timeout: 90000 });
    await pg.getByRole('group', { name: 'Length' }).getByRole('button', { name: '10 s', exact: true }).evaluate(e => e.click());
    await pg.getByRole('button', { name: 'Export 10 s', exact: true }).evaluate(e => e.click());
    got[name].push(loudness(fs.readFileSync(await (await file).path())));
    await pg.locator('dialog[open]').waitFor({ state: 'detached' });
    await panel('Recording Settings');
  }
  await ctx.close();
}
const half = (n, k) => n.filter((_, i) => i % 2 === k);
for (const picture of all ? [0, 1, 2] : [0]) await Promise.all([0, 1].map(k => play(half(played, k), picture)));
await b.close(); srv.close();

const rows = Object.entries(got).map(([name, r]) => ({ name, lufs: r.reduce((a, x) => a + x.lufs, 0) / r.length, peak: Math.max(...r.map(x => x.peak)), pictures: r.map(x => x.lufs) }));
rows.sort((x, y) => x.lufs - y.lufs);
// One picture can put a patch 6 LU from its mean over three; the mean itself is held closer.
const near = all ? 6 : 9;
for (const r of rows) {
  const trim = db(scannerTrim(r.name));
  console.log(`  ${r.name.padEnd(22)} ${f1(r.lufs)} LUFS (${r.pictures.map(f1).join(', ')}), peak ${r.peak.toFixed(2)}, trim ${f1(trim)}${all && !rack.includes(r.name) ? `, needs ${f1(Math.min(MAX_LIFT, SCANNER_TARGET - r.lufs + trim))}` : ''}`);
  if (Math.abs(r.lufs - SCANNER_TARGET) > near) fails.push(`${r.name} plays at ${f1(r.lufs)} LUFS, over ${near} LU from ${SCANNER_TARGET}`);
}
console.log(`scanner: ${rows.length} patches, middle ${f1(median(rows.map(r => r.lufs)))} LUFS, ${f1(rows.at(-1).lufs - rows[0].lufs)} LU from the quietest to the loudest`);
if (jsonOut) fs.writeFileSync(jsonOut, JSON.stringify({ drones: droneRows, scanner: rows }, null, 2));
if (fails.length) { console.error('FAIL\n' + fails.join('\n')); process.exit(1); }
console.log('PASS');
