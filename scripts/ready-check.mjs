// What decides how much is tested and what may be merged (roadmap 2.80), no network, seconds:
//   short    which changes leave web checks out, and that anything a page could show does not
//   ready    a skipped, missing, running, failed or cancelled job is never taken for a green one
//   stack    three branches that change the same lines, tested once and merged one by one in a real
//            git repository: main ends as what was tested, and a branch out of turn is refused
//   macs     the paths that start the Apple workflow are the ones that make its jobs a condition
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import YAML from 'yaml';
import { checksFor, readChecks, readDiff } from './check-shards.mjs';
import { besideTheApp, look, missing, needsDesktop, needsMacs, onTopOfMain } from './ready.mjs';

const root = path.resolve(import.meta.dirname, '..'), { all } = readChecks(root);
let bad = 0;
const rule = (ok, text) => { console.log(`${ok ? 'ok  ' : 'FAIL'}  ${text}`); if (!ok) bad++; };

const some = changes => checksFor(changes, all);
const native = { 'native/core/src/engine.cpp': ['x'], 'PLAN.md': ['x'], 'plan/2.62.md': ['x'], 'scripts/native-video-check.mjs': ['x'] };
const line = '    "check:native-video": "node scripts/native-video-check.mjs",';
rule(some(native)?.length > 0 && some(native).length < all.length / 2 && all.filter(n => n.startsWith('check:native-')).every(n => some(native).includes(n)), `the native app alone: ${some(native)?.length} of ${all.length} checks, every check:native-* among them`);
rule(some({ ...native, 'package.json': [line], 'scripts/check-times.json': [' "native-video": 24,'] }) !== null, 'the same with a native check of its own in package.json');
for (const [what, more] of [['a file of the web app', { 'src/App.tsx': ['x'] }], ['a package', { 'package.json': [line, '    "react": "^19.0.0",'] }], ['another check', { 'package.json': ['    "check:ui": "true",'] }], ['more hidden in a native check\'s line', { 'package.json': ['    "check:native-x": "node scripts/native-x-check.mjs", "check:ui": "true",'] }],
  ['package.json with no line to read', { 'package.json': [] }], ["a check's script", { 'scripts/ui-check.mjs': ['x'] }], ['checks.yml', { '.github/workflows/checks.yml': ['x'] }], ['a folder that only looks like it', { 'src/native/a.ts': ['x'] }], ['a file that nobody listed', { 'new.txt': ['x'] }]])
  rule(some({ ...native, ...more }) === null, `${what} besides: all of them`);
rule(some({}) === null, 'nothing changed: all of them');

const passed = ['checks', 'release', 'kit and Mac', 'iPhone', 'iPad'].map((name, id) => ({ name, id, status: 'completed', conclusion: 'success' }));
const app = ['native/apple/App/Synth.swift'], but = (name, change) => passed.map(j => (j.name === name ? { ...j, ...change } : j));
rule(!missing(app, passed).length, 'ready when all five passed');
for (const name of passed.map(j => j.name)) {
  const wrong = [passed.filter(j => j.name !== name), but(name, { conclusion: 'skipped' }), but(name, { conclusion: 'failure' }), but(name, { conclusion: 'cancelled' }), but(name, { status: 'in_progress', conclusion: null }), but(name, { status: 'queued', conclusion: null }), [...passed, { name, id: 9, status: 'completed', conclusion: 'failure' }]];
  rule(wrong.every(jobs => missing(app, jobs).length === 1), `not ready when ${name} is missing, skipped, failed, cancelled, running, waiting, or failed the second time`);
}
rule(!missing(app, [...passed, { name: 'iPhone', id: 9, status: 'completed', conclusion: 'skipped' }]).length, 'a job that a later event skipped keeps its answer on the same commit');
rule(!missing(['src/App.tsx'], passed.slice(0, 1)).length && missing(['src/App.tsx'], []).length === 1, 'the web app needs no Mac');

const flow = file => YAML.parse(fs.readFileSync(path.join(root, '.github/workflows', file), 'utf8'));
const apple = flow('apple.yml'), simulators = flow('apple-simulators.yml'), checks = flow('checks.yml');
rule([apple, simulators].every(y => JSON.stringify(y.on.pull_request.paths) === '["native/**","!native/**.md","!native/desktop/**",".github/workflows/apple*.yml"]') && ['native/a/b.swift', '.github/workflows/apple.yml', '.github/workflows/apple-simulators.yml'].every(needsMacs) && !['native/a/b.md', 'src/a.ts', '.github/workflows/checks.yml'].some(needsMacs), 'the Apple workflows start for the files that need them');
const desktop = flow('desktop.yml'), plugIn = ['native/desktop/src/window.cpp'], both = Object.values(desktop.jobs).map((j, k) => ({ name: j.name, id: 20 + k, status: 'completed', conclusion: 'success' }));
rule(JSON.stringify(desktop.on.pull_request.paths) === '["native/desktop/**","!native/**.md",".github/workflows/desktop.yml"]' && ['.github/workflows/desktop.yml', ...plugIn].every(f => needsDesktop(f) && !needsMacs(f)) && !needsDesktop('native/desktop/a.md') && !needsDesktop(app[0]), 'the desktop plug-in starts its own two jobs, and none of the app\'s');
rule(both.length === 2 && !missing(plugIn, [...passed.slice(0, 1), ...both]).length && both.every(j => missing(plugIn, [...passed, ...both.filter(o => o !== j)]).length === 1), 'and is not ready without both');
const macs = [apple.jobs.release, apple.jobs.kit, simulators.jobs.simulator, desktop.jobs.mac], device = simulators.jobs.simulator.strategy.matrix.device;
rule(JSON.stringify([apple.jobs.release.name ?? 'release', apple.jobs.kit.name, ...device]) === '["release","kit and Mac","iPhone","iPad"]' && Object.keys(apple.jobs).length === 2 && Object.keys(simulators.jobs).length === 1, 'their jobs have the names that are asked for');
rule(macs.every(j => /^(macos-(26|15)(-intel)?|xcode-27)$/.test(j['runs-on'])), 'free standard Macs only');
// A group runs one job at a time in the whole repository, and `queue: max` keeps every other waiting: without
// it the newest one waiting would cancel the one before it.
const groups = new Set(macs.flatMap(j => j.concurrency.group.match(/mac-\d/g)));
rule(groups.size === 2 && macs.every(j => j.concurrency.queue === 'max' && !j.concurrency['cancel-in-progress']), `at most ${groups.size} Macs at once, and none is cancelled for waiting`);
rule(checks.jobs.share.concurrency?.queue === 'max' && /matrix\.share\.n/.test(checks.jobs.share.concurrency.group), 'one full set of web checks at a time for pull requests, and one for main');

// The list in ready.mjs holds only as long as nothing that builds or checks the app reads those files.
const files = execFileSync('git', ['ls-files'], { cwd: root, encoding: 'utf8' }).split('\n').filter(Boolean), beside = files.filter(besideTheApp);
const readers = files.filter(f => /^scripts\/(native[-/]|testflight-check|deploy-check|patch-app|live-headers)/.test(f) && f.endsWith('.mjs') || /^native\/.*\.(swift|sh|pbxproj|cpp|hpp|h|txt)$/.test(f) || /workflows\/(apple|testflight|store-media)/.test(f)).map(f => [f, fs.readFileSync(path.join(root, f), 'utf8')]);
// Not in a comment, and not as the end of a longer name. A screen of the app may link to a page: it opens
// the live address in the browser and never has the file. Only there, and only in a whole https address.
const names = (reader, text, file) => text.split('\n').some(l => !/^\s*(\/\/|\*|\/\*|#)/.test(l)
  && ` ${/^native\/apple\/App\/[\w/]+\.swift$/.test(reader) ? l.replace(/"https:\/\/[^\s"\\]+"/g, '""') : l}`.split(path.basename(file)).slice(0, -1).some(t => !/[\w-]$/.test(t)));
const page = 'public/privacy.html', about = 'native/apple/App/AboutView.swift', link = 'Link("Privacy", destination: URL(string: "https://example.com/privacy.html")!)';
rule(!names(about, link, page) && [[about, 'Bundle.main.url(forResource: "privacy.html", withExtension: nil)'], [about, String.raw`"\(site)/privacy.html"`], [about, String.raw`"https://\(host)/privacy.html"`], [about, `${link}; load("privacy.html")`], [about, '"file:///privacy.html"'],
  ['native/apple/UITests/AboutTests.swift', link], ['native/apple/archive.sh', 'curl "https://example.com/privacy.html"'], ['scripts/native-files-check.mjs', "read('public/privacy.html')"]].every(([reader, text]) => names(reader, text, page)), 'a screen may link to a page by its whole address; every other mention counts');
const read = beside.filter(f => !/^(plan\/|[A-Z]+\.md$)/.test(f)).flatMap(f => readers.filter(([r, text]) => names(r, text, f)).map(([r]) => `${r} names ${f}`));
rule(beside.length > 50 && readers.length > 50 && !read.length, `none of ${beside.length} files counted as beside the app is named by the ${readers.length} that build and check it${read.length ? `: ${read.join(', ')}` : ''}`);

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ready-'));
const git = (...args) => execFileSync('git', ['-c', 'user.name=check', '-c', 'user.email=check@example.com', '-c', 'commit.gpgsign=false', ...args], { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
Object.assign(process.env, { GIT_AUTHOR_NAME: 'check', GIT_AUTHOR_EMAIL: 'check@example.com', GIT_COMMITTER_NAME: 'check', GIT_COMMITTER_EMAIL: 'check@example.com' });
const write = (text, message, file = 'a') => { fs.writeFileSync(path.join(dir, file), text); git('add', '-A'); git('commit', '-qm', message); };
const throws = f => { try { f(); return false; } catch { return true; } };
try {
  git('init', '-qb', 'main'); write('0\n', 'start');
  const start = git('rev-parse', 'HEAD');
  for (const n of [1, 2, 3]) { git('checkout', '-qb', `pr${n}`, start); if (n < 3) write(`${n}\n`, `pr${n}`); write(`${n}`, `more ${n}`, `own${n}`); }
  const [one, two, three] = look(dir, 'main', ['pr1', 'pr2', 'pr3']);
  rule(!one.length && two.join() === 'a' && !three.length, 'a look at the stack names the file that clashes');
  // Stacked: each has the one before it, and the clash is settled in the second.
  git('checkout', '-q', 'pr2'); try { git('merge', '-q', 'pr1'); } catch { /* the clash */ } write('1 and 2\n', 'pr1 into pr2');
  git('checkout', '-q', 'pr3'); git('merge', '-q', '--no-edit', 'pr2');
  const land = n => { const { commit: c } = onTopOfMain(dir, `pr${n}`, 'main', 'pr3'); git('checkout', '-q', 'main'); git('merge', '-q', '--squash', c); git('commit', '-qm', `pr${n} squashed`); return git('rev-parse', 'main^{tree}') === git('rev-parse', `pr${n}^{tree}`); };
  git('checkout', '-qb', 'alone', start); write('x', 'alone', 'alone');
  rule(throws(() => onTopOfMain(dir, 'alone', 'main', 'pr3')), 'a branch that was not in the tested one is refused');
  const steps = [land(1), land(2)];
  git('branch', 'before', 'main'); git('checkout', '-q', 'main'); write('new', 'something else came in between', 'other');
  rule(throws(() => onTopOfMain(dir, 'pr3', 'main', 'pr3')), 'refused when main got something that was not tested with it');
  git('reset', '-q', '--hard', 'before'); steps.push(land(3));
  rule(steps.every(Boolean) && fs.readFileSync(path.join(dir, 'a'), 'utf8') === '1 and 2\n', 'merged one by one, main is what each branch was, and at last what was tested');

  // The same three once more, with a page and a line of the plan on main that were not tested with them.
  const put = (file, text) => { fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true }); fs.writeFileSync(path.join(dir, file), text); };
  const saved = (message, files) => { for (const [f, t] of Object.entries(files)) put(f, t); git('add', '-A'); git('commit', '-qm', message); };
  const read = file => fs.readFileSync(path.join(dir, file), 'utf8'), plan = (a, b) => `${a}\n1\n2\n3\n4\n5\n${b}\n`;
  git('checkout', '-qb', 'main2', start); saved('before', { 'plan/9.md': plan('top', 'end'), 'native/a': '0', 'src/a.ts': '0' });
  git('checkout', '-qb', 'first'); saved('words only', { 'plan/1.md': 'one' }); saved('app', { 'native/a': '1', 'plan/9.md': plan('top, first', 'end') });
  git('checkout', '-qb', 'second'); saved('words only', { 'plan/9.md': plan('top, first, second', 'end') }); saved('app', { 'native/b': '2' });
  const onto = (branch, main = 'main2') => onTopOfMain(dir, branch, main, 'second');
  const squash = branch => { const { commit, since } = onto(branch); git('checkout', '-q', 'main2'); git('merge', '-q', '--squash', commit); git('commit', '-qm', `${branch} squashed`); return git('rev-parse', 'main2^{tree}') === git('rev-parse', `${commit}^{tree}`) && since; };
  git('checkout', '-q', 'main2'); git('branch', 'was2'); saved('beside the app', { 'public/support.html': 'new', 'plan/9.md': plan('top', 'end, main') });
  const beside = squash('first'), then = beside && squash('second');
  rule(beside && then && beside.join() === 'plan/9.md,public/support.html' && read('plan/9.md') === plan('top, first, second', 'end, main') && read('public/support.html') === 'new' && read('plan/1.md') === 'one' && read('native/a') === '1' && read('native/b') === '2', 'a page and a plan line that came in between are named, and both sides keep all they wrote');
  const incoming = (files, from = 'was2') => { git('checkout', '-qB', 'try', from); saved('in between', files); return throws(() => onto('first', 'try')); };
  rule(!incoming({ 'plan/5.md': 'x' }), 'the plan alone in between: goes on');
  const reach = ['native/core/a.cpp', 'native/README.md', 'src/a.ts', 'src/presets/patches.ts', 'src/demos/clips/a.mp4', 'index.html', 'public/icon.svg', 'package.json', 'package-lock.json', '.github/workflows/apple.yml', '.github/workflows/checks.yml', 'scripts/patch-app.mjs', 'scripts/native/engine.mjs', 'scripts/native-sound-check.mjs', 'scripts/fixtures/formula-cases.json', 'new.txt', 'plan/run.mjs', 'src/plan/1.md'];
  const let_in = reach.filter(f => !incoming({ [f]: 'x', 'plan/5.md': 'x' }));
  rule(!let_in.length, `refused for each of ${reach.length} files that reach the app or that nobody listed${let_in.length ? `, but not for ${let_in.join(', ')}` : ''}`);
  rule(incoming({ 'plan/9.md': plan('top, main', 'end') }), 'refused when both changed the same line');
  git('checkout', '-qB', 'gone', 'was2'); git('rm', '-q', 'src/a.ts'); git('commit', '-qm', 'gone');
  git('checkout', '-qB', 'moved', 'was2'); put('public/a.html', ''); git('mv', '-f', 'src/a.ts', 'public/a.html'); git('commit', '-qm', 'moved');
  rule(['gone', 'moved'].every(b => throws(() => onto('first', b))), 'refused when a file of the app went away or moved to a page');
  rule(throws(() => onTopOfMain(dir, 'main2', 'was2', 'second')), 'a branch that was not tested is refused here too');
  const parsed = readDiff(git('diff', '--unified=0', '--no-renames', start, 'main'));
  rule(Object.keys(parsed).sort().join() === 'a,own1,own2,own3' && parsed.a.join() === '0,1 and 2', 'the changed files and lines are read out of a diff');
} finally { fs.rmSync(dir, { recursive: true, force: true }); }

console.log(`\n${bad} problems`);
process.exit(bad ? 1 : 0);
