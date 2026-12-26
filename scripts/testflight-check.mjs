// The upload to TestFlight (PLAN 40). First, who can reach the owner's App Store Connect key:
// read from the workflows, and each rule tried on a workflow with that mistake planted in it.
// Then the app's privacy manifest against its code, and app-store.mjs against stand-ins for Apple,
// GitHub and xcodebuild, with a key of its own.
// Counts problems; none is a pass.
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { parse } from 'yaml';

const root = path.resolve(import.meta.dirname, '..');
const dir = path.join(root, '.github/workflows');
const problems = [];
const rule = (ok, text) => { console.log(`${ok ? 'ok  ' : 'FAIL'}  ${text}`); if (!ok) problems.push(text); };

const KEY = /secrets\s*(\.|\[\s*['"])\s*ASC_/i;
const ANY_SECRETS = /toJSON\(\s*secrets\s*\)|secrets\s*\[\s*[^'"\s]/i;
const RULES = {
  'starts by hand only': (y) => y.on === 'workflow_dispatch',
  'every job runs on main only, in the environment that holds the key': (y) => Object.values(y.jobs).every(j => j.if === "github.ref == 'refs/heads/main'" && j.environment === 'testflight'),
  'its GitHub token can only read': (y) => Object.values(y.permissions).every(v => v === 'read') && Object.values(y.jobs).every(j => !j.permissions),
  'looks at the environment\'s rule before anything holds the key': (y) => Object.values(y.jobs).every(j => {
    const guard = j.steps.findIndex(s => s.run === 'node scripts/native/app-store.mjs guard' && !('if' in s) && !('continue-on-error' in s));
    return guard >= 0 && j.steps.every((s, i) => i > guard || !KEY.test(JSON.stringify(s)));
  }),
  'only app-store.mjs holds the key': (y) => !KEY.test(JSON.stringify({ ...y, jobs: Object.values(y.jobs).map(j => ({ ...j, steps: [] })) }))
    && Object.values(y.jobs).flatMap(j => j.steps).every(s => !KEY.test(JSON.stringify(s)) || /^node scripts\/native\/app-store\.mjs (prepare|send "\$OUT(\/mac)?" "\$TEAM"|wait "\$BUILD" (IOS|MAC_OS))$/.test(s.run ?? '')),
  // A step that runs after a failure would also run when `guard` stopped, with the key.
  'no step runs after a failure unless Apple\'s place was ready': (y) => Object.values(y.jobs).flatMap(j => j.steps).every(s => !('if' in s) || /^\$\{\{ !cancelled\(\)( && steps\.\w+\.outcome == 'success')+ \}\}$/.test(s.if) && s.if.includes("steps.apple.outcome == 'success'")),
  'other people\'s actions by commit, and none but checkout': (y) => Object.values(y.jobs).flatMap(j => j.steps).every(s => !s.uses || /^actions\/checkout@[0-9a-f]{40}$/.test(s.uses)),
  'keeps no build, log or key as a download': (y, src) => !/upload-artifact|actions\/cache/.test(src),
};
const judge = src => Object.entries(RULES).filter(([, ok]) => !ok(parse(src), src)).map(([name]) => name);
const flow = fs.readFileSync(path.join(dir, 'testflight.yml'), 'utf8');
const wrong = judge(flow);
for (const name of Object.keys(RULES)) rule(!wrong.includes(name), `testflight.yml: ${name}`);
const swap = (a, b) => { if (!flow.includes(a)) throw new Error(`nothing to plant at: ${a}`); return flow.replace(a, b); };
const mistakes = {
  'starts by hand only': swap('on: workflow_dispatch', 'on: [workflow_dispatch, pull_request_target]'),
  'every job runs on main only, in the environment that holds the key': swap('    environment: testflight\n', ''),
  'its GitHub token can only read': swap('contents: read', 'contents: write'),
  'looks at the environment\'s rule before anything holds the key': swap('app-store.mjs guard\n', 'app-store.mjs guard\n        if: false\n'),
  'only app-store.mjs holds the key': swap('          TEAM: ${{ steps.apple.outputs.team }}\n', '          TEAM: ${{ steps.apple.outputs.team }}\n          K: ${{ secrets.ASC_KEY }}\n'),
  'no step runs after a failure unless Apple\'s place was ready': swap("!cancelled() && steps.apple.outcome == 'success' && steps.built", '!cancelled() && steps.built'),
  'other people\'s actions by commit, and none but checkout': swap('actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1', 'actions/checkout@v7'),
  'keeps no build, log or key as a download': `${flow}      - uses: actions/upload-artifact@v7\n`,
};
for (const [name, src] of Object.entries(mistakes)) rule(judge(src).includes(name), `a planted mistake is found: ${name}`);
const others = fs.readdirSync(dir).filter(f => /\.ya?ml$/.test(f) && f !== 'testflight.yml');
rule(others.every(f => { const s = fs.readFileSync(path.join(dir, f), 'utf8'); return !KEY.test(s) && !ANY_SECRETS.test(s) && !/environment:\s*\S*testflight/.test(s); }),
  `the other ${others.length} workflows never name the key or its environment`);

// The privacy manifest. Apple refuses an app that uses one of these without saying why, and knows only
// these reasons (its "required reason API", read 2026-12-25).
const REASONS = {
  UserDefaults: { used: /\bUserDefaults\b|@AppStorage\b/, known: ['CA92.1', '1C8F.1', 'C56D.1', 'AC6B.1'] },
  DiskSpace: { used: /\bvolume(Available|Total)Capacity|\bsystem(Free)?Size\b|\bf?statv?fs\s*\(/, known: ['85F4.1', 'E174.1', '7D9E.1', 'B728.1'] },
  FileTimestamp: { used: /\b(creation|modification|fileModification|contentModification)Date(Key)?\b|\b[fl]?stat(at)?\s*\(|\bf?getattrlist/, known: ['DDA9.1', 'C617.1', '3B52.1', '0A2A.1'] },
  SystemBootTime: { used: /\bmach_absolute_time\b|\bsystemUptime\b/, known: ['35F9.1', '8FFB.1', '3D61.1'] },
  ActiveKeyboards: { used: /\bactiveInputModes\b/, known: ['3EC4.1', '54BD.1'] },
};
const code = ['native/apple/App', 'native/apple/PlugIn', 'native/apple/ChromaKit/Sources', 'native/core/src', 'native/core/include']
  .flatMap(d => fs.readdirSync(path.join(root, d), { recursive: true }).map(f => path.join(root, d, f)))
  .filter(f => /\.(swift|mm?|c|cpp|h|hpp)$/.test(f)).map(f => fs.readFileSync(f, 'utf8').replace(/\/\/.*$/gm, '')).join('\n');
function amiss(manifest, source) {
  const told = {};
  for (const [, kind, list] of manifest.matchAll(/<string>NSPrivacyAccessedAPICategory(\w+)<\/string>\s*<key>NSPrivacyAccessedAPITypeReasons<\/key>\s*<array>([^]*?)<\/array>/g)) {
    told[kind] = [...list.matchAll(/<string>(.*?)<\/string>/g)].map(m => m[1]);
  }
  return [
    ...Object.entries(REASONS).filter(([kind, { used }]) => used.test(source) !== kind in told).map(([kind]) => `${kind} is ${told[kind] ? 'told but not used' : 'used but not told'}`),
    ...Object.entries(told).filter(([kind, why]) => !why.length || !why.every(w => REASONS[kind]?.known.includes(w))).map(([kind]) => `${kind} has no reason that Apple knows`),
  ];
}
const manifestAt = path.join(root, 'native/apple/App/PrivacyInfo.xcprivacy');
const manifest = fs.existsSync(manifestAt) ? fs.readFileSync(manifestAt, 'utf8') : '';
const kinds = Object.values(REASONS).filter(({ used }) => used.test(code)).length;
rule(!amiss(manifest, code).length, `privacy manifest: a reason for each of the ${kinds} kinds the app uses, and no other. ${amiss(manifest, code).join(', ')}`);
rule(amiss('', code).length === kinds && kinds > 0, 'a planted mistake is found: no privacy manifest');
rule(amiss(manifest.replace('E174.1', 'E174.9'), code).length === 1, 'a planted mistake is found: a reason that Apple does not know');
rule(amiss(manifest, `${code}\nUITextInputMode.activeInputModes`).length === 1, 'a planted mistake is found: a new use without a reason');
rule((fs.readFileSync(path.join(root, 'native/apple/archive.sh'), 'utf8').match(/^ *rule (?:'|"plug-in's )privacy manifest['"] /gm) ?? []).length === 4, 'archive.sh looks for the manifest in both release builds, and in the plug-in of each');

// Stand-ins. Every made-up name and number below must stay out of what is printed.
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'testflight-check-'));
const pair = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' });
const pem = pair.privateKey.export({ type: 'pkcs8', format: 'pem' });
const SECRET = { team: 'TEAM123456', keyId: 'KEYID98765', issuer: '11111111-2222-3333-4444-555555555555', name: 'Jo Example', mail: 'jo@example.org' };
const bin = path.join(tmp, 'bin');
fs.mkdirSync(bin);
fs.writeFileSync(path.join(bin, 'xcodebuild'), `#!/bin/bash
printf '%s\\n' "$@" > "$SEEN/args"; env > "$SEEN/env"
while [ $# -gt 0 ]; do [ "$1" == -authenticationKeyPath ] && cp -p "$2" "$SEEN/key" && echo "$2" > "$SEEN/keypath"; shift; done
[ -z "$BREAK" ] && exit 0
echo 'error: exportArchive: No profiles for team "${SECRET.name}" matching ${SECRET.team}, account ${SECRET.mail}' >&2
echo 'error: "Apple Distribution: ${SECRET.name} (${SECRET.team})" is not valid for ${SECRET.keyId}' >&2
exit 70
`, { mode: 0o755 });

async function run(verb, { args = [], apple = () => ({ data: [] }), env = {} } = {}) {
  const asked = [];
  const server = http.createServer(async (q, r) => {
    let body = '';
    for await (const c of q) body += c;
    const url = new URL(q.url, 'http://x');
    const [head, middle, sign] = (q.headers.authorization ?? '').replace('Bearer ', '').split('.');
    const signed = !!sign && crypto.verify('sha256', Buffer.from(`${head}.${middle}`), { key: pair.publicKey, dsaEncoding: 'ieee-p1363' }, Buffer.from(sign, 'base64url'));
    const a = { method: q.method, path: url.pathname, query: url.searchParams, body: body && JSON.parse(body), signed, claims: signed && JSON.parse(Buffer.from(middle, 'base64url')) };
    asked.push(a);
    const { status = 200, ...say } = apple(a, asked.filter(b => b.path === a.path && b.method === a.method).length);
    r.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(say));
  });
  await new Promise(done => server.listen(0, '127.0.0.1', done));
  const at = `http://127.0.0.1:${server.address().port}`;
  const seen = fs.mkdtempSync(path.join(tmp, 'seen-'));
  const p = spawn('node', [path.join(root, 'scripts/native/app-store.mjs'), verb, ...args], {
    env: { PATH: `${bin}:${process.env.PATH}`, ASC_URL: at, GITHUB_API_URL: at, GITHUB_REPOSITORY: 'o/r', GITHUB_TOKEN: 't', GITHUB_OUTPUT: path.join(seen, 'out'),
      RUNNER_TEMP: seen, SEEN: seen, ASC_PAUSE: '1', ASC_KEY: pem, ASC_KEY_ID: SECRET.keyId, ASC_ISSUER_ID: SECRET.issuer, ...env },
  });
  let log = '';
  p.stdout.on('data', d => { log += d; }); p.stderr.on('data', d => { log += d; });
  const code = await new Promise(done => p.on('close', done));
  server.close();
  const read = f => { try { return fs.readFileSync(path.join(seen, f), 'utf8'); } catch { return ''; } };
  // GitHub acts on the mask line and never shows it.
  const shown = log.replace(/^::add-mask::.*$/gm, '');
  return { code, log, asked, seen, read, leaks: [...Object.values(SECRET), pem.split('\n')[1]].filter(s => shown.includes(s)) };
}

const env = (policy, rules = []) => a => (a.path.endsWith('/deployment-branch-policies') ? { branch_policies: rules } : { deployment_branch_policy: policy });
const custom = { protected_branches: false, custom_branch_policies: true };
for (const [text, answer, want] of [
  ['main only: goes on', env(custom, [{ name: 'main', type: 'branch' }]), 0],
  ['no rule at all: stops', env(null), 1],
  ['"protected branches only", when none is protected: stops', env({ protected_branches: true, custom_branch_policies: false }), 1],
  ['main and one more: stops', env(custom, [{ name: 'main' }, { name: 'claude/*' }]), 1],
  ['pull requests let in: stops', env(custom, [{ name: 'refs/pull/*/merge' }]), 1],
  ['a tag called main: stops', env(custom, [{ name: 'main', type: 'tag' }]), 1],
  ['no such environment: stops', () => ({ status: 404 }), 1],
]) rule((await run('guard', { apple: answer })).code === want, `guard, ${text}`);

const BUNDLE = 'org.omnibrains.chromesthesia';
const store = ({ known = true, plugIn = known, cloud = true, app = true, systems = ['IOS', 'MAC_OS'] } = {}) => a => {
  if (a.path === '/v1/bundleIds' && a.method === 'GET') return { data: [{ id: 'other', attributes: { identifier: `${BUNDLE}.other`, seedId: 'WRONG12345' } }, ...(known ? [{ id: 'b1', attributes: { identifier: BUNDLE, seedId: SECRET.team } }] : []), ...(plugIn ? [{ id: 'b2', attributes: { identifier: `${BUNDLE}.plugin`, seedId: SECRET.team } }] : [])] };
  if (a.path === '/v1/bundleIds') return { data: { id: 'b1', attributes: { ...a.body.data.attributes, seedId: SECRET.team } } };
  if (a.path === '/v1/bundleIds/b1/bundleIdCapabilities') return { data: cloud ? [{ attributes: { capabilityType: 'ICLOUD' } }] : [] };
  if (a.path === '/v1/bundleIdCapabilities') return { data: {} };
  if (a.path === '/v1/apps/a1/appStoreVersions') return { data: systems.includes(a.query.get('filter[platform]')) ? [{ id: 'v1' }] : [] };
  if (a.path === '/v1/apps') return { data: app ? [{ id: 'a1', attributes: {} }] : [] };
  return { status: 404 };
};
const posts = r => r.asked.filter(a => a.method === 'POST').map(a => a.path);
let r = await run('prepare', { apple: store() });
rule(r.code === 0 && r.read('out') === `team=${SECRET.team}\n` && posts(r).length === 0, `prepare, all there: hands on the team, changes nothing`);
const c = r.asked[0].claims;
rule(r.asked.every(a => a.signed) && c.iss === SECRET.issuer && c.aud === 'appstoreconnect-v1' && c.exp - c.iat <= 1200, `prepare, ${r.asked.length} questions signed as Apple asks, for ${(c.exp - c.iat) / 60} minutes (20 at most)`);
rule(!r.leaks.length && r.log.includes(`::add-mask::${SECRET.team}`), 'prepare: prints nothing private, and hides the team from the later steps\' log');
r = await run('prepare', { apple: store({ known: false, cloud: false }) });
rule(r.code === 0 && posts(r).join() === '/v1/bundleIds,/v1/bundleIds,/v1/bundleIdCapabilities', 'prepare, a new app: registers it and its plug-in, with iCloud');
r = await run('prepare', { apple: store({ plugIn: false }) });
const made = r.asked.filter(a => a.method === 'POST');
rule(r.code === 0 && made.length === 1 && made[0].body.data.attributes.identifier === `${BUNDLE}.plugin`, 'prepare, an app from before its plug-in: registers only that');
r = await run('prepare', { apple: store({ app: false }) });
rule(r.code === 1 && r.log.includes('appstoreconnect.apple.com/apps') && r.log.includes(BUNDLE), 'prepare, no page for the app: stops, and says how to make it');
r = await run('prepare', { apple: store({ systems: ['IOS'] }) });
rule(r.code === 1 && /no macOS version/.test(r.log) && !r.read('out'), 'prepare, a page for iPhones only: stops, and says how to add the Mac');
r = await run('prepare', { env: { ASC_KEY: '' } });
rule(r.code === 1 && /no ASC_KEY\./.test(r.log) && !r.asked.length, 'prepare, no key: says which is missing');
r = await run('prepare', { env: { ASC_KEY: pem.split('\n')[1] } });
rule(r.code === 1 && /BEGIN and END/.test(r.log) && !r.leaks.length, 'prepare, half a key pasted: says so, without showing it');
r = await run('prepare', { apple: () => ({ status: 401, errors: [{ detail: 'x' }] }) });
rule(r.code === 1 && /does not know this key/.test(r.log), 'prepare, a wrong key: says so');
r = await run('prepare', { apple: () => ({ status: 403, errors: [{ detail: 'A required agreement is missing or has expired.' }] }) });
rule(r.code === 1 && /appstoreconnect.apple.com\/business/.test(r.log), 'prepare, an agreement to accept: says where');

r = await run('send', { args: [tmp, SECRET.team] });
const args = r.read('args').split('\n');
rule(r.code === 0 && args.includes('-allowProvisioningUpdates') && args[args.indexOf('-authenticationKeyIssuerID') + 1] === SECRET.issuer, 'send: Xcode signs in Apple\'s cloud and uploads');
rule(r.read('key').trim() === pem.trim() && (fs.statSync(path.join(r.seen, 'key')).mode & 0o077) === 0 && !fs.existsSync(r.read('keypath').trim()), 'send: the key\'s file is ours alone, and gone afterwards');
rule(!r.read('env').includes('PRIVATE KEY'), 'send: Xcode\'s surroundings hold no key');
const plist = fs.readFileSync(path.join(tmp, 'export.plist'), 'utf8');
rule(/destination<\/key>\s*<string>upload</.test(plist) && /method<\/key>\s*<string>app-store-connect</.test(plist) && plist.includes(SECRET.team), 'send: an App Store build, uploaded');
r = await run('send', { args: [tmp, SECRET.team], env: { BREAK: '1' } });
rule(r.code === 1 && /No profiles for team/.test(r.log) && /is not valid for/.test(r.log) && !r.leaks.length && !fs.existsSync(r.read('keypath').trim()),
  `send, Xcode fails: gives its reasons without ${Object.keys(SECRET).length} private things (${r.leaks.length} leaked), and the key is gone`);

const builds = (states, groups = []) => (a, n) => (a.path === '/v1/apps' ? { data: [{ id: 'a1' }] }
  : a.path === '/v1/builds' ? { data: states[Math.min(n, states.length) - 1] ? [{ attributes: { processingState: states[Math.min(n, states.length) - 1] } }] : [] }
    : a.path === '/v1/apps/a1/betaGroups' ? { data: groups } : { data: {} });
r = await run('wait', { args: ['7.1', 'IOS'], apple: builds([null, 'PROCESSING', 'VALID']) });
rule(r.code === 0 && posts(r).join() === '/v1/betaGroups' && r.asked.find(a => a.path === '/v1/builds').query.get('filter[version]') === '7.1', 'wait: until Apple has it, then makes our group');
r = await run('wait', { args: ['7.1', 'IOS'], apple: builds(['VALID'], [{ attributes: { isInternalGroup: true, hasAccessToAllBuilds: true } }]) });
rule(r.code === 0 && !posts(r).length, 'wait: a group that is there stays as it is');
rule((await run('wait', { args: ['7.1', 'IOS'], apple: builds(['INVALID']) })).code === 1, 'wait, turned down: fails');
rule((await run('wait', { args: ['7.1', 'IOS'], apple: builds(['PROCESSING']) })).code === 1, 'wait, never done: fails');
// Both apps have the same build number, and only one of them is ready.
const two = a => (a.path === '/v1/builds' && a.query.get('filter[preReleaseVersion.platform]') !== 'IOS' ? { data: [{ attributes: { processingState: 'PROCESSING' } }] } : builds(['VALID'])(a, 1));
rule((await run('wait', { args: ['7.1', 'IOS'], apple: two })).code === 0 && (await run('wait', { args: ['7.1', 'MAC_OS'], apple: two })).code === 1, 'wait: the Mac app is not taken for the iPhone app of the same number');
rule((await run('wait', { args: ['7.1'], apple: two })).code === 1, 'wait, for no system: fails');
fs.rmSync(tmp, { recursive: true });

console.log(`\n${problems.length} problems`);
process.exit(problems.length ? 1 : 0);
