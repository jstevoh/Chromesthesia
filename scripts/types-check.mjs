// Does the typecheck see mistakes (PLAN 13, roadmap 1.16 and 1.25)?
// Without @types/react and @types/react-dom every hook, setter and JSX prop is `any` and
// `npm run lint` passes whatever they are given. This plants one mistake at a time, in
// memory, in a small component or in the app's own files, and each must be an error on its line.
// The ones marked strict pass if `strict` is ever taken out of tsconfig.json.
//   node scripts/types-check.mjs
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { config } = ts.readConfigFile(path.join(root, 'tsconfig.json'), ts.sys.readFile);
const { options } = ts.parseJsonConfigFileContent(config, ts.sys, root);
const APP = path.join(root, 'src/App.tsx'), PROBE = path.join(root, 'src/__probe.tsx'),
  EFFECTS = path.join(root, 'src/audio/effectSettings.ts');

// Errors in `file` when it holds `text`. Library and other source files are parsed once.
const parsed = new Map();
const errors = (file, text) => {
  const host = ts.createCompilerHost(options);
  const read = host.getSourceFile, exists = host.fileExists;
  host.fileExists = f => path.resolve(f) === file || exists(f);
  host.getSourceFile = (f, ...rest) => {
    if (path.resolve(f) === file) return ts.createSourceFile(f, text, rest[0], true);
    if (!parsed.has(f)) parsed.set(f, read(f, ...rest));
    return parsed.get(f);
  };
  const program = ts.createProgram([file], options, host), source = program.getSourceFile(file);
  return [...program.getSyntacticDiagnostics(source), ...program.getSemanticDiagnostics(source)]
    .map(d => ({ line: source.getLineAndCharacterOfPosition(d.start).line, text: `TS${d.code} ${ts.flattenDiagnosticMessageText(d.messageText, ' ').slice(0, 110)}` }));
};

const component = (body, jsx) => `import { useState, useRef } from 'react';
import { createRoot } from 'react-dom/client';
export const Probe = () => { const [n, setN] = useState<number>(0); const r = useRef<HTMLDivElement>(null);
${body}
return ${jsx}; };
createRoot(document.body).render(<Probe />);`;
const good = component('setN(n + 1);', '<div ref={r} onClick={e => setN(e.clientX)}>{n}</div>');
const app = ts.sys.readFile(APP), effects = ts.sys.readFile(EFFECTS);
// A source file with the first `from` after `after` changed to `to`.
const inFile = (name, after, from, to) => {
  const file = path.join(root, 'src', name), text = ts.sys.readFile(file) ?? '';
  const at = text.search(after), i = at < 0 ? -1 : text.indexOf(from, at);
  if (i < 0) throw new Error(`${from} not found after ${after} in src/${name}`);
  return [file, text.slice(0, i) + to + text.slice(i + from.length)];
};

const clean = [['a correct component', PROBE, good], ['App.tsx as it ships', APP, app], ['the effect settings as they ship', EFFECTS, effects]];
const planted = [
  ['a string given to a number setter', PROBE, component("setN('x');", '<div ref={r} />')],
  ['a prop that does not exist', PROBE, component('', '<div bogusProp />')],
  ['a handler given a number', PROBE, component('', '<button onClick={5} />')],
  ['a misspelt event field', PROBE, component('', '<div onClick={e => setN(e.clientZ)} />')],
  ['a wrong wave in a drone patch', ...inFile('presets/dronePatches.ts', /^export const DRONE_PATCHES\b/m, "type: 'sine'", "type: 'sinus'")],
  ['a wrong LFO target in a drone patch', ...inFile('presets/dronePatches.ts', /^export const DRONE_PATCHES\b/m, "droneLfoTarget: 'cutoff'", "droneLfoTarget: 'cutof'")],
  ['a wrong wave in a drone preset', ...inFile('presets/dronePresets.ts', /^export const DRONE_PRESETS\b/m, "type: 'sine'", "type: 'sinus'")],
  ['a wrong wave in a sequencer preset', ...inFile('presets/sequencerPresets.ts', /^export const SEQUENCER_PRESETS\b/m, "type: 'sine'", "type: 'sinus'")],
  ['a part used before it is there (strict)', PROBE, component('r.current.focus();', '<div ref={r} />')],
  ['a value that may be missing given to a setter (strict)', PROBE, component('setN([1, 2].find(x => x > n));', '<div ref={r} />')],
  ['a parameter with no type (strict)', PROBE, component('const twice = x => x * 2; setN(twice(n));', '<div ref={r} />')],
  ['the sound engine used before it starts, in App.tsx (strict)', ...inFile('App.tsx', /audioContextRef\.current\?\./, 'current?.', 'current.')],
  ['a word where an effect needs a number', ...inFile('audio/effectSettings.ts', /^  drive:/m, 'gain: 1 + d * 5', "gain: 'loud'")],
  ['a recording quality that does not exist', ...inFile('panels/RecordingSettings.tsx', /\{ id: 'studio'/, "'studio'", "'studoi'")],
];

let failed = 0;
const say = (ok, what, detail) => { if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}: ${detail}`); };
for (const [what, file, text] of clean) {
  const e = errors(file, text);
  say(!e.length, what, e.length ? `${e.length} errors, first line ${e[0].line + 1} ${e[0].text}` : 'no errors');
}
let caught = 0;
for (const [what, file, text] of planted) {
  const e = errors(file, text);
  if (e.length) caught++;
  say(e.length > 0, what, e.length ? e[0].text : 'not caught');
}
console.log(`${caught} of ${planted.length} planted mistakes caught`);
process.exit(failed ? 1 : 0);
