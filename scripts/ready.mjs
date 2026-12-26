// May a pull request be merged? It asks GitHub, not a job, which would wait for a machine to say so.
//   node scripts/ready.mjs 120                      every job of the full set passed on its newest commit?
//   node scripts/ready.mjs 120 --merge [--message file]   and if so, squash-merges that very commit
//   node scripts/ready.mjs look 120 121 122         can they be stacked in this order, and which files clash
//   node scripts/ready.mjs 120 --merge --tested 122  as one of a stack that was tested together, below
//
// Several finished pull requests, tested once (roadmap 2.80). Main is merged into the first branch, the
// first branch into the second, the second into the third, each clash settled there. Only the last has
// the label `full`, and its run tests them all together. When it is green they are merged in order,
// each from its own branch with --tested <the last>. Before each merge this checks that nothing on main
// is missing from the branch, and after it that main is, file for file, what that branch was. So
// after the last one main is exactly what was tested.
// One thing may come in between without a new run: files that surely never reach the Apple app or its
// checks (`besideTheApp`). They are merged in, named, and tested with the rest on main before it goes live.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';

const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8', maxBuffer: 2 ** 28, stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const APPLE = ['release', 'kit and Mac', 'iPhone', 'iPad'];
// The same as `paths` in apple.yml and apple-simulators.yml, which start them; check:ready compares them.
export const needsMacs = file => (file.startsWith('native/') && !file.startsWith('native/desktop/') && !file.endsWith('.md')) || /^\.github\/workflows\/apple[^/]*\.yml$/.test(file);
// The same for desktop.yml, the desktop plug-in, which is no part of the app.
const DESKTOP = ['desktop on Linux', 'desktop on a Mac'];
export const needsDesktop = file => (file.startsWith('native/desktop/') && !file.endsWith('.md')) || file === '.github/workflows/desktop.yml';

/** What is missing before a merge, nothing when it may be merged. `jobs`: all of them on its newest commit. */
export function missing(files, jobs) {
  const found = [];
  for (const name of ['checks', ...(files.some(needsMacs) ? APPLE : []), ...(files.some(needsDesktop) ? DESKTOP : [])]) {
    // A skipped job counts as passed on GitHub. Here it is a job that never ran.
    const ran = jobs.filter(j => j.name === name && j.conclusion !== 'skipped').sort((a, b) => b.id - a.id);
    if (!ran.length) found.push(`${name}: never ran on this commit${['release', 'kit and Mac', ...DESKTOP].includes(name) ? '' : ' (the label `full` starts it)'}`);
    else if (ran[0].status !== 'completed') found.push(`${name}: ${ran[0].status}`);
    else if (ran[0].conclusion !== 'success') found.push(`${name}: ${ran[0].conclusion}`);
  }
  return found;
}

// What surely never reaches the Apple app, its tests or the checks that compare it with the web. Only files
// listed here count: all of src/ does reach it (its modules, patches, demo pictures and typed formulas are
// read by the native checks), and so do index.html, public/icon.svg, the packages, the workflows and shared scripts.
export const besideTheApp = file => /^(plan\/[\w.-]+\.md|[A-Z]+\.md|public\/[\w-]+\.(html|css)|scripts\/(?!native-|testflight-|deploy-|ready-|shards-|plan-)[\w-]+-check\.mjs)$/.test(file);

/** The commit to merge for one branch of a stack: the branch's own files, on top of main as it is now.
 *  `since`: what main got that was not tested with it, all of it beside the app. Throws when not sure. */
export function onTopOfMain(cwd, head, main, tested) {
  const isIn = (a, b) => { try { git(cwd, 'merge-base', '--is-ancestor', a, b); return true; } catch { return false; } };
  const lines = (...args) => git(cwd, ...args).split('\n').filter(Boolean);
  if (!isIn(head, tested)) throw new Error('the tested branch does not have this one in it');
  const tree = c => git(cwd, 'rev-parse', `${c}^{tree}`);
  const join = t => git(cwd, 'commit-tree', t, '-p', head, '-p', main, '-m', 'Merge main, which has the branches under this one');
  // Main as it is now must be a state this branch went through, or merging it would undo something.
  if (lines('log', '--format=%T', head).includes(tree(main))) {
    if (isIn(main, head)) return { commit: head, since: [] };
    return { commit: join(tree(head)), since: [] }; // main has a squashed commit that says the same in other words
  }
  // Or such a state and, on top of it, only files beside the app.
  const refuse = why => { throw new Error(`main has something that this branch lacks: ${why}. Merge the ones before it first, or stack and test again`); };
  const changed = c => lines('-c', 'core.quotePath=false', 'diff', '--name-only', '--no-renames', c, main);
  const fits = c => changed(c).every(besideTheApp), bases = lines('merge-base', '--all', main, head);
  if (bases.length !== 1) refuse('they share no single commit to compare them by');
  let state = bases[0];
  if (!fits(state)) {
    // The first of the states that fit: a later one may have words of this branch in it, which main would seem to take away.
    const states = lines('rev-list', '--topo-order', '--reverse', head, `^${main}`).filter(fits);
    if (!states.length) refuse(changed(bases[0]).filter(f => !besideTheApp(f)).join(', '));
    state = states[0];
    if (!states.every(s => isIn(state, s))) refuse('more than one state fits it');
  }
  let merged;
  try { merged = git(cwd, 'merge-tree', '--write-tree', `--merge-base=${state}`, head, main).split('\n')[0]; } catch (e) { if (e.status !== 1) throw e; refuse('both changed the same lines'); }
  return { commit: join(merged), since: changed(state) };
}

/** Merges `heads` one into another as a trial, and says for each which files clash. Touches no branch. */
export function look(cwd, main, heads) {
  let base = main;
  return heads.map(head => {
    let out, clash = false;
    try { out = git(cwd, 'merge-tree', '--write-tree', '--name-only', '--no-messages', base, head); } catch (e) { if (e.status !== 1) throw e; out = e.stdout.trim(); clash = true; }
    const [tree, ...files] = out.split('\n');
    base = git(cwd, 'commit-tree', tree, '-p', base, '-p', head, '-m', 'trial'); // with the marks of a clash in it, so what comes later still gets looked at
    return clash ? files.filter(Boolean) : [];
  });
}

const gh = (path, ...args) => JSON.parse(execFileSync('gh', ['api', path, ...args], { encoding: 'utf8', maxBuffer: 2 ** 28 }) || 'null');
const REPO = 'repos/{owner}/{repo}';
function pages(path, key) {
  const all = [];
  for (let page = 1; ; page++) {
    const got = gh(`${path}${path.includes('?') ? '&' : '?'}per_page=100&page=${page}`), some = key ? got[key] : got;
    all.push(...some);
    if (some.length < 100) return all;
  }
}
function ask(number) {
  const pr = gh(`${REPO}/pulls/${number}`);
  const files = pages(`${REPO}/pulls/${number}/files`).flatMap(f => [f.filename, f.previous_filename ?? []].flat());
  const runs = pages(`${REPO}/actions/runs?event=pull_request&head_sha=${pr.head.sha}`, 'workflow_runs').filter(r => /^\.github\/workflows\/(checks|apple|apple-simulators|desktop)\.yml$/.test(r.path));
  const jobs = runs.flatMap(r => pages(`${REPO}/actions/runs/${r.id}/jobs`, 'jobs'));
  return { pr, found: missing(files, jobs) };
}

async function main(args) {
  const cwd = process.cwd(), option = name => (args.includes(name) ? args[args.indexOf(name) + 1] : null);
  if (args[0] === 'look') {
    const numbers = args.slice(1);
    git(cwd, 'fetch', '-q', 'origin', '+refs/heads/main:refs/ready/main', ...numbers.map(n => `+refs/pull/${n}/head:refs/ready/${n}`));
    look(cwd, 'refs/ready/main', numbers.map(n => `refs/ready/${n}`)).forEach((files, i) => console.log(`${numbers[i]}: ${files.length ? `clashes in ${files.join(', ')}` : 'fits'}`));
    return 0;
  }
  const number = args[0], tested = option('--tested');
  if (!/^\d+$/.test(number ?? '')) { console.error('node scripts/ready.mjs <pull request> [--merge [--message file] [--tested <last of the stack>]] | look <pull requests>'); return 2; }
  const { pr, found } = ask(tested ?? number);
  if (pr.state !== 'open') found.push(`it is ${pr.state}`);
  console.log(`${pr.number} at ${pr.head.sha.slice(0, 7)}: ${found.length ? `not ready\n  ${found.join('\n  ')}` : 'ready, the full set passed'}`);
  if (found.length || !args.includes('--merge')) return found.length ? 1 : 0;

  const own = tested ? gh(`${REPO}/pulls/${number}`) : pr;
  if (own.state !== 'open' || own.base.ref !== 'main') throw new Error(`${number} is ${own.state}, into ${own.base.ref}`);
  let sha = own.head.sha, pushed = false;
  if (tested) {
    git(cwd, 'fetch', '-q', 'origin', '+refs/heads/main:refs/ready/main', ...[number, tested].map(n => `+refs/pull/${n}/head:refs/ready/${n}`));
    const { commit, since } = onTopOfMain(cwd, `refs/ready/${number}`, 'refs/ready/main', `refs/ready/${tested}`);
    if (since.length) console.log(`main has these besides, which cannot reach the app: ${since.join(', ')}`);
    if (git(cwd, 'rev-parse', commit) !== sha) { sha = commit; pushed = true; git(cwd, 'push', '-q', 'origin', `${sha}:refs/heads/${own.head.ref}`); }
  }
  if (own.draft) gh(`${REPO}/pulls/${number}/ccr/ready_for_review`, '-X', 'POST');
  const message = option('--message'), body = message ? ['-f', `commit_message=${fs.readFileSync(message, 'utf8')}`] : [];
  let merged;
  for (let left = 10; !merged; left--) { // GitHub takes some seconds to see that a new commit can be merged
    try { merged = gh(`${REPO}/pulls/${number}/merge`, '-X', 'PUT', '-f', 'merge_method=squash', '-f', `sha=${sha}`, ...body); } catch (e) { if (!left) throw e; await new Promise(r => setTimeout(r, 5000)); }
  }
  console.log(`merged as ${merged.sha}`);
  if (tested) {
    git(cwd, 'fetch', '-q', 'origin', '+refs/heads/main:refs/ready/main');
    if (git(cwd, 'rev-parse', `${merged.sha}^{tree}`) !== git(cwd, 'rev-parse', `${sha}^{tree}`)) { console.error('main is NOT what was tested: stop, and say so'); return 1; }
    console.log('main is, file for file, what was merged');
  }
  // The commit made above started its own runs, which hold a Mac for what is tested and merged already.
  if (pushed) for (const run of pages(`${REPO}/actions/runs?event=pull_request&head_sha=${sha}`, 'workflow_runs').filter(r => r.status !== 'completed')) {
    try { gh(`${REPO}/actions/runs/${run.id}/cancel`, '-X', 'POST'); console.log(`stopped ${run.name} on the merged commit`); } catch { /* it ended by itself */ }
  }
  return 0;
}
if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) process.exitCode = await main(process.argv.slice(2));
