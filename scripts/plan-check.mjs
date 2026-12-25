// The roadmap's files (scripts/plan.mjs, roadmap 2.80): each can be read, and no line stands twice.
import { load, readPlan } from './plan.mjs';

let bad = 0;
const rule = (ok, text) => { console.log(`${ok ? 'ok  ' : 'FAIL'}  ${text}`); if (!ok) bad++; };
const { lines, wrong } = readPlan(...load());
rule(lines.length > 0 && !wrong.length, `${lines.length} lines in plan/${wrong.map(w => `\n      ${w}`).join('')}`);
const good = '# 2.99 A line\n\nState: open\n', none = '# Plan\n';
rule(!readPlan({ '2.99.md': good, '2.98.md': '# 2.98 Done\n\nState: shipped 2026-12-25 (#1)\n' }, `${none}\n| 2.40 | x | | shipped |\n`).wrong.length, 'takes good ones');
for (const [what, files, plan] of [['a number that is not its name', { '2.98.md': good }, none], ['no title', { '2.99.md': 'State: open\n' }, none], ['no state', { '2.99.md': '# 2.99 A line\n\nx\n' }, none],
  ['a state of its own', { '2.99.md': good.replace('open', 'nearly') }, none], ['shipped without a day', { '2.99.md': good.replace('open', 'shipped') }, none], ['marks of a clash', { '2.99.md': `${good}<<<<<<< HEAD\n` }, none],
  ['a row in PLAN.md too', { '2.99.md': good }, `${none}\n| 2.99 | x | | shipped |\n`], ['an open row in PLAN.md', {}, `${none}\n| 2.97 | x | | |\n`]])
  rule(readPlan(files, plan).wrong.length > 0, `refuses ${what}`);
console.log(`\n${bad} problems`);
process.exit(bad ? 1 : 0);
