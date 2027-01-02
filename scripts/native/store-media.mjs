// Puts the App Store page's video and pictures on it, used by .github/workflows/store-media.yml (PLAN 41).
// What goes where is in store-media.json; the order there is the order on the page.
//   fetch <folder>   takes the files from their commit or artifact, each only if it is the very file that was approved
//   look             says what is on the draft page now, and changes nothing
//   put <folder>     uploads what is missing, and places it on the draft page
// It adds to a version that is still being prepared and does nothing else: it has no call that submits,
// removes or replaces, and it stops before it changes anything when the page holds something it did not put there.
// The log is public: Apple's upload addresses are never printed, nor what an upload answers.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { apple, start, stop, theApp } from './app-store.mjs';

const { version: VERSION, commit: COMMIT, media: SETS } = JSON.parse(fs.readFileSync(process.env.STORE_MEDIA ?? path.join(import.meta.dirname, 'store-media.json'), 'utf8'));
// A set is either files in `commit`, which never was on main, each with its own hash, or files in one of this repository's artifacts, whose
// hash holds them all. `place` is Apple's name for a screen, or for a group of places when it has no screen.
const MEDIA = SETS.flatMap(({ files, ...set }) => (Array.isArray(files) ? files.map(file => ({ ...set, file, sha256: undefined })) : Object.entries(files).map(([file, sha256]) => ({ ...set, file, sha256 }))));
const GITHUB = process.env.GITHUB_API_URL ?? 'https://api.github.com';
const PAUSE = Number(process.env.ASC_PAUSE ?? 30_000);
const NAMES = { IOS: 'iPhone and iPad', MAC_OS: 'Mac' };
const KINDS = {
  video: { placement: 'APP_PREVIEW', type: 'appAssetLibraryVideos', list: 'videos', specs: 'videoSpecs' },
  image: { placement: 'APP_SCREENSHOT', type: 'appAssetLibraryImages', list: 'images', specs: 'imageSpecs' },
};
const kindOf = m => (/\.(mp4|mov|m4v)$/i.test(m.file) ? 'video' : 'image');
const sha = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
const name = m => m.file;
/** The name it has in the library at Apple: the same file is never uploaded twice. */
const reference = m => `${name(m)} ${m.sha256.slice(0, 12)}`;
const pause = () => new Promise(done => setTimeout(done, PAUSE));

function read(folder, m) {
  const bytes = fs.readFileSync(path.join(folder, name(m)));
  if (!m.artifact && sha(bytes) !== m.sha256) stop(`${name(m)} is not the file that was approved.`);
  m.sha256 = sha(bytes);
  return bytes;
}

async function fetchAll(folder) {
  fs.mkdirSync(folder, { recursive: true });
  const take = async (route, accept, what) => {
    const answer = await fetch(`${GITHUB}/repos/${process.env.GITHUB_REPOSITORY}/${route}`, { headers: { authorization: `Bearer ${process.env.GITHUB_TOKEN}`, accept } });
    if (!answer.ok) stop(`GitHub does not have ${what} (${answer.status}).`);
    return Buffer.from(await answer.arrayBuffer());
  };
  for (const set of SETS.filter(o => o.artifact)) {
    const zip = await take(`actions/artifacts/${set.artifact}/zip`, 'application/vnd.github+json', `artifact ${set.artifact}`);
    if (sha(zip) !== set.sha256) stop(`Artifact ${set.artifact} is not the one that was approved.`);
    const at = path.join(folder, `${set.artifact}.zip`);
    fs.writeFileSync(at, zip);
    if (spawnSync('unzip', ['-qoj', at, ...set.files, '-d', folder]).status !== 0) stop(`Artifact ${set.artifact} lacks one of ${set.files.join(', ')}.`);
  }
  for (const m of MEDIA) {
    if (!m.artifact) fs.writeFileSync(path.join(folder, name(m)), await take(`contents/store-media/${m.file}?ref=${encodeURIComponent(COMMIT)}`, 'application/vnd.github.raw+json', `${m.file} on ${COMMIT}`));
    read(folder, m);
    console.log(`${name(m)} is the approved file.`);
  }
}

/** The English page of the version that is being prepared, for one system. */
async function page(app, system) {
  const [version] = await apple(`/v1/apps/${app.id}/appStoreVersions?filter[platform]=${system}&filter[versionString]=${VERSION}`);
  const state = version?.attributes.appVersionState ?? 'missing';
  if (state !== 'PREPARE_FOR_SUBMISSION') stop(`Version ${VERSION} for ${NAMES[system]} is not a draft at Apple (${state}), so nothing was changed.`);
  const texts = await apple(`/v1/appStoreVersions/${version.id}/appStoreVersionLocalizations?limit=50`);
  return texts.find(t => t.attributes.locale === 'en-US') ?? stop(`Version ${VERSION} for ${NAMES[system]} has no page in English (U.S.).`);
}

/** What stands on the page, in its order: [{ id, type, group, state, name, asset }]. */
async function standing(text) {
  const { data, included = [], links } = await apple(`/v1/appStoreVersionLocalizations/${text.id}/placements?limit=200&include=image,video&sort=placementGroupPosition`, undefined, { whole: true });
  if (links?.next) stop('The page holds more than this job can see at once, so nothing was changed.');
  return data.map(p => {
    const asset = p.relationships?.video?.data ?? p.relationships?.image?.data;
    const about = included.find(i => i.id === asset?.id && i.type === asset?.type)?.attributes;
    return { id: p.id, type: p.attributes.placementType, group: p.attributes.placementGroup, state: p.attributes.state, asset: asset?.id, name: about?.referenceName ?? about?.fileName ?? 'something without a name' };
  });
}

const systems = () => [...new Set(MEDIA.map(m => m.system))];
const same = (m, p) => p.type === KINDS[kindOf(m)].placement && p.group === m.group;

async function look() {
  const app = await theApp();
  for (const system of systems()) {
    const on = await standing(await page(app, system));
    console.log(`${NAMES[system]}, version ${VERSION}, a draft with ${on.length} pictures and videos.`);
    for (const p of on) console.log(`  ${p.type} ${p.group}: ${p.name} (${p.state})`);
  }
}

/** Apple's own list of places and sizes: finds each file's group of places; does it take the file, and is there room? */
async function fits() {
  const [{ attributes: ref }] = await apple('/v1/appAssetLibraryRefData?filter[features]=APP_STORE_VERSIONS');
  const taken = new Map();
  for (const m of MEDIA) {
    const kind = KINDS[kindOf(m)];
    const places = ref.placementTypes.find(t => t.placementTypeId === kind.placement)?.specMappings ?? [];
    const screen = id => ref.placementProfileGroups.find(g => g.placementProfileGroupId === id)?.displayClassId;
    const found = places.filter(s => s.placementGroupId === m.place || screen(s.placementGroupId) === m.place);
    if (found.length !== 1) stop(`Apple has ${found.length} places called ${m.place} for ${name(m)}. It has: ${places.map(s => `${s.placementGroupId} (${screen(s.placementGroupId)})`).join(', ')}.`);
    const [{ placementGroupId, specs: ids }] = found;
    m.group = placementGroupId;
    const within = ({ dimensions: d }) => m.width >= d.minWidth && m.width <= d.maxWidth && m.height >= d.minHeight && m.height <= d.maxHeight;
    const fitting = ref[kind.specs].filter(s => ids.includes(s.specId) && within(s)).map(s => s.specId);
    if (!fitting.length) stop(`${m.group} takes no ${m.width} x ${m.height}, the size of ${name(m)}.`);
    taken.set(m, fitting);
    const most = ref.features.find(f => f.featureId === 'APP_STORE_VERSIONS')?.placementPolicies.find(p => p.placementType === kind.placement)?.groupLimits.find(g => g.groupIds.includes(m.group))?.maxCount ?? 0;
    const count = MEDIA.filter(o => o.place === m.place && kindOf(o) === kindOf(m)).length;
    if (count > most) stop(`${m.group} takes ${most} of this kind, and the list has ${count}.`);
  }
  return taken;
}

async function upload(library, m, bytes) {
  const kind = KINDS[kindOf(m)];
  const made = await apple(`/v1/${kind.type}`, {
    type: kind.type,
    attributes: { fileName: name(m), fileSize: bytes.length, category: 'APP_SCREENSHOTS_AND_PREVIEWS', referenceName: reference(m) },
    relationships: { assetLibrary: { data: { type: 'appAssetLibraries', id: library.id } } },
  });
  const parts = made.attributes.uploadOperations ?? [];
  if (parts.reduce((sum, p) => sum + p.length, 0) !== bytes.length) stop(`Apple asked for other parts than ${name(m)} has.`);
  for (const [i, part] of parts.entries()) {
    let answer;
    for (let go = 0; go < 4 && !answer?.ok; go++) {
      if (go) await pause();
      answer = await fetch(part.url, {
        method: part.method,
        headers: Object.fromEntries((part.requestHeaders ?? []).map(h => [h.name, h.value])),
        body: bytes.subarray(part.offset, part.offset + part.length),
      }).catch(() => undefined);
    }
    if (!answer?.ok) stop(`Part ${i + 1} of ${parts.length} of ${name(m)} did not arrive (${answer?.status ?? 'no answer'}).`);
  }
  await apple(`/v1/${kind.type}/${made.id}`, { type: kind.type, id: made.id, attributes: { uploaded: true } }, { method: 'PATCH' });
  console.log(`Uploaded ${name(m)} in ${parts.length} parts.`);
  return made;
}

async function processed(m, id, fitting) {
  const kind = KINDS[kindOf(m)];
  for (let i = 0; i < 100; i++) {
    const { state, specId, stateDetails } = (await apple(`/v1/${kind.type}/${id}`)).attributes;
    if (state === 'FAILED') stop(`Apple turned ${name(m)} down: ${(stateDetails ?? []).map(d => d.code).join(', ') || 'no reason given'}.`);
    if (state === 'PREPARE_FOR_SUBMISSION' || state === 'COMPLETE') {
      if (!fitting.includes(specId)) stop(`Apple took ${name(m)} for another size than its place needs.`);
      return console.log(`Apple accepted ${name(m)}.`);
    }
    await pause();
  }
  stop(`${name(m)} was uploaded, and Apple was still working on it. Run this again later: it is not uploaded twice.`);
}

async function put(folder) {
  const files = new Map(MEDIA.map(m => [m, read(folder, m)]));
  const app = await theApp();
  const fitting = await fits();
  const pages = new Map();
  for (const system of systems()) {
    const text = await page(app, system);
    const on = await standing(text);
    // Something of someone else's in one of our places: a person decides about it, not this job.
    const strange = on.filter(p => MEDIA.some(m => m.system === system && same(m, p)) && !MEDIA.some(m => m.system === system && same(m, p) && reference(m) === p.name));
    if (strange.length) stop(`The ${NAMES[system]} page already holds ${strange.map(p => `${p.name} in ${p.group}`).join(', ')}. Nothing was changed.`);
    pages.set(system, { text, on });
  }
  const library = await apple(`/v1/apps/${app.id}/assetLibrary`);
  for (const m of MEDIA) {
    const { text, on } = pages.get(m.system), kind = KINDS[kindOf(m)];
    if (on.some(p => same(m, p) && p.name === reference(m))) { console.log(`${name(m)} is on the page already.`); continue; }
    const kept = (await apple(`/v1/appAssetLibraries/${library.id}/${kind.list}?filter[referenceName]=${encodeURIComponent(reference(m))}&limit=200`))
      .find(a => a.attributes.referenceName === reference(m) && ['UPLOAD_COMPLETE', 'COMPLETE', 'PREPARE_FOR_SUBMISSION'].includes(a.attributes.state));
    const asset = kept ?? await upload(library, m, files.get(m));
    await processed(m, asset.id, fitting.get(m));
    await apple('/v1/appAssetLibraryPlacements', {
      type: 'appAssetLibraryPlacements',
      attributes: { placementType: kind.placement, placementGroup: m.group },
      relationships: {
        [kindOf(m)]: { data: { type: kind.type, id: asset.id } },
        appStoreVersionLocalization: { data: { type: 'appStoreVersionLocalizations', id: text.id } },
      },
    });
  }
  // Read it back: the page is what counts, not what was sent.
  for (const [system, { text }] of pages) {
    for (const group of new Set(MEDIA.filter(m => m.system === system).map(m => m.group))) {
      for (const kind of Object.keys(KINDS)) {
        const want = MEDIA.filter(m => m.system === system && m.group === group && kindOf(m) === kind);
        const there = async () => (await standing(text)).filter(p => p.group === group && p.type === KINDS[kind].placement);
        let now = await there();
        const right = () => now.map(p => p.name).join('\n') === want.map(reference).join('\n');
        if (!right() && now.length === want.length && want.every(m => now.some(p => p.name === reference(m)))) {
          await apple('/v1/appAssetLibraryPlacementOrderingRequests', {
            type: 'appAssetLibraryPlacementOrderingRequests',
            attributes: { placementGroup: group },
            relationships: {
              orderedPlacements: { data: want.map(m => ({ type: 'appAssetLibraryPlacements', id: now.find(p => p.name === reference(m)).id })) },
              appStoreVersionLocalization: { data: { type: 'appStoreVersionLocalizations', id: text.id } },
            },
          });
          now = await there();
        }
        if (!right()) stop(`The ${NAMES[system]} page does not show what it should in ${group}. It has: ${now.map(p => p.name).join(', ') || 'nothing'}.`);
        if (want.length) console.log(`${NAMES[system]}, ${group}: ${want.map(name).join(', ')}. On the draft page, not submitted.`);
      }
    }
  }
}

await start({ fetch: fetchAll, look, put });
