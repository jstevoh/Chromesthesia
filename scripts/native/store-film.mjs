// Cuts the App Store's preview video (roadmap 2.06) from the takes of native/apple/store-film.sh:
//   node scripts/native/store-film.mjs <folder of takes> <film.mp4> [--camera]
// --camera: the second take has a clip in the camera's place, and says so.
// Then it measures what Apple asks for: 886 x 1920, H.264, at most 30 frames a second, 15 to 30 s, stereo AAC.
// https://developer.apple.com/help/app-store-connect/reference/app-information/app-preview-specifications/
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

const { chromium } = createRequire(import.meta.url)('playwright');
const WIDTH = 886, HEIGHT = 1920, FADE = 0.3;
const count = files => files.flatMap(f => JSON.parse(fs.readFileSync(new URL(`../../native/apple/ChromaKit/Sources/ChromaKit/Resources/${f}.json`, import.meta.url), 'utf8'))).length;
// From which second of each take, counted from its first sound, and for how long. Each begins while the points move.
const TAKES = [{ take: 1, from: 0.8, length: 6.3 }, { take: 2, from: 1, length: 6.3 }, { take: 3, from: 0.3, length: 15 }];
// The counts are read, so that the film never says an old number.
const CAPTIONS = [
  [0, 3, 'Points of light move across a picture'],
  [3, 5.9, 'Whatever color they’re on is a note'],
  [6.3, 11.9, process.argv.includes('--camera') ? 'Point your camera at something' : 'Play a photo, a video or your camera'],
  [12.4, 16.7, `${count(['patches', 'app-patches'])} patches to start from`],
  [17, 23.4, `${count(['scan-paths', 'app-scan-paths'])} paths, or type your own`],
  [23.8, 26.8, 'Try it on your own photos'],
];

const [from, to] = process.argv.slice(2);
if (!from || !to) { console.error('node scripts/native/store-film.mjs <folder of takes> <film.mp4>'); process.exit(2); }
const run = (tool, args) => execFileSync(tool, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'], maxBuffer: 2 ** 26 });
const work = fs.mkdtempSync(path.join(path.dirname(path.resolve(to)), 'cut-'));

try {
  const font = fs.readFileSync(new URL('../../node_modules/@fontsource-variable/geist/files/geist-latin-wght-normal.woff2', import.meta.url)).toString('base64');
  const browser = await chromium.launch(), tab = await browser.newPage({ viewport: { width: WIDTH, height: HEIGHT } });
  for (const [i, [, , words]] of CAPTIONS.entries()) {
    await tab.setContent(`<!doctype html><style>
      @font-face { font-family: Geist; font-weight: 400 700; src: url(data:font/woff2;base64,${font}) format("woff2"); }
      body { margin: 0; display: flex; justify-content: center; padding-top: 150px; }
      p { margin: 0; max-width: 700px; padding: 22px 38px; border-radius: 34px; background: #131120d9; color: #fff; font: 600 54px/1.15 Geist; text-align: center; text-wrap: balance; }
    </style><p>${words}</p>`);
    await tab.evaluate(() => document.fonts.ready);
    await tab.screenshot({ path: path.join(work, `${i}.png`), omitBackground: true });
  }
  await browser.close();

  const inputs = [], graph = [];
  for (const { take, from: start, length } of TAKES) {
    const at = Number(fs.readFileSync(path.join(from, `take-${take}.at`), 'utf8'));
    // simctl may give two frames the same time, and ffmpeg then goes by the order they are decoded in, seconds too early.
    inputs.push('-fflags', '+igndts', '-i', path.join(from, `take-${take}.mov`), '-i', path.join(from, `take-${take}.wav`));
    const n = graph.length / 2;
    // simctl writes a frame when the screen changes: first an even 30 a second, then the cut.
    graph.push(`[${2 * n}:v]fps=30,trim=start=${at + start}:duration=${length},setpts=PTS-STARTPTS,scale=${WIDTH}:${HEIGHT}:force_original_aspect_ratio=increase:flags=lanczos,crop=${WIDTH}:${HEIGHT},setsar=1,format=yuv420p,settb=1/30[v${n}]`,
      `[${2 * n + 1}:a]aresample=48000,aformat=channel_layouts=stereo,atrim=start=${start}:duration=${length},asetpts=PTS-STARTPTS[a${n}]`);
  }
  let video = 'v0', sound = 'a0', end = TAKES[0].length;
  for (let n = 1; n < TAKES.length; n++) {
    graph.push(`[${video}][v${n}]xfade=transition=fade:duration=${FADE}:offset=${(end - FADE).toFixed(3)}[x${n}]`, `[${sound}][a${n}]acrossfade=d=${FADE}[y${n}]`);
    [video, sound] = [`x${n}`, `y${n}`];
    end += TAKES[n].length - FADE;
  }
  for (const [i, [start, stop]] of CAPTIONS.entries()) {
    inputs.push('-loop', '1', '-framerate', '30', '-t', String(end), '-i', path.join(work, `${i}.png`));
    const fadeIn = start ? `fade=in:st=${start}:d=0.2:alpha=1,` : ''; // the first is there at once: the still before it plays has words too
    graph.push(`[${2 * TAKES.length + i}:v]format=rgba,${fadeIn}fade=out:st=${stop - 0.2}:d=0.2:alpha=1[c${i}]`, `[${video}][c${i}]overlay=enable='between(t,${start},${stop})'[o${i}]`);
    video = `o${i}`;
  }
  graph.push(`[${video}]fade=out:st=${end - 0.4}:d=0.4,format=yuv420p[picture]`, `[${sound}]alimiter=limit=0.89:level=0,afade=out:st=${end - 1}:d=1[sound]`);
  run('ffmpeg', ['-v', 'error', '-y', ...inputs, '-filter_complex', graph.join(';'), '-map', '[picture]', '-map', '[sound]', '-t', String(end), '-r', '30',
    '-c:v', 'libx264', '-preset', 'slow', '-profile:v', 'high', '-level', '4.0', '-b:v', '11M', '-maxrate', '12M', '-bufsize', '24M', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709',
    '-c:a', 'aac', '-b:a', '256k', '-ar', '48000', '-ac', '2', '-movflags', '+faststart', to]);

  const { streams, format } = JSON.parse(run('ffprobe', ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', to]));
  const picture = streams.find(s => s.codec_type === 'video'), heard = streams.find(s => s.codec_type === 'audio'), wrong = [];
  const need = (is, words) => { if (!is) wrong.push(words); };
  need(picture.width === WIDTH && picture.height === HEIGHT, `${picture.width} x ${picture.height}`);
  need(picture.codec_name === 'h264' && picture.level <= 40 && picture.field_order === 'progressive', `${picture.codec_name}, level ${picture.level}, ${picture.field_order}`);
  need(picture.avg_frame_rate === '30/1', `${picture.avg_frame_rate} frames a second`);
  need(format.duration >= 15 && format.duration <= 30, `${format.duration} s`);
  need(format.size < 500e6, `${format.size} bytes`);
  need(heard?.codec_name === 'aac' && heard.channels === 2 && heard.sample_rate === '48000', 'the sound is not stereo AAC at 48 kHz');
  // A film that stands still, or a silent one, would pass all of that.
  const { stderr: told } = spawnSync('ffmpeg', ['-v', 'info', '-nostats', '-i', to, '-vf', 'scale=222:-2,freezedetect=n=0.0005:d=0.5', '-af', 'silencedetect=n=-50dB:d=0.7', '-f', 'null', '-'], { encoding: 'utf8' });
  const sum = word => [...told.matchAll(new RegExp(`${word}_duration: ([\\d.]+)`, 'g'))].reduce((all, [, s]) => all + Number(s), 0);
  const still = sum('freeze'), silent = sum('silence');
  need(still < 2, `it stands still for ${still.toFixed(1)} s`);
  need(silent < 1.5, `it is silent for ${silent.toFixed(1)} s`);
  console.log(`${to}: ${picture.width} x ${picture.height}, ${Number(format.duration).toFixed(1)} s, ${(format.size / 1e6).toFixed(1)} MB, still for ${still.toFixed(1)} s and silent for ${silent.toFixed(1)} s`);
  if (wrong.length) { console.error(`Not to be sent to Apple: ${wrong.join('; ')}`); process.exitCode = 1; }
} finally { fs.rmSync(work, { recursive: true, force: true }); }
