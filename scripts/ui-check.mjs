// UI check for the ChromaGlass restyle: serves a built dist/ and measures, on a
// 1440x900 desktop, a 768x1024 iPad and a 390x844 phone, what the restyle and the
// phone pass (roadmap 1.35) promise. On the two touch screens that is also: every
// header, footer and picture control at least 44 px, no button label in the footer on
// three lines, a pinch that zooms the page, and a header that stays still.
//   node scripts/ui-check.mjs [distDir] [--shots outDir]
// Uses the Playwright that ships with the cloud sessions (npm i -D playwright elsewhere).
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const si = args.indexOf('--shots');
const shots = si >= 0 ? args[si + 1] : null;
const dir = path.resolve(args.find((a, i) => !a.startsWith('--') && (si < 0 || i !== si + 1)) || 'dist');
const types = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json' };
const srv = http.createServer((q, s) => {
  let p = path.join(dir, decodeURIComponent(q.url.split('?')[0]));
  if (!fs.existsSync(p) || fs.statSync(p).isDirectory()) { if (path.extname(p)) { s.writeHead(404); return s.end(); } p = path.join(dir, 'index.html'); }
  s.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' });
  fs.createReadStream(p).pipe(s);
}).listen(0);
const url = `http://localhost:${srv.address().port}/`;

const measure = () => {
  const vis = e => { const r = e.getBoundingClientRect(); const cs = getComputedStyle(e); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none'; };
  const scrollsX = e => { for (let a = e.parentElement; a; a = a.parentElement) { const o = getComputedStyle(a).overflowX; if ((o === 'auto' || o === 'scroll') && a.scrollWidth > a.clientWidth) return true; } return false; };
  const chrome = [...document.querySelectorAll('header button, header input, footer button, footer a')].filter(vis);
  const unreachable = chrome.filter(e => { const r = e.getBoundingClientRect(); return (r.left < -1 || r.right > innerWidth + 1) && !scrollsX(e); }).length;
  const headerButtons = [...document.querySelectorAll('header button')].filter(vis);
  const under44 = headerButtons.filter(e => { const r = e.getBoundingClientRect(); return Math.min(r.width, r.height) < 44; }).length;
  // Everything a finger can hit outside the panels; a slider counts its height.
  const small = [...document.querySelectorAll('header button, header input, footer button, footer a, main button, main label, button.fixed')].filter(vis)
    .filter(e => { const r = e.getBoundingClientRect(); return (e.matches('input') ? r.height : Math.min(r.width, r.height)) < 44; })
    .map(e => `${(e.title || e.textContent || e.type).trim().slice(0, 24)} ${Math.round(e.getBoundingClientRect().height)}px`);
  // Lines each footer label is set on, from its text's own boxes.
  const footerLines = Math.max(0, ...[...document.querySelectorAll('footer span, footer button, footer a')].filter(vis).filter(e => !e.children.length && e.textContent.trim())
    .map(e => { const g = document.createRange(); g.selectNodeContents(e); return new Set([...g.getClientRects()].map(r => Math.round(r.top))).size; }));
  const footerBoxes = [...document.querySelectorAll('footer button > span:last-child, footer a, footer > div:last-child > *')].filter(vis).map(e => { const g = document.createRange(); g.selectNodeContents(e); return g.getBoundingClientRect(); });
  const footerOverlaps = footerBoxes.filter((a, i) => footerBoxes.some((c, j) => j > i && Math.min(a.right, c.right) - Math.max(a.left, c.left) > 1 && Math.min(a.bottom, c.bottom) - Math.max(a.top, c.top) > 1)).length;
  const green = /rgba?\((16, 185, 129|52, 211, 153|0, 255, 65|34, 197, 94)/;
  // Tailwind 4's emerald is oklch, hue about 150-175; count those too.
  const oklchGreen = str => [...str.matchAll(/oklch\(([\d.]+%?) ([\d.]+) ([\d.]+)/g)].some(m => +m[2] > 0.08 && +m[3] >= 140 && +m[3] <= 180);
  const greens = [...document.querySelectorAll('body *')].filter(vis).filter(e => { const cs = getComputedStyle(e); const all = cs.color + cs.backgroundColor + cs.borderTopColor + cs.boxShadow + cs.accentColor; return green.test(all) || oklchGreen(all); }).length;
  const icon = document.querySelector('link[rel~="icon"]')?.getAttribute('href') || null;
  const touchIcon = document.querySelector('link[rel="apple-touch-icon"]')?.getAttribute('href') || null;
  return { bodyBg: getComputedStyle(document.body).backgroundColor, font: getComputedStyle(document.body).fontFamily.split(',')[0].replace(/"/g, ''),
    greenElements: greens, unreachableControls: unreachable, headerButtonsUnder44: under44, headerButtons: headerButtons.length, small, footerLines, footerOverlaps, icon, touchIcon,
    pageWiderThanScreen: document.documentElement.scrollWidth > innerWidth };
};

// How far two fingers spreading on the picture zoom the page: 1 is not at all.
const pinch = async (ctx, pg) => {
  const cdp = await ctx.newCDPSession(pg);
  const y = pg.viewportSize().height * 0.7, x = pg.viewportSize().width / 2;
  const touch = (type, d) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: d ? [{ x: x - d, y, id: 0 }, { x: x + d, y, id: 1 }] : [] });
  await touch('touchStart', 40);
  for (let d = 45; d <= 120; d += 5) await touch('touchMove', d);
  await touch('touchEnd');
  await pg.waitForTimeout(300);
  return +(await pg.evaluate(() => visualViewport.scale)).toFixed(2);
};
// Style writes to the header and footer in two seconds with nobody touching anything.
const restless = pg => pg.evaluate(() => new Promise(done => {
  let n = 0;
  const o = new MutationObserver(l => { n += l.length; });
  for (const e of document.querySelectorAll('header, footer')) o.observe(e, { attributes: true, attributeFilter: ['style'] });
  setTimeout(() => { o.disconnect(); done(n); }, 2000);
}));

const b = await chromium.launch();
const out = {};
for (const [name, opts] of [['desktop', { viewport: { width: 1440, height: 900 } }], ['ipad', { viewport: { width: 768, height: 1024 }, isMobile: true, hasTouch: true }], ['phone', { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }]]) {
  const ctx = await b.newContext({ ...opts, deviceScaleFactor: shots ? 2 : 1 });
  const pg = await ctx.newPage();
  await pg.goto(url, { waitUntil: 'networkidle' });
  await pg.waitForTimeout(1500);
  const m = await pg.evaluate(measure);
  for (const k of ['icon', 'touchIcon']) if (m[k]) m[k + 'Status'] = (await pg.request.get(new URL(m[k], url).href)).status();
  m.idleStyleWrites = await restless(pg);
  if (shots) await pg.screenshot({ path: path.join(shots, `${name}-page.png`) });
  if (opts.hasTouch) m.pinchZoom = await pinch(ctx, pg);
  // The footer again at a sideways iPad's width and a small laptop's.
  if (name === 'desktop') for (const width of [1024, 1280]) {
    await pg.setViewportSize({ width, height: 800 });
    await pg.waitForTimeout(300);
    const f = await pg.evaluate(measure);
    m[`footer${width}`] = { lines: f.footerLines, overlaps: f.footerOverlaps };
    if (width === 1280) await pg.setViewportSize(opts.viewport);
  }
  // Open each panel and count leftover green there too.
  for (const tab of ['Presets', 'Optical', 'Drone', 'Seq', 'Visuals', 'Mixer']) {
    await pg.goto(url, { waitUntil: 'networkidle' });
    await pg.waitForTimeout(800);
    const opened = await pg.evaluate(t => { const btn = [...document.querySelectorAll('header button')].find(e => e.textContent.trim().toLowerCase() === t.toLowerCase()); if (!btn) return false; btn.scrollIntoView({ inline: 'center' }); btn.click(); return true; }, tab);
    if (!opened) { m[`panel${tab}`] = 'unreachable'; continue; }
    await pg.waitForTimeout(900);
    m[`panel${tab}Green`] = (await pg.evaluate(measure)).greenElements;
    if (shots) await pg.screenshot({ path: path.join(shots, `${name}-${tab.toLowerCase()}.png`) });
  }
  out[name] = m;
  await ctx.close();
}
await b.close(); srv.close();
console.log(JSON.stringify(out, null, 2));

const fails = [];
for (const [n, m] of Object.entries(out)) {
  if (m.bodyBg !== 'rgb(10, 10, 11)') fails.push(`${n}: ground is ${m.bodyBg}, not #0A0A0B`);
  if (m.font !== 'Geist') fails.push(`${n}: font is ${m.font}`);
  if (m.greenElements) fails.push(`${n}: ${m.greenElements} elements still green`);
  for (const k of Object.keys(m)) if (k.startsWith('panel') && m[k]) fails.push(`${n}: ${k} = ${m[k]}`);
  if (m.unreachableControls) fails.push(`${n}: ${m.unreachableControls} header/footer controls off screen`);
  if (m.pageWiderThanScreen) fails.push(`${n}: page scrolls sideways`);
  if (m.iconStatus !== 200 || m.touchIconStatus !== 200) fails.push(`${n}: icon ${m.iconStatus}, touch icon ${m.touchIconStatus}`);
}
for (const n of ['ipad', 'phone']) {
  const m = out[n];
  if (m.headerButtonsUnder44) fails.push(`${n}: ${m.headerButtonsUnder44} header buttons under 44 px`);
  if (m.small.length) fails.push(`${n}: under 44 px: ${m.small.join(', ')}`);
  if (m.footerLines > 2) fails.push(`${n}: a footer label takes ${m.footerLines} lines`);
  if (!(m.pinchZoom > 1.5)) fails.push(`${n}: a pinch leaves the page at ${m.pinchZoom}x`);
}
for (const [n, m] of Object.entries(out)) {
  for (const w of [1024, 1280]) if (m[`footer${w}`] && (m[`footer${w}`].overlaps || m[`footer${w}`].lines > 2)) fails.push(`${n}: footer at ${w} px: ${JSON.stringify(m[`footer${w}`])}`);
  if (m.footerOverlaps) fails.push(`${n}: ${m.footerOverlaps} footer labels overlap`);
  if (m.idleStyleWrites) fails.push(`${n}: the header and footer moved ${m.idleStyleWrites} times in 2 s with nobody touching them`);
}
if (fails.length) { console.error('FAIL\n' + fails.join('\n')); process.exit(1); }
console.log('PASS');
