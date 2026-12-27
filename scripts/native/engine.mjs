// Shared by the checks of the native engine (native/core): builds its command line tool, and
// writes a patch as the app has it into the tool's score.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { load, root } from '../patch-app.mjs';

const ts = createRequire(import.meta.url)('typescript');

// clang, because it is Apple's compiler.
export const work = fs.mkdtempSync(path.join(os.tmpdir(), 'chroma-native-'));
process.on('exit', () => fs.rmSync(work, { recursive: true, force: true }));

/** The tool's path, built from today's source. With `asserts`, a fault the engine looks for in itself ends the tool. */
export function buildEngine({ asserts = false } = {}) {
  const from = path.join(root, 'native/core'), to = path.join(work, 'build');
  try {
    execFileSync('cmake', ['-S', from, '-B', to, '-DCMAKE_BUILD_TYPE=Release', '-DCMAKE_CXX_COMPILER=clang++', '-DCMAKE_COMPILE_WARNING_AS_ERROR=ON', ...(asserts ? ['-DCMAKE_CXX_FLAGS_RELEASE=-O3'] : [])], { stdio: 'pipe' });
    execFileSync('cmake', ['--build', to, '--parallel', '4'], { stdio: 'pipe' });
  } catch (e) {
    console.error(`${e.stdout ?? ''}${e.stderr ?? e}`);
    throw new Error('the native engine does not build');
  }
  return path.join(to, 'chroma-render');
}

/** Every effect's sliders as the app's menus have them, by effect: { id, label, default }. */
export const SLIDERS = (() => {
  const app = fs.readFileSync(path.join(root, 'src/App.tsx'), 'utf8'), from = app.search(/^const EFFECT_PARAMS\b/m), to = app.indexOf('\n};', from);
  if (from < 0 || to < 0) throw new Error('EFFECT_PARAMS not found in src/App.tsx');
  return new Function(ts.transpile(`${app.slice(from, to + 3)}\nreturn EFFECT_PARAMS;`))();
})();

const { PATCHES } = load('presets/index.ts'), { CLASSIC_MAPPING } = load('mapping/presets.ts');
const each = (x, n = 16) => Array.from({ length: n }, () => x);

/** A shipped patch in the saved format's fields, with what App.tsx's applyPatch fills in. */
export function savedPatch({ settings: s, mapping }) {
  const { scaleLock, activePreset: _place, ...same } = s;
  return {
    pitchMode: 'octaves', hueWheel: 'even', colourMode: 'oklab', glide: 0.05, pitchModSemis: 12, voiceCount: 16, fewVoicesOn: each(true, 8), playOnChange: false,
    changeAmount: 0.12, loudnessContour: 0.7, autoLevel: true, triggerThreshold: 0.1, rack: null, scanPointSize: 1, isScanSpeedSynced: false, voiceWaveShapes: each('auto'),
    ...same,
    isScaleLocked: scaleLock ?? false, quantizeAmount: s.quantizeAmount || 1, sequenceLength: s.sequenceLength || 32,
    adsr: each(s.adsr ?? { attack: 0.1, decay: 0.2, sustain: 0.5, release: 0.8 }), voiceMappings: each({ ...CLASSIC_MAPPING, ...mapping }),
  };
}
/** dB after a shipped patch's effects (src/audio/levels.ts); 0 for one without a trim. */
export const trimOf = (name) => load('audio/levels.ts').SCANNER_TRIM[name] ?? 0;
export { PATCHES };

const KEYS = new Set([...fs.readFileSync(path.join(root, 'native/core/include/chroma_params.h'), 'utf8').matchAll(/ P\(\d+,\s*\w+,\s*"([\w.]+)"/g)].map(m => m[1]));
const value = (v) => (typeof v === 'boolean' ? +v : v);
/** The score's lines that load a patch, or some of its fields. What the engine has no parameter for yet is left out. */
export function scoreOf(patch) {
  const lines = [];
  // A patch may have no Rack, or no cables: the last one's must not stay.
  if ('rack' in patch) lines.push('set rack.model 0 none', 'set rack.rate 0 0.45', ...[0, 1, 2, 3].map(i => `set rack.cables.amount ${i} 0`));
  for (const rack of ['droneRack', 'seqRack']) if (patch[rack]) lines.push(`set ${rack}.rate 0 0.45`, ...[0, 1, 2, 3].map(i => `set ${rack}.cables.amount ${i} 0`));
  const put = (key, v, index) => {
    if (Array.isArray(v)) v.forEach((x, i) => put(key, x, index * v.length + i)); // a list in a voice is its sixteen steps
    else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) put(`${key}.${k}`, x, index);
    else if (KEYS.has(key)) lines.push(`set ${key} ${index} ${value(v)}`);
  };
  for (const [key, v] of Object.entries(patch)) {
    if (key === 'formulaX' || key === 'formulaY') lines.push(`formula ${+(key === 'formulaY')} ${v}`);
    // An effect's sliders go by number: their order in the app's menus.
    else if (KEYS.has(key) && key.endsWith('Params')) SLIDERS[patch[key.replace('Params', 'Effect')]].forEach((slider, i) => lines.push(`set ${key} ${i} ${v[slider.id] ?? slider.default}`));
    else put(key, v, 0);
  }
  return lines;
}
export const ENGINE_KEYS = KEYS;
