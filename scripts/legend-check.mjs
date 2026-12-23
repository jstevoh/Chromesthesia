// Check for the legend and the note names on the picture (PLAN 14n, roadmap 1.31).
//   wheel   - every hue, for every scale and root: the note the wheel shows is the note the
//             scan loop's own functions play
//   words   - "higher" and "louder" say what the mapping does, height included
//   fit     - on a desktop, two phones and a phone on its side: the legend is on the screen,
//             (after the hints on a short one), clear of header, footer and first-visit hints, nothing cut, 44 px targets
//   names   - each name drawn is a note an oscillator was just sent to; none overlap; none
//             on points over black, which are silent
//   closed  - names off and legend closed both work, and are remembered
//   node scripts/legend-check.mjs [distDir] [--shots dir]        (about a minute and a half)
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const esbuild = require('esbuild');
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const si = args.indexOf('--shots');
const shots = si >= 0 ? args[si + 1] : null;
const dir = path.resolve(args.find((a, i) => !a.startsWith('--') && (si < 0 || i !== si + 1)) || 'dist');
const root = path.resolve(import.meta.dirname, '..');
const fails = [], out = {};

// ---------- The wheel and the words, against the scan loop's own functions ----------
const js = esbuild.buildSync({
  stdin: { contents: `export * from './src/lib/perceptual'; export * from './src/legend/noteLegend';`, resolveDir: root, loader: 'ts' },
  bundle: true, write: false, format: 'esm', platform: 'neutral',
}).outputFiles[0].text;
const P = await import('data:text/javascript;base64,' + Buffer.from(js).toString('base64'));
let hues = 0, wrong = 0;
for (const steps of [null, ...Object.values(P.SCALES)]) for (let rootPc = 0; rootPc < 12; rootPc++) {
  const scale = steps && steps.map(s => (s + rootPc) % 12).sort((a, b) => a - b);
  const arcs = P.hueArcs(rootPc, scale);
  for (let k = 0; k < 360; k++) {
    const hue = (k + 0.37) / 360; // off the borders, where two notes are equally near
    let { freq } = P.voiceFrequency({ mode: 'octaves', i: k % 16, n: 16, baseFreq: 110, freqRange: 880, freqMod: 200, pitchModSemis: 12, trait: hue, traitIsHue: true, hasHue: true, rootPc, prevOffset: null });
    if (scale) freq = P.quantizeFrequency(freq, scale);
    hues++;
    if (P.arcAt(arcs, hue)?.note !== P.noteName(freq).replace(/-?\d+$/, '')) wrong++;
  }
}
out.wheel = { hues, wrong };
if (wrong) fails.push(`wheel: ${wrong} of ${hues} hues show another note than they play`);
if (P.noteName(440) !== 'A4' || P.noteName(261.63) !== 'C4') fails.push(`440 Hz is called ${P.noteName(440)}, 261.63 Hz ${P.noteName(261.63)}`);
const say = (frequency, more = {}) => P.describeSound({ mappings: [{ frequency, amplitude: 'brightness' }], enabled: [true], pitchMode: 'octaves', pitchModSemis: 12, freqMod: 200, freqRange: 880, hueWheel: 'even', ...more });
out.words = { hue: say('hue').pitch, y: say('y').pitch, height: say('height', { pitchMode: 'picture' }).pitch, x: say('x').pitch, brightness: say('brightness').pitch, still: say('x', { pitchModSemis: 0 }).pitch };
if (out.words.y !== 'Lower down is higher' || out.words.height !== 'Higher up is higher' || say('hue').kind !== 'wheel' || say('hue', { pitchMode: 'linear' }).kind !== 'ramp' || say('x', { pitchModSemis: 0 }).kind !== 'still') fails.push(`words: ${JSON.stringify(out.words)}`);

// ---------- The built app ----------
const types = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.svg': 'image/svg+xml', '.png': 'image/png' };
const srv = http.createServer((q, s) => {
  let p = path.join(dir, decodeURIComponent(q.url.split('?')[0]));
  if (!fs.existsSync(p) || fs.statSync(p).isDirectory()) { if (path.extname(p)) { s.writeHead(404); return s.end(); } p = path.join(dir, 'index.html'); }
  s.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' });
  fs.createReadStream(p).pipe(s);
}).listen(0);
const url = `http://localhost:${srv.address().port}/`;

// Keeps each frame of names drawn, with the notes the oscillators had been sent to by then.
const hook = () => {
  const NOTES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  const name = (f) => { const m = Math.round(69 + 12 * Math.log2(f / 440)); return NOTES[((m % 12) + 12) % 12] + (Math.floor(m / 12) - 1); };
  const sent = []; window.__frames = [];
  const make = AudioContext.prototype.createOscillator;
  AudioContext.prototype.createOscillator = function () {
    const o = make.call(this), mine = [], set = o.frequency.setTargetAtTime.bind(o.frequency); sent.push(mine);
    const note = (v) => { mine.unshift(v); mine.length = Math.min(mine.length, 8); };
    o.frequency.setTargetAtTime = (v, t, c) => { note(v); return set(v, t, c); };
    // A voice's first note is not glided to but there at once (startAt in src/audio/scannerEnvelope.ts).
    const value = Object.getOwnPropertyDescriptor(AudioParam.prototype, 'value');
    Object.defineProperty(o.frequency, 'value', { get: () => value.get.call(o.frequency), set: (v) => { note(v); value.set.call(o.frequency, v); } });
    return o;
  };
  const p = CanvasRenderingContext2D.prototype, { clearRect, roundRect, fillText } = p;
  const names = (c) => c.canvas.dataset?.testid === 'note-names';
  p.clearRect = function (...a) { if (names(this)) { window.__frames.push([]); if (window.__frames.length > 400) window.__frames.shift(); } return clearRect.apply(this, a); };
  p.roundRect = function (...a) { if (names(this)) window.__frames.at(-1).push({ x: a[0], y: a[1], w: a[2], h: a[3] }); return roundRect.apply(this, a); };
  p.fillText = function (t, ...a) { if (names(this)) Object.assign(window.__frames.at(-1).at(-1), { t, sent: sent.some(s => s.some(v => name(v) === t)) }); return fillText.call(this, t, ...a); };
};
const layout = (pg) => pg.evaluate(() => {
  const box = (e) => { if (!e) return null; const b = e.getBoundingClientRect(); return { left: b.left, top: b.top, right: b.right, bottom: b.bottom }; };
  const l = document.querySelector('[data-testid="sound-legend"]');
  return {
    legend: box(l), header: box(document.querySelector('header')), footer: box(document.querySelector('footer')), hints: box(document.querySelector('[data-testid="first-hints"]')),
    words: l && [...l.querySelectorAll('p')].map(e => e.textContent), wheel: l?.querySelector('svg[role=img]')?.getAttribute('aria-label'),
    cut: l ? [l, ...l.querySelectorAll('p, button')].filter(e => e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 1).length : 0,
    small: l ? [...l.querySelectorAll('button')].filter(e => { const b = e.getBoundingClientRect(); return b.width < 43.9 || b.height < 43.9; }).length : 0,
  };
});
const frames = async (pg, ms) => { await pg.evaluate(() => { window.__frames.length = 0; }); await pg.waitForFunction((ms) => { window.__since ??= performance.now(); const t = performance.now() - window.__since; return (t > ms && window.__frames.filter(f => f.length).length > 5) || t > ms * 4; }, ms, { polling: 200 }); return pg.evaluate(() => { delete window.__since; return window.__frames.slice(); }); };
const over = (a, b) => a && b && a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5;
const asBox = (r) => ({ left: r.x, top: r.y, right: r.x + r.w, bottom: r.y + r.h });
const click = (pg, sel) => pg.evaluate((s) => { const e = document.querySelector(s); e?.click(); return !!e; }, sel);

const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
const phone = { isMobile: true, hasTouch: true };
const screens = {
  desktop: { viewport: { width: 1440, height: 900 } },
  phone: { viewport: { width: 390, height: 844 }, ...phone },
  safari: { viewport: { width: 390, height: 664 }, ...phone }, // an iPhone with the browser's bars up
  sideways: { viewport: { width: 844, height: 390 }, ...phone },
};
async function visit(name, o) {
  const ctx = await b.newContext({ ...o, deviceScaleFactor: shots ? 2 : 1 }); await ctx.addInitScript(hook);
  const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  const short = o.viewport.height < 750;
  const fail = (s) => fails.push(`${name}: ${s}`), r = out[name] = {};
  const shot = async (n) => { if (shots) await pg.screenshot({ path: path.join(shots, `${name}-${n}.png`) }); };
  const fits = (l, when) => {
    if (!l.legend) return fail(`no legend ${when}`);
    if (l.legend.left < 0 || l.legend.right > o.viewport.width || l.legend.top < 0 || l.legend.bottom > o.viewport.height) fail(`legend off the screen ${when}: ${JSON.stringify(l.legend)}`);
    for (const k of ['header', 'footer', 'hints']) if (over(l.legend, l[k])) fail(`legend over the ${k} ${when}`);
    if (l.cut || l.small) fail(`legend ${when}: ${l.cut} parts cut off, ${l.small} buttons under 44 px`);
  };
  const judge = (fs, when) => {
    const all = fs.flat(), s = { frames: fs.length, names: all.length, notSent: all.filter(n => !n.sent).length, overlaps: 0 };
    for (const f of fs) for (let i = 0; i < f.length; i++) for (let j = 0; j < i; j++) if (over(asBox(f[i]), asBox(f[j]))) s.overlaps++;
    if (!s.names) fail(`no note names ${when}`);
    if (s.notSent) fail(`${s.notSent} of ${s.names} names are not a note being played ${when}`);
    if (s.overlaps) fail(`${s.overlaps} names overlap ${when}`);
    return s;
  };

  await pg.goto(url); await pg.waitForTimeout(2000); await shot('1-start');
  if ((await layout(pg)).legend) fail('the legend is up beside "Tap to play"');
  await click(pg, '[data-testid="tap-to-play"]'); await pg.waitForTimeout(1500);
  r.hints = await layout(pg); if (short) { if (r.hints.legend) fail('the legend crowds the hints on a short screen'); } else fits(r.hints, 'with the hints'); r.names = judge(await frames(pg, 3000), 'with the hints'); await shot('2-hints');
  const covered = (await pg.evaluate(() => window.__frames)).flat().filter(n => over(asBox(n), r.hints.legend) || over(asBox(n), r.hints.hints) || over(asBox(n), r.hints.header)).length;
  if (covered) fail(`${covered} names under the legend, hints or header`);

  // A picture black on its left half: the points there are silent, so they have no name.
  const half = await pg.evaluate(() => { const c = document.createElement('canvas'); c.width = 320; c.height = 180; const x = c.getContext('2d'); x.fillRect(0, 0, 320, 180); x.fillStyle = '#ffd040'; x.fillRect(160, 0, 160, 180); return c.toDataURL().split(',')[1]; });
  await pg.setInputFiles('[data-testid="first-hints"] input[type=file]', { name: 'half.png', mimeType: 'image/png', buffer: Buffer.from(half, 'base64') });
  await pg.waitForTimeout(1500);
  const dark = await frames(pg, 2000); r.half = judge(dark, 'on the half-black picture'); await shot('3-half');
  r.half.onBlack = dark.flat().filter(n => n.x + n.w < o.viewport.width / 2 - 12).length;
  if (r.half.onBlack) fail(`${r.half.onBlack} names on silent points`);
  r.closed = await layout(pg);
  if (name !== 'sideways') fits(r.closed, 'with the hints closed');
  else {
    // Too low for both the legend and a picture: it starts as its button, and opens when asked.
    const btn = await pg.evaluate(() => { const b = document.querySelector('[data-testid="legend-open"]')?.getBoundingClientRect(); return b ? { left: b.left, top: b.top, right: b.right, bottom: b.bottom } : null; });
    if (r.closed.legend || !btn || over(btn, r.closed.header) || over(btn, r.closed.footer)) fail(`legend's button: ${JSON.stringify(btn)}`);
    await click(pg, '[data-testid="legend-open"]'); await pg.waitForTimeout(300);
    const l = (await layout(pg)).legend;
    if (!l || l.bottom > o.viewport.height) fail(`legend opened to ${JSON.stringify(l)}`);
  }

  await click(pg, '[data-testid="sound-legend"] [role=switch]'); await pg.waitForTimeout(300);
  if ((await frames(pg, 600)).flat().length) fail('names still drawn when switched off');
  await click(pg, '[data-testid="sound-legend"] button[aria-label="Close the legend"]'); await pg.waitForTimeout(300);
  await pg.reload(); await pg.waitForTimeout(1500);
  // The first picture of a later visit is random and may be playing already.
  if (!(await pg.evaluate(() => !!document.querySelector('[data-testid="legend-open"], [data-testid="sound-legend"]')))) { await click(pg, 'button[title="Play"]'); await pg.waitForTimeout(1000); }
  r.later = await pg.evaluate(() => { const e = document.querySelector('[data-testid="legend-open"]')?.getBoundingClientRect(); return { legend: !!document.querySelector('[data-testid="sound-legend"]'), names: !!document.querySelector('[data-testid="note-names"]'), button: e ? Math.min(e.width, e.height) : 0 }; });
  if (r.later.legend || r.later.names || r.later.button < 43.9) fail(`closed legend on the next visit: ${JSON.stringify(r.later)}`);
  await shot('4-closed');
  if (errs.length) fail(`page errors: ${errs.slice(0, 3).join(' | ')}`);
  await ctx.close();
}
// Nothing here is timed, so the screens can share the machine.
await Promise.all(Object.entries(screens).map(([name, o]) => visit(name, o).catch((e) => fails.push(`${name}: ${e.message.split('\n')[0]}`))));
await b.close(); srv.close();
console.log(JSON.stringify(out, (k, v) => typeof v === 'number' ? Math.round(v * 10) / 10 : v, 1));
if (fails.length) { console.error('FAIL\n' + fails.join('\n')); process.exit(1); }
console.log('PASS');
