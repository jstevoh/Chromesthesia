// In-app check for PLAN 24 (roadmap 1.26), the first visit. Serves a built dist/ to a fresh
// headless Chromium, on a 1440 px desktop and a 390 px phone, and does what a newcomer does:
//   start  - is there a "Tap to play" on the picture, inside the screen, 44 px or taller
//   tap    - one tap in the middle of the picture: how soon there is sound, and how loud
//   hints  - three of them, between header and footer, uncut, 44 px targets on the phone
//   move   - with the hints closed, a tap on the picture moves the scan points to it
//   own    - a file picked from the hint replaces the picture and keeps playing
//   again  - the next visit on the same device has no first-run screen
// The same script runs on a build of main for the "before" numbers.
// With --webkit the same runs in WebKit, Safari's engine (check:safari-first-run, PLAN 35).
// It draws there without a graphics card, a few frames a second, and notes start on frames: so
// the desktop is a small window, and the tap has 20 s to be heard instead of 1.5 s.
//   node scripts/first-run-check.mjs [distDir] [--webkit] [--json out.json] [--shots dir]
import { createRequire } from 'node:module';
const playwright = createRequire(import.meta.url)('playwright');
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2), webkit = args.includes('--webkit');
const opt = (k) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : null; };
const jsonOut = opt('--json'), shots = opt('--shots');
const dir = path.resolve(args.find((a, i) => !a.startsWith('--') && !['--json', '--shots'].includes(args[i - 1])) || 'dist');
const types = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.svg': 'image/svg+xml', '.png': 'image/png' };
const srv = http.createServer((q, s) => {
  let p = path.join(dir, decodeURIComponent(q.url.split('?')[0]));
  if (!fs.existsSync(p) || fs.statSync(p).isDirectory()) { if (path.extname(p)) { s.writeHead(404); return s.end(); } p = path.join(dir, 'index.html'); }
  s.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' });
  fs.createReadStream(p).pipe(s);
}).listen(0);
const url = `http://localhost:${srv.address().port}/`;

// Page hook: taps whatever reaches the speakers. Keeps the peak, the mean square, and when
// the first sound came after the last trusted press.
const hook = () => {
  const arc = CanvasRenderingContext2D.prototype.arc;
  CanvasRenderingContext2D.prototype.arc = function (x, y, ...rest) { if (window.__arcs && this.canvas.className.includes('mix-blend-screen')) { const at = this.getTransform().transformPoint({ x, y }); window.__arcs.push([at.x / this.canvas.width, at.y / this.canvas.height]); }; return arc.call(this, x, y, ...rest); };
  const m = window.__meter = { peak: 0, ss: 0, n: 0, first: null, pressed: null, reset() { this.peak = 0; this.ss = 0; this.n = 0; } };
  addEventListener('pointerdown', (e) => { if (e.isTrusted && m.pressed === null) m.pressed = performance.now(); }, { capture: true });
  const taps = new WeakMap(), conn = AudioNode.prototype.connect;
  const tapFor = (ctx) => {
    let t = taps.get(ctx); if (t) return t;
    window.__ctx = ctx;
    t = ctx.createScriptProcessor(1024, 2, 2);
    t.onaudioprocess = (e) => {
      for (let c = 0; c < 2; c++) { const x = e.inputBuffer.getChannelData(c); for (let i = 0; i < x.length; i++) { const a = Math.abs(x[i]); if (a > m.peak) m.peak = a; m.ss += x[i] * x[i]; if (a > 0.01 && m.first === null) m.first = performance.now(); } m.n += x.length; }
    };
    const mute = ctx.createGain(); mute.gain.value = 0; conn.call(t, mute); conn.call(mute, ctx.destination);
    taps.set(ctx, t); return t;
  };
  AudioNode.prototype.connect = function (dst, ...rest) {
    const r = conn.call(this, dst, ...rest);
    if (dst instanceof AudioDestinationNode && !(this instanceof GainNode && this.gain.value === 0)) conn.call(this, tapFor(dst.context));
    return r;
  };
};
const listen = async (pg, ms = 2500) => {
  await pg.evaluate(() => window.__meter.reset()); await pg.waitForTimeout(ms);
  return pg.evaluate(() => { const m = window.__meter; return {
    state: window.__ctx?.state ?? 'none', peak: m.peak, rmsDb: m.n ? 10 * Math.log10(m.ss / m.n + 1e-20) : -200,
    msToSound: m.first !== null && m.pressed !== null ? Math.round(m.first - m.pressed) : null }; });
};
const boxes = (pg, sel) => pg.evaluate((sel) => [...document.querySelectorAll(sel)].map(e => { const b = e.getBoundingClientRect(); return { text: e.textContent.trim(), left: b.left, right: b.right, top: b.top, bottom: b.bottom, height: b.height, cut: e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 1 }; }), sel);
// Where the scan points are, as fractions of the picture: the mean of the last circles drawn
// on the points' canvas (three a point). Its pixels won't do, they hold a long trail.
const pointsAt = (pg) => pg.evaluate(async () => {
  // 1.2 s of frames, or on a machine that draws very slowly the first whole frame after that.
  window.__arcs = []; for (let t = 0; t < 1200 || (window.__arcs.length < 48 && t < 20000); t += 200) await new Promise(r => setTimeout(r, 200));
  const a = window.__arcs.slice(-48), mean = (k) => a.reduce((s, p) => s + p[k], 0) / a.length;
  return a.length ? { x: mean(0), y: mean(1) } : null;
});

const b = webkit ? await playwright.webkit.launch() : await playwright.chromium.launch({ args: ['--autoplay-policy=user-gesture-required'] });
const SOON_MS = webkit ? 20_000 : 1500;
const screens = { desktop: { viewport: webkit ? { width: 1024, height: 640 } : { width: 1440, height: 900 } }, phone: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } };
const out = {}, fails = [];
for (const [name, o] of Object.entries(screens)) {
  const ctx = await b.newContext({ ...o, deviceScaleFactor: shots ? 2 : 1 }); await ctx.addInitScript(hook);
  const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  const { width: W, height: H } = o.viewport, touch = name === 'phone';
  const at = (x, y) => touch ? pg.touchscreen.tap(x, y) : pg.mouse.click(x, y);
  const shot = async (n) => { if (shots) await pg.screenshot({ path: path.join(shots, `${name}-${n}.png`) }); };
  const fail = (s) => fails.push(`${name}: ${s}`);
  const r = out[name] = {};
  await pg.goto(url); await pg.waitForTimeout(2500); await shot('1-start');

  r.start = await pg.evaluate(() => { const e = document.querySelector('[data-testid="tap-to-play"]'); const t = e?.querySelector('svg')?.parentElement; if (!t) return null; const b = t.getBoundingClientRect(); return { text: t.textContent.trim(), left: b.left, right: b.right, top: b.top, bottom: b.bottom, height: b.height }; });
  if (!r.start) fail('no "Tap to play" on the picture');
  else if (r.start.left < 0 || r.start.right > W || r.start.top < 0 || r.start.bottom > H || r.start.height < 44) fail(`"Tap to play" does not fit: ${JSON.stringify(r.start)}`);
  r.picture = await pg.evaluate(() => { const i = document.querySelector('img[alt="Background"]'); return i ? { w: i.naturalWidth, h: i.naturalHeight } : null; });
  const shown = r.picture ? Math.min(r.picture.w / r.picture.h, W / H) / Math.max(r.picture.w / r.picture.h, W / H) : 0;
  r.pictureShown = shown;
  if (shown < 0.98) fail(`${Math.round((1 - shown) * 100)}% of the scanned picture is cropped off the screen`);

  // The header and footer are above and below; the middle of the picture is what is left.
  const bars = await pg.evaluate(() => ({ top: document.querySelector('header').getBoundingClientRect().bottom, bottom: document.querySelector('footer').getBoundingClientRect().top }));
  const midY = (bars.top + bars.bottom) / 2;
  await at(W / 2, midY);
  if (webkit) await pg.waitForFunction(() => window.__meter.first !== null, null, { timeout: SOON_MS }).catch(() => {}); // reported below
  r.tap = await listen(pg, 4000); await shot('2-hints');
  if (r.tap.state !== 'running' || r.tap.rmsDb < -40) fail(`one tap on the picture: context ${r.tap.state}, ${r.tap.rmsDb.toFixed(1)} dB`);
  else if (r.tap.msToSound === null || r.tap.msToSound > SOON_MS) fail(`first sound ${r.tap.msToSound} ms after the tap`);
  if (r.tap.peak > 1) fail(`peak ${r.tap.peak.toFixed(2)}`);

  const card = (await boxes(pg, '[data-testid="first-hints"]'))[0];
  r.hints = await boxes(pg, '[data-testid="first-hints"] :is(p, label, button:not([aria-label], [aria-haspopup]))');
  const noSound = await boxes(pg, '[data-testid="first-hints"] button[aria-haspopup]'); // not a hint: the way to the sound card (1.62)
  if (noSound.length !== 1) fail(`${noSound.length} "No sound?" buttons in the hints`);
  const close = (await boxes(pg, '[data-testid="first-hints"] button[aria-label]'))[0];
  if (r.hints.length !== 3) fail(`${r.hints.length} hints`);
  if (card && (card.left < 0 || card.right > W || card.top < bars.top || card.bottom > bars.bottom + 3)) fail(`hints ${card.top | 0}..${card.bottom | 0} between header ${bars.top | 0} and footer ${bars.bottom | 0}`);
  for (const h of [...r.hints, ...noSound, ...(close ? [close] : [])]) if (h.cut || (touch && h.height < 43.9)) fail(`hint "${h.text}" ${h.cut ? 'is cut off' : h.height + ' px tall'}`);

  // Own file, from the hint.
  if (r.hints.length) {
    await pg.setInputFiles('[data-testid="first-hints"] input[type=file]', { name: 'mine.png', mimeType: 'image/png', buffer: fs.readFileSync(path.join(path.dirname(new URL(import.meta.url).pathname), '../public/icon-512.png')) });
    await pg.waitForTimeout(1500); r.own = await listen(pg);
    r.own.picture = await pg.evaluate(() => document.querySelector('img[alt="Background"]')?.naturalWidth);
    r.own.hintsLeft = (await boxes(pg, '[data-testid="first-hints"]')).length;
    if (r.own.picture !== 512 || r.own.rmsDb < -40 || r.own.hintsLeft) fail(`own picture: ${JSON.stringify(r.own)}`);
  }

  // Next visit.
  // WebKit reports whatever the page being left was still loading as an error of the page.
  const known = errs.length; await pg.reload();
  if (webkit) errs.push(...errs.splice(known).filter(e => !/due to access control checks\.$/.test(e)));
  await pg.waitForTimeout(2000);
  r.again = (await boxes(pg, '[data-testid="tap-to-play"], [data-testid="first-hints"]')).length;
  if (r.again) fail('the first-run screen is back on the next visit');

  // Tapping the picture, on a fresh device with the hints closed.
  const ctx2 = await b.newContext(o); await ctx2.addInitScript(hook); const p2 = await ctx2.newPage(); p2.on('pageerror', e => errs.push(e.message));
  const at2 = (x, y) => touch ? p2.touchscreen.tap(x, y) : p2.mouse.click(x, y);
  await p2.goto(url); await p2.waitForTimeout(1500); await at2(W / 2, midY); await p2.waitForTimeout(1000);
  await p2.evaluate(() => (document.querySelector('[data-testid="first-hints"] button[aria-label]') ?? document.querySelector('button[title="Play"]'))?.click());
  await p2.waitForTimeout(1000);
  const from = await pointsAt(p2); const to = { x: W * 0.25, y: bars.top + (bars.bottom - bars.top) * 0.25 };
  await at2(to.x, to.y); await p2.waitForTimeout(800);
  r.move = { from, tapped: { x: to.x / W, y: to.y / H }, to: await pointsAt(p2) };
  if (!from || !r.move.to) fail('no scan points drawn');
  else if (from.x - r.move.to.x < 0.1) fail(`a tap a quarter across the picture moved the points from ${from.x.toFixed(2)} to ${r.move.to.x.toFixed(2)}`);
  if (shots) await p2.screenshot({ path: path.join(shots, `${name}-3-moved.png`) });
  if (errs.length) fail(`page errors: ${errs.slice(0, 3).join(' | ')}`);
  await ctx.close(); await ctx2.close();
}
await b.close(); srv.close();
if (jsonOut) fs.writeFileSync(jsonOut, JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, (k, v) => typeof v === 'number' ? Math.round(v * 1000) / 1000 : v, 1));
if (fails.length) { console.error('FAIL\n' + fails.join('\n')); process.exit(1); }
console.log('PASS');
