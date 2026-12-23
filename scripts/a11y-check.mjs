// Accessibility check (PLAN 29): what someone who can't see the screen well, or can't use a
// mouse, meets. Opens the first visit, the guide, every panel (the Mixer also with MIDI
// connected) and Perf at 1440 and 390 px,
// and the page with a video of its own, each by keyboard, and counts:
//   unnamed    - controls a screen reader announces without words ("button", "✕"), from the
//                browser's own accessibility tree
//   ambiguous  - controls with the same role and name as another in the same group
//   stateless  - buttons drawn lit, and switches, that don't say they are on
//   mouseOnly  - things that take a click and can't be reached or worked by keyboard
//   unreached  - controls on screen that Tab never gets to
//   noRing     - controls that show nothing, or a cut-off ring, when Tab lands on them
//   behind     - Tab stops hidden behind an open panel that covers the screen
//   contrast   - text under 4.5:1 (3:1 when large) and button icons under 3:1. Where the
//                ground is see-through, against the worst picture that could be behind it
//   focus      - opening a panel doesn't move focus into it, Escape doesn't close it, or
//                closing it doesn't put focus back
// then works the app by keys alone: play, a focused button, a step, the file picker; and drags the start of a video's loop.
//   node scripts/a11y-check.mjs [distDir] [--report file.json] [--no-fail]
import { createRequire } from 'node:module';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
const { chromium } = createRequire(import.meta.url)('playwright');

const args = process.argv.slice(2);
const report = args.includes('--report') ? args[args.indexOf('--report') + 1] : null;
const dir = path.resolve(args.find(a => !a.startsWith('--') && a !== report) || 'dist');
const types = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp' };
const srv = http.createServer((q, s) => {
  const p = path.join(dir, decodeURIComponent(q.url.split('?')[0]).replace(/\/$/, '/index.html'));
  if (!p.startsWith(dir) || !fs.existsSync(p)) { s.writeHead(404); return s.end(); }
  s.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' });
  fs.createReadStream(p).pipe(s);
}).listen(0);
const url = `http://localhost:${srv.address().port}/`;

const VIDEO = path.join(import.meta.dirname, 'fixtures/tone-1000.webm');
const DEVICES = {
  desktop: { viewport: { width: 1440, height: 900 } },
  phone: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
};
// What to open, by the words on its button.
const VIEWS = ['first visit', 'video', 'guide', 'presets', 'optical', 'drone', 'seq', 'visuals', 'mixer', 'midi', 'recording', 'perf'];
const KINDS = ['unnamed', 'ambiguous', 'stateless', 'mouseOnly', 'unreached', 'noRing', 'behind', 'contrast', 'focus'];

const CONTROL_ROLES = new Set(['button', 'slider', 'combobox', 'textbox', 'spinbutton', 'switch', 'checkbox', 'radio', 'link']);
const GROUP_ROLES = new Set(['group', 'radiogroup', 'dialog', 'region', 'banner', 'contentinfo']);
async function names(cdp) {
  const { nodes } = await cdp.send('Accessibility.getFullAXTree');
  const by = new Map(nodes.map(n => [n.nodeId, n]));
  const groupOf = n => { const g = []; for (let p = by.get(n.parentId); p; p = by.get(p.parentId)) if (GROUP_ROLES.has(p.role?.value) && (p.name?.value || p.role.value === 'banner')) g.push(p.name?.value || p.role.value); return g.join(' < '); };
  const unnamed = [], ambiguous = [], seen = new Set();
  for (const n of nodes) {
    if (n.ignored || !CONTROL_ROLES.has(n.role?.value)) continue;
    const name = n.name?.value ?? '';
    if (!/[\p{L}\p{N}]/u.test(name)) { unnamed.push(`${n.role.value} "${name}" value ${n.value?.value ?? '-'}`); continue; }
    const key = `${n.role.value} "${name}" in ${groupOf(n) || 'the page'}`;
    if (seen.has(key)) ambiguous.push(key);
    seen.add(key);
  }
  return { unnamed, ambiguous };
}

// Everything below `init` runs in the page.
const init = () => {
  const A = window.__a11y = {};
  A.vis = e => { const r = e.getBoundingClientRect(), cs = getComputedStyle(e); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && !e.closest('[inert]'); };
  A.say = e => (e.getAttribute('aria-label') || e.title || e.textContent || e.value || e.type || e.tagName).trim().replace(/\s+/g, ' ').slice(0, 40);
  A.panels = () => [...document.querySelectorAll('.menu-panel')].filter(A.vis);
  A.scope = () => { const p = A.panels(); return p.length ? p : [document.body]; };
  A.controls = root => [...root.querySelectorAll('button, select, textarea, input:not([type=hidden]), a[href], [role=button], [tabindex="0"]')].filter(e => !e.disabled && A.vis(e));
  A.covers = p => { const r = p.getBoundingClientRect(); return r.left <= 0 && r.top <= 0 && r.right >= innerWidth && r.bottom >= innerHeight; };

  const px = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  px.canvas.width = px.canvas.height = 1;
  const memo = new Map();
  const rgba = c => { if (!memo.has(c)) { px.clearRect(0, 0, 1, 1); px.fillStyle = '#000'; px.fillStyle = c; px.fillRect(0, 0, 1, 1); const d = px.getImageData(0, 0, 1, 1).data; memo.set(c, [d[0], d[1], d[2], d[3] / 255]); } return memo.get(c); };
  const over = (t, b) => [0, 1, 2].map(k => t[k] * t[3] + b[k] * (1 - t[3]));
  const lum = c => { const [r, g, b] = c.map(v => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  A.ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  // The colour `c` on `e` against what is behind it, worst case over a black or a white picture.
  A.contrast = (e, c) => {
    const layers = []; let fade = 1;
    for (let a = e; a; a = a.parentElement) {
      const cs = getComputedStyle(a), bg = rgba(cs.backgroundColor);
      if (a === document.body) break;
      if (bg[3] > 0) layers.push([bg[0], bg[1], bg[2], bg[3]]);
      if (+cs.opacity < 1) { if (!layers.some(l => l[3] === 1)) fade *= +cs.opacity; for (const l of layers) l[3] *= +cs.opacity; }
      if (bg[3] === 1 && +cs.opacity === 1) break;
      if (a.matches('.fixed.inset-0')) break;
    }
    const f = rgba(c);
    return Math.min(...[[0, 0, 0], [255, 255, 255]].map(back => {
      const ground = layers.reduceRight((b, l) => over(l, b), back);
      return A.ratio(over([f[0], f[1], f[2], f[3] * fade], ground), ground);
    }));
  };

  A.audit = () => {
    const out = { stateless: [], mouseOnly: [], contrast: [] };
    const props = e => { for (const k in e) if (k.startsWith('__reactProps$')) return e[k]; return {}; };
    const LIT = 'rgb(124, 77, 235)';
    for (const root of A.scope()) for (const e of root.querySelectorAll('*')) {
      if (!A.vis(e) || e.closest('[aria-hidden=true]')) continue;
      const cs = getComputedStyle(e), p = props(e);
      const control = e.matches('button, select, textarea, input, a[href], label, summary');
      if (e.tagName === 'BUTTON') {
        const says = ['aria-pressed', 'aria-checked', 'aria-expanded', 'aria-selected'].some(a => e.hasAttribute(a));
        if (!says && (e.matches('.menu-switch') || cs.backgroundColor === LIT && !/^(start|stop|connect|export)/i.test(e.textContent.trim()))) out.stateless.push(A.say(e));
        if (p.onMouseDown && !p.onClick && !p.onKeyDown) out.mouseOnly.push(A.say(e) || 'button with no name');
      // The picture takes clicks too; Center X and Center Y are its keys.
      } else if (p.onClick && !control && !e.matches('img, video, dialog') && !(e.tabIndex >= 0 && e.getAttribute('role') && p.onKeyDown)) out.mouseOnly.push(A.say(e) || e.className.slice(0, 40));
      if (e.closest(':disabled') || e.closest('svg') && e.tagName !== 'svg') continue;
      const text = [...e.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent).join('').trim();
      const big = parseFloat(cs.fontSize) >= 24 || parseFloat(cs.fontSize) >= 18.66 && +cs.fontWeight >= 700;
      const icon = e.tagName === 'svg' && e.closest('button, [role=button]');
      if (!(text && e.tagName !== 'OPTION' && e.tagName !== 'STYLE') && !icon) continue;
      const need = icon || big ? 3 : 4.5, r = A.contrast(e, cs.color);
      if (r < need - 0.005) out.contrast.push(`${r.toFixed(2)} ${icon ? `icon in "${A.say(e.closest('button, [role=button]'))}"` : `"${text.slice(0, 30)}"`}`);
    }
    return out;
  };

  // How far a ring reaches past the control's edge (negative: inside), or null for no ring.
  const reach = cs => {
    if (cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) >= 2) return parseFloat(cs.outlineOffset) + parseFloat(cs.outlineWidth);
    const rings = cs.boxShadow.split(/,(?![^(]*\))/).map(s => ({ inset: /inset/.test(s), n: s.replace(/\w+\([^)]*\)/, '').match(/-?[\d.]+px/g)?.map(parseFloat) ?? [] })).filter(s => s.n[3] >= 2);
    return rings.length ? Math.max(...rings.map(s => s.inset ? 0 : s.n[3])) : null;
  };
  A.stops = new Map();
  A.stop = async () => {
    // The browser may still be scrolling it into view.
    let was = A.look();
    for (let i = 0; i < 8 && was && was !== 'again' && !was.ring; i++) { await new Promise(f => setTimeout(f, 25)); was = A.look(); }
    if (was && was !== 'again') { A.stops.set(document.activeElement, was); was = 'new'; }
    return was;
  };
  A.look = () => {
    const e = document.activeElement;
    if (!e || e === document.body) return null;
    if (A.stops.has(e)) return 'again';
    // A file input tucked inside its label is drawn by the label.
    const drawn = e.matches('input[type=file]') && e.closest('label') || e;
    for (const t of drawn.getAnimations()) if (t instanceof CSSTransition) t.finish(); // the ring as it ends up
    const cs = getComputedStyle(drawn), out = reach(cs), r = drawn.getBoundingClientRect();
    let ring = out !== null;
    for (let a = drawn; a; a = a.parentElement) if (+getComputedStyle(a).opacity < 0.1) ring = false;
    for (let a = drawn.parentElement; ring && a && a !== document.body; a = a.parentElement) {
      const o = getComputedStyle(a), c = a.getBoundingClientRect(), slack = out - 0.75;
      if (o.overflowX !== 'visible' && (r.left - slack < c.left || r.right + slack > c.right)) ring = false;
      if (o.overflowY !== 'visible' && (r.top - slack < c.top || r.bottom + slack > c.bottom)) ring = false;
    }
    const cover = A.panels().filter(A.covers).pop();
    return { ring, behind: !!cover && !cover.contains(e) };
  };
  A.walked = () => {
    const all = A.scope().flatMap(A.controls), got = [...A.stops];
    return {
      controls: all.length,
      unreached: all.filter(e => !A.stops.has(e)).map(A.say),
      noRing: got.filter(([, s]) => !s.ring).map(([e]) => A.say(e)),
      behind: got.filter(([, s]) => s.behind).map(([e]) => A.say(e)),
    };
  };
};

const focusButton = (pg, view) => pg.evaluate(v => {
  const el = [...document.querySelectorAll('header button, footer button')].find(b => (
    v === 'guide' ? /beginners/i.test(b.textContent) : v === 'recording' ? b.title === 'Recording Settings' : b.textContent.trim().toLowerCase() === v));
  el?.focus();
  window.__opener = el;
  return !!el;
}, view);
// Panels slide in, and headless frames are slow: wait for the same place three reads running.
async function settle(pg) {
  let last = '', same = 0;
  for (let i = 0; i < 40 && same < 2; i++) {
    await pg.waitForTimeout(150);
    const now = await pg.evaluate(() => [...document.querySelectorAll('.menu-panel, .glass-dark')].map(p => { const r = p.getBoundingClientRect(); return [r.x, r.y, r.width, r.height, getComputedStyle(p).opacity].map(n => (+n).toFixed(1)).join(); }).join(';'));
    const shown = await pg.evaluate(() => [...document.querySelectorAll('.menu-panel, .glass-dark')].every(p => +getComputedStyle(p).opacity > 0.999 && p.getBoundingClientRect().right <= innerWidth + 1));
    same = shown && now === last ? same + 1 : 0; last = now;
  }
}

// A keyboard and a synth on the computer: the Mixer then shows the rest of its MIDI controls.
const plugIn = () => {
  const port = (id, name, type) => Object.assign(new EventTarget(), { id, name, type, state: 'connected', connection: 'open', send() {}, clear() {}, onmidimessage: null, open: async () => {}, close: async () => {} });
  navigator.requestMIDIAccess = async () => Object.assign(new EventTarget(), { inputs: new Map([['k', port('k', 'Keys', 'input')]]), outputs: new Map([['s', port('s', 'Synth', 'output')]]), onstatechange: null });
};
// A video of the person's own has two more sliders, the ends of its loop.
async function playVideo(pg) {
  await focusButton(pg, 'optical'); await pg.keyboard.press('Enter'); await settle(pg);
  await pg.setInputFiles('#image-input-settings', VIDEO);
  await pg.waitForSelector('main input[type=range]', { state: 'attached' });
  await pg.evaluate(() => [...document.querySelectorAll('.menu-panel button')].find(x => x.textContent === '✕').click());
  await pg.waitForFunction(() => !__a11y.panels().length);
  await pg.waitForTimeout(500);
}

const b = await chromium.launch();
const results = {}, fails = [];
async function view(dev, name) {
  const ctx = await b.newContext(DEVICES[dev]);
  const pg = await ctx.newPage(), cdp = await ctx.newCDPSession(pg);
  await pg.addInitScript(init);
  if (name === 'midi') await pg.addInitScript(plugIn);
  await pg.goto(url);
  await pg.waitForSelector('header button[title="Play"]');
  await pg.waitForTimeout(600);
  const r = results[`${dev}/${name}`] = Object.fromEntries(KINDS.map(k => [k, []]));
  const isPanel = !['first visit', 'video', 'guide'].includes(name);
  if (name === 'video') {
    await playVideo(pg);
  } else if (name !== 'first visit') {
    if (!await focusButton(pg, name === 'midi' ? 'mixer' : name)) { r.focus.push('no button opens it'); await ctx.close(); return; }
    await pg.keyboard.press('Enter');
    await settle(pg);
    if (isPanel && !await pg.evaluate(() => __a11y.panels().length)) { r.focus.push('Enter on its button opens nothing'); await ctx.close(); return; }
    if (isPanel && !await pg.evaluate(() => __a11y.panels().some(p => p.contains(document.activeElement)))) r.focus.push('focus stays outside the panel');
    if (name === 'midi') {
      const connect = pg.locator('[data-testid=midi] button', { hasText: 'Connect' });
      if (await connect.count()) { await connect.focus(); await pg.keyboard.press('Enter'); }
      await pg.waitForSelector('[data-testid=midi] select', { timeout: 5000 }).catch(() => r.focus.push('MIDI does not connect by keyboard'));
    }
  }
  Object.assign(r, await names(cdp));
  Object.assign(r, await pg.evaluate(() => __a11y.audit()));
  // Tab until it comes round again.
  for (let i = 0, stale = 0; i < 900 && stale < 3; i++) { await pg.keyboard.press('Tab'); if (await pg.evaluate(() => __a11y.stop()) === 'again') stale++; else stale = 0; }
  const { controls, ...walk } = await pg.evaluate(() => __a11y.walked());
  Object.assign(r, walk, { controls });
  if (!['first visit', 'video', 'perf'].includes(name)) {
    await pg.evaluate(p => (p ? __a11y.controls(__a11y.panels()[0])[0] : [...document.querySelectorAll('.glass-dark button')][0])?.focus(), isPanel);
    await pg.keyboard.press('Escape');
    const closed = await pg.waitForFunction(p => !(p ? __a11y.panels().length : [...document.querySelectorAll('h2')].some(h => /beginners/i.test(h.textContent))), isPanel, { timeout: 5000 }).then(() => true, () => false);
    if (!closed) r.focus.push('Escape leaves it open');
    else if (!await pg.evaluate(() => document.activeElement === __opener)) r.focus.push('focus is lost when it closes');
  }
  await ctx.close();
}

async function keysAlone() {
  const ctx = await b.newContext(DEVICES.desktop);
  const pg = await ctx.newPage();
  await pg.addInitScript(init);
  const say = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'} keys: ${what}`); if (!ok) fails.push(`keys: ${what}`); };
  const playing = () => pg.evaluate(() => !!document.querySelector('header button[title="Stop"]'));
  await pg.goto(url);
  await pg.waitForSelector('header button[title="Play"]');
  await pg.waitForTimeout(600);
  await pg.keyboard.press('Space'); await pg.waitForTimeout(400);
  say(await playing(), 'Space plays');
  // A button reached by Tab keeps its own Space.
  await pg.evaluate(() => document.querySelector('header button[title*="Scan Overlay"]').focus());
  await pg.keyboard.press('Shift+Tab'); await pg.keyboard.press('Tab');
  await pg.keyboard.press('Space'); await pg.waitForTimeout(400);
  say(await playing() && await pg.evaluate(() => !!document.querySelector('header button[title="Show Scan Overlay"]')), 'Space on a focused button presses it, and the sound plays on');
  // After a mouse click Space is still play and stop.
  await pg.evaluate(() => { const e = document.querySelector('header button[title*="Scan Overlay"]'), r = e.getBoundingClientRect(); window.__at = [r.x + r.width / 2, r.y + r.height / 2]; });
  const was = await playing();
  await pg.mouse.click(...await pg.evaluate(() => window.__at)); await pg.waitForTimeout(200);
  await pg.keyboard.press('Space'); await pg.waitForTimeout(400);
  say(!await playing() === was, 'Space after a mouse click still plays and stops');
  await focusButton(pg, 'seq'); await pg.keyboard.press('Enter'); await settle(pg);
  const step = () => pg.evaluate(() => document.querySelector('.seq-step').className.includes('bg-emerald-500'));
  await pg.evaluate(() => document.querySelector('.seq-step').focus());
  await pg.keyboard.press('Shift+Tab'); await pg.keyboard.press('Tab');
  const seen = [await step()];
  for (const key of ['Enter', 'Space', 'Enter']) { await pg.keyboard.press(key); await pg.waitForTimeout(250); seen.push(await step()); }
  say(new Set(seen).size === 2, `Enter and Space turn a sequencer step on and off (${seen.join(', ')})`);
  await pg.goto(url); await pg.waitForSelector('header button[title="Play"]'); await pg.waitForTimeout(600);
  await focusButton(pg, 'optical'); await pg.keyboard.press('Enter'); await settle(pg);
  await pg.evaluate(() => [...document.querySelectorAll('p')].find(p => p.textContent === 'Upload Local File').closest('.cursor-pointer').focus());
  const picker = pg.waitForEvent('filechooser', { timeout: 5000 }).then(() => true, () => false);
  await pg.waitForTimeout(300); // Playwright asks the browser for the event as it starts waiting
  await pg.keyboard.press('Enter');
  say(await picker, 'Enter on Upload opens the file picker');
  await pg.goto(url); await pg.waitForSelector('header button[title="Play"]'); await pg.waitForTimeout(600);
  await playVideo(pg);
  const ends = () => pg.evaluate(() => [...document.querySelectorAll('main input[type=range]')].map(e => +e.value));
  const at = await pg.evaluate(() => { const q = document.querySelector('main input[type=range]').getBoundingClientRect(); return { x: q.left, y: q.top + q.height / 2, w: q.width }; });
  await pg.mouse.move(at.x + 9, at.y); await pg.mouse.down(); await pg.mouse.move(at.x + at.w * 0.3, at.y, { steps: 5 }); await pg.mouse.up();
  const [start, end] = await ends();
  say(start > 20 && end === 100, `dragging the start of a video's loop to 30% moves the start (${start} to ${end})`);
  await ctx.close();
}

const jobs = Object.keys(DEVICES).flatMap(d => VIEWS.filter(v => v !== 'perf' || d === 'desktop').map(v => () => view(d, v)));
await Promise.all(Array.from({ length: 3 }, async () => { for (let j; (j = jobs.shift());) await j(); }));
await keysAlone();
await b.close(); srv.close();

const totals = Object.fromEntries(KINDS.map(k => [k, 0]));
const table = {};
for (const [v, r] of Object.entries(results).sort()) {
  table[v] = { controls: r.controls, ...Object.fromEntries(KINDS.map(k => [k, r[k].length])) };
  for (const k of KINDS) { totals[k] += r[k].length; if (r[k].length) fails.push(`${v}: ${r[k].length} ${k}: ${[...new Set(r[k])].slice(0, 6).join('; ')}`); }
}
console.table(table);
console.log('totals', JSON.stringify(totals));
if (report) fs.writeFileSync(report, JSON.stringify({ totals, results }, null, 1));
if (fails.length) { console.error(`${args.includes('--no-fail') ? 'findings' : 'FAIL'}\n${fails.join('\n')}`); process.exit(args.includes('--no-fail') ? 0 : 1); }
console.log('PASS');
