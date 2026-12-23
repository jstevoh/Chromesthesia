// In-app check for roadmap 1.50: a scan point plays the colour that is under it. The screen
// crops a picture to fill itself (object-cover), so the scan has to read the same crop.
//
// Every picture here is a colour map of itself: red says how far across the picture a pixel
// is, green how far down. The scan's pixels and a screenshot of the media can then both be
// turned back into places in the picture. For a grid of points over the screen this reports
// how far, in screen pixels, the colour played is from the colour shown.
//   pictures  square, wide and tall; a turned phone; performance mode's smaller scan
//   video     landscape and portrait files, recorded in the page from the same colour map
//   camera    a 4:3 and a portrait one, from the same map
//   recorded  the points in a recorded video, over the picture as the recording crops it,
//             how much of the frame they can reach, and the live picture meanwhile
// The same script runs on a build of main for the "before" numbers.
//   node scripts/scan-under-points-check.mjs [distDir] [--json out.json]
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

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

// One step of an 8-bit colour is up to 13 px of these pictures on these screens (the tall one
// on a desktop) and a scanned pixel up to 9, so "under the point" can't be read much closer.
const LIMIT_PX = 16;
// A compressed clip stores colour as luma and chroma, which can put it another step out: 10 px
// for the portrait clip on a desktop.
const LIMIT_VIDEO_PX = 26;

const hook = () => {
  // The colour map, as a canvas of any size.
  window.__map = (w, h) => {
    const c = Object.assign(document.createElement('canvas'), { width: w, height: h }), x = c.getContext('2d');
    const d = x.createImageData(w, h);
    for (let j = 0, k = 0; j < h; j++) for (let i = 0; i < w; i++, k += 4) {
      d.data[k] = 255 * (i + 0.5) / w; d.data[k + 1] = 255 * (j + 0.5) / h; d.data[k + 2] = 128; d.data[k + 3] = 255;
    }
    x.putImageData(d, 0, 0);
    return c;
  };
  // A stream of it. Redrawn on a timer, because a still canvas sends one frame.
  window.__stream = (w, h) => {
    const c = window.__map(w, h), still = window.__map(w, h), x = c.getContext('2d');
    setInterval(() => x.drawImage(still, 0, 0), 50);
    return c.captureStream(20);
  };
  navigator.mediaDevices.getUserMedia = async () => window.__stream(...window.__camera);

  // What the scan last read: the only canvases of these two sizes are its own.
  window.__blank = 0; // reads with nothing drawn in them
  const get = CanvasRenderingContext2D.prototype.getImageData;
  CanvasRenderingContext2D.prototype.getImageData = function (...a) {
    const d = get.apply(this, a);
    if ((d.width === 320 && d.height === 180) || (d.width === 160 && d.height === 90)) window.__scan = { w: d.width, h: d.height, data: d.data.slice(), n: (window.__scan?.n || 0) + 1 }, window.__blank += d.data.every(v => v === 0);
    return d;
  };
  // Where the recorder last put the picture and the points on its own canvas.
  const draw = CanvasRenderingContext2D.prototype.drawImage;
  CanvasRenderingContext2D.prototype.drawImage = function (src, ...a) {
    // By the standard a video without a current frame draws nothing. Chromium draws the last one.
    if (src instanceof HTMLVideoElement && src.readyState < 2) return;
    if (this.canvas.style.left === '-9999px' && window.__recording) {
      const w = src.videoWidth || src.naturalWidth || src.width, h = src.videoHeight || src.naturalHeight || src.height;
      const full = a.length === 8 ? a : [0, 0, w, h, a[0], a[1], a[2] ?? w, a[3] ?? h];
      (window.__rec ||= {})[src instanceof HTMLCanvasElement ? 'points' : 'media'] = { w, h, out: [this.canvas.width, this.canvas.height], r: full };
    }
    return draw.call(this, src, ...a);
  };
};

const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
const out = {}, fails = [];

// The two screens run side by side, each in its own browser context.
await Promise.all([
  ['desktop', { viewport: { width: 1440, height: 900 } }],
  ['phone', { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }],
].map(async ([name, o]) => {
  const r = out[name] = {};
  const ctx = await b.newContext(o);
  await ctx.addInitScript(hook);
  const pg = await ctx.newPage(); pg.on('pageerror', e => fails.push(`${name}: ${e.message}`));
  await pg.goto(url, { waitUntil: 'networkidle' }); await pg.waitForTimeout(1000);
  const has = (t) => pg.locator(`button[title="${t}"]`).count();
  const click = (t) => pg.evaluate(t => { const e = document.querySelector(`button[title="${t}"]`); if (!e) throw new Error('no button ' + t); e.click(); }, t);
  const optical = async () => { if (!await pg.locator('#image-input-settings').count()) { await click('Optical Settings'); await pg.locator('#image-input-settings').waitFor({ state: 'attached' }); } };
  const play = async () => { if (await has('Play')) { await click('Play'); await pg.waitForTimeout(300); } };
  // Two fresh reads, so nothing from before a change is left (a still picture is read once).
  const scanned = async (still) => {
    if (still) await pg.waitForFunction(() => window.__scan, null, { timeout: 20000 });
    else { const n = await pg.evaluate(() => window.__scan?.n || 0); await pg.waitForFunction(n => window.__scan?.n > n + 1, n, { timeout: 20000 }); }
  };

  const judge = (what, worst, mean) => {
    const limit = what.endsWith(' video') ? LIMIT_VIDEO_PX : LIMIT_PX;
    r[what] = { meanPx: +mean.toFixed(1), worstPx: +worst.toFixed(1) };
    if (!(worst <= limit)) fails.push(`${name}, ${what}: a point plays a colour ${worst.toFixed(0)} px away from it (limit ${limit})`);
  };

  // Everything but the media is hidden, the film grain over the page (body::after) too.
  // Distance between the colour shown and the colour scanned, for points over the screen.
  const measure = async (what, [w, h]) => {
    const style = await pg.addStyleTag({ content: 'body::after{display:none!important} body *{visibility:hidden!important;transition:none!important} img[alt="Background"],video{visibility:visible!important;opacity:1!important;filter:none!important;transition:none!important}' });
    await pg.waitForTimeout(200);
    const take = async () => (await pg.screenshot({ scale: 'css', clip: await pg.locator('img[alt="Background"],video').first().boundingBox() })).toString('base64');
    // The map is nowhere black, so a black screenshot is a video not painted yet: take another.
    const black = (shot) => pg.evaluate(async (shot) => {
      const i = new Image(); i.src = 'data:image/png;base64,' + shot; await i.decode();
      const c = new OffscreenCanvas(1, 1).getContext('2d'); c.drawImage(i, i.width / 2, i.height / 2, 1, 1, 0, 0, 1, 1);
      return c.getImageData(0, 0, 1, 1).data[2] < 40;
    }, shot);
    let shot = await take();
    for (let i = 0; i < 20 && await black(shot); i++) { await pg.waitForTimeout(250); shot = await take(); }
    if (await black(shot)) fails.push(`${name}, ${what}: the media never showed`);
    if (await pg.evaluate(() => window.__scan.data.every(v => v === 0))) fails.push(`${name}, ${what}: the scan read nothing`);
    await style.evaluate(e => e.remove());
    const m = await pg.evaluate(async ([shot, w, h]) => {
      const i = new Image(); i.src = 'data:image/png;base64,' + shot; await i.decode();
      const c = new OffscreenCanvas(i.width, i.height).getContext('2d'); c.drawImage(i, 0, 0);
      const px = c.getImageData(0, 0, i.width, i.height).data, s = window.__scan;
      const zoom = Math.max(i.width / w, i.height / h); // screen pixels per picture pixel
      let worst = 0, sum = 0, n = 0;
      for (let v = 0.05; v < 1; v += 0.1) for (let u = 0.05; u < 1; u += 0.1) {
        const a = (Math.floor(v * i.height) * i.width + Math.floor(u * i.width)) * 4;
        const k = (Math.floor(v * s.h) * s.w + Math.floor(u * s.w)) * 4;
        const d = Math.hypot((px[a] - s.data[k]) / 255 * w, (px[a + 1] - s.data[k + 1]) / 255 * h) * zoom;
        worst = Math.max(worst, d); sum += d; n++;
      }
      return { worst, mean: sum / n };
    }, [shot, w, h]);
    judge(what, m.worst, m.mean);
  };

  const upload = async (file) => {
    await optical();
    await pg.evaluate(() => { window.__scan = null; });
    await pg.setInputFiles('#image-input-settings', file);
    await pg.waitForTimeout(700);
    await play();
  };
  const picture = async ([w, h]) => {
    const png = await pg.evaluate(([w, h]) => window.__map(w, h).toDataURL().split(',')[1], [w, h]);
    await upload({ name: 'map.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') });
    await scanned(true);
  };

  // --- Pictures
  for (const [what, size] of [['square picture', [900, 900]], ['wide picture', [1600, 700]], ['tall picture', [700, 1600]]]) {
    await picture(size); await measure(what, size);
  }
  // Turned or resized with the same picture up: the crop changes, the picture doesn't load again.
  const { width, height } = o.viewport;
  await pg.setViewportSize({ width: height, height: width }); await pg.waitForTimeout(1500);
  await measure('tall picture, screen turned', [700, 1600]);
  await pg.setViewportSize({ width, height }); await pg.waitForTimeout(1500);

  // --- The points in a recorded video, over the recording's own crop of the picture
  await picture([900, 900]);
  await click('Recording Settings');
  await pg.locator('button:has-text("Start Recording")').first().waitFor({ state: 'attached' });
  const pick = (t) => pg.evaluate(t => { const e = [...document.querySelectorAll('button')].find(e => e.textContent.trim().startsWith(t)); if (!e) throw new Error('no button ' + t); e.click(); }, t);
  await pick('Video'); await pg.waitForTimeout(200);
  for (const [what, res] of [['recorded, landscape', '720p'], ['recorded, portrait', '1080']]) {
    if (!await has('Recording Settings')) throw new Error('no recording settings');
    if (!await pg.locator('button:has-text("Start Recording")').count()) { await click('Recording Settings'); await pg.waitForTimeout(500); }
    await pg.evaluate(([res, tall]) => {
      const e = [...document.querySelectorAll('button')].filter(e => e.textContent.includes(res) && (!tall || /vert|9:16|1920/i.test(e.textContent))).at(-1);
      if (!e) throw new Error('no resolution ' + res); e.click();
    }, [res, what.includes('portrait')]);
    await pg.waitForTimeout(200);
    await pg.evaluate(() => { window.__rec = null; window.__recording = true; });
    await pick('Start Recording');
    await pg.waitForFunction(() => window.__rec?.points && window.__rec?.media, null, { timeout: 20000 });
    await pg.waitForTimeout(500);
    const m = await pg.evaluate(() => {
      const { media: M, points: P } = window.__rec, s = window.__scan;
      const [msx, msy, msw, msh, mx, my, mw, mh] = M.r, [, , , , x, y, w, h] = P.r;
      let worst = 0, sum = 0, n = 0;
      for (let v = 0.05; v < 1; v += 0.1) for (let u = 0.05; u < 1; u += 0.1) {
        // The place in the picture that the recording shows under this point.
        const px = msx + (x + u * w - mx) / mw * msw, py = msy + (y + v * h - my) / mh * msh;
        const k = (Math.floor(v * s.h) * s.w + Math.floor(u * s.w)) * 4;
        const d = Math.hypot((px - s.data[k] / 255 * M.w) * mw / msw, (py - s.data[k + 1] / 255 * M.h) * mh / msh);
        worst = Math.max(worst, d); sum += d; n++;
      }
      const [W, H] = M.out;
      const inside = Math.max(0, Math.min(W, x + w) - Math.max(0, x)) * Math.max(0, Math.min(H, y + h) - Math.max(0, y));
      return { worst, mean: sum / n, out: M.out, kept: inside / (w * h), reached: inside / (W * H) };
    });
    if ((m.out[1] > m.out[0]) !== what.includes('portrait')) fails.push(`${name}, ${what}: recorded at ${m.out.join('x')}`);
    judge(what, m.worst, m.mean);
    // All of the points' area inside the frame, and all of the frame in the points' area.
    r[what].pointsInFrame = `${Math.round(m.kept * 100)}%`; r[what].frameReached = `${Math.round(m.reached * 100)}%`;
    if (!(m.kept > 0.99 && m.reached > 0.99)) fails.push(`${name}, ${what}: ${r[what].pointsInFrame} of the points' area is in the frame and they reach ${r[what].frameReached} of it`);
    await measure(`${what}, live picture`, [900, 900]);
    await pg.evaluate(() => { window.__recording = false; });
    await pg.evaluate(() => { const e = [...document.querySelectorAll('button')].find(e => /stop recording/i.test(e.title + e.textContent)); if (!e) throw new Error('no stop recording'); e.click(); });
    await pg.waitForTimeout(800);
  }

  // --- Videos
  for (const [what, size] of [['landscape video', [640, 360]], ['portrait video', [360, 640]]]) {
    const webm = await pg.evaluate(async ([w, h]) => {
      const stream = window.__stream(w, h), rec = new MediaRecorder(stream, { mimeType: 'video/webm;codecs=vp8', videoBitsPerSecond: 4e6 }), parts = [];
      rec.ondataavailable = e => parts.push(e.data);
      rec.start(); await new Promise(f => setTimeout(f, 2500));
      await new Promise(f => { rec.onstop = f; rec.stop(); });
      stream.getTracks().forEach(t => t.stop());
      const u = new Uint8Array(await new Blob(parts).arrayBuffer()); let s = '';
      for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192));
      return btoa(s);
    }, size);
    await upload({ name: 'map.webm', mimeType: 'video/webm', buffer: Buffer.from(webm, 'base64') });
    await pg.waitForFunction(() => document.querySelector('video')?.readyState >= 2, null, { timeout: 15000 });
    // Held on one frame: a lossy clip's frames differ, and both readings must see the same one.
    await pg.evaluate(() => document.querySelector('video').pause());
    await pg.waitForFunction(() => { const v = document.querySelector('video'); return v.paused && !v.seeking && v.readyState >= 2; }, null, { timeout: 15000 });
    await scanned(false); await measure(what, size);
    // A video has no frame to give while it seeks, as at every loop: the scan must keep the last one.
    const seeks = await pg.evaluate(async () => {
      const v = document.querySelector('video'), n = window.__scan.n; window.__blank = 0;
      for (let t = performance.now(); performance.now() - t < 2500;) { v.currentTime = Math.random(); await new Promise(f => requestAnimationFrame(f)); }
      return { blank: window.__blank, reads: window.__scan.n - n };
    });
    r[what].blankWhileSeeking = `${seeks.blank} of ${seeks.reads}`;
    if (seeks.blank || !seeks.reads) fails.push(`${name}, ${what}: ${seeks.blank} of ${seeks.reads} scans while seeking read nothing`);
  }

  // --- The camera, and performance mode on it
  for (const [what, size] of [['4:3 camera', [640, 480]], ['portrait camera', [480, 640]]]) {
    await optical();
    await pg.evaluate(s => { window.__camera = s; }, size);
    const camera = () => pg.locator('#image-input-settings').evaluate(e => e.parentElement.nextElementSibling.click());
    await camera();
    await pg.waitForFunction(() => { const v = document.querySelector('video'); return v?.srcObject && v.videoWidth; }, null, { timeout: 15000 });
    await pg.waitForTimeout(700); await play();
    await scanned(false); await measure(what, size);
    if (what === 'portrait camera') {
      await pg.evaluate(() => { const e = [...document.querySelectorAll('button')].find(e => /^perf/i.test(e.textContent.trim()) || /performance/i.test(e.title)); if (!e) throw new Error('no performance button'); e.click(); });
      await pg.waitForFunction(() => window.__scan?.w === 160, null, { timeout: 15000 });
      await measure('portrait camera, performance mode', size);
    }
    await optical(); await camera(); await pg.waitForTimeout(500);
  }
  await ctx.close();
}));
await b.close(); srv.close();
console.table(Object.fromEntries(Object.entries(out).flatMap(([s, r]) => Object.entries(r).map(([k, v]) => [`${s}, ${k}`, v]))));
if (jsonOut) fs.writeFileSync(jsonOut, JSON.stringify(out, null, 2));
if (fails.length) { console.error('FAIL\n' + fails.join('\n')); process.exit(1); }
console.log('PASS');
