// In-app check for PLAN 1 (roadmap 1.03): Reset must stop the sound and leave the app
// playable. Serves a built dist/ in headless Chromium, taps what the app sends to the
// speakers, and for the scanner, the drone and the sequencer in turn: starts it, presses
// the header's Reset, listens for silence, and starts it again, twice over. The scanner
// runs on a 1440 px desktop and, by touch, on a 390 px phone.
// Reports the RMS and peak of each stretch. The same script runs on a build of main for
// the "before" numbers.
//   node scripts/reset-check.mjs [distDir] [--json out.json]
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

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

// Page hook: keeps every AudioContext and meters whatever reaches a destination.
// Math.random is seeded, so the patch the first load picks is the same in every run.
const hook = () => {
  let seed = 7919;
  Math.random = () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296;
  window.__ctxs = [];
  window.__meter = { peak: 0, ss: 0, n: 0, reset() { this.peak = 0; this.ss = 0; this.n = 0; } };
  const Orig = window.AudioContext;
  window.AudioContext = class extends Orig { constructor(...a) { super(...a); window.__ctxs.push(this); } };
  const taps = new WeakMap(), conn = AudioNode.prototype.connect;
  const tapFor = (ctx) => {
    let t = taps.get(ctx); if (t) return t;
    t = ctx.createScriptProcessor(4096, 2, 2);
    t.onaudioprocess = (e) => {
      const m = window.__meter;
      for (let c = 0; c < e.inputBuffer.numberOfChannels; c++) {
        const x = e.inputBuffer.getChannelData(c);
        for (let i = 0; i < x.length; i++) { const a = Math.abs(x[i]); if (a > m.peak) m.peak = a; m.ss += x[i] * x[i]; }
        m.n += x.length;
      }
    };
    const mute = ctx.createGain(); mute.gain.value = 0; conn.call(t, mute); conn.call(mute, ctx.destination);
    taps.set(ctx, t); return t;
  };
  AudioNode.prototype.connect = function (dst, ...rest) {
    const r = conn.call(this, dst, ...rest);
    if (dst instanceof AudioDestinationNode) conn.call(this, tapFor(dst.context));
    return r;
  };
};

const loadPicture = async (pg) => {
  // The file input lives in the Optical panel, so open it, set the file, and close it.
  const toggle = () => pg.evaluate(() => document.querySelector('button[title="Optical Settings"]').click());
  await toggle(); await pg.waitForTimeout(600);
  const b64 = await pg.evaluate(() => {
    const c = document.createElement('canvas'); c.width = 320; c.height = 180; const x = c.getContext('2d');
    for (let i = 0; i < 320; i++) { x.fillStyle = `hsl(${i * 360 / 320}, 80%, ${30 + 30 * Math.sin(i / 30) ** 2}%)`; x.fillRect(i, 0, 1, 180); }
    return c.toDataURL('image/png').split(',')[1];
  });
  await pg.setInputFiles('#image-input-settings', { name: 'card.png', mimeType: 'image/png', buffer: Buffer.from(b64, 'base64') });
  await pg.waitForTimeout(900);
  await toggle(); await pg.waitForTimeout(600);
};
const listen = async (pg, ms = 2000) => {
  await pg.evaluate(() => window.__meter.reset());
  await pg.waitForTimeout(ms);
  return pg.evaluate(() => {
    const m = window.__meter, c = window.__ctxs.at(-1);
    return { state: c ? c.state : 'none', peak: m.peak, rmsDb: 10 * Math.log10(m.ss / Math.max(1, m.n) + 1e-20) };
  });
};

const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
const desktop = { viewport: { width: 1440, height: 900 } };
const phone = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };
const errs = [], out = {};
// The four run side by side, each in its own browser context.
await Promise.all([
  ['scanner', desktop, 'Play'],
  ['drone', desktop, 'Toggle Drone'],
  ['sequencer', desktop, 'Toggle Sequencer'],
  ['scanner-phone', phone, 'Play'],
].map(async ([name, o, button]) => {
  const ctx = await b.newContext(o);
  await ctx.addInitScript(hook);
  const pg = await ctx.newPage(); pg.on('pageerror', e => errs.push(`${name}: ${e.message}`));
  await pg.goto(url, { waitUntil: 'networkidle' }); await pg.waitForTimeout(2500);
  // Real input at the button's centre: the header buttons animate, so Playwright's wait
  // for a stable element never ends.
  const press = async (title) => {
    const r = await pg.locator(`button[title="${title}"]`).first().boundingBox();
    const at = [r.x + r.width / 2, r.y + r.height / 2];
    await (o.hasTouch ? pg.touchscreen.tap(...at) : pg.mouse.click(...at));
  };
  const start = async () => {
    if (button === 'Play') await loadPicture(pg);
    await press(button); await pg.waitForTimeout(1000);
    return listen(pg);
  };
  // The first load picks a patch at random, often with the drone and sequencer already on;
  // a Reset before any sound has been made gives each run the same start.
  await press('Reset Optical Synth'); await pg.waitForTimeout(500);
  const r = out[name] = { first: await start() };
  for (const n of [1, 2]) {
    await press('Reset Optical Synth'); await pg.waitForTimeout(1000);
    r[`reset${n}`] = await listen(pg, 1000);
    r[`again${n}`] = await start();
  }
  await ctx.close();
}));
await b.close(); srv.close();

if (jsonOut) fs.writeFileSync(jsonOut, JSON.stringify({ ...out, pageErrors: errs }, null, 2));
const fails = [];
// How far a restart may be from the first level. The scan path has moved on and the
// sequencer draws its steps by chance: a plain Stop and Play moves the scanner by up to
// 4 dB. The bug was a drop of 18 dB or more, to about -61.
const WITHIN_DB = 12;
for (const [name, r] of Object.entries(out)) {
  console.log(name.padEnd(14), Object.entries(r).map(([k, v]) => `${k} ${v.rmsDb.toFixed(1)} dB (peak ${v.peak.toFixed(3)}, ${v.state})`).join('  '));
  if (r.first.rmsDb < -50) fails.push(`${name}: silent before any Reset (the check is broken)`);
  for (const n of [1, 2]) {
    if (r[`reset${n}`].rmsDb > -80) fails.push(`${name}: still sounding a second after Reset ${n}, ${r[`reset${n}`].rmsDb.toFixed(1)} dB`);
    const d = r[`again${n}`].rmsDb - r.first.rmsDb;
    if (r[`again${n}`].rmsDb < -50) fails.push(`${name}: silent when started again after Reset ${n}`);
    else if (Math.abs(d) > WITHIN_DB) fails.push(`${name}: ${d.toFixed(1)} dB from its first level after Reset ${n}`);
  }
}
if (errs.length) fails.push(`page errors: ${errs.slice(0, 3).join(' | ')}`);
if (fails.length) { console.error('FAIL\n' + fails.join('\n')); process.exit(1); }
console.log('PASS');
