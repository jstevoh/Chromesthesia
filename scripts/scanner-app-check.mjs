// In-app check for the scanner's attack and decay (PLAN 10, roadmap 1.09): serves a built
// dist/ in headless Chromium, loads a picture of one flat colour (so every trait holds
// still), moves the Attack and Decay sliders, applies them to every voice, presses Play
// and records the first voice after its gains. Reports, per setting, how long the note
// takes to rise to 90 % of its peak and to fall 90 % of the way to sustain, against what
// the sliders and the colour ask for, and the clicks in it: steps between two samples
// more than three times the steepest the note's own wave can make. Desktop with a mouse,
// phone by touch. The same script runs on a build of main for the "before" numbers.
//   node scripts/scanner-app-check.mjs [distDir]
import { createRequire } from 'node:module';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const esbuild = require('esbuild');

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dir = path.resolve(process.argv[2] || 'dist');
const types = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json' };
const srv = http.createServer((q, s) => {
  let p = path.join(dir, decodeURIComponent(q.url.split('?')[0]));
  if (!fs.existsSync(p) || fs.statSync(p).isDirectory()) { if (path.extname(p)) { s.writeHead(404); return s.end(); } p = path.join(dir, 'index.html'); }
  s.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' });
  fs.createReadStream(p).pipe(s);
}).listen(0);
const url = `http://localhost:${srv.address().port}/`;

// The colour's traits, read by the code the scanner uses.
const COLOUR = [90, 190, 255];
const mod = { exports: {} };
new Function('module', 'exports', esbuild.buildSync({ entryPoints: [path.join(root, 'src/lib/perceptual.ts')], bundle: true, write: false, format: 'cjs' }).outputFiles[0].text)(mod, mod.exports);
const trait = mod.exports.readColour(...COLOUR, 'oklab', null);

// Page hook: an AudioWorklet (the main thread may stall; this doesn't drop samples) on what
// feeds the first StereoPanner made, which is the scanner's first voice. Math.random is seeded, so
// the patch the first load picks is the same in every run.
const hook = () => {
  let seed = 7919;
  Math.random = () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296;
  window.__rec = { on: false, blocks: [], rate: 0, ready: false };
  const code = `registerProcessor('rec', class extends AudioWorkletProcessor { process([x]) { if (x.length) { const m = new Float32Array(128); for (const c of x) for (let i = 0; i < 128; i++) m[i] += c[i]; this.port.postMessage(m); } return true; } })`;
  // The voice is taken on its way into the panner: past it, the two sides' sum would rise and
  // fall by 3 dB as the point moves across the picture.
  const conn = AudioNode.prototype.connect;
  AudioNode.prototype.connect = function (dst, ...rest) { if (dst instanceof StereoPannerNode) window.__voice ??= this; return conn.call(this, dst, ...rest); };
  const make = BaseAudioContext.prototype.createStereoPanner, seen = new WeakSet();
  BaseAudioContext.prototype.createStereoPanner = function () {
    const p = make.call(this);
    if (!seen.has(this)) {
      seen.add(this); window.__rec.rate = this.sampleRate; window.__rec.ready = false;
      this.audioWorklet.addModule(URL.createObjectURL(new Blob([code], { type: 'text/javascript' }))).then(() => {
        const n = new AudioWorkletNode(this, 'rec', { numberOfOutputs: 1 });
        n.port.onmessage = (e) => { if (window.__rec.on) window.__rec.blocks.push(e.data); };
        window.__voice.connect(n); n.connect(this.destination); window.__rec.ready = true; window.__rec.node = n;
      });
    }
    return p;
  };
};

const CASES = [
  ['both at 0', 0, 0],
  ['attack 0.5', 0.5, 0.1],
  ['attack 1', 1, 0.1],
  ['decay 1', 0, 1],
];
const SUSTAIN = 0.4;

const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
const out = [], errs = [];
await Promise.all([
  ['desktop', { viewport: { width: 1440, height: 900 } }],
  ['phone', { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }],
].map(async ([name, o]) => {
  const ctx = await b.newContext(o);
  await ctx.addInitScript(hook);
  const pg = await ctx.newPage(); pg.on('pageerror', e => errs.push(`${name}: ${e.message}`));
  await pg.goto(url, { waitUntil: 'networkidle' }); await pg.waitForTimeout(2000);
  const press = async (title) => {
    const r = await pg.locator(`button[title="${title}"]`).first().boundingBox();
    const at = [r.x + r.width / 2, r.y + r.height / 2];
    await (o.hasTouch ? pg.touchscreen.tap(...at) : pg.mouse.click(...at));
  };
  const panel = async () => { await pg.evaluate(() => document.querySelector('button[title="Optical Settings"]').click()); await pg.waitForTimeout(600); };
  await press('Reset Optical Synth'); await pg.waitForTimeout(500);
  await panel();
  const b64 = await pg.evaluate((c) => {
    const e = document.createElement('canvas'); e.width = 320; e.height = 180; const x = e.getContext('2d');
    x.fillStyle = `rgb(${c})`; x.fillRect(0, 0, 320, 180); return e.toDataURL('image/png').split(',')[1];
  }, COLOUR);
  await pg.setInputFiles('#image-input-settings', { name: 'flat.png', mimeType: 'image/png', buffer: Buffer.from(b64, 'base64') });
  await pg.waitForTimeout(700); await panel();

  // Reset maps height to pitch, a chord whose beats would be read as the envelope. By colour,
  // one colour is one note in every octave, so what moves the level is the envelope alone.
  await panel();
  await pg.evaluate(() => [...document.querySelectorAll('[data-testid="mapping-presets"] [role=radio]')].find(e => e.textContent === 'Classic').click());
  await pg.waitForTimeout(200); await panel();

  // One note first, not measured: on a fresh graph the voice is still gliding from its
  // default pitch and cutoff, and the loudness weights have no frame before them (S4).
  await press('Play'); await pg.waitForTimeout(1500); await press('Stop'); await pg.waitForTimeout(1200);

  for (const [label, attack, decay] of CASES) {
    await panel();
    const set = await pg.evaluate(async (want) => {
      const got = {};
      for (const [k, v] of Object.entries(want)) {
        const span = [...document.querySelectorAll('span')].find(e => e.textContent.trim() === k && e.parentElement.parentElement.querySelectorAll('input[type=range]').length === 1);
        const inp = span?.parentElement.parentElement.querySelector('input'); if (!inp) return null;
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(inp, String(v));
        inp.dispatchEvent(new Event('input', { bubbles: true }));
        await new Promise(r => setTimeout(r, 150)); got[k] = Number(inp.value);
      }
      [...document.querySelectorAll('button')].find(e => e.textContent.trim() === 'Apply to All').click();
      return got;
    }, { attack, decay, sustain: SUSTAIN });
    if (!set || set.attack !== attack || set.decay !== decay) throw new Error(`${name}: could not set the sliders (${JSON.stringify(set)})`);
    await pg.waitForTimeout(200); await panel();
    const want = {
      attack90: 0.9 * Math.max(0.03, attack * trait.brightness * 2),
      decay90: Math.max(0.02, decay * trait.saturation * 2) * Math.log(10) / 4,
      sustain: Math.max(0.1, SUSTAIN * trait.lightness),
    };
    const length = want.attack90 / 0.9 + want.decay90 * 2 + 1.2;
    await pg.evaluate(() => { window.__rec.blocks = []; window.__rec.on = true; });
    await press('Play');
    await pg.waitForTimeout(length * 1000 + 900);
    const r = await pg.evaluate((length) => {
      const { blocks, rate } = window.__rec; window.__rec.on = false;
      const x = new Float32Array(blocks.length * 128); blocks.forEach((b, i) => x.set(b, i * 128));
      const start = x.findIndex(v => Math.abs(v) > 1e-5);
      const s = x.subarray(start, start + Math.floor(length * rate));
      const w = Math.floor(rate * 0.01), env = [];
      for (let i = 0; i + w <= s.length; i += w) { let m = 0; for (let k = i; k < i + w; k++) m = Math.max(m, Math.abs(s[k])); env.push(m); }
      const peak = Math.max(...env), tail = env.slice(-20), sus = tail.reduce((a, v) => a + v, 0) / tail.length;
      const top = env.findIndex(v => v >= 0.9 * peak), max = env.indexOf(peak);
      const low = env.findIndex((v, i) => i > max && v <= sus + 0.1 * (peak - sus));
      const step = (from) => { let m = 0; for (let i = from + 1; i < s.length; i++) m = Math.max(m, Math.abs(s[i] - s[i - 1])); return m; };
      const steepest = step(s.length - 20 * w) / sus * peak;
      let clicks = 0; for (let i = 1; i < s.length; i++) if (Math.abs(s[i] - s[i - 1]) > 3 * steepest) clicks++;
      return { start, seconds: s.length / rate, attack90: top * 0.01, decay90: (low - max) * 0.01, sustain: sus / peak, clicks, worst: step(0) / steepest };
    }, length);
    await press('Stop'); await pg.waitForTimeout(1500);
    out.push({ name, label, want, ...r });
  }
  await ctx.close();
}));
await b.close(); srv.close();

const f = (x) => x.toFixed(2), fails = [];
console.log(`traits: brightness ${f(trait.brightness)}, saturation ${f(trait.saturation)}, lightness ${f(trait.lightness)}`);
for (const r of out) {
  console.log(`${r.name} ${r.label}`.padEnd(20), `rise ${f(r.attack90)} s (want ${f(r.want.attack90)})  fall ${f(r.decay90)} s (want ${f(r.want.decay90)})  sustain ${f(r.sustain)} (want ${f(r.want.sustain)})  clicks ${r.clicks} (steepest step ${r.worst.toFixed(1)}x the wave's)`);
  const tag = `${r.name}, ${r.label}`;
  if (r.start < 0 || !(r.seconds > 1)) { fails.push(`${tag}: silent`); continue; }
  // 50 ms: the 10 ms windows, and the wave's own period in them.
  if (Math.abs(r.attack90 - r.want.attack90) > 0.05) fails.push(`${tag}: rises in ${f(r.attack90)} s, want ${f(r.want.attack90)}`);
  if (Math.abs(r.decay90 - r.want.decay90) > 0.08) fails.push(`${tag}: falls in ${f(r.decay90)} s, want ${f(r.want.decay90)}`);
  if (Math.abs(r.sustain - r.want.sustain) > 0.05) fails.push(`${tag}: sustain ${f(r.sustain)} of the peak, want ${f(r.want.sustain)}`);
  if (r.clicks) fails.push(`${tag}: ${r.clicks} clicks`);
}
if (errs.length) fails.push(`page errors: ${errs.slice(0, 3).join(' | ')}`);
if (fails.length) { console.error('FAIL\n' + fails.join('\n')); process.exit(1); }
console.log('PASS');
