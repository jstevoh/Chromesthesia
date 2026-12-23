// In-app check for PLAN 4 (roadmap 1.05): a patch plays its own effect settings, not the
// effects' defaults. Serves a built dist/ in headless Chromium and, for every patch in
// src/App.tsx:
//   panel    the Effects Chain sliders show the patch's settings
//   audio    the nodes built for them hold what those settings mean: the reverb's length,
//            the cascade's delay and the texture filter's cutoff
//   switch   picking the patch while another one plays gives the same nodes as picking it
//            stopped and pressing Play
//   others   changing one of the drone's effects leaves the patch's nodes alone
// and, on a desktop and a phone, that the effect selectors of the scanner, the drone and
// the sequencer start a new effect from its defaults and keep the current one's settings.
// The same script runs on a build of main for the "before" numbers.
//   node scripts/patch-effects-check.mjs [distDir] [--json out.json]
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const ts = require('typescript');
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

// The patches and the effects' parameters, read from App.tsx as they ship.
const app = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '../src/App.tsx'), 'utf8');
const literal = (name) => {
  const at = app.search(new RegExp(`^const ${name}\\b`, 'm')), end = app.slice(at).search(/^[\]}];/m);
  if (at < 0 || end < 0) throw new Error(`${name} not found in src/App.tsx`);
  return app.slice(at, at + end + 2);
};
// First Light, the first visit's patch, and the Rack's have modules of their own that PATCHES imports.
const source = (file) => fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '../src', file), 'utf8').replace(/^import .*$/gm, '').replace(/^export /gm, '');
const firstLight = source('firstRun/firstLight.ts'), rack = source('rack/patches.ts');
const icons = [...new Set([...(literal('PATCHES') + firstLight).matchAll(/icon: (\w+)/g), ...rack.matchAll(/^  patch\(.*, (\w+),$/gm)].map(m => m[1]))];
const { PATCHES, EFFECT_PARAMS } = new Function(ts.transpile(
  `const SAMPLE_POINTS = 16; ${icons.map(i => `const ${i} = 0;`).join(' ')}\n${literal('EFFECT_PARAMS')}\n${firstLight}\n${rack}\n${literal('PATCHES')}\nreturn { PATCHES, EFFECT_PARAMS };`))();
const SLOTS = ['character', 'movement', 'diffusion', 'texture'];
const defaults = (e) => Object.fromEntries((EFFECT_PARAMS[e] || []).map(d => [d.id, d.default]));
const wanted = (patch) => SLOTS.map(k => {
  const effect = patch.settings[`${k}Effect`], given = patch.settings[`${k}Params`] || {};
  const all = { ...defaults(effect), ...given };
  return { effect, params: Object.fromEntries((EFFECT_PARAMS[effect] || []).map(d => [d.id, all[d.id]])) };
});

// Page hook: keeps every node that is made until it is disconnected. Math.random is
// seeded, so the first load is the same in every run.
const hook = () => {
  let seed = 7919;
  Math.random = () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296;
  const live = window.__live = new Set();
  for (const k of Object.getOwnPropertyNames(BaseAudioContext.prototype).filter(k => /^create(Gain|BiquadFilter|Delay|WaveShaper|Convolver|DynamicsCompressor|Oscillator|StereoPanner|BufferSource)$/.test(k))) {
    const make = BaseAudioContext.prototype[k];
    BaseAudioContext.prototype[k] = function (...a) { const n = make.apply(this, a); live.add(n); return n; };
  }
  const off = AudioNode.prototype.disconnect;
  AudioNode.prototype.disconnect = function (...a) { if (!a.length) live.delete(this); return off.apply(this, a); };
  window.__nodes = () => [...live].filter(n => !window.__base.has(n)).map(n => {
    const o = { node: n.constructor.name.replace('Node', '') };
    for (const p of ['gain', 'frequency', 'Q', 'delayTime', 'threshold', 'ratio', 'attack', 'release', 'pan']) if (n[p] instanceof AudioParam) o[p] = n[p].value;
    if (n instanceof WaveShaperNode && n.curve) o.slope = (n.curve[(n.curve.length >> 1) + 8] - n.curve[n.curve.length >> 1]) * n.curve.length / 16;
    if (n instanceof ConvolverNode && n.buffer) o.seconds = n.buffer.duration;
    return o;
  });
};

const ui = {
  click: (pg, title) => pg.evaluate(t => document.querySelector(`button[title="${t}"]`).click(), title),
  patch: (pg, i) => pg.evaluate(i => {
    const sel = [...document.querySelectorAll('select')].find(s => s.options[0]?.textContent.startsWith('Select a Patch'));
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(sel, String(i));
    sel.dispatchEvent(new Event('change', { bubbles: true }));
  }, i),
  // The four modules under the label `chain`: the slider values, in order.
  sliders: (pg, chain) => pg.evaluate(c => {
    const l = [...document.querySelectorAll('label')].find(e => e.textContent.trim() === c);
    return [...l.nextElementSibling.children].map(m => [...m.querySelectorAll('input[type=range]')].map(i => Number(i.value)));
  }, chain),
  pick: (pg, chain, slot, n) => pg.evaluate(([c, slot, n]) => {
    const l = [...document.querySelectorAll('label')].find(e => e.textContent.trim() === c);
    const b = l.nextElementSibling.children[slot].querySelectorAll('button')[n];
    b.click(); return b.textContent.trim().toLowerCase();
  }, [chain, slot, n]),
  slide: (pg, chain, slot, v) => pg.evaluate(([c, slot, v]) => {
    const l = [...document.querySelectorAll('label')].find(e => e.textContent.trim() === c);
    const i = l.nextElementSibling.children[slot].querySelector('input[type=range]');
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(i, String(v));
    i.dispatchEvent(new Event('input', { bubbles: true }));
  }, [chain, slot, v]),
};
const near = (a, b) => Math.abs(a - b) <= 1e-3 + 0.01 * Math.max(Math.abs(a), Math.abs(b));
const sameNodes = (a, b) => a.length === b.length && a.every((n, i) => Object.keys(n).every(k => typeof n[k] === 'number' ? near(n[k], b[i][k]) : n[k] === b[i][k]));
// In-place changes glide with a 0.1 s time constant; this is seven of them.
const SETTLE = 700;

const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
const errs = [];
const open = async (o, name) => {
  const ctx = await b.newContext(o); await ctx.addInitScript(hook);
  const pg = await ctx.newPage(); pg.on('pageerror', e => errs.push(`${name}: ${e.message}`));
  await pg.goto(url, { waitUntil: 'networkidle' }); await pg.waitForTimeout(1500);
  return pg;
};
const desktop = { viewport: { width: 1440, height: 900 } };
const phone = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };

// Patches sharing an effect type sit next to each other in this order, so "switch" covers both.
const order = PATCHES.map((_, i) => i).sort((x, y) => { const k = (i) => wanted(PATCHES[i]).map(w => w.effect).reverse().join(); return k(x) < k(y) ? -1 : 1; });
const LANES = 3, rows = [];
const lane = async (n) => {
  const size = Math.ceil(order.length / LANES), mine = order.slice(n * size, (n + 1) * size);
  const pg = await open(desktop, `patches ${n}`);
  await ui.click(pg, 'Optical Settings'); await pg.waitForTimeout(600);
  await ui.patch(pg, mine[0]);
  await ui.click(pg, 'Play'); await pg.waitForTimeout(1000);
  await ui.click(pg, 'Stop'); await pg.waitForTimeout(SETTLE);
  await pg.evaluate(() => { window.__base = new Set(window.__live); }); // no effect nodes are up while stopped
  for (const i of mine) {
    const r = { i, name: PATCHES[i].name, want: wanted(PATCHES[i]) }; rows.push(r);
    await ui.patch(pg, i); await pg.waitForTimeout(250);
    await ui.click(pg, 'Play'); await pg.waitForTimeout(SETTLE);
    r.sliders = await ui.sliders(pg, 'Effects Chain');
    r.fresh = await pg.evaluate(() => window.__nodes());
    await ui.click(pg, 'Stop'); await pg.waitForTimeout(250);
  }
  await ui.patch(pg, mine.at(-1)); await ui.click(pg, 'Play'); await pg.waitForTimeout(SETTLE);
  for (const i of mine) {
    await ui.patch(pg, i); await pg.waitForTimeout(SETTLE);
    rows.find(r => r.i === i).switched = await pg.evaluate(() => window.__nodes());
  }
  // The last patch is playing: put an effect on the drone and take it off again.
  await ui.click(pg, 'Drone Settings'); await pg.waitForTimeout(600);
  await ui.pick(pg, 'Drone Effects Chain', 0, 1); await pg.waitForTimeout(250);
  await ui.pick(pg, 'Drone Effects Chain', 0, 0); await pg.waitForTimeout(SETTLE);
  rows.find(r => r.i === mine.at(-1)).others = await pg.evaluate(() => window.__nodes());
  await pg.context().close();
};
const selectors = [];
const selectorRun = async (name, o) => {
  const pg = await open(o, name);
  for (const [panel, chain] of [['Optical Settings', 'Effects Chain'], ['Drone Settings', 'Drone Effects Chain'], ['Sequencer Settings', 'Sequencer Effects Chain']]) {
    await ui.click(pg, panel); await pg.waitForTimeout(600);
    for (let slot = 0; slot < 4; slot++) {
      const step = async (f) => { await f(); await pg.waitForTimeout(80); return (await ui.sliders(pg, chain))[slot]; };
      await step(() => ui.pick(pg, chain, slot, 2));
      let id; const picked = await step(async () => { id = await ui.pick(pg, chain, slot, 1); });
      await step(() => ui.slide(pg, chain, slot, 0.91));
      const again = await step(() => ui.pick(pg, chain, slot, 1));
      selectors.push({ name, chain, slot: SLOTS[slot], id, picked, again });
    }
  }
  await pg.context().close();
};
await Promise.all([...Array(LANES).keys()].map(lane));
await Promise.all([selectorRun('desktop', desktop), selectorRun('phone', phone)]);
await b.close(); srv.close();

const fails = [], tally = { panel: [0, 0], audio: [0, 0], switch: [0, 0], others: [0, 0], selectors: [0, 0] };
const count = (k, ok, msg) => { tally[k][1]++; if (ok) tally[k][0]++; else fails.push(`${k}: ${msg}`); };
const show = (x) => x === undefined ? 'none' : +x.toFixed(2);
rows.sort((x, y) => x.i - y.i);
for (const r of rows) {
  r.want.forEach((w, s) => {
    const want = Object.values(w.params), got = r.sliders[s];
    // The sliders step by 0.01.
    if (want.length) count('panel', want.length === got.length && want.every((v, k) => Math.abs(v - got[k]) <= 0.0051), `${r.name} ${w.effect} shows ${got.join(' ')}, the patch says ${want.join(' ')}`);
  });
  const p = r.want.map(w => w.params), kind = r.want.map(w => w.effect), heard = [];
  // What the settings mean, from the effect builder in App.tsx.
  if (kind[2] === 'space') heard.push(['reverb s', 2 + p[2].size * 6, r.fresh.find(n => n.node === 'Convolver')?.seconds]);
  if (kind[2] === 'cascade') heard.push(['delay s', 0.2 + p[2].time * 0.6, r.fresh.filter(n => n.node === 'Delay').at(-1)?.delayTime]);
  if (kind[3] === 'filter') heard.push(['cutoff Hz', p[3].cutoff < 0.5 ? 200 + p[3].cutoff * 4000 : 2200 + (p[3].cutoff - 0.5) * 4600, r.fresh.filter(n => n.node === 'BiquadFilter').at(-1)?.frequency]);
  for (const [what, want, got] of heard) count('audio', got !== undefined && near(want, got), `${r.name} ${what} ${show(got)}, the patch means ${show(want)}`);
  // A patch with no effects (the Rack's) must leave none of the last patch's behind.
  const some = r.want.some(w => w.effect !== 'none');
  count('switch', r.fresh.length > 0 === some && sameNodes(r.fresh, r.switched), `${r.name} has other nodes when picked while playing`);
  if (r.others) count('others', sameNodes(r.switched, r.others), `${r.name} changed when a drone effect did`);
  console.log(r.name.padEnd(20), kind.join('/').padEnd(34), heard.map(([w, a, g]) => `${w} ${show(g)} (patch ${show(a)})`).join('  '));
}
for (const s of selectors) {
  const at = `${s.name} ${s.chain} ${s.slot} ${s.id}`, d = Object.values(defaults(s.id));
  count('selectors', d.length > 0 && d.length === s.picked.length && d.every((v, k) => near(v, s.picked[k])), `${at} starts at ${s.picked.join(' ')}, its defaults are ${d.join(' ')}`);
  count('selectors', near(s.again[0], 0.91), `${at} lost its setting when picked again`);
}
if (jsonOut) fs.writeFileSync(jsonOut, JSON.stringify({ tally, rows, selectors, pageErrors: errs }, null, 2));
console.log('\nright / checked:', Object.entries(tally).map(([k, [a, n]]) => `${k} ${a}/${n}`).join('  '));
if (errs.length) fails.push(`page errors: ${errs.slice(0, 3).join(' | ')}`);
if (fails.length) { console.error(`FAIL (${fails.length})\n` + fails.slice(0, 40).join('\n')); process.exit(1); }
console.log('PASS');
