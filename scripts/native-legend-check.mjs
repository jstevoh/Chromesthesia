// The Apple app's legend and note names against the web's (roadmap 2.56), a second, no browser.
// scripts/fixtures/native-legend.json holds what src/legend/noteLegend.ts answers: the notes round
// the colour circle for every wheel and scale on two roots, the words for sixty mappings, and where
// names go while points move. ChromaKit's LegendTests.swift must come to the same. Here: the fixture is what today's web says.
//   node scripts/native-legend-check.mjs           compare
//   node scripts/native-legend-check.mjs --write   write the fixture again, after a change to the legend
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
const esbuild = createRequire(import.meta.url)('esbuild');

const root = path.resolve(import.meta.dirname, '..'), FIXTURE = path.join(root, 'scripts/fixtures/native-legend.json');
const js = esbuild.buildSync({
  stdin: { contents: `export * from './src/lib/perceptual'; export * from './src/legend/noteLegend'; export * from './src/mapping/wheels';`, resolveDir: root, loader: 'ts' },
  bundle: true, write: false, format: 'esm', platform: 'neutral',
}).outputFiles[0].text;
const M = await import('data:text/javascript;base64,' + Buffer.from(js).toString('base64'));
let seed = 20251225;
const chance = () => (seed = (seed * 16807) % 2147483647) / 2147483647, one = (all) => all[Math.floor(chance() * all.length)];
const short = (n) => Math.round(n * 1e4) / 1e4;

const arcs = [];
for (const wheel of M.HUE_WHEELS) for (const scale of [null, ...Object.keys(M.SCALES)]) for (const rootPc of [0, 7]) {
  const steps = scale && M.SCALES[scale].map(s => (s + rootPc) % 12).sort((a, b) => a - b);
  const all = wheel === 'even' ? M.hueArcs(rootPc, steps) : M.wheelArcs(wheel, steps);
  arcs.push({ wheel, scale, root: rootPc, arcs: all.map(a => [M.NOTE_NAMES.indexOf(a.note), short(a.from), short(a.to)]) });
}

const TRAITS = Object.keys(M.HIGHER), words = [];
for (let nth = 0; nth < 60; nth++) {
  // Two traits to choose from, so that one is used most and ties happen.
  const two = [one(TRAITS), nth % 3 ? 'hue' : one(TRAITS)];
  const ask = {
    frequency: Array.from({ length: 16 }, () => one(two)), amplitude: Array.from({ length: 16 }, () => one(two)), enabled: Array.from({ length: 16 }, () => nth % 10 > 0 && chance() < 0.5),
    pitchMode: one(['octaves', 'linear', 'picture']), pitchModSemis: one([0, 12]), freqMod: one([0, 200]), freqRange: one([0, 880]), hueWheel: one(M.HUE_WHEELS),
  };
  const { frequency, amplitude, ...rest } = ask;
  words.push({ ...ask, says: M.describeSound({ mappings: frequency.map((f, i) => ({ frequency: f, amplitude: amplitude[i] })), ...rest }) });
}

const names = [];
for (let film = 0; film < 4; film++) {
  const sides = [], at = Array.from({ length: 16 }, () => [chance() * 390, chance() * 700]), clear = film % 2 ? [{ x: 12, y: 60, w: 240, h: 110 }] : [];
  const steps = Array.from({ length: 6 }, () => {
    const points = at.map((p) => { p[0] += chance() * 40 - 20; p[1] += chance() * 40 - 20; return chance() < 0.15 ? null : { x: short(p[0]), y: short(p[1]), w: one([28, 36]) }; });
    const boxes = M.placeNames(points, 18, 14, { x: 2, y: 2, w: 386, h: 696 }, clear, sides);
    return { points: points.map(p => p && [p.x, p.y, p.w]), boxes: boxes.map(b => b && [short(b.x), short(b.y)]) };
  });
  names.push({ clear: clear.map(c => [c.x, c.y, c.w, c.h]), steps });
}

const lines = (all) => all.map(x => `  ${JSON.stringify(x)}`).join(',\n');
const now = `{\n "arcs": [\n${lines(arcs)}\n ],\n "words": [\n${lines(words)}\n ],\n "names": [\n${lines(names)}\n ]\n}\n`;
if (process.argv.includes('--write')) fs.writeFileSync(FIXTURE, now);
const placed = names.flatMap(f => f.steps.flatMap(s => s.boxes)).filter(Boolean).length;
console.log(`${arcs.length} colour circles, ${words.length} mappings (${['wheel', 'ramp', 'still'].map(k => `${words.filter(w => w.says.kind === k).length} ${k}`).join(', ')}), ${placed} names placed`);
if (fs.readFileSync(FIXTURE, 'utf8') !== now) { console.error('FAIL: the web\'s legend has changed: --write, and ChromaKit\'s LegendTests'); process.exit(1); }
console.log('OK: the app is held to what the web says today');
