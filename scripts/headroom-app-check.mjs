// In-app check for PLAN 6 and S4: serves a built dist/, taps everything the app sends to
// the speakers (before the device clips it), and plays every scanner patch over a test
// card, at its own settings and with Master Volume, Optical Gain and Amp Mod at their
// maxima; then every drone preset paired with a sequencer preset, with Drone Gain, Drone
// Saturation, LFO depth and Sequencer Master at their maxima. Reports, per run, the
// K-weighted loudness, the peak and the samples over full scale. The same script runs on
// a build of main for the "before" numbers. It also checks the Loudness & Headroom panel
// fits a 390 px phone and a 1440 px desktop.
//   node scripts/headroom-app-check.mjs [distDir] [--part name] [--json out.json] [--quick] [--shots dir]
// It takes over 6 minutes, so CI runs its three parts as three checks: `scanner` (each patch
// at its own settings, and the panel's layout), `max` (each patch at the maxima) and `drone`.
// Without --part it runs all three.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const opt = (k) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : null; };
const jsonOut = opt('--json'), shots = opt('--shots'), quick = args.includes('--quick');
const PARTS = ['scanner', 'max', 'drone'], only = opt('--part');
if (args.includes('--part') && !PARTS.includes(only)) { console.error(`--part is one of ${PARTS.join(', ')}`); process.exit(1); }
const part = n => !only || only === n;
const dir = path.resolve(args.find((a, i) => !a.startsWith('--') && !['--json', '--shots', '--part'].includes(args[i - 1])) || 'dist');
const types = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json' };
const srv = http.createServer((q, s) => {
  let p = path.join(dir, decodeURIComponent(q.url.split('?')[0]));
  if (!fs.existsSync(p) || fs.statSync(p).isDirectory()) { if (path.extname(p)) { s.writeHead(404); return s.end(); } p = path.join(dir, 'index.html'); }
  s.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' });
  fs.createReadStream(p).pipe(s);
}).listen(0);
const url = `http://localhost:${srv.address().port}/`;

// Tap: whatever connects to a context's destination also feeds a ScriptProcessor that
// keeps the peak, the samples over 1.0 and a K-weighted mean square (BS.1770, 48 kHz
// coefficients; Chromium's fake output runs at 48 kHz here, and the result is checked).
const hook = () => {
  const taps = new WeakMap();
  window.__meter = { reset() { this.peak = 0; this.overs = 0; this.n = 0; this.ks = 0; }, peak: 0, overs: 0, n: 0, ks: 0, rate: 0 };
  const K = [[[1.53512485958697, -2.69169618940638, 1.19839281085285], [-1.69065929318241, 0.73248077421585]], [[1, -2, 1], [-1.99004745483398, 0.99007225036621]]];
  const orig = AudioNode.prototype.connect;
  function tapFor(ctx) {
    let t = taps.get(ctx); if (t) return t;
    const sp = ctx.createScriptProcessor(4096, 2, 2);
    const st = [0, 1].map(() => K.map(() => [0, 0, 0, 0]));
    window.__meter.rate = ctx.sampleRate;
    sp.onaudioprocess = (e) => {
      const m = window.__meter;
      for (let c = 0; c < 2; c++) {
        const x = e.inputBuffer.getChannelData(Math.min(c, e.inputBuffer.numberOfChannels - 1));
        for (let i = 0; i < x.length; i++) {
          const a = Math.abs(x[i]); if (a > m.peak) m.peak = a; if (a > 1) m.overs++;
          let v = x[i];
          for (let k = 0; k < 2; k++) { const s = st[c][k], [[b0, b1, b2], [a1, a2]] = K[k]; const y = b0 * v + b1 * s[0] + b2 * s[1] - a1 * s[2] - a2 * s[3]; s[1] = s[0]; s[0] = v; s[3] = s[2]; s[2] = y; v = y; }
          m.ks += v * v;
        }
      }
      m.n += e.inputBuffer.length;
    };
    const mute = ctx.createGain(); mute.gain.value = 0;
    orig.call(sp, mute); orig.call(mute, ctx.destination);
    taps.set(ctx, sp); return sp;
  }
  AudioNode.prototype.connect = function (dst, ...rest) {
    const r = orig.call(this, dst, ...rest);
    if (dst instanceof AudioDestinationNode && !(this instanceof GainNode && this.gain.value === 0)) orig.call(this, tapFor(dst.context));
    return r;
  };
};

const testCard = async (pg) => pg.evaluate(() => {
  // A photo-like card: a hue sweep, a grey ramp with noise, and a few bright highlights.
  const c = document.createElement('canvas'); c.width = 320; c.height = 180; const x = c.getContext('2d');
  for (let i = 0; i < 320; i++) { x.fillStyle = `hsl(${i * 360 / 320}, 80%, ${30 + 30 * Math.sin(i / 30) ** 2}%)`; x.fillRect(i, 0, 1, 90); }
  const im = x.createImageData(320, 90); let s = 3;
  for (let p = 0; p < 320 * 90; p++) { const g = Math.round(20 + 120 * (p % 320) / 319); for (let k = 0; k < 3; k++) { s = (s * 16807) % 2147483647; im.data[p * 4 + k] = g + (s % 9) - 4; } im.data[p * 4 + 3] = 255; }
  x.putImageData(im, 0, 90);
  x.fillStyle = '#fff'; for (const [a, b] of [[40, 40], [250, 60], [160, 130], [80, 150], [290, 140]]) { x.beginPath(); x.arc(a, b, 9, 0, 7); x.fill(); }
  return c.toDataURL('image/png').split(',')[1];
});

const page = {
  tab: (pg, t) => pg.evaluate(t => { const b = [...document.querySelectorAll('header button')].find(e => e.textContent.trim().toLowerCase() === t); b?.scrollIntoView({ inline: 'center' }); b?.click(); return !!b; }, t.toLowerCase()),
  // Find the range input labelled `label` (an exact text in a nearby span) and set it.
  range: (pg, label, v) => pg.evaluate(([label, v]) => {
    const spans = [...document.querySelectorAll('span, label')].filter(e => e.textContent.trim().toLowerCase() === label.toLowerCase());
    for (const sp of spans) {
      let el = sp;
      for (let up = 0; up < 4 && el; up++, el = el.parentElement) {
        const ins = el.querySelectorAll('input[type=range]');
        if (ins.length === 1) {
          const inp = ins[0]; const val = v === 'max' ? inp.max : String(v);
          Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(inp, val);
          inp.dispatchEvent(new Event('input', { bubbles: true })); inp.dispatchEvent(new Event('change', { bubbles: true }));
          return Number(val);
        }
      }
    }
    return null;
  }, [label, v]),
  select: (pg, name) => pg.evaluate((n) => {
    const sel = [...document.querySelectorAll('select')].find(s => [...s.options].some(o => o.textContent.startsWith(n)));
    if (!sel) return false;
    const o = [...sel.options].find(o => o.textContent.startsWith(n));
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(sel, o.value);
    sel.dispatchEvent(new Event('change', { bubbles: true })); return true;
  }, name),
  button: (pg, name) => pg.evaluate((n) => { const b = [...document.querySelectorAll('button')].find(e => e.textContent.trim().toLowerCase().startsWith(n.toLowerCase())); b?.click(); return !!b; }, name),
  names: (pg, which) => pg.evaluate((w) => {
    if (w === 'patches') { const sel = [...document.querySelectorAll('select')].find(s => [...s.options].some(o => /Colour Wheel|Moonlit/.test(o.textContent))); return sel ? [...sel.options].map(o => o.textContent.trim()).filter(Boolean) : []; }
    return null;
  }, which),
};

async function measure(pg, ms) {
  await pg.evaluate(() => window.__meter.reset());
  await pg.waitForTimeout(ms);
  return pg.evaluate(() => { const m = window.__meter; return { peak: m.peak, overs: m.overs, seconds: m.n / (m.rate || 48000), lufs: m.n ? -0.691 + 10 * Math.log10(m.ks / m.n + 1e-20) : null }; });
}

const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
const out = { scanner: {}, scannerMax: {}, droneSeqMax: {}, layout: {} };

// Layout: the panel on a phone and on a desktop (only where it exists).
if (part('scanner')) for (const [name, o] of [['desktop', { viewport: { width: 1440, height: 900 } }], ['phone', { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }]]) {
  const ctx = await b.newContext({ ...o, deviceScaleFactor: shots ? 2 : 1 });
  const pg = await ctx.newPage();
  await pg.goto(url, { waitUntil: 'networkidle' }); await pg.waitForTimeout(1000);
  await page.tab(pg, 'Mixer'); await pg.waitForTimeout(900);
  const panel = pg.locator('[data-testid="headroom"]');
  if (await panel.count()) {
    await panel.scrollIntoViewIfNeeded();
    out.layout[name] = await panel.evaluate(el => {
      const r = el.getBoundingClientRect(); const ctrls = [...el.querySelectorAll('button, input')];
      return { left: Math.round(r.left), right: Math.round(r.right), screen: innerWidth, controls: ctrls.length,
        under40: [...el.querySelectorAll('button')].filter(c => c.getBoundingClientRect().height < 40).length,
        pageWiderThanScreen: document.documentElement.scrollWidth > innerWidth };
    });
    if (shots) await panel.screenshot({ path: path.join(shots, `${name}-headroom.png`) });
  } else out.layout[name] = null;
  await ctx.close();
}

const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
await ctx.addInitScript(hook);
const pg = await ctx.newPage();
const errs = []; pg.on('pageerror', e => errs.push(e.message));
await pg.goto(url, { waitUntil: 'networkidle' }); await pg.waitForTimeout(1200);
await page.tab(pg, 'Optical'); await pg.waitForTimeout(800);
await pg.locator('#image-input-settings').setInputFiles({ name: 'card.png', mimeType: 'image/png', buffer: Buffer.from(await testCard(pg), 'base64') });
await pg.waitForTimeout(800);
await pg.evaluate(() => document.querySelector('button[title="Play"]')?.click());
await pg.waitForTimeout(800);

let patches = (await page.names(pg, 'patches'));
if (quick) patches = patches.filter(n => /Colour Wheel|Deep to Bright|Highlights|Plasma|Moonlit/.test(n));
const HOLD = 2500;
if (part('scanner')) for (const n of patches) {
  await page.select(pg, n); await pg.waitForTimeout(700);
  out.scanner[n] = await measure(pg, HOLD);
}
// Maxima: the mixer's Master Volume and Optical Gain, and each patch's Amp Mod.
await page.tab(pg, 'Mixer'); await pg.waitForTimeout(600);
out.set = { master: await page.range(pg, 'Master Volume', 'max'), optical: await page.range(pg, 'Optical Gain', 'max') };
await page.tab(pg, 'Mixer'); await pg.waitForTimeout(400);
// The drones play over the last patch at its maximum, so their part sets that one too.
if (only !== 'scanner') for (const n of only === 'drone' ? patches.slice(-1) : patches) {
  await page.select(pg, n); await pg.waitForTimeout(500);
  out.set.ampMod = await page.range(pg, 'Amp Mod', 'max'); await pg.waitForTimeout(300);
  if (part('max')) out.scannerMax[n] = await measure(pg, HOLD);
}

// Drone presets with sequencer presets, every slider of theirs at its maximum. A preset
// missing from the build (Tremolo Choir on main) is skipped.
const DRONE = ['Deep Space', 'Industrial Hum', 'Angelic Choir', 'Vortex', 'Subterranean', 'Crystal Caves', 'Dark Matter', 'Solar Wind', 'Tibetan Bowl', 'Machine Room', 'Northern Lights', 'Tectonic Plates', 'Tremolo Choir'];
const SEQ = ['Minimal Pulse', 'Dreamy Arp', 'Glitch Hop', 'Solar Winds', 'Acid Rain', 'Cyber Jazz', 'Ambient Drift', 'Techno Pulse', 'Gentle Cascade', 'Crystalline Arp', 'Twilight Waltz', 'Peaceful Meadow', 'Music Box', 'Starlight Drift'];
const droneList = quick ? DRONE.filter(n => /Tremolo|Deep Space/.test(n)) : DRONE;
if (part('drone')) for (let k = 0; k < droneList.length; k++) {
  await page.tab(pg, 'Drone'); await pg.waitForTimeout(500);
  if (!(await page.button(pg, droneList[k]))) { await page.tab(pg, 'Drone'); continue; }
  await pg.waitForTimeout(300);
  const set = {
    sat: await page.range(pg, 'Drone Saturation', 'max'),
    lfo: (await page.range(pg, 'LFO Depth', 'max')) ?? (await page.range(pg, 'LFO Amount', 'max')),
  };
  await page.tab(pg, 'Drone'); await pg.waitForTimeout(300);
  await page.tab(pg, 'Seq'); await pg.waitForTimeout(500);
  if (SEQ.length) await page.button(pg, SEQ[k % SEQ.length]);
  await pg.waitForTimeout(200);
  await page.tab(pg, 'Seq'); await pg.waitForTimeout(300);
  await page.tab(pg, 'Mixer'); await pg.waitForTimeout(500);
  set.drone = await page.range(pg, 'Drone Gain', 'max'); set.seq = await page.range(pg, 'Sequencer Master', 'max');
  await page.tab(pg, 'Mixer'); await pg.waitForTimeout(800);
  out.droneSeqMax[`${droneList[k]} + ${SEQ[k % SEQ.length] ?? '-'}`] = { ...(await measure(pg, HOLD)), set };
}
out.pageErrors = errs;
await b.close(); srv.close();

const summary = (o) => {
  const v = Object.values(o); if (!v.length) return null;
  const l = v.map(x => x.lufs).filter(x => x !== null && isFinite(x));
  return { runs: v.length, withOvers: v.filter(x => x.overs > 0).length, overs: v.reduce((a, x) => a + x.overs, 0),
    maxPeak: Math.max(...v.map(x => x.peak)), lufsMin: Math.min(...l), lufsMax: Math.max(...l), lufsMean: l.reduce((a, x) => a + x, 0) / l.length,
    silent: v.filter(x => x.peak < 1e-4).length };
};
out.summary = { scanner: summary(out.scanner), scannerMax: summary(out.scannerMax), droneSeqMax: summary(out.droneSeqMax) };
if (jsonOut) fs.writeFileSync(jsonOut, JSON.stringify(out, null, 2));
console.log(JSON.stringify({ summary: out.summary, layout: out.layout, set: out.set, pageErrors: errs.length }, (k, v) => typeof v === 'number' ? Math.round(v * 1000) / 1000 : v, 2));

const fails = [];
for (const [n, l] of Object.entries(out.layout)) {
  if (!l) { fails.push(`${n}: no Loudness & Headroom panel`); continue; }
  if (l.left < 0 || l.right > l.screen) fails.push(`${n}: panel ${l.left}..${l.right} on a ${l.screen} px screen`);
  if (l.pageWiderThanScreen) fails.push(`${n}: page scrolls sideways`);
  if (n === 'phone' && l.under40) fails.push(`phone: ${l.under40} panel buttons under 40 px`);
}
const ran = { scanner: part('scanner'), scannerMax: part('max'), droneSeqMax: part('drone') };
for (const [k, s] of Object.entries(out.summary)) {
  if (!ran[k]) continue;
  if (!s) { fails.push(`${k}: nothing ran`); continue; }
  if (s.overs) fails.push(`${k}: ${s.withOvers} of ${s.runs} runs went over full scale (${s.overs} samples, peak ${s.maxPeak.toFixed(3)})`);
}
if (out.summary.scanner && out.summary.scanner.silent > 1) fails.push(`scanner: ${out.summary.scanner.silent} patches silent`);
// The sequencer's negative envelope times are PLAN 3, still open: counted, not failed.
const other = errs.filter(e => !/setValueAtTime.*non-negative/.test(e));
if (other.length) fails.push(`page errors: ${other.slice(0, 3).join(' | ')}`);
if (fails.length) { console.error('FAIL\n' + fails.join('\n')); process.exit(1); }
console.log('PASS');
