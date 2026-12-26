// The Android app's own logic against the web's (roadmap 2.51), with no Android, phone or emulator: seconds
// once it is built. native/android/kit is plain Kotlin, so it runs on any machine with Java 17. It answers
// questions on its command line, one line of JSON each, and has to say what the web says. The answers come from
// the same fixtures that ChromaKit's tests hold the Apple app to, which check:native-legend, -midi and -files
// keep equal to today's web.
//   legend   the notes round the colour circle, the words, and where the notes' names stand
//   midi     knobs turned, learned and freed, soft takeover, and the key a chord picks
//   files    patch files and links: opened, made, cut down and refused
//   node scripts/android-kit-check.mjs                          every part
//   node scripts/android-kit-check.mjs legend                   one of them
//   node scripts/android-kit-check.mjs --owed=legend,midi       those are not built yet: they are asked, and must
//                                                               fail. A part that passes is no longer owed
// CHROMA_KIT names a program to ask in place of the Gradle build; the check's own trials use it.
//
// The questions, by part. Each answer is one line of JSON, and {"error": "..."} counts as wrong:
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
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import zlib from 'node:zlib';

const root = path.resolve(import.meta.dirname, '..'), args = process.argv.slice(2);
const read = (file) => JSON.parse(fs.readFileSync(path.join(root, file), 'utf8'));
const fixture = (name) => read(`scripts/fixtures/native-${name}.json`), KIT = 'native/apple/ChromaKit/Sources/ChromaKit/Resources';
const near = (a, b, off) => typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) <= off; // never true of NaN or of nothing
const list = (a, b, same) => Array.isArray(a) && Array.isArray(b) && a.length === b.length && b.every((one, n) => same(a[n], one));
const short = (x) => { const text = JSON.stringify(x) ?? 'nothing'; return text.length > 160 ? `${text.slice(0, 160)}…` : text; };

/** Each part: its questions, each with what makes an answer right. `least` guards against a fixture gone empty. */
const PARTS = {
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
