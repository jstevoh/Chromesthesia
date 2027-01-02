// The deploy's rules, read from the workflows (PLAN 12), and the script that confirms the
// live site, run against a local server. Counts problems; none is a pass.
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawn } from 'node:child_process';
import { parse } from 'yaml';
import { headersFor } from './live-headers.mjs';

const root = path.resolve(import.meta.dirname, '..');
const dir = path.join(root, '.github/workflows');
const problems = [];
const rule = (ok, text) => { console.log(`${ok ? 'ok  ' : 'FAIL'}  ${text}`); if (!ok) problems.push(text); };

const flows = fs.readdirSync(dir).filter(f => /\.ya?ml$/.test(f)).map(file => {
  const src = fs.readFileSync(path.join(dir, file), 'utf8');
  return { file, src, y: parse(src) };
});
const has = (y, event) => (typeof y.on === 'string' ? [y.on] : Array.isArray(y.on) ? y.on : Object.keys(y.on)).includes(event);
const stepsOf = y => Object.values(y.jobs).flatMap(j => j.steps ?? []);
const deploying = flows.filter(f => stepsOf(f.y).some(s => /firebase-tools/.test(s.run ?? '')));
rule(deploying.some(f => has(f.y, 'push')), 'a workflow deploys on a push to main');

for (const { file, src, y } of deploying) {
  rule(JSON.stringify(y.permissions) === '{"contents":"read"}' && Object.values(y.jobs).every(j => !j.permissions),
    `${file}: the GitHub token can only read the code`);
  rule([...src.matchAll(/npx[^\n]*?firebase-tools(\S*)/g)].every(m => /^@\d+\.\d+\.\d+$/.test(m[1])), `${file}: firebase-tools is an exact version`);
  const nodes = stepsOf(y).filter(s => /^actions\/setup-node@/.test(s.uses ?? '')).map(s => s.with?.['node-version']);
  rule(nodes.length > 0 && nodes.every(v => parseInt(v, 10) >= 22), `${file}: Node 22 or later (${nodes})`);
  const holders = stepsOf(y).filter(s => JSON.stringify(s).includes('secrets.'));
  rule(!/secrets\./.test(JSON.stringify({ ...y, jobs: Object.values(y.jobs).map(j => ({ ...j, steps: [] })) }))
    && holders.every(s => /^npx[^\n;&|]*firebase-tools/.test(s.run ?? '')), `${file}: only the Firebase command sees the secret`);

  if (!has(y, 'push')) {
    rule(y.concurrency?.['cancel-in-progress'] === true && /pull_request\.number/.test(y.concurrency.group),
      `${file}: a new push stops the preview it replaces`);
    // Hosting keeps 50 preview channels at most, and one per PR used them up in a day. Have
    // bash name the channel for the next 200 PRs, as the job does.
    const name = /hosting:channel:deploy (.+?) --/.exec(src)[1].replace(/\$\{\{ github\.event\.pull_request\.number \}\}/g, '$n');
    const names = execFileSync('bash', ['-c', `for n in {86..285}; do echo ${name}; done`], { encoding: 'utf8' }).trim().split('\n');
    const used = new Set(names).size;
    const apart = Math.min(...names.map((v, i) => names.indexOf(v, i + 1) - i).filter(d => d > 0), names.length);
    rule(names.length === 200 && names.every(v => /^pr-\d+$/.test(v)) && used <= 45, `${file}: 200 PRs fit in the 50 preview channels (${used} used)`);
    rule(apart >= 30, `${file}: PRs that share a preview are at least 30 apart (${apart})`);
    continue;
  }
  // One at a time and never stopped half way. GitHub keeps the newest waiting run, so the
  // last merge always deploys, and an older one can't finish after it and undo it.
  rule(y.concurrency?.group && !/\$\{\{/.test(y.concurrency.group) && !y.concurrency['cancel-in-progress'],
    `${file}: one deploy at a time, none stopped half way`);
  const gate = Object.keys(y.jobs).find(n => y.jobs[n].uses === './.github/workflows/checks.yml');
  const jobs = Object.values(y.jobs).filter(j => /firebase-tools/.test(JSON.stringify(j)));
  rule(gate && jobs.every(j => [j.needs].flat().includes(gate) && !j.if), `${file}: deploys only after the checks pass`);
  rule(jobs.every(j => !/npm (ci|install|run build)/.test(JSON.stringify(j)) && j.steps.some(s => /download-artifact@/.test(s.uses ?? ''))),
    `${file}: deploys the build the checks ran on`);
  rule(jobs.every(j => j.steps.findIndex(s => /confirm-live/.test(s.run ?? '')) > j.steps.findIndex(s => /firebase-tools/.test(s.run ?? ''))),
    `${file}: then confirms the live site is that build`);
}

const checks = flows.find(f => f.file === 'checks.yml').y;
rule(has(checks, 'pull_request') && has(checks, 'workflow_call'), 'checks.yml: runs on pull requests and before a deploy');
// Called from a push there is no PR number; an empty one would let one run cancel another.
rule(/pull_request\.number \|\| github\.run_id/.test(checks.concurrency.group), 'checks.yml: a run on main has a group of its own');

// The checks are split over several machines. One job at the end answers for all of them:
// GitHub counts a skipped job as passed, so it must run even when a share failed.
const { build, share, checks: final } = checks.jobs;
rule(final && ['build', 'share'].every(n => [final.needs].flat().includes(n)) && /!cancelled\(\)/.test(final.if ?? '')
  && final.steps.some(s => /check-shards\.mjs verify/.test(s.run ?? '')), 'checks.yml: the last job, `checks`, adds up every share');
rule(share?.strategy?.['fail-fast'] === false && !share['continue-on-error'] && /needs\.build\.outputs/.test(JSON.stringify(share.strategy.matrix)),
  'checks.yml: the shares come from package.json, and one failure does not stop the others');
rule(share?.steps.some(s => /upload-artifact@/.test(s.uses ?? '') && /^results-/.test(s.with?.name) && s.with.overwrite === true), 'checks.yml: a share that runs again replaces its first result');
rule(Object.values(checks.jobs).every(j => j['runs-on'] === 'ubuntu-latest'), 'checks.yml: free standard machines only');
rule(build?.steps.some(s => /upload-artifact@/.test(s.uses ?? '') && s.with?.name === 'dist')
  && share.steps.some(s => /download-artifact@/.test(s.uses ?? '') && s.with?.name === 'dist')
  && !/npm run build/.test(JSON.stringify(share)), 'checks.yml: every share checks the one build that is deployed');

// confirm-live against a server whose old build gives way to the new one, or never does.
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'deploy-check-'));
fs.mkdirSync(path.join(tmp, 'assets'));
fs.writeFileSync(path.join(tmp, 'index.html'), 'new page');
fs.writeFileSync(path.join(tmp, 'assets/a.js'), 'new code');
async function confirm(answer, headers = headersFor('/')) {
  let asked = 0;
  const server = http.createServer((q, r) => r.writeHead(200, headers).end(answer(new URL(q.url, 'http://x').pathname, asked++)));
  await new Promise(done => server.listen(0, '127.0.0.1', done));
  const p = spawn('node', [path.join(root, 'scripts/confirm-live.mjs'), `http://127.0.0.1:${server.address().port}`, tmp, '2'], { stdio: 'ignore' });
  const code = await new Promise(done => p.on('close', done));
  server.close();
  return code;
}
const page = p => (p === '/' ? 'new page' : 'new code');
if (!fs.existsSync(path.join(root, 'scripts/confirm-live.mjs'))) rule(false, 'confirm-live.mjs exists');
else {
  rule(await confirm(page) === 0, 'confirm-live: passes when the live site is this build');
  rule(await confirm((p, n) => (n < 2 ? 'old page' : page(p))) === 0, 'confirm-live: waits for the new build to arrive');
  rule(await confirm(() => 'old page') === 1, 'confirm-live: fails when the old build stays');
  rule(await confirm(p => (p === '/' ? 'new page' : '<html>')) === 1, 'confirm-live: fails when a script is missing (hosting answers with the page)');
  rule(await confirm(page, {}) === 1, 'confirm-live: fails when the page comes without its security policy');
}
fs.rmSync(tmp, { recursive: true });

console.log(`\n${problems.length} problems`);
process.exit(problems.length ? 1 : 0);
