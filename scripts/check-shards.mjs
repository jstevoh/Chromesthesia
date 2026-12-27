// Splits the `check:*` scripts of package.json over several machines and adds the answers
// up again. checks.yml calls it; nothing here lists the checks.
//   node scripts/check-shards.mjs plan          the shares, as `shares=[...]` for GitHub
//   node scripts/check-shards.mjs plan --short  the same, but for a change that only the native app can
//                                               feel no shares: `names=...`, for one machine
//   node scripts/check-shards.mjs verify <dir>  fails unless every check:* passed once
// A share runs its checks one after another (check-all.mjs), so the timing checks still
// have a machine to themselves. scripts/check-times.json says how long each check takes:
// it only balances the shares. A check it doesn't know still runs, counted as NEW_S.
// The check:safari-* ones run in WebKit, Safari's engine, on machines of their own that start
// from Playwright's container: it has the browser and the many libraries it needs already.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

// A share's length. The account's repositories share 40 machines, and on 2026-12-25 a job here waited 10
// to 50 minutes for one (roadmap 2.80): five shares of 9 minutes are done before ten of 5.
const TARGET_S = 540;
const MAX_SHARES = 10;
const NEW_S = 60;
const SAFARI_IMAGE = 'mcr.microsoft.com/playwright:v1.63.0-noble'; // the Playwright of checks.yml
export const isSafari = name => name.startsWith('check:safari-');

export function readChecks(root) {
  const { scripts } = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  const all = Object.keys(scripts).filter(n => n.startsWith('check:'));
  // A check file nobody wired up would never run, and nobody would notice.
  const orphans = fs.readdirSync(path.join(root, 'scripts'))
    .filter(f => f.endsWith('-check.mjs') && !all.some(n => scripts[n].includes(`scripts/${f}`)));
  return { scripts, all, orphans };
}

const APP_FILES = /^(native\/|plan\/|PLAN\.md$|scripts\/(native[-/]|fixtures\/native-)|\.github\/workflows\/(apple|apple-simulators|testflight|store-media)\.yml$)/;
const APP_LINES = { 'package.json': /^\s*"check:native-[\w-]+": "node scripts\/native-[\w-]+-check\.mjs",?$/, 'scripts/check-times.json': /^\s*"native-[\w-]+": \d+,?$/ };
const APP_CHECKS = /^check:(native-.*|testflight|deploy|shards|ready|plan)$/;

/** The checks that a change can turn red, or null for all of them. `changes`: each changed file, by its
 *  lines added and taken away. Only what the web app surely never sees leaves any out. */
export function checksFor(changes, all) {
  const files = Object.keys(changes);
  const app = files.length > 0 && files.every(f => APP_FILES.test(f) || (APP_LINES[f] && changes[f].length > 0 && changes[f].every(l => APP_LINES[f].test(l))));
  return app ? all.filter(n => APP_CHECKS.test(n)) : null;
}

/** What `git diff --unified=0 --no-renames` says, for checksFor. */
export function readDiff(text) {
  const changes = {};
  for (const part of text.split(/^diff --git /m).slice(1)) {
    const [head, ...hunks] = part.split(/^@@ .*$/m);
    changes[/^a\/(.*) b\/\1$/m.exec(head)?.[1] ?? head] = hunks.join('').split('\n').filter(l => /^[+-]/.test(l)).map(l => l.slice(1));
  }
  return changes;
}

const seconds = (name, times) => times[name.replace('check:', '')] ?? NEW_S;

/** Safari's checks in shares of their own, after the others. */
export function plan(all, times) {
  const shares = [...deal(all.filter(n => !isSafari(n)), times, ''), ...deal(all.filter(isSafari), times, SAFARI_IMAGE)];
  return shares.map((share, i) => ({ n: i + 1, ...share }));
}

/** The longest check first, each to the share with the least to do. */
function deal(all, times, container) {
  if (!all.length) return [];
  const total = all.reduce((a, n) => a + seconds(n, times), 0);
  const count = Math.max(1, Math.min(MAX_SHARES, all.length, Math.ceil(total / TARGET_S)));
  const shares = Array.from({ length: count }, () => ({ s: 0, names: [] }));
  for (const name of [...all].sort((a, b) => seconds(b, times) - seconds(a, times))) {
    const least = shares.reduce((a, b) => (b.s < a.s ? b : a));
    least.names.push(name);
    least.s += seconds(name, times);
  }
  return shares.map(({ s, names }) => ({ s, names: names.join(' '), container }));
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

function main([command, dir]) { // dir: or --short
  const root = path.resolve(import.meta.dirname, '..');
  const { all, orphans } = readChecks(root);
  const times = JSON.parse(fs.readFileSync(path.join(root, 'scripts/check-times.json'), 'utf8'));
  if (command === 'plan') {
    if (!all.length || orphans.length) {
      console.error(all.length ? `No check:* script in package.json runs: ${orphans.join(', ')}` : 'package.json has no check:* scripts');
      process.exit(1);
    }
    // A pull request is tried merged into main, so its first parent is main.
    const some = dir === '--short' ? checksFor(readDiff(execFileSync('git', ['diff', '--unified=0', '--no-renames', '--no-color', '--no-ext-diff', 'HEAD^1', 'HEAD'], { cwd: root, encoding: 'utf8', maxBuffer: 2 ** 28 })), all) : null;
    if (some) {
      console.log(`Only the native app can feel this change: ${some.join(' ')}`);
      if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, `shares=[]\nnames=${some.join(' ')}\n`);
      return;
    }
    const shares = plan(all, times);
    for (const { n, s, names, container } of shares) console.log(`${n}: about ${s} s  ${names}${container && `  in ${container}`}`);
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
    console.error('node scripts/check-shards.mjs plan [--short] | verify <dir>');
    process.exit(1);
  }
}
if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) main(process.argv.slice(2));
