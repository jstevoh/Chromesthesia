// Phone check (PLAN 23): the built app as an iPhone gets it, worked with real taps and drags.
// The other checks press buttons from inside the page, which works on a button nobody can see
// or reach; here a tap lands on the screen, and counts only if the control is what is there.
// At a phone upright (393x660, Safari's bars showing), a small one (320x568) and one on its side:
//   menus    - each menu opens by its tab, whole on the screen, alone, with Stop and the tabs
//              still in reach; a switch or button in it answers; a drag scrolls it; its cross closes it
//   overlaps - controls and names of the top bar, tabs and footer lying over each other, or
//              words running out of their button
//   bars     - share of the screen's height the bars take from the picture
//   oval     - how much taller than wide a scan point is drawn (1 is round)
//   haze     - share of the picture under the light trails after 6 s of playing
//   loopBar  - gap in px between a video's loop bar and the footer below it
// With --webkit the same runs in WebKit, Safari's engine (check:safari-phone, PLAN 35). Playwright
// can't drag a finger there, so the menu is scrolled from inside the page instead.
//   node scripts/phone-check.mjs [distDir] [--webkit] [--shots outDir] [--no-fail]
import { createRequire } from 'node:module';
const playwright = createRequire(import.meta.url)('playwright');
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const args = process.argv.slice(2), webkit = args.includes('--webkit');
const si = args.indexOf('--shots'), shots = si >= 0 ? args[si + 1] : null;
const dir = path.resolve(args.find((a, i) => !a.startsWith('--') && (si < 0 || i !== si + 1)) || 'dist');
if (shots) fs.mkdirSync(shots, { recursive: true });
const types = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json', '.jpg': 'image/jpeg', '.woff2': 'font/woff2' };
const srv = http.createServer((q, s) => {
  let p = path.join(dir, decodeURIComponent(q.url.split('?')[0]));
  if (!fs.existsSync(p) || fs.statSync(p).isDirectory()) { if (path.extname(p)) { s.writeHead(404); return s.end(); } p = path.join(dir, 'index.html'); }
  s.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' });
  fs.createReadStream(p).pipe(s);
}).listen(0);
const url = `http://localhost:${srv.address().port}/`;
const clip = fileURLToPath(new URL('./fixtures/tone-1000.webm', import.meta.url));

const iPhone = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.6 Mobile/15E148 Safari/604.1';
const SCREENS = { phone: [393, 660], small: [320, 568], sideways: [844, 390] };
const MENUS = { Presets: 'Presets', Optical: 'Optical scanning synth', Drone: 'Drone unit', Seq: 'Poly sequencer', Visuals: 'Visual engine', Mixer: 'Master mixer', Recording: 'Recording settings' };

const inPage = () => {
  const vis = e => { const r = e.getBoundingClientRect(), c = getComputedStyle(e); return r.width > 0 && r.height > 0 && c.visibility !== 'hidden'; };
  window.__t = {
    tab: name => [...document.querySelectorAll('header button')].filter(vis).find(e => name === 'Recording' ? e.title === 'Recording Settings' : e.textContent.trim().toLowerCase() === name.toLowerCase()),
    panel: label => document.querySelector(`[role=dialog][aria-label="${label}"]`),
    // Where a finger would land on it, or null if something else is there or it is off the screen.
    // What is there must be the control or in it. A panel around it doesn't count: a button scrolled
    // under the panel's 1 px edge has only that edge at its centre, and a tap there does nothing.
    spot: e => {
      if (!e) return null;
      const r = e.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
      const top = x >= 0 && y >= 0 && x < innerWidth && y < innerHeight && document.elementFromPoint(x, y);
      return top && e.contains(top) ? { x, y } : null;
    },
    overlaps: () => {
      const all = [...document.querySelectorAll('header button, header h1, header img, footer button, footer a')].filter(vis);
      const box = e => { const g = document.createRange(); g.selectNodeContents(e); return e.matches('h1') ? g.getBoundingClientRect() : e.getBoundingClientRect(); };
      const out = [];
      all.forEach((a, i) => all.slice(i + 1).forEach(b => {
        if (a.contains(b) || b.contains(a)) return;
        const p = box(a), q = box(b);
        if (Math.min(p.right, q.right) - Math.max(p.left, q.left) > 1 && Math.min(p.bottom, q.bottom) - Math.max(p.top, q.top) > 1) out.push(`${(a.title || a.textContent || a.tagName).trim()} / ${(b.title || b.textContent || b.tagName).trim()}`);
      }));
      for (const e of all) { const g = document.createRange(); g.selectNodeContents(e); const t = g.getBoundingClientRect(), q = e.getBoundingClientRect(); if (e.matches('button, a') && t.width && (t.left < q.left - 1 || t.right > q.right + 1)) out.push(`${(e.title || e.textContent).trim()} / its own edge`); }
      return out;
    },
    // The rows of the screen that a bar with a ground of its own covers from edge to edge.
    bars: () => {
      const solid = e => { const m = getComputedStyle(e).backgroundColor.match(/[\d.]+/g); return m && (m.length < 4 || +m[3] > 0.5); };
      const rows = new Set();
      for (const e of document.querySelectorAll('header, footer, header .tabs')) {
        const r = e.getBoundingClientRect();
        if (solid(e) && r.width >= innerWidth - 1) for (let y = Math.max(0, Math.floor(r.top)); y < Math.min(innerHeight, r.bottom); y++) rows.add(y);
      }
      return rows.size / innerHeight;
    },
    light: () => {
      const c = document.querySelector('canvas.mix-blend-screen'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
      // On a screen blend black adds nothing, so what counts is the light, not the alpha.
      let n = 0; for (let i = 0; i < d.length; i += 4) if (Math.max(d[i], d[i + 1], d[i + 2]) * d[i + 3] / 255 > 12) n++;
      return { haze: n / (d.length / 4), oval: (c.clientHeight / c.height) / (c.clientWidth / c.width) };
    },
  };
};

const b = await playwright[webkit ? 'webkit' : 'chromium'].launch();
const run = async (name, [width, height]) => {
  const ctx = await b.newContext({ viewport: { width, height }, userAgent: iPhone, isMobile: true, hasTouch: true, deviceScaleFactor: shots ? 2 : 1 });
  await ctx.addInitScript(inPage);
  const pg = await ctx.newPage(), cdp = webkit ? null : await ctx.newCDPSession(pg);
  const wrong = [], r = { menus: 0 };
  pg.on('pageerror', e => wrong.push(`error: ${e.message}`));
  const shot = async n => { if (shots) await pg.screenshot({ path: path.join(shots, `${name}-${n}.jpg`), type: 'jpeg', quality: 85 }); };
  const spot = (kind, arg) => pg.evaluate(([k, a]) => {
    const t = window.__t;
    if (k === 'tab') return t.spot(t.tab(a));
    if (k === 'css') return t.spot(document.querySelector(a));
    if (k === 'stop') return t.spot(document.querySelector('header button[title="Stop"]'));
    return t.spot([...t.panel(a).querySelectorAll('button')].find(e => /^close/i.test(e.getAttribute('aria-label') || '')));
  }, [kind, arg]);
  const tap = async p => { await pg.touchscreen.tap(p.x, p.y); };
  // The panel's box once its slide has ended (its transform is gone then, however slow the
  // frames), or null once it has left. A slide that never ends gives the box where it hangs.
  const settled = async (label, open) => {
    let at = null;
    for (let i = 0; i < 100; i++) {
      at = await pg.evaluate(l => { const p = window.__t.panel(l); if (!p) return null; const c = getComputedStyle(p); return { box: p.getBoundingClientRect().toJSON(), done: c.opacity === '1' && (c.transform === 'none' || new DOMMatrix(c.transform).isIdentity) }; }, label);
      if (open ? at?.done : !at) break;
      await pg.waitForTimeout(100);
    }
    return at && at.box;
  };

  await pg.goto(url, { waitUntil: 'networkidle' });
  await pg.waitForSelector('[data-testid=tap-to-play]', { timeout: 15000 }).catch(() => {}); // reported below
  await pg.waitForTimeout(800);
  await shot('start');
  const start = await spot('css', '[data-testid=tap-to-play]');
  if (start) await tap(start); else wrong.push('Tap to play is covered');
  // From the first points drawn: a machine with no graphics card can take seconds to get there.
  await pg.waitForFunction(() => window.__t.light().haze > 0, null, { timeout: 30000 }).catch(() => {});
  await pg.waitForTimeout(6000);
  const { haze, oval } = await pg.evaluate(() => window.__t.light());
  r.haze = +haze.toFixed(3); r.oval = +oval.toFixed(2);
  const hints = await spot('css', '[aria-label="Close the hints"]');
  if (hints) { await tap(hints); await pg.waitForTimeout(500); } else wrong.push('the hints cannot be closed');
  const no = await pg.evaluate(() => window.__t.spot([...document.querySelectorAll('main button')].find(e => e.textContent.trim() === 'No')));
  if (no) { await tap(no); await pg.waitForTimeout(400); } else wrong.push('the visit question cannot be answered');
  await shot('playing');
  r.overlaps = await pg.evaluate(() => window.__t.overlaps());
  r.bars = +(await pg.evaluate(() => window.__t.bars())).toFixed(3);

  let before = null;
  for (const [tab, label] of Object.entries(MENUS)) {
    const bad = [];
    const at = await spot('tab', tab);
    if (!at) { wrong.push(`${tab}: its tab is covered or off the screen`); continue; }
    await tap(at);
    const box = await settled(label, true);
    if (!box) { wrong.push(`${tab}: did not open`); continue; }
    if (before) await settled(before, false);
    if (box.left < -1 || box.right > width + 1 || box.top < -1 || box.bottom > height + 1) bad.push(`off the screen (${Math.round(box.left)} to ${Math.round(box.right)})`);
    if (box.height < height * 0.6) bad.push(`only ${Math.round(box.height)} px tall`);
    const count = await pg.evaluate(() => document.querySelectorAll('[role=dialog].menu-panel').length);
    if (count !== 1) bad.push(`${count} menus open at once`);
    if (!await spot('stop')) bad.push('Stop is covered');
    if (!await spot('tab', tab === 'Drone' ? 'Seq' : 'Drone')) bad.push('the tabs are covered');
    await shot(tab.toLowerCase());
    // A drag up the middle of the menu scrolls it.
    const scrolled = l => pg.evaluate(l => Math.max(...[window.__t.panel(l), ...window.__t.panel(l).querySelectorAll('*')].filter(e => /auto|scroll/.test(getComputedStyle(e).overflowY)).map(e => e.scrollTop)), l);
    const x = box.left + box.width - 14, y0 = box.top + box.height * 0.65, y1 = box.top + box.height * 0.35;
    const was = await scrolled(label);
    if (cdp) {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y: y0 }] });
      for (let k = 1; k <= 8; k++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y0 + (y1 - y0) * k / 8 }] });
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    } else await pg.evaluate(([l, by]) => { for (const e of [window.__t.panel(l), ...window.__t.panel(l).querySelectorAll('*')]) if (/auto|scroll/.test(getComputedStyle(e).overflowY)) e.scrollBy(0, by); }, [label, y0 - y1]);
    // The menu glides on after the finger lifts, longer on a slow machine, and a tap while it
    // moves only stops it, as on any phone: aim once it has stood still for 300 ms and 10 frames.
    await pg.evaluate(l => new Promise(done => {
      const all = [window.__t.panel(l), ...window.__t.panel(l).querySelectorAll('*')].filter(e => /auto|scroll/.test(getComputedStyle(e).overflowY));
      let last = '', frames = 0, since = performance.now();
      const look = () => {
        const now = all.map(e => e.scrollTop).join();
        if (now !== last) { last = now; frames = 0; since = performance.now(); } else frames++;
        if (frames >= 10 && performance.now() - since >= 300) done(); else requestAnimationFrame(look);
      };
      requestAnimationFrame(look);
    }), label);
    if (await scrolled(label) <= was) bad.push(cdp ? 'a drag does not scroll it' : 'it does not scroll');
    // The first control on screen that says whether it is on changes when tapped.
    const press = await pg.evaluate(l => {
      const p = window.__t.panel(l);
      for (const e of p.querySelectorAll('[role=switch], button[aria-pressed="false"]')) { const at = window.__t.spot(e); if (at) { window.__pressed = e; return { ...at, was: e.ariaChecked ?? e.ariaPressed }; } }
      return null;
    }, label);
    if (!press) bad.push('no control in it can be tapped');
    else {
      await tap(press);
      const answered = await pg.waitForFunction(was => (window.__pressed.ariaChecked ?? window.__pressed.ariaPressed) !== was, press.was, { timeout: 4000 }).catch(() => null);
      if (!answered) bad.push('a control in it does not answer');
      if (tab === 'Mixer' && await pg.evaluate(() => !!document.querySelector('header button[title="Play"]'))) await pg.touchscreen.tap(press.x, press.y); // that was Stop
    }
    // Half close by their cross, half by going straight to the next tab.
    if (['Optical', 'Seq', 'Mixer', 'Recording'].includes(tab)) {
      await pg.evaluate(l => { for (const e of [window.__t.panel(l), ...window.__t.panel(l).querySelectorAll('*')]) e.scrollTop = 0; }, label);
      const cross = await spot('close', label);
      if (!cross) bad.push('its cross cannot be reached'); else { await tap(cross); await settled(label, false); }
      if (await pg.evaluate(l => !!window.__t.panel(l), label)) bad.push('does not close');
      before = null;
    } else before = label;
    if (bad.length) wrong.push(...bad.map(t => `${tab}: ${t}`)); else r.menus++;
  }

  await pg.evaluate(() => { if (!document.querySelector('#image-input-settings')) window.__t.tab('Optical').click(); });
  await pg.setInputFiles('#image-input-settings', clip);
  await pg.evaluate(() => { if (document.querySelector('#image-input-settings')) window.__t.tab('Optical').click(); });
  await pg.waitForTimeout(1200);
  await shot('video');
  r.loopBar = await pg.evaluate(() => { const h = document.querySelector('.loop-handle')?.closest('.pointer-events-auto'), f = document.querySelector('footer').getBoundingClientRect(); return h ? Math.round(f.top - h.getBoundingClientRect().bottom) : null; });
  await ctx.close();
  return { ...r, wrong };
};
const out = {};
// One at a time in WebKit: it draws without a graphics card there, too slowly for three at once.
if (webkit) for (const [n, size] of Object.entries(SCREENS)) out[n] = await run(n, size);
else await Promise.all(Object.entries(SCREENS).map(async ([n, size]) => { out[n] = await run(n, size); }));
await b.close(); srv.close();
console.log(JSON.stringify(out, null, 1));

const fails = [];
for (const [n, m] of Object.entries(out)) {
  fails.push(...m.wrong.map(w => `${n}: ${w}`), ...(m.overlaps || []).map(o => `${n}: overlap ${o}`));
  if (!(m.bars <= 0.21)) fails.push(`${n}: the bars take ${Math.round(m.bars * 100)}% of the screen`);
  if (!(Math.abs(m.oval - 1) < 0.02)) fails.push(`${n}: points are ${m.oval} times taller than wide`);
  if (!(m.haze > 0 && m.haze < 0.25)) fails.push(`${n}: the trails cover ${Math.round(m.haze * 100)}% of the picture`);
  if (!(m.loopBar >= 0 && m.loopBar < 40)) fails.push(`${n}: the loop bar is ${m.loopBar} px above the footer`);
}
if (fails.length && !args.includes('--no-fail')) { console.error('FAIL\n' + fails.join('\n')); process.exit(1); }
console.log(fails.length ? `${fails.length} findings (--no-fail)` : 'PASS');
