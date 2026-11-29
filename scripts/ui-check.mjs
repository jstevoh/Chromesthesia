// UI check for the ChromaGlass restyle: serves a built dist/ and measures, on a
// 1440x900 desktop and a 390x844 phone, what the restyle promises.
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
  const chrome = [...document.querySelectorAll('header button, header input, footer button')].filter(vis);
  const unreachable = chrome.filter(e => { const r = e.getBoundingClientRect(); return (r.left < -1 || r.right > innerWidth + 1) && !scrollsX(e); }).length;
  const headerButtons = [...document.querySelectorAll('header button')].filter(vis);
  const under44 = headerButtons.filter(e => { const r = e.getBoundingClientRect(); return Math.min(r.width, r.height) < 44; }).length;
  const green = /rgba?\((16, 185, 129|52, 211, 153|0, 255, 65|34, 197, 94)/;
  // Tailwind 4's emerald is oklch, hue about 150-175; count those too.
  const oklchGreen = str => [...str.matchAll(/oklch\(([\d.]+%?) ([\d.]+) ([\d.]+)/g)].some(m => +m[2] > 0.08 && +m[3] >= 140 && +m[3] <= 180);
  const greens = [...document.querySelectorAll('body *')].filter(vis).filter(e => { const cs = getComputedStyle(e); const all = cs.color + cs.backgroundColor + cs.borderTopColor + cs.boxShadow + cs.accentColor; return green.test(all) || oklchGreen(all); }).length;
  const icon = document.querySelector('link[rel~="icon"]')?.getAttribute('href') || null;
  const touchIcon = document.querySelector('link[rel="apple-touch-icon"]')?.getAttribute('href') || null;
  return { bodyBg: getComputedStyle(document.body).backgroundColor, font: getComputedStyle(document.body).fontFamily.split(',')[0].replace(/"/g, ''),
    greenElements: greens, unreachableControls: unreachable, headerButtonsUnder44: under44, headerButtons: headerButtons.length, icon, touchIcon,
    pageWiderThanScreen: document.documentElement.scrollWidth > innerWidth };
};

const b = await chromium.launch();
const out = {};
for (const [name, opts] of [['desktop', { viewport: { width: 1440, height: 900 } }], ['phone', { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }]]) {
  const ctx = await b.newContext({ ...opts, deviceScaleFactor: shots ? 2 : 1 });
  const pg = await ctx.newPage();
  await pg.goto(url, { waitUntil: 'networkidle' });
  await pg.waitForTimeout(1500);
  const m = await pg.evaluate(measure);
  for (const k of ['icon', 'touchIcon']) if (m[k]) m[k + 'Status'] = (await pg.request.get(new URL(m[k], url).href)).status();
  // Open each panel and count leftover green there too.
  for (const tab of ['Optical', 'Drone', 'Seq', 'Visuals', 'Mixer']) {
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
if (out.phone.headerButtonsUnder44) fails.push(`phone: ${out.phone.headerButtonsUnder44} header buttons under 44 px`);
if (fails.length) { console.error('FAIL\n' + fails.join('\n')); process.exit(1); }
console.log('PASS');
