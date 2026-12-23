// Check for PLAN 2 (roadmap 1.04): a bad formula must not stop the scanner.
//   1. src/lib/scanFormula.ts takes every formula that ships in src/presets, and gives the
//      same positions as the plain function; and it turns down a list of bad ones.
//   2. In a built dist/ in headless Chromium, on a 1440 px desktop and a 390 px phone:
//      bad formulas are typed into the X formula while the scanner plays. For each, the
//      scan frames (calls to a voice's pan) and the different places the first point is
//      drawn at are counted until there are three of each, or ten seconds have gone, and
//      the message under the box is read. The page is served with a policy that forbids
//      turning text into code (PLAN 14a), as it may be once 1.40 ships.
// The app part also runs on a build of main for the "before" numbers.
//   node scripts/formula-check.mjs [distDir] [--shots dir]
import { createRequire } from 'node:module';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { load } from './patch-app.mjs';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const esbuild = require('esbuild');

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const shotsAt = args.indexOf('--shots'), shots = shotsAt >= 0 ? path.resolve(args[shotsAt + 1]) : null;
const dir = path.resolve(args.find((a, i) => !a.startsWith('--') && args[i - 1] !== '--shots') || 'dist');
const fails = [];

// 1. The module.
const built = await esbuild.build({ entryPoints: [path.join(root, 'src/lib/scanFormula.ts')], bundle: true, write: false, format: 'esm' });
const { ScanFormula } = await import('data:text/javascript;base64,' + Buffer.from(built.outputFiles[0].text).toString('base64'));
const { SCAN_PRESETS, PATCHES } = load('presets/index.ts');
const shipped = [...new Set([...SCAN_PRESETS, ...PATCHES.map(p => p.settings)].flatMap(p => [p.formulaX, p.formulaY]))];
if (shipped.length < 80) fails.push(`only ${shipped.length} formulas found in src/presets (the check is broken)`);
const start = (_t, i, n, w) => i / n * w;
let worst = 0;
for (const text of shipped) {
  const f = new ScanFormula(start), why = f.set(text);
  if (why) { fails.push(`shipped formula turned down: ${text} (${why})`); continue; }
  if (text.includes('random')) continue;
  const plain = new Function('t', 'i', 'n', 'w', 'h', 'Math', `return ${text}`);
  for (let t = 0; t < 120; t += 0.731) {
    const got = f.positions(t, 16, 320, 180, e => fails.push(`shipped formula dropped at t=${t}: ${text} (${e})`));
    got.forEach((v, i) => { worst = Math.max(worst, Math.abs(v - Math.fround(plain(t, i, 16, 320, 180, Math)))); });
  }
}
if (worst > 0) fails.push(`shipped formulas moved by up to ${worst} px`);
console.log(`module         ${shipped.length} shipped formulas taken, largest difference ${worst} px`);
for (const text of ['', ' ', 'wi', 'w/', 'w +* 2', 'Math.sin', 'undefined', '"5"', 'i < 3', 'NaN', 'w/0', 'Math.sqrt(-1 - t)', 'null.x']) {
  const f = new ScanFormula(start);
  if (!f.set(text)) fails.push(`module took the bad formula "${text}"`);
  if (f.positions(1, 16, 320, 180, () => {})[8] !== 160) fails.push(`module stopped playing the last good formula after "${text}"`);
}
// One point without a number holds its place; the other fifteen carry on.
for (const [text, first] of [['i ? w/2 : 0/0', 0], ['w/i', Infinity], ['w/2;', 160]]) {
  const f = new ScanFormula(start);
  const why = f.set(text), at = f.positions(1, 16, 320, 180, () => {});
  if (why || at[0] !== first) fails.push(`"${text}": ${why ?? `first point at ${at[0]}, not ${first}`}`);
}

// 2. The app.
const types = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json' };
const srv = http.createServer((q, s) => {
  let p = path.join(dir, decodeURIComponent(q.url.split('?')[0]));
  if (!fs.existsSync(p) || fs.statSync(p).isDirectory()) { if (path.extname(p)) { s.writeHead(404); return s.end(); } p = path.join(dir, 'index.html'); }
  // The page may not turn text into code: without 'unsafe-eval', `new Function` throws.
  s.writeHead(200, { 'content-security-policy': "script-src * data: blob: 'unsafe-inline'", 'content-type': types[path.extname(p)] || 'application/octet-stream' });
  fs.createReadStream(p).pipe(s);
}).listen(0);
const url = `http://localhost:${srv.address().port}/`;

const hook = () => {
  let seed = 7919;
  Math.random = () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296;
  const m = window.__scan = {
    pans: new Map(), places: new Set(), failNext: 0,
    get frames() { return [...this.pans.values()].sort((a, b) => b - a)[3] ?? 0; },
  };
  // A scan frame sets the pan of every voice that is on. The drone has panners too, one or
  // two, so the frames are the calls on the fourth most-set pan.
  const pans = new WeakSet(), pan = Object.getOwnPropertyDescriptor(StereoPannerNode.prototype, 'pan').get;
  Object.defineProperty(StereoPannerNode.prototype, 'pan', { get() { const p = pan.call(this); pans.add(p); return p; } });
  const target = AudioParam.prototype.setTargetAtTime;
  AudioParam.prototype.setTargetAtTime = function (...a) {
    if (pans.has(this)) m.pans.set(this, (m.pans.get(this) ?? 0) + 1);
    return target.apply(this, a);
  };
  // A machine with few cores starts in performance mode, which draws the line another way.
  Object.defineProperty(navigator, 'hardwareConcurrency', { get: () => 8 });
  // The scan line starts at the first point.
  const move = Path2D.prototype.moveTo;
  Path2D.prototype.moveTo = function (x, y) { m.places.add(Math.round(x)); return move.call(this, x, y); };
  const read = CanvasRenderingContext2D.prototype.getImageData;
  CanvasRenderingContext2D.prototype.getImageData = function (...a) {
    if (m.failNext > 0) { m.failNext--; throw new Error('injected frame fault'); }
    return read.apply(this, a);
  };
};

// Types a key every 30 ms from inside the page. Playwright's own typing waits for frames,
// which on a slow machine puts each key further apart than the box's 400 ms pause.
const type = (box, text) => box.evaluate(async (el, text) => {
  const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set;
  for (let i = 1; i <= text.length; i++) {
    set.call(el, text.slice(0, i));
    el.dispatchEvent(new InputEvent('input', { bubbles: true }));
    await new Promise(r => setTimeout(r, 30));
  }
}, text);

const GOOD = '(t * 90 + i * 20) % w';
// The scan is moving once it has made this many frames, at as many different places.
const MOVING = 3;
const CASES = [
  ['wi', 'wi'],
  ['half typed', 'w/2 + Math.sin(t'],
  ['no number', 'w * (0 / 0)'],
  ['a function', 'Math.sin'],
  // Passes its try (0, 3 and 5 are the tenths it is tried at), then has no number.
  ['fails later', 'Math.abs(Math.floor(t * 10) % 7 - 1.5) < 1 || Math.floor(t * 10) % 7 == 4 || Math.floor(t * 10) % 7 == 6 ? 0/0 : (t * 90) % w'],
];
const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
const out = {};
// The desktop and the phone run side by side, their cases one after another.
await Promise.all([
  ['desktop', { viewport: { width: 1440, height: 900 } }],
  ['phone', { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }],
].map(async ([name, o]) => {
  // Each case gets its own page: on main the first bad formula stops the scanner for good.
  // Both screens get `wi` and the frame fault; the other cases are shared out between them.
  for (const [label, text] of [...CASES.filter((_, i) => !i || (i % 2 === 0) === (name === 'desktop')), ['frame fault', null], ...(name === 'desktop' ? [['wi, on steps', 'wi']] : [])]) {
    const ctx = await b.newContext(o);
    await ctx.addInitScript(hook);
    const pg = await ctx.newPage();
    await pg.goto(url, { waitUntil: 'networkidle' }); await pg.waitForTimeout(1500);
    const press = async (title) => {
      const r = await pg.locator(`button[title="${title}"]`).first().boundingBox();
      const at = [r.x + r.width / 2, r.y + r.height / 2];
      await (o.hasTouch ? pg.touchscreen.tap(...at) : pg.mouse.click(...at));
    };
    await press('Reset Optical Synth'); await pg.waitForTimeout(500);
    await pg.evaluate(() => document.querySelector('button[title="Optical Settings"]').click()); await pg.waitForTimeout(700);
    const picture = (sat) => pg.evaluate((sat) => {
      const c = document.createElement('canvas'); c.width = 320; c.height = 180; const x = c.getContext('2d');
      for (let i = 0; i < 320; i++) { x.fillStyle = `hsl(${i * 360 / 320}, ${sat}%, 50%)`; x.fillRect(i, 0, 1, 180); }
      return c.toDataURL('image/png').split(',')[1];
    }, sat).then(b64 => Buffer.from(b64, 'base64'));
    await pg.setInputFiles('#image-input-settings', { name: 'card.png', mimeType: 'image/png', buffer: await picture(80) });
    await pg.waitForTimeout(700);
    await pg.evaluate(() => document.querySelector('button[title="Play"]').click()); await pg.waitForTimeout(1000);
    const box = pg.locator('section', { hasText: 'Mathematical Path Editor' }).last().locator('textarea').first();
    const count = async () => {
      await pg.evaluate(() => { const m = window.__scan; m.pans.clear(); m.places.clear(); });
      // A slow machine draws a frame or two a second, so give a moving scan the time it needs.
      const t0 = Date.now(), moving = ([f, p]) => window.__scan.frames >= f && window.__scan.places.size >= p;
      await pg.waitForFunction(moving, [MOVING, MOVING], { timeout: 10_000, polling: 100 }).catch(() => {});
      const s = (Date.now() - t0) / 1000;
      return pg.evaluate((s) => ({ frames: window.__scan.frames, places: window.__scan.places.size, s }), s);
    };
    const message = () => box.evaluate(el => {
      const p = document.getElementById(el.getAttribute('aria-describedby'));
      return p ? { text: p.textContent, fits: p.scrollWidth <= p.clientWidth && p.getBoundingClientRect().right <= innerWidth } : null;
    });
    // With the Step Sequencer on, a timer runs the scan, once a step, not the frames.
    if (label.endsWith('steps')) await pg.locator('section', { hasText: 'Step Sequencer' }).last().getByRole('button', { name: 'Disabled' }).evaluate(el => el.click());
    await box.fill(GOOD); await pg.waitForTimeout(900);
    const r = { before: await count() };
    if (text === null) {
      // The scanner's first three reads of a new picture throw. It is read while playing (1.63);
      // a build that stops for a new picture reads it at Play.
      await pg.evaluate(() => { window.__scan.failNext = 3; });
      await pg.setInputFiles('#image-input-settings', { name: 'card2.png', mimeType: 'image/png', buffer: await picture(60) });
      await pg.waitForTimeout(700);
      await pg.evaluate(() => document.querySelector('button[title="Play"]')?.click());
    } else await type(box, text);
    await pg.waitForTimeout(1000);
    r.after = await count(); r.message = await message();
    if (text === null && await pg.evaluate(() => window.__scan.failNext) === 3) fails.push(`${name}: the frame fault never happened (the check is broken)`);
    if (shots && label === 'wi') {
      fs.mkdirSync(shots, { recursive: true });
      await box.evaluate(el => el.scrollIntoView({ block: 'center' }));
      await pg.waitForTimeout(300);
      await pg.screenshot({ path: path.join(shots, `formula-${name}.png`) });
    }
    await box.fill(GOOD); await pg.waitForTimeout(900);
    r.fixed = await count(); r.cleared = !(await message());
    out[`${name}, ${label}`] = r;
    await ctx.close();
  }
}));
await b.close(); srv.close();

for (const [k, r] of Object.entries(out)) {
  const s = c => `${c.frames} frames, ${c.places} places in ${c.s.toFixed(1)} s`;
  console.log(`${k.padEnd(22)} before: ${s(r.before)}  bad: ${s(r.after)}  put right: ${s(r.fixed)}  message: ${r.message?.text ?? 'none'}`);
  if (r.before.frames < MOVING || r.before.places < MOVING) { fails.push(`${k}: the scan wasn't moving before (the check is broken)`); continue; }
  for (const [when, c] of [['with the bad formula in', r.after], ['after it was put right', r.fixed]]) {
    if (c.frames < MOVING || c.places < MOVING) fails.push(`${k}: the scan stopped ${when} (${s(c)})`);
  }
  if (!k.endsWith('frame fault')) {
    if (!r.message) fails.push(`${k}: no message under the formula`);
    else if (!r.message.fits) fails.push(`${k}: the message is cut off`);
  }
  if (!r.cleared) fails.push(`${k}: the message stayed after the formula was put right`);
}
if (fails.length) { console.error('FAIL\n' + [...new Set(fails)].slice(0, 40).join('\n')); process.exit(1); }
console.log('PASS');
