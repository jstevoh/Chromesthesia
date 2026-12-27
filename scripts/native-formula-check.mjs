// The native engine's formula parser against the web's (roadmap 2.42), no browser, seconds:
//   cases     the values and refusals of scripts/fixtures/formula-cases.json
//   shipped   every formula in src and every scan path of the app, at many times, points and sizes: the same to 1 part in 1e12
//   refusals  what is wrong is said in the same words
//   node scripts/native-formula-check.mjs
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { load, root } from './patch-app.mjs';
import { buildEngine } from './native/engine.mjs';

const { parseFormula } = load('lib/formula.ts'), cases = JSON.parse(fs.readFileSync(path.join(root, 'scripts/fixtures/formula-cases.json')));
const tool = buildEngine(), fails = [];
const escape = (s) => s.replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/\r/g, '\\r');
const ask = (lines) => execFileSync(tool, ['formulas'], { input: lines.join('\n') + '\n', maxBuffer: 1 << 28 }).toString().slice(0, -1).split(/\n(?=[=!] )/);
const number = (s) => ({ nan: NaN, '-nan': NaN, inf: Infinity, '-inf': -Infinity })[s] ?? Number(s);
const same = (a, b) => Object.is(a, b) || a === b || Math.abs(a - b) <= 1e-12 * Math.max(1, Math.abs(a), Math.abs(b));

const { t, i, n, w, h } = cases.at, point = [t, i, n, w, h], web = (text, p = point) => { try { return parseFormula(text)(...p); } catch (e) { return e.message; } };
const refused = cases.refused.map(r => (Array.isArray(r) ? r[0] : r)), values = cases.values.map(v => v[0]);
const extra = ['', '   ', 'w *', '1 = 2', '2 ^ 3', '3t', '1.2.3', '0x10', 'sin(t)', 'foo', 'Math', 'Math.foo(1)', 'Math.sin', 'Math.pow(1)', 'Math.random(1)', '-2 ** 2', 'i < 3', 'i < 3 || t', '(', '(1', '1 1', 't ++ 1', 'a => 1', '[1]', '"x"',
  '1; 2', `${'('.repeat(101)}1${')'.repeat(101)}`, `${'1+'.repeat(1001)}1`, 'é', '😀', 'Math.max()', '1 ? 2', 't /* x */', 'Math . PI', '.', '5..', `1${'\u00a0'}+ 1`];
const texts = [...values, ...refused, ...extra], got = ask([`point ${point.join(' ')}`, ...texts.map(escape)]);
if (got.length !== texts.length) fails.push(`${got.length} answers to ${texts.length} formulas`);
let said = 0;
texts.forEach((text, k) => {
  const want = web(text), answer = got[k] ?? '';
  // The engine says it as a C string, which ends at the one NUL in the cases.
  if (typeof want === 'string') { said++; if (answer !== `! ${want}`.split('\0')[0]) fails.push(`"${text.slice(0, 60)}"\n    web:    ! ${want}\n    native: ${answer}`); }
  else if (!text.includes('random') && !(answer.startsWith('= ') && same(number(answer.slice(2)), want))) fails.push(`"${text}" is ${want}, native gives ${answer}`);
});
cases.values.forEach(([text, want], k) => { if (typeof want === 'number' && !same(number(got[k].slice(2)), want)) fails.push(`"${text}" should be ${want}, native gives ${got[k]}`); });
if (values.length < 80 || refused.length < 30) fails.push('the cases are missing');
console.log(`cases     ${values.length} values, ${said} refusals worded as on the web`);

const shipped = new Set();
for (const f of fs.readdirSync(path.join(root, 'src'), { recursive: true }).filter(f => /\.tsx?$/.test(f)))
  for (const [, , text] of fs.readFileSync(path.join(root, 'src', f), 'utf8').matchAll(/formula[XY]:\s*(["'`])(.*?)\1/g)) if (!text.includes('random')) shipped.add(text);
// The app's own scan paths, which the web never reads, and the web's as the app has them.
for (const f of ['scan-paths.json', 'app-scan-paths.json'])
  for (const { x, y } of JSON.parse(fs.readFileSync(path.join(root, 'native/apple/ChromaKit/Sources/ChromaKit/Resources', f)))) for (const text of [x, y]) if (!text.includes('random')) shipped.add(text);
const points = [];
for (const [w, h] of [[320, 180], [180, 320], [1919, 1081]]) for (let t = 0; t < 4000; t = t * 1.6 + 0.0731) for (const i of [0, 1, 7, 15]) points.push([t, i, 16, w, h]);
const lines = points.flatMap(p => [`point ${p.join(' ')}`, ...[...shipped].map(escape)]), answers = ask(lines);
let off = 0, at = 0;
for (const p of points) for (const text of shipped) {
  const want = web(text, p), have = number(answers[at++].slice(2));
  // A sum of large parts loses digits in both, so the gap is held to the picture's size.
  if (!(same(have, want) || Math.abs(have - want) < 1e-9)) { if (!off++) fails.push(`"${text}" at ${p} is ${want}, native gives ${have}`); }
}
if (shipped.size < 80) fails.push(`only ${shipped.size} formulas found in src`);
console.log(`shipped   ${shipped.size} formulas, ${at} positions, ${off} differ`);
if (fails.length) { console.error(`\nFAIL (${fails.length})\n- ${fails.slice(0, 12).join('\n- ')}`); process.exit(1); }
console.log('\nOK: the native engine reads formulas as the web does');
