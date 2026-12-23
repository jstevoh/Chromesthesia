// In-app check for roadmap 1.44: no constant offset reaches the speakers, whatever random
// numbers a page load draws. Serves a built dist/ in headless Chromium and loads it
// LOADS times side by side, each load with its own random numbers. In each one the scanner
// plays the same patches over a one-colour picture, so where the scan points are makes no
// difference, with the drone and the sequencer (which plays by chance) off. Reports
//   offset   the constant part of the output, which is no sound but takes the limiter's room
//   level    the RMS of the rest, and how far apart the loads are. Reported, not judged:
//            many patches move or evolve at random, which alone can be several dB
//   held     buffer sources started at playbackRate 0: they hold one sample for ever
// The same script runs on a build of main for the "before" numbers.
//   node scripts/patch-level-check.mjs [distDir] [--json out.json]
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const args = process.argv.slice(2);
const jsonAt = args.indexOf('--json'), jsonOut = jsonAt >= 0 ? args[jsonAt + 1] : null;
const dir = path.resolve(args.find((a, i) => !a.startsWith('--') && args[i - 1] !== '--json') || 'dist');
const types = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json' };
const srv = http.createServer((q, s) => {
  let p = path.join(dir, decodeURIComponent(q.url.split('?')[0]));
  if (!fs.existsSync(p) || fs.statSync(p).isDirectory()) { if (path.extname(p)) { s.writeHead(404); return s.end(); } p = path.join(dir, 'index.html'); }
  s.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' });
  fs.createReadStream(p).pipe(s);
}).listen(0);
const url = `http://localhost:${srv.address().port}/`;

const LOADS = 4, EVERY = 5, SETTLE_MS = 900, LISTEN_MS = 2400;
// An offset of 0.01 is -40 dB. The bug gave up to 0.6.
const MAX_OFFSET = 0.01;

const app = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '../src/App.tsx'), 'utf8');
const list = app.slice(app.indexOf('const PATCHES = ['));
const patches = [...list.slice(0, list.search(/^\];/m)).matchAll(/^    name: "([^"]+)"/gm)].map((m, i) => ({ i, name: m[1] })).filter(p => p.i % EVERY === 0);
if (patches.length < 5) throw new Error(`only ${patches.length} patches found in src/App.tsx`);

// Page hook: seeds Math.random with the load's number, meters what reaches the speakers,
// and lists the buffer sources started at rate 0.
const hook = (seed) => {
  Math.random = () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296;
  window.__m = { c: [[], []], reset() { this.c = [[], []]; } };
  window.__held = 0;
  const start = AudioBufferSourceNode.prototype.start;
  AudioBufferSourceNode.prototype.start = function (...a) { if (this.playbackRate.value === 0) window.__held++; return start.apply(this, a); };
  // On one colour many voices share a pitch, and would add or cancel by the phases they
  // happen to have. Up to a semitone of detune each way makes that average out.
  const make = BaseAudioContext.prototype.createOscillator; let made = 0;
  BaseAudioContext.prototype.createOscillator = function () { const o = make.call(this); o.detune.value = (made++ * 61.8) % 200 - 100; return o; };
  const taps = new WeakMap(), conn = AudioNode.prototype.connect;
  const tapFor = (ctx) => {
    let t = taps.get(ctx); if (t) return t;
    t = ctx.createScriptProcessor(4096, 2, 2);
    t.onaudioprocess = (e) => window.__m.c.forEach((blocks, c) => blocks.push(e.inputBuffer.getChannelData(c).slice()));
    const mute = ctx.createGain(); mute.gain.value = 0; conn.call(t, mute); conn.call(mute, ctx.destination);
    taps.set(ctx, t); return t;
  };
  AudioNode.prototype.connect = function (dst, ...rest) {
    const r = conn.call(this, dst, ...rest);
    if (dst instanceof AudioDestinationNode) conn.call(this, tapFor(dst.context));
    return r;
  };
};
const click = (pg, title) => pg.evaluate(t => document.querySelector(`button[title="${t}"]`).click(), title);
const off = (pg, title) => pg.evaluate(t => { const b = document.querySelector(`button[title="${t}"]`); if (b.querySelector('.animate-pulse')) b.click(); }, title);
// A busy machine can take many seconds from Play to the first note, so wait for the sound
// itself (-60 dB in a block), not for a time. None in 45 s is a real silence.
const sounding = (pg, name) => pg.waitForFunction(() => {
  const x = window.__m.c[0].at(-1);
  return x && x.reduce((s, v) => s + v * v, 0) / x.length > 1e-6;
}, null, { timeout: 45_000, polling: 250 }).catch(() => { throw new Error(`${name}: silent for 45 s after Play`); });

const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
const errs = [], loads = [], held = [];
await Promise.all([...Array(LOADS).keys()].map(async (n) => {
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
  await ctx.addInitScript(hook, 7919 * (n + 1));
  const pg = await ctx.newPage(); pg.on('pageerror', e => errs.push(`load ${n + 1}: ${e.message}`));
  await pg.goto(url, { waitUntil: 'networkidle' }); await pg.waitForTimeout(1500);
  await click(pg, 'Optical Settings'); await pg.waitForTimeout(600);
  const png = await pg.evaluate(() => {
    const c = document.createElement('canvas'); c.width = 320; c.height = 180;
    const x = c.getContext('2d'); x.fillStyle = 'hsl(200, 80%, 60%)'; x.fillRect(0, 0, 320, 180);
    return c.toDataURL('image/png').split(',')[1];
  });
  await pg.setInputFiles('#image-input-settings', { name: 'flat.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') });
  await pg.waitForTimeout(900);
  loads[n] = [];
  for (const { i, name } of patches) {
    const shown = await pg.evaluate(v => {
      const sel = [...document.querySelectorAll('select')].find(s => s.options[0]?.textContent.startsWith('Select a Patch'));
      Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(sel, v);
      sel.dispatchEvent(new Event('change', { bubbles: true }));
      return sel.selectedOptions[0]?.textContent.trim();
    }, String(i));
    if (!shown?.includes(name)) throw new Error(`picked ${shown}, not ${name}`);
    await pg.waitForTimeout(150);
    await off(pg, 'Toggle Sequencer'); await off(pg, 'Toggle Drone'); await pg.waitForTimeout(100);
    if (!loads[n].length) { await click(pg, 'Play'); await sounding(pg, name); await pg.waitForTimeout(1000); }
    await pg.waitForTimeout(SETTLE_MS);
    await pg.evaluate(() => window.__m.reset()); await pg.waitForTimeout(LISTEN_MS);
    loads[n].push({ name, ...await pg.evaluate(() => {
      // Hann-weighted, so a low tone's part cycle at the ends doesn't read as an offset.
      const c = window.__m.c.map(blocks => {
        const n = blocks.reduce((k, x) => k + x.length, 0); let i = 0, w = 0, s = 0, ss = 0;
        for (const x of blocks) for (const v of x) { const h = 1 - Math.cos(2 * Math.PI * (i++ + 0.5) / n); w += h; s += h * v; ss += h * v * v; }
        return { mean: s / w, power: ss / w - (s / w) ** 2 };
      });
      return { offset: c.map(x => x.mean).sort((p, q) => Math.abs(q) - Math.abs(p))[0], db: 10 * Math.log10((c[0].power + c[1].power) / 2 + 1e-12) };
    }) });
  }
  held[n] = await pg.evaluate(() => window.__held);
  await ctx.close();
}));
await b.close(); srv.close();

const fails = [], rows = patches.map(({ name }, i) => {
  const offset = loads.map(l => l[i].offset), db = loads.map(l => l[i].db);
  return { name, offset, db, worst: Math.max(...offset.map(Math.abs)), spread: Math.max(...db) - Math.min(...db) };
});
for (const r of rows) {
  console.log(r.name.padEnd(24), 'offset', r.offset.map(v => v.toFixed(3).padStart(6)).join(' '), '  level dB', r.db.map(v => v.toFixed(1).padStart(6)).join(' '), `  spread ${r.spread.toFixed(1)}`);
  if (!r.db.every(v => v > -70)) fails.push(`${r.name}: silent (the check is broken)`);
  if (!(r.worst <= MAX_OFFSET)) fails.push(`${r.name}: a constant offset of ${r.worst.toFixed(3)} at the speakers`);
}
const worst = Math.max(...rows.map(r => r.worst)), spread = Math.max(...rows.map(r => r.spread)), mean = rows.reduce((s, r) => s + r.spread, 0) / rows.length;
console.log(`worst offset ${worst.toFixed(4)}; level between loads: up to ${spread.toFixed(1)} dB apart, ${mean.toFixed(1)} on average; sources held at rate 0: ${held.join(' ')}`);
if (jsonOut) fs.writeFileSync(jsonOut, JSON.stringify({ rows, held, pageErrors: errs }, null, 2));
if (held.some(h => h !== 0)) fails.push(`${Math.max(...held)} buffer sources held at playbackRate 0`);
if (errs.length) fails.push(`page errors: ${errs.slice(0, 3).join(' | ')}`);
if (fails.length) { console.error('FAIL\n' + fails.join('\n')); process.exit(1); }
console.log('PASS');
