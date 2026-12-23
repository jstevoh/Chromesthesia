// The split of the checks over several machines (scripts/check-shards.mjs, PLAN 12): each
// check:* of package.json is in exactly one share, a new one too, the shares are even, and
// the job that adds them up fails when any check failed, is missing or never ran.
import fs from 'node:fs';
import path from 'node:path';
import { readChecks, plan, problems } from './check-shards.mjs';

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
rule(Math.max(...shares.map(s => s.s)) - Math.min(...shares.map(s => s.s)) <= longest, 'no share is longer than another by more than one check');

const passed = all.map(name => ({ name, ok: true, note: '', s: 1 }));
rule(problems(all, passed).length === 0, 'passes when every check passed');
rule(problems(all, passed.slice(1)).length === 1, 'fails when a check never ran');
rule(problems(all, [{ ...passed[0], ok: false, note: 'exit 1' }, ...passed.slice(1)]).length === 1, 'fails when a check failed');
rule(problems(all, []).length === all.length, 'fails when no share reported');

console.log(`\n${bad.length} problems`);
process.exit(bad.length ? 1 : 0);
