// In-app check for PLAN 13 (roadmap 1.37): what moves on its own while the app plays (the
// sequencer's lit step, the sampled palette, the video's playhead, the recording clock)
// must redraw only itself, not the whole app. Serves a built dist/ in headless Chromium, on
// a desktop and on a phone with its processor slowed 4 times, and per scene measures:
//   app      renders of the whole App component a second (0 is the aim)
//   parts    React components rendered a second, all of them together
//   busy     ms of script, style and layout per second of playing
//   frame    median and 95th percentile ms between animation frames
// and that each of those things still moves on screen.
// Blurs, blends and the moving background are switched off: without a GPU they hold the page at 1-4
// frames a second, which hides work done per frame. The same script runs on a build of
// main for the "before" numbers (--measure only prints them).
//   node scripts/speed-check.mjs [distDir] [--measure]
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const args = process.argv.slice(2), measureOnly = args.includes('--measure');
const dir = path.resolve(args.find(a => !a.startsWith('--')) || 'dist');
const types = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json' };
const srv = http.createServer((q, s) => {
  let p = path.join(dir, decodeURIComponent(q.url.split('?')[0]));
  if (!fs.existsSync(p) || fs.statSync(p).isDirectory()) { if (path.extname(p)) { s.writeHead(404); return s.end(); } p = path.join(dir, 'index.html'); }
  s.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' });
  fs.createReadStream(p).pipe(s);
}).listen(0);
const url = `http://localhost:${srv.address().port}/`;
const CLIP = fileURLToPath(new URL('./fixtures/tone-1000.webm', import.meta.url));
const SECONDS = 4;
const MAX_APP = 0.5; // renders of App a second: room for one stray, none per step or frame

// React tells its developer tools about every commit, in production too. This stands in for
// them and counts the components that ran, the way they do (the PerformedWork flag).
const hook = () => {
  let seed = 7919;
  Math.random = () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296;
  const n = window.__n = { app: 0, parts: 0, commits: 0, frames: [] };
  const isApp = f => { let k = 0; for (let h = f.memoizedState; h && typeof h === 'object' && 'next' in h; h = h.next) k++; return k > 50; };
  // A part React skipped keeps the same child in both copies of its parent.
  const walk = f => {
    for (; f; f = f.sibling) {
      if ([0, 1, 11, 14, 15].includes(f.tag) && f.flags & 1) { n.parts++; if (f.tag === 0 && isApp(f)) n.app++; }
      if (f.child && f.child !== f.alternate?.child) walk(f.child);
    }
  };
  window.__REACT_DEVTOOLS_GLOBAL_HOOK__ = {
    supportsFiber: true, renderers: new Map(), inject: () => 1, checkDCE() {}, onCommitFiberUnmount() {}, onPostCommitFiberRoot() {},
    onCommitFiberRoot(_, root) { n.commits++; walk(root.current); },
  };
  let was = 0;
  const tick = t => { if (was) n.frames.push(t - was); was = t; requestAnimationFrame(tick); };
  requestAnimationFrame(tick);
};

const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
const fails = [], rows = [];
const click = (pg, sel, text) => pg.evaluate(([sel, text]) => {
  const e = [...document.querySelectorAll(sel)].find(e => !text || e.textContent.trim().startsWith(text));
  if (!e) throw new Error(`no ${sel} ${text ?? ''}`);
  e.click();
}, [sel, text]);

for (const [size, opts, slower] of [
  ['desktop', { viewport: { width: 1440, height: 900 } }, 1],
  ['phone', { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }, 4],
]) {
  const ctx = await b.newContext(opts);
  await ctx.addInitScript(hook);
  const pg = await ctx.newPage(); pg.setDefaultTimeout(30_000);
  pg.on('pageerror', e => fails.push(`${size}: ${e.message}`));
  await pg.goto(url, { waitUntil: 'load' });
  // Not a <style> tag: the live site's policy refuses those (PLAN 11).
  await pg.evaluate(css => { const s = new CSSStyleSheet(); s.replaceSync(css); document.adoptedStyleSheets = [...document.adoptedStyleSheets, s]; }, '.bg-psychedelic{display:none!important}*{backdrop-filter:none!important;mix-blend-mode:normal!important}body::after{display:none!important}');
  const tap = pg.getByText('Tap to play'); await tap.waitFor(); await tap.click({ force: true });
  await pg.waitForTimeout(800);
  const cdp = await ctx.newCDPSession(pg);
  await cdp.send('Performance.enable');

  // Open and closed by title, so each scene has only its own panels on screen.
  const close = async () => {
    await pg.evaluate(() => document.querySelectorAll('header button[title$="Settings"][aria-expanded="true"]').forEach(b => b.click()));
    await pg.waitForFunction(() => !document.querySelector('.menu-panel'), null, { polling: 100 });
  };
  const panel = async (title, has) => {
    await close();
    await click(pg, `button[title="${title}"]`);
    await pg.waitForFunction(has, null, { polling: 100 }); await pg.waitForTimeout(500);
  };
  // What `see` reads from the page must take at least `least` different values.
  const scene = async (name, see, least) => {
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: slower });
    await pg.waitForTimeout(500);
    const work = async () => { const m = Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(x => [x.name, x.value])); return { t: m.Timestamp, ms: 1000 * (m.ScriptDuration + m.LayoutDuration + m.RecalcStyleDuration) }; };
    await pg.evaluate(() => { const n = window.__n; Object.assign(n, { app: 0, parts: 0, commits: 0, frames: [] }); });
    const w0 = await work();
    const seen = await pg.evaluate(`(${(read, ms) => new Promise((done, failed) => {
      const all = new Set(), end = performance.now() + ms;
      const id = setInterval(() => { let v; try { v = read(); } catch (e) { clearInterval(id); failed(e); } if (v != null) all.add(String(v)); if (performance.now() > end) { clearInterval(id); done([...all]); } }, 50);
    })})(${see ?? (() => null)}, ${SECONDS * 1000})`);
    const w1 = await work(), n = await pg.evaluate(() => window.__n), s = w1.t - w0.t;
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
    const f = n.frames.sort((x, y) => x - y), at = q => f[Math.floor(f.length * q)] ?? NaN;
    const r = { size, scene: name, 'app/s': +(n.app / s).toFixed(1), 'parts/s': Math.round(n.parts / s), 'busy ms/s': Math.round((w1.ms - w0.ms) / s), 'frame ms': +at(0.5).toFixed(1), 'p95 ms': +at(0.95).toFixed(1), moved: seen.length };
    rows.push(r);
    if (r['app/s'] > MAX_APP) fails.push(`${size}, ${name}: the whole app renders ${r['app/s']} times a second`);
    if (seen.length < least) fails.push(`${size}, ${name}: what should move took ${seen.length} value(s), not ${least}`);
    return seen;
  };

  await scene('scanner only', null, 0);

  await panel('Sequencer Settings', () => !!document.querySelector('.seq-grid'));
  await click(pg, 'button', 'Dreamy Arp'); await pg.waitForTimeout(500);
  // Lit steps, "row:step" each. The selected step has a ring of its own, so it isn't read.
  const lit = () => [...document.querySelectorAll('.seq-grid')].flatMap((g, r) => [...g.children].map((e, i) => (/ring-white\/40/.test(e.className) ? `${r}:${i}` : ''))).filter(Boolean).join();
  const steps = await scene('sequencer', lit, 8);
  for (const s of steps.filter(Boolean)) {
    const cols = s.split(',').map(x => x.split(':')[1]);
    if (cols.length !== 4 || new Set(cols).size !== 1) fails.push(`${size}: lit steps ${s} are not one column of four`);
  }

  const openAuto = async () => {
    const auto = () => [...document.querySelectorAll('button')].find(b => b.textContent.trim() === 'Auto' && b.previousElementSibling?.textContent.trim() === 'Preset');
    await panel('Visual Settings', auto);
    await (await pg.evaluateHandle(auto)).evaluate(b => b.click());
    await pg.getByText('Sampled Colors').waitFor({ state: 'attached' }); await pg.waitForTimeout(500);
  };
  await openAuto();
  const colours = () => { const l = [...document.querySelectorAll('label')].find(e => e.textContent === 'Sampled Colors'); return [...l.closest('section').querySelectorAll('.flex-1')].map(e => e.style.backgroundColor).join(); };
  await scene('auto palette + sequencer', colours, 3);

  await panel('Optical Settings', () => [...document.querySelectorAll('select')].some(s => s.options[0]?.textContent.startsWith('Select a Patch')));
  await pg.evaluate(() => {
    const s = [...document.querySelectorAll('select')].find(x => x.options[0]?.textContent.startsWith('Select a Patch'));
    const o = [...s.options].find(o => /rack/i.test(o.parentElement.label ?? ''));
    if (!o) throw new Error('no Rack patch in the menu');
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(s, o.value);
    s.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await pg.waitForTimeout(500);
  await panel('Sequencer Settings', () => !!document.querySelector('.seq-grid'));
  await click(pg, 'button', 'Dreamy Arp'); // a patch switches the sequencer off
  await openAuto();
  await scene('Rack + palette + sequencer', colours, 3);

  await click(pg, 'button[title="Toggle Sequencer"]'); // the video on its own
  await panel('Optical Settings', () => !!document.querySelector('input[type="file"][accept*="video"]'));
  await pg.locator('input[type="file"][accept*="video"]').first().setInputFiles(CLIP);
  await pg.getByText('Video Loop Range').waitFor({ state: 'attached' });
  await close();
  await pg.waitForTimeout(800);
  await scene('video', () => document.querySelector('.loop-handle').parentElement.querySelector('.w-0\\.5').style.left, 4);
  if (size === 'desktop') {
    await click(pg, 'button[title="Start Recording"]');
    await pg.waitForSelector('button[title="Stop Recording"]', { state: 'attached' });
    await scene('recording', () => document.querySelector('button[title="Stop Recording"]').parentElement.querySelector('.tabular-nums')?.textContent, 3);
  }
  await ctx.close();
}
await b.close(); srv.close();
console.table(rows);
if (fails.length && !measureOnly) { console.error('FAIL\n- ' + fails.join('\n- ')); process.exit(1); }
if (fails.length) console.log('Would fail:\n- ' + fails.join('\n- '));
else console.log('OK');
