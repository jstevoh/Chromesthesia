// The words people can see are spelled the American way, on the website and in the native apps.
//   node scripts/words-check.mjs
// Read: the strings and the text of the web app's source, the public pages, the names and
// descriptions the apps ship, and the strings of the apps' Swift and C++. Comments are not seen, and
// names in the code, in saved patches and in links ("colourMode") stay as they are, so that nothing
// saved breaks: a string of one word that starts with a small letter counts as such a name.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';

const root = path.resolve(import.meta.dirname, '..');
// The beginnings and middles that only the British spelling has.
const BRITISH = new RegExp(`(?<![A-Za-z])(?:${[
  '(?:multi|dis|un)?colour\\w*', '(?:\\w*-)?grey\\w*', 'centre\\w*', 'favourit\\w*', 'favour\\w*', 'behaviour\\w*', 'neighbour\\w*', 'flavour\\w*', 'harbour\\w*',
  'humour\\w*', 'honour\\w*', 'labour\\w*', 'rumour\\w*', 'vapour\\w*', 'mould\\w*', 'licences?', 'defence', 'offence', 'practis\\w+', '(?:\\w+)?metres?', 'litres?', 'fibres?', 'theatres?',
  'catalogues?', 'programmes?', 'cancell(?:ed|ing)', 'labell\\w+', 'travell\\w+', 'modell\\w+', 'signall\\w+', 'levell\\w+', 'dialled', 'jewell\\w*', 'marvell\\w+',
  '(?:un|re|dis)?(?:organ|recogn|synchron|normal|custom|optim|minim|maxim|visual|apolog|real|initial|summar|quant|harmon|local|special|util|equal|random|stabil|emphas|digit|memor)is(?:e|ed|es|er|ers|ing|ation|ations)',
  'analys(?:e|ed|er|ers|ing)', 'whilst', 'learnt', 'spelt', 'aluminium', 'artefacts?', 'ageing', 'judgement', 'cosy', 'ploughs?', 'sombre', 'lustre', 'skilful', 'maths',
].join('|')})(?![A-Za-z])`, 'gi');
/** What patches, links and stars were saved under before (RENAMED in patchFormat.ts). */
const KEPT = [['src/patch/patchFormat.ts', 'Colour Wheel']];

const isCodeName = (s) => /^[a-z#.@/_\d][^\s]*$/.test(s.trim()) || /^\.{0,2}\//.test(s.trim());
const wrong = [];
let read = 0;
function look(file, line, words) {
  if (isCodeName(words) || KEPT.some(([f, w]) => f === file && w === words)) return;
  read++;
  // Inside a longer string a name of the code can stand too: "colourMode" has its capital, "colour-map" its hyphen.
  for (const m of words.matchAll(BRITISH)) if (!/[A-Z]/.test(m[0].slice(1)) || m[0] === m[0].toUpperCase()) wrong.push(`${file}:${line}: "${m[0]}" in "${words.trim().replace(/\s+/g, ' ').slice(0, 110)}"`);
}

const READERS = [
  [/^src\/.*\.tsx?$/, (file, text) => {
    const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
    const visit = (n) => {
      if (ts.isStringLiteralLike(n) || ts.isJsxText(n) || n.kind === ts.SyntaxKind.TemplateHead || n.kind === ts.SyntaxKind.TemplateMiddle || n.kind === ts.SyntaxKind.TemplateTail) look(file, source.getLineAndCharacterOfPosition(n.getStart()).line + 1, n.text);
      ts.forEachChild(n, visit);
    };
    visit(source);
  }],
  // Swift and C++: what stands between quotes, on lines whose comment is cut off.
  [/^native\/(apple\/(App|ChromaKit\/Sources|Plug)|core\/src|desktop).*\.(swift|cpp|hpp|mm)$/, (file, text) => text.split('\n').forEach((line, i) => {
    const code = line.replace(/"(?:[^"\\]|\\.)*"|\/\/.*$/g, m => (m.startsWith('"') ? m : ''));
    for (const [, words] of code.matchAll(/"((?:[^"\\]|\\.)*)"/g)) look(file, i + 1, words);
  })],
  [/^native\/apple\/ChromaKit\/Sources\/.*\.json$/, (file, text) => {
    const visit = (v) => { if (typeof v === 'string') look(file, text.slice(0, Math.max(0, text.indexOf(JSON.stringify(v)))).split('\n').length, v); else if (v && typeof v === 'object') Object.values(v).forEach(visit); };
    visit(JSON.parse(text));
  }],
  [/^(index\.html|public\/.*\.(html|webmanifest))$/, (file, text) => text.replace(/<!--[^]*?-->/g, m => m.replace(/[^\n]/g, ' ')).split('\n').forEach((line, i) => look(file, i + 1, ` ${line} `))],
  [/^(native\/THIRD-PARTY|README|MEDIA)\.md$/, (file, text) => text.split('\n').forEach((line, i) => look(file, i + 1, ` ${line.replace(/`[^`]*`/g, '')} `))],
];

// The check itself: what it must find, and what it must leave alone.
for (const [words, finds] of [['Colour picks the note', 1], ['Greys have no hue', 1], ['No favourites yet', 1], ['Its licences are here', 1], ['neighbouring colours', 2], ['PITCH & COLOUR', 1],
  ['colourMode', 0], ['set colourMode here', 0], ['The Color Wheel, licensed', 0], ['Aurora Borealis', 0], ['Noise and precise advice', 0], ['parametres of a metronome', 1]]) {
  look('itself', 0, words);
  const got = wrong.splice(0).length;
  if (got !== finds) { console.error(`FAIL: the check finds ${got} British words in "${words}", not ${finds}`); process.exit(1); }
}
read = 0;

let files = 0;
for (const file of execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], { cwd: root, encoding: 'utf8' }).trim().split('\n')) {
  const reader = READERS.find(([which]) => which.test(file));
  if (!reader || !fs.existsSync(path.join(root, file))) continue;
  files++; reader[1](file, fs.readFileSync(path.join(root, file), 'utf8'));
}
console.log(`${files} files, ${read} strings that people can see, ${wrong.length} British words`);
if (files < 150 || read < 2000) { console.error('FAIL: it read too little'); process.exit(1); }
if (wrong.length) { console.error(`\nFAIL: spell them the American way\n- ${wrong.join('\n- ')}`); process.exit(1); }
console.log('OK');
