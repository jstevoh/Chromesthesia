// In-app check for MIDI (PLAN 14b, roadmap 1.43): serves a built dist/ in headless
// Chromium with a made-up MIDI interface (one keyboard with knobs, one synth), connects it
// in the Mixer and measures, on a desktop with a mouse and a phone by touch:
//   - notes: what the synth is sent against what the oscillators are told to play (cents, every scan),
//     how far ahead each note is dated, and what is still held after Stop;
//   - knobs: 600 messages in a burst, how many values the app set, and where it
//     ended; a knob that hasn't reached the control's value; learning a knob;
//   - keys: a chord on the keyboard against the app's root and scale;
//   - the Rack: a strummed Rack patch, its strikes against the notes sent (how many, cents,
//     and how far each note is dated from when its strike is heard);
//   - export: messages sent while Export WAV scans ahead of time, and notes held then;
//   - hidden: notes sent in 2 s with the page hidden (no animation frames);
//   - the next visit: connected again, the same synth, without a click;
//   - a browser that refuses, and one that has no MIDI;
//   - the panel: targets under 24 px (40 px on the phone) and text cut off.
//   node scripts/midi-app-check.mjs [distDir] [--shots outDir]
import { createRequire } from 'node:module';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
const { chromium } = createRequire(import.meta.url)('playwright');

const args = process.argv.slice(2);
const at = args.indexOf('--shots'), shots = at >= 0 ? args[at + 1] : null;
if (shots) fs.mkdirSync(shots, { recursive: true });
const dir = path.resolve(args.find((a, i) => !a.startsWith('--') && (at < 0 || i !== at + 1)) || 'dist');
const types = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json' };
const srv = http.createServer((q, s) => {
  let p = path.join(dir, decodeURIComponent(q.url.split('?')[0]));
  if (!fs.existsSync(p) || fs.statSync(p).isDirectory()) { if (path.extname(p)) { s.writeHead(404); return s.end(); } p = path.join(dir, 'index.html'); }
  s.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' });
  fs.createReadStream(p).pipe(s);
}).listen(0);
const url = `http://localhost:${srv.address().port}/`;

// Page hook: the made-up interface, the scanner's oscillators (the first sixteen made) and
// the pitches they are sent, and a way to stop the animation frames as a hidden page does.
const hook = (kind) => {
  const M = window.__midi = { sent: [], freq: [], oscs: [], asked: 0, hidden: false };
  const port = (type, name) => ({ type, name, id: name, state: 'connected', connection: 'open', onmidimessage: null });
  M.keys = port('input', 'Test Keys'); M.synth = port('output', 'Test Synth');
  M.on = new Map(); M.bend = new Array(16).fill(0); M.judged = 0; M.worst = 0; M.short = 0;
  M.synth.send = (bytes, ms) => {
    const [s, a, v] = bytes, c = s & 15, now = performance.now();
    const t = M.ctx?.getOutputTimestamp(); // audio clock to page clock, at this moment
    M.sent.push({ b: [...bytes], ms, now, zero: t ? t.performanceTime - t.contextTime * 1000 : 0 });
    if ((s & 0xf0) === 0xe0) M.bend[c] = (v * 128 + a - 8192) / 4096;
    if ((s & 0xf0) === 0x90) M.on.set(c, { note: a, now });
    if ((s & 0xf0) === 0x80) M.on.delete(c);
  };
  // What a scan left a point's channel playing, against the pitch that scan gave its voice.
  // A note lasts 50 ms at least, so one just begun may trail the voice; it is counted apart.
  const judge = (i) => {
    const n = M.each && M.on.get(i);
    if (!n || M.freq[i] === undefined) return;
    const cents = 100 * Math.abs(n.note + M.bend[i] - 69 - 12 * Math.log2(M.freq[i] / 440));
    if (cents > 10 && M.scanned[i] - n.now < 60) { M.short++; return; }
    M.judged++; M.worst = Math.max(M.worst, cents);
  };
  M.scanned = [];
  M.play = (...b) => M.keys.onmidimessage?.({ data: new Uint8Array(b) });
  const query = navigator.permissions.query.bind(navigator.permissions);
  navigator.permissions.query = (d) => d.name === 'midi' ? Promise.resolve({ state: 'granted' }) : query(d);
  if (kind === 'none') delete Navigator.prototype.requestMIDIAccess;
  else navigator.requestMIDIAccess = async () => {
    M.asked++;
    if (kind === 'refused') throw new DOMException('no', 'NotAllowedError');
    return { inputs: new Map([['k', M.keys]]), outputs: new Map([['s', M.synth]]), onstatechange: null };
  };
  const make = BaseAudioContext.prototype.createOscillator;
  BaseAudioContext.prototype.createOscillator = function () { const o = make.call(this); M.oscs.push(o); return o; };
  const target = AudioParam.prototype.setTargetAtTime;
  AudioParam.prototype.setTargetAtTime = function (v, t, c) {
    const i = M.scan ? M.scan.get(this) : undefined;
    if (i !== undefined) { judge(i); M.freq[i] = v; M.scanned[i] = performance.now(); }
    return target.call(this, v, t, c);
  };
  const post = MessagePort.prototype.postMessage; // what the Rack's worklet is told to play
  M.strikes = [];
  MessagePort.prototype.postMessage = function (m, ...r) { if (m?.play) for (const e of m.play) if (e.strike) M.strikes.push({ ...e }); return post.call(this, m, ...r); };
  const pan = BaseAudioContext.prototype.createStereoPanner;
  BaseAudioContext.prototype.createStereoPanner = function () { // the voice's panner follows its oscillator
    if (this instanceof OfflineAudioContext) return pan.call(this); // an export's own voices
    M.scan ??= new Map(); M.ctx = this;
    if (M.scan.size < 16) M.scan.set(M.oscs[M.oscs.length - 1].frequency, M.scan.size);
    return pan.call(this);
  };
  const raf = window.requestAnimationFrame.bind(window);
  const caf = window.cancelAnimationFrame.bind(window), kept = new Map(); let id = -1;
  window.requestAnimationFrame = (f) => { if (!M.hidden) return raf(f); kept.set(--id, f); return id; };
  window.cancelAnimationFrame = (i) => { if (!kept.delete(i)) caf(i); };
  M.hide = (h) => {
    M.hidden = h;
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => h ? 'hidden' : 'visible' });
    document.dispatchEvent(new Event('visibilitychange'));
    if (!h) { kept.forEach(f => raf(f)); kept.clear(); } // a browser runs them when the page is back
  };
  M.held = () => { const on = new Map(); for (const { b: [s, n, v] } of M.sent) { const k = `${s & 15}|${n}`; if ((s & 0xf0) === 0x90 && v) on.set(k, 1); else if ((s & 0xf0) === 0x80) on.delete(k); } return [...on.keys()]; };
};

const DEVICES = [
  ['desktop', { viewport: { width: 1440, height: 900 } }, 24],
  ['phone', { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }, 40],
];
const fails = [], errs = [];
const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
await Promise.all(DEVICES.map(async ([name, o, min]) => {
  const want = (ok, text) => { if (!ok) fails.push(`${name}: ${text}`); };
  const say = (what, text) => console.log(`${name} ${what}`.padEnd(18), text);
  const open = async (ctx) => {
    const pg = await ctx.newPage();
    pg.on('pageerror', e => errs.push(`${name}: ${e.message}`));
    await pg.goto(url, { waitUntil: 'networkidle' }); await pg.waitForTimeout(1200);
    return pg;
  };
  const panel = (pg, t) => pg.evaluate(t => { [...document.querySelectorAll('header button')].find(e => e.textContent.trim().toLowerCase() === t || e.title.toLowerCase() === t)?.click(); }, t).then(() => pg.waitForTimeout(900));
  const press = async (pg, loc) => { await loc.scrollIntoViewIfNeeded(); await pg.waitForTimeout(100); const r = await loc.boundingBox(); const p = [r.x + r.width / 2, r.y + r.height / 2]; await (o.hasTouch ? pg.touchscreen.tap(...p) : pg.mouse.click(...p)); await pg.waitForTimeout(250); };
  const header = (pg, title) => pg.evaluate(t => document.querySelector(`button[title="${t}"]`).click(), title);
  const slider = (pg, text) => pg.evaluate(t => { const s = [...document.querySelectorAll('.menu-panel span')].find(e => e.textContent.trim() === t && e.parentElement.parentElement.querySelector('input[type=range]')); return Number(s.parentElement.parentElement.querySelector('input[type=range]').value); }, text);
  const shoot = async (pg, file) => { if (shots) { await pg.setViewportSize({ width: o.viewport.width, height: 2000 }); await pg.waitForTimeout(500); await pg.getByTestId('midi').scrollIntoViewIfNeeded(); await pg.waitForTimeout(300); await pg.getByTestId('midi').screenshot({ path: path.join(shots, `${file}-${name}.png`) }); await pg.setViewportSize(o.viewport); await pg.waitForTimeout(300); } };

  const ctx = await b.newContext({ ...o, deviceScaleFactor: shots ? 2 : 1 });
  await ctx.addInitScript(hook, 'fine');
  const pg = await open(ctx), midi = pg.getByTestId('midi');
  await panel(pg, 'mixer');
  await shoot(pg, 'off');
  want(await pg.evaluate(() => window.__midi.asked) === 0, 'asked for MIDI before the button');
  await press(pg, midi.getByRole('button', { name: 'Connect MIDI' }));
  await midi.getByLabel('Send notes to', { exact: true }).selectOption('Test Synth');
  await midi.getByLabel('Channels').selectOption('each');

  // ---- Notes ----
  await header(pg, 'Play'); await pg.waitForTimeout(3000);
  const n = await pg.evaluate(async () => {
    const M = window.__midi; M.each = true;
    // Headless frames are few on a busy machine: go on until there are scans enough to judge.
    for (let k = 0; k < 150 && M.judged <= 150; k++) await new Promise(r => setTimeout(r, 100));
    M.each = false;
    const ons = M.sent.filter(m => (m.b[0] & 0xf0) === 0x90), ahead = ons.map(m => m.ms - m.now);
    return { ons: ons.length, judged: M.judged, worst: M.worst, short: M.short, min: Math.min(...ahead), max: Math.max(...ahead), vel: [Math.min(...ons.map(m => m.b[2])), Math.max(...ons.map(m => m.b[2]))] };
  });
  await shoot(pg, 'on');
  say('notes', `${n.ons} notes, ${n.judged} scans of a sounding point within ${n.worst.toFixed(1)} cents of its voice (${n.short} in a note's first 50 ms), dated ${n.min.toFixed(0)} to ${n.max.toFixed(0)} ms ahead, velocity ${n.vel.join(' to ')}`);
  want(n.ons > 5 && n.judged > 100, `only ${n.ons} notes, ${n.judged} scans`);
  want(n.short < n.judged * 0.05, `${n.short} scans left a new note off its voice`);
  want(n.worst < 10, `notes are ${n.worst.toFixed(1)} cents from the voices`);
  want(n.min >= 0 && n.max <= 250, `notes dated ${n.min} to ${n.max} ms ahead`);

  // ---- Hidden ----
  const hid = await pg.evaluate(async () => { const M = window.__midi; M.hide(true); await new Promise(r => setTimeout(r, 200)); const a = M.sent.length; await new Promise(r => setTimeout(r, 2000)); const c = M.sent.length - a; M.hide(false); return c; });
  say('hidden', `${hid} messages in 2 s without animation frames`);
  want(hid > 0, 'the notes stop when the page is hidden');

  // ---- Stop ----
  await pg.waitForTimeout(300); await header(pg, 'Stop'); await pg.waitForTimeout(600);
  const held = await pg.evaluate(() => { const M = window.__midi, h = M.held(), n = M.sent.length; return new Promise(r => setTimeout(() => r({ held: h, more: M.sent.length - n }), 500)); });
  say('stop', `${held.held.length} notes held, ${held.more} messages after`);
  want(!held.held.length && !held.more, `after Stop ${held.held.length} notes are held and ${held.more} more messages came`);

  // ---- Export WAV ----
  // It scans many times faster than it sounds, so a DAW must hear none of it.
  await header(pg, 'Play'); await pg.waitForTimeout(1500);
  await header(pg, 'Recording Settings'); await pg.waitForTimeout(700);
  const ex = await pg.evaluate(async () => {
    const M = window.__midi, wait = (ms) => new Promise(r => setTimeout(r, ms)), button = (t) => [...document.querySelectorAll('button')].find(e => e.textContent.trim() === t);
    const playing = M.sent.length;
    button('10 s').click(); await wait(100); button('Export 10 s').click();
    while (!document.querySelector('dialog[open]')) await wait(5);
    await wait(100);
    const start = M.sent.length, held = M.held().length; let frames = 0, end = start;
    while (document.querySelector('dialog[open]')) { end = M.sent.length; frames++; await wait(5); }
    await wait(1500);
    return { playing, held, during: end - start, frames, after: M.sent.length - end };
  });
  say('export', `${ex.during} messages while it renders, ${ex.held} notes held, ${ex.after} in the 1.5 s after`);
  want(ex.playing > 0 && ex.frames > 20, 'the export was not seen (the check is broken)');
  // The last look may catch the player starting again, just before the dialog goes.
  want(!ex.held && ex.during <= 16, `an export sends ${ex.during} messages and holds ${ex.held} notes`);
  want(ex.after > 0, 'the notes do not go on after an export');
  await header(pg, 'Stop'); await header(pg, 'Recording Settings');
  // It slides away over the Mixer, for a second or more on a busy machine, and takes its clicks.
  await pg.waitForFunction(() => document.querySelectorAll('.menu-panel').length === 1);

  // ---- Knobs ----
  const vol0 = await slider(pg, 'Master Volume');
  await pg.evaluate(() => window.__midi.play(0xb0, 7, 127)); await pg.waitForTimeout(400);
  const vol1 = await slider(pg, 'Master Volume');
  want(vol1 === vol0, `a knob at the top moved the volume from ${vol0} to ${vol1} before reaching it`);
  await pg.evaluate(async () => { for (let k = 0; k < 600; k++) { window.__midi.play(0xb0, 7, Math.round(127 - 100 * k / 599)); if (k % 10 === 9) await new Promise(r => setTimeout(r, 10)); } });
  await pg.waitForTimeout(500);
  const vol2 = await slider(pg, 'Master Volume');
  say('knob', `volume ${vol0}, knob at 127: ${vol1}, turned down to 27 in 600 messages: ${vol2} (want ${(27 / 127).toFixed(2)})`);
  want(Math.abs(vol2 - 27 / 127) < 0.011, `the volume ended at ${vol2}`);
  const learn = midi.getByRole('button', { name: 'Learn a knob for Glue compression' });
  await press(pg, learn);
  want(await learn.getAttribute('aria-pressed') === 'true', 'the press on Learn did not reach it');
  await shoot(pg, 'learn');
  await pg.evaluate(() => { for (const v of [0, 40, 90]) window.__midi.play(0xb2, 33, v); }); await pg.waitForTimeout(400);
  const comp = await slider(pg, 'Glue Compression');
  say('learn', `Glue compression on CC 33: ${comp} (want ${(90 / 127).toFixed(2)})`);
  want(Math.abs(comp - 90 / 127) < 0.011, `a learned knob set the compression to ${comp}`);

  // ---- Keys ----
  await pg.evaluate(() => { for (const k of [61, 64, 68]) window.__midi.play(0x90, k, 90); }); await pg.waitForTimeout(400);
  await pg.evaluate(() => { for (const k of [61, 64, 68]) window.__midi.play(0x80, k, 0); }); await pg.waitForTimeout(200);
  const key = await midi.innerText();
  want(/C# Pentatonic Minor/i.test(key), 'the panel does not show C# Pentatonic Minor');
  // ---- The panel ----
  const m = await midi.evaluate((el, min) => {
    const small = [], cut = [], pr = el.getBoundingClientRect();
    for (const e of el.querySelectorAll('*')) {
      const r = e.getBoundingClientRect(); if (!r.width || getComputedStyle(e).visibility === 'hidden') continue;
      if (e.matches('button, select') && Math.min(r.width, r.height) < min - 0.5) small.push(`${Math.round(r.width)}x${Math.round(r.height)} ${e.textContent.slice(0, 20)}`);
      if (r.right > pr.right + 1 || r.left < pr.left - 1 || (e.matches('button, span') && e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline')) cut.push(e.textContent.slice(0, 30));
    }
    return { small, cut };
  }, min);
  say('panel', `${m.small.length} small targets, ${m.cut.length} cut off`);
  want(!m.small.length && !m.cut.length, `panel: small ${m.small.slice(0, 3)}; cut off ${m.cut.slice(0, 3)}`);
  await panel(pg, 'mixer'); await panel(pg, 'optical');
  const root = await pg.getByTestId('pitch-colour').evaluate(e => [...e.querySelectorAll('select')].map(s => s.options[s.selectedIndex].text));
  const base = await slider(pg, 'Base Freq');
  say('keys', `C#4 E4 G#4: ${root.join(' ')}, base ${base} Hz (want 277)`);
  want(root.some(t => t === 'C#') && root.some(t => /pentatonic minor/i.test(t)) && Math.abs(base - 277) <= 1, `the chord set ${root} and ${base} Hz`);
  await panel(pg, 'optical');

  // ---- The Rack ----
  await panel(pg, 'optical');
  await pg.locator('.menu-panel select').filter({ has: pg.locator('option', { hasText: 'Glass Strings' }) }).first().selectOption({ label: 'Glass Strings' });
  await pg.waitForTimeout(500); await header(pg, 'Play'); await pg.waitForTimeout(1500);
  const rk = await pg.evaluate(async () => {
    const M = window.__midi, s0 = M.strikes.length, n0 = M.sent.length;
    for (let k = 0; k < 150 && M.strikes.length - s0 < 12; k++) await new Promise(r => setTimeout(r, 100));
    const bend = new Array(16).fill(0), notes = [];
    M.sent.forEach(({ b: [s, a, v], ms, now, zero }, k) => { const c = s & 15; if ((s & 0xf0) === 0xe0) bend[c] = (v * 128 + a - 8192) / 4096; if ((s & 0xf0) === 0x90 && k >= n0) notes.push({ c, midi: a + bend[c], ms, now, zero }); });
    const strikes = M.strikes.slice(s0), n = Math.min(strikes.length, notes.length), off = [];
    let worst = 0, other = 0;
    for (let k = 0; k < n; k++) { const e = strikes[k], m = notes[k]; if (e.voice !== m.c) other++; worst = Math.max(worst, 100 * Math.abs(m.midi - 69 - 12 * Math.log2(e.hz / 440))); off.push(Math.abs(m.ms - Math.max(m.now, m.zero + e.at * 1000))); }
    // When a strike is heard, by the clocks as they stood: an overloaded machine's sound card
    // slips behind the page's clock 10 ms at a time, and the notes go with the sound.
    const uneven = Math.max(...off), late = notes.filter(m => m.ms - m.now < 0.5).length;
    return { strikes: strikes.length, notes: notes.length, other, worst, late, uneven };
  });
  await header(pg, 'Stop'); await pg.waitForTimeout(1200);
  const rackHeld = await pg.evaluate(() => window.__midi.held().length);
  say('rack', `${rk.strikes} strikes, ${rk.notes} notes, ${rk.other} on another point, within ${rk.worst.toFixed(1)} cents, dated within ${rk.uneven.toFixed(1)} ms of when the strike is heard (${rk.late} already due), ${rackHeld} held after Stop`);
  want(rk.strikes >= 12 && rk.notes === rk.strikes && rk.other === 0 && rk.worst < 10, `rack: ${rk.notes} notes for ${rk.strikes} strikes, ${rk.other} on another point, ${rk.worst.toFixed(1)} cents`);
  want(rk.uneven < 5 && rk.late < rk.notes && rackHeld === 0, `rack: dated off by ${rk.uneven.toFixed(1)} ms, ${rk.late} of ${rk.notes} late, ${rackHeld} held after Stop`);
  await panel(pg, 'optical');

  // ---- Next visit ----
  const next = await open(ctx); await panel(next, 'mixer');
  const again = await next.getByTestId('midi').getByLabel('Send notes to', { exact: true }).inputValue().catch(() => null);
  say('next visit', `sends to ${again}`);
  want(again === 'Test Synth', `the next visit sends notes to ${again}`);
  await ctx.close();

  for (const [kind, re] of [['refused', /didn't allow MIDI/], ['none', /no MIDI/]]) {
    const c = await b.newContext({ ...o, deviceScaleFactor: shots ? 2 : 1 });
    await c.addInitScript(hook, kind);
    const p = await open(c); await panel(p, 'mixer');
    if (kind === 'refused') await press(p, p.getByTestId('midi').getByRole('button', { name: 'Connect MIDI' }));
    const ok = re.test(await p.getByTestId('midi').innerText());
    say(kind, ok ? 'says so' : 'says nothing');
    want(ok, `${kind}: the panel does not say so`);
    await shoot(p, kind);
    await c.close();
  }
}));
await b.close(); srv.close();
if (errs.length) fails.push(`page errors: ${errs.slice(0, 3).join(' | ')}`);
if (fails.length) { console.error('FAIL\n' + fails.join('\n')); process.exit(1); }
console.log('PASS');
