// In-app check for PLAN 10 (roadmap 1.10): every video's sound goes through the master
// bus, uploads are object URLs, and the scan loop doesn't rebuild the image's address to
// key its cache. Serves a built dist/ in headless Chromium and, on a 1440 px desktop and
// by touch on a 390 px phone:
//   - uploads a video with a 1 kHz tone, then a picture, then a video with a 1.5 kHz tone
//     (the <video> element is a new one by then), and measures each tone in what the app
//     sends to the speakers, with the route toggle off and on, muted, and stopped;
//   - counts the nodes between the video and the speakers for each toggle position;
//   - reads how long the address held in the page is for each upload;
//   - counts the characters of image address read per second while a picture is scanned.
// The same script runs on a build of main for the "before" numbers.
//   node scripts/video-check.mjs [distDir] [--json out.json]
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const args = process.argv.slice(2);
const jsonAt = args.indexOf('--json'), jsonOut = jsonAt >= 0 ? args[jsonAt + 1] : null;
const dir = path.resolve(args.find((a, i) => !a.startsWith('--') && args[i - 1] !== '--json') || 'dist');
const types = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json' };
const srv = http.createServer((q, s) => {
  let p = path.join(dir, decodeURIComponent(q.url.split('?')[0]));
  if (!fs.existsSync(p) || fs.statSync(p).isDirectory()) { if (path.extname(p)) { s.writeHead(404); return s.end(); } p = path.join(dir, 'index.html'); }
  s.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' });
  fs.createReadStream(p).pipe(s);
}).listen(0);
const url = `http://localhost:${srv.address().port}/`;
const clip = (hz) => fileURLToPath(new URL(`./fixtures/tone-${hz}.webm`, import.meta.url));

// Page hook: keeps the audio graph, taps whatever reaches a destination, and counts the
// characters handed out by <img>.src. Math.random is seeded, so the first patch is fixed.
const hook = () => {
  let seed = 7919;
  Math.random = () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296;
  const A = AudioNode.prototype, conn = A.connect, disc = A.disconnect, outs = new Map(), taps = new Map();
  const tapFor = (ctx) => {
    if (!taps.has(ctx)) { const t = ctx.createAnalyser(); t.fftSize = 32768; t.smoothingTimeConstant = 0; taps.set(ctx, t); }
    return taps.get(ctx);
  };
  A.connect = function (dst, ...rest) {
    const r = conn.call(this, dst, ...rest);
    if (dst instanceof AudioNode) { if (!outs.has(this)) outs.set(this, new Set()); outs.get(this).add(dst); }
    if (dst instanceof AudioDestinationNode) conn.call(this, tapFor(dst.context));
    return r;
  };
  A.disconnect = function (...a) { if (a[0] instanceof AudioNode) outs.get(this)?.delete(a[0]); else outs.delete(this); return disc.apply(this, a); };
  const sources = new Map(), make = AudioContext.prototype.createMediaElementSource;
  AudioContext.prototype.createMediaElementSource = function (el) { const s = make.call(this, el); sources.set(el, s); return s; };
  // Nodes between the shown video and the speakers on the shortest way; null if the
  // element isn't in the graph (it then plays straight to the speakers by itself).
  window.__hops = () => {
    const src = sources.get(document.querySelector('video')); if (!src) return null;
    let edge = [src], n = 0; const seen = new Set(edge);
    while (edge.length) {
      const next = [];
      for (const a of edge) for (const b of outs.get(a) || []) { if (b instanceof AudioDestinationNode) return n; if (!seen.has(b)) { seen.add(b); next.push(b); } }
      edge = next; n++;
    }
    return null;
  };
  // Level of a sine at `hz` (Hann window, dBFS peak) and the block's own peak.
  window.__tone = (hz) => {
    const [ctx, t] = [...taps].at(-1) || []; if (!t) return { toneDb: -200, peak: 0 };
    const x = new Float32Array(t.fftSize); t.getFloatTimeDomainData(x);
    let re = 0, im = 0, peak = 0; const w = 2 * Math.PI * hz / ctx.sampleRate;
    for (let i = 0; i < x.length; i++) {
      const h = 1 - Math.cos(2 * Math.PI * i / x.length);
      re += x[i] * h * Math.cos(w * i); im += x[i] * h * Math.sin(w * i); peak = Math.max(peak, Math.abs(x[i]));
    }
    return { toneDb: 20 * Math.log10(2 * Math.hypot(re, im) / x.length + 1e-10), peak };
  };
  const d = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'src');
  window.__srcChars = 0;
  Object.defineProperty(HTMLImageElement.prototype, 'src', { ...d, get() { const s = d.get.call(this); window.__srcChars += s.length; return s; } });
};

const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
const errs = [], out = {};
// The two screens run side by side, each in its own browser context.
await Promise.all([
  ['desktop', { viewport: { width: 1440, height: 900 } }],
  ['phone', { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }],
].map(async ([name, o]) => {
  const ctx = await b.newContext(o);
  await ctx.addInitScript(hook);
  const pg = await ctx.newPage(); pg.on('pageerror', e => errs.push(`${name}: ${e.message}`));
  await pg.goto(url, { waitUntil: 'networkidle' }); await pg.waitForTimeout(2500);
  // Real input at the button's centre: the header buttons animate, so Playwright's wait
  // for a stable element never ends.
  const press = async (loc) => {
    const r = await loc.first().boundingBox();
    const at = [r.x + r.width / 2, r.y + r.height / 2];
    await (o.hasTouch ? pg.touchscreen.tap(...at) : pg.mouse.click(...at));
    await pg.waitForTimeout(300);
  };
  const title = (t) => pg.locator(`button[title="${t}"]`);
  const mute = pg.locator('button:has(svg[class*="lucide-volume"])');
  const upload = async (file) => {
    const toggle = () => pg.evaluate(() => document.querySelector('button[title="Optical Settings"]').click());
    await toggle(); await pg.waitForTimeout(600);
    await pg.setInputFiles('#image-input-settings', file); await pg.waitForTimeout(900);
    await toggle(); await pg.waitForTimeout(600);
    return pg.evaluate(() => { const v = document.querySelector('video'); return (v ? v.getAttribute('src') : document.querySelector('img[alt="Background"]').getAttribute('src')).length; });
  };
  // Two readings of 0.7 s each: the loudest tone and the highest peak.
  const listen = async (hz) => {
    let r = { toneDb: -200, peak: 0 };
    await pg.waitForTimeout(600);
    for (let i = 0; i < 2; i++) { await pg.waitForTimeout(700); const m = await pg.evaluate(h => window.__tone(h), hz); r = { toneDb: Math.max(r.toneDb, m.toneDb), peak: Math.max(r.peak, m.peak) }; }
    return { ...r, nodes: await pg.evaluate(() => window.__hops()) };
  };
  const r = out[name] = { fileBytes: {}, addressChars: {} };
  await press(title('Reset Optical Synth'));

  for (const [key, hz] of [['video1', 1000], ['video2', 1500]]) {
    r.fileBytes[key] = fs.statSync(clip(hz)).size;
    r.addressChars[key] = await upload(clip(hz));
    await press(title('Play'));
    const v = r[key] = { off: await listen(hz) };
    const route = pg.getByRole('button', { name: /Route Audio to Effects/ });
    await press(route); v.on = await listen(hz);
    await press(route);
    await press(mute); v.muted = await listen(hz); await press(mute);
    await press(title('Stop')); v.stopped = await listen(hz);
    if (key === 'video1') {
      // A noisy picture, so its file is a few hundred KB like a photo.
      const b64 = await pg.evaluate(() => {
        const c = document.createElement('canvas'); c.width = 480; c.height = 270; const x = c.getContext('2d'), d = x.createImageData(480, 270);
        for (let i = 0; i < d.data.length; i++) d.data[i] = i % 4 === 3 ? 255 : Math.random() * 256;
        x.putImageData(d, 0, 0); return c.toDataURL('image/png').split(',')[1];
      });
      const buffer = Buffer.from(b64, 'base64');
      r.fileBytes.picture = buffer.length;
      r.addressChars.picture = await upload({ name: 'noise.png', mimeType: 'image/png', buffer });
      await press(title('Play')); await pg.waitForTimeout(500);
      await pg.evaluate(() => { window.__srcChars = 0; }); await pg.waitForTimeout(2000);
      r.srcCharsPerSecond = await pg.evaluate(() => window.__srcChars) / 2;
      await press(title('Stop'));
    }
  }
  await ctx.close();
}));
await b.close(); srv.close();

if (jsonOut) fs.writeFileSync(jsonOut, JSON.stringify({ ...out, pageErrors: errs }, null, 2));
const fails = [], CEILING = Math.pow(10, -1 / 20) + 1e-3;
for (const [name, r] of Object.entries(out)) {
  for (const v of ['video1', 'video2']) {
    for (const [k, m] of Object.entries(r[v])) console.log(name.padEnd(8), v, k.padEnd(8), `tone ${m.toneDb.toFixed(1)} dB  peak ${m.peak.toFixed(3)}  ${m.nodes === null ? 'not in the graph' : `${m.nodes} nodes to the speakers`}`);
    for (const k of ['off', 'on']) {
      const m = r[v][k];
      if (m.toneDb < -30) fails.push(`${name} ${v}: toggle ${k}, its sound isn't in the app's output (${m.toneDb.toFixed(1)} dB)`);
      if (m.peak > CEILING) fails.push(`${name} ${v}: toggle ${k}, peak ${m.peak.toFixed(3)} is over the limiter's ceiling`);
    }
    for (const k of ['muted', 'stopped']) {
      if (r[v][k].nodes === null) fails.push(`${name} ${v}: ${k}, but the video plays outside the app's output`);
      if (r[v][k].toneDb > -80) fails.push(`${name} ${v}: still sounding when ${k} (${r[v][k].toneDb.toFixed(1)} dB)`);
    }
    if (!(r[v].on.nodes > r[v].off.nodes) || !r[v].off.nodes) fails.push(`${name} ${v}: the toggle doesn't put it through the effects (${r[v].off.nodes} nodes off, ${r[v].on.nodes} on)`);
  }
  console.log(name.padEnd(8), 'address length', Object.entries(r.addressChars).map(([k, n]) => `${k} ${n} chars for ${r.fileBytes[k]} bytes`).join(', '), ` image address read ${Math.round(r.srcCharsPerSecond)} chars/s`);
  for (const [k, n] of Object.entries(r.addressChars)) if (n > 200) fails.push(`${name}: ${k}'s address is ${n} characters`);
  if (r.srcCharsPerSecond > 0) fails.push(`${name}: the scan loop reads the image's address (${Math.round(r.srcCharsPerSecond)} chars/s)`);
}
if (errs.length) fails.push(`page errors: ${errs.slice(0, 3).join(' | ')}`);
if (fails.length) { console.error('FAIL\n' + fails.join('\n')); process.exit(1); }
console.log('PASS');
