// Check for the preset browser (PLAN 32, roadmap 1.29), in the built app on a desktop and a phone:
//   listed   every patch, drone, scene and sequence in src/presets can be found in the app
//   hear     from a stopped app, one tap on each kind plays it; every preset, tapped, is the
//            one that is on; a second tap switches a drone, scene or sequence off
//   clean    a drone picked after a scene has none of the scene's volume, bass, room, LFO or
//            saturation left on it
//   find     search, the kinds and "Browse all" show what they say
//   keep     favourites outlast a reload, a broken list and a browser that refuses storage;
//            a saved patch is listed, and opens
//   node scripts/browser-check.mjs [distDir] [--clean]     --clean: only that part (runs on older builds)
import { chromium, click, hook, listen, load, screens, serve, type } from './patch-app.mjs';

const args = process.argv.slice(2);
const { srv, url } = await serve(args.find(a => !a.startsWith('--')) ?? 'dist');
const P = load('presets/index.ts');
const LISTS = { patch: P.PATCHES, drone: P.DRONES, scene: P.DRONE_PATCHES, sequence: P.SEQUENCES };
const IDS = Object.entries(LISTS).flatMap(([kind, list]) => list.map(p => `${kind}:${p.name}`));
const fails = [];
const say = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) fails.push(what); };

const b = await chromium.launch();
const open = async (screen, before) => {
  const ctx = await b.newContext(screens[screen]);
  const pg = await ctx.newPage();
  pg.on('pageerror', e => say(false, `${screen}: page error ${e.message}`));
  await pg.addInitScript(hook);
  if (before) await pg.addInitScript(before);
  await start(pg);
  return pg;
};
const start = async (pg) => { await pg.goto(url); await pg.waitForSelector('header button[title="Play"]'); await pg.waitForTimeout(600); };
const browse = async (pg) => { await click(pg, 'Browse presets'); await pg.waitForSelector('[data-testid=preset-browser]'); };
const tap = (pg, id, star = false) => pg.evaluate(([id, star]) => document.querySelector(`[data-preset="${id}"]`).querySelectorAll('button')[star ? 1 : 0].click(), [id, star]);
const shown = (pg) => pg.evaluate(() => [...document.querySelectorAll('[data-preset]')].map(e => e.dataset.preset));
const pressed = (pg) => pg.evaluate(() => [...document.querySelectorAll('[data-preset]')].filter(e => e.querySelector('button').getAttribute('aria-pressed') === 'true').map(e => e.dataset.preset));
const same = (a, b) => JSON.stringify([...a].sort()) === JSON.stringify([...b].sort());
const search = async (pg, words) => { await pg.fill('input[aria-label="Search presets"]', words); await pg.waitForTimeout(150); return shown(pg); };
/** What the app has saved of itself, once it is as `want` says; after 6 s, whatever it is. It
 *  saves once a second, and later than that on a busy machine. */
const saved = async (pg, want) => {
  const read = () => pg.evaluate(() => { const s = JSON.parse(localStorage.getItem('chromesthesia.patch') ?? '{}'); return s.data ?? s.patch ?? s; });
  for (let i = 0; i < 24 && !want(await read()); i++) await pg.waitForTimeout(250);
  return read();
};

const LEFT = ['droneMasterVolume', 'droneSubAmount', 'droneReverbSend', 'droneLfoAmount', 'droneSaturation'];
/** The first visit's drone waiting behind its button is a scene, so the first drone picked follows one. */
async function clean() {
  const pg = await open('desktop');
  await click(pg, 'Play'); await pg.waitForTimeout(500);
  await click(pg, 'Drone Settings'); await pg.waitForTimeout(600);
  await pg.evaluate(() => [...document.querySelectorAll('.menu-panel button')].find(b => /^Deep Space/.test(b.textContent.trim())).click());
  const s = await saved(pg, s => s.dronePreset === 'Deep Space'), left = LEFT.map(k => s[k]);
  say(same(left, [0.5, 0, 0, 0, 0]) && left[0] === 0.5, `Deep Space after the scene Warm Embrace: volume, bass, room, LFO, saturation ${left.join(', ')} (its own: 0.5, 0, 0, 0, 0)`);
  await pg.context().close();
}

async function hear() {
  const pg = await open('desktop');
  await browse(pg);
  const all = await shown(pg);
  say(same(all, IDS), `${all.filter(id => IDS.includes(id)).length} of ${IDS.length} shipped presets listed, ${new Set(all).size} rows`);
  // Every one: the row tapped is the row lit, and of its kind the only one.
  const wrong = [];
  for (const id of IDS) {
    await tap(pg, id); await pg.waitForTimeout(40);
    const on = (await pressed(pg)).filter(p => p.split(':')[0] === id.split(':')[0]);
    if (!same(on, [id])) wrong.push(`${id} lit ${on.join(', ') || 'nothing'}`);
  }
  say(!wrong.length, `every preset tapped is the one that is on${wrong.length ? `: not ${wrong.slice(0, 5).join('; ')}` : ''}`);
  await tap(pg, 'patch:Neon Pulse'); await pg.waitForTimeout(100);
  say(same(await pressed(pg), ['patch:Neon Pulse']), 'a new patch starts on its own');
  await tap(pg, 'drone:Slow Tide'); await tap(pg, 'sequence:Night Drive'); await pg.waitForTimeout(100);
  say(same(await pressed(pg), ['patch:Neon Pulse', 'drone:Slow Tide', 'sequence:Night Drive']), 'a drone and a sequence join it');
  await tap(pg, 'drone:Slow Tide'); await tap(pg, 'sequence:Night Drive'); await pg.waitForTimeout(100);
  say(same(await pressed(pg), ['patch:Neon Pulse']), 'a second tap switches each off');
  await tap(pg, 'scene:Techno Grit');
  const s = await saved(pg, s => s.dronePatch === 'Techno Grit' && s.isDroneEnabled);
  say(s.dronePatch === 'Techno Grit' && s.isDroneEnabled && s.isDroneSequencerEnabled && s.sequencerPreset === null, 'a scene brings its drone and its own sequence');
  await tap(pg, 'scene:Techno Grit');
  const off = await saved(pg, s => !s.isDroneEnabled);
  say(!off.isDroneEnabled && !off.isDroneSequencerEnabled, 'and a second tap switches both off');
  await pg.context().close();
}

/** From a stopped app, one tap. The scanner is switched off for the other three, to hear them alone. */
async function sound(id) {
  const pg = await open(id.startsWith('patch') ? 'phone' : 'desktop');
  if (!id.startsWith('patch')) { await click(pg, 'Toggle Optical Synth'); await pg.waitForTimeout(100); }
  await browse(pg); await tap(pg, id); await pg.waitForTimeout(1500);
  const db = await listen(pg, 3000);
  say(db > -60, `${id}: one tap from stopped, ${db.toFixed(1)} dB`);
  await pg.context().close();
}

async function find(screen) {
  const pg = await open(screen);
  for (const [panel, what, kind] of [['Optical Settings', 'patches', 'patch'], ['Drone Settings', 'drones', 'drone'], ['Sequencer Settings', 'sequences', 'sequence']]) {
    await click(pg, panel); await pg.waitForSelector(`button[aria-label="Browse all ${what}"]`);
    await click(pg, `Browse all ${what}`); await pg.waitForSelector('[data-testid=preset-browser]');
    const got = await shown(pg);
    say(same(got, IDS.filter(i => i.startsWith(`${kind}:`))), `${screen}: Browse all ${what} lists ${got.length} of ${LISTS[kind].length}`);
    await click(pg, 'Close the presets'); await pg.waitForSelector('[data-testid=preset-browser]', { state: 'detached' });
    await click(pg, panel); await pg.waitForTimeout(400);
  }
  await browse(pg); await click(pg, 'All');
  const bells = await search(pg, ' BELL  rack ');
  say(['patch:Temple Metal', 'drone:Singing Bowls', 'sequence:Kalimba Rain'].every(i => bells.includes(i)) && !bells.some(i => i.startsWith('scene:')), `${screen}: "bell rack" finds the Rack's bells (${bells.length})`);
  say(!(await search(pg, 'zzz')).length && await pg.getByText('Nothing here matches').isVisible(), `${screen}: a search with no answer says so`);
  await click(pg, 'Show every preset'); await pg.waitForTimeout(150);
  say((await shown(pg)).length === IDS.length, `${screen}: and offers the way back`);
  await pg.context().close();
}

async function keep(screen) {
  const pg = await open(screen);
  await click(pg, 'Play'); await pg.waitForTimeout(300);
  await click(pg, 'Optical Settings'); await pg.waitForSelector('[data-testid=your-patches]');
  await type(pg, 'your-patches', 'Mine'); await click(pg, 'Save'); await click(pg, 'Close the optical panel'); await pg.waitForTimeout(500);
  await browse(pg);
  for (const id of ['yours:Mine', 'scene:Healing Bells', 'patch:Slow Voltage', 'drone:Vortex']) await tap(pg, id, true);
  await tap(pg, 'drone:Vortex', true);
  const want = ['yours:Mine', 'scene:Healing Bells', 'patch:Slow Voltage'];
  await start(pg); await browse(pg); await click(pg, 'Favorites'); await pg.waitForTimeout(150);
  say(same(await shown(pg), want), `${screen}: three favourites, one of them a saved patch, after a reload: ${(await shown(pg)).join(', ')}`);
  await tap(pg, 'patch:Slow Voltage'); await pg.waitForTimeout(300);
  await tap(pg, 'yours:Mine'); await pg.waitForTimeout(300);
  const s = await saved(pg, s => s.patchName === 'First Light');
  say(s.patchName === 'First Light', `${screen}: the saved patch opens (${s.patchName})`);
  // Color Wheel was once spelled another way: its star, and a sound saved with it, still find it.
  // The app is left first: it saves what it plays as it goes, and would write over what is changed here.
  await pg.goto(new URL('/icon.svg', url).href);
  await pg.evaluate(() => {
    localStorage.setItem('chromesthesia.favourites', '["patch:Colour Wheel"]');
    for (const key of Object.keys(localStorage)) if (localStorage[key].includes('"patchName":"First Light"')) localStorage[key] = localStorage[key].replace('"patchName":"First Light"', '"patchName":"Colour Wheel"');
  });
  await start(pg); await browse(pg);
  const lit = await pg.locator('[data-testid=on-now]').textContent();
  await click(pg, 'Favorites'); await pg.waitForTimeout(150);
  say(same(await shown(pg), ['patch:Color Wheel']) && lit.includes('Color Wheel'), `${screen}: a patch with a new name keeps its star and is on after a reload: ${(await shown(pg)).join(', ')}; ${lit}`);
  await tap(pg, 'patch:Color Wheel', true);
  say(await pg.evaluate(() => localStorage.getItem('chromesthesia.favourites')) === '[]', `${screen}: and its star comes off`);
  await pg.evaluate(() => localStorage.setItem('chromesthesia.favourites', '{"not":"a list"'));
  await start(pg); await browse(pg);
  say((await shown(pg)).length === IDS.length + 1, `${screen}: a broken favourites list is an empty one`);
  await pg.context().close();
}
async function refused() {
  const pg = await open('phone', () => { Storage.prototype.setItem = () => { throw new DOMException('full', 'QuotaExceededError'); }; });
  await browse(pg); await tap(pg, 'drone:Vortex', true); await pg.waitForTimeout(200);
  say(/won't keep favorites/.test(await pg.locator('[data-testid=on-now]').textContent()), 'a browser that refuses storage says so');
  await pg.context().close();
}

if (args.includes('--clean')) await clean();
else {
  await Promise.all([hear(), clean()]);
  await Promise.all([find('desktop'), find('phone'), refused()]);
  await Promise.all([keep('desktop'), keep('phone')]);
  for (const id of ['patch:Glass Strings', 'drone:Warm Voltage', 'scene:Healing Bells', 'sequence:West Coast']) await sound(id);
}
await b.close(); srv.close();
if (fails.length) { console.error(`FAIL\n${fails.join('\n')}`); process.exit(1); }
console.log('PASS');
