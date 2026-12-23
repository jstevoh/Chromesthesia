// In-app check for PLAN 9 (roadmap 1.11): what the recorder saves is what it says.
// Serves a built dist/ in headless Chromium, opens Recording Settings, and for every
// format the panel offers (Audio, Video and Both) records a few seconds through the real
// buttons, takes the download, and reads the file's own bytes: its container and codecs
// against its extension and the button that was pressed. It also decodes the sound and
// compares its level and length with what went to the speakers, and times how long the
// download's URL lives. Desktop at 1440 px, and by touch at 390 px.
// The same script runs on a build of main for the "before" numbers.
//   node scripts/recording-app-check.mjs [distDir] [--json out.json]
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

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

// Page hook: a seeded Math.random (the same first patch every run), a meter on whatever
// reaches the speakers, and the time between a download's click and its URL's revocation.
const hook = () => {
  let seed = 7919;
  Math.random = () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296;
  window.__meter = { ss: 0, n: 0 };
  // The recording's true length: from the recorder's own start to the page getting the
  // press of Stop, however long a busy machine took over the presses and the redraw.
  // By the audio's own clock, which falls behind the wall clock when the machine is too busy
  // to play in time: nothing can record sound that was never played.
  window.__press = {};
  let audio = null;
  const clock = () => (audio ? audio.currentTime * 1000 : performance.now());
  addEventListener('click', (e) => {
    const t = e.target.closest?.('button'); if (!t) return;
    if (t.title === 'Stop Recording') window.__press.stop = clock();
  }, true);
  const begin = MediaRecorder.prototype.start;
  MediaRecorder.prototype.start = function (...a) { window.__press.start = clock(); return begin.apply(this, a); };
  window.AudioWorkletNode = class extends AudioWorkletNode { constructor(...a) { super(...a); window.__press.start = clock(); } };
  window.__clicked = {}; window.__revoked = {};
  const conn = AudioNode.prototype.connect, taps = new WeakMap();
  AudioNode.prototype.connect = function (dst, ...rest) {
    const r = conn.call(this, dst, ...rest);
    if (dst instanceof AudioDestinationNode) audio = dst.context;
    if (dst instanceof AudioDestinationNode && !(this instanceof AudioWorkletNode)) {
      let t = taps.get(dst);
      if (!t) {
        t = dst.context.createScriptProcessor(4096, 2, 2);
        t.onaudioprocess = (e) => {
          for (let c = 0; c < 2; c++) for (const v of e.inputBuffer.getChannelData(c)) window.__meter.ss += v * v;
          window.__meter.n += e.inputBuffer.length * 2;
        };
        const mute = dst.context.createGain(); mute.gain.value = 0; conn.call(t, mute); conn.call(mute, dst);
        taps.set(dst, t);
      }
      conn.call(this, t);
    }
    return r;
  };
  const click = HTMLAnchorElement.prototype.click, revoke = URL.revokeObjectURL;
  HTMLAnchorElement.prototype.click = function () { if (this.download) window.__clicked[this.href] = performance.now(); return click.call(this); };
  URL.revokeObjectURL = (u) => { if (window.__clicked[u] !== undefined) window.__revoked[u] = performance.now() - window.__clicked[u]; return revoke.call(URL, u); };
};

/** The container and codecs in the bytes, whatever the file is called. */
function sniff(buf) {
  const has = (s) => buf.includes(Buffer.from(s, 'latin1'));
  const at = (o, s) => buf.toString('latin1', o, o + s.length) === s;
  if (at(0, 'RIFF') && at(8, 'WAVE')) return { container: 'wav', codecs: [`pcm${buf.readUInt16LE(34)}`] };
  if (at(0, 'fLaC')) return { container: 'flac', codecs: ['flac'] };
  if (at(0, 'OggS')) return { container: 'ogg', codecs: [has('OpusHead') ? 'opus' : '?'] };
  if (at(0, 'ID3') || (buf[0] === 0xff && (buf[1] & 0xe6) === 0xe2)) return { container: 'mp3', codecs: ['mp3'] };
  if (buf.readUInt32BE(0) === 0x1a45dfa3) {
    const container = has('matroska') ? 'mkv' : 'webm';
    return { container, codecs: [['V_VP9', 'vp9'], ['V_VP8', 'vp8'], ['V_AV1', 'av1'], ['V_MPEG4/ISO/AVC', 'h264'], ['A_OPUS', 'opus'], ['A_PCM', 'pcm']].filter(([k]) => has(k)).map(([, v]) => v) };
  }
  if (at(4, 'ftyp')) return { container: 'mp4', codecs: [['avc1', 'h264'], ['avc3', 'h264'], ['vp09', 'vp9'], ['av01', 'av1'], ['mp4a', 'aac'], ['Opus', 'opus']].filter(([k]) => has(k)).map(([, v]) => v) };
  return { container: '?', codecs: [] };
}
const EXT = { wav: ['wav'], flac: ['flac'], ogg: ['ogg'], mp3: ['mp3'], mkv: ['mkv'], webm: ['webm'], mp4: ['mp4', 'm4a'] };
/** What the button promises: every format or codec named on it. */
const CLAIMS = [[/\bWAV\b/i, 'wav'], [/\bFLAC\b/i, 'flac'], [/\bMP3\b/i, 'mp3'], [/\bWebM\b/i, 'webm'], [/\bMP4\b|\bM4A\b/i, 'mp4'], [/\bOgg\b/i, 'ogg'], [/VP9/i, 'vp9'], [/VP8/i, 'vp8'], [/H\.264/i, 'h264'], [/AAC/i, 'aac'], [/Opus/i, 'opus'], [/24-bit/i, 'pcm24']];

const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
const errs = [], rows = [], fails = [];
const MS = 4000;

async function run(device, o) {
  const ctx = await b.newContext({ ...o, acceptDownloads: true });
  await ctx.addInitScript(hook);
  const pg = await ctx.newPage(); pg.on('pageerror', e => errs.push(`${device}: ${e.message}`));
  await pg.goto(url, { waitUntil: 'networkidle' }); await pg.waitForTimeout(2500);
  // Real input at the button's centre: the header buttons animate, so Playwright's wait
  // for a stable element never ends.
  const press = async (loc) => {
    await loc.evaluate(e => e.scrollIntoView({ block: 'center', inline: 'center' }));
    await pg.waitForTimeout(150);
    const r = await loc.boundingBox(), at = [r.x + r.width / 2, r.y + r.height / 2];
    await (o.hasTouch ? pg.touchscreen.tap(...at) : pg.mouse.click(...at));
  };
  const panel = pg.locator('.menu-panel').filter({ has: pg.getByText('Recording Settings', { exact: true }) });
  const open = async (mode) => {
    if (!await panel.count()) { await press(pg.locator('button[title="Recording Settings"]').first()); await pg.waitForTimeout(700); }
    await press(panel.locator('button').filter({ hasText: new RegExp(`^${mode}$`) }).first());
    await pg.waitForTimeout(200);
  };
  const formats = () => panel.locator('label').filter({ hasText: /^(Audio|Video) Format$/ }).locator('xpath=following-sibling::*[1]').locator('button');

  // The panel's own Start button has to be readable (WCAG contrast of its text on its fill).
  await open('Audio');
  const contrast = await panel.locator('button').filter({ hasText: /^Start Recording$/ }).evaluate((e) => {
    const x = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true });
    const lum = (css) => { x.fillStyle = css; x.fillRect(0, 0, 1, 1); const [r, g, b] = [...x.getImageData(0, 0, 1, 1).data].map(v => (v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
    const s = getComputedStyle(e), [hi, lo] = [lum(s.color), lum(s.backgroundColor)].sort((a, b) => b - a);
    return (hi + 0.05) / (lo + 0.05);
  });
  console.log(`${device} Start Recording button: contrast ${contrast.toFixed(2)}:1`);
  if (contrast < 4.5) fails.push(`${device}: the Start Recording button's text has a contrast of ${contrast.toFixed(2)}:1`);

  for (const mode of ['Audio', 'Video', 'Both']) {
    await open(mode);
    const n = await formats().count();
    for (let i = 0; i < n; i++) {
      await open(mode);
      const f = formats().nth(i), label = (await f.innerText()).replace(/\s+/g, ' ').trim();
      await press(f); await pg.waitForTimeout(200);
      const promisesLossless = /lossless/i.test(await panel.innerText());
      await press(panel.locator('button').filter({ hasText: /^Start Recording$/ }));
      const stop = pg.locator('button[title="Stop Recording"]').first();
      await stop.waitFor({ state: 'attached', timeout: 15000 });
      await pg.evaluate(() => { window.__meter.ss = 0; window.__meter.n = 0; });
      await pg.waitForTimeout(MS);
      const spk = await pg.evaluate(() => 10 * Math.log10(window.__meter.ss / Math.max(1, window.__meter.n) + 1e-20));
      const got = pg.waitForEvent('download', { timeout: 15000 });
      await press(stop);
      const secs = await pg.evaluate(() => (window.__press.stop - window.__press.start) / 1000);
      const dl = await got, name = dl.suggestedFilename();
      const failure = await dl.failure();
      const buf = failure ? Buffer.alloc(64) : fs.readFileSync(await dl.path());
      await pg.waitForTimeout(500);
      const revoked = await pg.evaluate(() => Object.values(window.__revoked).at(-1) ?? null);
      // Opened in a player, not fetched: the content security policy has no use for fetching a blob.
      const live = await pg.evaluate(() => { const v = document.createElement('video'); v.src = Object.keys(window.__clicked).at(-1); return new Promise(done => { v.onloadedmetadata = () => done(true); v.onerror = () => done(false); }); });
      const { container, codecs } = sniff(buf), ext = path.extname(name).slice(1);
      let sound = null;
      if (mode !== 'Video') {
        sound = await pg.evaluate(async (b64) => {
          const bytes = Uint8Array.from(atob(b64), c => c.charCodeAt(0));
          try {
            const a = await new OfflineAudioContext(2, 1, 48000).decodeAudioData(bytes.buffer);
            let ss = 0; for (let c = 0; c < a.numberOfChannels; c++) for (const v of a.getChannelData(c)) ss += v * v;
            return { s: a.duration, ch: a.numberOfChannels, db: 10 * Math.log10(ss / (a.length * a.numberOfChannels) + 1e-20) };
          } catch (e) { return { error: String(e) }; }
        }, buf.toString('base64'));
      }
      const row = { device, mode, label, name: name.replace(/\d{10,}/, '…'), container, codecs, bytes: buf.length, sound, speakersDb: spk, seconds: secs, revokedAfterMs: revoked, urlAlive: live };
      rows.push(row);
      const id = `${device} ${mode} "${label}"`;
      console.log(id.padEnd(46), `${row.name}  is ${container} (${codecs.join(', ')})  ${(buf.length / 1024).toFixed(0)} KB`,
        sound ? (sound.error ? ` ${sound.error}` : ` ${sound.s.toFixed(2)} s of ${secs.toFixed(2)}, ${sound.db.toFixed(1)} dB (speakers ${spk.toFixed(1)})`) : '',
        live ? ' URL alive' : ` URL revoked after ${revoked?.toFixed(1)} ms`);
      if (failure) fails.push(`${id}: the download failed, ${failure}`);
      if (!EXT[container]?.includes(ext)) fails.push(`${id}: saved as .${ext} but the file is ${container}`);
      for (const [re, what] of CLAIMS) if (re.test(label) && container !== what && !codecs.includes(what)) fails.push(`${id}: the button says ${what}, the file is ${container} (${codecs.join(', ')})`);
      if (promisesLossless && !codecs.some(c => /^pcm|flac/.test(c))) fails.push(`${id}: the panel says lossless, the file is ${codecs.join(', ')}`);
      if (!live) fails.push(`${id}: the download's URL was revoked ${revoked?.toFixed(1)} ms after the click`);
      if (mode === 'Audio' && !/^(m4a|wav|flac|mp3|ogg|webm)$/.test(ext)) fails.push(`${id}: a sound file named .${ext}`);
      if (mode !== 'Audio' && !codecs.some(c => /vp|av1|h264/.test(c))) fails.push(`${id}: no picture in the file`);
      if (sound) {
        if (sound.error) fails.push(`${id}: the file does not decode, ${sound.error}`);
        else {
          if (spk < -60) fails.push(`${id}: the speakers were silent (the check is broken)`);
          if (Math.abs(sound.db - spk) > 2) fails.push(`${id}: ${(sound.db - spk).toFixed(1)} dB from what the speakers got`);
          if (Math.abs(sound.s - secs) > 1) fails.push(`${id}: ${sound.s.toFixed(2)} s recorded in ${secs.toFixed(2)} s`);
        }
      }
    }
    if (!n) fails.push(`${device} ${mode}: no formats offered`);
  }
  if (!rows.some(r => r.device === device && r.container === 'wav')) fails.push(`${device}: no lossless WAV offered`);
  await ctx.close();
}
// Side by side, each in its own browser context.
await Promise.all([
  run('desktop', { viewport: { width: 1440, height: 900 } }),
  run('phone', { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }),
]);
await b.close(); srv.close();

if (jsonOut) fs.writeFileSync(jsonOut, JSON.stringify({ rows, fails, pageErrors: errs }, null, 2));
if (errs.length) fails.push(`page errors: ${errs.slice(0, 3).join(' | ')}`);
if (fails.length) { console.error('FAIL\n' + fails.join('\n')); process.exit(1); }
console.log('PASS');
