// In-app check for the scanner's step clock (PLAN 7, roadmap 1.07): serves a built dist/
// in headless Chromium, loads a picture of small coloured squares (so the pitches move on
// each step, whichever way the points go), switches the Step Sequencer on and sets the drone sequencer to Synced. It plays
// with the scanner alone, then starts the drone sequencer over it, and reads the
// audio-clock time each change was scheduled for: the scanner's from its oscillators'
// pitches, the drone sequencer's from its notes. Reports how far the scanner's steps are
// from the 16th-note grid, from the drone sequencer's grid, and how many of the 16ths had
// one. Then it switches the Step Sequencer off (the scanner must go on, on frames) and
// presses Stop (nothing may be scheduled after). Desktop, and phone size. Headless
// Chromium gives few animation frames, like a busy phone. The same script runs on a build
// of main for the "before" numbers.
// When the page is held up for more than the 100 ms lookahead, a step up to 50 ms late is
// played at once rather than dropped, so on a loaded machine a few are off the grid by
// design: 80 % must be within 1 ms. check:scanner-steps, where time is exact, wants all.
//   node scripts/scanner-steps-app-check.mjs [distDir]
import { createRequire } from 'node:module';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
const { chromium } = createRequire(import.meta.url)('playwright');

const dir = path.resolve(process.argv[2] || 'dist');
const types = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json' };
const srv = http.createServer((q, s) => {
  let p = path.join(dir, decodeURIComponent(q.url.split('?')[0]));
  if (!fs.existsSync(p) || fs.statSync(p).isDirectory()) { if (path.extname(p)) { s.writeHead(404); return s.end(); } p = path.join(dir, 'index.html'); }
  s.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' });
  fs.createReadStream(p).pipe(s);
}).listen(0);

const BPM = 100;
const hook = () => {
  let seed = 7919;
  Math.random = () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296;
  window.__log = { scan: [], drone: [], calls: 0, now: () => window.__ctx?.currentTime ?? 0 };
  const freq = new WeakSet(), was = new WeakMap(), P = AudioParam.prototype;
  const make = BaseAudioContext.prototype.createOscillator, target = P.setTargetAtTime, set = P.setValueAtTime;
  BaseAudioContext.prototype.createOscillator = function () { const o = make.call(this); window.__ctx = this; freq.add(o.frequency); return o; };
  P.setTargetAtTime = function (v, t, tau) {
    if (freq.has(this)) { window.__log.calls++; if (was.has(this) && Math.abs(v - was.get(this)) > 1e-6) window.__log.scan.push(t); was.set(this, v); }
    return target.call(this, v, t, tau);
  };
  P.setValueAtTime = function (v, t) { if (freq.has(this)) window.__log.drone.push(t); return set.call(this, v, t); };
};

const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
const fails = [], f = (x) => x.toFixed(2), pc = (x) => `${Math.round(x * 100)}%`;
await Promise.all([
  ['desktop', { viewport: { width: 1440, height: 900 } }],
  ['phone', { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }],
].map(async ([name, o]) => {
  const ctx = await b.newContext(o); await ctx.addInitScript(hook);
  const pg = await ctx.newPage(), errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto(`http://localhost:${srv.address().port}/`, { waitUntil: 'networkidle' }); await pg.waitForTimeout(2000);
  const wait = (ms) => pg.waitForTimeout(ms);
  const title = async (t) => { if (!await pg.evaluate((t) => { const e = document.querySelector(`button[title="${t}"]`); e?.click(); return !!e; }, t)) throw new Error(`${name}: no button "${t}"`); await wait(600); };
  // A button by its text, in the section whose label is `label` when given.
  const button = async (texts, label) => { if (!await pg.evaluate(([texts, label]) => {
    const roots = label ? [...document.querySelectorAll('section')].filter(s => [...s.querySelectorAll('label')].some(l => l.textContent.trim() === label)) : [document];
    const e = roots.flatMap(r => [...r.querySelectorAll('button')]).find(e => texts.includes(e.textContent.trim())); e?.click(); return !!e;
  }, [texts, label])) throw new Error(`${name}: no button ${texts}`); await wait(300); };
  const slide = async (sel, near, value) => { if (!await pg.evaluate(([sel, near, value]) => {
    const e = [...document.querySelectorAll(sel)].find(e => e.parentElement.textContent.includes(near) || e.parentElement.parentElement.textContent.includes(near)); if (!e) return false;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(e, String(value)); e.dispatchEvent(new Event('input', { bubbles: true })); return true;
  }, [sel, near, value])) throw new Error(`${name}: no slider ${near}`); await wait(200); };
  const log = () => pg.evaluate(() => ({ scan: [...new Set(window.__log.scan)], drone: [...new Set(window.__log.drone)], calls: window.__log.calls, now: window.__log.now() }));
  const clear = () => pg.evaluate(() => { window.__log.scan = []; window.__log.drone = []; window.__log.calls = 0; });

  await title('Reset Optical Synth');
  // The drone sequencer: a preset with notes, straight, Synced, and stopped for now.
  await title('Sequencer Settings');
  await pg.evaluate(() => [...document.querySelectorAll('button')].find(e => e.textContent.trim().startsWith('Dreamy Arp'))?.click()); await wait(300);
  await slide('input[type=range][max="0.5"][step="0.01"]', 'Swing', 0);
  if (!await pg.evaluate(() => [...document.querySelectorAll('button')].some(e => e.textContent.trim() === 'Synced'))) await button(['Free']);
  await title('Toggle Sequencer'); // the preset switched it on
  await title('Sequencer Settings');

  await title('Optical Settings');
  const b64 = await pg.evaluate(() => {
    const e = document.createElement('canvas'); e.width = 320; e.height = 180; const x = e.getContext('2d');
    for (let i = 0; i < 320; i += 2) for (let k = 0; k < 180; k += 2) { x.fillStyle = `hsl(${(i * 37 + k * 61) % 360} 90% 60%)`; x.fillRect(i, k, 2, 2); }
    return e.toDataURL('image/png').split(',')[1];
  });
  await pg.setInputFiles('#image-input-settings', { name: 'squares.png', mimeType: 'image/png', buffer: Buffer.from(b64, 'base64') });
  await wait(700);
  if (await pg.evaluate(() => [...document.querySelectorAll('section')].filter(s => [...s.querySelectorAll('label')].some(l => l.textContent.trim() === 'Step Sequencer')).some(s => [...s.querySelectorAll('button')].some(e => e.textContent.trim() === 'Disabled')))) await button(['Disabled'], 'Step Sequencer');
  await wait(500);
  await slide('input[type=range]:not([step])', 'BPM', BPM);
  await title('Optical Settings');
  if (await pg.evaluate(() => !!document.querySelector('button[title="Stop"]'))) await title('Stop');
  await wait(1500); await clear();

  const step = 60 / (BPM * 4), off = (t, zero) => { const k = (t - zero) / step; return Math.abs(k - Math.round(k)) * step * 1000; };
  await title('Play'); await wait(4500);
  const alone = await log(); await clear();
  await title('Toggle Sequencer'); await wait(5000);
  const both = await log();
  const on = (ts, zero) => ts.filter(t => off(t, zero) <= 1).length / Math.max(1, ts.length);
  // The grid the most of `ts` are on: the first may be a late one.
  const zeroOf = (ts) => ts.reduce((best, t) => (on(ts, t) > on(ts, best) ? t : best), ts[0]);
  const judge = (ts, zero) => ({ on: on(ts, zero), worst: Math.max(...ts.map(t => off(t, zero))) });
  const share = (ts) => ts.length ? ts.length / Math.round((ts.at(-1) - ts[0]) / step + 1) : 0;
  // The scanner's steps from the drone sequencer's first note on.
  const after = both.scan.filter(t => t > both.drone[0] - 0.001);
  const r = { alone: judge(alone.scan, zeroOf(alone.scan)), synced: judge(after, zeroOf(both.drone)) };
  console.log(`${name}: alone ${alone.scan.length} steps, ${pc(r.alone.on)} on the grid, worst ${f(r.alone.worst)} ms off, ${pc(share(alone.scan))} of the 16ths moved a pitch; synced ${after.length} steps against ${both.drone.length} drone notes, ${pc(r.synced.on)} on the drone sequencer's grid, worst ${f(r.synced.worst)} ms off, ${pc(share(after))} of the 16ths`);
  if (alone.scan.length < 15 || after.length < 15) fails.push(`${name}: only ${alone.scan.length} and ${after.length} scanner steps`);
  if (both.drone.length < 5) fails.push(`${name}: only ${both.drone.length} drone notes`);
  if (r.alone.on < 0.8) fails.push(`${name}: alone, ${pc(r.alone.on)} on the grid`);
  if (r.synced.on < 0.8) fails.push(`${name}: synced, ${pc(r.synced.on)} on the grid`);

  await title('Optical Settings'); await button(['Enabled'], 'Step Sequencer'); await title('Optical Settings');
  await clear(); await wait(1500);
  const free = await log();
  await title('Stop'); await clear(); await wait(800);
  const stopped = await log();
  console.log(`${name}: Step Sequencer off, ${free.calls} pitch updates in 1.5 s, on frames; after Stop, ${stopped.scan.length}; page errors ${errs.length}`);
  if (!free.calls) fails.push(`${name}: the scanner stopped with the Step Sequencer`);
  if (stopped.scan.length) fails.push(`${name}: ${stopped.scan.length} steps after Stop`);
  if (errs.length) fails.push(`${name}: page errors: ${errs.slice(0, 2).join(' | ')}`);
  await ctx.close();
}));
await b.close(); srv.close();
if (fails.length) { console.error('FAIL\n' + fails.join('\n')); process.exit(1); }
console.log('PASS');
