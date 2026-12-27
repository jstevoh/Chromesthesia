// ThreadSanitizer check of native/core against the thread contract in chroma_core.h:
// compiles native/core/src/*.cpp with native/core/tools/threads.cpp under -fsanitize=thread
// and runs at least four seeds within 90 seconds, failing on any race report, non-zero exit,
// or call that never ran. With --plant it copies native/core to a temporary folder, removes
// three guards (a plain variable replacing an atomic, a relaxed exchange replacing acquire, and
// a direct write bypassing Handoff), and verifies ThreadSanitizer reports each one.
//   node scripts/native-threads-check.mjs
//   node scripts/native-threads-check.mjs --plant
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const plant = process.argv.includes('--plant');
const SEEDS = [1, 42, 1337, 2026];
const SECONDS = 5;
const BUDGET_SECONDS = 90;

const EXPECTED = {
  audio: ['render', 'render_at', 'set', 'midi', 'song'],
  control: [
    'set', 'get', 'begin', 'end', 'formula', 'playing', 'input', 'input_level',
    'bus_delay', 'host', 'follow_clock', 'send_clock', 'clock_tempo', 'send_midi',
    'read_colours', 'loop', 'step', 'play_step', 'playhead',
  ],
  reader: ['read', 'meter'],
  pictures: ['set_picture', 'set_frame'],
  input: ['write'],
  midi: ['take_midi'],
  clock: ['hear_clock'],
};

const PLANTS = [
  {
    name: 'plain atomic (ChromaEngine::sounding)',
    file: 'src/engine.cpp',
    edits: [
      ['std::atomic<int> sounding{0};', 'int sounding = 0;'],
      ['sounding.store(scanner.sounding(), std::memory_order_relaxed);', 'sounding = scanner.sounding();'],
      ['sounding.store(count, std::memory_order_relaxed);', 'sounding = count;'],
      ['sounding.store(0, std::memory_order_relaxed);', 'sounding = 0;'],
      ['return e->sounding.load(std::memory_order_relaxed);', 'return e->sounding;'],
    ],
  },
  {
    name: 'relaxed acquire (Handoff::take)',
    file: 'src/handoff.hpp',
    edits: [
      ['Held *x = next.exchange(nullptr, std::memory_order_acquire);', 'Held *x = next.exchange(nullptr, std::memory_order_relaxed);'],
    ],
  },
  {
    name: 'bypassed handoff (ChromaEngine::picture)',
    file: 'src/engine.cpp',
    edits: [
      ['pictures.give(std::move(p));', 'picture = std::move(p);'],
    ],
  },
];

const work = fs.mkdtempSync(path.join(os.tmpdir(), 'chroma-threads-'));
process.on('exit', () => fs.rmSync(work, { recursive: true, force: true }));

let useSetarch = false;

function compile(coreDir, outBin) {
  const srcDir = path.join(coreDir, 'src');
  const sources = fs.readdirSync(srcDir).filter((f) => f.endsWith('.cpp')).sort().map((f) => path.join(srcDir, f));
  sources.push(path.join(coreDir, 'tools', 'threads.cpp'));
  const args = [
    '-std=c++20', '-O1', '-g', '-fsanitize=thread', '-pthread',
    `-I${path.join(coreDir, 'include')}`,
    `-I${srcDir}`,
    ...sources,
    '-o', outBin,
  ];
  const res = spawnSync('clang++', args, { encoding: 'utf8', maxBuffer: 1 << 24 });
  if (res.error || res.status !== 0) {
    throw new Error(`clang++ failed (${res.error?.message ?? res.status}):\n${res.stdout ?? ''}${res.stderr ?? ''}`);
  }
}

function runTool(bin, seed, seconds) {
  const env = { ...process.env, TSAN_OPTIONS: 'halt_on_error=1' };
  const exec = () => (useSetarch
    ? spawnSync('setarch', ['-R', bin, String(seed), String(seconds)], { encoding: 'utf8', env, maxBuffer: 1 << 24 })
    : spawnSync(bin, [String(seed), String(seconds)], { encoding: 'utf8', env, maxBuffer: 1 << 24 }));
  let res = exec();
  let combined = `${res.stdout ?? ''}${res.stderr ?? ''}`;
  if (!useSetarch && process.platform === 'linux' && combined.includes('unexpected memory mapping')) {
    console.log('ThreadSanitizer reported "unexpected memory mapping"; retrying under setarch -R');
    useSetarch = true;
    res = exec();
    combined = `${res.stdout ?? ''}${res.stderr ?? ''}`;
  }
  return { res, combined };
}

function parseCounts(stdout) {
  const counts = {};
  for (const line of stdout.trim().split('\n')) {
    if (!line) continue;
    const [thread, ...pairs] = line.trim().split(/\s+/);
    counts[thread] = {};
    for (const pair of pairs) {
      const eq = pair.indexOf('=');
      if (eq < 0) continue;
      counts[thread][pair.slice(0, eq)] = Number(pair.slice(eq + 1));
    }
  }
  return counts;
}

function applyPlant(destCore, item) {
  const target = path.join(destCore, item.file);
  let text = fs.readFileSync(target, 'utf8');
  for (const [from, to] of item.edits) {
    const first = text.indexOf(from);
    if (first < 0) throw new Error(`plant pattern not found in ${item.file}: ${from}`);
    if (text.indexOf(from, first + 1) >= 0) throw new Error(`plant pattern not unique in ${item.file}: ${from}`);
    text = text.slice(0, first) + to + text.slice(first + from.length);
  }
  fs.writeFileSync(target, text);
}

function hasTsanReport(text) {
  return text.includes('WARNING: ThreadSanitizer:') || text.includes('FATAL: ThreadSanitizer:');
}

function runPlant() {
  let ok = true;
  for (let i = 0; i < PLANTS.length; i++) {
    const item = PLANTS[i];
    const dir = path.join(work, `plant-${i}`);
    fs.cpSync(path.join(root, 'native', 'core'), dir, { recursive: true });
    applyPlant(dir, item);
    const bin = path.join(work, `chroma-threads-plant-${i}`);
    compile(dir, bin);
    const { res, combined } = runTool(bin, 1, SECONDS);
    const reported = combined.includes('WARNING: ThreadSanitizer: data race');
    if ((res.status !== 0 || res.signal !== null) && reported) {
      const firstLine = combined.split('\n').find((l) => l.includes('WARNING: ThreadSanitizer: data race'))?.trim() ?? '';
      console.log(`caught ${item.name} (${firstLine})`);
    } else {
      ok = false;
      console.error(`missed ${item.name}: status=${res.status} signal=${res.signal}\n${combined}`);
    }
  }
  if (!ok) process.exit(1);
}

function runNormal() {
  const started = Date.now();
  const bin = path.join(work, 'chroma-threads');
  compile(path.join(root, 'native', 'core'), bin);
  let totalCalls = 0;
  for (const seed of SEEDS) {
    const { res, combined } = runTool(bin, seed, SECONDS);
    if (res.error || res.signal || res.status !== 0 || hasTsanReport(combined)) {
      console.error(`FAIL seed=${seed} status=${res.status} signal=${res.signal ?? 'none'}`);
      console.error(combined.trimEnd());
      process.exit(1);
    }
    const counts = parseCounts(res.stdout ?? '');
    const missing = [];
    let seedCalls = 0;
    for (const [thread, names] of Object.entries(EXPECTED)) {
      for (const name of names) {
        const n = counts[thread]?.[name];
        if (!Number.isFinite(n) || n <= 0) missing.push(`${thread}.${name}`);
        else seedCalls += n;
      }
    }
    if (missing.length > 0) {
      console.error(`FAIL seed=${seed} calls never made: ${missing.join(', ')}`);
      console.error((res.stdout ?? '').trimEnd());
      process.exit(1);
    }
    totalCalls += seedCalls;
    console.log(`seed ${seed}: ${seedCalls} calls, 0 reports`);
    for (const line of (res.stdout ?? '').trim().split('\n')) console.log(`  ${line}`);
  }
  const elapsed = (Date.now() - started) / 1000;
  if (elapsed >= BUDGET_SECONDS) {
    console.error(`FAIL exceeded ${BUDGET_SECONDS}s budget (${elapsed.toFixed(1)}s)`);
    process.exit(1);
  }
  console.log(`OK ${SEEDS.length} seeds, ${totalCalls} calls, 0 reports, ${elapsed.toFixed(1)}s`);
}

if (plant) runPlant();
else runNormal();
