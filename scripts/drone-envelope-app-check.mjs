// In-app check for the drone's ADSR and reverb (PLAN 10, roadmap 1.08): serves a built
// dist/ in headless Chromium, moves the real sliders, and times what the app sends to the
// speakers, on a 1440 px desktop and a 390 px phone. One drone voice is left on, so its
// level is its envelope. Four takes, each with the drone switched on and then off:
//   quick: attack 0.01, sustain 1, release 3;
//   slow:  attack 3, sustain 1, release 0.05;
//   low:   attack 0.01, decay 0.1, sustain 0.2, release 0.05;
//   wet:   as quick with release 0.05, and Reverb Send 100 %.
// Then the LFO and the reverb turned up and Reset pressed: where their sliders are after.
// The same script runs on a build of main for the "before" numbers.
//   node scripts/drone-envelope-app-check.mjs [distDir]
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


// Seeded Math.random, so the patch the first load picks is the same in every run, and the
// level of each 1024 samples that reach a destination, with the time it plays.
const hook = () => {
  let seed = 7919;
  Math.random = () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296;
  const m = window.__meter = { rows: [], ctx: null };
  // The first patch's tape hiss sounds whether the drone does or not, so it is left out.
  const start = AudioBufferSourceNode.prototype.start;
  AudioBufferSourceNode.prototype.start = function (...a) { if (this.loop) this.disconnect(); return start.apply(this, a); };
  const taps = new WeakMap(), conn = AudioNode.prototype.connect;
  // On the audio thread, so a busy page neither loses a stretch nor shifts its time.
  const code = `registerProcessor('meter', class extends AudioWorkletProcessor {
    constructor() { super(); this.x = [[], []]; }
    process([input]) {
      for (let c = 0; c < 2; c++) { const y = input[c] ?? input[0]; for (let i = 0; i < 128; i++) this.x[c].push(y ? y[i] : 0); }
      if (this.x[0].length >= 2048) {
        // Without its mean: the first patch's effects put a constant -78 dB in the output.
        let ss = 0;
        for (const x of this.x) { const mean = x.reduce((a, v) => a + v, 0) / x.length; for (const v of x) ss += (v - mean) ** 2; }
        this.port.postMessage([currentTime, 10 * Math.log10(ss / 2 / this.x[0].length + 1e-20)]);
        this.x = [[], []];
      }
      return true;
    }
  });`;
  const tapFor = (ctx) => {
    if (taps.has(ctx)) return taps.get(ctx);
    const t = ctx.createGain(); taps.set(ctx, t); m.ctx = ctx;
    ctx.audioWorklet.addModule(URL.createObjectURL(new Blob([code], { type: 'text/javascript' }))).then(() => {
      const w = new AudioWorkletNode(ctx, 'meter', { numberOfInputs: 1, numberOfOutputs: 1 });
      w.port.onmessage = (e) => m.rows.push(e.data);
      conn.call(t, w); conn.call(w, ctx.destination); // its output is silence
    });
    return t;
  };
  AudioNode.prototype.connect = function (dst, ...rest) {
    const r = conn.call(this, dst, ...rest);
    if (dst instanceof AudioDestinationNode) conn.call(this, tapFor(dst.context));
    return r;
  };
};
const tab = async (pg, name) => {
  if (!await pg.evaluate(n => {
    const b = [...document.querySelectorAll('header button')].find(e => e.textContent.trim().toLowerCase() === n);
    b?.click(); return !!b;
  }, name)) throw new Error(`no ${name} button`);
  await pg.waitForTimeout(700);
};
// Every range input beside the text `label`, set to `v` (one at a time, as a hand would).
const slide = async (pg, label, v) => {
  const n = await pg.evaluate((label) => {
    document.querySelectorAll('[data-check]').forEach(e => e.removeAttribute('data-check'));
    let n = 0;
    for (const sp of [...document.querySelectorAll('span')].filter(e => e.textContent.trim() === label)) {
      for (let el = sp, up = 0; up < 4 && el; up++, el = el.parentElement) {
        const ins = el.querySelectorAll('input[type=range]');
        if (ins.length === 1) { ins[0].dataset.check = n++; break; }
      }
    }
    return n;
  }, label);
  if (!n) throw new Error(`no ${label} slider`);
  for (let k = 0; k < n; k++) { await setInput(pg, `[data-check="${k}"]`, v); await pg.waitForTimeout(30); }
};
const setInput = (pg, sel, v) => pg.evaluate(([sel, v]) => {
  const el = document.querySelector(sel);
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, String(v));
  el.dispatchEvent(new Event('input', { bubbles: true }));
}, [sel, v]);
const read = (pg, label) => pg.evaluate((label) => {
  for (const sp of [...document.querySelectorAll('span')].filter(e => e.textContent.trim() === label))
    for (let el = sp, up = 0; up < 4 && el; up++, el = el.parentElement) {
      const ins = el.querySelectorAll('input[type=range]');
      if (ins.length === 1) return Number(ins[0].value);
    }
  return null;
}, label);

const TAKES = {
  quick: { attack: 0.01, decay: 0.1, sustain: 1, release: 3, reverb: 0, on: 5, off: 4 },
  slow: { attack: 3, decay: 0.1, sustain: 1, release: 0.05, reverb: 0, on: 5, off: 2 },
  low: { attack: 0.01, decay: 0.1, sustain: 0.2, release: 0.05, reverb: 0, on: 2, off: 1 },
  wet: { attack: 0.01, decay: 0.1, sustain: 1, release: 0.05, reverb: 1, on: 5, off: 5 },
};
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
  const clock = () => pg.evaluate(() => window.__meter.ctx?.currentTime ?? 0);
  await press('Reset Optical Synth'); await pg.waitForTimeout(500);
  await tab(pg, 'mixer');
  const voices = await pg.evaluate(() => {
    const h = [...document.querySelectorAll('h3')].find(e => e.textContent.trim() === 'Drone Voices');
    const ins = [...(h?.closest('section') ?? h?.parentElement?.parentElement)?.querySelectorAll('input[type=range]') ?? []];
    ins.forEach((e, i) => { e.dataset.voice = i; }); return ins.length;
  });
  if (voices !== 4) throw new Error(`${name}: ${voices} drone voice sliders`);
  for (let i = 0; i < 4; i++) { await setInput(pg, `[data-voice="${i}"]`, i ? 0 : 0.8); await pg.waitForTimeout(30); }
  await tab(pg, 'mixer');
  // The first start builds the audio; wait until it runs, so no take includes that.
  await switchDrone(pg, o.hasTouch);
  await pg.waitForFunction(() => window.__meter.rows.length > 20, null, { timeout: 15000 });
  await switchDrone(pg, o.hasTouch); await pg.waitForTimeout(2500);
  const r = out[name] = {};
  for (const [take, t] of Object.entries(TAKES)) {
    await tab(pg, 'drone');
    await slide(pg, 'LFO Depth', 0); await slide(pg, 'Sub-Harmonic Mix', 0); await slide(pg, 'Reverb Send', t.reverb);
    for (const k of ['attack', 'decay', 'sustain', 'release']) await slide(pg, k, t[k]);
    await tab(pg, 'drone');
    await pg.evaluate(() => { window.__meter.rows = []; });
    await switchDrone(pg, o.hasTouch); await pg.waitForTimeout(t.on * 1000);
    const before = await clock(); // the note is still held here
    await switchDrone(pg, o.hasTouch); await pg.waitForTimeout(t.off * 1000);
    const rows = await pg.evaluate(() => window.__meter.rows);
    const mean = (a, z) => { const x = rows.filter(q => q[0] >= a && q[0] < z).map(q => 10 ** (q[1] / 10)); return 10 * Math.log10(x.reduce((p, c) => p + c, 0) / x.length + 1e-20); };
    const held = mean(before - 0.6, before - 0.1);
    // Timed from the sound alone, between two levels, not from when the page got the tap.
    const at = (level, from = 0) => rows.find(q => q[0] >= from && q[1] >= held + level)?.[0] ?? NaN;
    const off = rows.filter(q => q[1] >= held - 1).at(-1)?.[0] ?? NaN;
    r[take] = {
      held, // dB
      rise: at(-0.92) - at(-20), // s from 10 % to 90 %
      fall: (rows.find(q => q[0] > off && q[1] < held - 20)?.[0] ?? NaN) - off, // s from 89 % to 10 %
      tail: mean(off + 0.5, off + 1) - held, // dB against held
    };
  }
  await tab(pg, 'drone');
  await slide(pg, 'LFO Depth', 500); await slide(pg, 'LFO Freq', 5); await slide(pg, 'Reverb Send', 0.8);
  await tab(pg, 'drone'); await press('Reset Optical Synth'); await pg.waitForTimeout(700); await tab(pg, 'drone');
  r.reset = { depth: await read(pg, 'LFO Depth'), speed: await read(pg, 'LFO Freq'), reverb: await read(pg, 'Reverb Send') };
  await ctx.close();
}));
await b.close(); srv.close();

// The attack and release are straight lines: 10 to 90 % is 0.8 of the attack, 89 to 10 %
// is 0.79 of the release. The meter's blocks are about 45 ms.
const f = (x) => (Number.isFinite(x) ? x.toFixed(2) : '-');
for (const [name, r] of Object.entries(out)) {
  for (const take of Object.keys(TAKES)) console.log(`${name.padEnd(8)} ${take.padEnd(6)} held ${f(r[take].held)} dB  10 to 90 % in ${f(r[take].rise)} s  89 to 10 % in ${f(r[take].fall)} s  0.5-1 s after off ${f(r[take].tail)} dB`);
  console.log(`${name.padEnd(8)} after Reset: LFO depth ${r.reset.depth}, speed ${r.reset.speed}, reverb ${r.reset.reverb}`);
  const near = (what, v, want, tol) => { if (!(Math.abs(v - want) <= tol)) fails.push(`${name}: ${what} ${f(v)}, want ${f(want)}`); };
  if (r.quick.held < -50) fails.push(`${name}: silent (the check is broken)`);
  near('attack 0.01 s, 10 to 90 %, takes', r.quick.rise, 0, 0.15);
  near('attack 3 s, 10 to 90 %, takes', r.slow.rise, 2.4, 0.2);
  near('release 3 s, 89 to 10 %, takes', r.quick.fall, 2.37, 0.2);
  near('release 0.05 s, 89 to 10 %, takes', r.slow.fall, 0, 0.15);
  near('sustain 0.2 is', r.low.held - r.quick.held, 20 * Math.log10(0.2), 1);
  if (!(r.slow.tail < -60)) fails.push(`${name}: ${f(r.slow.tail)} dB left without reverb`);
  if (!(r.wet.tail > -25)) fails.push(`${name}: the reverb's tail is ${f(r.wet.tail)} dB`);
  if (r.reset.depth !== 0 || r.reset.speed !== 0.5 || r.reset.reverb !== 0) fails.push(`${name}: Reset leaves the LFO or the reverb on`);
}
if (errs.length) fails.push(`page errors: ${errs.slice(0, 3).join(' | ')}`);
if (fails.length) { console.error('FAIL\n' + fails.join('\n')); process.exit(1); }
console.log('PASS');
