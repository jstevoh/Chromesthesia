// In-app check for PLAN 10 (roadmap 1.12): the background filters and the step preview's
// tempo. Serves a built dist/ in headless Chromium, on a desktop and a phone, and measures:
//   filters   each button of Visual Settings > Filters gives the picture, and the webcam,
//             its own look (computed CSS filter, and how far a screenshot of it moves
//             from Clean)
//   evolution "Visual Evolution" only picks looks that are on the menu, reaches every one of
//             them, and the menu shows which one is on
//   preview   Preview Step holds the note for the sequencer's own tempo when it runs
//             free, and for the global tempo when it is synced (gate time read from the
//             AudioParam calls)
// The same script runs on a build of main for the "before" numbers.
//   node scripts/filters-step-check.mjs [distDir] [--shots outDir]
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const si = args.indexOf('--shots'), shots = si >= 0 ? args[si + 1] : null;
const dir = path.resolve(args.find((a, i) => !a.startsWith('--') && (si < 0 || i !== si + 1)) || 'dist');
const types = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json' };
const srv = http.createServer((q, s) => {
  let p = path.join(dir, decodeURIComponent(q.url.split('?')[0]));
  if (!fs.existsSync(p) || fs.statSync(p).isDirectory()) { if (path.extname(p)) { s.writeHead(404); return s.end(); } p = path.join(dir, 'index.html'); }
  s.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' });
  fs.createReadStream(p).pipe(s);
}).listen(0);
const url = `http://localhost:${srv.address().port}/`;

const LABELS = ['Clean', 'Lens Flare', 'Psychedelic', 'Soft Focus', 'Noir', 'Dreamy'];
const EVOLUTION_MS = 3000; // the evolution's interval in App.tsx, sped up below
// A test picture with colour, edges and fine detail, so every filter has something to change.
const PICTURE = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600"><defs><linearGradient id="g"><stop offset="0" stop-color="#e33"/><stop offset=".5" stop-color="#3c6"/><stop offset="1" stop-color="#36e"/></linearGradient></defs><rect width="800" height="600" fill="url(#g)"/>${Array.from({ length: 80 }, (_, i) => `<rect x="${i * 10}" y="${200 + (i % 7) * 20}" width="4" height="180" fill="#fff"/>`).join('')}</svg>`);

const hook = (ms) => {
  let seed = 7919;
  Math.random = () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296;
  // The visuals' evolution runs every 3 s and changes the filter one time in ten: run it faster.
  const every = window.setInterval;
  window.setInterval = (f, t, ...a) => every(f, t === ms ? 25 : t, ...a);
  // Gate time of each envelope: from the hold that starts it to the release towards 0.
  window.__gates = [];
  const start = new WeakMap(), cancel = AudioParam.prototype.cancelScheduledValues, target = AudioParam.prototype.setTargetAtTime;
  AudioParam.prototype.cancelScheduledValues = function (t) { start.set(this, t); return cancel.call(this, t); };
  AudioParam.prototype.setTargetAtTime = function (v, t, tau) {
    if (v === 0 && start.has(this)) { window.__gates.push(t - start.get(this)); start.delete(this); }
    return target.call(this, v, t, tau);
  };
};

const ui = {
  // Opens a panel unless it is open (the title toggles it). Its button says which: on a phone, opening one panel
  // closes the last, and what is in that one stays on the page while it slides away.
  panel: async (pg, t, has) => {
    await pg.evaluate(t => { const b = document.querySelector(`button[title="${t}"]`); if (b.getAttribute('aria-expanded') !== 'true') b.click(); }, t);
    await pg.locator(has).first().waitFor({ state: 'attached' }); await pg.waitForTimeout(500);
  },
  title: (pg, t) => pg.evaluate(t => { const b = document.querySelector(`button[title="${t}"]`); if (!b) throw new Error('no button ' + t); b.click(); }, t),
  text: (pg, t) => pg.evaluate(t => { const b = [...document.querySelectorAll('button')].find(e => e.textContent.trim() === t); if (!b) throw new Error('no button ' + t); b.click(); }, t),
  set: (pg, find, v) => pg.evaluate(([find, v]) => {
    const i = [...document.querySelectorAll('input')].find(e => e.type === find.type && e.parentElement.textContent.trim().startsWith(find.label));
    if (!i) throw new Error('no input ' + find.label);
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(i, String(v));
    i.dispatchEvent(new Event('input', { bubbles: true }));
  }, [find, v]),
};
// The media's computed filter and the highlighted button(s) of the Filters menu.
const look = (pg, sel) => pg.evaluate(([sel, labels]) => ({
  css: getComputedStyle(document.querySelector(sel)).filter,
  on: [...document.querySelectorAll('button')].filter(b => labels.includes(b.textContent.trim()) && b.className.includes('bg-emerald-500')).map(b => b.textContent.trim()),
}), [sel, LABELS]);
// Mean change per channel (0-255) between two PNGs, decoded in the page.
const apart = (pg, a, b) => pg.evaluate(async ([a, b]) => {
  const px = async (s) => { const i = new Image(); i.src = 'data:image/png;base64,' + s; await i.decode(); const c = new OffscreenCanvas(i.width, i.height).getContext('2d'); c.drawImage(i, 0, 0); return c.getImageData(0, 0, i.width, i.height).data; };
  const [x, y] = [await px(a), await px(b)]; let d = 0;
  for (let i = 0; i < x.length; i++) d += Math.abs(x[i] - y[i]);
  return d / (x.length * 0.75);
}, [a.toString('base64'), b.toString('base64')]);

const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
const out = {}, fails = [];
await Promise.all([['desktop', { viewport: { width: 1440, height: 900 } }], ['phone', { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }]].map(async ([name, opts]) => {
  const r = out[name] = {};
  const ctx = await b.newContext({ ...opts, permissions: ['camera'] });
  await ctx.addInitScript(hook, EVOLUTION_MS);
  const pg = await ctx.newPage();
  const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto(url, { waitUntil: 'networkidle' });
  await pg.waitForTimeout(1200);

  // Only the media on screen, with a still picture for the webcam's moving one.
  const clip = async (sel) => {
    await pg.evaluate(sel => {
      const m = document.querySelector(sel);
      let still = m;
      if (m.tagName === 'VIDEO') {
        still = document.getElementById('__still') || Object.assign(new Image(), { id: '__still', src: window.__picture });
        still.style.cssText = 'width:100vw;height:100vh;object-fit:cover';
      }
      const box = document.getElementById('__box') || document.body.appendChild(Object.assign(document.createElement('div'), { id: '__box' }));
      box.style.cssText = 'position:fixed;inset:0;z-index:99999;background:#000';
      const copy = still === m ? m.cloneNode() : still;
      copy.style.filter = getComputedStyle(m).filter; copy.style.opacity = 1;
      box.replaceChildren(copy);
    }, sel);
    await pg.waitForTimeout(150);
    const png = await pg.screenshot();
    await pg.evaluate(() => document.getElementById('__box').remove());
    return png;
  };
  const menu = async (kind, sel) => {
    const rows = {}; let clean;
    for (const l of LABELS) {
      await ui.text(pg, l); await pg.waitForTimeout(200);
      const s = await look(pg, sel), png = await clip(sel);
      if (l === 'Clean') clean = png;
      if (shots) fs.writeFileSync(path.join(shots, `${name}-${kind}-${l.toLowerCase().replace(' ', '-')}.png`), png);
      rows[l] = { css: s.css, fromClean: +(await apart(pg, clean, png)).toFixed(1) };
      if (s.on.join() !== l) fails.push(`${name} ${kind}: ${l} picked, the menu shows ${s.on.join() || 'nothing'}`);
      if (l !== 'Clean' && !(rows[l].fromClean > 1)) fails.push(`${name} ${kind}: ${l} looks the same as Clean`);
    }
    const looks = new Set(Object.values(rows).map(x => x.css)).size;
    if (looks !== LABELS.length) fails.push(`${name} ${kind}: ${looks} different looks for ${LABELS.length} buttons`);
    await ui.text(pg, 'Clean');
    return rows;
  };

  // --- Filters on a picture
  const file = { name: 'test.svg', mimeType: 'image/svg+xml', buffer: PICTURE };
  await pg.evaluate(s => { window.__picture = 'data:image/svg+xml;base64,' + s; }, PICTURE.toString('base64'));
  await ui.panel(pg, 'Optical Settings', '#image-input-settings');
  await pg.locator('#image-input-settings').setInputFiles(file);
  await pg.waitForSelector('img[alt="Background"]', { state: 'attached' });
  await ui.panel(pg, 'Visual Settings', 'button:text-is("Psychedelic")');
  r.picture = await menu('picture', 'img[alt="Background"]');

  // --- Evolution
  if (await pg.locator('button[title="Play"]').count()) await ui.title(pg, 'Play');
  await ui.set(pg, { type: 'range', label: 'Evolution Rate' }, 1);
  await pg.evaluate((labels) => {
    window.__evo = { changes: 0, seen: {} };
    new MutationObserver(() => {
      const on = [...document.querySelectorAll('button')].filter(b => labels.includes(b.textContent.trim()) && b.className.includes('bg-emerald-500')).map(b => b.textContent.trim());
      const k = on.join() || '(nothing on the menu)';
      if (k === window.__evo.last) return;
      window.__evo.last = k; window.__evo.changes++; window.__evo.seen[k] = (window.__evo.seen[k] || 0) + 1;
    }).observe(document.body, { subtree: true, attributes: true, attributeFilter: ['class', 'style'] });
  }, LABELS);
  await pg.evaluate(() => { const s = [...document.querySelectorAll('button')].filter(e => e.textContent.trim() === 'Static'); if (s.length !== 1) throw new Error(`${s.length} Static buttons`); s[0].click(); });
  await pg.waitForFunction(() => window.__evo.changes >= 60, null, { timeout: 90000 }).catch(() => {});
  await ui.text(pg, 'Active');
  r.evolution = await pg.evaluate(() => window.__evo.seen);
  const off = Object.keys(r.evolution).filter(k => !LABELS.includes(k)), missed = LABELS.filter(l => !r.evolution[l]);
  if (off.length) fails.push(`${name} evolution: picked a look that is not on the menu ${r.evolution[off[0]]} times`);
  if (missed.length) fails.push(`${name} evolution: never reached ${missed.join(', ')}`);

  // --- Preview Step
  await ui.title(pg, 'Reset Optical Synth'); await pg.waitForTimeout(500);
  await ui.panel(pg, 'Sequencer Settings', 'button[title="Preview Step"]');
  if (await pg.locator('button', { hasText: /^Synced$/ }).count()) await ui.text(pg, 'Synced');
  await ui.set(pg, { type: 'range', label: 'Duration' }, 0.8);
  const preview = async (what, bpm) => {
    await pg.waitForTimeout(300);
    await pg.evaluate(() => { window.__gates.length = 0; });
    await ui.title(pg, 'Preview Step'); await pg.waitForTimeout(200);
    const got = await pg.evaluate(() => [...window.__gates]);
    const want = 60 / (bpm * 4) * 0.8, ms = got.length === 1 ? got[0] * 1000 : null;
    if (ms === null || Math.abs(ms - want * 1000) > 1) fails.push(`${name} preview, ${what}: ${got.length === 1 ? ms.toFixed(1) + ' ms' : got.length + ' notes'}, asked ${(want * 1000).toFixed(1)} ms`);
    return { gateMs: ms && +ms.toFixed(1), askedMs: +(want * 1000).toFixed(1) };
  };
  r.preview = {};
  for (const bpm of [45, 90, 140]) {
    await ui.set(pg, { type: 'number', label: 'BPM' }, bpm);
    r.preview[`free at ${bpm}`] = await preview(`free at ${bpm}`, bpm);
  }
  await ui.text(pg, 'Free');
  // The global tempo is in Optical Settings, shown while the step sequencer there is on.
  await ui.panel(pg, 'Optical Settings', '#image-input-settings');
  const tempo = () => pg.evaluate(() => [...document.querySelectorAll('input[type=range]')].some(e => e.parentElement.textContent.trim().startsWith('Tempo (BPM)')));
  if (!await tempo()) {
    await pg.evaluate(() => [...document.querySelectorAll('label')].find(l => l.textContent.trim() === 'Step Sequencer').parentElement.querySelector('button').click());
    await pg.waitForTimeout(500);
    if (await pg.locator('button[title="Stop"]').count()) await ui.title(pg, 'Stop'); // it starts playing by itself
    await pg.waitForTimeout(300);
  }
  await ui.set(pg, { type: 'range', label: 'Tempo (BPM)' }, 100);
  await ui.panel(pg, 'Sequencer Settings', 'button[title="Preview Step"]');
  r.preview['synced to 100'] = await preview('synced to 100', 100);

  // --- Filters on the webcam
  await ui.panel(pg, 'Optical Settings', '#image-input-settings');
  await pg.locator('#image-input-settings').evaluate(e => e.parentElement.nextElementSibling.click()); // the camera is next in Signal Sources
  await pg.waitForFunction(() => [...document.querySelectorAll('video')].some(v => v.srcObject && v.videoWidth), null, { timeout: 15000 });
  await pg.waitForTimeout(500);
  await pg.evaluate(() => [...document.querySelectorAll('video')].find(v => v.srcObject).setAttribute('data-cam', ''));
  await ui.panel(pg, 'Visual Settings', 'button:text-is("Psychedelic")');
  r.webcam = await menu('webcam', 'video[data-cam]');

  r.pageErrors = errs.length;
  if (errs.length) fails.push(`${name}: ${errs.length} uncaught error(s) (${errs[0]})`);
  await ctx.close();
}));
await b.close(); srv.close();
console.log(JSON.stringify(out, null, 2));
if (fails.length) { console.error('FAIL\n' + fails.join('\n')); process.exit(1); }
console.log('PASS');
