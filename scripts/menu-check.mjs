// Menu check: opens every panel (Presets, Optical, Drone, Seq, Visuals, Mixer, Recording,
// and the Perf layout) on a 1440x900 desktop, a 768x1024 iPad and a 390x844
// phone, and measures what makes a menu hard to read or use:
//   truncated  - text cut off by its box or by the panel (ellipsis, clipped
//                overflow, a <select> whose chosen option is wider than it)
//   tiny       - text set under 10 px
//   faint      - text under 45% white (about 3:1 or less on the panel)
//   targets    - buttons, selects and fields smaller than 24 px (desktop) or
//                44 px (iPad, phone; ranges count their height under a finger).
//                One drawn smaller counts what a finger hits: the page is asked,
//                pixel by pixel out from its middle, which control is there
//   zooms      - fields set under 16 px on a touch screen: an iPhone zooms the
//                page in on them and stays there
//   sliders    - range sliders narrower than 96 px
//   offPanel   - controls that stick out past the panel's edge
//   outside    - a panel that is partly off the screen, or on a phone narrower than it
//   covered    - header buttons hidden under an open panel (tablet and up;
//                a phone's panel is full screen with its own close button)
//   node scripts/menu-check.mjs [distDir] [--shots outDir] [--report file.json] [--no-fail]
// The iPad and phone say they are Apple's: the app gives a phone a lighter scan by its
// name, and until 2026-12-23 that also moved every panel off an iPhone's screen, unseen here.
// Uses the Playwright that ships with the cloud sessions (npm i -D playwright elsewhere).
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const opt = k => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : null; };
const shots = opt('--shots');
const report = opt('--report');
const noFail = args.includes('--no-fail');
const valued = new Set([opt('--shots'), opt('--report')]);
const dir = path.resolve(args.find(a => !a.startsWith('--') && !valued.has(a)) || 'dist');
if (shots) fs.mkdirSync(shots, { recursive: true });

const types = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json', '.jpg': 'image/jpeg', '.webp': 'image/webp' };
const srv = http.createServer((q, s) => {
  let p = path.join(dir, decodeURIComponent(q.url.split('?')[0]));
  if (!fs.existsSync(p) || fs.statSync(p).isDirectory()) { if (path.extname(p)) { s.writeHead(404); return s.end(); } p = path.join(dir, 'index.html'); }
  s.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' });
  fs.createReadStream(p).pipe(s);
}).listen(0);
const url = `http://localhost:${srv.address().port}/`;

const apple = (device, os) => `Mozilla/5.0 (${device}; CPU ${os} like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.6 Mobile/15E148 Safari/604.1`;
const DEVICES = [
  ['desktop', { viewport: { width: 1440, height: 900 } }, 24],
  ['ipad', { viewport: { width: 768, height: 1024 }, userAgent: apple('iPad', 'OS 18_6'), isMobile: true, hasTouch: true }, 44],
  ['phone', { viewport: { width: 390, height: 844 }, userAgent: apple('iPhone', 'iPhone OS 18_6'), isMobile: true, hasTouch: true }, 44],
];
const PANELS = ['Presets', 'Optical', 'Drone', 'Seq', 'Visuals', 'Mixer', 'Recording'];

// Runs in the page: measures every visible element inside the open panels.
const measure = ({ minTarget }) => {
  const panels = [...document.querySelectorAll('div.fixed.z-50')].filter(p => p.getBoundingClientRect().width > 0);
  const out = { panels: panels.length, truncated: [], tiny: [], faint: [], targets: [], zooms: [], sliders: [], offPanel: [], outside: [], covered: [] };
  if (innerWidth >= 640) for (const hb of document.querySelectorAll('header button')) {
    const r = hb.getBoundingClientRect();
    if (!r.width || r.right < 0 || r.left > innerWidth) continue;
    const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    if (top && !top.closest('header')) out.covered.push(`"${(hb.title || hb.textContent || '').trim().slice(0, 30)}"`);
  }
  const ctx = document.createElement('canvas').getContext('2d');
  const vis = e => { const r = e.getBoundingClientRect(); const cs = getComputedStyle(e); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none' && +cs.opacity !== 0; };
  const label = e => (e.getAttribute('title') || e.getAttribute('aria-label') || e.textContent || e.value || e.tagName).trim().replace(/\s+/g, ' ').slice(0, 48);
  const ownText = e => [...e.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent).join('').trim();
  const clipX = e => { const o = getComputedStyle(e).overflowX; return o === 'hidden' || o === 'clip'; };
  // Width and height of what a tap really hits, out from the control's middle.
  const hit = e => {
    e.scrollIntoView({ block: 'center', inline: 'center' });
    const r = e.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
    const reach = (dx, dy) => { let n = 0; while (n < 40) { const t = document.elementFromPoint(x + dx * (n + 0.5), y + dy * (n + 0.5)); if (!t || !e.contains(t)) break; n += 0.5; } return n; };
    return { width: reach(-1, 0) + reach(1, 0), height: reach(0, -1) + reach(0, 1) };
  };
  for (const panel of panels) {
    const pr = panel.getBoundingClientRect();
    if (pr.left < -1 || pr.right > innerWidth + 1 || pr.top < -1 || pr.bottom > innerHeight + 1 || (innerWidth < 640 && pr.width < innerWidth - 33)) {
      out.outside.push(`"${panel.getAttribute('aria-label')}" from ${Math.round(pr.left)} to ${Math.round(pr.right)} of ${innerWidth} px`);
    }
    for (const e of panel.querySelectorAll('*')) {
      if (!vis(e) || e.closest('svg') && e.tagName !== 'svg') continue;
      const cs = getComputedStyle(e);
      const r = e.getBoundingClientRect();
      const text = ownText(e);
      if (text && /\S/.test(text)) {
        const fs = parseFloat(cs.fontSize);
        if (fs < 10) out.tiny.push(`${fs}px "${text.slice(0, 30)}"`);
        const a = cs.color.match(/\/\s*([\d.]+)\s*\)$/) || cs.color.match(/^rgba\([^)]*,\s*([\d.]+)\)$/);
        if (a && +a[1] < 0.45) out.faint.push(`${(+a[1]).toFixed(2)} "${text.slice(0, 30)}"`);
        // Cut off by its own box: across (ellipsis, clipped) or down (line-clamp).
        if ((clipX(e) || cs.textOverflow === 'ellipsis') && e.scrollWidth > e.clientWidth + 1) out.truncated.push(`box: "${text.slice(0, 40)}"`);
        else if (cs.overflowY !== 'visible' && cs.webkitLineClamp !== 'none' && e.scrollHeight > e.clientHeight + 1) out.truncated.push(`clamped: "${text.slice(0, 40)}"`);
        else {
          // Cut off by a clipping ancestor (the panel included).
          for (let a = e.parentElement; a && a !== document.body; a = a.parentElement) {
            if (getComputedStyle(a).overflowX === 'visible') continue;
            const ar = a.getBoundingClientRect();
            if (r.right > ar.right + 1 || r.left < ar.left - 1) { out.truncated.push(`clipped: "${text.slice(0, 40)}"`); }
            break;
          }
        }
      }
      if (e.tagName === 'SELECT' && e.selectedIndex >= 0) {
        ctx.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
        const t = e.options[e.selectedIndex].text;
        const ls = parseFloat(cs.letterSpacing) || 0;
        const w = ctx.measureText(t).width + ls * t.length;
        const room = e.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
        if (w > room + 1) out.truncated.push(`select: "${t.slice(0, 40)}" ${Math.round(w)}>${Math.round(room)}`);
      }
      const interactive = e.matches('button, select, input:not([type=hidden]), textarea, [role=button], a[href]');
      if (interactive) {
        const isRange = e.matches('input[type=range]');
        const isCheck = e.matches('input[type=checkbox], input[type=radio]');
        // A checkbox counts its label's box; a range counts its height under a finger.
        let box = isCheck && e.closest('label') ? e.closest('label').getBoundingClientRect() : r;
        const isSmall = () => (isRange ? box.height : Math.min(box.width, box.height)) < minTarget - 0.5;
        if (minTarget > 24 && !isRange && isSmall()) box = hit(e);
        const small = isSmall();
        if (minTarget > 24 && !isRange && !isCheck && e.matches('select, textarea, input') && parseFloat(cs.fontSize) < 16) out.zooms.push(`${cs.fontSize} "${label(e)}"`);
        if (small) out.targets.push(`${e.tagName.toLowerCase()}${isRange ? '[range]' : ''} ${Math.round(box.width)}x${Math.round(box.height)} "${label(e)}"`);
        if (isRange && r.width < 96) out.sliders.push(`${Math.round(r.width)}px "${label(e.parentElement)}"`);
        if (r.right > pr.right + 1 || r.left < pr.left - 1) out.offPanel.push(`"${label(e)}"`);
      }
    }
  }
  return out;
};

async function openPanel(pg, name) {
  return pg.evaluate(t => {
    const find = s => [...document.querySelectorAll('header button')].find(s);
    const btn = t === 'Recording' ? find(e => /record/i.test(e.title || '') && /setting/i.test(e.title || '')) || find(e => e.querySelector('.lucide-settings, .lucide-video') && /rec/i.test(e.title || ''))
      : find(e => e.textContent.trim().toLowerCase() === t.toLowerCase());
    if (!btn) return false;
    btn.scrollIntoView({ inline: 'center' }); btn.click(); return true;
  }, name);
}

const b = await chromium.launch();
const results = {};
for (const [dev, opts, minTarget] of DEVICES) {
  const ctx = await b.newContext({ ...opts, deviceScaleFactor: shots ? 2 : 1 });
  const pg = await ctx.newPage();
  for (const name of [...PANELS, 'Perf']) {
    if (name === 'Perf' && dev !== 'desktop') continue; // Perf lays panels side by side: a desktop layout.
    await pg.setViewportSize(opts.viewport);
    await pg.goto(url, { waitUntil: 'networkidle' });
    await pg.waitForTimeout(900);
    let ok;
    ok = await openPanel(pg, name); // Perf opens all five panels side by side.
    // Wait for the panels to finish sliding in (headless frames are slow):
    // the same place three reads running, 400 ms apart.
    let last = '', same = 0;
    for (let i = 0; i < 30 && same < 2; i++) {
      await pg.waitForTimeout(400);
      const now = await pg.evaluate(() => [...document.querySelectorAll('div.fixed.z-50')].map(p => { const r = p.getBoundingClientRect(); return `${r.x|0},${r.y|0},${r.width|0}`; }).join(';'));
      const inside = await pg.evaluate(() => [...document.querySelectorAll('div.fixed.z-50')].every(p => p.getBoundingClientRect().right <= innerWidth + 1));
      same = now && now === last && inside ? same + 1 : 0;
      last = now;
    }
    const m = ok ? await pg.evaluate(measure, { minTarget }) : { panels: 0 };
    results[`${dev}/${name}`] = m;
    if (shots && m.panels) {
      if (name === 'Perf') { await pg.screenshot({ path: path.join(shots, `${dev}-perf.png`) }); continue; }
      // Grow the viewport to the panel's full scroll height so one picture shows it all.
      const h = await pg.evaluate(() => {
        const p = [...document.querySelectorAll('div.fixed.z-50')].find(p => p.getBoundingClientRect().width > 0);
        const sc = [...p.querySelectorAll('*')].find(e => /auto|scroll/.test(getComputedStyle(e).overflowY) && e.scrollHeight > e.clientHeight + 4);
        return sc ? Math.ceil(innerHeight + sc.scrollHeight - sc.clientHeight) : innerHeight;
      });
      await pg.setViewportSize({ width: opts.viewport.width, height: Math.min(h, 6000) });
      await pg.waitForTimeout(400);
      const panel = pg.locator('div.fixed.z-50').filter({ visible: true }).first();
      await panel.screenshot({ path: path.join(shots, `${dev}-${name.toLowerCase()}.png`), animations: 'disabled' });
    }
  }
  await ctx.close();
}
await b.close(); srv.close();

const summary = {};
for (const [k, m] of Object.entries(results)) summary[k] = m.panels ? Object.fromEntries(['truncated', 'tiny', 'faint', 'targets', 'zooms', 'sliders', 'offPanel', 'outside', 'covered'].map(f => [f, m[f].length])) : 'unreachable';
console.log(JSON.stringify(summary, null, 1));
const totals = {};
for (const s of Object.values(summary)) if (typeof s === 'object') for (const [f, n] of Object.entries(s)) totals[f] = (totals[f] || 0) + n;
console.log('totals', JSON.stringify(totals));
if (report) fs.writeFileSync(report, JSON.stringify({ summary, totals, results }, null, 1));

const fails = [];
for (const [k, s] of Object.entries(summary)) {
  if (s === 'unreachable') { fails.push(`${k}: panel did not open`); continue; }
  for (const [f, n] of Object.entries(s)) if (n) fails.push(`${k}: ${n} ${f}`);
}
if (fails.length && !noFail) { console.error('FAIL\n' + fails.join('\n')); process.exit(1); }
console.log(fails.length ? `${fails.length} findings (--no-fail)` : 'PASS');
