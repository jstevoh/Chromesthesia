// In-app check for PLAN 16 and 17: serves a built dist/, loads a test card (a hue
// sweep over a noisy grey ramp), picks a patch, presses Play and records every
// frequency the scan loop sends to its sixteen oscillators. Reports the share of
// those that sit on the patch's scale, and checks the Pitch & Colour panel fits a
// 390 px phone and a 1440 px desktop.
//   node scripts/pitch-app-check.mjs [distDir] [--shots outDir]
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const si = args.indexOf('--shots');
const shots = si >= 0 ? args[si + 1] : null;
const dir = path.resolve(args.find((a, i) => !a.startsWith('--') && (si < 0 || i !== si + 1)) || 'dist');
const types = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.svg': 'image/svg+xml', '.png': 'image/png' };
const srv = http.createServer((q, s) => {
  let p = path.join(dir, decodeURIComponent(q.url.split('?')[0]));
  if (!fs.existsSync(p) || fs.statSync(p).isDirectory()) { if (path.extname(p)) { s.writeHead(404); return s.end(); } p = path.join(dir, 'index.html'); }
  s.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' });
  fs.createReadStream(p).pipe(s);
}).listen(0);
const url = `http://localhost:${srv.address().port}/`;

// Tag every oscillator's frequency param and log the targets the app sets on it.
const hook = () => {
  window.__freqLog = new Map();
  const make = AudioContext.prototype.createOscillator;
  AudioContext.prototype.createOscillator = function () {
    const o = make.call(this); const log = []; window.__freqLog.set(o.frequency, log);
    const set = o.frequency.setTargetAtTime.bind(o.frequency);
    o.frequency.setTargetAtTime = (v, t, c) => { log.push([performance.now(), v]); return set(v, t, c); };
    return o;
  };
};

const testCard = async (pg) => pg.evaluate(() => {
  const c = document.createElement('canvas'); c.width = 320; c.height = 180; const x = c.getContext('2d');
  for (let i = 0; i < 320; i++) { x.fillStyle = `hsl(${i * 360 / 320}, 90%, 55%)`; x.fillRect(i, 0, 1, 90); }
  const im = x.createImageData(320, 90); let s = 3;
  for (let p = 0; p < 320 * 90; p++) { const g = Math.round(40 + 180 * (p % 320) / 319); for (let k = 0; k < 3; k++) { s = (s * 16807) % 2147483647; im.data[p * 4 + k] = g + (s % 5) - 2; } im.data[p * 4 + 3] = 255; }
  x.putImageData(im, 0, 90);
  return c.toDataURL('image/png').split(',')[1];
});

const SCALES = { 'Pentatonic Major': [0, 2, 4, 7, 9], Lydian: [0, 2, 4, 6, 7, 9, 11] };
async function playPatch(pg, name, root, scale) {
  const ok = await pg.evaluate((n) => {
    const sel = [...document.querySelectorAll('select')].find(s => [...s.options].some(o => o.textContent.startsWith(n)));
    if (!sel) return false;
    const opt = [...sel.options].find(o => o.textContent.startsWith(n));
    const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set;
    setter.call(sel, opt.value); sel.dispatchEvent(new Event('change', { bubbles: true })); return true;
  }, name);
  if (!ok) return { patch: name, missing: true };
  await pg.waitForTimeout(400);
  await pg.evaluate(() => window.__freqLog.forEach(l => (l.length = 0)));
  const t0 = await pg.evaluate(() => performance.now());
  await pg.waitForTimeout(3000);
  const vals = await pg.evaluate((t0) => [...window.__freqLog.values()].filter(l => l.length > 5).flatMap(l => l.filter(([t]) => t > t0 + 500).map(([, v]) => v)), t0);
  const pcs = SCALES[scale].map(n => (n + root) % 12);
  const off = vals.filter(f => { const m = 69 + 12 * Math.log2(f / 440); const d = Math.min(...pcs.map(pc => { const r = ((m - pc) % 12 + 12) % 12; return Math.min(r, 12 - r); })); return d > 0.05; });
  return { patch: name, targets: vals.length, inKeyShare: vals.length ? 1 - off.length / vals.length : null };
}

const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
const out = {};
for (const [name, opts] of [['desktop', { viewport: { width: 1440, height: 900 } }], ['phone', { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }]]) {
  const ctx = await b.newContext({ ...opts, deviceScaleFactor: shots ? 2 : 1 });
  await ctx.addInitScript(hook);
  const pg = await ctx.newPage();
  await pg.goto(url, { waitUntil: 'networkidle' });
  await pg.waitForTimeout(1200);
  await pg.evaluate(() => { const btn = [...document.querySelectorAll('header button')].find(e => e.textContent.trim().toLowerCase() === 'optical'); btn?.scrollIntoView({ inline: 'center' }); btn?.click(); });
  await pg.waitForTimeout(800);
  const m = {};
  const panel = pg.locator('[data-testid="pitch-colour"]');
  m.panel = await panel.count();
  if (m.panel) {
    await panel.scrollIntoViewIfNeeded();
    m.layout = await panel.evaluate(el => {
      const r = el.getBoundingClientRect();
      const ctrls = [...el.querySelectorAll('button, select')];
      return { left: Math.round(r.left), right: Math.round(r.right), screen: innerWidth,
        controls: ctrls.length, under40: ctrls.filter(c => c.getBoundingClientRect().height < 40).length,
        pageWiderThanScreen: document.documentElement.scrollWidth > innerWidth };
    });
    if (shots) await panel.screenshot({ path: path.join(shots, `${name}-pitch-colour.png`) });
  }
  if (name === 'desktop') {
    await pg.locator('#image-input-settings').setInputFiles({ name: 'card.png', mimeType: 'image/png', buffer: Buffer.from(await testCard(pg), 'base64') });
    await pg.waitForTimeout(800);
    await pg.evaluate(() => document.querySelector('button[title="Play"]')?.click());
    await pg.waitForTimeout(500);
    m.colourWheel = await playPatch(pg, 'Colour Wheel', 0, 'Pentatonic Major');
    m.moonlitGarden = await playPatch(pg, 'Moonlit Garden', 5, 'Lydian');
    // Plasma Storm asks for the Diminished scale, which used to be missing and blanked the page.
    const errs = []; pg.on('pageerror', e => errs.push(e.message));
    await playPatch(pg, 'Plasma Storm', 0, 'Pentatonic Major');
    m.plasmaStorm = { pageErrors: errs.length, buttons: await pg.evaluate(() => document.querySelectorAll('button').length) };
  }
  out[name] = m;
  await ctx.close();
}
await b.close(); srv.close();
console.log(JSON.stringify(out, null, 2));

const fails = [];
for (const [n, m] of Object.entries(out)) {
  if (!m.panel) { fails.push(`${n}: no Pitch & Colour panel`); continue; }
  const l = m.layout;
  if (l.left < 0 || l.right > l.screen) fails.push(`${n}: panel ${l.left}..${l.right} on a ${l.screen} px screen`);
  if (l.pageWiderThanScreen) fails.push(`${n}: page scrolls sideways`);
  if (n === 'phone' && l.under40) fails.push(`phone: ${l.under40} panel controls under 40 px`);
}
const cw = out.desktop.colourWheel;
if (!cw || cw.missing || !cw.targets) fails.push('Colour Wheel did not play');
else if (cw.inKeyShare < 0.99) fails.push(`Colour Wheel: ${(cw.inKeyShare * 100).toFixed(1)} % of pitches in key`);
if (out.desktop.plasmaStorm.pageErrors || !out.desktop.plasmaStorm.buttons) fails.push('Plasma Storm breaks the page');
if (fails.length) { console.error('FAIL\n' + fails.join('\n')); process.exit(1); }
console.log('PASS');
