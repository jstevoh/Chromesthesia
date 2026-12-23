// In-app check for PLAN 14e (roadmap 1.42): Export WAV renders the sound faster than real
// time, the same every time, and leaves the live app as it was. Serves a built dist/ in
// headless Chromium and presses the real buttons, on desktop and by touch at 390 px.
//   file      a 24-bit 48 kHz stereo WAV of exactly the length asked for, with sound in it
//   speed     seconds of sound made for each second spent
//   repeat    the largest difference between two exports in a row. Chromium adds the
//             voices up in no fixed order, so the last bits differ; -80 dB can't be heard.
//             The second case has all that is random or moves on: the drone, the sequencer,
//             the scanner's steps and an evolving patch, so it also shows the settings are put back
//   as live   level and octave bands of an export against a WAV recorded while it plays
//   after     what was playing plays on, at the level it had; Cancel saves nothing
// It also reads App.tsx: every ref the graph's builder fills must be one a bounce puts back.
//   node scripts/bounce-check.mjs [distDir] [--json out.json]
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const args = process.argv.slice(2);
const jsonAt = args.indexOf('--json'), jsonOut = jsonAt >= 0 ? args[jsonAt + 1] : null;
const dir = path.resolve(args.find((a, i) => !a.startsWith('--') && args[i - 1] !== '--json') || 'dist');
const types = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json' };
const srv = http.createServer((q, s) => {
  let p = path.join(dir, decodeURIComponent(q.url.split('?')[0]));
  if (!fs.existsSync(p) || fs.statSync(p).isDirectory()) { if (path.extname(p)) { s.writeHead(404); return s.end(); } p = path.join(dir, 'index.html'); }
  s.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' });
  fs.createReadStream(p).pipe(s);
}).listen(0);
const url = `http://localhost:${srv.address().port}/`;
const fails = [], rows = [];
const need = (ok, what) => { if (!ok) fails.push(what); };

// The refs. A ref the builder fills and a bounce forgets leaves the live app with a dead node.
{
  const app = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '../src/App.tsx'), 'utf8');
  const cut = (from, to) => { const i = app.indexOf(from), j = app.indexOf(to, i); if (i < 0 || j < 0) throw new Error(`App.tsx: no "${from}"`); return app.slice(i, j); };
  const filled = [...new Set([...cut('buildAudioGraphRef.current = (', '\n  };').slice(30).matchAll(/(\w+Ref)\.current(?:\[\w+\])? = /g)].map(m => m[1]))];
  const kept = new Set(cut('useBounce({', 'build: (ctx)').match(/\w+Ref\b/g));
  const forgotten = filled.filter(r => !kept.has(r));
  console.log(`refs: the graph's builder fills ${filled.length}, a bounce puts back ${filled.length - forgotten.length}`);
  // The first and the last it fills. Not a count: each module that leaves App.tsx takes refs along.
  need(filled[0] === 'masterBusRef' && filled.at(-1) === 'droneSequencerVoicesRef', `the graph's builder wasn't read from end to end, only ${filled.join(', ')} (the check is broken)`);
  need(!forgotten.length, `a bounce doesn't put back ${forgotten.join(', ')}: add them to useBounce's graphRefs in App.tsx`);
}

// Page hook: a meter on what the live context sends to the speakers.
const hook = () => {
  window.__live = { ss: 0, n: 0 };
  const conn = AudioNode.prototype.connect;
  AudioNode.prototype.connect = function (dst, ...rest) {
    const r = conn.call(this, dst, ...rest);
    if (dst instanceof AudioDestinationNode && dst.context instanceof AudioContext && !(this instanceof AudioWorkletNode) && !dst.__tap) {
      const t = dst.__tap = dst.context.createScriptProcessor(4096, 2, 2);
      t.onaudioprocess = (e) => { for (let c = 0; c < 2; c++) for (const v of e.inputBuffer.getChannelData(c)) window.__live.ss += v * v; window.__live.n += 2 * e.inputBuffer.length; };
      const mute = dst.context.createGain(); mute.gain.value = 0; conn.call(t, mute); conn.call(mute, dst); conn.call(this, t);
    }
    return r;
  };
};
const db = (x) => 10 * Math.log10(x + 1e-20);

function read(buf) {
  const ascii = (a, b) => buf.toString('latin1', a, b);
  const wav = ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WAVE' && ascii(36, 40) === 'data' && buf.readUInt32LE(40) === buf.length - 44;
  const n = Math.floor((buf.length - 44) / 6), x = [new Float32Array(n), new Float32Array(n)];
  for (let i = 0; i < n; i++) for (let c = 0; c < 2; c++) x[c][i] = buf.readIntLE(44 + i * 6 + c * 3, 3) / 0x800000;
  return { wav, rate: buf.readUInt32LE(24), bits: buf.readUInt16LE(34), channels: buf.readUInt16LE(22), n, x };
}
const level = (w) => db(w.x.reduce((s, c) => s + c.reduce((a, v) => a + v * v, 0), 0) / (2 * w.n));
const difference = (a, b) => { let m = 0; for (let c = 0; c < 2; c++) for (let i = 0; i < a.n; i++) m = Math.max(m, Math.abs(a.x[c][i] - b.x[c][i])); return 20 * Math.log10(m + 1e-10); };
/** Level in each octave from 125 Hz to 4 kHz, by a two-pole band pass. */
const OCTAVES = [125, 250, 500, 1000, 2000, 4000];
const bands = (w) => OCTAVES.map((f) => {
  const o = 2 * Math.PI * f / w.rate, al = Math.sin(o) / (2 * 1.41), a0 = 1 + al, b0 = al / a0, a1 = -2 * Math.cos(o) / a0, a2 = (1 - al) / a0;
  let ss = 0;
  for (const c of w.x) { let x1 = 0, x2 = 0, y1 = 0, y2 = 0; for (const v of c) { const y = b0 * (v - x2) - a1 * y1 - a2 * y2; x2 = x1; x1 = v; y2 = y1; y1 = y; ss += y * y; } }
  return db(ss / (2 * w.n));
});

const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });

async function open(device, o) {
  const ctx = await b.newContext({ ...o, acceptDownloads: true });
  await ctx.addInitScript(hook);
  const pg = await ctx.newPage();
  pg.on('pageerror', e => fails.push(`${device}: page error, ${e.message}`));
  // Analytics has no network here (CI blocks its hosts), and says so; that isn't the app's.
  pg.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|vendor-firebase/.test(m.text())) fails.push(`${device}: console error, ${m.text().slice(0, 200)}`); });
  await pg.goto(url, { waitUntil: 'load' }); await pg.waitForTimeout(2000);
  // Real input at the control's centre: some buttons animate, so Playwright's wait for a stable one never ends.
  const press = async (loc) => {
    await loc.evaluate(e => e.scrollIntoView({ block: 'center', inline: 'center' })); await pg.waitForTimeout(150);
    const r = await loc.boundingBox(), at = [r.x + r.width / 2, r.y + r.height / 2];
    await (o.hasTouch ? pg.touchscreen.tap(...at) : pg.mouse.click(...at));
  };
  const titled = (t) => pg.evaluate(x => document.querySelector(`button[title="${x}"]`).click(), t);
  const dialog = pg.locator('dialog[open]');
  const bounce = async (seconds, label = `${seconds} s`) => {
    await press(pg.getByRole('group', { name: 'Length' }).getByRole('button', { name: label, exact: true }));
    const got = pg.waitForEvent('download', { timeout: 90000 }), t = Date.now();
    await press(pg.getByRole('button', { name: `Export ${label}`, exact: true }));
    await dialog.waitFor({ timeout: 5000 });
    const dl = await got, took = (Date.now() - t) / 1000;
    await dialog.waitFor({ state: 'detached', timeout: 5000 });
    return { ...read(fs.readFileSync(await dl.path())), name: dl.suggestedFilename(), took };
  };
  const heard = async (ms = 2500) => {
    await pg.evaluate(() => { window.__live.ss = window.__live.n = 0; }); await pg.waitForTimeout(ms);
    return db(await pg.evaluate(() => window.__live.ss / Math.max(1, window.__live.n)));
  };
  return { ctx, pg, press, titled, dialog, bounce, heard };
}
const judge = (id, w, seconds) => {
  const speed = seconds / w.took, l = level(w);
  console.log(`${id}: ${w.name.replace(/\d{10,}/, '…')}, ${w.bits}-bit ${w.rate} Hz, ${(w.n / w.rate).toFixed(3)} s in ${w.took.toFixed(1)} s (${speed.toFixed(1)}x), ${l.toFixed(1)} dB`);
  rows.push({ id, seconds, took: w.took, speed, level: l });
  need(w.wav && w.bits === 24 && w.channels === 2 && w.rate === 48000 && w.name.endsWith('.wav'), `${id}: not a 24-bit 48 kHz stereo WAV`);
  need(w.n === seconds * 48000, `${id}: ${w.n} frames, not ${seconds * 48000}`);
  need(speed > 1, `${id}: ${speed.toFixed(2)}x, slower than real time`);
  need(l > -50, `${id}: silent, ${l.toFixed(1)} dB`);
};
const S = 10;
const patch = async (pg, titled, label) => {
  await titled('Optical Settings'); await pg.waitForTimeout(600);
  await pg.locator('select').filter({ hasText: 'Select a Patch Preset' }).first().selectOption({ label });
  await titled('Optical Settings'); await pg.waitForTimeout(600);
};

// Desktop, nothing playing yet: an export, then the same patch recorded as it plays, from
// the same start, with the panel's own Start in Audio mode.
async function asLive(name, choose, section) {
  const id = `desktop, ${name}`;
  const { ctx, pg, press, titled, bounce } = await open('desktop', { viewport: { width: 1440, height: 900 } });
  if (choose) await patch(pg, titled, name);
  // The drone or the sequencer alone: its preset picked in its panel, the scanner off.
  if (section) {
    await titled('Reset Optical Synth'); await pg.waitForTimeout(500);
    await titled(`${section} Settings`); await pg.waitForTimeout(700);
    await pg.evaluate(n => [...document.querySelectorAll('button span')].find(e => e.textContent.trim() === n).closest('button').click(), name);
    await titled(`${section} Settings`); await pg.waitForTimeout(700);
  }
  await titled('Recording Settings'); await pg.waitForTimeout(700);
  const w = await bounce(S);
  judge(id, w, S);
  await press(pg.locator('.menu-panel button').filter({ hasText: /^Audio$/ }));
  await press(pg.locator('.menu-panel button').filter({ hasText: /^Start Recording$/ }));
  await pg.waitForTimeout(S * 1000);
  const got = pg.waitForEvent('download', { timeout: 15000 });
  await titled('Stop Recording');
  const live = read(fs.readFileSync(await (await got).path()));
  const d = level(w) - level(live), B = bands(w), L = bands(live), off = B.map((v, i) => v - L[i]);
  // Only the octaves with sound in them: 25 dB under the loudest says nothing.
  const worst = Math.max(...off.filter((_, i) => L[i] > Math.max(...L) - 25).map(Math.abs));
  console.log(`${id}: ${d.toFixed(1)} dB from the live recording; octaves ${OCTAVES.map((f, i) => `${f}: ${off[i].toFixed(1)}`).join(', ')}`);
  rows.push({ id: `${id}, as live`, level: d, octaves: off });
  need(Math.abs(d) < 3, `${id}: the export is ${d.toFixed(1)} dB from the live sound`);
  need(worst < 6, `${id}: an octave of the export is ${worst.toFixed(1)} dB from the live sound`);
  await ctx.close();
}
const firstLight = () => asLive('First Light', false);
const theRack = () => asLive('Ladder Steps', true); // the Rack's own engine, off its worklet
const rackDrone = () => asLive('Warm Voltage', false, 'Drone');
const rackSequence = () => asLive('Night Drive', false, 'Sequencer');

// Desktop, everything at once and playing.
async function everything() {
  const { ctx, pg, press, titled, dialog, bounce, heard } = await open('desktop', { viewport: { width: 1440, height: 900 } });
  await patch(pg, titled, 'Midnight Synthwave');
  await titled('Optical Settings'); await pg.waitForTimeout(600);
  // At its own 5 % the patch evolves too little to show whether it was put back.
  await pg.locator('span').filter({ hasText: /^Mutation Rate$/ }).locator('xpath=../following-sibling::*').first().fill('1');
  await titled('Optical Settings'); await pg.waitForTimeout(600);
  await titled('Toggle Drone'); await titled('Toggle Sequencer'); // either starts the player
  await pg.waitForTimeout(1500);
  await titled('Recording Settings'); await pg.waitForTimeout(700);
  const before = await heard();
  const w = await bounce(S), again = await bounce(S), d = difference(w, again);
  judge('desktop, all playing', w, S);
  console.log(`desktop, all playing: two exports differ by at most ${d.toFixed(0)} dB`);
  rows.push({ id: 'repeat', difference: d });
  need(d < -80, `desktop: two exports of the same settings differ by ${d.toFixed(0)} dB`);
  await pg.waitForTimeout(1000);
  const after = await heard();
  console.log(`desktop, all playing: live ${before.toFixed(1)} dB before, ${after.toFixed(1)} dB after`);
  rows.push({ id: 'after', before, after });
  need(before > -50, `desktop: nothing played before the export (the check is broken), ${before.toFixed(1)} dB`);
  need(Math.abs(after - before) < 8, `desktop: the live sound is ${after.toFixed(1)} dB after an export, ${before.toFixed(1)} before`);

  let saved = 0; pg.on('download', () => saved++);
  await press(pg.getByRole('group', { name: 'Length' }).getByRole('button', { name: '1 min', exact: true }));
  await press(pg.getByRole('button', { name: 'Export 1 min', exact: true }));
  await dialog.waitFor(); await pg.waitForTimeout(500);
  await press(dialog.getByRole('button', { name: 'Cancel' }));
  await dialog.waitFor({ state: 'detached', timeout: 3000 }).catch(() => fails.push('desktop: Cancel left the dialog open'));
  await pg.waitForTimeout(1500);
  const onward = await heard();
  console.log(`desktop, cancelled: ${saved} files saved, live ${onward.toFixed(1)} dB`);
  need(saved === 0, 'desktop: a cancelled export was saved');
  need(Math.abs(onward - before) < 8, `desktop: the live sound is ${onward.toFixed(1)} dB after Cancel, ${before.toFixed(1)} before`);
  await ctx.close();
}

async function phone() {
  const { ctx, pg, press, titled, bounce } = await open('phone', { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await titled('Recording Settings'); await pg.waitForTimeout(700);
  const sizes = await pg.locator('section[aria-labelledby="bounce-title"] button').evaluateAll(l => l.map(e => { const r = e.getBoundingClientRect(); return Math.min(r.width, r.height); }));
  console.log(`phone: the smallest control is ${Math.min(...sizes).toFixed(0)} px`);
  need(Math.min(...sizes) >= 44, `phone: a control of ${Math.min(...sizes).toFixed(0)} px`);
  judge('phone, First Light', await bounce(S), S);
  await ctx.close();
}

// One after the other: side by side they would time each other.
for (const f of [firstLight, theRack, rackDrone, rackSequence, everything, phone]) await f().catch(e => fails.push(`${f.name}: ${e.message.split('\n').slice(0, 3).join(' ')}`));
await b.close(); srv.close();
if (jsonOut) fs.writeFileSync(jsonOut, JSON.stringify({ rows, fails }, null, 2));
if (fails.length) { console.error('FAIL\n' + fails.join('\n')); process.exit(1); }
console.log('PASS');
