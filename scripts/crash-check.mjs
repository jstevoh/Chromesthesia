// In-app check for roadmap 1.24, what is left when the app crashes. Serves a built dist/ to
// headless Chromium, on a 1440 px desktop and a 390 px phone, plays, turns the camera on, then
// makes a real render throw (the Mixer's percentages) and opens the Mixer:
//   message - there is one, uncut and on screen, with 44 px buttons
//   quiet   - the sound has stopped, a tap does not bring it back, and the camera is off
//   log     - the crash is kept in this browser, and "Copy details" copies it
//   reload  - the message's button brings a working app back; the log is still there
//   errors  - errors outside a render are logged without taking the app down, and an endless
//             stream of them neither fills the log nor pushes the others out
//   fresh   - with a saved sound (roadmap 1.27), which may be what crashes the app each time,
//             "Start fresh" forgets it; without one there is no such button
//   blocked - with storage refused, the message still shows
// The same script runs on a build of main for the "before" numbers.
//   node scripts/crash-check.mjs [distDir] [--shots dir]
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const shotsAt = args.indexOf('--shots'), shots = shotsAt >= 0 ? args[shotsAt + 1] : null;
const dir = path.resolve(args.find((a, i) => !a.startsWith('--') && args[i - 1] !== '--shots') || 'dist');
const types = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.svg': 'image/svg+xml', '.png': 'image/png' };
const srv = http.createServer((q, s) => {
  let p = path.join(dir, decodeURIComponent(q.url.split('?')[0]));
  if (!fs.existsSync(p) || fs.statSync(p).isDirectory()) { if (path.extname(p)) { s.writeHead(404); return s.end(); } p = path.join(dir, 'index.html'); }
  s.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' });
  fs.createReadStream(p).pipe(s);
}).listen(0);
const url = `http://localhost:${srv.address().port}/`;
const KEY = 'chromesthesia.crashLog';

// Page hook: meters what reaches the speakers, keeps the camera's tracks, and once
// __break is set makes every percentage the app renders throw.
const hook = () => {
  const m = window.__meter = { ss: 0, n: 0 };
  const taps = new WeakSet(), conn = AudioNode.prototype.connect;
  AudioNode.prototype.connect = function (dst, ...rest) {
    const r = conn.call(this, dst, ...rest);
    if (dst instanceof AudioDestinationNode && !taps.has(this)) {
      taps.add(this); window.__ctx = dst.context;
      const t = dst.context.createScriptProcessor(1024, 2, 2), mute = dst.context.createGain();
      t.onaudioprocess = (e) => { for (let c = 0; c < 2; c++) { const x = e.inputBuffer.getChannelData(c); for (let i = 0; i < x.length; i++) m.ss += x[i] * x[i]; m.n += x.length; } };
      mute.gain.value = 0; conn.call(this, t); conn.call(t, mute); conn.call(mute, dst);
    }
    return r;
  };
  window.__tracks = [];
  const gum = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
  navigator.mediaDevices.getUserMedia = async (c) => { const s = await gum(c); window.__tracks.push(...s.getTracks()); return s; };
  const fixed = Number.prototype.toFixed;
  Number.prototype.toFixed = function (d) { if (window.__break && d === 0) throw new TypeError('crash-check broke this render'); return fixed.call(this, d); };
};
const rms = async (pg, ms = 1500) => {
  await pg.evaluate(() => { window.__meter.ss = 0; window.__meter.n = 0; });
  await pg.waitForTimeout(ms);
  return pg.evaluate(() => window.__meter.n ? 10 * Math.log10(window.__meter.ss / window.__meter.n + 1e-20) : -200);
};
const click = (pg, sel) => pg.evaluate((sel) => { const e = document.querySelector(sel); e?.click(); return !!e; }, sel);
const log = (pg) => pg.evaluate((k) => { try { return JSON.parse(localStorage.getItem(k)) ?? []; } catch { return []; } }, KEY);
const message = (pg) => pg.evaluate(() => {
  const e = document.querySelector('[data-testid="crash-screen"]');
  if (!e) return null;
  const buttons = [...e.querySelectorAll('button')].map(b => { const r = b.getBoundingClientRect(); return { text: b.textContent.trim(), h: r.height, cut: b.scrollWidth > b.clientWidth + 1, on: r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight }; });
  return { heading: e.querySelector('h1')?.textContent ?? '', buttons, sideways: document.documentElement.scrollWidth > innerWidth };
});
const appUp = (pg) => pg.evaluate(() => !!document.querySelector('header button[title="Play"], header button[title="Pause"], header button[title="Stop"]'));

const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
const screens = { desktop: { viewport: { width: 1440, height: 900 } }, phone: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } };
const fails = [], ok = (pass, what) => { if (!pass) fails.push(what); };
const open = async (o, init) => {
  const ctx = await b.newContext({ ...o, deviceScaleFactor: 2, permissions: ['camera', 'clipboard-read', 'clipboard-write'] });
  await ctx.addInitScript(hook); if (init) await ctx.addInitScript(init);
  const pg = await ctx.newPage();
  await pg.goto(url, { waitUntil: 'load' }); await pg.waitForTimeout(2000);
  return { ctx, pg };
};

// Each part has its own browser context, so they run side by side.
await Promise.all([
...Object.entries(screens).map(async ([name, o]) => {
  const { ctx, pg } = await open(o);
  const tap = (x, y) => o.hasTouch ? pg.touchscreen.tap(x, y) : pg.mouse.click(x, y);
  await click(pg, '[data-testid="tap-to-play"]'); await pg.waitForTimeout(1500);
  const playing = await rms(pg);
  ok(playing > -50, `${name}: silent before the crash (the check is broken)`);
  await click(pg, 'button[title="Optical Settings"]'); await pg.waitForTimeout(500);
  await pg.evaluate(() => [...document.querySelectorAll('p')].find(p => p.textContent === 'Live Camera')?.click());
  await pg.waitForTimeout(1500);
  const camera = () => pg.evaluate(() => window.__tracks.map(t => t.readyState).join() || 'never on');
  ok(await camera() === 'live', `${name}: the camera did not start (the check is broken): ${await camera()}`);

  await pg.evaluate(() => { window.__break = true; });
  ok(await pg.evaluate(() => { const e = [...document.querySelectorAll('button')].find(b => /mixer/i.test(b.title + b.textContent)); e?.click(); return !!e; }), `${name}: no Mixer button (the check is broken)`);
  await pg.waitForTimeout(1000);
  ok(!await appUp(pg), `${name}: opening the Mixer did not crash the app (the check is broken)`);
  if (shots) await pg.screenshot({ path: path.join(shots, `${name}.png`) });
  const msg = await message(pg);
  await tap(5, 5); await pg.waitForTimeout(300);
  const after = await rms(pg), cam = await camera(), kept = await log(pg);
  ok(msg, `${name}: a blank page after the crash`);
  ok(after < -80, `${name}: still sounding after the crash, ${after.toFixed(1)} dB`);
  ok(cam === 'ended', `${name}: the camera is still ${cam}`);
  ok(kept.length === 1 && kept[0].kind === 'render' && kept[0].message.includes('crash-check broke') && kept[0].where, `${name}: the crash is not in the log: ${JSON.stringify(kept).slice(0, 200)}`);
  let copied = false, back = false;
  if (msg) {
    ok(msg.heading && !msg.sideways, `${name}: no heading, or the page scrolls sideways`);
    // Three: the app has played, so its sound is saved and "Start fresh" is offered (1.27).
    ok(msg.buttons.length === 3 && msg.buttons.every(x => x.h >= 44 && x.on && !x.cut), `${name}: a button is small, cut or off screen: ${JSON.stringify(msg.buttons)}`);
    const press = async (text) => { const r = await pg.locator('[data-testid="crash-screen"] button', { hasText: text }).boundingBox(); await tap(r.x + r.width / 2, r.y + r.height / 2); };
    await press('Copy'); await pg.waitForTimeout(400);
    copied = (await pg.evaluate(() => navigator.clipboard.readText())).includes('crash-check broke this render');
    ok(copied, `${name}: "Copy details" did not copy the crash`);
    await press('Reload'); await pg.waitForTimeout(2500);
    back = await appUp(pg) && !await message(pg);
    ok(back, `${name}: the app is not back after Reload`);
    ok((await log(pg)).length === 1, `${name}: the log did not outlive the reload`);
  }
  console.log(`${name.padEnd(8)} message ${msg ? `"${msg.heading}"` : 'none, blank page'}; sound ${playing.toFixed(1)} -> ${after.toFixed(1)} dB; camera ${cam}; logged ${kept.length}; copied ${copied}; back after Reload ${back}`);
  await ctx.close();
}),

(async () => { // Errors outside a render.
  const { ctx, pg } = await open(screens.desktop);
  await pg.evaluate(async () => {
    setTimeout(() => { throw new RangeError('one-off'); });
    await new Promise(r => setTimeout(r, 50));
    Promise.reject(new Error('refused'));
    await new Promise(r => setTimeout(r, 50));
    for (let i = 0; i < 300; i++) setTimeout(() => { throw new Error('every frame'); });
    await new Promise(r => setTimeout(r, 500));
  });
  const kept = await log(pg), up = await appUp(pg);
  ok(up && !await message(pg), 'errors: an error outside a render took the app down');
  ok(kept.map(c => `${c.kind} ${c.message}`).join() === 'error Error: every frame,promise Error: refused,error RangeError: one-off', `errors: logged ${JSON.stringify(kept.map(c => [c.kind, c.message]))}`);
  await pg.evaluate(async () => { for (let i = 0; i < 20; i++) setTimeout(() => { throw new Error(i + 'x'.repeat(5000)); }); await new Promise(r => setTimeout(r, 500)); });
  const size = await pg.evaluate((k) => (localStorage.getItem(k) ?? '').length, KEY), n = (await log(pg)).length;
  ok(n === 5 && size < 20000, `errors: the log is ${n} crashes and ${size} characters`);
  console.log(`errors   ${kept.length} of 3 logged, app still up ${up}; after 20 more, ${n} kept in ${size} characters`);
  await ctx.close();
})(),

(async () => { // A saved sound.
  const { ctx, pg } = await open(screens.phone);
  const saved = () => pg.evaluate(() => ['chromesthesia.patch', 'chromesthesia.settings'].filter(k => localStorage.getItem(k) !== null).length);
  await pg.evaluate(() => { localStorage.setItem('chromesthesia.patch', '{}'); localStorage.setItem('chromesthesia.settings', '{}'); });
  await pg.evaluate(() => { window.__break = true; [...document.querySelectorAll('button')].find(b => /mixer/i.test(b.title + b.textContent)).click(); });
  await pg.waitForTimeout(800);
  const msg = await message(pg), before = await saved();
  if (shots) await pg.screenshot({ path: path.join(shots, 'fresh.png') });
  ok(msg?.buttons.length === 3 && msg.buttons.every(x => x.h >= 44 && x.on && !x.cut), `fresh: not three good buttons: ${JSON.stringify(msg?.buttons)}`);
  const loaded = pg.waitForEvent('load', { timeout: 5000 }).catch(() => {});
  await pg.evaluate(() => [...document.querySelectorAll('[data-testid="crash-screen"] button')].find(b => b.textContent === 'Start fresh')?.click());
  await loaded;
  // Counted as soon as the new page is there: the app may save its new sound a second later.
  const after = await pg.evaluate(() => localStorage.getItem('chromesthesia.patch') === '{}');
  await pg.waitForTimeout(2500);
  const back = await appUp(pg) && !await message(pg);
  ok(before === 2 && !after && back, `fresh: saved ${before} of 2 before, old sound still there ${after}, app back ${back}`);
  console.log(`fresh    ${msg?.buttons.length ?? 0} buttons; old sound still there ${after}; app back ${back}`);
  await ctx.close();
})(),

(async () => { // Storage refused, as in some private windows.
  const { ctx, pg } = await open(screens.phone, () => { Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('refused', 'SecurityError'); } }); });
  await pg.evaluate(() => { window.__break = true; [...document.querySelectorAll('button')].find(b => /mixer/i.test(b.title + b.textContent)).click(); });
  await pg.waitForTimeout(800);
  const msg = await message(pg);
  ok(msg, 'blocked: no message with storage refused');
  ok(msg?.buttons.length === 2, `blocked: nothing is saved, so two buttons, not ${msg?.buttons.length}`);
  console.log(`blocked  message ${msg ? 'shown' : 'none'}`);
  await ctx.close();
})(),
]);
await b.close(); srv.close();
if (fails.length) { console.error('FAIL\n' + fails.join('\n')); process.exit(1); }
console.log('PASS');
