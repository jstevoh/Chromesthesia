// 100,000 random formulas: the native engine's reader (native/core/src/formula.cpp) against
// the website's (src/lib/formula.ts), no browser, under a minute:
//   right     50,000 built from the grammar (every operator, function, constant, comparison, ?:)
//   broken    50,000 mutated (cut, doubled, swapped, inserted) and odd edge-case inputs
//   points    each formula at three (t, i, n, w, h) points; same() for numbers, exact refusal text
//   shaky     sin, exp and the like may differ in their last digits from one computer to another,
//             and % or a tangent blows that up. So when two numbers differ, the website's own reader
//             is asked again with those functions, and t, moved by about 1 part in 1e15: if its
//             answer moves by as much, the formula is counted as shaky. Over 1 in 100 fails.
//   --seed=N  another seed        --plant  prove four planted faults in a copied core are caught
//   node scripts/native-formula-random-check.mjs
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const esbuild = createRequire(import.meta.url)('esbuild');
const args = process.argv.slice(2);
const seedArg = args.find(a => a.startsWith('--seed='));
const seedInit = seedArg ? Number(seedArg.slice(7)) : 20261226;
if (!Number.isInteger(seedInit) || seedInit < 0) throw new Error(`bad seed: ${seedArg}`);
const plantMode = args.includes('--plant');

const TOTAL = 100_000, RIGHT_COUNT = 50_000, ODD_COUNT = 3_000;
const POINTS = [[0.37, 0, 16, 320, 180], [2.5, 7, 16, 180, 320], [17.31, 15, 24, 1919, 1081]];
const loadFormula = (math, target) => {
  const code = esbuild.buildSync({
    entryPoints: [path.join(root, 'src/lib/formula.ts')],
    bundle: true, write: false, format: 'iife', globalName: 'M', target,
  }).outputFiles[0].text;
  return new Function('Math', `${code}; return M;`)(math);
};
const { parseFormula, FORMULA_FUNCTIONS, FORMULA_CONSTANTS, MAX_LENGTH } = loadFormula(Math, 'es2022');

// The same reader with a Math whose results are a few last digits off, another way at each call.
// Only the functions that no standard asks to be exact. For es2015, esbuild writes ** as Math.pow.
const EXACT = ['abs', 'sign', 'floor', 'ceil', 'round', 'trunc', 'min', 'max', 'sqrt', 'random'];
let drift = 0;
const off = () => { drift = (Math.imul(drift, 1103515245) + 12345) >>> 0; return 1 + (drift / 2 ** 31 - 1) * 1e-15; };
const rough = Object.create(Math);
for (const name of Object.keys(FORMULA_FUNCTIONS)) if (!EXACT.includes(name)) rough[name] = (...v) => Math[name](...v) * off();
const parseRough = loadFormula(rough, 'es2015').parseFormula;

const work = fs.mkdtempSync(path.join(root, '.chroma-formula-random-'));
const cleanup = () => fs.rmSync(work, { recursive: true, force: true });
process.on('exit', cleanup);
process.on('SIGINT', () => { cleanup(); process.exit(130); });
process.on('SIGTERM', () => { cleanup(); process.exit(143); });

const buildEngine = (from, to) => {
  try {
    execFileSync('cmake', ['-S', from, '-B', to, '-DCMAKE_BUILD_TYPE=Release', '-DCMAKE_CXX_COMPILER=clang++', '-DCMAKE_COMPILE_WARNING_AS_ERROR=ON'], { stdio: 'pipe' });
    execFileSync('cmake', ['--build', to, '--parallel', '4'], { stdio: 'pipe' });
  } catch (e) {
    console.error(`${e.stdout ?? ''}${e.stderr ?? ''}`);
    throw new Error('the native engine does not build');
  }
  return path.join(to, 'chroma-render');
};

// Prefix a leading "point " with \p so render.cpp does not consume the formula as a command.
const escape = (s) => s.replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/\r/g, '\\r').replace(/^point /, '\\point ');
const ask = (tool, lines) => {
  const out = execFileSync(tool, ['formulas'], { input: `${lines.join('\n')}\n`, maxBuffer: 1 << 28 }).toString();
  return out.length ? out.slice(0, -1).split(/\n(?=[=!] )/) : [];
};
const toNumber = (s) => ({ nan: NaN, '-nan': NaN, inf: Infinity, '-inf': -Infinity })[s] ?? Number(s);
// 0 and -0 are two numbers here: one divided by them is Infinity and -Infinity.
const same = (a, b) => Object.is(a, b) || (a !== b || a !== 0) && Math.abs(a - b) <= 1e-12 * Math.max(1, Math.abs(a), Math.abs(b));
const isShaky = (text, p, want, have) => {
  const fn = parseRough(text), gap = Math.abs(have - want);
  for (let k = 0; k < 60; k++) {
    drift = k + 1;
    const moved = fn(p[0] * (1 + (k % 3 - 1) * 1e-15), ...p.slice(1));
    if (Number.isFinite(gap) && Number.isFinite(moved) ? Math.abs(moved - want) >= gap / 2 : !same(moved, want)) return true;
  }
  return false;
};

// Deterministic Mulberry32 PRNG so --seed=0 works too.
let state = seedInit >>> 0;
const rng = () => {
  state = (state + 0x6d2b79f5) >>> 0;
  let x = Math.imul(state ^ (state >>> 15), 1 | state);
  x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
  return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
};
const rnd = (k) => Math.floor(rng() * k), pick = (a) => a[rnd(a.length)];

const FN = Object.entries(FORMULA_FUNCTIONS);
const CONST = Object.keys(FORMULA_CONSTANTS);
const VARS = ['t', 'i', 'n', 'w', 'h'];
const NUMS = ['0', '0.0', '1', '2', '2.5', '.3', '.75', '7.', '10', '0.25', '1e-3', '1.5E+2', '3e0', '42', '0.5'];
const CMP = ['<', '>', '<=', '>=', '==', '!=', '===', '!=='];
const BIN = ['+', '-', '*', '/', '%'];
const WS = [' ', ' ', ' ', '\t', '\n', '\r', '\u00a0', ''];
const MUT_CHARS = [...'0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ_$.,;:?!+-*/%<>()[]{}&|^~=\\\'" \t\n\r\u00a0', 'é', '😀'];

const ws = () => (rnd(10) === 0 ? pick(WS) : '');
const atom = () => {
  const k = rnd(10);
  if (k < 4) return pick(VARS);
  if (k < 8) return pick(NUMS);
  return `Math.${pick(CONST)}`;
};
const safePow = (base, exp) => `(${base})${ws()}**${ws()}(${exp})`;
const num = (d) => {
  if (d <= 0 || rnd(5) === 0) return atom();
  const s = ws(), op = pick(BIN);
  const k = rnd(14);
  if (k < 5) return `${num(d - 1)}${s}${op}${s}${num(d - 1)}`;
  if (k === 5) return `(${num(d - 1)})`;
  if (k === 6) return safePow(num(Math.min(d - 1, 2)), pick(['0', '1', '2', '0.5', '-1', '(0.5 + 0.25)', `(${atom()} % 3)`]));
  if (k === 7) return `(${pick(['-', '+', '- -', '-+', '+-'])}${s}${num(Math.min(d - 1, 2))})`;
  if (k === 8) return `(${truth(d - 1)}${s}?${s}${num(d - 1)}${s}:${s}${num(d - 1)})`;
  if (k === 9) return `(${truth(d - 1)})${s}*${s}${num(d - 1)}`;
  if (k === 10) return `(${num(d - 1)}${s}${pick(['&&', '||'])}${s}${num(d - 1)})`;
  const [name, [min, max]] = pick(FN);
  const count = min + rnd(Math.min(max, 4) - min + 1);
  return `Math.${name}(${Array.from({ length: count }, () => num(d - 1)).join(`,${ws()}`)})`;
};
const truth = (d) => {
  if (d <= 0) return `${num(0)}${ws()}${pick(CMP)}${ws()}${num(0)}`;
  const k = rnd(6);
  if (k < 2) return `${num(d - 1)}${ws()}${pick(CMP)}${ws()}${num(d - 1)}`;
  if (k === 2) return `(${truth(d - 1)}${ws()}${pick(['&&', '||'])}${ws()}${truth(d - 1)})`;
  if (k === 3) return `!(${truth(d - 1)})`;
  if (k === 4) return `!${atom()}`;
  return `${num(Math.min(d - 1, 2))}`;
};
const makeRight = () => {
  for (let tries = 0; tries < 20; tries++) {
    const depth = 1 + rnd(12);
    let s = num(depth);
    if (rnd(12) === 0) s = `${s}${ws()};${ws()}`;
    if (s.length <= MAX_LENGTH) return s;
  }
  return `${num(2)}`;
};
const mutate = (src) => {
  // Split by code point so surrogate pairs (emoji) are never torn into invalid UTF-8.
  const chars = [...src];
  const steps = 1 + (rnd(5) === 0 ? 1 : 0);
  for (let k = 0; k < steps; k++) {
    const op = rnd(4);
    if (op === 0 && chars.length > 0) chars.splice(rnd(chars.length), 1);
    else if (op === 1 && chars.length > 0) { const p = rnd(chars.length); chars.splice(p, 0, chars[p]); }
    else if (op === 2 && chars.length > 1) { const p = rnd(chars.length - 1); [chars[p], chars[p + 1]] = [chars[p + 1], chars[p]]; }
    else chars.splice(rnd(chars.length + 1), 0, pick(MUT_CHARS));
  }
  return chars.join('');
};
const FIXED_ODD = [
  '', '   ', '\t\r\n\u00a0', '😀', 'é', 'π', '1 + 😀', 't\t+\u00a0i\r\n*\nw', '0x', '0x10', '0b10', '0o10',
  '..', '5..', '.', '.e1', '1.2.3', '1.2.3a', '1e999', '1e-999', '1e+999', '1e', '1e+', '010',
  '3t', '3_', '3$', '1a', '1e2_', '1e2$', '1e2.3', 'point 1 2 3 4 5', 'point t', 't\\', '\\', 't\\\\n',
  'Math', 'Math.', 'Math.sin', 'Math.foo(1)', 'Math.random(1)', 'Math.pow(1)', 'Math.max()', 'Math.hypot()',
  '1e+0a', '1e-1.2', '1.5E+2w', '1e5x', '1 / Math.round(-0.5)', '1 / Math.round(-0.2)', '1 / Math.round(0.2)', '1 / Math.min(0, -0)',
  '1 / Math.max(-0, 0)', '1 / Math.max(-0, -0)', '1 / Math.min(1, 0, -0, 0)', '1 / Math.hypot(-0)', '1 / -Math.trunc(0.5)', '1 / (-1 % 1)',
  'constructor', 'toString', '__proto__', 'Math.constructor', 'Math.toString', 'Math.__proto__',
  '-2 ** 2', '+2 ** 2', '!2 ** 2', '1; 2', ';1', '1 ? 2', 'i < 3', 'i < 3 || t', 't ? i < 3 : 1',
  '1 = 2', '2 ^ 3', '1 & 2', '1 | 2', '~1', '1 ++ 2', '1 -- 2', '1 << 2', '1 >> 2', '1 >>> 2', 'a => 1', '1 ?? 2',
  '1 += 2', '1 -= 2', '1 *= 2', '1 /= 2', '1 %= 2', 't // x', 't /* x */',
  '1'.repeat(400), '9'.repeat(1999), '9'.repeat(2001), `0.${'0'.repeat(1200)}1`,
  `${'('.repeat(99)}1${')'.repeat(99)}`, `${'('.repeat(100)}1${')'.repeat(100)}`, `${'('.repeat(101)}1${')'.repeat(101)}`,
  `${'('.repeat(200)}1${')'.repeat(200)}`, `${'-'.repeat(101)}1`, `${'!'.repeat(101)}1`,
  `${'Math.abs('.repeat(101)}1${')'.repeat(101)}`, `${'1?'.repeat(101)}1${':1'.repeat(101)}`, `${'2**'.repeat(101)}1`,
  `${'1+'.repeat(1499)}1`, `${'w+'.repeat(999)}w`, `${'w+'.repeat(1000)}w`, `${'t*'.repeat(750)}t`,
  `${'😀'.repeat(1000)}`, `${'😀'.repeat(1001)}`, `${'1+'.repeat(998)}😀`,
];
const makeOdd = (k) => {
  if (k < FIXED_ODD.length) return FIXED_ODD[k];
  switch (rnd(8)) {
    case 0: return `${'9'.repeat(20 + rnd(500))}${pick(['', '.', '.5', 'e999', 'e-999', 'x', 'a'])}`;
    case 1: return `${'('.repeat(1 + rnd(140))}${num(1)}${')'.repeat(1 + rnd(140))}`;
    case 2: { const n = 100 + rnd(1500); return `${pick(['1+', 't*', 'w-', 'i/']).repeat(n)}1`; }
    case 3: return `${pick(['', '0x', '..', '0', '1.', '1e+', '1e-'])}${pick(['', 'ff', '1.2', '999', 't', '😀', 'é', '\\', '0'])}`;
    case 4: { const ch = pick(['😀', 'é', '∑', '\t', '\r', '\n', '\u00a0']); return `${num(1)}${ch.repeat(1 + rnd(8))}${num(1)}`; }
    case 5: return `${'1+'.repeat(990 + rnd(20))}${pick(['1', '12', '😀', 'é', 't'])}`;
    case 6: return `${pick(['-', '+', '!', 'Math.abs(', '1?', '2**']).repeat(95 + rnd(15))}1${pick(['', ')', ':1']).repeat(95 + rnd(15))}`;
    default: return `${pick(['Math.', '', '1', 't'])}${pick(['^', '=', '&', '|', '~', '++', '--', '<<', '>>', '>>>', '=>', '??', '//', '/*'])}${num(0)}`;
  }
};

const texts = [];
const right = Array.from({ length: RIGHT_COUNT }, makeRight);
for (const s of right) texts.push(s);
for (let k = 0; k < TOTAL - RIGHT_COUNT - ODD_COUNT; k++) texts.push(mutate(right[k % right.length]));
for (let k = 0; k < ODD_COUNT; k++) texts.push(makeOdd(k));

const webResults = texts.map(text => {
  try { return { ok: true, fn: parseFormula(text), hasRandom: text.includes('random') }; }
  catch (e) { return { ok: false, msg: e.message }; }
});

const evaluate = (tool) => {
  const stats = { numbers: 0, refusals: 0, shaky: 0, random: 0, countDiff: 0 };
  const fails = [];
  const escaped = texts.map(escape);
  for (let pi = 0; pi < POINTS.length; pi++) {
    const p = POINTS[pi];
    const got = ask(tool, [`point ${p.join(' ')}`, ...escaped]);
    if (got.length !== texts.length) {
      stats.countDiff++;
      fails.push({ kind: 'count', text: `point ${p}`, detail: `${got.length} answers to ${texts.length} formulas` });
      continue;
    }
    for (let k = 0; k < texts.length; k++) {
      const w = webResults[k], answer = got[k] ?? '', text = texts[k];
      if (!w.ok) {
        if (answer === `! ${w.msg}`) stats.refusals++;
        else fails.push({ kind: 'refusal', k, text, detail: `web: ! ${w.msg} | native: ${answer}` });
        continue;
      }
      if (!answer.startsWith('= ')) {
        fails.push({ kind: 'refusal', k, text, detail: `web gave a number, native: ${answer}` });
        continue;
      }
      if (w.hasRandom) { stats.random++; continue; }
      const want = w.fn(...p), have = toNumber(answer.slice(2));
      if (same(want, have)) stats.numbers++;
      else if (isShaky(text, p, want, have)) stats.shaky++;
      else fails.push({ kind: 'value', k, pi, text, detail: `at ${p} web: ${want}, native: ${have}` });
    }
  }
  return { stats, fails };
};

if (plantMode) {
  const core = path.join(work, 'core'), build = path.join(work, 'plant-build');
  fs.cpSync(path.join(root, 'native/core'), core, { recursive: true });
  const srcPath = path.join(core, 'src/formula.cpp');
  const orig = fs.readFileSync(srcPath, 'utf8');
  const baseTool = buildEngine(core, build);
  const base = evaluate(baseTool);
  const baseKeys = new Set(base.fails.map(f => `${f.kind}:${f.k}:${f.pi ?? -1}`));
  const plants = [
    ['wrong precedence', 'value', 'k == 4 ? find(SUM, s) : find(TERM, s)', 'k == 4 ? find(TERM, s) : find(SUM, s)'],
    ['wrong function', 'value', 'case SIN: return std::sin(a[0]);', 'case SIN: return std::cos(a[0]);'],
    ['zero without its sign', 'value', 'std::copysign(a[0] - f >= 0.5 ? f + 1 : f, a[0])', '(a[0] - f >= 0.5 ? f + 1 : f)'],
    ['refusal in other words', 'refusal', 'fail("The formula is empty");', 'fail("Formula is empty");'],
  ];
  let bad = 0;
  for (const [label, kind, from, to] of plants) {
    if (!orig.includes(from)) throw new Error(`plant target missing: ${from}`);
    fs.writeFileSync(srcPath, orig.replace(from, to));
    const tool = buildEngine(core, build);
    const res = evaluate(tool);
    const hit = res.fails.find(f => f.kind === kind && !baseKeys.has(`${f.kind}:${f.k}:${f.pi ?? -1}`));
    if (hit) console.log(`caught (${label}): ${JSON.stringify(hit.text.slice(0, 60))} — ${hit.detail}`);
    else { console.error(`MISSED (${label})`); bad++; }
  }
  process.exit(bad ? 1 : 0);
}

const started = Date.now();
const tool = buildEngine(path.join(root, 'native/core'), path.join(work, 'build'));
const { stats, fails } = evaluate(tool);
const secs = ((Date.now() - started) / 1000).toFixed(1);
console.log(`seed      ${seedInit} (${texts.length} formulas x ${POINTS.length} points, ${secs}s)`);
console.log(`same      ${stats.numbers} numbers, ${stats.refusals} refusals, ${stats.shaky} shaky, ${stats.random} random skipped`);
if (stats.shaky * 100 > stats.numbers + stats.shaky) {
  fails.push({ kind: 'shaky', text: '', detail: `shaky rate too high: ${stats.shaky} of ${stats.numbers + stats.shaky}` });
}
if (fails.length) {
  const seen = new Set();
  const unique = fails.filter(f => { const id = `${f.kind}:${f.detail.split(' | ')[0]}`; return seen.has(id) ? false : (seen.add(id), true); });
  console.error(`\nFAIL (${fails.length} total, ${unique.length} distinct)`);
  for (const f of unique.slice(0, 20)) console.error(`- ${JSON.stringify(f.text.slice(0, 80))}\n    ${f.detail}`);
  process.exit(1);
}
console.log('\nOK: native engine matches web across random formulas');
