// The service worker (PLAN 14h, roadmap 1.34): keeps a whole copy of the build so the app
// opens and plays with no network. precache.ts writes it to dist/sw.js with the build's file
// list in place of __BUILD__, so every deploy that changes a file changes this one too, and
// that is how a browser learns there is an update.
//
// - Online, the page itself always comes from the network, so opening the app gives the newest
//   version, never the one before. The kept copy answers when the network fails or is slow.
// - A new build is kept complete or not at all: each file must match its hash.
// - The build before stays until the next one, for tabs still running it.
// To take the service worker away again, ship a sw.js that deletes the caches and calls
// registration.unregister(); a missing sw.js would leave the old one in place.

/** @type {{ version: string, files: Record<string, string>, onDemand: string[] }} */
const BUILD = __BUILD__;
const PREFIX = 'chromesthesia-', CACHE = PREFIX + BUILD.version, PICKED = PREFIX + 'picked';
const SLOW_MS = 4000;
const ANY = { ignoreVary: true, ignoreSearch: true };

async function keep(cache, url, integrity) {
  // /assets/ names carry a hash, so the browser's own copy will do; the rest must be asked for.
  const get = mode => fetch(url, { cache: mode, integrity }).then(r => { if (!r.ok) throw new Error(`${url}: ${r.status}`); return r; });
  // The browser's copy can itself be wrong (hosting answers a missing file with the page).
  await cache.put(url, await get(url.startsWith('/assets/') ? 'default' : 'no-cache').catch(() => get('reload')));
}

self.addEventListener('install', event => event.waitUntil((async () => {
  const cache = await caches.open(CACHE);
  try {
    await Promise.all(Object.entries(BUILD.files).map(([url, integrity]) => keep(cache, url, integrity)));
  } catch (e) {
    await caches.delete(CACHE);
    throw e; // The browser tries again at its next look; the build in use stays.
  }
  await self.skipWaiting();
})()));

self.addEventListener('activate', event => event.waitUntil((async () => {
  const older = (await caches.keys()).filter(n => n.startsWith(PREFIX) && n !== CACHE && n !== PICKED);
  await Promise.all(older.slice(0, -1).map(n => caches.delete(n)));
  const picked = await caches.open(PICKED);
  for (const r of await picked.keys()) if (!BUILD.onDemand.includes(new URL(r.url).pathname)) await picked.delete(r);
  await self.clients.claim();
})()));

const kept = async path => (await caches.open(CACHE)).match(path, ANY);

// Newest first: the network's answer, or the kept copy when it fails or takes too long.
async function fresh(request, path) {
  const network = fetch(request);
  const good = network.then(r => (r.status >= 500 ? null : r), () => null);
  const slow = new Promise(done => setTimeout(done, SLOW_MS, null));
  return await Promise.race([good, slow]) ?? await kept(path) ?? network;
}

const asset = async request => await caches.match(request.url, ANY) ?? fetch(request);

// Large files (the demo videos) are kept once someone has picked them, not before.
async function picked(event, path) {
  const cache = await caches.open(PICKED);
  const have = await cache.match(path, ANY);
  if (have) return have;
  const r = await fetch(event.request);
  if (r.status === 200 && !r.headers.get('content-type')?.includes('text/html')) {
    event.waitUntil(cache.put(path, r.clone()).catch(() => { /* no room: play it, don't keep it */ }));
  }
  return r;
}

self.addEventListener('fetch', event => {
  const { request } = event, { origin, pathname: path } = new URL(request.url);
  // A part of a file (a <video> seeking) can't be answered from a whole one.
  if (request.method !== 'GET' || origin !== self.location.origin || path.startsWith('/__/') || request.headers.has('range')) return;
  // Hosting answers any address that isn't a file with the app.
  if (request.mode === 'navigate') event.respondWith(fresh(request, path in BUILD.files ? path : '/'));
  else if (BUILD.onDemand.includes(path)) event.respondWith(picked(event, path));
  else if (path.startsWith('/assets/')) event.respondWith(asset(request));
  else if (path in BUILD.files) event.respondWith(fresh(request, path));
});
