// In-app check for PLAN 5 (roadmap 1.06): serves a built dist/ in headless Chromium, turns
// the drone on after a Reset, taps what the app sends to the speakers, and moves the real
// sliders: Drone Gain 60 % and 10 % with Drone Saturation at 0, 20 and 100 %, on a 1440 px
// desktop and a 390 px phone. Reports the RMS and peak of each. The same script runs on a
// build of main for the "before" numbers.
//   node scripts/drone-app-check.mjs [distDir]
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
import { switchDrone } from './drone-switch.mjs';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const dir = path.resolve(process.argv[2] || 'dist');
const types = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json' };
const srv = http.createServer((q, s) => {
  let p = path.join(dir, decodeURIComponent(q.url.split('?')[0]));
  if (!fs.existsSync(p) || fs.statSync(p).isDirectory()) { if (path.extname(p)) { s.writeHead(404); return s.end(); } p = path.join(dir, 'index.html'); }
  s.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' });
  fs.createReadStream(p).pipe(s);
}).listen(0);
const url = `http://localhost:${srv.address().port}/`;

// Seeded Math.random, so the patch the first load picks is the same in every run, and a
// meter on whatever reaches a destination.
const hook = () => {
  let seed = 7919;
  Math.random = () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296;
  const m = window.__meter = { peak: 0, ss: 0, n: 0, reset() { this.peak = this.ss = this.n = 0; } };
  const taps = new WeakMap(), conn = AudioNode.prototype.connect;
  const tapFor = (ctx) => {
    if (taps.has(ctx)) return taps.get(ctx);
    const t = ctx.createScriptProcessor(4096, 2, 2);
    t.onaudioprocess = (e) => {
      for (let c = 0; c < e.inputBuffer.numberOfChannels; c++) {
        const x = e.inputBuffer.getChannelData(c);
        for (let i = 0; i < x.length; i++) { m.peak = Math.max(m.peak, Math.abs(x[i])); m.ss += x[i] * x[i]; }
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
const tab = (pg, name) => pg.evaluate(n => {
  const b = [...document.querySelectorAll('header button')].find(e => e.textContent.trim().toLowerCase() === n);
  b?.click(); return !!b;
}, name);
// Set the one range input beside the text `label`; false if it is not on the page.
const slide = (pg, label, v) => pg.evaluate(([label, v]) => {
  for (const sp of [...document.querySelectorAll('span')].filter(e => e.textContent.trim() === label)) {
    for (let el = sp, up = 0; up < 4 && el; up++, el = el.parentElement) {
      const ins = el.querySelectorAll('input[type=range]');
      if (ins.length !== 1) continue;
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(ins[0], String(v));
      ins[0].dispatchEvent(new Event('input', { bubbles: true }));
      return true;
    }
  }
  return false;
}, [label, v]);

const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
const out = {}, errs = [], fails = [];
await Promise.all([
  ['desktop', { viewport: { width: 1440, height: 900 } }],
  ['phone', { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }],
].map(async ([name, o]) => {
  const ctx = await b.newContext(o);
  await ctx.addInitScript(hook);
  const pg = await ctx.newPage(); pg.on('pageerror', e => errs.push(`${name}: ${e.message}`));
  await pg.goto(url, { waitUntil: 'networkidle' }); await pg.waitForTimeout(2500);
  const press = async (title) => {
    const r = await pg.locator(`button[title="${title}"]`).first().boundingBox();
    const at = [r.x + r.width / 2, r.y + r.height / 2];
    await (o.hasTouch ? pg.touchscreen.tap(...at) : pg.mouse.click(...at));
  };
  const set = async (panel, label, v) => {
    if (!await tab(pg, panel)) throw new Error(`${name}: no ${panel} button`);
    await pg.waitForTimeout(700);
    if (!await slide(pg, label, v)) throw new Error(`${name}: no ${label} slider in ${panel}`);
    await tab(pg, panel); await pg.waitForTimeout(500);
  };
  await press('Reset Optical Synth'); await pg.waitForTimeout(500);
  await switchDrone(pg, o.hasTouch); await pg.waitForTimeout(4000); // the fade in is 0.8 s a time constant
  // The patch the first load picked leaves its LFO sweeping the filter, through a Reset too.
  await set('drone', 'LFO Depth', 0);
  const r = out[name] = {};
  for (const sat of [0, 0.2, 1]) {
    await set('drone', 'Drone Saturation', sat);
    for (const gain of [0.6, 0.1]) {
      await set('mixer', 'Drone Gain', gain); await pg.waitForTimeout(3000);
      await pg.evaluate(() => window.__meter.reset()); await pg.waitForTimeout(2000);
      (r[sat] ??= {})[gain] = await pg.evaluate(() => ({ peak: window.__meter.peak, rmsDb: 10 * Math.log10(window.__meter.ss / Math.max(1, window.__meter.n) + 1e-20) }));
    }
  }
  await ctx.close();
}));
await b.close(); srv.close();

const want = 20 * Math.log10(0.1 / 0.6);
for (const [name, r] of Object.entries(out)) for (const [sat, g] of Object.entries(r).sort((a, b) => a[0] - b[0])) {
  const d = g[0.1].rmsDb - g[0.6].rmsDb;
  console.log(`${name.padEnd(8)} saturation ${sat.padEnd(3)}  gain 60 % ${g[0.6].rmsDb.toFixed(1)} dB (peak ${g[0.6].peak.toFixed(3)})  gain 10 % ${g[0.1].rmsDb.toFixed(1)} dB  change ${d.toFixed(1)} dB`);
  if (g[0.6].rmsDb < -50) fails.push(`${name}: silent at saturation ${sat}`);
  else if (Math.abs(d - want) > 1.5) fails.push(`${name}: Drone Gain ${want.toFixed(1)} dB gives ${d.toFixed(1)} at saturation ${sat}`);
}
if (errs.length) fails.push(`page errors: ${errs.slice(0, 3).join(' | ')}`);
if (fails.length) { console.error('FAIL\n' + fails.join('\n')); process.exit(1); }
console.log('PASS');
