// The Android app's own logic against the web's (roadmap 2.51), with no Android, phone or emulator: seconds
// once it is built. native/android/kit is plain Kotlin, so it runs on any machine with Java 17. It answers
// questions on its command line, one line of JSON each, and has to say what the web says. The answers come from
// the same fixtures that ChromaKit's tests hold the Apple app to, which check:native-legend, -midi and -files
// keep equal to today's web.
//   engine   the engine's numbers, and the sound itself: the same samples from Kotlin as from chroma-render
//   legend   the notes round the colour circle, the words, and where the notes' names stand
//   midi     knobs turned, learned and freed, soft takeover, and the key a chord picks
//   files    patch files and links: opened, made, cut down and refused
//   look     colors, filters, the points with their trails as shapes, and the boxes of their notes' names
//   patches  the browser's headings and search, and what patches, drones and sequences do to the engine's numbers
// The last two have no such function on the web to ask: their answers are the Apple app's, which its own test
// (ChromaKitTests/KitAnswersTests.swift) keeps equal to today's Swift.
//   node scripts/android-kit-check.mjs                          every part
//   node scripts/android-kit-check.mjs legend                   one of them
//   node scripts/android-kit-check.mjs --owed=legend,midi       those are not built yet: they are asked, and must
//                                                               fail. A part that passes is no longer owed
// CHROMA_KIT names a program to ask in place of the Gradle build; the check's own trials use it.
//
// The questions, by part. Each answer is one line of JSON, and {"error": "..."} counts as wrong:
//   engine {"ask":"numbers"}                                            -> [[id, key, count, min, max, usual], ...]
//          {"ask":"play","size":[w,h],"rgba" (base64),"set":[[key, voice, number]...],"formulas":[x,y],"frames"}
//                                                                      -> the samples, left and right in turn, as base64 of 32-bit floats
//   legend {"ask":"arcs","wheel","scale" (a name or null),"root"}      -> [[note, from, to], ...] in turns
//          {"ask":"words","frequency","amplitude","enabled","pitchMode","pitchModSemis","freqMod","freqRange","hueWheel"}
//                                                                      -> {"kind","trait","pitch","loud"}
//          {"ask":"names","clear":[[x,y,w,h]...],"space":[x,y,w,h],"height","gap","steps":[[[x,y,width] or null, ...], ...]}
//                         -> for each step, for each point, the name's [x, y] or null. A name keeps its side between steps
//   midi   {"ask":"turns","bound" (the usual knobs, or none),"steps":{control: larger step},"start":{control: value},"lines":[...]}
//             a line is {"learn": control}, {"free": control}, {"move": control, "to"} or {"cc","ch","data"}
//                         -> {"lines":[{"set":{control: value},"waiting":[control...]}...],"bindings":{control:{"cc","ch" or null}}}
//          {"ask":"key","held":[...],"pressed"}                        -> {"root","scale","freq"}
//   files  {"ask":"file","text"} and {"ask":"link","text"}             -> {"name","leftOut","fields"} or {"problem"}
//          {"ask":"make","name","fields"}                              -> {"link"}
//          {"ask":"name","text"}                                       -> {"name","file"}
//   look   {"ask":"read","fields"}                                     -> the look's settings as it writes them, or null when they say nothing of one
//          {"ask":"shown","filter" (an id),"colour":[r,g,b]}           -> [r,g,b], all 0 to 1
//          {"ask":"offered"}                                           -> {"start":[hex...],"palettes":[[name,[hex...]]...],"pictures":{name:[hex...]},"filters":[[id,name]...]}
//          {"ask":"marks","style":{"palette","isAuto","size","points","lines","names","calm"},"space":[w,h],
//             "steps":[{"at","points":[{"id","x","y","hertz" (or null),"under","loop"}...],"playhead" (or null)}...]}
//                         -> for each step, the shapes, the lowest first: {"shape":"line","at":[[x,y]...],"width"}, {"shape":"dots","at","radius"},
//                            {"shape":"ring","at":[[x,y]],"radius","width"} or {"shape":"glow","at":[[x,y]],"radius"}, each with "colour" and "alpha".
//                            One question is one screen: what it drew a step before leaves its trail
//          {"ask":"names", the same,"clear":[[x,y,w,h]...]}            -> for each step, [[name,[x,y,w,h]]...]; a letter is 7 wide
//   patches {"ask":"shipped"}                                          -> [[heading,[[name, the Rack instruments it plays, trim]...]]...]
//          {"ask":"search","text"}                                     -> the shipped patches it finds, in their order
//          {"ask":"path","maker":{"shape","width","height","detail","spread","wobble","backwards"}} -> the two formulas of the scan path it makes
//          {"ask":"spelled","text"}                                    -> a formula as the engine reads it: "cos(pi)" is "Math.cos(Math.PI)"
//          {"ask":"play","patch","saved","steps":[{"drone": id} or {"sequence": name} or {"set": key,"voice","to"} or {"isDroneOn"} or {"patch": name}...]}
//                         -> {"numbers": {key: every place's} for each of the engine's that isn't as a plain patch leaves it,"drone": id or null,
//                            "sequence": name or null,"isMoved"}, and with "saved" also "changed": the settings that the patch as it would be
//                            saved has otherwise than as it ships
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import zlib from 'node:zlib';

const root = path.resolve(import.meta.dirname, '..'), args = process.argv.slice(2);
const read = (file) => JSON.parse(fs.readFileSync(path.join(root, file), 'utf8'));
const fixture = (name) => read(`scripts/fixtures/native-${name}.json`), KIT = 'native/apple/ChromaKit/Sources/ChromaKit/Resources';
const near = (a, b, off) => typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) <= off; // never true of NaN or of nothing
/** The same JSON, with numbers as near as six digits after the point leave them. */
const alike = (a, b) => {
  if (typeof b === 'number') return near(a, b, 2e-6 * Math.max(1, Math.abs(b)));
  if (b === null || typeof b !== 'object') return a === b;
  if (a === null || typeof a !== 'object' || Array.isArray(a) !== Array.isArray(b)) return false;
  const keys = Object.keys(b);
  return Object.keys(a).length === keys.length && keys.every(k => Object.hasOwn(a, k) && alike(a[k], b[k]));
};
/** The first place where two answers differ, for whoever has to find out why. */
const apart = (a, b, at = 'the answer') => {
  if (alike(a, b)) return '';
  if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object' || Array.isArray(a) !== Array.isArray(b)) return `${at} is ${short(a)}, not ${short(b)}`;
  for (const k of Object.keys(b)) if (!Object.hasOwn(a, k)) return `${at} has no ${k}`; else if (!alike(a[k], b[k])) return apart(a[k], b[k], `${at}.${k}`);
  return `${at} also has ${Object.keys(a).filter(k => !Object.hasOwn(b, k)).join(', ')}`;
};
const list = (a, b, same) => Array.isArray(a) && Array.isArray(b) && a.length === b.length && b.every((one, n) => same(a[n], one));
const short = (x) => { const text = JSON.stringify(x) ?? 'nothing'; return text.length > 160 ? `${text.slice(0, 160)}…` : text; };

/** Each part: its questions, each with what makes an answer right. `least` guards against a fixture gone empty. */
const PARTS = {
  engine: { least: 4, make() {
    const header = fs.readFileSync(path.join(root, 'native/core/include/chroma_params.h'), 'utf8');
    const numbers = [...header.matchAll(/ P\((\d+),\s*\w+,\s*"([\w.]+)",\s*(\d+), ([-\d.]+), ([-\d.]+), ([-\d.]+)\)/g)].map(([, id, key, ...rest]) => [+id, key, ...rest.map(Number)]);
    const work = fs.mkdtempSync(path.join(os.tmpdir(), 'chroma-kit-')), rgba = Buffer.alloc(32 * 24 * 4, 255), side = [32, 24];
    process.on('exit', () => fs.rmSync(work, { recursive: true, force: true }));
    for (let n = 0; n < 32 * 24; n++) rgba.set([n * 7 % 256, n % 32 * 8, Math.floor(n / 32) * 10], n * 4);
    fs.writeFileSync(`${work}/picture`, rgba);
    execFileSync('cmake', ['-S', path.join(root, 'native/core'), '-B', `${work}/build`, '-DCMAKE_CXX_COMPILER=clang++'], { stdio: 'pipe' });
    execFileSync('cmake', ['--build', `${work}/build`, '--parallel', '4'], { stdio: 'pipe' });
    const plays = [
      { set: [], formulas: ['w/2 + w/3 * Math.sin(t + i)', 'h/2 + h/3 * Math.cos(t * 1.3 + i)'] },
      { set: [['pitchMode', 0, 1], ['voiceCount', 0, 8], ['scanSpeed', 0, 2.5], ['glide', 0, 0.2]], formulas: ['w * (0.5 + 0.4 * Math.sin(t * 3 + i))', 'h * (i + 0.5) / n'] },
      { set: [['baseFreq', 0, 55], ['isScaleLocked', 0, 1], ['scaleName', 0, 2], ['triggerThreshold', 0, 0.3]], formulas: ['w * (i + 0.5) / n', 'h * (0.5 + 0.45 * Math.sin(t * 5 + i))'] },
    ];
    return [
      { q: { ask: 'numbers' }, want: numbers, right: (a) => numbers.length > 150 && isDeepStrictEqual(a, numbers) },
      ...plays.map(({ set, formulas }) => {
        const frames = 96_000, score = ['begin', ...set.map(one => `set ${one.join(' ')}`), ...formulas.map((f, axis) => `formula ${axis} ${f}`), 'fresh', 'play', 'block 480', `run ${frames}`];
        fs.writeFileSync(`${work}/score`, score.join('\n'));
        execFileSync(`${work}/build/chroma-render`, ['sound', `${work}/score`, `${work}/picture`, ...side.map(String), `${work}/sound`], { stdio: 'pipe' });
        const bytes = fs.readFileSync(`${work}/sound`), want = new Float32Array(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length)), peak = want.reduce((m, x) => Math.max(m, Math.abs(x)), 0);
        const off = (a) => { const b = Buffer.from(typeof a === 'string' ? a : '', 'base64'); return b.length === bytes.length ? want.reduce((m, x, n) => Math.max(m, Math.abs(x - b.readFloatLE(n * 4))), 0) : NaN; };
        return { q: { ask: 'play', size: side, rgba: rgba.toString('base64'), set, formulas, frames }, want: `the engine's ${want.length} samples, loudest ${peak}`,
          right: (a) => peak > 0.01 && off(a) < 1e-6, where: (a) => (typeof a === 'string' ? `samples up to ${off(a)} away` : short(a)) };
      }),
    ];
  } },
  legend: { least: 170, make() {
    const web = fixture('legend');
    return [
      ...web.arcs.map(({ arcs, ...q }) => ({ q: { ask: 'arcs', ...q }, want: arcs, right: (a) => list(a, arcs, (x, y) => list(x, y, (m, n) => near(m, n, 1e-4))) })),
      ...web.words.map(({ says, ...q }) => ({ q: { ask: 'words', ...q }, want: says, right: (a) => isDeepStrictEqual(a, says) })),
      ...web.names.map(({ clear, steps }) => {
        const boxes = steps.map(s => s.boxes);
        return { q: { ask: 'names', clear, space: [2, 2, 386, 696], height: 18, gap: 14, steps: steps.map(s => s.points) }, want: boxes,
          right: (a) => list(a, boxes, (x, y) => list(x, y, (m, n) => n === null ? m === null : list(m, n, (i, k) => near(i, k, 1e-3)))) };
      }),
    ];
  } },
  midi: { least: 300, make() {
    const web = fixture('midi');
    return [
      ...web.turns.map(({ bound, synced, start, lines, bindings }) => {
        const want = { lines: lines.map(({ set, waiting }) => ({ set, waiting })), bindings: Object.fromEntries(Object.entries(bindings).map(([id, b]) => [id, { cc: b.cc, ch: b.ch ?? null }])) };
        const sameSet = (a, b) => a && isDeepStrictEqual(Object.keys(a).sort(), Object.keys(b).sort()) && Object.keys(b).every(k => near(a[k], b[k], 1e-6));
        return { q: { ask: 'turns', bound, steps: synced ? { scanSpeed: 0.25 } : {}, start, lines: lines.map(({ set, waiting, ...line }) => line) }, want,
          right: (a) => list(a?.lines, want.lines, (x, y) => sameSet(x?.set, y.set) && isDeepStrictEqual(x.waiting, y.waiting)) && isDeepStrictEqual(a.bindings, want.bindings),
          where: (a) => { const n = want.lines.findIndex((y, i) => !(sameSet(a?.lines?.[i]?.set, y.set) && isDeepStrictEqual(a.lines[i].waiting, y.waiting))); return n < 0 ? 'the bindings at the end' : `line ${n}, ${short(lines[n])}: ${short(a?.lines?.[n])}`; } };
      }),
      ...web.keys.map(({ held, pressed, key }) => ({ q: { ask: 'key', held, pressed }, want: key, right: (a) => a?.root === key.root && a.scale === key.scale && near(a.freq, key.freq, 1e-6) })),
    ];
  } },
  files: { least: 100, make() {
    const web = fixture('files'), { nullable } = read(`${KIT}/patch-format.json`), shipped = read(`${KIT}/patches.json`);
    const inside = (link) => { try { return JSON.parse(zlib.inflateRawSync(Buffer.from(/^https:\/\/chromesthesia\.web\.app\/#patch=1\.([\w-]+)z$/.exec(link)[1], 'base64url'))); } catch { return undefined; } };
    const none = Object.fromEntries(nullable.map(k => [k, null])), all = [];
    for (const p of shipped) {
      const link = web.links[p.name], fields = { ...none, ...p.data };
      all.push({ q: { ask: 'link', text: link }, want: { name: p.name, leftOut: 0, fields }, right: (a) => a?.name === p.name && a.leftOut === 0 && isDeepStrictEqual(a.fields, fields) });
      all.push({ q: { ask: 'make', name: p.name, fields: p.data }, want: { link }, right: (a) => inside(link) !== undefined && isDeepStrictEqual(inside(a?.link), inside(link)) });
    }
    // The first link ever sent, inside a message.
    all.push({ q: { ask: 'link', text: `Listen to this! https://chromesthesia.web.app/${web.first} \nIt is good` }, want: 'over 90 settings, none left out', right: (a) => a?.leftOut === 0 && Object.keys(a.fields ?? {}).length > 90 });
    for (const [kind, those] of [['file', web.refused], ['link', web.refusedLinks]]) {
      for (const [why, text] of Object.values(those)) all.push({ q: { ask: kind, text }, want: { problem: why }, right: (a) => a?.problem === why });
    }
    for (const { text, patch, leftOut } of Object.values(web.cutDown)) {
      // The web brings a number into its range as it reads it, and the engine when it plays it: either will do here.
      const given = JSON.parse(text).data, kept = (k, v) => isDeepStrictEqual(v, given[k]) || isDeepStrictEqual(v, patch[k]);
      all.push({ q: { ask: 'file', text }, want: { leftOut, keys: Object.keys(patch) }, right: (a) => a?.leftOut === leftOut && isDeepStrictEqual(Object.keys(a.fields ?? {}).sort(), Object.keys(patch).sort()) && Object.entries(a.fields).every(([k, v]) => kept(k, v)) });
    }
    // As ChromaKit's FilesTests has them: from anyone, so of any size and depth, and a message without a link.
    for (const [kind, why, text] of [['file', 'tooBig', ' '.repeat(4 * 1024 * 1024 + 1)], ['file', 'notAPatch', '['.repeat(1e5) + ']'.repeat(1e5)], ['link', 'noLink', 'https://example.com/']]) {
      all.push({ q: { ask: kind, text }, want: { problem: why }, right: (a) => a?.problem === why });
    }
    for (const [text, [name, file]] of Object.entries(web.names)) all.push({ q: { ask: 'name', text }, want: { name, file }, right: (a) => a?.name === name && (name === '' || a.file === file) });
    return all;
  } },
  ...Object.fromEntries([['look', 110], ['patches', 150]].map(([part, least]) => [part, { least, make: () => fixture('kit')[part].map(({ q, a: want }) => ({
    q, want, right: (a) => alike(a, want), where: (a) => (a === undefined ? 'nothing' : apart(a, want)),
  })) }])),
};

const owed = args.filter(a => a.startsWith('--owed=')).flatMap(a => a.slice(7).split(',')).filter(Boolean), asked = args.filter(a => !a.startsWith('--'));
const unknown = [...owed, ...asked].filter(p => !PARTS[p]);
if (unknown.length || args.some(a => a.startsWith('--') && !a.startsWith('--owed='))) { console.error(`no such part or option: ${unknown.join(', ') || args.join(' ')}. The parts: ${Object.keys(PARTS).join(', ')}`); process.exit(2); }

function build() {
  const from = path.join(root, 'native/android');
  if (!fs.existsSync(path.join(from, 'gradlew'))) return null;
  execFileSync('./gradlew', ['-q', ':kit:installDist'], { cwd: from, stdio: ['ignore', 'inherit', 'inherit'] });
  return path.join(from, 'kit/build/install/kit/bin/kit');
}
let program, failed = 0;
try { program = process.env.CHROMA_KIT ?? build(); } catch { console.error('FAIL native/android/kit does not build'); process.exit(1); }

for (const name of asked.length ? asked : Object.keys(PARTS)) {
  const { least, make } = PARTS[name], questions = make();
  const run = program ? spawnSync(program, [name], { input: `${questions.map(x => JSON.stringify(x.q)).join('\n')}\n`, encoding: 'utf8', maxBuffer: 1e9, timeout: 120_000 }) : null;
  const lines = (run?.stdout ?? '').split('\n').filter(Boolean), wrong = [];
  questions.forEach((one, n) => {
    let answer;
    try { answer = JSON.parse(lines[n]); } catch { /* none, or not JSON: wrong */ }
    if (!one.right(answer)) wrong.push(`${one.q.ask} ${n}: ${one.where?.(answer) ?? short(answer)}\n       the web: ${short(one.want)}\n       asked: ${short(one.q)}`);
  });
  if (lines.length > questions.length) wrong.push(`${lines.length} answers to ${questions.length} questions`);
  if (questions.length < least) wrong.push(`only ${questions.length} questions; the fixture has lost some`);
  if (run && run.status !== 0) wrong.push(`the program stopped with ${run.status ?? run.signal ?? run.error}: ${(run.stderr ?? '').trim().slice(-400)}`);
  const score = `${name.padEnd(7)} ${questions.length - Math.min(wrong.length, questions.length)}/${questions.length} as on the web`;
  if (owed.includes(name)) {
    if (wrong.length) console.log(`owed ${score}`);
    else { failed++; console.log(`FAIL ${score}: it is built, so take it out of --owed`); }
  } else if (wrong.length) {
    failed++;
    console.log(`FAIL ${score}${program ? '' : ': native/android is not there yet'}`);
    if (program) for (const w of wrong.slice(0, 5)) console.log(`     ${w}`);
  } else console.log(`ok   ${score}`);
}
process.exit(failed ? 1 : 0);
