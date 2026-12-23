// In-app check for PLAN 14h (roadmap 1.34): the app installs, opens and plays with no network,
// and a new deploy reaches people who already have it. Serves copies of a built dist/ the way
// hosting does (a missing file answers with the page) and "deploys" by changing the copy.
// On a 1440 px desktop and a 390 px phone:
//   install - Chrome finds nothing against installing; every icon is the size it says; the
//             guide shows how, on Chrome and on an iPhone, and the button uses Chrome's offer
//   others  - requests to other sites on a first visit; Geist comes from the app
//   offline - with the server gone: the app opens, its lettering too, a tap gives sound, every
//             file of the build answers with its own bytes, the privacy page opens
// Then, once (desktop):
//   update  - after a deploy, opening the app gives the new build the first time
//   half    - a deploy whose files don't all match yet is not kept, and the old copy still opens
//   slow    - with a server that doesn't answer, the app opens from its copy
//   open tab- a tab left open since before the deploy keeps its own files, offers the update
//             only while nothing plays, and Update gives the new build
//   video   - a demo video is kept once picked, not before, and dropped when a build drops it
//   live    - confirm-live.mjs, the deploy's own test, passes on this build
// The same script runs on a build of main for the "before" numbers.
//   node scripts/offline-check.mjs [distDir] [--shots dir]        (about 40 s)
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const esbuild = require('esbuild');
import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const args = process.argv.slice(2);
const shotsAt = args.indexOf('--shots'), shots = shotsAt >= 0 ? args[shotsAt + 1] : null;
const dist = path.resolve(args.find((a, i) => !a.startsWith('--') && args[i - 1] !== '--shots') || 'dist');
const fails = [], ok = (pass, what) => { if (!pass) fails.push(what); return pass; };
const say = (what, text) => console.log(`${what.padEnd(16)} ${text}`);

// --- The builds: this one with a small stand-in for a demo video, and a later one whose app
// script has another name and marks the page. src/pwa/precache.ts writes each one's sw.js.
process.chdir(root);
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'offline-check-'));
const hasWorker = fs.existsSync(path.join(dist, 'sw.js'));
let writeServiceWorker = () => {};
if (hasWorker) {
  const out = path.join(tmp, 'precache.mjs');
  esbuild.buildSync({ entryPoints: ['src/pwa/precache.ts'], bundle: true, platform: 'node', format: 'esm', outfile: out });
  ({ writeServiceWorker } = await import(out));
}
const CLIP = '/assets/check-clip.mp4', clipBytes = Buffer.alloc(200_000, 7);
const A = path.join(tmp, 'a'), B = path.join(tmp, 'b');
fs.cpSync(dist, A, { recursive: true }); fs.cpSync(dist, B, { recursive: true });
fs.writeFileSync(path.join(A, CLIP), clipBytes);
const entry = fs.readFileSync(path.join(dist, 'index.html'), 'utf8').match(/\/assets\/(index-[\w-]+\.js)/)[1], entryB = 'index-NEXTBILD.js';
for (const f of fs.readdirSync(B, { recursive: true }).map(f => path.join(B, f)).filter(f => /\.(js|html)$/.test(f))) fs.writeFileSync(f, fs.readFileSync(f, 'utf8').replaceAll(entry, entryB));
fs.renameSync(path.join(B, 'assets', entry), path.join(B, 'assets', entryB));
fs.appendFileSync(path.join(B, 'assets', entryB), '\n;window.__next = true;');
writeServiceWorker(A); writeServiceWorker(B);

// --- Hosting, one per part of the check: which build it serves, and how it misbehaves.
const types = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webmanifest': 'application/manifest+json', '.woff2': 'font/woff2', '.mp4': 'video/mp4' };
async function host(dir) {
  const h = { dir, down: false, stuck: false, stale: {}, hits: [] };
  const srv = http.createServer((q, s) => {
    const p = decodeURIComponent(q.url.split('?')[0]);
    if (h.down) return q.socket.destroy();
    if (h.stuck) return;
    h.hits.push(p);
    let f = path.join(h.stale[p] ?? h.dir, p);
    if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) f = path.join(h.stale['/'] ?? h.dir, 'index.html');
    s.writeHead(200, { 'content-type': types[path.extname(f)] || 'application/octet-stream', 'cache-control': p.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache' });
    fs.createReadStream(f).pipe(s);
  });
  await new Promise(done => srv.listen(0, done));
  h.url = `http://localhost:${srv.address().port}/`;
  h.close = () => { srv.closeAllConnections(); srv.close(); };
  return h;
}

// Page hook: the loudest sample that reaches the speakers.
const hook = () => {
  window.__peak = 0;
  const conn = AudioNode.prototype.connect, taps = new WeakMap();
  AudioNode.prototype.connect = function (dst, ...rest) {
    if (dst instanceof AudioDestinationNode && dst.context instanceof AudioContext) {
      let t = taps.get(dst.context);
      if (!t) {
        t = dst.context.createScriptProcessor(1024, 2, 2);
        t.onaudioprocess = e => { for (const x of e.inputBuffer.getChannelData(0)) window.__peak = Math.max(window.__peak, Math.abs(x)); };
        taps.set(dst.context, t); conn.call(t, dst);
      }
      conn.call(this, t);
    }
    return conn.call(this, dst, ...rest);
  };
};
const sound = async pg => { await pg.evaluate(() => { window.__peak = 0; }); await pg.waitForTimeout(2000); return pg.evaluate(() => window.__peak); };
const open = async (ctx, url) => {
  const pg = await ctx.newPage(); pg.errs = [];
  pg.on('pageerror', e => pg.errs.push(e.message));
  const t0 = Date.now();
  try { await pg.goto(url, { waitUntil: 'commit', timeout: 15_000 }); await pg.waitForSelector('footer', { timeout: 15_000 }); pg.opened = true; } catch { pg.opened = false; }
  pg.ms = Date.now() - t0;
  return pg;
};
// The copy is complete once the worker has taken the page over.
const settled = pg => pg.waitForFunction(() => navigator.serviceWorker.controller?.state === 'activated', null, { timeout: hasWorker ? 20_000 : 4000 }).then(() => true, () => false);
const isNext = pg => pg.evaluate(() => window.__next === true).catch(() => false);
const copies = pg => pg.evaluate(async () => (await caches.keys()).filter(n => !n.endsWith('-picked')));
const press = (pg, sel) => pg.evaluate(sel => { const e = document.querySelector(sel); e?.click(); return !!e; }, sel);
const guide = pg => press(pg, 'footer button[aria-expanded]').then(() => pg.waitForTimeout(600));

const b = await chromium.launch();
const screens = { desktop: { viewport: { width: 1440, height: 900 } }, phone: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } };
const visitor = async (o = screens.desktop) => { const ctx = await b.newContext({ ...o, deviceScaleFactor: shots ? 2 : 1 }); await ctx.addInitScript(hook); return ctx; };

const jobs = Object.entries(screens).map(([name, o]) => async () => {
  const h = await host(A), ctx = await visitor(o), others = new Set();
  const f = (pass, what) => ok(pass, `${name}: ${what}`);
  ctx.on('request', r => { if (!r.url().startsWith(h.url) && /^http/.test(r.url())) others.add(new URL(r.url()).host); });
  const pg = await open(ctx, h.url), cdp = await ctx.newCDPSession(pg);
  const has = await settled(pg);
  // Chrome never installs from a private window, which is what a test's context is.
  const against = (await cdp.send('Page.getInstallabilityErrors')).installabilityErrors.map(e => e.errorId).filter(e => e !== 'in-incognito');
  const manifest = await cdp.send('Page.getAppManifest'), icons = manifest.data ? JSON.parse(manifest.data).icons : [];
  const sizes = await pg.evaluate(async icons => Promise.all(icons.map(async i => { const im = new Image(); im.src = i.src; await im.decode(); return `${im.naturalWidth}x${im.naturalHeight}` === i.sizes; })), icons);
  f(manifest.data && !manifest.errors.length && !against.length, `can't be installed: ${JSON.stringify({ manifest: !!manifest.data, errors: manifest.errors, against })}`);
  f(sizes.length >= 3 && sizes.every(Boolean) && icons.some(i => i.purpose === 'maskable'), `icons: ${JSON.stringify(sizes)}`);
  const letters = await pg.evaluate(async () => { await document.fonts.ready; return [...document.fonts].filter(x => x.status === 'loaded').map(x => x.family.replaceAll('"', '')); });
  f(!others.size && letters.includes('Geist'), `other sites asked: ${[...others]}; lettering loaded: ${letters}`);
  say(`${name} install`, `${manifest.data ? 'manifest' : 'no manifest'}, against it: ${against.join(', ') || 'nothing'}; other sites asked: ${[...others].join(', ') || 'none'}`);

  h.down = true;
  const off = await open(ctx, h.url + '#some-patch');
  let peak = 0, same = 0, total = 0;
  if (off.opened) {
    await off.waitForTimeout(500);
    await press(off, '[data-testid="tap-to-play"]'); for (let i = 0; i < 5 && peak <= 0.01; i++) peak = await sound(off); // a busy machine starts late
    const want = Object.fromEntries(fs.readdirSync(A, { recursive: true }).map(x => x.split(path.sep).join('/')).filter(x => fs.statSync(path.join(A, x)).isFile() && !/^(sw\.js|index\.html|share-.*)$|\.mp4$/.test(x))
      .map(x => [`/${x}`, createHash('sha256').update(fs.readFileSync(path.join(A, x))).digest('hex')]));
    total = Object.keys(want).length;
    same = await off.evaluate(async want => (await Promise.all(Object.entries(want).map(async ([u, hash]) => { try { const d = await crypto.subtle.digest('SHA-256', await (await fetch(u)).arrayBuffer()); return [...new Uint8Array(d)].map(x => x.toString(16).padStart(2, '0')).join('') === hash; } catch { return false; } }))).filter(Boolean).length, want);
    f(await off.evaluate(() => document.fonts.check('500 16px Geist') && [...document.fonts].some(x => x.family.includes('Geist') && x.status === 'loaded')), 'no Geist offline');
    if (shots) await off.screenshot({ path: path.join(shots, `${name}-offline.png`) });
    f(!off.errs.length, `errors offline: ${off.errs}`);
  } else if (shots) await off.screenshot({ path: path.join(shots, `${name}-offline.png`) });
  const privacy = await ctx.newPage(); await privacy.goto(h.url + 'privacy.html').catch(() => {});
  const priv = await privacy.evaluate(() => document.querySelector('h1')?.textContent).catch(() => null);
  f(has && off.opened && peak > 0.01 && same === total && priv === 'Privacy', `offline: opens ${off.opened}, peak ${peak.toFixed(3)}, ${same} of ${total} files, privacy page ${priv}`);
  say(`${name} offline`, off.opened ? `opens in ${off.ms} ms, plays (peak ${peak.toFixed(3)}), ${same} of ${total} files the same` : 'does not open');
  await ctx.close(); h.down = false;

  // The guide says how: Chrome's offer behind a button, or an iPhone's own steps.
  for (const [who, extra] of Object.entries({ chrome: {}, iphone: { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1' } })) {
    if (who === 'iphone' && name !== 'phone') continue;
    const c = await visitor({ ...o, ...extra }), p = await open(c, h.url);
    if (who === 'chrome') await p.evaluate(() => { const e = new Event('beforeinstallprompt', { cancelable: true }); e.prompt = async () => { window.__asked = true; return { outcome: 'accepted' }; }; dispatchEvent(e); window.__quiet = e.defaultPrevented; });
    await guide(p);
    const row = await p.evaluate(() => { const e = document.querySelector('[data-testid="install"]'), r = e?.getBoundingClientRect(), k = e?.querySelector('button')?.getBoundingClientRect(); return e && { text: e.innerText, fits: r.left >= 0 && r.right <= innerWidth && e.scrollWidth <= e.clientWidth, button: k?.height }; });
    if (shots && row) { await p.locator('[data-testid="install"]').scrollIntoViewIfNeeded(); await p.screenshot({ path: path.join(shots, `${name}-${who}-install.png`) }); }
    if (who === 'chrome') {
      await press(p, '[data-testid="install"] button'); await p.waitForTimeout(200);
      const [asked, quiet, gone] = await p.evaluate(() => [window.__asked, window.__quiet, !document.querySelector('[data-testid="install"]')]);
      f(row?.fits && row.button >= 44 && asked && quiet && gone, `install button: ${JSON.stringify({ row, asked, quiet, gone })}`);
    } else f(row?.fits && /Add to Home Screen/.test(row.text) && !row.button, `iPhone install steps: ${JSON.stringify(row)}`);
    await c.close();
  }
  h.close();
});

const part = (name, run) => jobs.push(async () => {
  const h = await host(A), ctx = await visitor();
  try { await run(h, ctx); } catch (e) { fails.push(`${name}: ${e.message.split('\n')[0]}`); }
  await ctx.close(); h.close();
});

part('update', async (h, ctx) => {
  let pg = await open(ctx, h.url); await settled(pg); await pg.close();
  h.dir = B;
  let visits = 0, next = false;
  while (!next && visits < 5) { pg = await open(ctx, h.url); visits++; next = await isNext(pg); if (!next) await pg.close(); }
  ok(next && visits === 1, `update: the new build came on visit ${next ? visits : 'none of 5'}`);
  let kept = [];
  if (hasWorker) { await pg.waitForTimeout(3500); for (let i = 0; i < 40 && (kept = await copies(pg)).length < 2; i++) await pg.waitForTimeout(250); await pg.waitForTimeout(1000); }
  const offered = await pg.evaluate(() => !!document.querySelector('[data-testid="update"]')); await pg.close();
  ok(!offered, 'update: offered to a page that already is the new build');
  h.down = true;
  pg = await open(ctx, h.url);
  ok(pg.opened && await isNext(pg), `update: offline after it, opens ${pg.opened}, the new build ${await isNext(pg)}`);
  say('update', `new build on visit ${visits}; offline after it: ${pg.opened ? (await isNext(pg) ? 'the new build' : 'the old build') : 'does not open'}; copies kept: ${kept.length}`);
});

part('half', async (h, ctx) => {
  if (!hasWorker) return say('half', 'nothing is kept');
  let pg = await open(ctx, h.url); await settled(pg);
  // The new worker is out, but the page and the new script still answer as before.
  h.dir = B; h.stale = { '/': A, [`/assets/${entryB}`]: A };
  const refused = await pg.evaluate(async () => { const r = await navigator.serviceWorker.getRegistration(); await r.update(); const w = r.installing; if (!w) return false; return new Promise(done => { w.onstatechange = () => { if (w.state === 'redundant') done(true); if (w.state === 'activated') done(false); }; }); });
  const kept = await copies(pg); await pg.close();
  h.down = true;
  pg = await open(ctx, h.url);
  const old = pg.opened && !await isNext(pg); await pg.close();
  h.down = false; h.stale = {};
  pg = await open(ctx, h.url);
  await pg.waitForTimeout(3500); for (let i = 0; i < 40 && (await copies(pg)).length < 2; i++) await pg.waitForTimeout(250);
  await pg.waitForTimeout(1000); await pg.close(); h.down = true;
  pg = await open(ctx, h.url);
  const recovered = pg.opened && await isNext(pg);
  ok(refused && kept.length === 1 && old && recovered, `half a deploy: refused ${refused}, copies ${kept.length}, old one opens ${old}, whole deploy kept after ${recovered}`);
  say('half', `refused ${refused}; old copy opens ${old}; the finished deploy is kept ${recovered}`);
});

part('slow', async (h, ctx) => {
  let pg = await open(ctx, h.url); await settled(pg); await pg.close();
  h.stuck = true;
  pg = await open(ctx, h.url);
  ok(pg.opened && pg.ms < 7000, `slow: opens ${pg.opened} after ${pg.ms} ms`);
  say('slow', pg.opened ? `opens from its copy after ${pg.ms} ms` : `does not open in ${pg.ms} ms`);
});

part('open tab', async (h, ctx) => {
  if (!hasWorker) return say('open tab', 'never told');
  await ctx.addInitScript(() => { localStorage.setItem('chromesthesia.firstRunDone', '1'); localStorage.setItem('chromesthesia.analytics', 'no'); });
  const pg = await open(ctx, h.url); await settled(pg);
  await pg.waitForTimeout(500);
  const card = () => pg.evaluate(() => { const e = document.querySelector('[data-testid="update"]'), r = e?.getBoundingClientRect(); return e && { fits: r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight, buttons: [...e.querySelectorAll('button')].map(x => x.getBoundingClientRect().height) }; });
  const early = await card();
  await pg.keyboard.press('Space'); await pg.waitForTimeout(1500);
  h.dir = B;
  // Two hours later, someone comes back to the tab.
  await pg.evaluate(() => { const now = Date.now; Date.now = () => now() + 2 * 3600_000; document.dispatchEvent(new Event('visibilitychange')); });
  for (let i = 0; i < 60 && (await copies(pg)).length < 2; i++) await pg.waitForTimeout(250);
  await pg.waitForTimeout(1500);
  const playing = await card(), peak = await sound(pg);
  const own = await pg.evaluate(async u => (await (await fetch(u, { cache: 'reload' })).text()).startsWith('<!doctype'), `/assets/${entry}`);
  await pg.keyboard.press('Space'); await pg.waitForTimeout(800);
  const stopped = await card();
  if (shots) await pg.screenshot({ path: path.join(shots, 'desktop-update.png') });
  if (shots) { await pg.setViewportSize({ width: 390, height: 844 }); await pg.waitForTimeout(500); await pg.screenshot({ path: path.join(shots, 'phone-update.png') }); }
  await pg.evaluate(() => [...document.querySelectorAll('[data-testid="update"] button')].find(x => x.textContent === 'Update')?.click());
  await pg.waitForTimeout(500); await pg.waitForSelector('footer');
  const next = await isNext(pg);
  await pg.waitForTimeout(1000);
  ok(!early && !playing && peak > 0.01 && !own && stopped?.fits && stopped.buttons.length === 2 && stopped.buttons.every(x => x >= 44) && next && !await card(),
    `open tab: ${JSON.stringify({ early, playing, peak, lostItsFiles: own, stopped, next, still: await card() })}`);
  say('open tab', `offer while playing: ${!!playing}, once stopped: ${!!stopped}; its own files still there: ${!own}; Update gives the new build: ${next}`);
});

part('video', async (h, ctx) => {
  if (!hasWorker) return say('video', 'nothing is kept');
  const pg = await open(ctx, h.url); await settled(pg);
  const before = h.hits.filter(p => p === CLIP).length;
  const get = () => pg.evaluate(async u => { try { const r = await (await fetch(u)).arrayBuffer(); return r.byteLength; } catch { return 0; } }, CLIP);
  const first = await get(); await pg.waitForTimeout(500);
  h.down = true; const offline = await get(); h.down = false;
  h.dir = B;
  await pg.evaluate(async () => { const r = await navigator.serviceWorker.getRegistration(); await r.update(); });
  for (let i = 0; i < 60 && (await copies(pg)).length < 2; i++) await pg.waitForTimeout(250);
  let left = 1;
  for (let i = 0; i < 40 && left; i++) { await pg.waitForTimeout(250); left = await pg.evaluate(async () => (await (await caches.open('chromesthesia-picked')).keys()).length); }
  ok(before === 0 && first === clipBytes.length && offline === first && left === 0, `video: ${JSON.stringify({ before, first, offline, left })}`);
  say('video', `asked for before it is picked: ${before} times; offline after: ${offline} of ${clipBytes.length} bytes; left once a build drops it: ${left}`);
});

jobs.push(async () => {
  const h = await host(dist);
  const code = await new Promise(done => spawn('node', [path.join(root, 'scripts/confirm-live.mjs'), h.url, dist, '2'], { stdio: 'inherit' }).on('close', done));
  ok(code === 0 && (!hasWorker || h.hits.includes('/sw.js')), `live: confirm-live exits ${code}`);
  h.close();
});

// Nothing here is timed closely, so three can share the machine.
await Promise.all([0, 1, 2].map(async () => { for (let j; (j = jobs.shift());) await j().catch(e => fails.push(e.message.split('\n')[0])); }));

await b.close();
fs.rmSync(tmp, { recursive: true });
if (fails.length) { console.error(`FAIL (${fails.length})\n- ` + fails.join('\n- ')); process.exit(1); }
console.log('PASS');
