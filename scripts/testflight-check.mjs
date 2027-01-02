// The upload to TestFlight (PLAN 40), and that of the store page's video and pictures (PLAN 41). First, who can reach the owner's App Store Connect key:
// read from the workflows, and each rule tried on a workflow with that mistake planted in it.
// Then the app's privacy manifest against its code, and app-store.mjs and store-media.mjs against
// stand-ins for Apple, GitHub and xcodebuild, with a key of its own.
// Counts problems; none is a pass.
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { parse } from 'yaml';

const root = path.resolve(import.meta.dirname, '..');
const dir = path.join(root, '.github/workflows');
const problems = [];
const rule = (ok, text) => { console.log(`${ok ? 'ok  ' : 'FAIL'}  ${text}`); if (!ok) problems.push(text); };

const KEY = /secrets\s*(\.|\[\s*['"])\s*ASC_/i;
const ANY_SECRETS = /toJSON\(\s*secrets\s*\)|secrets\s*\[\s*[^'"\s]/i;
const RULES = {
  'starts by hand only': (y) => y.on === 'workflow_dispatch' || Object.keys(y.on).join() === 'workflow_dispatch',
  'every job runs on main only, in the environment that holds the key': (y) => Object.values(y.jobs).every(j => j.if === "github.ref == 'refs/heads/main'" && j.environment === 'testflight'),
  'its GitHub token can only read': (y) => Object.values(y.permissions).every(v => v === 'read') && Object.values(y.jobs).every(j => !j.permissions),
  'looks at the environment\'s rule before anything holds the key': (y) => Object.values(y.jobs).every(j => {
    const guard = j.steps.findIndex(s => s.run === 'node scripts/native/app-store.mjs guard' && !('if' in s) && !('continue-on-error' in s));
    return guard >= 0 && j.steps.every((s, i) => i > guard || !KEY.test(JSON.stringify(s)));
  }),
  'only our own scripts hold the key': (y) => !KEY.test(JSON.stringify({ ...y, jobs: Object.values(y.jobs).map(j => ({ ...j, steps: [] })) }))
    && Object.values(y.jobs).flatMap(j => j.steps).every(s => !KEY.test(JSON.stringify(s)) || /^node scripts\/native\/app-store\.mjs (prepare|send "\$OUT(\/mac)?" "\$TEAM"|wait "\$BUILD" (IOS|MAC_OS))$|^node scripts\/native\/store-media\.mjs (look|put "\$MEDIA")$/.test(s.run ?? '')),
  // A step that runs after a failure would also run when `guard` stopped, with the key.
  'no step runs after a failure unless Apple\'s place was ready': (y) => Object.values(y.jobs).flatMap(j => j.steps).every(s => !('if' in s) || s.if === "inputs.do == 'put'" || /^\$\{\{ !cancelled\(\)( && steps\.\w+\.outcome == 'success')+ \}\}$/.test(s.if) && s.if.includes("steps.apple.outcome == 'success'")),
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
  'only our own scripts hold the key': swap('          TEAM: ${{ steps.apple.outputs.team }}\n', '          TEAM: ${{ steps.apple.outputs.team }}\n          K: ${{ secrets.ASC_KEY }}\n'),
  'no step runs after a failure unless Apple\'s place was ready': swap("!cancelled() && steps.apple.outcome == 'success' && steps.built", '!cancelled() && steps.built'),
  'other people\'s actions by commit, and none but checkout': swap('actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1', 'actions/checkout@v7'),
  'keeps no build, log or key as a download': `${flow}      - uses: actions/upload-artifact@v7\n`,
};
for (const [name, src] of Object.entries(mistakes)) rule(judge(src).includes(name), `a planted mistake is found: ${name}`);
const mediaFlow = fs.readFileSync(path.join(dir, 'store-media.yml'), 'utf8');
const wrongMedia = judge(mediaFlow);
for (const name of Object.keys(RULES)) rule(!wrongMedia.includes(name), `store-media.yml: ${name}`);
for (const [name, a, b] of [
  ['starts by hand only', 'on:\n', 'on:\n  push:\n'],
  ['only our own scripts hold the key', 'store-media.mjs put "$MEDIA"', 'store-media.mjs put "$MEDIA" && env'],
  ['no step runs after a failure unless Apple\'s place was ready', "if: inputs.do == 'put'", "if: always() && inputs.do == 'put'"],
]) rule(mediaFlow.includes(a) && judge(mediaFlow.replace(a, b)).includes(name), `a planted mistake is found in store-media.yml: ${name}`);
// None of its calls submits the app or removes anything.
const mediaCode = fs.readFileSync(path.join(root, 'scripts/native/store-media.mjs'), 'utf8');
const harmful = src => /DELETE|['"`/]\w*(submission|release)s?\b/i.test(src.replace(/^\s*\/\/.*$/gm, '').replaceAll('PREPARE_FOR_SUBMISSION', ''));
rule(!harmful(mediaCode) && [`method: 'DELETE'`, `apple('/v1/reviewSubmissions', {})`, `apple('/v1/appStoreVersionReleaseRequests/x', {}); a('/v1/appStoreVersionSubmissions')`].every(l => harmful(`${mediaCode}\n${l}`)), 'store-media.mjs has no call that submits or removes, and a planted one is found');
const others = fs.readdirSync(dir).filter(f => /\.ya?ml$/.test(f) && !['testflight.yml', 'store-media.yml'].includes(f));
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

async function run(verb, { args = [], apple = () => ({ data: [] }), env = {}, script = 'app-store.mjs' } = {}) {
  const asked = [];
  let at;
  const server = http.createServer(async (q, r) => {
    const pieces = [];
    for await (const c of q) pieces.push(c);
    const bytes = Buffer.concat(pieces), body = q.headers['content-type'] === 'application/json' && bytes.toString();
    const url = new URL(q.url, 'http://x');
    const [head, middle, sign] = (q.headers.authorization ?? '').replace('Bearer ', '').split('.');
    const signed = !!sign && crypto.verify('sha256', Buffer.from(`${head}.${middle}`), { key: pair.publicKey, dsaEncoding: 'ieee-p1363' }, Buffer.from(sign, 'base64url'));
    const a = { method: q.method, path: url.pathname, query: url.searchParams, headers: q.headers, bytes, body: body && JSON.parse(body), signed, claims: signed && JSON.parse(Buffer.from(middle, 'base64url')) };
    asked.push(a);
    const { status = 200, raw, ...say } = apple(a, asked.filter(b => b.path === a.path && b.method === a.method).length);
    r.writeHead(status, { 'content-type': 'application/json' }).end(raw ?? JSON.stringify(say).replaceAll('http://here', at));
  });
  await new Promise(done => server.listen(0, '127.0.0.1', done));
  at = `http://127.0.0.1:${server.address().port}`;
  const seen = fs.mkdtempSync(path.join(tmp, 'seen-'));
  const p = spawn('node', [path.join(root, 'scripts/native', script), verb, ...args], {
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

// The page's video and pictures, against a stand-in that keeps what it is sent, as Apple's guides describe it
// (App Store Connect API 4.6.1). The files are noise; the list is one of its own.
const film = crypto.randomBytes(5000), shot = [crypto.randomBytes(700), crypto.randomBytes(800)];
const hash = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
const list = path.join(tmp, 'media.json'), folder = path.join(tmp, 'media');
fs.mkdirSync(folder);
[['film.mp4', film], ['one.png', shot[0]], ['two.png', shot[1]]].forEach(([f, b]) => fs.writeFileSync(path.join(folder, f), b));
spawnSync('zip', ['-qj', path.join(tmp, 'a.zip'), path.join(folder, 'one.png'), path.join(folder, 'two.png')]);
const zip = fs.readFileSync(path.join(tmp, 'a.zip'));
const films = { system: 'IOS', place: 'BIG_DISPLAY', width: 886, height: 1920, files: { 'film.mp4': hash(film) } };
const shots = { system: 'IOS', place: 'BIG', width: 1320, height: 2868, artifact: 7, sha256: hash(zip), files: ['one.png', 'two.png'] };
const listed = (...sets) => { fs.writeFileSync(list, JSON.stringify({ version: '1.0', commit: 'c0ffee', media: sets })); };
const refs = [['film.mp4', film], ['one.png', shot[0]], ['two.png', shot[1]]].map(([f, b]) => `${f} ${hash(b).slice(0, 12)}`);
const UPLOAD_SECRET = 'upload-signature-9f8e7d';
function shop({ state = 'PREPARE_FOR_SUBMISSION', standing = [], outcome = 'PREPARE_FOR_SUBMISSION', spec, lose = 0, shuffled = false } = {}) {
  const assets = new Map(), got = new Map();
  let on = standing.map((o, i) => ({ id: `old${i}`, ...o })), lost = lose;
  const typeOf = p => (/videos/i.test(p) ? 'appAssetLibraryVideos' : 'appAssetLibraryImages');
  const say = a => ({ type: a.type, id: a.id, attributes: { ...a.attributes, state: a.state, specId: a.specId, stateDetails: [{ code: 'BAD_FILM', description: SECRET.mail }] } });
  const answer = a => {
    const p = a.path, d = a.body?.data;
    if (p === '/v1/apps') return { data: [{ id: 'a1' }] };
    if (p === '/v1/apps/a1/appStoreVersions') return { data: [{ id: 'v1', attributes: { appVersionState: state } }] };
    if (p === '/v1/appStoreVersions/v1/appStoreVersionLocalizations') return { data: [{ id: 'de', attributes: { locale: 'de-DE' } }, { id: 't1', attributes: { locale: 'en-US' } }] };
    if (p === '/v1/apps/a1/assetLibrary') return { data: { id: 'l1' } };
    if (p === '/v1/appAssetLibraryRefData') {
      const size = (specId, w, h) => ({ specId, dimensions: { minWidth: w, maxWidth: w, minHeight: h, maxHeight: h } });
      const limit = (placementType, maxCount) => ({ placementType, groupLimits: [{ groupIds: ['BIG'], maxCount }] });
      const place = (placementTypeId, id) => ({ placementTypeId, specMappings: [{ placementGroupId: 'BIG', specs: [id] }] });
      return { data: [{ attributes: {
        features: [{ featureId: 'APP_STORE_VERSIONS', placementPolicies: [limit('APP_PREVIEW', 3), limit('APP_SCREENSHOT', 2)] }],
        placementProfileGroups: [{ placementProfileGroupId: 'BIG', displayClassId: 'BIG_DISPLAY' }],
        placementTypes: [place('APP_PREVIEW', 'sv'), place('APP_SCREENSHOT', 'si')],
        videoSpecs: [size('sv', 886, 1920), size('other', 1200, 1600)], imageSpecs: [size('si', 1320, 2868)],
      } }] };
    }
    if (p === '/v1/appStoreVersionLocalizations/t1/placements') {
      return {
        data: on.map(o => ({ id: o.id, attributes: { placementType: o.type, placementGroup: o.group, state: 'PARENT_PREPARE_FOR_SUBMISSION' }, relationships: { [o.type === 'APP_PREVIEW' ? 'video' : 'image']: { data: { type: 'x', id: o.asset ?? o.id } } } })),
        included: on.map(o => ({ type: 'x', id: o.asset ?? o.id, attributes: { referenceName: o.name } })),
      };
    }
    if (p.startsWith('/v1/appAssetLibraries/l1/')) return { data: [...assets.values()].filter(x => x.type === typeOf(p) && x.attributes.referenceName === a.query.get('filter[referenceName]')).map(say) };
    if (/^\/v1\/appAssetLibrary(Videos|Images)$/.test(p) && a.method === 'POST') {
      const id = `x${assets.size + 1}`, size = d.attributes.fileSize, half = Math.ceil(size / 2);
      assets.set(id, { id, type: d.type, attributes: d.attributes, state: 'AWAITING_UPLOAD', polls: 0 });
      const part = (offset, length) => ({ method: 'PUT', url: `http://here/up/${id}?sig=${UPLOAD_SECRET}`, offset, length, requestHeaders: [{ name: 'content-type', value: 'application/octet-stream' }] });
      return { data: { id, type: d.type, attributes: { uploadOperations: [part(0, half), part(half, size - half)] } } };
    }
    if (p.startsWith('/up/')) {
      if (lost-- > 0) return { status: 500, message: UPLOAD_SECRET };
      const id = p.slice(4);
      got.set(id, Buffer.concat([got.get(id) ?? Buffer.alloc(0), a.bytes]));
      return {};
    }
    const x = assets.get(p.match(/^\/v1\/appAssetLibrary(?:Videos|Images)\/(x\d+)$/)?.[1]);
    if (x && a.method === 'PATCH') {
      if (got.get(x.id)?.length !== x.attributes.fileSize || d.attributes.uploaded !== true) return { status: 409 };
      x.state = 'UPLOAD_COMPLETE';
      return { data: say(x) };
    }
    if (x) {
      if (x.state === 'UPLOAD_COMPLETE' && ++x.polls > 2) Object.assign(x, { state: outcome, specId: spec ?? (x.type === 'appAssetLibraryVideos' ? 'sv' : 'si') });
      return { data: say(x) };
    }
    if (p === '/v1/appAssetLibraryPlacements' && a.method === 'POST') {
      const asset = (d.relationships.video ?? d.relationships.image).data.id;
      const o = { id: `p${asset}`, type: d.attributes.placementType, group: d.attributes.placementGroup, asset, name: assets.get(asset).attributes.referenceName };
      on = shuffled ? [o, ...on] : [...on, o];
      return { data: { id: o.id } };
    }
    if (p === '/v1/appAssetLibraryPlacementOrderingRequests') {
      const ids = d.relationships.orderedPlacements.data.map(o => o.id);
      on = [...on.filter(o => !ids.includes(o.id)), ...ids.map(id => on.find(o => o.id === id))];
      return { data: {} };
    }
    return { status: 404 };
  };
  return { answer, got, on: () => on.map(o => o.name), reset: () => { on = []; } };
}
const stand = (verb, s, args = [folder]) => run(verb, { script: 'store-media.mjs', args: verb === 'look' ? [] : args, apple: s.answer, env: { STORE_MEDIA: list } });
const wrote = x => x.asked.some(a => a.method !== 'GET');
const quiet = x => !x.leaks.length && !x.log.includes(UPLOAD_SECRET);
listed(films, shots);
let s = shop();
r = await stand('put', s);
rule(r.code === 0 && s.on().join() === refs.join() && s.got.get('x1').equals(film) && s.got.get('x3').equals(shot[1]), `put, an empty page: ${s.on().length} of 3 files arrive whole, each in two parts, and stand on it in order`);
rule(quiet(r) && r.asked.filter(a => a.path.startsWith('/up/')).every(a => !a.headers.authorization), 'put: prints no upload address, and sends our key to none');
rule(r.asked.filter(a => a.method !== 'GET' && !a.path.startsWith('/up/')).every(a => a.signed && /^\/v1\/appAssetLibrary(Videos|Images|Placements)(\/x\d+)?$/.test(a.path)), 'put: changes only the library and what stands on the page');
r = await stand('put', s);
rule(r.code === 0 && !wrote(r) && s.on().length === 3, 'put, once more: changes nothing');
r = await stand('look', s);
rule(r.code === 0 && !wrote(r) && refs.every(n => r.log.includes(n)), 'look: says what is there, changes nothing');
s.reset();
r = await stand('put', s);
rule(r.code === 0 && !r.asked.some(a => a.path.startsWith('/up/')) && s.on().length === 3, 'put, uploaded before but not on the page: places them without uploading again');
s = shop({ shuffled: true });
r = await stand('put', s);
rule(r.code === 0 && s.on().filter(n => n.includes('png')).join() === refs.slice(1).join(), 'put, two pictures placed the wrong way round: sets them right');
s = shop({ lose: 2 });
rule((await stand('put', s)).code === 0 && s.got.get('x1').equals(film), 'put, a part that gets lost twice: sent again');
for (const [text, options, said, writes] of [
  ["someone else's video in our place", { standing: [{ type: 'APP_PREVIEW', group: 'BIG', name: 'by hand.mp4' }] }, /already holds by hand\.mp4/, false],
  ['a version that waits for review', { state: 'WAITING_FOR_REVIEW' }, /not a draft at Apple \(WAITING_FOR_REVIEW\)/, false],
  ['a version on sale', { state: 'READY_FOR_DISTRIBUTION' }, /not a draft/, false],
  ['a film that Apple turns down', { outcome: 'FAILED' }, /turned film\.mp4 down: BAD_FILM/, true],
  ['a film taken for another size', { spec: 'other' }, /another size/, true],
  ['a part that never arrives', { lose: 99 }, /Part 1 of 2 of film\.mp4 did not arrive \(500\)/, true],
]) {
  s = shop(options); r = await stand('put', s);
  rule(r.code === 1 && said.test(r.log) && (writes || !wrote(r)) && s.on().length === (options.standing?.length ?? 0) && quiet(r), `put, ${text}: stops${writes ? ', with nothing placed' : ' before it changes anything'}`);
}
s = shop({ standing: [{ type: 'APP_SCREENSHOT', group: 'SMALL', name: 'by hand.png' }] });
rule((await stand('put', s)).code === 0 && s.on().join() === ['by hand.png', ...refs].join(), "put, someone else's picture in another place: left alone");
for (const [text, files, said] of [
  ['a size its place does not take', [{ ...films, width: 1200 }], /takes no 1200 x 1920/],
  ['a place Apple does not know', [{ ...films, place: 'HUGE' }], /has 0 places called HUGE.*It has: BIG \(BIG_DISPLAY\)/],
  ['another file than the approved one', [{ ...films, files: { 'film.mp4': '0'.repeat(64) } }], /not the file that was approved/],
  ['more pictures than Apple takes', [films, { ...shots, files: ['one.png', 'two.png', 'one.png'] }], /takes 2 of this kind, and the list has 3/],
]) {
  listed(...files); r = await stand('put', shop());
  rule(r.code === 1 && said.test(r.log) && !wrote(r), `put, ${text}: stops before it changes anything`);
}
const away = path.join(tmp, 'away');
const github = ({ inCommit = film, artifact = zip } = {}) => ({ answer: a => ({
  '/repos/o/r/contents/store-media/film.mp4': a.query.get('ref') === 'c0ffee' && inCommit && { raw: inCommit },
  '/repos/o/r/actions/artifacts/7/zip': artifact && { raw: artifact },
}[a.path] || { status: 404 }) });
listed(films, shots);
r = await stand('fetch', github(), [away]);
rule(r.code === 0 && [['film.mp4', film], ['one.png', shot[0]], ['two.png', shot[1]]].every(([f, b]) => fs.readFileSync(path.join(away, f)).equals(b)), 'fetch: takes the approved files from their commit and artifact');
for (const [text, given] of [['another file in the commit', { inCommit: shot[0] }], ['no file in the commit', { inCommit: null }], ['another artifact', { artifact: Buffer.concat([zip, Buffer.from('x')]) }], ['no artifact', { artifact: null }]]) {
  rule((await stand('fetch', github(given), [away])).code === 1, `fetch, ${text}: stops`);
}
listed({ ...shots, files: ['one.png', 'three.png'] });
rule((await stand('fetch', github(), [away])).code === 1, 'fetch, an artifact without one of its files: stops');
const real = JSON.parse(fs.readFileSync(path.join(root, 'scripts/native/store-media.json'), 'utf8')).media;
const HASH = /^[0-9a-f]{64}$/, named = o => (Array.isArray(o.files) ? o.files : Object.keys(o.files));
rule(real.length > 0 && real.every(o => ['IOS', 'MAC_OS'].includes(o.system) && o.place && o.width > 0 && o.height > 0 && named(o).length && named(o).every(f => /^[\w.-]+\.(mp4|jpg|png)$/.test(f))
  && (o.artifact ? HASH.test(o.sha256) && Array.isArray(o.files) : Object.values(o.files).every(h => HASH.test(h)))) && new Set(real.flatMap(named)).size === real.flatMap(named).length,
`store-media.json: ${real.flatMap(named).length} files, each held by a hash, with its size and place`);
fs.rmSync(tmp, { recursive: true });

console.log(`\n${problems.length} problems`);
process.exit(problems.length ? 1 : 0);
