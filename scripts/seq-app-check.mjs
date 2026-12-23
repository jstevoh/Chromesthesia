// In-app check for PLAN item 3: serves a built dist/, opens the sequencer, picks
// Dreamy Arp (its long releases made the old envelope throw on a fresh audio clock),
// presses Play and listens for 5 s. Counts uncaught errors, AudioParam calls that
// threw, and the notes the sequencer triggered (frequency setValueAtTime calls on its
// oscillators). Then Stop, and checks nothing throws there either.
// For PLAN item 7 it also times the notes: the audio-clock time each one was scheduled
// for, against the 16th-note grid of Dreamy Arp's tempo (read from src/presets). Headless
// Chromium gives animation frames only a few times a second, which is what a loop on
// frames sounds like on a slow or busy device.
// With --webkit the same runs in WebKit, Safari's engine (check:safari-seq, PLAN 35).
//   node scripts/seq-app-check.mjs [distDir] [--webkit]
import { createRequire } from 'node:module';
const playwright = createRequire(import.meta.url)('playwright');
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { load } from './patch-app.mjs';

const bpm = load('presets/index.ts').SEQUENCER_PRESETS.find(p => p.name === 'Dreamy Arp').bpm;

const args = process.argv.slice(2), webkit = args.includes('--webkit');
const dir = path.resolve(args.find(a => !a.startsWith('--')) || 'dist');
const types = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.svg': 'image/svg+xml', '.png': 'image/png' };
const srv = http.createServer((q, s) => {
  let p = path.join(dir, decodeURIComponent(q.url.split('?')[0]));
  if (!fs.existsSync(p) || fs.statSync(p).isDirectory()) { if (path.extname(p)) { s.writeHead(404); return s.end(); } p = path.join(dir, 'index.html'); }
  s.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' });
  fs.createReadStream(p).pipe(s);
}).listen(0);
const url = `http://localhost:${srv.address().port}/`;

const hook = () => {
  window.__seq = { throws: 0, notes: 0, firstThrow: '', times: [] };
  const osc = new WeakSet();
  const make = AudioContext.prototype.createOscillator;
  AudioContext.prototype.createOscillator = function () { const o = make.call(this); osc.add(o.frequency); return o; };
  for (const m of ['setValueAtTime', 'linearRampToValueAtTime', 'exponentialRampToValueAtTime', 'setTargetAtTime', 'cancelScheduledValues']) {
    const f = AudioParam.prototype[m];
    AudioParam.prototype[m] = function (...a) {
      if (m === 'setValueAtTime' && osc.has(this)) { window.__seq.notes++; window.__seq.times.push(a[1]); }
      try { return f.apply(this, a); } catch (e) { window.__seq.throws++; window.__seq.firstThrow ||= `${m}: ${e.message}`; throw e; }
    };
  }
};

const b = webkit ? await playwright.webkit.launch() : await playwright.chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
await ctx.addInitScript(hook);
const pg = await ctx.newPage();
const pageErrors = []; pg.on('pageerror', e => pageErrors.push(e.message));
await pg.goto(url, { waitUntil: 'networkidle' });
await pg.waitForTimeout(1200);
const click = (sel, text) => pg.evaluate(([sel, text]) => {
  const el = [...document.querySelectorAll(sel)].find(e => (text ? e.textContent.trim().startsWith(text) : true));
  if (!el) return false; el.scrollIntoView({ block: 'center' }); el.click(); return true;
}, [sel, text]);
const r = {};
r.opened = await click('button[title="Sequencer Settings"]');
await pg.waitForTimeout(600);
r.preset = await click('button', 'Dreamy Arp');
await pg.waitForTimeout(300);
// The app opens on a random patch and a preset keeps that patch's swing (0 to 0.25),
// which rightly puts every other note off the straight grid measured below: straighten it.
r.swingWas = await pg.evaluate(() => {
  const el = [...document.querySelectorAll('input[type="range"][max="0.5"][step="0.01"]')].find(e => /swing/i.test(e.parentElement.textContent + e.parentElement.parentElement.textContent));
  if (!el) return null;
  const was = +el.value;
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, '0');
  el.dispatchEvent(new Event('input', { bubbles: true }));
  return was;
});
await pg.waitForTimeout(300);
const before = await pg.evaluate(() => ({ ...window.__seq }));
// Picking a preset switches the sequencer on; Play starts the audio clock from 0.
// A real press: Safari keeps the audio clock at 0 until there is one, and plays one step.
const play = await pg.evaluate(() => { const q = document.querySelector('button[title="Play"]')?.getBoundingClientRect(); return q && { x: q.x + q.width / 2, y: q.y + q.height / 2 }; });
if (play) await pg.mouse.click(play.x, play.y);
r.started = await pg.waitForSelector('button[title="Stop"]', { timeout: 15000 }).then(() => true, () => false);
await pg.waitForTimeout(5000);
const played = await pg.evaluate(() => ({ ...window.__seq, times: [...window.__seq.times] }));
r.stopped = await click('button[title="Toggle Sequencer"]');
await pg.waitForTimeout(800);
const stopped = await pg.evaluate(() => ({ ...window.__seq }));
await b.close(); srv.close();

r.notes = played.notes - before.notes;
// Each note's time against the grid from the first note (steps are 16ths, no swing).
const step = 60 / (bpm * 4);
const times = [...new Set(played.times.slice(before.times.length).map(t => t.toFixed(6)))].map(Number).sort((x, y) => x - y);
r.bpm = bpm;
r.stepsWithNotes = times.length;
r.worstOffGridMs = times.length ? +(Math.max(...times.map(t => { const k = (t - times[0]) / step; return Math.abs(k - Math.round(k)) * step; })) * 1000).toFixed(2) : null;
r.throws = stopped.throws;
r.firstThrow = stopped.firstThrow;
r.pageErrors = pageErrors.length;
r.firstPageError = pageErrors[0] || '';
console.log(JSON.stringify(r, null, 2));
const fails = [];
if (!r.opened || !r.preset || !r.started) fails.push('could not open the sequencer, pick Dreamy Arp or press Play');
if (r.swingWas === null) fails.push('could not find the Swing slider');
if (r.throws) fails.push(`${r.throws} AudioParam call(s) threw (${r.firstThrow})`);
if (r.pageErrors) fails.push(`${r.pageErrors} uncaught error(s) (${r.firstPageError})`);
if (r.notes < 3) fails.push(`only ${r.notes} sequencer notes in 5 s`);
if (!(r.worstOffGridMs <= 1)) fails.push(`notes up to ${r.worstOffGridMs} ms off the grid`);
if (fails.length) { console.error('FAIL\n' + fails.join('\n')); process.exit(1); }
console.log('PASS');
