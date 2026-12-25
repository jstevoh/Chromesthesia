// The roadmap's open lines, one file each in plan/, listed:  node scripts/plan.mjs [open|shipped|...]
// A file is `# <number> <title>`, `State: open | in part | on hold | shipped <date>`, perhaps `Needs:`
// and `From:`, and then whatever its pull requests found. One file each, so that two never clash.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const STATE = /^(open|in part|on hold|shipped \d{4}-\d\d-\d\d)([.,:;( ]|$)/;

/** The lines of the plan, and what is wrong with how they are written. `files`: name to text. */
export function readPlan(files, plan) {
  const lines = [], wrong = [];
  for (const [name, text] of Object.entries(files)) {
    const [, number, title] = /^# (\d\.\d\d) (\S.*)\n\n/.exec(text) ?? [], state = /^State: (.+)$/m.exec(text)?.[1] ?? '';
    if (!number) wrong.push(`${name}: its first line is not "# <number> <title>" with an empty one after it`);
    else if (name !== `${number}.md`) wrong.push(`${name}: it says ${number}`);
    if (!STATE.test(state)) wrong.push(`${name}: no line "State: open", "in part", "on hold" or "shipped <date>"`);
    if (/^(<<<<<<<|=======|>>>>>>>)/m.test(text)) wrong.push(`${name}: marks of a clash`);
    if (number && plan.includes(`\n| ${number} |`)) wrong.push(`${name}: PLAN.md has a row for ${number} too`);
    lines.push({ number, title, state, needs: /^Needs: (.+)$/m.exec(text)?.[1] ?? '' });
  }
  if (/^(<<<<<<<|>>>>>>>)/m.test(plan)) wrong.push('PLAN.md: marks of a clash');
  for (const [, number, row] of plan.matchAll(/^\| ([23]\.\d\d) \|(.*)$/gm)) if (!/shipped/.test(row)) wrong.push(`PLAN.md: ${number} is still open, so it belongs in plan/${number}.md`);
  return { lines, wrong };
}

export function load(root = path.resolve(import.meta.dirname, '..')) {
  const dir = path.join(root, 'plan');
  return [Object.fromEntries(fs.readdirSync(dir).sort().map(f => [f, fs.readFileSync(path.join(dir, f), 'utf8')])), fs.readFileSync(path.join(root, 'PLAN.md'), 'utf8')];
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const { lines, wrong } = readPlan(...load());
  for (const l of lines) if (l.state.startsWith(process.argv[2] ?? '')) console.log(`${l.number}  ${l.state.padEnd(18).slice(0, 18)}  ${l.title}${l.needs && `  (needs ${l.needs})`}`);
  for (const w of wrong) console.error(w);
}
