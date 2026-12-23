// Runs every `check:*` script in package.json, one after another, and says which
// failed. CI runs it on each pull request; a new check only needs its `check:*` line.
//   npm run build && npm run check [-- name ...]      (names without "check:")
// One at a time on purpose: the audio checks time notes against the real clock, and
// another check running beside them pushes notes off the grid.
// A check that serves dist/ sends the live site's headers here (scripts/live-headers.mjs), so
// the content security policy holds in all of them. A new outside host, inline script or
// style fails here and not under `npm run check:name`: change the policy in firebase.json.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const LIMIT_MS = 15 * 60_000; // a hung browser fails its own check, not the whole job (headroom-app takes over 5 min)
const root = path.resolve(import.meta.dirname, '..');
const scripts = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).scripts;
const all = Object.keys(scripts).filter(n => n.startsWith('check:'));

// A check file nobody wired up would never run, and nobody would notice.
const orphans = fs.readdirSync(path.join(root, 'scripts'))
  .filter(f => f.endsWith('-check.mjs') && !all.some(n => scripts[n].includes(`scripts/${f}`)));
if (orphans.length) {
  console.error(`No check:* script in package.json runs: ${orphans.join(', ')}`);
  process.exit(1);
}

const asked = process.argv.slice(2).map(n => (n.startsWith('check:') ? n : `check:${n}`));
const unknown = asked.filter(n => !all.includes(n));
if (unknown.length) {
  console.error(`No such check: ${unknown.join(', ')}. There are: ${all.join(', ')}`);
  process.exit(1);
}
const names = asked.length ? asked : all;
if (!names.length) {
  console.error('package.json has no check:* scripts');
  process.exit(1);
}
if (names.some(n => /\bdist\b/.test(scripts[n])) && !fs.existsSync(path.join(root, 'dist/index.html'))) {
  console.error('No dist/: run `npm run build` first');
  process.exit(1);
}

const run = name => new Promise(done => {
  const t0 = Date.now();
  let timedOut = false;
  // Its own process group, so a timeout also ends the browser it started.
  const env = /\bdist\b/.test(scripts[name])
    ? { ...process.env, LIVE_HEADERS: '1', NODE_OPTIONS: `${process.env.NODE_OPTIONS ?? ''} --import=${pathToFileURL(path.join(root, 'scripts/live-headers.mjs'))}` }
    : process.env;
  const p = spawn('npm', ['run', '--silent', name], { cwd: root, env, detached: true, stdio: ['ignore', 'pipe', 'pipe'] });
  for (const s of [p.stdout, p.stderr]) s.on('data', d => process.stdout.write(d));
  const kill = () => { try { process.kill(-p.pid, 'SIGKILL'); } catch { /* already gone */ } };
  const timer = setTimeout(() => { timedOut = true; kill(); }, LIMIT_MS);
  p.on('error', e => { console.error(e); });
  p.on('close', code => {
    clearTimeout(timer);
    done({ name, ok: code === 0, note: timedOut ? `timed out after ${LIMIT_MS / 60_000} min` : code === 0 ? '' : `exit ${code}`, s: Math.round((Date.now() - t0) / 1000) });
  });
});

const ci = !!process.env.GITHUB_ACTIONS;
const results = [];
for (const name of names) {
  console.log(ci ? `::group::${name}` : `\n=== ${name}`);
  const r = await run(name);
  results.push(r);
  if (ci) console.log('::endgroup::');
  console.log(`${r.ok ? 'pass' : 'FAIL'}  ${name}  ${r.s} s  ${r.note}`);
  if (ci && !r.ok) console.log(`::error title=${name}::${name} failed (${r.note})`);
}

const failed = results.filter(r => !r.ok);
const total = `${results.length - failed.length} of ${results.length} checks passed`;
console.log(`\n${results.map(r => `${r.ok ? 'pass' : 'FAIL'}  ${r.name}  ${r.s} s  ${r.note}`).join('\n')}\n${total}`);
if (process.env.GITHUB_STEP_SUMMARY) {
  fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY,
    `### ${total}\n\n| Check | Result | Time |\n|---|---|---|\n${results.map(r => `| ${r.name} | ${r.ok ? 'pass' : `**fail**, ${r.note}`} | ${r.s} s |`).join('\n')}\n`);
}
process.exit(failed.length ? 1 : 0);
