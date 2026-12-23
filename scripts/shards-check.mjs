// The split of the checks over several machines (scripts/check-shards.mjs, PLAN 12): each
// check:* of package.json is in exactly one share, a new one too, the shares are even, and
// the job that adds them up fails when any check failed, is missing or never ran.
import fs from 'node:fs';
import path from 'node:path';
import { readChecks, plan, problems, isSafari } from './check-shards.mjs';

const root = path.resolve(import.meta.dirname, '..');
const { all } = readChecks(root);
const times = JSON.parse(fs.readFileSync(path.join(root, 'scripts/check-times.json'), 'utf8'));
const bad = [];
const rule = (ok, text) => { console.log(`${ok ? 'ok  ' : 'FAIL'}  ${text}`); if (!ok) bad.push(text); };
const same = (a, b) => JSON.stringify([...a].sort()) === JSON.stringify([...b].sort());
const names = shares => shares.flatMap(s => s.names.split(' '));

const shares = plan(all, times);
console.log(shares.map(s => `${s.n}: about ${s.s} s`).join('\n'));
rule(same(names(shares), all), `all ${all.length} checks are in the shares, once each`);
rule(same(names(plan([...all, 'check:brand-new'], times)), [...all, 'check:brand-new']), 'a check with no known time is in them too');
rule(same(names(plan(all, {})), all), 'and all of them with no times at all');
const longest = Math.max(...all.map(n => times[n.slice(6)] ?? 60));
for (const [what, some] of [['Chromium', shares.filter(s => !s.container)], ['Safari', shares.filter(s => s.container)]]) {
  rule(some.length > 0 && Math.max(...some.map(s => s.s)) - Math.min(...some.map(s => s.s)) <= longest, `${what}: no share is longer than another by more than one check`);
}
// Safari's checks need the container's browser, and the others the one checks.yml installs.
const { scripts } = readChecks(root);
rule(shares.every(s => s.names.split(' ').every(n => isSafari(n) === !!s.container)), "Safari's checks run in the container with its engine, and no others do");
rule(all.every(n => isSafari(n) === /--webkit\b/.test(scripts[n])), 'a check runs in WebKit exactly when its name says safari');
const yml = fs.readFileSync(path.join(root, '.github/workflows/checks.yml'), 'utf8');
rule(shares.every(s => !s.container || yml.includes(`playwright@${/:v([\d.]+)-/.exec(s.container)[1]}`)), 'the container and checks.yml have the same Playwright');

const passed = all.map(name => ({ name, ok: true, note: '', s: 1 }));
rule(problems(all, passed).length === 0, 'passes when every check passed');
rule(problems(all, passed.slice(1)).length === 1, 'fails when a check never ran');
rule(problems(all, [{ ...passed[0], ok: false, note: 'exit 1' }, ...passed.slice(1)]).length === 1, 'fails when a check failed');
rule(problems(all, []).length === all.length, 'fails when no share reported');

console.log(`\n${bad.length} problems`);
process.exit(bad.length ? 1 : 0);
