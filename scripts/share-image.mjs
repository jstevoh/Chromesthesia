// Draws the picture a shared link shows (PLAN 11): the first visit's demo picture with
// sixteen scan points crossing it as they do in its patch, each filled with the colour
// under it, over the app's name. Run from the repo root:
//   node scripts/share-image.mjs [out.jpg]
// Chat apps keep a link's picture by its address, so a redrawn one gets a new name here
// and in index.html. Uses the cloud sessions' Playwright (npm i -D playwright elsewhere).
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { transformWithEsbuild } from 'vite';
const { chromium } = createRequire(import.meta.url)('playwright');

const out = process.argv[2] || 'public/share-1.jpg';
const W = 1200, H = 630;
const src = 'src/firstRun/demoPicture.ts';
const { code } = await transformWithEsbuild(fs.readFileSync(src, 'utf8'), path.resolve(src));
const icon = 'data:image/svg+xml;base64,' + fs.readFileSync('public/icon.svg').toString('base64');

const b = await chromium.launch();
const pg = await b.newPage({ viewport: { width: W, height: H } });
await pg.setContent(`<!doctype html><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Geist:wght@500;600">
<body style="margin:0"><canvas width="${W}" height="${H}"></canvas>`, { waitUntil: 'networkidle' });
await pg.addScriptTag({ content: code.replaceAll('export function', 'function').replace(/export \{[^}]*\};?/, '') + '\nwindow.drawDemoPicture = drawDemoPicture;' });
const drawn = await pg.evaluate(async ({ W, H, icon }) => {
  const load = s => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = s; });
  const [picture, logo] = await Promise.all([load(window.drawDemoPicture(W / H)), load(icon)]);
  // A missing font would quietly give another face, so stop instead.
  const faces = (await Promise.all(['600 92px Geist', '500 33px Geist'].map(f => document.fonts.load(f)))).flat().length;
  if (faces < 2) throw new Error('Geist did not load');
  const x = document.querySelector('canvas').getContext('2d', { willReadFrequently: true });
  x.drawImage(picture, 0, 0, W, H);

  // Read every colour first, so no point reads its neighbour's ring.
  const n = 16;
  const points = Array.from({ length: n }, (_, i) => {
    const px = W * 0.06 + (i + 0.5) / n * W * 0.88, py = H * 0.365 + Math.sin(1.34 + i * 0.55) * H * 0.235;
    const [r, g, b] = x.getImageData(Math.round(px), Math.round(py), 1, 1).data;
    const lit = c => Math.round(c + (255 - c) * 0.28); // a little lighter than the picture, so a point reads as lit
    return { px, py, fill: `rgb(${lit(r)}, ${lit(g)}, ${lit(b)})`, size: 15 + 13 * (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255 };
  });

  // The lower part darkens so the name reads.
  const shade = x.createLinearGradient(0, H * 0.55, 0, H);
  shade.addColorStop(0, 'rgba(10, 10, 11, 0)'); shade.addColorStop(0.38, 'rgba(10, 10, 11, 0.72)'); shade.addColorStop(1, 'rgba(10, 10, 11, 0.92)');
  x.fillStyle = shade; x.fillRect(0, H * 0.55, W, H * 0.45);

  for (const p of points) {
    x.beginPath(); x.arc(p.px, p.py, p.size + 3, 0, 7); x.fillStyle = 'rgba(10, 10, 11, 0.45)'; x.fill();
    x.beginPath(); x.arc(p.px, p.py, p.size, 0, 7); x.fillStyle = p.fill; x.fill();
    x.lineWidth = 5; x.strokeStyle = '#fff'; x.stroke();
  }

  // The name and line stay inside the middle 630 px, which is all a square preview keeps.
  x.textAlign = 'left'; x.textBaseline = 'alphabetic'; x.fillStyle = '#fff';
  x.font = '600 76px Geist'; x.letterSpacing = '-2.5px';
  const mark = 74, gap = 18, name = x.measureText('Chromesthesia').width, left = (W - mark - gap - name) / 2;
  x.drawImage(logo, left, 463, mark, mark);
  x.fillText('Chromesthesia', left + mark + gap, 526);
  x.textAlign = 'center'; x.letterSpacing = '0px'; x.font = '500 34px Geist'; x.fillStyle = 'rgba(255, 255, 255, 0.86)';
  const line = 'Play any picture as sound';
  x.fillText(line, W / 2, 585);
  return { jpeg: document.querySelector('canvas').toDataURL('image/jpeg', 0.88), left, nameWidth: mark + gap + name };
}, { W, H, icon });
await b.close();
const bytes = Buffer.from(drawn.jpeg.split(',')[1], 'base64');
fs.writeFileSync(out, bytes);
console.log(`${out}: ${Math.round(bytes.length / 1024)} KB; name and icon ${Math.round(drawn.nameWidth)} px wide from ${Math.round(drawn.left)}`);
if (drawn.left < (W - H) / 2) { console.error('The name runs outside the middle square'); process.exit(1); }
