// In-app check for the Rack (PLAN 27): serves a built dist/ in headless Chromium at phone
// and desktop size, on the demo picture, and checks that
//   - every Rack patch sounds, and none is far louder or quieter than First Light
//   - the oscillators are silent while the Rack plays, and come back with a Classic patch
//   - Stop ends the sound
//   - the panel's instruments and sliders reach the Rack, fit 390 px, and are 44 px tall
//   node scripts/rack-app-check.mjs [distDir] [--shots dir]
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2), shotsAt = args.indexOf('--shots'), shots = shotsAt >= 0 ? args[shotsAt + 1] : null;
const dir = path.resolve(args.find((a, i) => !a.startsWith('--') && args[i - 1] !== '--shots') || 'dist');
const types = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json' };
const srv = http.createServer((q, s) => {
  let p = path.join(dir, decodeURIComponent(q.url.split('?')[0]));
  if (!fs.existsSync(p) || fs.statSync(p).isDirectory()) p = path.join(dir, 'index.html');
  s.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' });
  fs.createReadStream(p).pipe(s);
}).listen(0);
const url = `http://localhost:${srv.address().port}/`;
const patches = [...fs.readFileSync(new URL('../src/rack/patches.ts', import.meta.url), 'utf8').matchAll(/^  patch\('([^']+)'/gm)].map(m => m[1]);
if (patches.length < 8) throw new Error(`only ${patches.length} Rack patches found`);

const fails = [];
const expect = (ok, what) => { if (!ok) fails.push(what); return ok ? 'ok  ' : 'FAIL'; };

// Taps what reaches the speakers and what the Rack's worklet puts out, seeds Math.random,
// and notes what the worklet is told.
const hook = () => {
  let seed = 7919; Math.random = () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296;
  window.__m = { out: 0, rack: 0, n: 0 }; window.__sent = [];
  const conn = AudioNode.prototype.connect, taps = new WeakMap();
  const tap = (node, key) => {
    const c = node.context, t = c.createScriptProcessor(4096, 2, 2);
    t.onaudioprocess = e => { let s = 0; for (const ch of [0, 1]) for (const v of e.inputBuffer.getChannelData(ch)) s += v * v; window.__m[key] += s / 8192; if (key === 'out') window.__m.n++; };
    const mute = c.createGain(); mute.gain.value = 0; conn.call(t, mute); conn.call(mute, c.destination); conn.call(node, t);
  };
  AudioNode.prototype.connect = function (d, ...a) {
    const r = conn.call(this, d, ...a);
    if (d instanceof AudioDestinationNode && !taps.has(d)) { taps.set(d, 1); tap(this, 'out'); }
    if (this instanceof AudioWorkletNode && !taps.has(this)) { taps.set(this, 1); tap(this, 'rack'); }
    return r;
  };
  const post = MessagePort.prototype.postMessage;
  MessagePort.prototype.postMessage = function (m, ...a) { if (m?.set || m?.play) window.__sent.push(m.set ? { set: m.set } : { strikes: m.play.filter(e => e.strike).length }); return post.call(this, m, ...a); };
};

const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
async function open(width, height) {
  const ctx = await b.newContext({ viewport: { width, height }, deviceScaleFactor: shots ? 2 : 1, hasTouch: width < 600 });
  await ctx.addInitScript(hook);
  const pg = await ctx.newPage(); pg.on('pageerror', e => fails.push(`${width} px: ${e.message}`));
  await pg.goto(url, { waitUntil: 'load' });
  const tap = pg.getByText('Tap to play'); await tap.waitFor(); await tap.click({ force: true }); await pg.waitForTimeout(800);
  await pg.evaluate(() => document.querySelector('button[title="Optical Settings"]').click());
  await pg.waitForFunction(() => [...document.querySelectorAll('select')].some(s => s.options[0]?.textContent.startsWith('Select a Patch')));
  return pg;
}
const pick = (pg, name) => pg.evaluate(n => {
  const s = [...document.querySelectorAll('select')].find(x => x.options[0]?.textContent.startsWith('Select a Patch'));
  Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(s, [...s.options].find(o => o.textContent.trim() === n).value);
  s.dispatchEvent(new Event('change', { bubbles: true }));
}, name);
const listen = async (pg, ms) => {
  await pg.evaluate(() => { window.__m = { out: 0, rack: 0, n: 0 }; window.__sent.length = 0; }); await pg.waitForTimeout(ms);
  return pg.evaluate(() => ({ out: 10 * Math.log10(window.__m.out / Math.max(1, window.__m.n) + 1e-12), rack: 10 * Math.log10(window.__m.rack / Math.max(1, window.__m.n) + 1e-12), strikes: window.__sent.reduce((k, m) => k + (m.strikes ?? 0), 0) }));
};

// Two pages share the patches, so the check stays short.
const heard = {};
await Promise.all([0, 1].map(async half => {
  const pg = await open(1000, 700);
  if (!half) { await pick(pg, 'First Light'); await pg.waitForTimeout(1500); heard['First Light'] = await listen(pg, 6000); }
  if (half) {
    // From a patch whose own tail is short: a held ladder's echo and reverb ring past 9 s.
    await pick(pg, 'Music Box Weather'); await pg.waitForTimeout(8500);
    await pick(pg, 'Glass Cathedral'); await pg.waitForTimeout(6000);
    const classic = await listen(pg, 3000);
    console.log(` ${expect(classic.out > -60 && classic.rack < -80, `a Classic patch after the Rack: out ${classic.out.toFixed(0)}, rack ${classic.rack.toFixed(0)}`)} back to a Classic patch: ${classic.out.toFixed(1)} dB out, Rack at ${classic.rack.toFixed(0)}`);
  }
  for (const name of patches.filter((_, i) => i % 2 === half)) { await pick(pg, name); await pg.waitForTimeout(2500); heard[name] = await listen(pg, 6000); }
  if (half) {
    await pick(pg, patches[0]); await pg.waitForTimeout(1500);
    await pg.evaluate(() => (document.querySelector('button[title="Stop"]') ?? document.querySelector('button[title="Pause"]') ?? document.querySelector('button[title="Play"]')).click());
    await pg.waitForTimeout(1500); const stopped = await listen(pg, 1500);
    console.log(` ${expect(stopped.out < -70, `after Stop: ${stopped.out.toFixed(0)} dB`)} after Stop: ${stopped.out.toFixed(0)} dB`);
  }
  await pg.context().close();
}));
const ref = heard['First Light'].out;
console.log(`patch              output, dB   strikes in 6 s   (First Light ${ref.toFixed(1)})`);
for (const name of patches) {
  const h = heard[name];
  console.log(` ${expect(Math.abs(h.out - ref) < 9 && h.rack > -60, `${name}: ${h.out.toFixed(1)} dB against ${ref.toFixed(1)}`)} ${name.padEnd(18)} ${h.out.toFixed(1)}   ${h.strikes}`);
}

for (const [width, height] of [[390, 844], [1440, 900]]) {
  const pg = await open(width, height); await pick(pg, 'Low Gate Garden');
  const panel = pg.getByTestId('rack'); await panel.scrollIntoViewIfNeeded(); await pg.waitForTimeout(600);
  await panel.evaluate(p => [...p.querySelectorAll('[role=radio]')].find(x => x.textContent === 'Bell').click());
  await panel.evaluate(p => { const s = p.querySelector('[aria-label="Rack tone"]'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(s, '0.9'); s.dispatchEvent(new Event('input', { bubbles: true })); });
  await pg.waitForTimeout(400);
  const got = await pg.evaluate(() => window.__sent.filter(m => m.set).at(-1)?.set);
  await panel.evaluate(p => p.querySelector('[aria-label="Add cable to Rack"]').click()); await pg.waitForTimeout(200);
  await panel.evaluate(p => { const s = p.querySelector('[aria-label="Rack cable 1"] [aria-label=To]'); Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(s, 'echo'); s.dispatchEvent(new Event('change', { bubbles: true })); });
  await pg.waitForTimeout(200);
  const cables = await pg.evaluate(() => window.__sent.filter(m => m.set).at(-1)?.set.cables);
  expect(cables?.length === 1 && cables[0].from === 'slow' && cables[0].to === 'echo', `${width} px: a cable added in the panel reached the Rack as ${JSON.stringify(cables)}`);
  const box = await panel.evaluate(p => ({ over: p.scrollWidth - p.clientWidth, small: [...p.querySelectorAll('button,select')].filter(x => x.getBoundingClientRect().height < 43.5).length, right: p.getBoundingClientRect().right, cut: [...[...p.querySelectorAll('span,button')].filter(x => x.scrollWidth > x.clientWidth + 1 && x.clientWidth > 0 && getComputedStyle(x).display !== 'inline').map(x => x.textContent), ...[...p.querySelectorAll('select')].filter(x => { const c = getComputedStyle(x), g = document.createElement('canvas').getContext('2d'); g.font = `${c.fontWeight} ${c.fontSize} ${c.fontFamily}`; return g.measureText(x.selectedOptions[0].textContent.toUpperCase()).width + 20 > x.clientWidth - parseFloat(c.paddingLeft) - parseFloat(c.paddingRight); }).map(x => x.selectedOptions[0].textContent)] }));
  console.log(` ${expect(got?.model === 'bell' && got.tone === 0.9 && box.over <= 0 && !box.small && box.right <= width && !box.cut.length, `${width} px panel: ${JSON.stringify({ ...box, model: got?.model, tone: got?.tone })}`)} the panel at ${width} px: sets the Rack, plugs and unplugs a cable, nothing cut off, nothing under 44 px`);
  if (shots) { fs.mkdirSync(shots, { recursive: true }); await pg.screenshot({ path: path.join(shots, `rack-${width}.png`) }); await pg.getByTestId('rack-cables').scrollIntoViewIfNeeded(); await pg.waitForTimeout(400); await pg.screenshot({ path: path.join(shots, `cables-${width}.png`) }); }
  await panel.evaluate(p => p.querySelector('[aria-label="Unplug Rack cable 1"]').click()); await pg.waitForTimeout(200);
  expect(await pg.evaluate(() => window.__sent.filter(m => m.set).at(-1)?.set.cables.length === 0), `${width} px: the cable stays plugged in`);
  await pg.context().close();
}
await b.close(); srv.close();
if (fails.length) { console.error('\nFAILED\n' + fails.map(f => ' - ' + f).join('\n')); process.exit(1); }
console.log('\nall ok');
