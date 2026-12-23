// Shared by the checks that save, open and send patches: the built app served locally, a
// meter on what reaches the speakers, and every slider, menu and button read or moved.
import { createRequire } from 'node:module';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
export const { chromium } = require('playwright'), esbuild = require('esbuild');
export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** A module of src, bundled and run here. */
export const load = (file) => {
  const code = esbuild.buildSync({ entryPoints: [path.join(root, 'src', file)], bundle: true, write: false, format: 'iife', globalName: 'M', target: 'es2022' }).outputFiles[0].text;
  return new Function(`${code}; return M;`)();
};

const types = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.svg': 'image/svg+xml', '.png': 'image/png' };
export const serve = (dir) => new Promise(done => {
  const srv = http.createServer((q, s) => {
    let p = path.join(dir, decodeURIComponent(q.url.split('?')[0]));
    if (!fs.existsSync(p) || fs.statSync(p).isDirectory()) { if (path.extname(p)) { s.writeHead(404); return s.end(); } p = path.join(dir, 'index.html'); }
    s.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' });
    fs.createReadStream(p).pipe(s);
  }).listen(0, () => done({ srv, url: `http://localhost:${srv.address().port}/` }));
});

export const screens = { desktop: { viewport: { width: 1440, height: 900 } }, phone: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } };

export const hook = () => {
  const m = window.__meter = { ss: 0, n: 0 }, taps = new WeakMap(), conn = AudioNode.prototype.connect;
  const tapFor = (ctx) => {
    let t = taps.get(ctx); if (t) return t;
    t = ctx.createScriptProcessor(4096, 2, 2);
    t.onaudioprocess = (e) => { for (let c = 0; c < 2; c++) { const x = e.inputBuffer.getChannelData(c); for (let i = 0; i < x.length; i++) m.ss += x[i] * x[i]; m.n += x.length; } };
    const mute = ctx.createGain(); mute.gain.value = 0; conn.call(t, mute); conn.call(mute, ctx.destination);
    taps.set(ctx, t); return t;
  };
  AudioNode.prototype.connect = function (dst, ...rest) { const r = conn.call(this, dst, ...rest); if (dst instanceof AudioDestinationNode && !(this instanceof GainNode && this.gain.value === 0)) conn.call(this, tapFor(dst.context)); return r; };
};
export const listen = async (pg, ms = 2500) => {
  await pg.evaluate(() => { window.__meter.ss = window.__meter.n = 0; }); await pg.waitForTimeout(ms);
  return pg.evaluate(() => { const m = window.__meter; return m.n ? 10 * Math.log10(m.ss / m.n + 1e-20) : -200; });
};
/** By title, name or words. The header never stands still, so Playwright's own click waits for ever. */
export const click = async (pg, what) => {
  const hit = await pg.evaluate((t) => {
    const all = [...document.querySelectorAll('button')];
    const b = all.find(b => b.title === t) ?? all.find(b => b.getAttribute('aria-label') === t) ?? all.find(b => b.textContent.trim() === t);
    b?.click(); return !!b;
  }, what);
  if (!hit) throw new Error(`no button "${what}"`);
};
/** "Perf" opens every panel side by side, so all their controls are in the page at once. */
export const openAll = async (pg) => { await click(pg, 'Perf'); await pg.waitForTimeout(1200); };

const MOVED = 'select, input[type=range]:not([data-device]), textarea';
/** The volume (twice on a wide screen) and the limiter stay with the device, not the patch. */
const markDevice = (pg) => pg.evaluate(() => {
  for (const e of document.querySelectorAll('input[type=range]')) {
    let near = e; while (near && !near.textContent.trim()) near = near.parentElement;
    if (e.closest('header') || e.getAttribute('aria-label') === 'Limiter ceiling' || /^Master Volume/i.test(near?.textContent.trim() ?? '')) e.dataset.device = '';
  }
});
/** What every control of the sound and look shows, but for the device's own settings. */
export const controls = async (pg) => { await markDevice(pg); return pg.evaluate((sel) => [
  ...[...document.querySelectorAll(sel)].map(e => `${e.tagName} ${e.value}`),
  ...[...document.querySelectorAll('.menu-panel button')].filter(e => !e.closest('[data-testid="your-patches"]'))
    .map(e => `${(e.textContent.trim() || e.title || e.getAttribute('aria-label') || e.className).slice(0, 90)} ${/(^| )bg-emerald-500( |$)/.test(e.className) ? 'on' : 'off'}`),
], MOVED); };
export const differ = (a, b) => a.map((c, i) => [c, b[i]]).filter(([x, y]) => x !== y).map(p => p.join(' -> '));

export const choosePatch = (pg, patch) => pg.evaluate((patch) => {
  const s = [...document.querySelectorAll('select')].find(s => [...s.options].some(o => o.text.includes('First Light')));
  Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(s, [...s.options].find(o => o.text.includes(patch)).value);
  s.dispatchEvent(new Event('change', { bubbles: true }));
}, patch);
/** Moves every slider and menu of the patch; a different `seed` leaves them somewhere else. */
export const moveAll = async (pg, seed = 0) => { await markDevice(pg); return pg.evaluate(async ([sel, seed]) => {
  const put = (e, v) => {
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(e), 'value').set.call(e, v);
    e.dispatchEvent(new Event(e.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }));
  };
  let moved = 0;
  for (let i = 0; i < document.querySelectorAll(sel).length; i++) {
    const e = document.querySelectorAll(sel)[i];
    if (e.tagName === 'TEXTAREA' || [...(e.options ?? [])].some(o => o.text.includes('First Light'))) continue;
    if (e.tagName === 'SELECT') put(e, e.options[(e.selectedIndex + 1) % e.options.length].value);
    else { const lo = +e.min, hi = +e.max; put(e, String(lo + (hi - lo) * (0.3 + 0.4 * ((i * 7 + seed) % 10) / 10))); }
    moved++; await new Promise(r => setTimeout(r, 25));
  }
  return moved;
}, [MOVED, seed]); };
/** Stops a patch that drifts by itself, so what is read twice reads the same. */
export const still = async (pg) => {
  await pg.evaluate(() => { for (const b of document.querySelectorAll('.menu-panel button')) if (['Active', 'Evolving', 'Gen ON'].includes(b.textContent.trim())) b.click(); });
  await pg.waitForTimeout(300);
};
export const type = (pg, testid, value) => pg.evaluate(([id, v]) => {
  const e = document.querySelector(`[data-testid="${id}"] input[type=text]`);
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(e, v);
  e.dispatchEvent(new Event('input', { bubbles: true }));
}, [testid, value]);
/** The picture on screen, drawn at the 640 by 360 the scanner reads and averaged in 20 px
 *  blocks. (Drawn straight to a small canvas, the browser's own shrinking differs by 34 of 255
 *  between two sizes of one picture, before any JPEG.) */
export const look = (pg) => pg.evaluate(() => {
  const W = 640, H = 360, S = 20, c = document.createElement('canvas'); c.width = W; c.height = H;
  const x = c.getContext('2d'); x.drawImage(document.querySelector('img[alt="Background"]'), 0, 0, W, H);
  const d = x.getImageData(0, 0, W, H).data, sum = new Array(W / S * H / S * 3).fill(0);
  for (let i = 0; i < d.length; i += 4) { const p = i / 4, at = (Math.floor(p / W / S) * (W / S) + Math.floor((p % W) / S)) * 3; for (let k = 0; k < 3; k++) sum[at + k] += d[i + k] / S / S; }
  return sum;
});
export const pictureGap = (a, b) => Math.max(...a.map((v, i) => Math.abs(v - b[i])));
