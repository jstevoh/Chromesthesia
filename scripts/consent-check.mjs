// In-app check for roadmap 1.39: nothing is counted without a yes. Serves a built dist/ to
// headless Chromium with Google's hosts answered by stand-ins, so no visit is really counted,
// and records every request to them and every event the app hands over.
//   ask  - a first visit starts with one tap and no question; it comes once the hints are
//          closed, uncut, clear of the header, footer and legend, 44 px buttons, both alike
//   no   - nothing is asked for before or after a no, and the next visit does not ask
//   yes  - counting starts at the yes, ad use refused, the address without its query or
//          hash; "Stop counting" on the privacy page stops the open app, deletes the cookie,
//          and the next visit asks Google for nothing; "Allow counting" starts it again
//   gpc  - a browser that sends Global Privacy Control is not asked
//   blocked - with storage refused, no question and no counting
//   page - the privacy page is linked from the app, fits, says who makes the app and
//          how to reach them, and holds no other address; it covers the Apple app too
//   support - the page the App Store links to: the same address, on a phone and a desktop
// The same script runs on a build of main for the "before" numbers.
//   node scripts/consent-check.mjs [distDir] [--shots dir]        (about 30 s)
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const shotsAt = args.indexOf('--shots'), shots = shotsAt >= 0 ? args[shotsAt + 1] : null;
const dir = path.resolve(args.find((a, i) => !a.startsWith('--') && args[i - 1] !== '--shots') || 'dist');
const types = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.svg': 'image/svg+xml', '.png': 'image/png' };
const srv = http.createServer((q, s) => {
  let p = path.join(dir, decodeURIComponent(q.url.split('?')[0]));
  if (!fs.existsSync(p) || fs.statSync(p).isDirectory()) p = path.join(dir, 'index.html'); // as hosting does
  s.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' });
  fs.createReadStream(p).pipe(s);
}).listen(0);
const url = `http://localhost:${srv.address().port}/`;
const KEY = 'chromesthesia.analytics';

const b = await chromium.launch();
const fails = [], ok = (pass, what) => { if (!pass) fails.push(what); };
const COUNTING = /googletagmanager|google-analytics|analytics\.google|firebaseinstallations|firebase\.googleapis|doubleclick/;
const GTAG = 'document.cookie = "_ga=GA1.1.123.456; path=/"; window.__gtagLoaded = true;';

async function visitor(o, init) {
  const ctx = await b.newContext({ ...o, deviceScaleFactor: shots ? 2 : 1 });
  const asked = [];
  await ctx.route(COUNTING, r => {
    const to = r.request().url(); asked.push(to);
    if (to.includes('googletagmanager')) return r.fulfill({ contentType: 'text/javascript', body: GTAG });
    const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
    if (r.request().method() === 'OPTIONS') return r.fulfill({ headers });
    if (to.includes('installations')) return r.fulfill({ headers, json: { name: 'x', fid: 'cccccccccccccccccccccc', refreshToken: 'r', authToken: { token: 't', expiresIn: '604800s' } } });
    return r.fulfill({ headers, json: { measurementId: 'G-VM9HTQRLCE', appId: '1:893760100292:web:bf7dcd683e011768aaf691' } });
  });
  if (init) await ctx.addInitScript(init);
  const pg = await ctx.newPage();
  await pg.goto(url + '?from=a-friend#patch', { waitUntil: 'load' });
  await pg.waitForSelector('footer'); await pg.waitForTimeout(1500);
  return { ctx, pg, asked };
}
const box = (pg, sel) => pg.evaluate(sel => { const e = document.querySelector(sel); if (!e) return null; const { left, right, top, bottom } = e.getBoundingClientRect(); return { left, right, top, bottom }; }, sel);
const card = pg => box(pg, '[data-testid="consent"]');
const click = (pg, sel) => pg.evaluate(sel => { const e = document.querySelector(sel); e?.click(); return !!e; }, sel);
const press = (pg, text) => pg.evaluate(text => { const e = [...document.querySelectorAll('[data-testid="consent"] button')].find(x => x.textContent === text); e?.click(); return !!e; }, text);
// What the app handed to Google's script: gtag('event', name, ...) and the rest.
const layer = pg => pg.evaluate(() => (window.dataLayer ?? []).map(a => [...a].map(x => x instanceof Date ? 'date' : x)));
const events = async pg => (await layer(pg)).filter(a => a[0] === 'event').map(a => a[1]);
const playThenClose = async (pg) => {
  await click(pg, '[data-testid="tap-to-play"]'); await pg.waitForTimeout(700);
  const during = await card(pg);
  await click(pg, '[data-testid="first-hints"] button[aria-label="Close the hints"]'); await pg.waitForTimeout(700);
  return during;
};
const over = (a, c) => a && c && a.left < c.right - 1 && c.left < a.right - 1 && a.top < c.bottom - 3 && c.top < a.bottom - 3;

const screens = {
  desktop: { viewport: { width: 1440, height: 900 } },
  tablet: { viewport: { width: 768, height: 1024 }, isMobile: true, hasTouch: true },
  phone: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
  small: { viewport: { width: 360, height: 640 }, isMobile: true, hasTouch: true },
};
const jobs = Object.entries(screens).map(([name, o]) => async () => { // ask, no
  const { ctx, pg, asked } = await visitor(o);
  const f = (pass, what) => ok(pass, `${name}: ${what}`);
  f(!await card(pg) && await box(pg, '[data-testid="tap-to-play"]'), 'the question is up before the first tap');
  f(!asked.length, `${asked.length} requests to Google Analytics before any answer`);
  f(!await playThenClose(pg), 'the question is up beside the hints');
  if (shots) await pg.screenshot({ path: path.join(shots, `${name}-ask.png`) });
  const c = await card(pg), parts = {};
  f(c, 'never asked');
  if (c) {
    for (const [k, sel] of Object.entries({ header: 'header', footer: 'footer', legend: '[data-testid="sound-legend"], [data-testid="legend-open"]' })) { parts[k] = await box(pg, sel); f(!over(c, parts[k]), `the question covers the ${k}`); }
    f(c.left >= 0 && c.right <= o.viewport.width && c.bottom <= o.viewport.height, `the question is off the screen: ${JSON.stringify(c)}`);
    const look = await pg.evaluate(() => [...document.querySelectorAll('[data-testid="consent"] button')].map(e => { const r = e.getBoundingClientRect(), s = getComputedStyle(e); return { h: r.height, cut: e.scrollWidth > e.clientWidth, look: [s.backgroundColor, s.color, s.fontSize].join() }; }));
    f(look.length === 2 && look.every(l => l.h >= 44 && !l.cut) && look[0].look === look[1].look, `the two buttons: ${JSON.stringify(look)}`);
  }
  const link = await pg.evaluate(() => { const e = document.querySelector('footer a[href="/privacy.html"]'), r = e?.getBoundingClientRect(); return r ? { w: r.width, h: r.height, on: r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight + 3, wide: document.documentElement.scrollWidth > innerWidth } : null; });
  f(link?.on && link.w > 0 && link.h >= 43.9 && !link.wide, `the privacy link in the footer: ${JSON.stringify(link)}`);
  const crowded = await pg.evaluate(() => { const at = [...document.querySelectorAll('footer > div:first-child > button > span, footer > div:first-child > div > button, footer a')].map(e => { const g = document.createRange(); g.selectNodeContents(e); const b = (e.matches('span') ? g : e).getBoundingClientRect(); return [b.left, b.right]; }); return at.slice(1).some((b, i) => b[0] < at[i][1] + 4); });
  f(!crowded, 'the footer has no room for the privacy link');
  await press(pg, 'No'); await pg.waitForTimeout(500);
  f(!await card(pg), 'the question stays after No');
  await pg.reload(); await pg.waitForTimeout(1500);
  f(!await card(pg), 'asked again on the next visit');
  f(!asked.length, `${asked.length} requests to Google Analytics after No`);
  console.log(`${name.padEnd(8)} asked ${c ? 'after the hints' : 'never'}; requests to Google Analytics without a yes: ${asked.length}`);
  await ctx.close();
});

jobs.push(async () => { // yes, then stop and allow again on the privacy page
  const { ctx, pg, asked } = await visitor(screens.phone);
  await playThenClose(pg);
  const before = asked.length;
  await press(pg, 'Yes'); await pg.waitForFunction(() => window.__gtagLoaded, null, { timeout: 8000 }).catch(() => {}); await pg.waitForTimeout(1000);
  const sent = await events(pg), all = await layer(pg), config = all.find(a => a[0] === 'config')?.[2] ?? {}, consent = all.find(a => a[0] === 'consent')?.[2] ?? {};
  ok(before === 0 && asked.some(u => u.includes('gtag')), `yes: ${before} requests before, gtag loaded after ${asked.some(u => u.includes('gtag'))}`);
  ok(sent.includes('app_loaded') && sent.includes('session_config'), `yes: events ${sent}`);
  ok(consent.ad_storage === 'denied' && consent.ad_user_data === 'denied' && consent.ad_personalization === 'denied' && config.allow_google_signals === false, `yes: ad use not refused: ${JSON.stringify({ consent, config })}`);
  ok(config.page_location === url, `yes: address sent ${config.page_location}`);
  const cookie = async () => (await ctx.cookies()).filter(c => c.name.startsWith('_ga')).length;
  ok(await cookie() === 1, 'yes: the stand-in set no cookie (the check is broken)');

  const page = await ctx.newPage(); await page.goto(url + 'privacy.html');
  const switchTo = async (label) => { const t = await page.evaluate(() => document.getElementById('change')?.textContent); ok(t === label, `privacy page: button says ${t}, not ${label}`); await click(page, '#change'); await page.waitForTimeout(700); };
  await switchTo('Stop counting');
  const n = (await events(pg)).length, off = await pg.evaluate(() => window['ga-disable-G-VM9HTQRLCE'] === true);
  const toggle = async () => { await click(pg, 'button[title="Optical Settings"]'); await pg.waitForTimeout(400); };
  await toggle();
  const more = (await events(pg)).length - n, left = await cookie();
  ok(off && more === 0 && left === 0, `stop: Google's script off ${off}, ${more} more events, ${left} cookies left`);
  await switchTo('Allow counting'); await toggle(); await toggle();
  const again = (await events(pg)).length - n;
  ok(again > 0, 'allow again: no events');
  await switchTo('Stop counting');
  await pg.reload(); await pg.waitForTimeout(300); asked.length = 0;
  await pg.reload(); await pg.waitForTimeout(1500);
  ok(!asked.length && !await card(pg), `stop: the next visit made ${asked.length} requests`);
  await page.evaluate(k => localStorage.setItem(k, 'yes'), KEY);
  await pg.reload(); await pg.waitForTimeout(2000);
  ok((await events(pg)).includes('app_loaded') && !await card(pg), 'yes: the next visit is not counted, or asks again');
  console.log(`yes      ${sent.length} events after it (${[...new Set(sent)].join(', ')}); after "Stop counting" ${more} more, ${left} cookies`);
  await ctx.close();
});

for (const [name, init] of Object.entries({
  gpc: () => Object.defineProperty(Navigator.prototype, 'globalPrivacyControl', { get: () => true }),
  blocked: () => Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('refused', 'SecurityError'); } }),
})) jobs.push(async () => {
  const { ctx, pg, asked } = await visitor(screens.phone, init);
  await playThenClose(pg);
  ok(!await card(pg) && !asked.length, `${name}: asked ${!!await card(pg)}, ${asked.length} requests`);
  console.log(`${name.padEnd(8)} asked ${!!await card(pg)}; requests ${asked.length}`);
  await ctx.close();
});

jobs.push(async () => { // The privacy page itself, on a phone and a desktop.
  for (const name of ['phone', 'desktop']) {
    const ctx = await b.newContext({ ...screens[name], deviceScaleFactor: shots ? 2 : 1 }), pg = await ctx.newPage(), errs = [];
    pg.on('pageerror', e => errs.push(e.message));
    await pg.goto(url + 'privacy.html'); await pg.waitForTimeout(300);
    if (shots) await pg.screenshot({ path: path.join(shots, `${name}-privacy.png`), fullPage: true });
    const m = await pg.evaluate(() => ({ h1: document.querySelector('h1')?.textContent, words: document.body.innerText.split(/\s+/).length, text: document.documentElement.innerHTML, wide: document.documentElement.scrollWidth > innerWidth, button: document.getElementById('change')?.getBoundingClientRect().height ?? 0 }));
    ok(m.h1 === 'Privacy' && !m.wide && m.button >= 44 && !errs.length, `privacy page, ${name}: heading ${m.h1}, sideways ${m.wide}, button ${m.button} px, ${errs}`);
    ok(m.words < 500, `privacy page is ${m.words} words, not short`);
    const addresses = new Set(m.text.match(/[\w.+-]+@[\w-]+(\.\w+)+/g));
    ok([...addresses].join() === 'support@chromaglass.art' && /href="mailto:support@chromaglass\.art"/.test(m.text) && m.text.includes('Plum Tree Art LLC'), `privacy page: maker or contact missing, or another address: ${[...addresses].join() || 'none'}`);
    ok(/The app collects nothing/.test(m.text) && /iPhone, iPad, Mac and Android/.test(m.text) && m.text.includes('href="/support.html"'), 'privacy page: nothing on the app for iPhone, iPad, Mac and Android, or no link to support');
    if (name === 'phone') console.log(`page     ${m.h1 === 'Privacy' ? `${m.words} words` : 'none'}`);
    await ctx.close();
  }
});

jobs.push(async () => { // The support page. Where there is none, hosting answers with the app.
  for (const name of ['phone', 'desktop']) {
    const ctx = await b.newContext({ ...screens[name], deviceScaleFactor: shots ? 2 : 1 }), pg = await ctx.newPage();
    await pg.goto(url + 'support.html'); await pg.waitForTimeout(300);
    if (shots) await pg.screenshot({ path: path.join(shots, `${name}-support.png`), fullPage: true });
    const m = await pg.evaluate(() => ({ h1: document.querySelector('h1')?.textContent, text: document.documentElement.innerHTML, wide: document.documentElement.scrollWidth > innerWidth, dark: getComputedStyle(document.body).backgroundColor }));
    const addresses = new Set(m.text.match(/[\w.+-]+@[\w-]+(\.\w+)+/g));
    ok(m.h1 === 'Support' && !m.wide && m.dark === 'rgb(10, 10, 11)', `support page, ${name}: heading ${m.h1}, sideways ${m.wide}, background ${m.dark}`);
    ok([...addresses].join() === 'support@chromaglass.art' && m.text.includes('href="mailto:support@chromaglass.art"') && m.text.includes('href="/privacy.html"'), `support page, ${name}: contact or privacy link missing, or another address: ${[...addresses].join() || 'none'}`);
    if (name === 'phone') console.log(`support  ${m.h1 === 'Support' ? [...addresses].join() : 'none'}`);
    await ctx.close();
  }
});

// Nothing here is timed, so the visitors can share the machine, a few at once.
await Promise.all([0, 1, 2].map(async () => { for (let j; (j = jobs.shift());) await j().catch(e => fails.push(e.message.split('\n')[0])); }));
await b.close(); srv.close();
if (fails.length) { console.error(`FAIL (${fails.length})\n` + fails.join('\n')); process.exit(1); }
console.log('PASS');
