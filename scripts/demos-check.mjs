// The demo pictures and videos (roadmap 1.41), about a minute:
//   media  - every picture, video and sound file in the repo is in MEDIA.md's table, and
//            nothing in the source loads one from another site
//   weight - a video is under 700 KB, H.264 with no sound track, ready to stream, 12 s
//   notes  - each demo is scanned by its own patch for a minute with the app's own colour,
//            pitch and formula code, upright and wide: how often a voice sounds, how many
//            different notes, how many note starts, the longest silence
//   app    - in the built app, on a desktop and a phone: opening the panel fetches no
//            video; each demo picked shows at the screen's shape, plays with its patch and
//            sounds; a video that fails to load says so and leaves the sound playing
//   node scripts/demos-check.mjs [distDir] [--shots dir] [--json out.json] [--only notes]
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
import { execFileSync } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { build } from 'esbuild';

const args = process.argv.slice(2), opt = k => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : null; };
const shots = opt('--shots'), jsonOut = opt('--json'), only = opt('--only');
const root = path.resolve(import.meta.dirname, '..');
const dir = path.resolve(args.find((a, i) => !a.startsWith('--') && !args[i - 1]?.startsWith('--')) || 'dist');
if (shots) fs.mkdirSync(shots, { recursive: true });
const fails = [], out = {};
const need = (ok, what) => { if (!ok) fails.push(what); };

// --- media
const MEDIA = /\.(png|jpe?g|gif|webp|avif|svg|ico|mp4|webm|mov|wav|mp3|ogg|m4a|woff2?|ttf|otf)$/i;
const tracked = execFileSync('git', ['ls-files', '-co', '--exclude-standard'], { cwd: root, encoding: 'utf8' }).split('\n').filter(f => MEDIA.test(f) && fs.existsSync(path.join(root, f)));
const listed = [...fs.readFileSync(path.join(root, 'MEDIA.md'), 'utf8').matchAll(/^\| `([^`]+)` \|/gm)].map(m => m[1]);
const source = execFileSync('git', ['ls-files', '-co', '--exclude-standard', 'src', 'index.html', 'public'], { cwd: root, encoding: 'utf8' }).split('\n').filter(f => /\.(tsx?|css|html|js)$/.test(f) && fs.existsSync(path.join(root, f)));
const elsewhere = source.flatMap(f => [...fs.readFileSync(path.join(root, f), 'utf8').matchAll(/https?:\/\/(?!chromesthesia\.web\.app)[^\s'"`)]+/g)].map(m => m[0]).filter(u => MEDIA.test(u.split('?')[0]) || /unsplash|picsum|pexels|pixabay|giphy|imgur|youtube|vimeo/i.test(u)).map(u => `${f}: ${u}`));
out.media = { files: tracked.length, unlisted: tracked.filter(f => !listed.includes(f)), gone: listed.filter(f => !tracked.includes(f)), elsewhere };
need(tracked.length > 5, 'no media files found in the repo');
for (const k of ['unlisted', 'gone', 'elsewhere']) need(!out.media[k].length, `media ${k}: ${out.media[k].join(', ')}`);

// --- weight: read from the file itself, so CI needs no ffmpeg
const clipDir = path.join(root, 'src/demos/clips');
const boxes = b => { const r = []; for (let o = 0; o + 8 <= b.length;) { const n = b.readUInt32BE(o); if (n < 8) break; r.push([b.toString('latin1', o + 4, o + 8), o]); o += n; } return r; };
out.clips = {};
for (const f of fs.readdirSync(clipDir)) {
  const b = fs.readFileSync(path.join(clipDir, f)), top = boxes(b).map(([n]) => n), mvhd = b.indexOf('mvhd');
  const c = out.clips[f] = { KB: Math.round(b.length / 1024), seconds: b.readUInt32BE(mvhd + 20) / b.readUInt32BE(mvhd + 16), h264: b.includes('avc1'), sound: b.includes('soun'), early: top.indexOf('moov') < top.indexOf('mdat') };
  need(c.KB < 700 && c.h264 && !c.sound && c.early && Math.abs(c.seconds - 12) < 0.1, `${f}: ${JSON.stringify(c)}`);
}

// --- notes
const b = await chromium.launch({ args: ['--autoplay-policy=user-gesture-required'] });
{
  const { outputFiles } = await build({
    stdin: { contents: `export { DEMOS } from './src/demos/demos'; export { LOOP } from './src/demos/films'; export { RACK_PATCHES } from './src/rack/patches'; export { FIRST_LIGHT } from './src/firstRun/firstLight'; export { ScanFormula } from './src/lib/scanFormula'; export * from './src/lib/perceptual';`, resolveDir: root, loader: 'ts' },
    bundle: true, write: false, format: 'iife', globalName: 'S', loader: { '.mp4': 'file' }, outdir: '/unwritten', define: { 'process.env.NODE_ENV': '"production"' },
  });
  const pg = await b.newPage();
  await pg.addScriptTag({ content: outputFiles.find(f => f.path.endsWith('.js')).text });
  out.notes = await pg.evaluate(() => {
    const { DEMOS, LOOP, RACK_PATCHES, FIRST_LIGHT, ScanFormula, SCALES, readColour, voiceFrequency, quantizeFrequency } = window.S, W = 320, H = 180, N = 16, res = {};
    const canvas = () => { const c = document.createElement('canvas'); c.width = W; c.height = H; return c.getContext('2d', { willReadFrequently: true }); };
    for (const demo of DEMOS) for (const [shape, w, h] of [['wide', 960, 540], ['tall', 390, 844]]) {
      const s = [...RACK_PATCHES, FIRST_LIGHT].find(p => p.name === demo.patch).settings;
      const big = document.createElement('canvas'); big.width = w; big.height = h; const bx = big.getContext('2d', { willReadFrequently: true }), small = canvas();
      const frames = [];
      const at = t => { const k = demo.clip ? Math.floor(t % LOOP * 4) : 0; if (!frames[k]) { demo.scene(bx, w, h, k / 4); small.drawImage(big, 0, 0, W, H); frames[k] = small.getImageData(0, 0, W, H).data; } return frames[k]; };
      const fx = new ScanFormula(() => 0), fy = new ScanFormula(() => 0); fx.set(s.formulaX); fy.set(s.formulaY);
      // The scale as App.tsx makes it: the set of pitch classes moved to the root.
      const scale = SCALES[s.scaleName].map(n => (n + s.rootNoteIndex) % 12).sort((a, b) => a - b);
      const dt = s.isSequencerEnabled ? 60 / s.bpm / 4 : 1 / 30, on = Array(N).fill(false), hue = Array(N).fill(null), prev = Array(N).fill(null), notes = new Set(), last = Array(N).fill(null);
      const voices = s.enabledVoices.map((v, i) => v ? i : -1).filter(i => i >= 0);
      let lit = 0, frameCount = 0, starts = 0, quiet = 0, longest = 0, t = 0;
      for (let clock = 0; clock < 60; clock += dt) {
        t += dt * s.scanSpeed * 0.6; const px = at(clock), X = fx.positions(t, N, W, H, () => {}), Y = fy.positions(t, N, W, H, () => {});
        let any = false; frameCount++;
        for (const i of voices) {
          const x = Math.floor(Math.max(0, Math.min(W - 1, X[i]))), y = Math.floor(Math.max(0, Math.min(H - 1, Y[i]))), o = (y * W + x) * 4;
          const c = readColour(px[o], px[o + 1], px[o + 2], s.colourMode, hue[i]); if (c.hasHue) hue[i] = c.hue;
          const v = voiceFrequency({ mode: s.pitchMode, i, n: N, baseFreq: s.baseFreq, freqRange: s.freqRange, freqMod: s.freqMod, pitchModSemis: s.pitchModSemis, trait: c.hue, traitIsHue: true, hasHue: c.hasHue, rootPc: s.rootNoteIndex, prevOffset: prev[i] }); prev[i] = v.offset;
          const note = Math.round(69 + 12 * Math.log2(quantizeFrequency(v.freq, scale) / 440)), was = on[i];
          on[i] = was ? c.brightness > Math.max(0.02, s.triggerThreshold * 0.6) : c.brightness > s.triggerThreshold;
          if (on[i]) { any = true; lit++; notes.add(note); if (!was || note !== last[i]) starts++; last[i] = note; }
        }
        quiet = any ? 0 : quiet + dt; longest = Math.max(longest, quiet);
      }
      res[`${demo.id} ${shape}`] = { patch: demo.patch, litPercent: Math.round(100 * lit / frameCount / voices.length), notes: notes.size, startsPerMin: starts, longestSilence: +longest.toFixed(1) };
    }
    return res;
  });
  await pg.close();
  for (const [k, n] of Object.entries(out.notes)) need(n.litPercent >= 15 && n.litPercent <= 95 && n.notes >= 6 && n.startsPerMin >= 20 && n.longestSilence <= 3, `notes, ${k}: ${JSON.stringify(n)}`);
}
if (only === 'notes') { console.table(out.notes); console.log(fails.join('\n')); await b.close(); process.exit(fails.length ? 1 : 0); }

// --- app
const types = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.svg': 'image/svg+xml', '.png': 'image/png', '.mp4': 'video/mp4' };
// With the site's own headers, so a policy that would block a demo video blocks it here.
const headers = Object.fromEntries(JSON.parse(fs.readFileSync(path.join(root, 'firebase.json'), 'utf8')).hosting.headers.find(h => h.source === '/**').headers.map(h => [h.key, h.value]));
const srv = http.createServer((q, s) => {
  let p = path.join(dir, decodeURIComponent(q.url.split('?')[0]));
  if (!fs.existsSync(p) || fs.statSync(p).isDirectory()) p = path.join(dir, 'index.html'); // as Hosting does, missing files too
  s.writeHead(200, { ...headers, 'content-type': types[path.extname(p)] || 'application/octet-stream' });
  fs.createReadStream(p).pipe(s);
}).listen(0);
const url = `http://localhost:${srv.address().port}/`;
// Taps whatever reaches the speakers: peak and mean square since the last reset.
const hook = () => {
  const m = window.__m = { peak: 0, ss: 0, n: 0 }, conn = AudioNode.prototype.connect, taps = new WeakMap();
  AudioNode.prototype.connect = function (dst, ...rest) {
    const r = conn.call(this, dst, ...rest);
    if (dst instanceof AudioDestinationNode && !(this instanceof GainNode && this.gain.value === 0)) {
      let t = taps.get(dst.context);
      if (!t) {
        t = dst.context.createScriptProcessor(4096, 2, 2); taps.set(dst.context, t);
        t.onaudioprocess = e => { for (const c of [0, 1]) for (const v of e.inputBuffer.getChannelData(c)) { m.ss += v * v; m.n++; m.peak = Math.max(m.peak, Math.abs(v)); } };
        const mute = dst.context.createGain(); mute.gain.value = 0; conn.call(t, mute); conn.call(mute, dst.context.destination);
      }
      conn.call(this, t);
    }
    return r;
  };
};
const listen = async (pg, ms) => {
  await pg.evaluate(() => Object.assign(window.__m, { peak: 0, ss: 0, n: 0 })); await pg.waitForTimeout(ms);
  return pg.evaluate(() => ({ dB: Math.round(100 * Math.log10(window.__m.ss / (window.__m.n || 1) + 1e-20)) / 10, peak: +window.__m.peak.toFixed(2) }));
};
const SCREENS = { desktop: { viewport: { width: 1440, height: 900 } }, phone: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } };
out.app = {};
async function onScreen(name) {
  const ctx = await b.newContext({ ...SCREENS[name], deviceScaleFactor: shots ? 2 : 1 }); await ctx.addInitScript(hook);
  const pg = await ctx.newPage(), errs = [], clips = [], { width: W, height: H } = SCREENS[name].viewport, r = out.app[name] = { demos: {} }, bad = s => fails.push(`${name}: ${s}`);
  pg.on('pageerror', e => errs.push(e.message)); pg.on('request', q => { if (q.url().includes('.mp4')) clips.push(q.url()); });
  const shot = async n => { if (shots) await pg.screenshot({ path: path.join(shots, `${name}-${n}.png`) }); };
  const openPanel = async () => {
    if (await pg.locator('[data-testid="demo-gallery"]').count()) return;
    await pg.evaluate(() => [...document.querySelectorAll('header button')].find(b => b.textContent.trim().toLowerCase() === 'optical').click());
    await pg.waitForSelector('[data-testid="demo-gallery"]'); await pg.waitForTimeout(900);
  };
  // A real press at the tile's place. Playwright's own click waits for frames to settle, which
  // takes seconds in a headless browser with the app's background moving.
  const press = async id => {
    const spot = () => pg.evaluate(id => { const e = document.querySelector(`[data-demo="${id}"]`); e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2; return [x, y, e.contains(document.elementFromPoint(x, y))]; }, id);
    // The panel slides in, slowly here: press once the tile is on top and has stopped moving.
    let at = await spot();
    for (let k = 0; k < 20; k++) { await pg.waitForTimeout(250); const now = await spot(), still = now[2] && Math.hypot(now[0] - at[0], now[1] - at[1]) < 1; at = now; if (still) break; }
    if (name === 'phone') await pg.touchscreen.tap(at[0], at[1]); else await pg.mouse.click(at[0], at[1]);
  };
  const t0 = Date.now();
  await pg.goto(url); await pg.waitForTimeout(1500); await openPanel();
  const ids = await pg.$$eval('[data-demo]', e => e.map(x => x.dataset.demo)); r.tiles = ids.length;
  if (ids.length < 8) bad(`${ids.length} demos in the panel`);
  // Every menu picture is drawn, none left blank.
  const blank = () => pg.$$eval('[data-demo] canvas', cs => cs.filter(c => { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data, seen = new Set(); for (let i = 0; i < d.length; i += 4004) seen.add(`${d[i] >> 3},${d[i + 1] >> 3},${d[i + 2] >> 3}`); return seen.size < 8; }).length);
  // One a frame, and a headless browser here shows a few frames a second.
  for (let k = 0; (r.blankThumbs = await blank()) && k < 20; k++) await pg.waitForTimeout(400);
  if (r.blankThumbs) bad(`${r.blankThumbs} blank menu pictures`);
  r.clipsBeforeAPick = clips.length; if (clips.length) bad(`${clips.length} videos fetched before one was picked`);
  await pg.evaluate(() => document.querySelector('[data-testid="demo-gallery"]').scrollIntoView({ block: 'center' })); await shot('panel');
  for (const id of ids) {
    await openPanel(); const before = clips.length, tile = pg.locator(`[data-demo="${id}"]`), patch = (await tile.locator('span span').last().textContent()).trim(), isVideo = await tile.locator('[aria-label="Video"]').count() > 0;
    await press(id);
    await pg.waitForFunction(([a, video]) => { const e = document.querySelector(video ? 'video' : 'img[alt="Background"]'); const w = e?.videoWidth || e?.naturalWidth, h = e?.videoHeight || e?.naturalHeight; return w && (video ? e.currentTime > 0 && !e.paused : Math.abs(w / h / a - 1) < 0.02); }, [W / H, isVideo], { timeout: 8000 }).catch(() => bad(`${id} is not on the screen, playing, 8 s after it was picked`));
    await pg.waitForTimeout(700); const d = r.demos[id] = await listen(pg, 2500); d.s = Math.round((Date.now() - t0) / 1000);
    Object.assign(d, await pg.evaluate(() => { const v = document.querySelector('video'); return { video: v ? `${v.videoWidth}x${v.videoHeight}` : null, panelOpen: !!document.querySelector('[data-testid="demo-gallery"]') }; }));
    d.clips = clips.length - before;
    if (d.dB < -45 || d.peak > 1) bad(`${id}: ${d.dB} dB, peak ${d.peak}`);
    if (d.clips !== (d.video ? 1 : 0)) bad(`${id} fetched ${d.clips} videos`);
    if (d.video && (W < H) !== (Number(d.video.split('x')[0]) < Number(d.video.split('x')[1]))) bad(`${id} is ${d.video} on a ${W}x${H} screen`);
    if (d.panelOpen === (name === 'phone')) bad(`${id}: panel ${d.panelOpen ? 'still covers' : 'closed over'} the picture`);
    await shot(id);
    await openPanel(); d.patch = await pg.$$eval('[data-testid="demo-gallery"]', ([g]) => g.closest('.menu-panel').querySelector('select').selectedOptions[0].textContent);
    if (d.patch !== patch) bad(`${id} plays ${d.patch}, its tile says ${patch}`);
  }
  // No connection, then a file the site no longer has (Hosting sends the page instead).
  for (const [why, answer] of [['offline', q => q.abort()], ['missing', q => q.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html>' })]]) {
    await pg.evaluate(() => globalThis.caches?.delete('chromesthesia-picked')); // a copy kept for offline use would play
    await ctx.route('**/*.mp4', answer); await openPanel();
    await press('lanterns'); await pg.waitForTimeout(800);
    r[why] = { says: (await pg.locator('[data-testid="demo-gallery"] [role="alert"]').allTextContents()).join(), ...await listen(pg, 1500) };
    if (!r[why].says || r[why].dB < -45) bad(`${why}: ${JSON.stringify(r[why])}`);
    await ctx.unroute('**/*.mp4');
  }
  if (errs.length) bad(`page errors: ${errs.slice(0, 3).join(' | ')}`);
  await ctx.close();
}
await Promise.all(Object.keys(SCREENS).map(onScreen));
await b.close(); srv.close();
if (jsonOut) fs.writeFileSync(jsonOut, JSON.stringify(out, null, 2));
console.log(JSON.stringify({ media: out.media, clips: out.clips }, null, 1)); console.table(out.notes);
for (const [k, r] of Object.entries(out.app)) { console.log(k); console.table(r.demos); console.log(JSON.stringify({ ...r, demos: undefined })); }
if (fails.length) { console.error(`FAIL (${fails.length})\n${fails.join('\n')}`); process.exit(1); }
console.log('PASS');
