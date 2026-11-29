// In-app check for PLAN item 3: serves a built dist/, opens the sequencer, picks
// Dreamy Arp (its long releases made the old envelope throw on a fresh audio clock),
// presses Play and listens for 5 s. Counts uncaught errors, AudioParam calls that
// threw, and the notes the sequencer triggered (frequency setValueAtTime calls on its
// oscillators). Then Stop, and checks nothing throws there either.
//   node scripts/seq-app-check.mjs [distDir]
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const dir = path.resolve(process.argv[2] || 'dist');
const types = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.svg': 'image/svg+xml', '.png': 'image/png' };
const srv = http.createServer((q, s) => {
  let p = path.join(dir, decodeURIComponent(q.url.split('?')[0]));
  if (!fs.existsSync(p) || fs.statSync(p).isDirectory()) { if (path.extname(p)) { s.writeHead(404); return s.end(); } p = path.join(dir, 'index.html'); }
  s.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' });
  fs.createReadStream(p).pipe(s);
}).listen(0);
const url = `http://localhost:${srv.address().port}/`;

const hook = () => {
  window.__seq = { throws: 0, notes: 0, firstThrow: '' };
  const osc = new WeakSet();
  const make = AudioContext.prototype.createOscillator;
  AudioContext.prototype.createOscillator = function () { const o = make.call(this); osc.add(o.frequency); return o; };
  for (const m of ['setValueAtTime', 'linearRampToValueAtTime', 'exponentialRampToValueAtTime', 'setTargetAtTime', 'cancelScheduledValues']) {
    const f = AudioParam.prototype[m];
    AudioParam.prototype[m] = function (...a) {
      if (m === 'setValueAtTime' && osc.has(this)) window.__seq.notes++;
      try { return f.apply(this, a); } catch (e) { window.__seq.throws++; window.__seq.firstThrow ||= `${m}: ${e.message}`; throw e; }
    };
  }
};

const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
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
const before = await pg.evaluate(() => ({ ...window.__seq }));
// Picking a preset switches the sequencer on; Play starts the audio clock from 0.
r.started = await click('button[title="Play"]');
await pg.waitForTimeout(5000);
const played = await pg.evaluate(() => ({ ...window.__seq }));
r.stopped = await click('button[title="Toggle Sequencer"]');
await pg.waitForTimeout(800);
const stopped = await pg.evaluate(() => ({ ...window.__seq }));
await b.close(); srv.close();

r.notes = played.notes - before.notes;
r.throws = stopped.throws;
r.firstThrow = stopped.firstThrow;
r.pageErrors = pageErrors.length;
r.firstPageError = pageErrors[0] || '';
console.log(JSON.stringify(r, null, 2));
const fails = [];
if (!r.opened || !r.preset || !r.started) fails.push('could not open the sequencer, pick Dreamy Arp or press Play');
if (r.throws) fails.push(`${r.throws} AudioParam call(s) threw (${r.firstThrow})`);
if (r.pageErrors) fails.push(`${r.pageErrors} uncaught error(s) (${r.firstPageError})`);
if (r.notes < 3) fails.push(`only ${r.notes} sequencer notes in 5 s`);
if (fails.length) { console.error('FAIL\n' + fails.join('\n')); process.exit(1); }
console.log('PASS');
