// The upload to TestFlight, used by .github/workflows/testflight.yml (PLAN 40):
//   guard            stops unless only the main branch can read the key
//   prepare          the app's id at Apple, with iCloud, and its plug-in's; hands on the team id
//   send <out> <team>  signs the archive in Apple's cloud and uploads it
//   wait <build> <IOS or MAC_OS>  until Apple has processed that build, then opens it to our own testers
// The log is public. Nothing Apple says is printed before `clean` has taken out names, addresses
// and the team id, and the key is never written anywhere but one file that is deleted again.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

export const BUNDLE = 'org.omnibrains.chromesthesia', PLUG_IN = `${BUNDLE}.plugin`;
const APPLE = process.env.ASC_URL ?? 'https://api.appstoreconnect.apple.com';
const GITHUB = process.env.GITHUB_API_URL ?? 'https://api.github.com';
const PAUSE = Number(process.env.ASC_PAUSE ?? 30_000);
const { ASC_KEY_ID: keyId = '', ASC_ISSUER_ID: issuer = '', ASC_KEY: key = '' } = process.env;

class Stop extends Error {}
export const stop = text => { throw new Stop(text); };

/** A line of Apple's as it may be shown to everyone. */
export function clean(text, team = '') {
  let out = text
    .replace(/((?:Apple|iPhone|iOS|Mac)[\w ]*(?:Distribution|Development|Developer|Installer)): [^\n]*?(\([A-Z0-9]{10}\)|(?=["'\n])|$)/g, '$1: …')
    .replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, '…')
    .replace(/((?:[Tt]eam|[Aa]ccount)s?(?: with name)?:? )(["“'])[^"”']*["”']/g, '$1…')
    .replace(/\/Users\/[^/\s]+/g, '~');
  for (const secret of [team, keyId, issuer]) if (secret) out = out.replaceAll(secret, '…');
  return out;
}

export function token(now = Date.now() / 1000) {
  const part = o => Buffer.from(JSON.stringify(o)).toString('base64url');
  const body = `${part({ alg: 'ES256', kid: keyId, typ: 'JWT' })}.${part({ iss: issuer, iat: Math.floor(now), exp: Math.floor(now) + 900, aud: 'appstoreconnect-v1' })}`;
  return `${body}.${crypto.sign('sha256', Buffer.from(body), { key, dsaEncoding: 'ieee-p1363' }).toString('base64url')}`;
}

/** One question to Apple. Its `data`, or with `whole` all of the answer. */
export async function apple(route, data, { method = data ? 'POST' : 'GET', whole = false } = {}) {
  const answer = await fetch(APPLE + route, {
    method,
    headers: { authorization: `Bearer ${token()}`, 'content-type': 'application/json' },
    body: data && JSON.stringify({ data }),
  });
  if (answer.ok) {
    const said = await answer.json();
    return whole ? said : said.data;
  }
  const { errors = [] } = await answer.json().catch(() => ({}));
  const why = clean(errors.map(e => e.detail ?? e.title).join(' '));
  if (answer.status === 401) stop('Apple does not know this key. Check that ASC_KEY_ID, ASC_ISSUER_ID and ASC_KEY belong together, and that the key is still active.');
  if (/agreement/i.test(why)) stop(`Apple waits for an agreement: open https://appstoreconnect.apple.com/business. ${why}`);
  if (answer.status === 403) stop(`This key may not do that; it needs the Admin role. ${why}`);
  stop(`Apple answered ${answer.status} to ${route.split('?')[0]}. ${why}`);
}

async function guard() {
  const at = `${GITHUB}/repos/${process.env.GITHUB_REPOSITORY}/environments/testflight`;
  const ask = async url => {
    const answer = await fetch(url, { headers: { authorization: `Bearer ${process.env.GITHUB_TOKEN}`, accept: 'application/vnd.github+json' } });
    if (!answer.ok) stop(`Can't read who may use the testflight environment (${answer.status}), so the key stays unused.`);
    return answer.json();
  };
  const { deployment_branch_policy: policy } = await ask(at);
  // "Protected branches only" is not enough: with no protected branch, every branch may.
  const rules = policy?.custom_branch_policies ? (await ask(`${at}/deployment-branch-policies`)).branch_policies : [];
  if (rules.length !== 1 || rules[0].name !== 'main' || (rules[0].type ?? 'branch') !== 'branch') {
    stop(`Other branches than main can read the key. In https://github.com/${process.env.GITHUB_REPOSITORY}/settings/environments, open testflight, choose "Selected branches and tags" and leave one rule: main.`);
  }
  console.log('Only main can read the key.');
}

export async function theApp() {
  const [app] = await apple(`/v1/apps?filter[bundleId]=${BUNDLE}`);
  return app ?? stop(`The app has no page in App Store Connect yet, and Apple lets only a person make it. Open https://appstoreconnect.apple.com/apps, press +, New App: iOS and macOS, Chromesthesia, English (U.S.), bundle ID ${BUNDLE}, SKU chromesthesia, Full Access. Then run this again.`);
}

async function prepare() {
  const missing = Object.entries({ ASC_KEY_ID: keyId, ASC_ISSUER_ID: issuer, ASC_KEY: key }).filter(([, v]) => !v.trim()).map(([k]) => k);
  if (missing.length) stop(`The testflight environment has no ${missing.join(', ')}.`);
  try { crypto.createPrivateKey(key); } catch { stop('ASC_KEY is not a whole key: paste all of the .p8 file, with its BEGIN and END lines.'); }
  // The filter also finds longer ids that begin the same way.
  const known = await apple(`/v1/bundleIds?filter[identifier]=${BUNDLE}&limit=200`);
  const register = async (identifier, name) => {
    const there = known.find(b => b.attributes.identifier === identifier);
    if (there) return there;
    const made = await apple('/v1/bundleIds', { type: 'bundleIds', attributes: { identifier, name, platform: 'UNIVERSAL' } });
    console.log(`Registered ${identifier}.`);
    return made;
  };
  const id = await register(BUNDLE, 'Chromesthesia');
  await register(PLUG_IN, 'Chromesthesia plug-in');
  const has = await apple(`/v1/bundleIds/${id.id}/bundleIdCapabilities`);
  if (!has.some(c => c.attributes.capabilityType === 'ICLOUD')) {
    await apple('/v1/bundleIdCapabilities', {
      type: 'bundleIdCapabilities',
      attributes: { capabilityType: 'ICLOUD', settings: [{ key: 'ICLOUD_VERSION', options: [{ key: 'XCODE_6' }] }] },
      relationships: { bundleId: { data: { type: 'bundleIds', id: id.id } } },
    });
    console.log('Turned on iCloud for it.');
  }
  // An app may have a page and still take no Mac build: each system is ticked on it.
  const app = await theApp();
  for (const [system, name] of [['IOS', 'iOS'], ['MAC_OS', 'macOS']]) {
    if (!(await apple(`/v1/apps/${app.id}/appStoreVersions?filter[platform]=${system}&limit=1`)).length) {
      stop(`The app's page has no ${name} version. Open https://appstoreconnect.apple.com/apps, choose Chromesthesia, press Add Platform on the left and choose ${name}. Then run this again.`);
    }
  }
  const team = id.attributes.seedId;
  if (!/^[A-Z0-9]{10}$/.test(team ?? '')) stop('Apple gave no team id.');
  console.log(`::add-mask::${team}`);
  fs.appendFileSync(process.env.GITHUB_OUTPUT, `team=${team}\n`);
  console.log('Apple is ready for a build.');
}

export const exportOptions = team => `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
	<key>method</key>
	<string>app-store-connect</string>
	<key>destination</key>
	<string>upload</string>
	<key>signingStyle</key>
	<string>automatic</string>
	<key>teamID</key>
	<string>${team}</string>
	<key>manageAppVersionAndBuildNumber</key>
	<false/>
	<key>uploadSymbols</key>
	<true/>
</dict>
</plist>
`;

function send(out, team) {
  const options = path.join(out, 'export.plist');
  fs.writeFileSync(options, exportOptions(team));
  const folder = fs.mkdtempSync(path.join(process.env.RUNNER_TEMP, 'key-')); // only this user can open it
  const file = path.join(folder, `AuthKey_${keyId}.p8`);
  let run;
  try {
    fs.writeFileSync(file, key.trim() + '\n', { mode: 0o600 });
    const { ASC_KEY, ...env } = process.env;
    run = spawnSync('xcodebuild', ['-exportArchive', '-archivePath', path.join(out, 'Chromesthesia.xcarchive'),
      '-exportPath', path.join(out, 'export'), '-exportOptionsPlist', options, '-allowProvisioningUpdates',
      '-authenticationKeyPath', file, '-authenticationKeyID', keyId, '-authenticationKeyIssuerID', issuer],
    { encoding: 'utf8', env, maxBuffer: 1 << 28 });
  } finally {
    fs.rmSync(folder, { recursive: true, force: true });
  }
  if (run.status === 0) return console.log('Signed, and sent to Apple.');
  const said = `${run.stdout ?? ''}\n${run.stderr ?? ''}\n${run.error?.message ?? ''}`.split('\n').filter(l => /error|denied|invalid|must|permission|agreement/i.test(l));
  console.log(clean([...new Set(said)].slice(0, 40).join('\n'), team));
  stop('Xcode could not sign or send it; its reasons are above.');
}

const NAMES = { IOS: 'the iPhone and iPad app', MAC_OS: 'the Mac app' };

async function wait(build, system) {
  const name = NAMES[system] ?? stop('IOS or MAC_OS?');
  const app = await theApp();
  for (let i = 0; i < 60; i++) {
    const [found] = await apple(`/v1/builds?filter[app]=${app.id}&filter[version]=${build}&filter[preReleaseVersion.platform]=${system}`);
    const state = found?.attributes.processingState;
    if (state === 'INVALID' || state === 'FAILED') stop(`Apple turned build ${build} of ${name} down (${state}); the reason is in the mail Apple sent the owner.`);
    if (state === 'VALID') {
      const groups = await apple(`/v1/apps/${app.id}/betaGroups?limit=50`);
      if (!groups.some(g => g.attributes.isInternalGroup && g.attributes.hasAccessToAllBuilds)) {
        await apple('/v1/betaGroups', {
          type: 'betaGroups',
          attributes: { name: 'Us', isInternalGroup: true, hasAccessToAllBuilds: true },
          relationships: { app: { data: { type: 'apps', id: app.id } } },
        });
        console.log('Made the group "Us", which gets every build.');
      }
      return console.log(`Build ${build} of ${name} is in TestFlight.`);
    }
    await new Promise(done => setTimeout(done, PAUSE));
  }
  // Apple mails the owner when it is done, so this is no failure of the upload; still say so.
  stop(`Build ${build} of ${name} was sent, but Apple was still processing it after half an hour.`);
}

/** Does the asked-for verb, and lets nothing out but our own words when it fails. */
export async function start(verbs) {
  const [verb, ...rest] = process.argv.slice(2);
  try {
    await (Object.hasOwn(verbs, verb ?? '') ? verbs[verb] : () => stop(`One of: ${Object.keys(verbs).join(', ')}.`))(...rest);
  } catch (error) {
    // A stack or a fetch error could hold anything; show our own words only.
    console.log(`::error::${error instanceof Stop ? error.message : `Something else went wrong (${error.name}, ${error.cause?.code ?? error.code ?? 'no code'}).`}`);
    process.exit(1);
  }
}

if (process.argv[1]?.endsWith('app-store.mjs')) await start({ guard, prepare, send, wait });
