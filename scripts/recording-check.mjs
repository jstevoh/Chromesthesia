// Check for the recorder's modules (PLAN 9, roadmap 1.11). Bundles the code the app runs,
// loads it in headless Chromium, and measures:
//   1. the WAV writer: noise through an OfflineAudioContext, recorded by the worklet and
//      by the context itself, compared sample by sample; the header; a mono source; a
//      sine through a live context while the main thread is blocked for 300 ms at a time;
//   2. what is offered in Chrome, Chromium on Linux, Firefox, Safari 17 and Safari 18.4,
//      from each one's isTypeSupported() answers: nothing it cannot make, and the right
//      extension for the type each recorder reports;
//   3. the download's URL: alive after a minute, gone after ten (Playwright's clock).
//   node scripts/recording-check.mjs
import { createRequire } from 'node:module';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const esbuild = require('esbuild');

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const bundle = esbuild.buildSync({
  stdin: { contents: "export * from './src/audio/wavCapture'; export * from './src/audio/recordingFormats';", resolveDir: root, loader: 'ts' },
  bundle: true, write: false, format: 'iife', globalName: 'R', target: 'es2020',
}).outputFiles[0].text;

// AudioWorklet needs a secure context, which localhost is and about:blank is not.
const srv = http.createServer((_, s) => { s.writeHead(200, { 'content-type': 'text/html' }); s.end('<!doctype html><title>check</title>'); }).listen(0);
const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
const page = async () => { const pg = await b.newPage(); await pg.goto(`http://localhost:${srv.address().port}/`); return pg; };
const fails = [];
const want = (ok, msg) => { if (!ok) fails.push(msg); };

// 1. The WAV writer
const pg = await page();
await pg.addScriptTag({ content: bundle });
const wav = await pg.evaluate(async () => {
  const R = window.R;
  const read = async (blob) => {
    const d = new DataView(await blob.arrayBuffer()), s = (o) => String.fromCharCode(...new Uint8Array(d.buffer, o, 4));
    const frames = d.getUint32(40, true) / 6, ch = [new Float64Array(frames), new Float64Array(frames)];
    for (let i = 0, o = 44; i < frames; i++) for (let c = 0; c < 2; c++, o += 3) ch[c][i] = (d.getUint8(o) | d.getUint8(o + 1) << 8 | d.getInt8(o + 2) << 16) / 0x7fffff;
    return { ch, frames, header: { ids: s(0) + s(8) + s(12) + s(36), riff: d.getUint32(4, true) + 8 - blob.size, format: d.getUint16(20, true), channels: d.getUint16(22, true), rate: d.getUint32(24, true), byteRate: d.getUint32(28, true), align: d.getUint16(32, true), bits: d.getUint16(34, true), data: 44 + d.getUint32(40, true) - blob.size } };
  };
  const offline = async (channels, rate, seconds) => {
    const ctx = new OfflineAudioContext(2, rate * seconds, rate);
    const buf = ctx.createBuffer(channels, rate * seconds, rate);
    for (let c = 0; c < channels; c++) { const x = buf.getChannelData(c); for (let i = 0; i < x.length; i++) x[i] = (Math.random() * 2 - 1) * 0.98; }
    const src = ctx.createBufferSource(); src.buffer = buf; src.connect(ctx.destination); src.start();
    let done; const file = new Promise(r => { done = r; });
    const cap = await R.startWavCapture(ctx, src, done);
    const out = await ctx.startRendering();
    cap.stop();
    const w = await read(await file);
    let worst = 0;
    for (let c = 0; c < 2; c++) { const y = out.getChannelData(c); for (let i = 0; i < Math.min(w.frames, y.length); i++) worst = Math.max(worst, Math.abs(w.ch[c][i] - y[i])); }
    // The context renders whole blocks of 128 frames, so the last one may run past its end.
    return { frames: w.frames, expected: Math.ceil(out.length / 128) * 128, worst, header: w.header };
  };
  const stereo = await offline(2, 48000, 5), mono = await offline(1, 44100, 2);

  // A live context, with the main thread held up again and again.
  const ctx = new AudioContext(); await ctx.resume();
  const osc = ctx.createOscillator(), g = ctx.createGain(); osc.frequency.value = 997; g.gain.value = 0.5; osc.connect(g); osc.start();
  let done; const file = new Promise(r => { done = r; });
  const cap = await R.startWavCapture(ctx, g, done);
  const t0 = ctx.currentTime;
  for (let k = 0; k < 8; k++) { const t = performance.now(); while (performance.now() - t < 300); await new Promise(r => setTimeout(r, 20)); }
  const span = ctx.currentTime - t0;
  cap.stop(); cap.stop();
  const w = await read(await file), x = w.ch[0];
  // A pure sine obeys x[n+1] = 2 cos(w) x[n] - x[n-1]; a dropped block breaks that.
  const k = 2 * Math.cos(2 * Math.PI * 997 / ctx.sampleRate); let first = 0; while (x[first] === 0) first++;
  let jump = 0; for (let i = first + 2; i < w.frames - 1; i++) jump = Math.max(jump, Math.abs(x[i + 1] - k * x[i] + x[i - 1]));
  return { stereo, mono, live: { seconds: w.frames / ctx.sampleRate, span, jump } };
});
const LSB = 1 / 0x7fffff;
for (const [name, r, rate] of [['stereo', wav.stereo, 48000], ['mono', wav.mono, 44100]]) {
  console.log(`WAV ${name}: ${r.frames} of ${r.expected} frames, worst sample off by ${(r.worst / LSB).toFixed(2)} of a 24-bit step`);
  want(r.frames === r.expected, `${name}: ${r.frames} frames of ${r.expected}`);
  want(r.worst <= 0.51 * LSB, `${name}: a sample is off by ${r.worst}`);
  const h = r.header;
  want(h.ids === 'RIFFWAVEfmt data' && h.riff === 0 && h.data === 0 && h.format === 1 && h.channels === 2 && h.rate === rate && h.byteRate === rate * 6 && h.align === 6 && h.bits === 24, `${name}: bad header ${JSON.stringify(h)}`);
}
console.log(`WAV live, main thread blocked: ${wav.live.seconds.toFixed(2)} s of ${wav.live.span.toFixed(2)}, worst break in the sine ${wav.live.jump.toExponential(1)}`);
want(wav.live.jump < 1e-4, `live: samples were dropped (a break of ${wav.live.jump})`);
want(Math.abs(wav.live.seconds - wav.live.span) < 0.1, `live: ${wav.live.seconds} s recorded of ${wav.live.span}`);

// 2. Formats by browser. Each answers isTypeSupported() from a list of containers and codecs.
const BROWSERS = {
  Chrome: { 'audio/webm': 'opus', 'audio/mp4': 'mp4a.40.2 opus', 'video/webm': 'vp8 vp9 avc1 opus', 'video/mp4': 'avc1 vp9 mp4a.40.2 opus' },
  'Chromium on Linux': { 'audio/webm': 'opus', 'audio/mp4': 'opus', 'video/webm': 'vp8 vp9 avc1 opus', 'video/mp4': 'avc1 vp9 opus' },
  Firefox: { 'audio/webm': 'opus', 'audio/ogg': 'opus', 'video/webm': 'vp8 opus' },
  'Safari 17': { 'audio/mp4': 'mp4a.40.2', 'video/mp4': 'avc1 mp4a.40.2' },
  'Safari 18.4': { 'audio/webm': 'opus', 'audio/mp4': 'mp4a.40.2 opus', 'video/webm': 'vp8 vp9 opus', 'video/mp4': 'avc1 mp4a.40.2 opus' },
};
const EXPECT = {
  Chrome: ['WAV (24-bit), M4A (AAC), WebM (Opus)', 'WebM (VP9), MP4 (H.264)', 'WebM (VP9), MP4 (H.264)'],
  'Chromium on Linux': ['WAV (24-bit), WebM (Opus)', 'WebM (VP9), MP4 (H.264)', 'WebM (VP9), MP4 (H.264, Opus)'],
  Firefox: ['WAV (24-bit), WebM (Opus), Ogg (Opus)', 'WebM (VP8)', 'WebM (VP8)'],
  'Safari 17': ['WAV (24-bit), M4A (AAC)', 'MP4 (H.264)', 'MP4 (H.264)'],
  'Safari 18.4': ['WAV (24-bit), M4A (AAC), WebM (Opus)', 'WebM (VP9), MP4 (H.264)', 'WebM (VP9), MP4 (H.264)'],
};
const got = await pg.evaluate((browsers) => {
  const R = window.R, out = {};
  for (const [name, table] of Object.entries(browsers)) {
    const supports = (t) => { const [type, codecs] = t.split(';codecs='); return type in table && (!codecs || codecs.split(',').every(c => table[type].split(' ').includes(c))); };
    out[name] = [R.audioFormats(supports, true), R.videoFormats(false, supports), R.videoFormats(true, supports)];
  }
  const none = R.videoFormats(true, () => false);
  return { out, none, picked: R.pickFormat(out['Safari 17'][1], 'webm').id, ext: Object.fromEntries(['audio/wav', 'audio/webm;codecs=opus', 'audio/ogg; codecs=opus', 'audio/mp4', 'video/webm;codecs=vp9,opus', 'video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/x-matroska;codecs=avc1'].map(t => [t, R.extensionFor(t)])) };
}, BROWSERS);
for (const [name, lists] of Object.entries(got.out)) {
  const labels = lists.map(l => l.map(f => f.label).join(', '));
  console.log(`${name}: audio ${labels[0]} | video ${labels[1]} | both ${labels[2]}`);
  labels.forEach((l, i) => want(l === EXPECT[name][i], `${name}: offers "${l}", not "${EXPECT[name][i]}"`));
}
want(got.none.length === 0, 'a browser that records no video is offered some');
want(got.picked === 'mp4', 'Safari 17 does not fall to MP4');
const exts = Object.values(got.ext).join(' ');
console.log('extensions:', JSON.stringify(got.ext));
want(exts === 'wav webm ogg m4a webm mp4 mkv', `extensions: ${exts}`);

// 3. The download's URL, on a clock the check moves.
const pc = await page();
await pc.clock.install();
await pc.addScriptTag({ content: bundle });
await pc.evaluate(() => {
  const make = URL.createObjectURL; URL.createObjectURL = (x) => (window.__url = make.call(URL, x));
  window.R.downloadRecording(new Blob(['x'], { type: 'audio/wav' }));
});
const alive = () => pc.evaluate(() => fetch(window.__url).then(() => true, () => false));
await pc.clock.runFor(60_000); const minute = await alive();
await pc.clock.runFor(540_000); const ten = await alive();
console.log(`download URL: ${minute ? 'alive' : 'gone'} after 1 min, ${ten ? 'alive' : 'gone'} after 10`);
want(minute, 'the download URL is gone within a minute');
want(!ten, 'the download URL is never revoked');

await b.close(); srv.close();
if (fails.length) { console.error('FAIL\n' + fails.join('\n')); process.exit(1); }
console.log('PASS');
