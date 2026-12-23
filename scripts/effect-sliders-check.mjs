// In-app check for the effect sliders (PLAN 4, roadmap 1.45). Serves a built dist/ in
// headless Chromium and, with the app playing:
//   sliders  moves every slider of every scanner effect, one at a time, and compares the
//            effect's nodes with the ones it gets when it is built afresh with the same
//            settings (Stop, then Play): a slider may only move what it is for
//   chains   the same for Drive on the drone's and the sequencer's chain, and on a phone
//   cutoff   steps the texture filter's cutoff from 0 to 100 % and reads where it is sent:
//            it must never fall, nor rise by more than 60 Hz in a 1 % step
//   swap     (source, not dist/) changes a ringing reverb's impulse in an
//            OfflineAudioContext: the level must stay within 1.5 dB, in 100 ms windows
// A slider whose setting reaches no node even in a fresh build fails too (roadmap 1.49).
// The same script runs on a build of main for the "before" numbers.
//   node scripts/effect-sliders-check.mjs [distDir]
import { createRequire } from 'node:module';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const esbuild = require('esbuild');

const dir = path.resolve(process.argv[2] || 'dist');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const types = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json' };
const srv = http.createServer((q, s) => {
  let p = path.join(dir, decodeURIComponent(q.url.split('?')[0]));
  if (!fs.existsSync(p) || fs.statSync(p).isDirectory()) { if (path.extname(p)) { s.writeHead(404); return s.end(); } p = path.join(dir, 'index.html'); }
  s.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' });
  fs.createReadStream(p).pipe(s);
}).listen(0);
const url = `http://localhost:${srv.address().port}/`;

// Page hook: keeps every node made until it is disconnected, and what feeds each convolver.
const hook = () => {
  let seed = 7919;
  Math.random = () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296;
  const live = window.__live = new Set(), feeds = new Map();
  for (const k of Object.getOwnPropertyNames(BaseAudioContext.prototype).filter(k => /^create(Gain|BiquadFilter|Delay|WaveShaper|Convolver|DynamicsCompressor|Oscillator|ConstantSource)$/.test(k))) {
    const make = BaseAudioContext.prototype[k];
    BaseAudioContext.prototype[k] = function (...a) { const n = make.apply(this, a); live.add(n); return n; };
  }
  const on = AudioNode.prototype.connect, off = AudioNode.prototype.disconnect;
  AudioNode.prototype.connect = function (to, ...a) {
    if (to instanceof AudioNode) (feeds.get(to) ?? feeds.set(to, new Set()).get(to)).add(this);
    return on.call(this, to, ...a);
  };
  AudioNode.prototype.disconnect = function (...a) {
    if (!a.length) live.delete(this);
    for (const [to, from] of feeds) if (!a.length || a[0] === to) from.delete(this);
    return off.apply(this, a);
  };
  const aim = AudioParam.prototype.setTargetAtTime, sent = new WeakMap(), how = new WeakMap();
  AudioParam.prototype.setTargetAtTime = function (v, ...a) { sent.set(this, v); how.set(this, a[1]); return aim.call(this, v, ...a); };
  const mine = () => [...live].filter(n => !window.__base.has(n));
  window.__cutoff = () => { const f = mine().find(n => n instanceof BiquadFilterNode).frequency; return sent.get(f) ?? f.value; };
  // Swell's settings are where its one gain is sent, and how fast, while voices sound.
  window.__swell = () => { const g = mine().find(n => n instanceof GainNode)?.gain; return [{ node: 'Swell', to: sent.get(g), over: how.get(g) }]; };
  window.__time = () => Math.max(...[...live].map(n => n.context.currentTime));
  // An impulse is random noise: its length, how it dies away and how bright its tail is.
  const shape = (b) => {
    const d = b.getChannelData(0), h = d.length >> 1; let a = 0, z = 0, diff = 0;
    for (let i = 1; i < d.length; i++) { if (i < h) a += d[i] ** 2; else { z += d[i] ** 2; diff += (d[i] - d[i - 1]) ** 2; } }
    return { seconds: b.duration, late: Math.sqrt(z / a), bright: Math.sqrt(diff / z) };
  };
  window.__nodes = () => mine().filter(n => {
    // A replaced reverb is ringing out with nothing going in; its replacement has a level of
    // its own at 1. Neither is a setting.
    const from = [...(feeds.get(n) ?? [])];
    if (n instanceof ConvolverNode) return from.length > 0;
    return !(n instanceof GainNode && from.length === 1 && from[0] instanceof ConvolverNode && n.gain.value === 1)
      && !(n instanceof GainNode && from.length === 1 && from[0] instanceof ConvolverNode && !feeds.get(from[0])?.size);
  }).map(n => {
    const o = { node: n.constructor.name.replace('Node', '') };
    for (const p of ['gain', 'frequency', 'Q', 'delayTime', 'threshold', 'ratio', 'attack', 'release', 'offset']) if (n[p] instanceof AudioParam) o[p] = n[p].value;
    if (n instanceof BiquadFilterNode) o.type = n.type;
    if (n instanceof WaveShaperNode && n.curve) { const c = n.curve; o.curve = [0.55, 0.6, 0.7, 0.9].map(x => +c[Math.round(x * c.length)].toFixed(3)).join(); }
    if (n instanceof ConvolverNode && n.buffer) Object.assign(o, shape(n.buffer));
    return o;
  }).sort((a, b) => a.node < b.node ? -1 : a.node > b.node ? 1 : 0);
};

const click = (pg, title) => pg.evaluate(t => document.querySelector(`button[title="${t}"]`).click(), title);
const slot = (pg, chain, n, f, arg) => pg.evaluate(([c, n, f, arg]) => {
  const l = [...document.querySelectorAll('label')].find(e => e.textContent.trim() === c);
  return new Function('el', 'arg', `return (${f})(el, arg)`)(l.nextElementSibling.children[n], arg);
}, [chain, n, f.toString(), arg]);
const pick = (pg, chain, n, i) => slot(pg, chain, n, (el, i) => { const b = el.querySelectorAll('button')[i]; b?.click(); return b?.textContent.trim(); }, i);
const slide = (pg, chain, n, i, v) => slot(pg, chain, n, (el, [i, v]) => {
  const e = el.querySelectorAll('input[type=range]')[i];
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(e, String(v));
  e.dispatchEvent(new Event('input', { bubbles: true }));
}, [i, v]);
const names = (pg, chain, n) => slot(pg, chain, n, el => [...el.querySelectorAll('input[type=range]')].map(i => i.parentElement.querySelector('span').textContent.trim()));

const near = (a, b, tol) => Math.abs(a - b) <= 1e-6 + tol * Math.max(Math.abs(a), Math.abs(b));
// Which values differ between two node lists.
const diff = (a, b) => {
  if (a.length !== b.length) return [`${a.length} nodes, ${b.length} afresh`];
  return a.flatMap((n, i) => Object.keys(n).filter(k => {
    if (typeof n[k] !== 'number' || typeof b[i][k] !== 'number') return n[k] !== b[i][k];
    if (k === 'late' || k === 'bright') return !near(n[k], b[i][k], 0.03);
    return !(near(n[k], b[i][k], 0.01) || (k === 'gain' && Math.abs(n[k] - b[i][k]) < 1e-3 && Math.abs(b[i][k]) > 0.05) || Math.abs(n[k] - b[i][k]) < 1e-5);
  }).map(k => `${n.node} ${k} ${typeof n[k] === 'number' ? +n[k].toFixed(4) : n[k]} (afresh ${typeof b[i][k] === 'number' ? +b[i][k].toFixed(4) : b[i][k]})`));
};
// Moves glide with a 0.1 s time constant and an impulse waits 0.15 s first: read the nodes
// after 0.6 s of the audio clock, once two readings 0.1 s apart agree.
const settled = async (pg, effect) => {
  const read = () => pg.evaluate(e => e === 'Swell' ? window.__swell() : window.__nodes(), effect);
  const t0 = await pg.evaluate(() => window.__time());
  await pg.waitForFunction(t => window.__time() > t, t0 + 0.6);
  for (let was = await read(), n = 0; ; n++) {
    await pg.waitForTimeout(100);
    const now = await read();
    if (n > 40 || (was.length === now.length && now.every((x, i) => Object.keys(x).every(k => typeof x[k] !== 'number' || near(x[k], was[i][k], 1e-3))))) return now;
    was = now;
  }
};

const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
const errs = [], results = [];
const desktop = { viewport: { width: 1440, height: 900 } }, phone = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };
const PANEL = { 'Effects Chain': 'Optical Settings', 'Drone Effects Chain': 'Drone Settings', 'Sequencer Effects Chain': 'Sequencer Settings' };
// A bright picture, so that voices sound.
const card = await (async () => {
  const pg = await b.newPage();
  const u = await pg.evaluate(() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'); g.fillStyle = '#fc6'; g.fillRect(0, 0, 64, 64); return c.toDataURL(); });
  await pg.close(); return Buffer.from(u.split(',')[1], 'base64');
})();
const open = async (o, chain) => {
  const ctx = await b.newContext(o); await ctx.addInitScript(hook);
  const pg = await ctx.newPage(); pg.on('pageerror', e => errs.push(e.message));
  await pg.goto(url, { waitUntil: 'networkidle' }); await pg.waitForTimeout(1500);
  // The first patch is random and may play the drone or the sequencer: start from Reset.
  await pg.evaluate(() => [...document.querySelectorAll('button')].find(b => /^reset/i.test(b.title)).click());
  await pg.waitForTimeout(300);
  // Reset keeps the scanner's effects, and Play builds every chain: empty that one too.
  for (const c of new Set([chain, 'Effects Chain'])) {
    await click(pg, PANEL[c]); await pg.waitForTimeout(600);
    for (let n = 0; n < 4; n++) await pick(pg, c, n, 0);
  }
  await pg.locator('input[type=file][accept*="image"]').first().setInputFiles({ name: 'card.png', mimeType: 'image/png', buffer: card });
  await pg.waitForTimeout(300);
  await click(pg, 'Play'); await pg.waitForTimeout(1000);
  await pg.evaluate(() => { window.__base = new Set(window.__live); }); // nothing in this chain yet
  return pg;
};
const run = async (o, where, chain, n, only) => {
  const pg = await open(o, chain);
  for (let i = 1; !only || i <= only; i++) {
    const effect = await pick(pg, chain, n, i);
    if (!effect) break;
    const start = await settled(pg, effect);
    const settings = await names(pg, chain, n);
    let last = start;
    for (let k = 0; k < settings.length; k++) {
      await slide(pg, chain, n, k, 0.83);
      const slid = await settled(pg, effect);
      await click(pg, 'Stop'); await pg.waitForTimeout(250);
      await click(pg, 'Play');
      const fresh = await settled(pg, effect);
      results.push({ where, effect, setting: settings[k], wrong: diff(slid, fresh), dead: !diff(last, fresh).length });
      last = fresh;
    }
  }
  await pg.context().close();
};
let cutoffs = [];
const sweep = async () => {
  const pg = await open(desktop, 'Effects Chain');
  await pick(pg, 'Effects Chain', 3, 1); await pg.waitForTimeout(300);
  for (let v = 0; v <= 100; v++) {
    await slide(pg, 'Effects Chain', 3, 0, v / 100); await pg.waitForTimeout(60);
    cutoffs.push(await pg.evaluate(() => window.__cutoff()));
  }
  await pg.context().close();
};
await Promise.all([0, 1, 2, 3].map(n => run(desktop, 'scanner', 'Effects Chain', n)));
await Promise.all([run(desktop, 'drone', 'Drone Effects Chain', 0, 1), run(desktop, 'sequencer', 'Sequencer Effects Chain', 0, 1), run(phone, 'phone', 'Effects Chain', 0, 1), sweep()]);

// The reverb swap, on steady noise.
const pg = await b.newPage();
await pg.addScriptTag({ content: esbuild.buildSync({ entryPoints: [path.join(root, 'src/audio/effectSettings.ts')], bundle: true, write: false, format: 'iife', globalName: 'E', target: 'es2020' }).outputFiles[0].text });
const swap = await pg.evaluate(async () => {
  const SR = 48000, ctx = new OfflineAudioContext(1, SR * 8, SR);
  const buf = (s, f) => { const x = ctx.createBuffer(1, SR * s, SR), d = x.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * f(i / d.length); return x; };
  const src = ctx.createBufferSource(), from = ctx.createGain(), wet = ctx.createGain(), rev = ctx.createConvolver();
  src.buffer = buf(8, () => 0.3); rev.buffer = buf(2, t => (1 - t) ** 2);
  src.connect(from); from.connect(rev); rev.connect(wet); wet.connect(ctx.destination); src.start();
  const nodes = [rev, wet];
  ctx.suspend(4).then(() => { window.E.swapReverb(ctx, from, nodes, wet, buf(2, t => (1 - t) ** 2)); ctx.resume(); });
  // Rendering outruns the clock, so the old reverb's timed disconnect lands after the end.
  const d = (await ctx.startRendering()).getChannelData(0), db = [];
  for (let t = 2.5; t < 7.4; t += 0.1) { let e = 0; const a = Math.round(t * SR); for (let i = a; i < a + SR / 10; i++) e += d[i] ** 2; db.push(10 * Math.log10(e / (SR / 10))); }
  const mean = db.reduce((a, x) => a + x) / db.length;
  return Math.max(...db.map(x => Math.abs(x - mean)));
});
await b.close(); srv.close();

const fails = [];
for (const r of results) {
  console.log(`${r.wrong.length ? 'WRONG' : r.dead ? 'no-op' : 'ok   '} ${r.where.padEnd(9)} ${r.effect} / ${r.setting}${r.wrong.length ? `: ${r.wrong.slice(0, 3).join('; ')}${r.wrong.length > 3 ? ` and ${r.wrong.length - 3} more` : ''}` : ''}`);
  if (r.wrong.length || r.dead) fails.push(`${r.where} ${r.effect} / ${r.setting}${r.wrong.length ? '' : ' does nothing'}`);
}
const steps = cutoffs.slice(1).map((c, i) => c - cutoffs[i]), low = Math.min(...steps), high = Math.max(...steps);
const right = results.filter(r => !r.wrong.length).length;
console.log(`\nsliders that leave the nodes a fresh build has: ${right} / ${results.length}; wrong values in all: ${results.reduce((a, r) => a + r.wrong.length, 0)}`);
console.log(`settings no node uses: ${results.filter(r => r.dead && !r.wrong.length).map(r => `${r.effect} / ${r.setting}`).join(', ') || 'none'}`);
console.log(`cutoff 0 to 100 %: ${cutoffs[0].toFixed(0)} to ${cutoffs.at(-1).toFixed(0)} Hz, a 1 % step moves it ${low.toFixed(0)} to ${high.toFixed(0)} Hz`);
console.log(`reverb swap: level within ${swap.toFixed(2)} dB`);
if (results.length < 70) fails.push(`only ${results.length} sliders found`);
if (low < 0 || high > 60) fails.push('cutoff jumps');
if (!(swap <= 1.5)) fails.push('the reverb swap is heard');
if (errs.length) fails.push(`page errors: ${errs.slice(0, 3).join(' | ')}`);
if (fails.length) { console.error(`FAIL (${fails.length})\n${fails.join('\n')}`); process.exit(1); }
console.log('PASS');
