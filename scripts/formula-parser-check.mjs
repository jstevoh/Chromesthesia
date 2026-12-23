// Check for the formula parser (PLAN 2 and 14a, roadmap 1.23), no browser, a few seconds:
//   shipped  - every formula in src, at 16 points over many times and sizes, gives the very
//              same number (every bit) as the plain JavaScript it used to be run as
//   made up  - so do thousands of random formulas built from the grammar
//   cases    - the values and refusals in scripts/fixtures/formula-cases.json, which the
//              native core will be held to as well
//   document - docs/formula-grammar.md lists exactly the names and limits the parser has
//   limits   - long and deeply nested text is refused, not run
//   no code  - nothing in src turns text into code
//   node scripts/formula-parser-check.mjs
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
const require = createRequire(import.meta.url);
const esbuild = require('esbuild');
const root = path.resolve(import.meta.dirname, '..');
const read = f => fs.readFileSync(path.join(root, f), 'utf8');
const fails = [];

const js = esbuild.buildSync({
  stdin: { contents: `export * from './src/lib/formula'; export { RACK_PATCHES } from './src/rack/patches';`, resolveDir: root, loader: 'ts' },
  bundle: true, write: false, format: 'cjs', platform: 'node', external: ['lucide-react'],
}).outputFiles[0].text;
const m = { exports: {} };
new Function('module', 'exports', 'require', js)(m, m.exports, n => n === 'lucide-react' ? new Proxy({}, { get: () => null }) : require(n));
const { parseFormula, FORMULA_FUNCTIONS, FORMULA_CONSTANTS, MAX_LENGTH, MAX_DEPTH, RACK_PATCHES } = m.exports;

// Both sides draw the same random numbers, so formulas with Math.random compare too.
const random = Math.random;
let seed = 1;
const seeded = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
const from = (s, f) => { seed = s; Math.random = seeded; try { return f(); } finally { Math.random = random; } };
const plainOf = text => { const f = new Function('t', 'i', 'n', 'w', 'h', 'Math', `return ${text.trim()}`); return (...a) => f(...a, Math); };

/** Largest gap between the parser and plain JavaScript; not-the-same counts even at 0 (-0, NaN). */
function compare(text, points) {
  const f = parseFormula(text), plain = plainOf(text);
  let off = 0;
  for (const p of points) {
    const a = from(7, () => f(...p)), b = from(7, () => plain(...p));
    if (!Object.is(a, b)) { if (!off++) fails.push(`"${text}" at ${p} is ${a}, plain JavaScript gives ${b}`); }
  }
  return off;
}

// ---------- shipped ----------
const files = fs.readdirSync(path.join(root, 'src'), { recursive: true }).filter(f => /\.tsx?$/.test(f)).map(f => `src/${f}`);
const shipped = new Set(RACK_PATCHES.flatMap(p => [p.settings.formulaX, p.settings.formulaY]));
let written = 0;
for (const f of files) for (const [, , text] of read(f).matchAll(/formula[XY]:\s*(["'`])(.*?)\1/g)) { shipped.add(text); written++; }
if (written < 150 || RACK_PATCHES.length < 8) fails.push(`only ${written} formulas found in src (the check is broken)`);
const points = [];
for (const [w, h] of [[320, 180], [180, 320], [1, 1], [1919, 1081]]) for (let t = 0; t < 4000; t = t * 1.17 + 0.0731) for (let i = 0; i < 16; i++) points.push([t, i, 16, w, h]);
let off = 0;
for (const text of shipped) {
  try { off += compare(text, points); } catch (e) { fails.push(`shipped formula refused: ${text} (${e.message})`); }
}
console.log(`shipped   ${shipped.size} different formulas, ${shipped.size * points.length} positions, ${off} differ from plain JavaScript`);

// ---------- made up ----------
// Truth values are only made where JavaScript turns them into numbers, or tests them.
const rnd = k => Math.floor(seeded() * k), pick = a => a[rnd(a.length)];
const [FN, CONST] = [Object.entries(FORMULA_FUNCTIONS ?? {}), Object.keys(FORMULA_CONSTANTS ?? {})];
const num = d => d <= 0 || rnd(6) === 0 ? pick(['t', 'i', 'n', 'w', 'h', '0', '1', '2.5', '.3', '1e-3', '7.', `Math.${pick(CONST)}`]) : pick([
  () => `${num(d - 1)} ${pick(['+', '-', '*', '/', '%'])} ${num(d - 1)}`,
  () => `${num(d - 1)}${pick(['+', '-', '*', '/', '%'])}(${num(d - 1)})`,
  () => `(${num(d - 1)})`,
  () => `(${num(d - 1)}) ** ${num(d - 1)}`,
  () => `(${pick(['-', '+', '- -', '-+'])}${num(0)})`,
  () => `(${truth(d - 1)} ? ${num(d - 1)} : ${num(d - 1)})`,
  () => `(${truth(d - 1)}) * ${num(d - 1)}`,
  () => `(${num(d - 1)} ${pick(['&&', '||'])} ${num(d - 1)})`,
  () => { const [name, [min, max]] = pick(FN); return `Math.${name}(${Array.from({ length: min + rnd(Math.min(max, 4) - min + 1) }, () => num(d - 1)).join(', ')})`; },
])();
const truth = d => d <= 0 ? `${num(0)} ${pick(['<', '>', '<=', '>=', '==', '!=', '===', '!=='])} ${num(0)}` : pick([
  () => `${num(d - 1)} ${pick(['<', '>', '<=', '>=', '==', '!=', '===', '!=='])} ${num(d - 1)}`,
  () => `${truth(d - 1)} ${pick(['&&', '||'])} ${truth(d - 1)}`,
  () => `!(${truth(d - 1)})`, () => `!${num(0)}`, () => num(d - 1),
])();
let made = 0, madeOff = 0, numbers = 0;
if (FN.length) for (seed = 20261222; made < 20000; made++) {
  const s = seed, text = num(4); const after = seed;
  if (text.length <= (MAX_LENGTH ?? 0)) {
    const at = [[0, 0, 16, 320, 180], [2.37, 5, 16, 320, 180], [61.2, 15, 16, 1919, 1081]];
    try { madeOff += compare(text, at); if (at.some(p => Number.isFinite(parseFormula(text)(...p)))) numbers++; }
    catch (e) { fails.push(`made-up formula refused: ${text} (${e.message}, seed ${s})`); }
  }
  seed = after;
}
if (numbers < made / 3) fails.push(`only ${numbers} made-up formulas gave a number (the check is broken)`);
console.log(`made up   ${made} formulas (${numbers} with a number at some point), ${madeOff} positions differ`);

// ---------- cases ----------
const { at, values, refused } = JSON.parse(read('scripts/fixtures/formula-cases.json'));
const here = [at.t, at.i, at.n, at.w, at.h];
for (const [text, want] of values) {
  try {
    const got = parseFormula(text)(...here);
    if (!(Math.abs(got - want) <= 1e-12 * Math.max(1, Math.abs(want)))) fails.push(`"${text}" gives ${got}, not ${want}`);
    if (typeof got !== 'number') fails.push(`"${text}" gives a ${typeof got}`);
  } catch (e) { fails.push(`"${text}" refused: ${e.message}`); }
}
const why = new Map();
for (const text of refused) {
  try { parseFormula(text); fails.push(`took ${JSON.stringify(text)}`); }
  catch (e) {
    why.set(text, e.message);
    // The message is shown to the player before ". The last working formula is still playing."
    if (e.constructor.name !== 'FormulaError' || !/^[A-Z“].*[^.]$/s.test(e.message) || e.message.length > 120) fails.push(`${JSON.stringify(text)} was refused with "${e.message}"`);
  }
}
console.log(`cases     ${values.length} values, ${refused.length} refused`);
for (const text of ['wi', 'sin(t)', 'w/', '(w', 'i ^ 2', 'i < 3', 'Math.sin(1, 2)', 't.constructor', "alert('x')"]) console.log(`            ${text.padEnd(16)} ${why.get(text) ?? (() => { try { parseFormula(text); return 'TAKEN'; } catch (e) { return e.message; } })()}`);

// ---------- limits ----------
const deep = (k, open, shut) => open.repeat(k) + 'w' + shut.repeat(k);
const limit = [
  ['at the length limit', 'w+'.repeat(MAX_LENGTH / 2 - 1) + 'w ', true],
  ['over it', 'w+'.repeat(MAX_LENGTH / 2) + 'w', false],
  ['50 brackets deep', deep(50, '(', ')'), true],
  ...[['(', ')'], ['-(', ')'], ['- ', ''], ['!', ''], ['Math.abs(', ')'], ['1?', ':1'], ['1?1:', ''], ['2**', '']].map(([a, b]) =>
    [`${JSON.stringify(a)} nested past the limit`, deep(MAX_DEPTH + 1, a, b), false]),
];
for (const [what, text, ok] of limit) {
  let took = true, said = '';
  try { parseFormula(text)(...here); } catch (e) { took = false; said = e.message; }
  if (took !== ok) fails.push(`${what}: ${took ? 'taken' : `refused (${said})`}`);
  if (!took && !/too (long|deep)/.test(said)) fails.push(`${what}: refused for another reason (${said})`);
}

// ---------- document ----------
const doc = read('docs/formula-grammar.md');
const listed = [...doc.matchAll(/^\| `Math\.(\w+)(?:\(([^)]*)\))?` \|/gm)];
const args = s => { const a = s.split(',').map(x => x.trim()).filter(Boolean); return s.includes('…') ? [a.length - 1, Infinity] : [a.length, a.length]; };
const docs = JSON.stringify(listed.map(([, name, a]) => a === undefined ? name : `${name} ${args(a)}`).sort());
const code = JSON.stringify([...CONST, ...FN.map(([name, [a, b]]) => `${name} ${[a, b]}`)].sort());
if (docs !== code) fails.push(`docs/formula-grammar.md lists ${docs}, the parser has ${code}`);
for (const k of [MAX_LENGTH, MAX_DEPTH]) if (!doc.includes(`**${k}**`)) fails.push(`docs/formula-grammar.md doesn't give the limit ${k}`);

// ---------- no code ----------
for (const f of files) read(f).split('\n').forEach((line, k) => {
  if (/\bnew Function\b|\bFunction\(|\beval\(/.test(line.replace(/\/\/.*$/, ''))) fails.push(`${f}:${k + 1} turns text into code: ${line.trim()}`);
});

if (fails.length) { console.error(`FAIL\n${fails.slice(0, 40).join('\n')}${fails.length > 40 ? `\n... and ${fails.length - 40} more` : ''}`); process.exit(1); }
console.log('PASS');
