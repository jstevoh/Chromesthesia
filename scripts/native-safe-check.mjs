// Builds the native C++ sound engine and tools/stress.cpp under Clang's AddressSanitizer,
// UndefinedBehaviorSanitizer, and float-cast-overflow checker (no CMake, no Mac-only flags),
// runs 8 deterministic seeds in parallel, and verifies every chroma_core.h call and every
// chroma_params.h parameter was exercised with zero faults and finite audio samples.
// The memory checker finds only what a play reaches, so tools/stress.cpp plays everything at once: hosts, films, clocks,
// numbers past every limit. Without the three mends of 2026-12-26 (#145) seven of the eight seeds fail.
//   node scripts/native-safe-check.mjs           run the sanitizer suite
//   node scripts/native-safe-check.mjs --plant   plant 5 faults in a temp copy and confirm each is caught
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const coreDir = path.join(root, 'native/core');
const stressPath = path.join(coreDir, 'tools/stress.cpp');
const patchesPath = path.join(root, 'native/apple/ChromaKit/Sources/ChromaKit/Resources/patches.json');

const CXX_FLAGS = [
  '-std=c++20', '-O1', '-g', '-fno-omit-frame-pointer',
  '-fsanitize=address,undefined,float-cast-overflow',
  '-fno-sanitize-recover=all',
];
const SEEDS = [101, 2026, 4242, 7777, 31415, 99991, 1337, 55555];
const SEED_SECONDS = 3.0;
const CONCURRENCY = 4;

function run(cmd, args, opts = {}) {
  return new Promise((resolve) => {
    const child = spawn(cmd, args, { ...opts, stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (d) => { stdout += d; });
    child.stderr.on('data', (d) => { stderr += d; });
    child.on('error', (err) => resolve({ code: -1, signal: null, stdout, stderr: `${stderr}\n${err.message}` }));
    child.on('close', (code, signal) => resolve({ code, signal, stdout, stderr }));
  });
}

function sanitizerEnv() {
  return {
    ...process.env,
    ASAN_OPTIONS: 'halt_on_error=1:symbolize=1',
    UBSAN_OPTIONS: 'print_stacktrace=1:halt_on_error=1',
  };
}

function listCoreSources(dir) {
  const srcDir = path.join(dir, 'src');
  return fs.readdirSync(srcDir).filter((f) => f.endsWith('.cpp')).sort().map((f) => path.join(srcDir, f));
}

function parseHeaderCalls(headerPath) {
  const text = fs.readFileSync(headerPath, 'utf8');
  const names = new Set();
  for (const m of text.matchAll(/\b(chroma_[a-z0-9_]+)\s*\(/g)) names.add(m[1]);
  return [...names].sort();
}

function parseHeaderParams(paramsPath) {
  const text = fs.readFileSync(paramsPath, 'utf8');
  const params = [];
  for (const m of text.matchAll(/^\s*P\((\d+),\s*\w+,\s*"([\w.]+)"/gm)) {
    params.push({ id: Number(m[1]), key: m[2] });
  }
  return params;
}

function extractFormulas(outPath) {
  const patches = JSON.parse(fs.readFileSync(patchesPath, 'utf8'));
  const formulas = new Set();
  for (const p of patches) {
    if (typeof p.data?.formulaX === 'string' && p.data.formulaX.trim()) formulas.add(p.data.formulaX);
    if (typeof p.data?.formulaY === 'string' && p.data.formulaY.trim()) formulas.add(p.data.formulaY);
  }
  fs.writeFileSync(outPath, [...formulas].join('\n') + '\n');
  return formulas.size;
}

function parseOutput(stdout) {
  const calls = new Map();
  const params = new Map();
  let done = '';
  for (const line of stdout.split(/\r?\n/)) {
    if (line.startsWith('CALL ')) {
      const [, name, n] = line.split(' ');
      calls.set(name, (calls.get(name) ?? 0) + Number(n));
    } else if (line.startsWith('PARAM ')) {
      const [, id, , n] = line.split(' ');
      params.set(Number(id), (params.get(Number(id)) ?? 0) + Number(n));
    } else if (line.startsWith('DONE ')) {
      done = line;
    }
  }
  return { calls, params, done };
}

function summarizeFault(text) {
  const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
  const firstIdx = lines.findIndex((l) =>
    /ERROR: AddressSanitizer|runtime error:|Assertion failed|Assertion `|FAULT:/.test(l));
  if (firstIdx < 0) return lines.slice(0, 8).join('\n');
  const picked = lines.slice(firstIdx, firstIdx + 10);
  return picked.join('\n');
}

function copyDir(from, to) {
  fs.mkdirSync(to, { recursive: true });
  for (const entry of fs.readdirSync(from, { withFileTypes: true })) {
    const src = path.join(from, entry.name);
    const dst = path.join(to, entry.name);
    if (entry.isDirectory()) copyDir(src, dst);
    else fs.copyFileSync(src, dst);
  }
}

async function compileObject(src, obj, dir) {
  const args = [...CXX_FLAGS, '-I', path.join(dir, 'include'), '-I', path.join(dir, 'src'), '-c', src, '-o', obj];
  return run('clang++', args);
}

async function buildObjects(dir, objDir, sources) {
  fs.mkdirSync(objDir, { recursive: true });
  const objects = [];
  let next = 0;
  async function worker() {
    while (next < sources.length) {
      const i = next++;
      const src = sources[i];
      const obj = path.join(objDir, `${path.basename(src, '.cpp')}.o`);
      objects[i] = obj;
      const res = await compileObject(src, obj, dir);
      if (res.code !== 0) {
        throw new Error(`compile failed for ${path.basename(src)}:\n${res.stderr || res.stdout}`);
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(4, sources.length) }, worker));
  return objects;
}

async function linkBinary(objects, outBin) {
  const res = await run('clang++', [...CXX_FLAGS, ...objects, '-o', outBin]);
  if (res.code !== 0) throw new Error(`link failed:\n${res.stderr || res.stdout}`);
}

async function runPool(items, concurrency, fn) {
  const results = new Array(items.length);
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const i = next++;
      results[i] = await fn(items[i], i);
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, worker));
  return results;
}

function replaceOnce(filePath, target, replacement) {
  const orig = fs.readFileSync(filePath, 'utf8');
  const idx = orig.indexOf(target);
  if (idx < 0) throw new Error(`plant anchor not found in ${path.basename(filePath)}: ${target}`);
  fs.writeFileSync(filePath, orig.slice(0, idx) + replacement + orig.slice(idx + target.length));
  return orig;
}

async function runPlant(work) {
  const plantCore = path.join(work, 'core');
  copyDir(coreDir, plantCore);
  const formulasFile = path.join(work, 'formulas.txt');
  extractFormulas(formulasFile);

  const sources = [...listCoreSources(plantCore), path.join(plantCore, 'tools/stress.cpp')];
  const objDir = path.join(work, 'obj');
  const baseObjects = await buildObjects(plantCore, objDir, sources);
  const objByFile = new Map(sources.map((s, i) => [path.relative(plantCore, s), baseObjects[i]]));

  const plants = [
    {
      name: 'read one past buffer end',
      rel: 'src/engine.cpp',
      fileMatch: 'engine.cpp',
      match: /heap-buffer-overflow|container-overflow/,
      target: 'p.heights = heightsOf(p.rgba, w, h);',
      replacement: 'volatile uint8_t planted_oob = p.rgba.data()[p.rgba.size()]; (void)planted_oob;\n    p.heights = heightsOf(p.rgba, w, h);',
    },
    {
      name: 'use after free',
      rel: 'src/engine.cpp',
      fileMatch: 'engine.cpp',
      match: /heap-use-after-free/,
      target: 'void chroma_destroy(ChromaEngine *e) { delete e; }',
      replacement: 'void chroma_destroy(ChromaEngine *e) { delete e; volatile double planted_uaf = e->rate; (void)planted_uaf; }',
    },
    {
      name: 'signed integer overflow',
      rel: 'src/master.cpp',
      fileMatch: 'master.cpp',
      match: /signed integer overflow/,
      target: 'void Master::render(float *left, float *right, Sample from, int n) {',
      replacement: 'void Master::render(float *left, float *right, Sample from, int n) {\n  { volatile int planted_a = 0x7fffffff; int planted_b = planted_a + n; (void)planted_b; }',
    },
    {
      name: 'double too large made an int',
      rel: 'src/master.cpp',
      fileMatch: 'master.cpp',
      match: /outside the range of representable values of type 'int'|float-cast-overflow/,
      target: 'stage.process(left, right, n);',
      replacement: '{ volatile double planted_d = 1e20 + static_cast<double>(n); int planted_i = static_cast<int>(planted_d); (void)planted_i; }\n  stage.process(left, right, n);',
    },
    {
      name: 'NaN in the sound',
      rel: 'src/master.cpp',
      fileMatch: 'stress.cpp',
      match: /non-finite sample/,
      target: 'stage.process(left, right, n);\n}',
      replacement: 'stage.process(left, right, n);\n  if (n > 0) left[0] = std::nanf("");\n}',
    },
  ];

  let missed = 0;
  for (let i = 0; i < plants.length; i++) {
    const p = plants[i];
    const targetFile = path.join(plantCore, p.rel);
    const orig = replaceOnce(targetFile, p.target, p.replacement);
    try {
      const patchedObj = path.join(work, `plant-${i}.o`);
      const cRes = await compileObject(targetFile, patchedObj, plantCore);
      if (cRes.code !== 0) throw new Error(`planted compile failed for ${p.name}:\n${cRes.stderr || cRes.stdout}`);
      const objs = baseObjects.map((o) => (o === objByFile.get(p.rel) ? patchedObj : o));
      const bin = path.join(work, `stress-plant-${i}`);
      await linkBinary(objs, bin);
      const r = await run(bin, ['101', '0.5', formulasFile], { env: sanitizerEnv() });
      const combined = `${r.stderr}\n${r.stdout}`;
      const ok = r.code !== 0 && p.match.test(combined) && combined.includes(p.fileMatch);
      if (ok) {
        const excerpt = summarizeFault(combined);
        const loc = excerpt.match(/\b([a-zA-Z0-9_.-]+\.(?:cpp|hpp|h):\d+(?::\d+)?)/)?.[1] ?? p.fileMatch;
        const firstLine = excerpt.split('\n')[0];
        console.log(`caught: ${p.name} (${loc}) — ${firstLine}`);
      } else {
        missed++;
        console.error(`MISSED: ${p.name} (exit=${r.code}, signal=${r.signal})\n${summarizeFault(combined)}`);
      }
    } finally {
      fs.writeFileSync(targetFile, orig);
    }
  }
  if (missed > 0) {
    throw new Error(`missed ${missed} of ${plants.length} planted faults`);
  }
  console.log(`OK: caught all ${plants.length} planted faults`);
}

async function runCheck(work) {
  const startMs = Date.now();
  const formulasFile = path.join(work, 'formulas.txt');
  const formulaCount = extractFormulas(formulasFile);
  const expectedCalls = parseHeaderCalls(path.join(coreDir, 'include/chroma_core.h'));
  const expectedParams = parseHeaderParams(path.join(coreDir, 'include/chroma_params.h'));

  const sources = [...listCoreSources(coreDir), stressPath];
  const bin = path.join(work, 'stress');
  const buildStart = Date.now();
  const objs = await buildObjects(coreDir, path.join(work, 'obj'), sources);
  await linkBinary(objs, bin);
  const buildSec = ((Date.now() - buildStart) / 1000).toFixed(2);

  const results = await runPool(SEEDS, CONCURRENCY, async (seed) => {
    const res = await run(bin, [String(seed), String(SEED_SECONDS), formulasFile], { env: sanitizerEnv() });
    return { seed, ...res };
  });

  const fault = results.find((r) => r.code !== 0 || r.signal !== null);
  if (fault) {
    const report = summarizeFault(`${fault.stderr}\n${fault.stdout}`);
    throw new Error(`seed ${fault.seed} exited with code=${fault.code} signal=${fault.signal}\n${report}`);
  }

  const totalCalls = new Map();
  const totalParams = new Map();
  for (const r of results) {
    const parsed = parseOutput(r.stdout);
    if (!parsed.done) {
      throw new Error(`seed ${r.seed} finished without DONE summary`);
    }
    for (const [k, v] of parsed.calls) totalCalls.set(k, (totalCalls.get(k) ?? 0) + v);
    for (const [k, v] of parsed.params) totalParams.set(k, (totalParams.get(k) ?? 0) + v);
  }

  const missingCalls = expectedCalls.filter((name) => (totalCalls.get(name) ?? 0) === 0);
  const missingParams = expectedParams.filter((p) => (totalParams.get(p.id) ?? 0) === 0);
  if (missingCalls.length > 0) {
    throw new Error(`chroma_core.h calls never made: ${missingCalls.join(', ')}`);
  }
  if (missingParams.length > 0) {
    console.error(`FAIL: parameters never set: ${missingParams.map((p) => `${p.id}:${p.key}`).join(', ')}`);
    process.exit(1);
  }

  const totalSec = ((Date.now() - startMs) / 1000).toFixed(2);
  console.log(`OK: ${SEEDS.length} seeds x ${SEED_SECONDS}s, ${expectedCalls.length} calls, ${expectedParams.length} params, ${formulaCount} formulas, build ${buildSec}s, total ${totalSec}s`);
}

const work = fs.mkdtempSync(path.join(os.tmpdir(), 'chroma-safe-'));
try {
  if (process.argv.includes('--plant')) await runPlant(work);
  else await runCheck(work);
} catch (err) {
  console.error(`FAIL: ${err.message}`);
  process.exitCode = 1; // process.exit would leave the folder, 20 MB, behind
} finally {
  fs.rmSync(work, { recursive: true, force: true });
}
