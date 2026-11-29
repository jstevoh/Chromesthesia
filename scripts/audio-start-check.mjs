// In-app check for PLAN 8 (roadmap 1.02): starting and resuming the audio. Serves a built
// dist/ in headless Chromium with the real autoplay policy (a context starts only from a
// user gesture), taps what the app sends to the speakers, and plays:
//   space    - load a picture, then press Space before any click
//   resume   - Play, then an iOS-style interruption (the context goes 'interrupted'), then
//              the player presses Stop and Play again
//   anytap   - the same interruption, then one tap on the picture
//   shown    - whether the interruption is shown on screen, on a 1440 px desktop and a
//              390 px phone (inside the screen, 44 px tall on the phone)
// Each reports the context's state, the peak and RMS heard, and the resume() calls. The
// same script runs on a build of main for the "before" numbers.
//   node scripts/audio-start-check.mjs [distDir] [--json out.json] [--shots dir]
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const opt = (k) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : null; };
const jsonOut = opt('--json'), shots = opt('--shots');
const dir = path.resolve(args.find((a, i) => !a.startsWith('--') && !['--json', '--shots'].includes(args[i - 1])) || 'dist');
const types = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json' };
const srv = http.createServer((q, s) => {
  let p = path.join(dir, decodeURIComponent(q.url.split('?')[0]));
  if (!fs.existsSync(p) || fs.statSync(p).isDirectory()) { if (path.extname(p)) { s.writeHead(404); return s.end(); } p = path.join(dir, 'index.html'); }
  s.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' });
  fs.createReadStream(p).pipe(s);
}).listen(0);
const url = `http://localhost:${srv.address().port}/`;

// Page hook: keeps every AudioContext, taps whatever reaches a destination (peak and mean
// square), counts resume() calls, and can fake Safari's 'interrupted' state: the context
// is really suspended, reports 'interrupted', and fires statechange, as iOS does after a
// call or a lock. resume() clears it, as on iOS.
const hook = () => {
  window.__ctxs = []; window.__resumes = 0;
  window.__meter = { reset() { this.peak = 0; this.ss = 0; this.n = 0; }, peak: 0, ss: 0, n: 0 };
  const Orig = window.AudioContext;
  // Headless Chromium ignores --autoplay-policy, so the hook plays the browsers' rule
  // itself: a context made outside a user gesture starts suspended, and resume() outside
  // one is refused (as Safari does, with NotAllowedError).
  // A gesture is a trusted input event in the last second (Safari's window; Chrome's
  // is five). navigator.userActivation can't be used: Playwright's evaluate() grants one.
  let last = -1e9;
  for (const e of ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'click', 'touchstart', 'touchend', 'keydown', 'keyup']) addEventListener(e, (ev) => { if (ev.isTrusted) last = performance.now(); }, { capture: true });
  const gesture = () => performance.now() - last < 1000;
  window.AudioContext = class extends Orig { constructor(...a) { super(...a); window.__ctxs.push(this); window.__made = (window.__made || []).concat([{ gesture: gesture(), at: performance.now() | 0, stack: new Error().stack.split('\n').slice(2, 4).join(' / ') }]); if (!gesture()) { this.__fake = 'suspended'; Orig.prototype.suspend.call(this); } } };
  window.webkitAudioContext = window.AudioContext;
  const stateGet = Object.getOwnPropertyDescriptor(BaseAudioContext.prototype, 'state').get;
  Object.defineProperty(BaseAudioContext.prototype, 'state', { configurable: true, get() { return this.__fake || stateGet.call(this); } });
  const resume = Orig.prototype.resume;
  Orig.prototype.resume = function () {
    window.__resumes++;
    if (!gesture()) { window.__refused = (window.__refused || 0) + 1; return Promise.reject(new DOMException('no user gesture', 'NotAllowedError')); }
    const was = this.__fake; this.__fake = undefined;
    const r = resume.call(this); if (was) this.dispatchEvent(new Event('statechange')); return r;
  };
  window.__interrupt = async () => {
    const c = window.__ctxs[0]; if (!c) return false;
    await Orig.prototype.suspend.call(c); c.__fake = 'interrupted'; c.dispatchEvent(new Event('statechange')); return true;
  };
  const taps = new WeakMap(); const conn = AudioNode.prototype.connect;
  const tapFor = (ctx) => {
    let t = taps.get(ctx); if (t) return t;
    t = ctx.createScriptProcessor(4096, 2, 2);
    t.onaudioprocess = (e) => { const m = window.__meter; for (let c = 0; c < e.inputBuffer.numberOfChannels; c++) { const x = e.inputBuffer.getChannelData(c); for (let i = 0; i < x.length; i++) { const a = Math.abs(x[i]); if (a > m.peak) m.peak = a; m.ss += x[i] * x[i]; } m.n += x.length; } };
    const mute = ctx.createGain(); mute.gain.value = 0; conn.call(t, mute); conn.call(mute, ctx.destination);
    taps.set(ctx, t); return t;
  };
  AudioNode.prototype.connect = function (dst, ...rest) {
    const r = conn.call(this, dst, ...rest);
    if (dst instanceof AudioDestinationNode && !(this instanceof GainNode && this.gain.value === 0)) conn.call(this, tapFor(dst.context));
    return r;
  };
};

const testCard = async (pg) => pg.evaluate(() => {
  const c = document.createElement('canvas'); c.width = 320; c.height = 180; const x = c.getContext('2d');
  for (let i = 0; i < 320; i++) { x.fillStyle = `hsl(${i * 360 / 320}, 80%, ${30 + 30 * Math.sin(i / 30) ** 2}%)`; x.fillRect(i, 0, 1, 180); }
  x.fillStyle = '#fff'; for (const [a, b] of [[40, 40], [250, 60], [160, 130]]) { x.beginPath(); x.arc(a, b, 12, 0, 7); x.fill(); }
  return c.toDataURL('image/png').split(',')[1];
});

const listen = async (pg, ms = 1500) => {
  await pg.evaluate(() => window.__meter.reset());
  await pg.waitForTimeout(ms);
  return pg.evaluate(() => {
    const m = window.__meter, c = window.__ctxs[0];
    return { state: c ? c.state : 'none', contexts: window.__ctxs.length, made: window.__made, resumes: window.__resumes, refused: window.__refused || 0, peak: m.peak, rmsDb: m.n ? 10 * Math.log10(m.ss / m.n + 1e-20) : null,
      playButton: document.querySelector('button[title="Play"]') ? 'Play' : document.querySelector('button[title="Stop"]') ? 'Stop' : null };
  });
};
const heard = (r) => r.state === 'running' && r.peak > 1e-3;

const b = await chromium.launch({ args: ['--autoplay-policy=user-gesture-required'] });
const errs = [];
async function open(o = { viewport: { width: 1440, height: 900 } }) {
  const ctx = await b.newContext({ ...o, deviceScaleFactor: shots ? 2 : 1 });
  await ctx.addInitScript(hook);
  const pg = await ctx.newPage(); pg.on('pageerror', e => errs.push(e.message));
  await pg.goto(url, { waitUntil: 'networkidle' }); await pg.waitForTimeout(1000);
  // Load the picture without a gesture, as when the player takes longer than the
  // browser's few seconds of activation to pick a file (Playwright's setInputFiles
  // grants one, so the file is set from the page).
  const tab = await pg.evaluate(() => { const t = [...document.querySelectorAll('header button')].find(e => e.textContent.trim().toLowerCase() === 'optical'); t?.click(); return !!t; });
  await pg.waitForTimeout(600);
  await pg.evaluate((b64) => {
    const bytes = Uint8Array.from(atob(b64), ch => ch.charCodeAt(0));
    const dt = new DataTransfer(); dt.items.add(new File([bytes], 'card.png', { type: 'image/png' }));
    const inp = document.querySelector('#image-input-settings'); inp.files = dt.files;
    inp.dispatchEvent(new Event('change', { bubbles: true }));
  }, await testCard(pg));
  await pg.waitForTimeout(900);
  if (tab) await pg.evaluate(() => [...document.querySelectorAll('header button')].find(e => e.textContent.trim().toLowerCase() === 'optical')?.click());
  await pg.evaluate(() => document.activeElement?.blur());
  await pg.waitForTimeout(400);
  return { ctx, pg };
}
// A real (trusted) click at the button's centre; the header buttons animate, so
// Playwright's wait for a stable element never ends.
const press = async (pg, sel, touch = false) => {
  const b = await pg.locator(sel).first().boundingBox();
  if (touch) await pg.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2);
  else await pg.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
};
const play = (pg) => press(pg, 'button[title="Play"]');
const stop = (pg) => press(pg, 'button[title="Stop"]');
const out = {};

// space: Space before any click.
{
  const { ctx, pg } = await open();
  out.space = { before: await listen(pg, 300) };
  await pg.keyboard.press('Space'); await pg.waitForTimeout(1200);
  out.space.after = await listen(pg);
  await ctx.close();
}

// resume: Play, an interruption, then Stop and Play.
{
  const { ctx, pg } = await open();
  await play(pg); await pg.waitForTimeout(1200);
  out.resume = { playing: await listen(pg) };
  await pg.evaluate(() => window.__interrupt()); await pg.waitForTimeout(300);
  out.resume.interrupted = await listen(pg, 800);
  await stop(pg); await pg.waitForTimeout(500); await play(pg); await pg.waitForTimeout(1500);
  out.resume.stopPlay = await listen(pg);
  await ctx.close();
}

// anytap: the interruption, then one tap on the picture.
{
  const { ctx, pg } = await open();
  await play(pg); await pg.waitForTimeout(1200);
  await pg.evaluate(() => window.__interrupt()); await pg.waitForTimeout(300);
  const canvas = pg.locator('canvas').first();
  const box = await canvas.boundingBox();
  await pg.mouse.click(box.x + box.width / 2, box.y + box.height / 2); await pg.waitForTimeout(1500);
  out.anytap = await listen(pg);
  await ctx.close();
}

// shown: is the interruption on screen, desktop and phone.
out.shown = {};
for (const [name, o] of [['desktop', { viewport: { width: 1440, height: 900 } }], ['phone', { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }]]) {
  const { ctx, pg } = await open(o);
  await press(pg, 'button[title="Play"]', name === 'phone');
  await pg.waitForTimeout(1000);
  await pg.evaluate(() => window.__interrupt()); await pg.waitForTimeout(600);
  const el = pg.locator('[data-testid="audio-state"]');
  const r = (await el.count()) ? await el.first().evaluate(e => { const b = e.getBoundingClientRect(); return { text: e.textContent.trim(), left: Math.round(b.left), right: Math.round(b.right), top: Math.round(b.top), bottom: Math.round(b.bottom), height: Math.round(b.height), screenW: innerWidth, screenH: innerHeight, visible: b.width > 0 && getComputedStyle(e).visibility !== 'hidden' }; }) : null;
  if (shots) await pg.screenshot({ path: path.join(shots, `${name}-interrupted.png`) });
  out.shown[name] = { ...r };
  if (r) {
    // Tapping the notice itself resumes.
    await press(pg, '[data-testid="audio-state"]', name === 'phone');
    await pg.waitForTimeout(1500);
    out.shown[name].afterTap = await listen(pg);
    out.shown[name].noticeAfterTap = await el.count() ? await el.first().isVisible() : false;
    if (shots) await pg.screenshot({ path: path.join(shots, `${name}-resumed.png`) });
  }
  await ctx.close();
}
out.pageErrors = errs;
await b.close(); srv.close();

if (jsonOut) fs.writeFileSync(jsonOut, JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, (k, v) => typeof v === 'number' ? Math.round(v * 10000) / 10000 : v, 2));

const fails = [];
if (!heard(out.space.after)) fails.push(`space: Space before any click left the context ${out.space.after.state}, peak ${out.space.after.peak.toFixed(4)}, button says ${out.space.after.playButton}`);
if (!heard(out.resume.playing)) fails.push('resume: Play did not sound before the interruption');
if (heard(out.resume.interrupted)) fails.push('resume: the fake interruption did not stop the sound (the check is broken)');
if (!heard(out.resume.stopPlay)) fails.push(`resume: after an interruption, Stop and Play left the context ${out.resume.stopPlay.state}, peak ${out.resume.stopPlay.peak.toFixed(4)}`);
if (!heard(out.anytap)) fails.push(`anytap: a tap after an interruption left the context ${out.anytap.state}`);
for (const [n, r] of Object.entries(out.shown)) {
  if (!r.visible) { fails.push(`${n}: the interruption is not shown`); continue; }
  if (r.left < 0 || r.right > r.screenW || r.top < 0 || r.bottom > r.screenH) fails.push(`${n}: notice ${r.left}..${r.right} x ${r.top}..${r.bottom} on a ${r.screenW} x ${r.screenH} screen`);
  if (n === 'phone' && r.height < 44) fails.push(`phone: notice ${r.height} px tall`);
  if (!heard(r.afterTap)) fails.push(`${n}: tapping the notice left the context ${r.afterTap.state}`);
  if (r.noticeAfterTap) fails.push(`${n}: the notice stays after the sound is back`);
}
if (errs.length) fails.push(`page errors: ${errs.slice(0, 3).join(' | ')}`);
if (fails.length) { console.error('FAIL\n' + fails.join('\n')); process.exit(1); }
console.log('PASS');
