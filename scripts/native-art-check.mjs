// The Apple app's generated pictures against the web's (roadmap 2.56), seconds, in Chromium.
// scripts/fixtures/native-art.json holds what src/art/generated.ts draws from known chances, two
// pictures of each of its six figures, as 16 by 16 colours. ChromaKit's test (LookTests.swift, on
// a Mac) draws the same with Core Graphics and must come to the same colours. Here: the
// fixture is what today's web draws.
//   node scripts/native-art-check.mjs           compare
//   node scripts/native-art-check.mjs --write   write the fixture again, after a change to the pictures
import fs from 'node:fs';
import path from 'node:path';
import { chromium, esbuild, root } from './patch-app.mjs';

const FIXTURE = path.join(root, 'scripts/fixtures/native-art.json'), SIDE = 16, EACH = 2;
const NAMES = ['spirals', 'rings', 'kaleidoscope', 'curves', 'mandala', 'wormhole'];
const code = (await esbuild.build({ entryPoints: [path.join(root, 'src/art/generated.ts')], bundle: true, write: false, format: 'iife', globalName: 'M' })).outputFiles[0].text;
const b = await chromium.launch(), pg = await b.newPage();
await pg.setContent('<!doctype html><body>');
await pg.addScriptTag({ content: code });
const drawn = await pg.evaluate(async ([SIDE, EACH]) => {
  const chances = (seed) => { let s = seed; return () => (s = (s * 16807) % 2147483647) / 2147483647; };
  const found = {}, all = [];
  for (let seed = 1; all.length < 6 * EACH; seed++) {
    // The seventh chance chooses the figure: one before it for the colours, five for the plasma.
    const look = chances(seed * 7919); let figure; for (let i = 0; i < 7; i++) figure = Math.floor(look() * 6);
    if ((found[figure] ??= 0) >= EACH) continue;
    found[figure]++;
    const image = new Image(); image.src = window.M.generateProceduralArt(512, chances(seed * 7919)); await image.decode();
    const c = document.createElement('canvas'); c.width = c.height = 512;
    const x = c.getContext('2d'); x.fillStyle = '#000'; x.fillRect(0, 0, 512, 512); x.drawImage(image, 0, 0);
    const d = x.getImageData(0, 0, 512, 512).data, sums = new Array(SIDE * SIDE * 3).fill(0), cell = 512 / SIDE;
    for (let i = 0; i < 512 * 512; i++) for (let k = 0; k < 3; k++) sums[(Math.floor(Math.floor(i / 512) / cell) * SIDE + Math.floor((i % 512) / cell)) * 3 + k] += d[i * 4 + k];
    all.push({ seed: seed * 7919, figure, colours: sums.map(s => Math.round(s / cell / cell)) });
  }
  return all.sort((a, b) => a.figure - b.figure || a.seed - b.seed);
}, [SIDE, EACH]);
await b.close();

const now = drawn.map(({ figure, ...one }) => ({ figure: NAMES[figure], ...one }));
if (process.argv.includes('--write')) fs.writeFileSync(FIXTURE, `[\n${now.map(one => JSON.stringify(one)).join(',\n')}\n]\n`);
const kept = JSON.parse(fs.readFileSync(FIXTURE, 'utf8')), fails = [];
if (kept.length !== now.length) fails.push(`the fixture has ${kept.length} pictures, not ${now.length}`);
const apart = (a, b) => a.reduce((sum, v, i) => sum + Math.abs(v - b[i]), 0) / a.length;
for (const [i, one] of now.entries()) {
  const far = one.seed === kept[i]?.seed ? apart(one.colours, kept[i].colours) : Infinity;
  console.log(`${one.figure.padEnd(13)} ${String(one.seed).padEnd(7)} ${far.toFixed(2)} of 255 apart; from the next picture ${apart(one.colours, now[(i + 1) % now.length].colours).toFixed(1)}`);
  if (!(far < 1)) fails.push(`${one.figure} from ${one.seed} is another picture now: --write, and ChromaKit's tests on a Mac`);
}
if (fails.length) { console.error(`\nFAIL\n- ${fails.join('\n- ')}`); process.exit(1); }
console.log('\nOK: the app is held to what the web draws today');
