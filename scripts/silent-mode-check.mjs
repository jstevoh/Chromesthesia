// In-app check for roadmap 1.62: an iPhone in silent mode, and the "No sound?" card.
// Chromium has no silent mode, so the page hook plays WebKit's rule: with silent mode on,
// Web Audio reaches the ear only while navigator.audioSession.type is 'playback', and a
// capture may be refused with InvalidStateError while it is.
//   silent  - silent mode on, one tap on "Tap to play": what is heard at the ear
//   camera  - the camera still opens, and the session is 'playback' again afterwards
//   card    - on a phone and a desktop: the cause it names when all is well, muted,
//             interrupted, stopped, and fed a broken (NaN) signal; that it fits the screen
//   node scripts/silent-mode-check.mjs [distDir] [--shots dir]
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const at = args.indexOf('--shots'), shots = at >= 0 ? args[at + 1] : null;
const dir = path.resolve(args[0] && !args[0].startsWith('--') ? args[0] : 'dist');
const types = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.svg': 'image/svg+xml', '.png': 'image/png' };
const srv = http.createServer((q, s) => {
  let p = path.join(dir, decodeURIComponent(q.url.split('?')[0]));
  if (!fs.existsSync(p) || fs.statSync(p).isDirectory()) { if (path.extname(p)) { s.writeHead(404); return s.end(); } p = path.join(dir, 'index.html'); }
  s.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' });
  fs.createReadStream(p).pipe(s);
}).listen(0);
const url = `http://localhost:${srv.address().port}/`;

const hook = () => {
  const session = { type: 'auto' };
  Object.defineProperty(navigator, 'audioSession', { configurable: true, value: session });
  const ear = window.__ear = { app: 0, ear: 0, reset() { this.app = 0; this.ear = 0; } };
  const conn = AudioNode.prototype.connect, taps = new WeakMap();
  const tapFor = (ctx) => {
    if (taps.has(ctx)) return taps.get(ctx);
    window.__ctx = ctx;
    const t = ctx.createScriptProcessor(1024, 2, 2);
    t.onaudioprocess = (e) => { for (let c = 0; c < 2; c++) for (const x of e.inputBuffer.getChannelData(c)) {
      const a = Math.abs(x); if (a > ear.app) ear.app = a;
      if (session.type === 'playback' && a > ear.ear) ear.ear = a;
    } };
    const mute = ctx.createGain(); mute.gain.value = 0; conn.call(t, mute); conn.call(mute, ctx.destination);
    taps.set(ctx, t); return t;
  };
  AudioNode.prototype.connect = function (dst, ...rest) {
    const r = conn.call(this, dst, ...rest);
    if (dst instanceof AudioDestinationNode && !(this instanceof GainNode && this.gain.value === 0)) conn.call(this, tapFor(dst.context));
    return r;
  };
  const stateGet = Object.getOwnPropertyDescriptor(BaseAudioContext.prototype, 'state').get;
  Object.defineProperty(BaseAudioContext.prototype, 'state', { configurable: true, get() { return this.__fake || stateGet.call(this); } });
  window.__broken = false;
  const wave = AnalyserNode.prototype.getFloatTimeDomainData;
  AnalyserNode.prototype.getFloatTimeDomainData = function (a) { wave.call(this, a); if (window.__broken) a[0] = NaN; };
  window.__camera = [];
  navigator.mediaDevices.getUserMedia = async () => {
    window.__camera.push(session.type);
    if (session.type === 'playback') throw new DOMException('AudioSession category is not compatible with capture', 'InvalidStateError');
    const c = document.createElement('canvas'); c.width = 320; c.height = 180;
    const g = c.getContext('2d'); let n = 0;
    setInterval(() => { g.fillStyle = `hsl(${n++ * 7},80%,50%)`; g.fillRect(0, 0, 320, 180); }, 50);
    return c.captureStream(20);
  };
};

const b = await chromium.launch();
const errs = [], fails = [], out = {};
const open = async (o) => {
  const ctx = await b.newContext({ ...o, deviceScaleFactor: shots ? 2 : 1 });
  await ctx.addInitScript(hook);
  const pg = await ctx.newPage(); pg.on('pageerror', e => errs.push(e.message));
  await pg.goto(url, { waitUntil: 'networkidle' });
  await pg.locator('[data-testid="tap-to-play"]').waitFor();
  return pg;
};
const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };
const DESKTOP = { viewport: { width: 1440, height: 900 } };
const click = (pg, sel) => pg.evaluate((s) => document.querySelector(s).click(), sel);
const start = async (pg) => {
  const { width, height } = pg.viewportSize();
  await pg.mouse.click(width / 2, height / 2);
  await pg.waitForTimeout(1500);
};

async function run(name, size) {
  const pg = await open(size);
  await start(pg);
  await pg.evaluate(() => window.__ear.reset()); await pg.waitForTimeout(2000);
  const heard = await pg.evaluate(() => ({ app: window.__ear.app, ear: window.__ear.ear, session: navigator.audioSession.type }));
  out[name] = { heard };
  if (!(heard.app > 1e-3)) fails.push(`${name}: the app makes no sound (peak ${heard.app}), so the check proves nothing`);
  if (!(heard.ear > 1e-3)) fails.push(`${name}: silent mode mutes the app: peak ${heard.app.toFixed(3)} made, ${heard.ear.toFixed(3)} heard, session '${heard.session}'`);

  const opener = pg.getByRole('button', { name: 'No sound?' }).first();
  if (!await opener.count()) { fails.push(`${name}: no "No sound?" button`); return pg.context().close(); }
  // Both ways in: the first visit's hints, then the footer once those are closed.
  const cause = async (want, change) => {
    await change?.();
    await pg.getByRole('button', { name: 'No sound?' }).first().click();
    const card = pg.locator('[data-testid="sound-check"]');
    // Long enough for the two seconds it holds a peak to pass.
    await pg.waitForTimeout(3000);
    const got = await card.evaluate(e => { const r = e.getBoundingClientRect(); return { cause: e.dataset.cause, text: e.innerText.replace(/\s+/g, ' '), inside: r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight, cut: e.scrollWidth > e.clientWidth + 1, small: [...e.querySelectorAll('button')].filter(x => x.getBoundingClientRect().height < 43.9).length }; });
    out[name][want] = got;
    if (got.cause !== want) fails.push(`${name}: the card says '${got.cause}', not '${want}'`);
    if (!got.inside || got.cut || got.small) fails.push(`${name}: the card on '${want}' is cut off or has small buttons: ${JSON.stringify(got)}`);
    if (shots) await pg.screenshot({ path: path.join(shots, `${name}-${want}.png`) });
    await pg.keyboard.press('Escape'); await card.waitFor({ state: 'detached' });
  };
  await cause('device');
  await click(pg, '[aria-label="Close the hints"]');
  await cause('muted', () => click(pg, 'button[aria-label="Mute"]'));
  await click(pg, 'button[aria-label="Mute"]');
  await cause('broken', () => pg.evaluate(() => { window.__broken = true; }));
  await pg.evaluate(() => { window.__broken = false; });
  // Safari's 'interrupted' outlives the tap that opens the card: resume() does nothing here.
  await cause('paused', () => pg.evaluate(() => { window.__ctx.resume = async () => {}; window.__ctx.__fake = 'interrupted'; }));
  await pg.evaluate(() => { delete window.__ctx.__fake; delete window.__ctx.resume; });
  await cause('stopped', () => click(pg, 'button[title="Stop"]'));
  await pg.context().close();
}

async function camera() {
  const pg = await open(DESKTOP);
  await start(pg);
  await pg.evaluate(() => [...document.querySelectorAll('header button')].find(e => e.textContent.trim().toLowerCase() === 'optical')?.click());
  await pg.waitForTimeout(800);
  await pg.evaluate(() => [...document.querySelectorAll('p')].find(p => p.textContent === 'Live Camera').click());
  await pg.waitForTimeout(1500);
  const r = out.camera = await pg.evaluate(() => ({ asked: window.__camera, session: navigator.audioSession.type, live: [...document.querySelectorAll('video')].some(v => v.srcObject?.active && v.videoWidth > 0) }));
  if (!r.live) fails.push(`camera: it did not open: ${JSON.stringify(r)}`);
  if (r.session !== 'playback') fails.push(`camera: the session is '${r.session}' afterwards, so silent mode mutes the app again`);
  await pg.context().close();
}

await Promise.all([run('phone', PHONE), run('desktop', DESKTOP), camera()]);
await b.close(); srv.close();
if (errs.length) fails.push(`page errors: ${errs.slice(0, 3).join(' | ')}`);
console.log(JSON.stringify(out, null, 1));
if (fails.length) { console.error('FAIL\n' + fails.join('\n')); process.exit(1); }
console.log('PASS');
