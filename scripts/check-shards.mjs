// Splits the `check:*` scripts of package.json over several machines and adds the answers
// up again. checks.yml calls it; nothing here lists the checks.
//   node scripts/check-shards.mjs plan          the shares, as `shares=[...]` for GitHub
//   node scripts/check-shards.mjs verify <dir>  fails unless every check:* passed once
// A share runs its checks one after another (check-all.mjs), so the timing checks still
// have a machine to themselves. scripts/check-times.json says how long each check takes:
// it only balances the shares. A check it doesn't know still runs, counted as NEW_S.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const TARGET_S = 270; // a share's length: shorter means more machines, and the account has 20
const MAX_SHARES = 10;
const NEW_S = 60;

export function readChecks(root) {
  const { scripts } = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  const all = Object.keys(scripts).filter(n => n.startsWith('check:'));
  // A check file nobody wired up would never run, and nobody would notice.
  const orphans = fs.readdirSync(path.join(root, 'scripts'))
    .filter(f => f.endsWith('-check.mjs') && !all.some(n => scripts[n].includes(`scripts/${f}`)));
  return { scripts, all, orphans };
}

const seconds = (name, times) => times[name.replace('check:', '')] ?? NEW_S;

/** The longest check first, each to the share with the least to do. */
export function plan(all, times) {
  const total = all.reduce((a, n) => a + seconds(n, times), 0);
  const count = Math.max(1, Math.min(MAX_SHARES, all.length, Math.ceil(total / TARGET_S)));
  const shares = Array.from({ length: count }, (_, i) => ({ n: i + 1, s: 0, names: [] }));
  for (const name of [...all].sort((a, b) => seconds(b, times) - seconds(a, times))) {
    const least = shares.reduce((a, b) => (b.s < a.s ? b : a));
    least.names.push(name);
    least.s += seconds(name, times);
  }
  return shares.map(({ n, s, names }) => ({ n, s, names: names.join(' ') }));
}

/** What is wrong with the shares' results, given the checks that should have run. */
export function problems(all, results) {
  const found = [];
  for (const name of all) {
    const runs = results.filter(r => r.name === name);
    if (runs.length !== 1) found.push(`${name} ran ${runs.length} times`);
    for (const r of runs) if (r.ok !== true) found.push(`${name} failed (${r.note})`);
  }
  for (const r of results) if (!all.includes(r.name)) found.push(`${r.name} is not in package.json`);
  return found;
}

function main([command, dir]) {
  const root = path.resolve(import.meta.dirname, '..');
  const { all, orphans } = readChecks(root);
  const times = JSON.parse(fs.readFileSync(path.join(root, 'scripts/check-times.json'), 'utf8'));
  if (command === 'plan') {
    if (!all.length || orphans.length) {
      console.error(all.length ? `No check:* script in package.json runs: ${orphans.join(', ')}` : 'package.json has no check:* scripts');
      process.exit(1);
    }
    const shares = plan(all, times);
    for (const { n, s, names } of shares) console.log(`${n}: about ${s} s  ${names}`);
    if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, `shares=${JSON.stringify(shares)}\n`);
  } else if (command === 'verify' && dir) {
    const files = fs.existsSync(dir) ? fs.readdirSync(dir, { recursive: true }).filter(f => f.endsWith('.json')) : [];
    const results = files.flatMap(f => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')));
    const found = problems(all, results);
    const byTime = [...results].sort((a, b) => b.s - a.s);
    const total = `${all.length} checks, ${found.length} problems`;
    console.log(`${byTime.map(r => `${r.ok ? 'pass' : 'FAIL'}  ${r.name}  ${r.s} s  ${r.note}`).join('\n')}\n\n${[...found, total].join('\n')}`);
    const measured = JSON.stringify(Object.fromEntries(byTime.map(r => [r.name.replace('check:', ''), Math.max(1, r.s)])), null, 1);
    if (process.env.GITHUB_STEP_SUMMARY) {
      fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `### ${total}\n\n${found.map(f => `- **${f}**`).join('\n')}\n\n| Check | Result | Time |\n|---|---|---|\n${
        byTime.map(r => `| ${r.name} | ${r.ok ? 'pass' : `**fail**, ${r.note}`} | ${r.s} s |`).join('\n')}\n\n<details><summary>These times, for scripts/check-times.json</summary>\n\n\`\`\`json\n${measured}\n\`\`\`\n\n</details>\n`);
    }
    process.exit(found.length ? 1 : 0);
  } else {
    console.error('node scripts/check-shards.mjs plan | verify <dir>');
    process.exit(1);
  }
}
if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) main(process.argv.slice(2));
