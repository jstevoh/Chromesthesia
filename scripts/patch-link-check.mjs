// Check for PLAN 31 (roadmap 1.33): a patch in a link.
//   format - every shipped scanner patch's formulas and a patch with everything in it come back
//            the same, the link is short, and links that are cut, damaged, too big, unfolding
//            into gigabytes, from another version or hostile are refused or cut down
//   app    - in a built dist/, on a 1440 px desktop and a 390 px phone: move every slider and
//            menu, share a link, and open it in a browser that has never seen the app. Every
//            control must read as it was sent, one tap must give sound, the address must hold
//            the patch until then and be plain after. A returning player's own sound must be
//            kept. Pasted over a playing page, it opens and plays on. Nothing is sent anywhere.
//   node scripts/patch-link-check.mjs [distDir] [--json out.json] [--shots dir]
import fs from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import path from 'node:path';
import zlib from 'node:zlib';
import { chromium, root, load, serve, screens, hook, listen, click, openAll, controls, differ, choosePatch, moveAll, still, type } from './patch-app.mjs';

const args = process.argv.slice(2);
const opt = (k) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : null; };
const shots = opt('--shots');
const dir = path.resolve(args.find((a, i) => !a.startsWith('--') && !['--json', '--shots'].includes(args[i - 1])) || 'dist');
const out = {}, fails = [];
const want = (ok, what) => { if (!ok) fails.push(what); return ok; };
const SHORT = 1900; // a chat message holds 2,000, with a few words beside the link

// ---- format
const L = load('patch/patchLink.ts'), F = load('patch/patchFormat.ts');
const linkOf = (json) => `#patch=1.${zlib.deflateRawSync(json).toString('base64url')}z`;
const t0 = Date.now();
const refused = {
  'cut short': linkOf('["x",90]').slice(0, -4), 'not letters': '#patch=1.!!z', 'not deflated': '#patch=1.aGVsbG8z', 'not a list': linkOf('{"a":1}'), 'empty': '#patch=', 'only a name': linkOf('["x"]'),
  'another version': linkOf('["x",90]').replace('=1.', '=2.'), 'unfolds into 50 MB': linkOf(`["x","${'a'.repeat(5e7)}"]`), 'a megabyte long': `#patch=1.${'A'.repeat(1e6)}z`,
};
for (const [k, h] of Object.entries(refused)) want((await L.readLink(h)).problem, `format: ${k} was not refused`);
want(/different version/.test((await L.readLink(refused['another version'])).problem), 'format: another version is not named as such');
const evil = await L.readLink(linkOf(JSON.stringify(['<img src=x onerror="window.__ran=1">', 1e9, {}, [], '__proto__', null, 1, 'x', 5, 5, 5, 5, 5, 5, ['sine'], 'fetch("https://example.com/"+document.cookie)', 'w/2', 7])));
out.format = { refused: Object.keys(refused).length, ms: Date.now() - t0, hostileKept: evil.patch };
want(evil.patch && !('formulaX' in evil.patch) && evil.patch.baseFreq === 20000 && evil.patch.scanCenterX === 1 && !('pitchMode' in evil.patch), `format: hostile link gave ${JSON.stringify(evil)}`);
const unlike = (a, b) => [...new Set([...Object.keys(a), ...Object.keys(b)])].filter(k => !isDeepStrictEqual(a[k], b[k]));
/** What the link keeps of a patch file: its numbers to 6 digits. */
const six = (v) => JSON.parse(JSON.stringify(v), (k, x) => typeof x === 'number' ? Number(x.toPrecision(6)) : x);

// The Rack's cables, an optional part of a group: a name missing from NESTED would drop them unseen.
const P = load('rack/patches.ts'), S = load('rack/sections.ts');
const cabled = { 'Krell Garden': ['rack', P.RACK_PATCHES.find(p => p.name === 'Krell Garden')?.settings.rack], 'Wandering Voltage': ['droneRack', S.RACK_DRONES.find(p => p.name === 'Wandering Voltage')?.rack], 'Random Walk': ['seqRack', S.RACK_SEQUENCES.find(p => p.name === 'Random Walk')?.rack], 'no cables': ['rack', P.RACK_PATCHES[0].settings.rack] };
for (const [n, [k, sound]] of Object.entries(cabled)) {
  want(n === 'no cables' ? !sound.cables : sound?.cables?.length === 4, `format: ${n} has not the cables this expects`);
  const back = (await L.readLink(new URL(await L.patchLink(n, { [k]: sound }, 'https://x.test/')).hash)).patch?.[k];
  want(isDeepStrictEqual(back, sound), `format: ${n} comes out of its link as ${JSON.stringify(back)}`);
}
out.format.cabled = Object.keys(cabled).length;

// The Apple app's links hold null for the settings it has none for yet: left out without a word.
const holes = await L.readLink(linkOf(JSON.stringify(['x', 90, null, ...L.ORDER.slice(2).map(() => null)])));
want(holes.skipped === 0 && holes.patch.baseFreq === 90 && holes.patch.rack === null && !('freqRange' in holes.patch), `format: a link with holes gave ${JSON.stringify(holes)}`);

// A link sent on the day this shipped, moved controls and all, must open the same for ever. If
// this fails, ORDER or NESTED changed somewhere other than at its end: put it back.
const old = JSON.parse(fs.readFileSync(path.join(root, 'scripts/fixtures/patch-link-1.json'), 'utf8')), oldRead = await L.readLink(old.hash);
want(oldRead.patch && Object.keys(old.patch).every(k => isDeepStrictEqual(oldRead.patch[k], old.patch[k])), `format: the first link no longer opens the same: ${oldRead.problem ?? Object.keys(old.patch).filter(k => !isDeepStrictEqual(oldRead.patch[k], old.patch[k]))}`);

// ---- the app
const { srv, url } = await serve(dir);
const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
const errs = [], asked = [];
const context = async (o, init) => {
  const ctx = await b.newContext(o); await ctx.addInitScript(hook); if (init) await ctx.addInitScript(init);
  ctx.on('request', r => { asked.push(r.url() + (r.postData() ?? '')); });
  return ctx;
};
const open = async (ctx, at = url) => { const pg = await ctx.newPage(); pg.on('pageerror', e => errs.push(e.message)); await pg.goto(at); await pg.waitForTimeout(1500); return pg; };
const tap = async (pg) => { const hit = await pg.evaluate(() => { const e = document.querySelector('[data-testid="tap-to-play"]'); e?.click(); return !!e; }); await pg.waitForTimeout(800); return hit; };
const text = (pg, id) => pg.evaluate((id) => document.querySelector(`[data-testid="${id}"]`)?.innerText.replace(/\s+/g, ' ') ?? '', id);
const stored = (pg, k) => pg.evaluate((k) => JSON.parse(localStorage.getItem(`chromesthesia.${k}`) ?? 'null'), k);
// The clipboard on a desktop, the share sheet on a phone, and neither in the last test.
const catchLink = () => {
  Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (t) => { window.__link = t; } } });
  navigator.share = async (d) => { window.__link = d.url; window.__shared = d.title; };
};
const shot = async (pg, n) => { if (shots) await pg.screenshot({ path: path.join(shots, `${n}.jpg`), type: 'jpeg', quality: 80 }); };

await Promise.all(Object.entries(screens).map(async ([name, screen]) => {
  const o = shots ? { ...screen, deviceScaleFactor: 2 } : screen, r = out[name] = {};
  const mine = await context(o, catchLink), pg = await open(mine);
  await tap(pg); await openAll(pg);
  await choosePatch(pg, name === 'phone' ? 'Slow Voltage' : 'Bioluminescence'); await pg.waitForTimeout(300);
  await click(pg, 'Toggle Drone'); await click(pg, 'Toggle Sequencer'); await moveAll(pg); await still(pg);
  await type(pg, 'your-patches', 'Night Drive'); await pg.waitForTimeout(100);
  await click(pg, 'Share a link'); await pg.waitForTimeout(500);
  const sent = await controls(pg), link = await pg.evaluate(() => window.__link), now = (await pg.waitForTimeout(1200), await stored(pg, 'patch'));
  r.linkLetters = link?.length;
  if (!want(link?.startsWith(`${url}#patch=1.`), `${name}: no link: ${link}`)) return;
  want(link.length < SHORT, `${name}: the link is ${link.length} letters`);
  if (name === 'phone') want(await pg.evaluate(() => window.__shared) === 'Night Drive · Chromesthesia', 'phone: the share sheet was not used');
  const read = await L.readLink(new URL(link).hash);
  const lost = unlike(read.patch, six(now.data)); want(!lost.length, `${name}: the link holds something else than the app: ${lost}`);
  want(read.skipped === 0 && read.name === 'Night Drive', `${name}: the link lost ${read.skipped} settings`);
  await mine.close();

  // Someone who has never seen the app.
  const theirs = await context(o), first = await open(theirs, link);
  r.note = await text(first, 'link-note'); want(r.note.includes('“Night Drive”, from a link.'), `${name}: note "${r.note}"`);
  await shot(first, `${name}-first`);
  want(await first.evaluate(() => location.hash.startsWith('#patch=')), `${name}: the address lost the patch before it was played`);
  want(!await stored(first, 'patches'), `${name}: a first visit kept a sound nobody made`);
  want(await tap(first), `${name}: nothing to tap`);
  r.soundDb = await listen(first); want(r.soundDb > -50, `${name}: ${r.soundDb.toFixed(1)} dB after one tap`);
  want(await first.evaluate(() => location.hash === ''), `${name}: the address still holds the patch`);
  want(!await text(first, 'link-note'), `${name}: the note is still there while it plays`);
  await openAll(first);
  const got = await controls(first), off = differ(sent, got); r.controls = sent.length; r.asSent = sent.length - off.length;
  want(!off.length && got.length === sent.length, `${name}: ${off.length} of ${sent.length} differ: ${off.slice(0, 5).join('; ')}`);
  await theirs.close();

  // Someone with a sound of their own.
  const back = await context(o, () => { localStorage.setItem('chromesthesia.firstRunDone', '1'); localStorage.setItem('chromesthesia.consent', 'no'); }), own = await open(back);
  await click(own, 'Optical Settings'); await own.waitForTimeout(600); await choosePatch(own, 'First Light'); await own.waitForTimeout(1300);
  const had = (await stored(own, 'patch')).data; await own.close();
  const again = await open(back, link); await again.waitForTimeout(1200);
  r.kept = await text(again, 'link-note'); await shot(again, `${name}-again`);
  const list = await stored(again, 'patches');
  want(list?.length === 1 && !unlike(list[0].data, had).length && r.kept.includes(`“${list[0].name}”`), `${name}: their own sound was not kept: ${r.kept} ${list?.[0] ? unlike(list[0].data, had) : 'nothing saved'}`);
  const onTop = await again.evaluate(() => { const c = document.querySelector('[aria-label="Close this note"]'), q = c.getBoundingClientRect(); return c.contains(document.elementFromPoint(q.x + q.width / 2, q.y + q.height / 2)); });
  want(onTop, `${name}: the note can't be closed, something covers it`);
  want(await again.evaluate(() => location.hash === ''), `${name}: a reload would open the link again`);
  want(await tap(again), `${name}: a returning player has nothing to tap`);
  // The same link pasted over the page while it plays, after another patch was chosen.
  await click(again, 'Optical Settings'); await again.waitForTimeout(600); await choosePatch(again, 'First Light'); await again.waitForTimeout(300);
  await again.evaluate((h) => { location.hash = h; }, new URL(link).hash); await again.waitForTimeout(1500);
  r.pastedDb = await listen(again); want(r.pastedDb > -50, `${name}: ${r.pastedDb.toFixed(1)} dB with a link pasted while playing`);
  want((await stored(again, 'patch')).data.patchName === read.patch.patchName, `${name}: a pasted link did not open`);
  // One that is cut short changes nothing and says so.
  await again.evaluate((h) => { location.hash = h; }, new URL(link).hash.slice(0, 300)); await again.waitForTimeout(500);
  r.cut = await text(again, 'link-note'); want(/cut short/.test(r.cut), `${name}: cut link: "${r.cut}"`);
  want((await stored(again, 'patch')).data.patchName === read.patch.patchName, `${name}: a cut link changed the sound`);
  await back.close();
}));

// Neither clipboard nor share sheet: the link is shown to copy by hand.
const none = await context(screens.desktop, () => Object.defineProperty(navigator, 'clipboard', { value: { writeText: async () => { throw new DOMException('no', 'NotAllowedError'); } } }));
const pg = await open(none); await tap(pg); await click(pg, 'Optical Settings'); await pg.waitForTimeout(600); await click(pg, 'Share a link'); await pg.waitForTimeout(400);
out.byHand = await pg.evaluate(() => document.querySelector('[aria-label="Link to this patch"]')?.value.length ?? 0); want(out.byHand > 200, 'no link to copy by hand');
await b.close(); srv.close();
const leaked = asked.filter(u => /patch=|Night(%20|\+| )Drive/.test(u)); out.requests = asked.length;
want(!leaked.length, `the patch was sent out: ${leaked[0]?.slice(0, 200)}`);
want(!errs.length, `page errors: ${[...new Set(errs)].slice(0, 3).join(' | ')}`);
if (opt('--json')) fs.writeFileSync(opt('--json'), JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, (k, v) => typeof v === 'number' ? Math.round(v * 10) / 10 : v, 1));
if (fails.length) { console.error('FAIL\n' + fails.join('\n')); process.exit(1); }
console.log('PASS');
